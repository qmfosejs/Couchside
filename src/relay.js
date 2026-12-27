'use strict';
// Meeting points: how two Couchsides reach each other when neither home can be connected to from outside. Both connect outward to the same
// free public message servers (MQTT). Those pass along sealed text they cannot read. Several are used at once, so one going down changes nothing.
const crypto = require('crypto'), { EventEmitter } = require('events');
const SERVERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/mqtt', 'wss://broker.hivemq.com:8884/mqtt'], MAX = 60e3;
const enc = s => { const b = Buffer.from(s, 'utf8'); return Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b]); };
const packet = (head, ...parts) => { const b = Buffer.concat(parts), len = []; let n = b.length; do { const x = n % 128; n = Math.floor(n / 128); len.push(n ? x | 128 : x); } while (n); return Buffer.concat([Buffer.from([head, ...len]), b]); };
// The packets in a buffer that are complete, and what is left over
function packets(buf) { const out = []; for (; ;) { let n = 0, k = 1, i = 1, x; do { if (i >= buf.length) return [out, buf]; x = buf[i++]; n += (x & 127) * k; k *= 128; if (i > 5) throw new Error('bad length'); } while (x & 128); if (buf.length < i + n) return [out, buf]; out.push([buf[0], buf.subarray(i, i + n)]); buf = buf.subarray(i + n); } }
const fits = (filter, topic) => filter === topic || filter.endsWith('/+') && topic.startsWith(filter.slice(0, -1)) && !topic.slice(filter.length - 1).includes('/');

// One server, kept connected while something listens
class Server {
  constructor(url, pool) { this.url = url; this.pool = pool; this.up = false; this.fails = 0; this.go(); }
  go() {
    if (this.gone) return; let ws; try { ws = this.ws = new WebSocket(this.url, 'mqtt'); } catch { return this.later(); } ws.binaryType = 'arraybuffer'; let buf = Buffer.alloc(0), over = false; const end = () => { if (over) return; over = true; clearTimeout(slow); clearInterval(this.beat); const was = this.up; this.up = false; try { ws.close(); } catch { } if (was) this.pool.changed(); this.later(); }, slow = setTimeout(end, 12e3); this.drop = end;
    ws.onopen = () => ws.send(packet(0x10, enc('MQTT'), Buffer.from([4, 2, 0, 60]), enc('cs' + crypto.randomBytes(9).toString('hex')))); ws.onerror = end; ws.onclose = end;
    ws.onmessage = e => { this.seen = Date.now(); try { let l; buf = Buffer.concat([buf, Buffer.from(e.data)]); if (buf.length > 4 * MAX) return end(); [l, buf] = packets(buf); for (const [h, b] of l) this.take(h, b, end, slow); } catch { end(); } };
  }
  take(h, b, end, slow) {
    const kind = h >> 4; if (kind === 2) { if (b[1]) return end(); clearTimeout(slow); this.up = true; this.fails = 0; this.seen = Date.now(); for (const f of this.pool.subs.keys()) this.sub(f); this.beat = setInterval(() => { if (Date.now() - this.seen > 75e3) return end(); this.raw(packet(0xc0, Buffer.alloc(0))); }, 25e3); this.beat.unref?.(); this.pool.changed(); }
    if (kind === 3) { const n = b.readUInt16BE(0), topic = b.toString('utf8', 2, 2 + n), at = 2 + n + (h & 6 ? 2 : 0); this.pool.got(topic, b.toString('utf8', at)); }
  }
  later() { if (this.gone || this.wait) return; this.wait = setTimeout(() => { this.wait = null; this.go(); }, Math.min(60e3, 1500 * 2 ** this.fails++)); this.wait.unref?.(); }
  raw(b) { if (this.ws?.readyState === 1) this.ws.send(b); }
  sub(f) { this.raw(packet(0x82, Buffer.from([0, 1]), enc(f), Buffer.from([0]))); }
  unsub(f) { this.raw(packet(0xa2, Buffer.from([0, 2]), enc(f))); }
  close() { this.gone = true; clearTimeout(this.wait); this.raw(packet(0xe0, Buffer.alloc(0))); this.drop?.(); }
}
class Pool extends EventEmitter {
  constructor(urls = SERVERS) { super(); this.setMaxListeners(100); this.urls = urls; this.subs = new Map(); this.servers = []; }
  get up() { return this.servers.filter(s => s.up).length; }
  changed() { this.emit('state', this.up); }
  // Listens to a topic, and gives back the way to stop. Nothing is connected while nobody listens
  listen(filter, f) {
    clearTimeout(this.idle); const l = this.subs.get(filter); if (l) l.add(f); else { this.subs.set(filter, new Set([f])); for (const s of this.servers) if (s.up) s.sub(filter); } if (!this.servers.length) this.servers = this.urls.map(u => new Server(u, this));
    return () => { const l = this.subs.get(filter); if (!l?.delete(f) || l.size) return; this.subs.delete(filter); for (const s of this.servers) if (s.up) s.unsub(filter); if (!this.subs.size) { this.idle = setTimeout(() => this.close(), 5000); this.idle.unref?.(); } };
  }
  got(topic, text) { if (text.length <= MAX) for (const [f, l] of this.subs) if (fits(f, topic)) for (const g of [...l]) g(text, topic); }
  say(topic, text) { if (text.length > MAX) return 0; const b = packet(0x30, enc(topic), Buffer.from(text, 'utf8')); let n = 0; for (const s of this.servers) if (s.up) { s.raw(b); n++; } return n; }
  // Resolves once at least one server is reached, or with false after a while
  ready(ms = 8000) { return this.up ? Promise.resolve(true) : new Promise(r => { const f = () => { if (this.up) done(true); }, done = v => { clearTimeout(t); this.off('state', f); r(v); }, t = setTimeout(() => done(false), ms); this.on('state', f); }); }
  close() { const l = this.servers; this.servers = []; this.subs.clear(); for (const s of l) s.close(); }
}

