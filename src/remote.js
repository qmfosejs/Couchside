'use strict';
// Lets a paired phone act as a remote and stay in sync. Only runs once someone connects a phone.
const http = require('http'), os = require('os'), path = require('path'), crypto = require('crypto');
const link = require('./core/link'), { inside, Pace } = require('./core/safe');
const PORT = 47816;

class Remote {
  // host: { store, emit, handle(message, phone) }
  constructor(host) { Object.assign(this, host); this.pair = null; this.server = null; this.seen = new Map(); this.live = new Map(); this.pace = new Pace(600, 60e3); this.tries = new Pace(20, 60e3); } // live: keys kept only until restart, for a PC that cannot store them safely
  get phones() { return this.store.data.phones ||= []; }
  start() {
    if (this.server) return this.ready;
    this.store.data.pcId ||= crypto.randomUUID(); const s = this.server = http.createServer((q, r) => this.serve(q, r)); s.requestTimeout = 30e3; s.headersTimeout = 10e3; s.maxConnections = 40;
    this.ready = new Promise((ok, no) => { s.once('listening', ok); s.once('error', e => { this.server = null; no(e.code === 'EADDRINUSE' ? new Error('Another program is using the connection phones need. Restart your PC and try again.') : e); }); s.listen(this.port || PORT); }); this.ready.then(() => this.announce(), () => { });
    return this.ready;
  }
  // For phones and the Firefox add-on that are connected already. The place may still be taken for a moment after a restart, so it keeps trying
  async keepOn(wait = 15e3) { for (let n = 1; ; n++) { try { await this.start(); this.note?.('listening', { tries: n }); return true; } catch (e) { if (n === 1) this.note?.('could not listen', { why: e.code || e.message }); } await new Promise(ok => setTimeout(ok, wait).unref?.()); } }
  stop() { this.server?.close(); this.server?.closeAllConnections?.(); this.server = null; this.mdns?.destroy(); this.mdns = null; }
  address() { const good = Object.entries(os.networkInterfaces()).filter(([n]) => !/vethernet|virtual|vmware|docker|loopback|wsl|tailscale|zerotier/i.test(n)).flatMap(([, l]) => l).filter(i => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')).map(i => i.address); return good.find(a => /^192\.168\.|^10\./.test(a)) || good[0] || null; }
  announce() {
    try { this.mdns = require(path.join(__dirname, '../vendor/mdns.js'))(); } catch { return; } const m = this.mdns; m.on('error', () => { }); m.on('warning', () => { });
    const type = '_couchside._tcp.local', name = `${os.hostname().replace(/\./g, ' ')}.${type}`, host = `couchside-${this.store.data.pcId.slice(0, 8)}.local`;
    m.on('query', q => { if (!q.questions.some(x => [type, name, host].includes(x.name))) return; const ip = this.address(); if (ip) m.respond({ answers: [{ name: type, type: 'PTR', ttl: 120, data: name }, { name, type: 'SRV', ttl: 120, data: { port: this.port || PORT, target: host } }, { name, type: 'TXT', ttl: 120, data: [`id=${this.store.data.pcId}`] }, { name: host, type: 'A', ttl: 120, data: ip }] }); });
  }
  // ---- connecting a phone: open for three minutes after someone asks for it on the PC ----
  async openPairing(kind = 'phone') { await this.start(); this.pair = { until: Date.now() + 180e3, kind }; return { address: this.address(), name: os.hostname() }; }
  closePairing() { this.pair = null; if (!this.phones.length) this.stop(); }
  answer(yes) {
    const p = this.pair; if (!p?.code || p.state !== 'ask') return; p.state = yes ? 'yes' : 'no'; if (!yes) { setTimeout(() => { if (this.pair === p) this.closePairing(); }, 4000); return; }
    p.id = crypto.randomUUID(); this.live.set(p.id, p.key); this.store.data.phones = [...this.phones, { id: p.id, kind: p.kind, name: p.name, key: this.seal(p.key), at: Date.now(), last: 0 }].slice(-8); this.store.save(); this.emit('phones', this.list());
  }
  list(kind = 'phone') { return this.phones.filter(p => (p.kind || 'phone') === kind).map(({ id, name, at, seen }) => ({ id, name, at, seen: seen || null })); }
  forget(id) { this.store.data.phones = this.phones.filter(p => p.id !== id); this.live.delete(id); this.store.save(); return this.list(); } // keeps listening until restart, so that phone hears it was removed
  async serve(q, r) {
    const done = (code, o) => { if (!r.writableEnded) r.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(o)); };
    try {
      if (q.method !== 'POST' || q.headers['x-couchside'] !== '1') return done(404, {}); // web pages cannot send this header without asking
      // Phones are on the same Wi-Fi. Anyone else, and anyone in a hurry, is turned away before a word is read
      const from = q.socket.remoteAddress || ''; if (!inside(from) || !this.pace.ok(from) || /^\/pair[12]$/.test(q.url) && !this.tries.ok(from)) { q.resume(); return done(429, {}); } const most = q.url === '/x' && this.phones.length ? 12e6 : 8e3;
      const parts = []; let n = 0; for await (const c of q) { n += c.length; if (n > most) return q.destroy(); parts.push(c); }
      const m = JSON.parse(Buffer.concat(parts).toString() || '{}'), p = this.pair && this.pair.until > Date.now() ? this.pair : null;
      if (q.url === '/hello') return done(200, { app: 'couchside', name: os.hostname(), id: this.store.data.pcId, pairing: !!p && !p.phonePub });
      if (q.url === '/pair1') { if (!p || p.phonePub || typeof m.pub !== 'string' || m.pub.length > 200) return done(403, { error: 'closed' }); p.phonePub = m.pub; p.name = String(m.name || 'Phone').slice(0, 40); p.mine = await link.keys(); p.nonce = link.b64(link.random(16)); return done(200, { commit: await link.commit(p.mine.pub, p.nonce) }); }
      if (q.url === '/pair2') { if (!p?.mine || p.code || typeof m.nonce !== 'string') return done(403, { error: 'closed' }); p.key = await link.secret(p.mine.priv, p.phonePub, p.mine.pub, p.phonePub); p.code = await link.digits(p.mine.pub, p.phonePub, p.nonce, m.nonce); p.state = 'ask'; this.emit('pair-ask', { name: p.name, code: p.code, kind: p.kind }); return done(200, { pub: p.mine.pub, nonce: p.nonce }); }
      if (q.url === '/pair3') { if (!p?.key) return done(403, { error: 'closed' }); const w = await link.unlock(p.key, 'pair', m.box); if (w !== 'ready?') return done(403, {}); const out = { state: p.state, id: p.id, pc: this.store.data.pcId, name: os.hostname() }; if (p.state === 'yes') { this.pair = null; this.emit('pair-done', { name: p.name }); } return done(200, { box: await link.lock(p.key, 'pair', out) }); }
      if (q.url === '/x') {
        const f = this.phones.find(x => x.id === m.id), key = f && (this.unseal(f.key) || this.live.get(f.id)); if (!key) { this.note?.('turned away', { known: !!f }); return done(401, { error: 'unknown' }); } const no = Number(m.n); let msg; try { msg = await link.unlock(key, `phone ${f.id} ${no}`, m.box); } catch { return done(401, { error: 'unknown' }); }
        const seen = this.seen.get(f.id) || this.seen.set(f.id, new Set()).get(f.id); if (!(no > (f.last || 0) - 30e3) || seen.has(no) || (!seen.size && no <= (f.last || 0))) return done(409, { error: 'old', last: f.last }); seen.add(no); if (seen.size > 2000) seen.delete(seen.values().next().value);
        f.last = Math.max(f.last || 0, no); if (Date.now() - (f.seen || 0) > 60e3) { f.seen = Date.now(); this.store.soon(); }
        let out; try { out = { value: await this.handle(msg, f) ?? null }; } catch (e) { out = { error: e.message }; } return done(200, { box: await link.lock(key, `pc ${f.id} ${no}`, out) });
      }
      done(404, {});
    } catch { done(400, { error: 'bad' }); }
  }
}
module.exports = { Remote, PORT };
