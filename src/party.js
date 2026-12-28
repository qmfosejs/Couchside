'use strict';
// A watch party. Whoever starts it hosts it from their own PC, only while it runs. Everything sent is encrypted with a key that is only in the invite.
// Friends meet through servers both sides connect out to, which works with any router and provider. Only when none of those answers is the router asked to let friends in.
const net = require('net'), crypto = require('crypto'); const link = require('./core/link'), invite = require('./core/invite'), { Follow, Lead } = require('./core/party-sync'), { Door } = require('./upnp'), relay = require('./relay'), { Pace } = require('./core/safe');
const PORT = 47820, MOST = 8, WHY = { 'router-silent': 'Friends in other homes can’t connect right now, because the servers that bring you together are not answering. Check your internet, or try again in a few minutes.', 'router-refused': 'Friends in other homes can’t connect right now, because the servers that bring you together are not answering. Check your internet, or try again in a few minutes.', 'provider-blocks': 'Friends in other homes can’t connect right now, because the servers that bring you together are not answering. Check your internet, or try again in a few minutes.' };

// One encrypted line of text per message, numbered so that none can be repeated or moved
class Wire {
  constructor(sock, key, nonce, host) { Object.assign(this, { sock, key, nonce, host }); this.out = 0; this.in = 0; this.buf = ''; this.sending = Promise.resolve(); this.reading = Promise.resolve(); sock.setEncoding('utf8'); sock.setNoDelay(true); }
  send(m) { const n = this.out++; this.sending = this.sending.then(async () => { const t = await link.lock(this.key, `${this.nonce} ${this.host ? 'h' : 'g'} ${n}`, m); if (!this.sock.destroyed) this.sock.write(t + '\n'); }).catch(() => { }); return this.sending; }
  feed(d, got) { this.buf += d; if (this.buf.length > 64e3) return this.sock.destroy(); let i; while ((i = this.buf.indexOf('\n')) >= 0) { const l = this.buf.slice(0, i), n = this.in++; this.buf = this.buf.slice(i + 1); this.reading = this.reading.then(async () => { const m = await link.unlock(this.key, `${this.nonce} ${this.host ? 'g' : 'h'} ${n}`, l); if (m && typeof m === 'object') got(m); }).catch(() => this.sock.destroy()); } }
}

class Party {
  // d: { emit(name, data), me() → { fid, name }, read() → player now, apply(what), say(text), openContent(content, at), met(friend), local() → LAN address, router (for tests) }
  constructor(d) { this.d = d; this.role = null; }
  get on() { return !!this.role; }
  state() { const r = this.role; return r ? { role: r, id: this.id, host: r === 'host' ? this.d.me().name : this.hostName, members: this.members(), content: this.content, title: invite.nameOf(this.content), onlyHost: this.onlyHost, hold: (r === 'host' ? this.lead?.s : this.s)?.hold || [], link: r === 'host' ? this.link() : null, reach: this.reach || null, problem: this.problem || null } : null; }
  members() { return this.role === 'host' ? [{ id: 'host', name: this.d.me().name, host: true }, ...[...this.guests.values()].map(g => ({ id: g.id, name: g.name, away: g.away }))] : this.list || []; }
  why(code) { return WHY[code] || WHY['router-refused']; }
  tell() { this.d.emit('party', this.state()); }