// ---- something that looks like a socket, over the pool ----
// Every piece is signed with the party's key and numbered: strangers on the same server can neither join in, change anything nor play it again
class Line extends EventEmitter {
  constructor(pool, sign, into, out) { super(); Object.assign(this, { pool, sign, into, out }); this.n = 0; this.next = 0; this.held = new Map(); this.sent = []; this.destroyed = false; }
  setEncoding() { } setNoDelay() { }
  put(kind, text = '') { const n = this.n++, m = `${kind}${n}.${this.sign(`${this.out} ${kind}${n} ${text}`)}.${text}`; if (this.sent.length < 3) this.sent.push(m); this.pool.say(this.out, m); }
  write(t) { if (!this.destroyed) this.put('d', t); }
  repeat() { if (!this.heard) for (const m of this.sent) this.pool.say(this.out, m); }
  read(text) {
    const m = /^([odx])(\d{1,9})\.([\w-]{22})\.([\s\S]*)$/.exec(text); if (!m || this.destroyed) return; const n = Number(m[2]); if (this.sign(`${this.into} ${m[1]}${n} ${m[4]}`) !== m[3]) return;
    if (m[1] === 'o' && n < this.next) return this.repeat(); if (n < this.next || n > this.next + 200) return; this.held.set(n, m); // seen already, from another server
    while (this.held.has(this.next)) { const [, k, , , t] = this.held.get(this.next); this.held.delete(this.next++); if (k === 'x') return this.shut(); if (k === 'd') { this.heard = true; this.emit('data', t); } if (this.destroyed) return; }
    clearTimeout(this.gap); if (this.held.size) { this.gap = setTimeout(() => this.destroy(), 6000); this.gap.unref?.(); } // a piece went missing everywhere: start over
  }
  shut() { if (this.destroyed) return; this.destroyed = true; clearTimeout(this.gap); clearInterval(this.knock); this.stop?.(); setImmediate(() => this.emit('close')); }
  destroy() { if (this.destroyed) return; this.put('x'); this.shut(); }
}
const room = key => { const h = i => crypto.createHmac('sha256', Buffer.from(key, 'base64')).update('couchside ' + i).digest(), sub = h('sign'); return { base: 'cs/' + h('room').toString('hex').slice(0, 32), sign: t => crypto.createHmac('sha256', sub).update(t).digest('base64url').slice(0, 22) }; };
// The host's side: accept is called with a socket for everyone who knocks
function host(pool, key, accept) {
  const { base, sign } = room(key), lines = new Map(), off = pool.listen(`${base}/h/+`, (text, topic) => {
    const id = topic.split('/').pop(); if (!/^[0-9a-f]{24}$/.test(id)) return; let l = lines.get(id); if (!l) { if (text[0] !== 'o' || lines.size > 40) return; const m = /^o0\.([\w-]{22})\.$/.exec(text); if (!m || sign(`${topic} o0 `) !== m[1]) return; l = new Line(pool, sign, topic, `${base}/g/${id}`); lines.set(id, l); l.on('close', () => { const t = setTimeout(() => lines.delete(id), 60e3); t.unref?.(); }); l.read(text); return accept(l); } l.read(text);
  }); return () => { off(); };
}
function join(pool, key) {
  const { base, sign } = room(key), id = crypto.randomBytes(12).toString('hex'), l = new Line(pool, sign, `${base}/g/${id}`, `${base}/h/${id}`); l.stop = pool.listen(l.into, t => l.read(t)); let first = null;
  const knock = () => { if (l.heard || l.destroyed) return clearInterval(l.knock); if (!pool.up) return; if (first === null) { first = true; l.put('o'); } else pool.say(l.out, l.sent[0]); }; l.knock = setInterval(knock, 1500); l.knock.unref?.(); pool.ready().then(() => setTimeout(knock, 60)); return l;
}
module.exports = { Pool, Line, host, join, SERVERS, packet, packets, enc };