  // ---- hosting ----
  async host({ id, key, port, content } = {}) {
    if (this.role === 'host') return this.state(); if (this.role) this.leave(); this.role = 'host'; this.id = id || crypto.randomUUID(); this.key = key || link.b64(link.random(32)); this.guests = new Map(); this.loose = new Set(); this.lead = new Lead(); this.me = new Follow(); this.content = content || null; this.onlyHost = false; this.problem = null; this.reach = 'checking';
    const run = this.run = {}, s = this.server = net.createServer(c => this.accept(c)); const listen = p => new Promise((ok, no) => { s.once('error', no); s.listen(p, () => { s.off('error', no); ok(); }); });
    try { try { await listen(port || this.d.port?.() || PORT); } catch (e) { if (e.code !== 'EADDRINUSE') throw e; await listen(0); } } catch (e) { this.role = null; throw new Error('Couchside could not start the party. Restart it and try again.'); } s.on('error', () => { }); this.port = s.address().port; this.tick(); this.timer = setInterval(() => this.tick(), 300); this.tell();
    // Friends in the same home can connect right away; the router decides about everyone else
    const ask = () => { const door = this.door = new Door(), local = this.d.local(); door.open(this.port, local, this.d.router).then(r => { if (this.run !== run) return door.close(); this.address = r.address; this.reach = 'open'; this.tell(); }, e => { if (this.run !== run) return; this.reach = 'home'; if (this.pool?.up) return; this.problem = WHY[e.message] || WHY['router-refused']; this.tell(); }); };
    const pool = this.pool = this.d.relay; if (!pool) { ask(); return this.state(); } this.unmeet = relay.host(pool, this.key, c => this.run === run ? this.accept(c) : c.destroy());
    const met = this.met = () => { if (this.run === run && pool.up && this.reach !== 'open') { this.reach = 'open'; this.problem = null; this.tell(); } }; pool.on('state', met); met(); pool.ready().then(ok => { if (this.run === run && !ok) ask(); }); return this.state();
  }
  addresses() { return [...new Set([this.address, this.d.local()].filter(Boolean))]; }
  link(when = 0) { const a = this.addresses(); return a.length || this.pool ? invite.party({ meet: !!this.pool, host: this.d.me().name, fid: this.d.me().fid, id: this.id, key: this.key, addresses: a, port: this.port, when, content: this.content && invite.content(this.content) }) : null; }
  accept(c) {
    c.on('error', () => { }); if (this.loose.size > 20 || this.guests.size >= MOST) return c.destroy(); this.loose.add(c); const nonce = crypto.randomBytes(16).toString('hex'), w = new Wire(c, this.key, nonce, true), slow = setTimeout(() => c.destroy(), 10e3), pace = new Pace(120, 10e3); let g = null; c.write(JSON.stringify({ couchside: 1, n: nonce }) + '\n');
    c.on('data', d => w.feed(d, m => {
      if (!pace.ok()) return c.destroy(); // nobody presses pause twelve times a second
      if (!g) { if (!m.hello || !/^[\w-]{8,40}$/.test(m.hello.id || '')) return c.destroy(); clearTimeout(slow); this.loose.delete(c); const id = m.hello.id; this.guests.get(id)?.wire.sock.destroy(); g = { id, name: invite.str(m.hello.name, 24) || 'A friend', wire: w, last: Date.now() }; this.guests.set(id, g); this.d.met({ fid: id, name: g.name }); this.d.say(`${g.name} joined`); w.send({ hi: { name: this.d.me().name, fid: this.d.me().fid }, list: this.members(), content: this.content, s: this.lead.s, only: this.onlyHost, now: Date.now() }); this.roll(`${g.name} joined`, id); return; }
      g.last = Date.now(); if (m.ping) return w.send({ pong: m.ping, now: Date.now() }); if (m.away !== undefined) { g.away = !!m.away; if (g.away && this.lead.gone(g.id, Date.now())) this.push(); return this.roll(); }
      if (m.wait !== undefined) { if (this.lead.hold(g.id, g.name, !!m.wait, Date.now())) this.push(m.wait ? `Waiting for ${g.name}` : null); return; }
      if (m.need) { if (Date.now() - (g.needed || 0) < 3000) return; g.needed = Date.now(); Promise.resolve(this.d.ware?.()).catch(() => null).then(a => w.send({ ware: a || 0 })); return; }
      if (m.act && !this.onlyHost) this.did(m, g.name, g.id);
    }));
    c.on('close', () => { clearTimeout(slow); this.loose?.delete(c); if (g && this.guests?.get(g.id) === g) { this.guests.delete(g.id); if (this.lead.gone(g.id, Date.now())) this.push(); this.d.say(`${g.name} left`); this.roll(`${g.name} left`); } });
  }
  did(m, name, by) { const s = this.lead.act(m, Date.now()); if (!s) return; this.push(`${name} ${m.act === 'pause' ? 'paused' : m.act === 'play' ? 'pressed play' : 'skipped'}`, by, m.n); }
  all(m, but) { for (const g of this.guests.values()) if (g.id !== but) g.wire.send(m); }
  roll(say, but) { this.all({ list: this.members(), say }, but); this.tell(); }
  // Tells everyone, this PC included, how things stand now
  push(say, by, n) { const s = this.lead.s; this.all({ s, say }, by); if (by && by !== 'host') this.guests.get(by)?.wire.send({ s, yours: n || 0 }); if (by === 'host') this.me.guess = null; else this.d.apply(this.me.take(s, Date.now())); if (say && !say.startsWith(this.d.me().name + ' ')) this.d.say(say); this.tell(); }
  async tick() {
    if (this.busy) return; this.busy = true; try { const l = await this.d.read(), now = Date.now(); if (this.role !== 'host') return;
      for (const g of this.guests.values()) if (now - g.last > 30e3) g.wire.sock.destroy(); if (this.lead.tick(now)) this.push();
      if (l && l.key !== this.lead.s.key) { if (l.loading || !l.content) return; this.content = l.content; this.me = new Follow(); this.me.prev = { time: l.time, now, paused: l.paused }; this.lead.load(l.key, l.time, now, l.paused); this.all({ load: invite.content(l.content), s: this.lead.s }); return this.tell(); }
      if (!l) { if (this.lead.s.key) { this.lead.s = { key: null, paused: true, time: 0, at: now, hold: [] }; this.all({ s: this.lead.s, idle: true }); this.tell(); } return; }
      const r = this.me.step(l, this.lead.s, now); if (r.do) this.d.apply(r.do); if (r.say?.act) this.did(r.say, this.d.me().name, 'host'); else if (r.say) { if (this.lead.hold('host', this.d.me().name, r.say.wait, now)) this.push(r.say.wait ? `Waiting for ${this.d.me().name}` : null); }
    } finally { this.busy = false; }
  }
  control(only) { if (this.role !== 'host') return; this.onlyHost = !!only; this.all({ only: this.onlyHost, say: only ? `Only ${this.d.me().name} can pause and skip now` : 'Everyone can pause and skip now' }); this.tell(); }

  // ---- joining ----
  async join(p) {
    if (this.on) await this.end(); this.role = 'guest'; Object.assign(this, { id: p.id, key: p.key, hostName: p.host, content: p.content, list: [], onlyHost: false, problem: null, reach: 'joining', s: null, offset: 0, best: Infinity, me: new Follow() }); const run = this.run = {}; this.tell();
    const w = await this.dial(p, run).catch(e => { if (this.run === run) { this.role = null; this.run = null; this.tell(); } throw e; }); if (this.run !== run) { w.sock.destroy(); throw new Error('Cancelled.'); } this.wire = w; this.reach = 'open'; this.again = p; this.wake(w, run); this.timer = setInterval(() => this.follow(), 300); this.pinger = setInterval(() => w.send({ ping: Date.now() }), 7000); w.send({ ping: Date.now() }); setTimeout(() => w.send({ ping: Date.now() }), 1200); setTimeout(() => w.send({ ping: Date.now() }), 2400); return this.state();
  }
  // Tries every address at once. The first that proves it knows the key wins
  dial(p, run) {
    return new Promise((ok, no) => {
      let left = p.addresses.length + (this.d.relay && p.meet ? 1 : 0), done = false; const socks = [], fail = () => { if (--left <= 0 && !done) { done = true; clearTimeout(t); no(new Error(`Could not reach ${p.host}. Ask if the party is running, and for a fresh link.`)); } }, t = setTimeout(() => { if (done) return; done = true; socks.forEach(s => s.destroy()); no(new Error(`Could not reach ${p.host}. Ask if the party is running, and for a fresh link.`)); }, 15e3);
      if (!left) return no(new Error(`Could not reach ${p.host}. Ask for a fresh link.`)); const from = [...p.addresses.map(a => () => net.connect({ host: a, port: p.port })), ...(this.d.relay && p.meet ? [() => relay.join(this.d.relay, p.key)] : [])];
      for (const make of from) { const c = make(); socks.push(c); let w = null, first = '', dead = false; const end = () => { if (!dead) { dead = true; fail(); } }; c.setEncoding('utf8'); c.on('error', end); c.on('close', () => { end(); if (this.wire && this.wire === w) this.lost(run); });
        c.on('data', d => { if (w) return w.feed(d, m => { if (!done && m.hi) { done = true; clearTimeout(t); dead = true; socks.forEach(s => s !== c && s.destroy()); w.early = [m]; ok(w); return; } if (w.got) w.got(m); else w.early?.push(m); }); first += d; if (first.length > 500) return c.destroy(); const i = first.indexOf('\n'); if (i < 0) return; let j = null; try { j = JSON.parse(first.slice(0, i)); } catch { } if (!/^[0-9a-f]{32}$/.test(j?.n || '')) return c.destroy(); w = new Wire(c, p.key, j.n, false); const me = this.d.me(); w.send({ hello: { id: me.fid, name: me.name } }); }); }
    });
  }
  wake(w, run) { w.got = m => { if (this.run === run) this.hear(m); }; for (const m of w.early.splice(0)) w.got(m); }
  now() { return Date.now() + this.offset; }
  hear(m) {
    if (m.pong) { const rtt = Date.now() - m.pong; if (rtt < this.best + 20) { this.best = Math.min(this.best, rtt); this.offset = m.now + rtt / 2 - Date.now(); } return; }
    if (m.ware !== undefined) { this.onWare?.(m.ware && typeof m.ware === 'object' ? m.ware : null); return; }
    if (m.hi) { this.hostName = invite.str(m.hi.name, 24) || this.hostName; if (/^[\w-]{8,40}$/.test(m.hi.fid || '')) this.d.met({ fid: m.hi.fid, name: this.hostName }); this.offset = m.now - Date.now(); this.d.say(`You joined ${this.hostName}’s party`); }
    if (m.only !== undefined) this.onlyHost = !!m.only; if (Array.isArray(m.list)) this.list = m.list.slice(0, 12).map(x => ({ id: String(x.id).slice(0, 40), name: invite.str(x.name, 24), host: !!x.host, away: !!x.away })); if (m.say) this.d.say(invite.str(m.say, 120));
    if (m.s && typeof m.s === 'object') { const s = m.s; this.s = { key: s.key ? String(s.key).slice(0, 200) : null, paused: !!s.paused, time: Math.max(0, Number(s.time) || 0), at: Number(s.at) || 0, hold: (Array.isArray(s.hold) ? s.hold : []).slice(0, 9).map(x => invite.str(x, 24)) }; }
    const fresh = m.load || m.hi && m.s?.key && m.content; if (fresh) { const c = invite.content(fresh === m.load ? m.load : m.content); if (c) { this.content = c; this.me = new Follow(); this.d.openContent(c, Math.max(0, this.s ? this.s.time : 0)); } } else if (m.yours) this.me.answered(m.yours); else if (m.s && this.s.key) this.d.read().then(l => { if (l?.key === this.s?.key && !l.loading) this.d.apply(this.me.take(this.s, this.now())); });
    if (m.bye) { this.finish(); this.d.say('The party ended. Your video keeps playing for you.'); return; } this.tell();
  }
  async follow() { if (this.busy || !this.s) return; this.busy = true; try { const l = await this.d.read(); if (this.role !== 'guest' || !this.s) return; const r = this.me.step(l, this.s, this.now(), !this.onlyHost), away = !!this.s.key && !!r.away; if (away !== !!this.away) { this.away = away; this.wire?.send({ away }); this.tell(); } if (r.refused) this.d.say(`Only ${this.hostName} can pause and skip`); if (r.do) this.d.apply(r.do); if (r.say) this.wire?.send(r.say); } finally { this.busy = false; } }
  // Asks the host which add-on the title comes from. An older Couchside does not answer
  askWare() { if (this.role !== 'guest' || !this.wire) return Promise.resolve(null); return new Promise(ok => { const t = setTimeout(() => done(null), 9000), done = a => { clearTimeout(t); if (this.onWare === done) this.onWare = null; ok(a); }; this.onWare?.(null); this.onWare = done; this.wire.send({ need: 1 }); }); }
  rejoin() { if (this.role !== 'guest' || !this.content || !this.s?.key) return; this.me = new Follow(); this.d.openContent(invite.content(this.content), this.s.time); }
  lost(run) { if (this.run !== run || this.role !== 'guest') return; const p = this.again; this.wire = null; clearInterval(this.pinger); clearInterval(this.timer); this.d.say('Connection to the party was lost. Trying again.'); this.reach = 'joining'; this.tell(); let n = 0; const go = () => { if (this.run !== run) return; this.dial(p, run).then(w => { if (this.run !== run) return w.sock.destroy(); this.wire = w; this.reach = 'open'; this.best = Infinity; this.wake(w, run); this.timer = setInterval(() => this.follow(), 300); this.pinger = setInterval(() => w.send({ ping: Date.now() }), 5000); }, () => { if (this.run !== run) return; if (++n < 4) return setTimeout(go, 2500); this.finish(); this.d.say('The party ended, or the connection was lost. Your video keeps playing for you.'); }); }; setTimeout(go, 1000); }

  // ---- ending ----
  finish() { clearInterval(this.timer); clearInterval(this.pinger); this.run = null; this.role = null; this.wire?.sock.destroy(); this.wire = null; this.s = null; this.d.apply({ rate: 1 }); this.tell(); }
  leave() { if (this.role === 'guest') this.finish(); }
  async end() {
    if (this.role !== 'host') return this.leave(); this.all({ bye: true }); await Promise.all([...this.guests.values()].map(g => g.wire.sending)); clearInterval(this.timer); this.run = null; this.role = null; const s = this.server, gs = [...this.guests.values()], loose = [...this.loose]; this.server = null; this.unmeetSoon = this.unmeet; this.unmeet = null; if (this.met) { this.pool.off('state', this.met); this.met = null; } this.guests = new Map(); setTimeout(() => { gs.forEach(g => g.wire.sock.destroy()); loose.forEach(c => c.destroy()); this.unmeetSoon?.(); this.unmeetSoon = null; }, 300); s?.close(); this.address = null; this.d.apply({ rate: 1 }); this.tell(); await this.door?.close();
  }
}
module.exports = { Party, PORT, WHY };
