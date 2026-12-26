'use strict';
// The phone's end of the connection to a PC.
const link = require('./link');
class PcLink {
  // saved: { host, port, id, key, pc, name } once connected
  constructor(post, saved) { this.post = post; this.saved = saved || null; this.no = 0; }
  async call(at, route, body, ms) { const r = await this.post(`http://${at}${route}`, JSON.stringify(body || {}), ms); if (!r) throw new Error('away'); return r; }
  async hello(at) { const r = await this.call(at, '/hello', {}, 4000); if (r.body?.app !== 'couchside') throw new Error('away'); return r.body; }
  // show(code) puts the six digits on the phone; the person compares them on the PC
  async pair(at, phoneName, show, stopped = () => false) {
    const closed = 'On the PC, open Settings, then Phones, and press “Connect a phone”. Then try again here.', mine = await link.keys(), nonce = link.b64(link.random(16));
    const one = await this.call(at, '/pair1', { pub: mine.pub, name: phoneName }); if (one.status !== 200) throw new Error(closed); const two = await this.call(at, '/pair2', { nonce }); if (two.status !== 200) throw new Error(closed);
    if (await link.commit(two.body.pub, two.body.nonce) !== one.body.commit) throw new Error('The connection was tampered with. Try again on a network you trust.');
    const key = await link.secret(mine.priv, two.body.pub, two.body.pub, mine.pub); show(await link.digits(two.body.pub, mine.pub, two.body.nonce, nonce));
    for (let i = 0; i < 150 && !stopped(); i++) {
      const r = await this.call(at, '/pair3', { box: await link.lock(key, 'pair', 'ready?') }); if (r.status !== 200) throw new Error(closed); const s = await link.unlock(key, 'pair', r.body.box);
      if (s.state === 'no') throw new Error('The PC said no. Try again if that was a mistake.'); if (s.state === 'yes') { this.saved = { at, key, id: s.id, pc: s.pc, name: s.name }; return this.saved; }
      await new Promise(r => setTimeout(r, 1000));
    }
    throw new Error('Nobody answered on the PC. Try again.');
  }
  async ask(msg, ms = 12e3) {
    const s = this.saved; if (!s) throw new Error('Connect to a PC first.'); const n = this.no = Math.max(this.no + 1, Date.now());
    const r = await this.call(s.at, '/x', { id: s.id, n, box: await link.lock(s.key, `phone ${s.id} ${n}`, msg) }, ms);
    if (r.status === 401) { const e = new Error('This phone was removed on the PC. Connect it again.'); e.gone = true; throw e; } if (r.status === 409 && r.body?.last && !msg.again) { this.no = r.body.last; return this.ask({ ...msg, again: 1 }, ms); } if (r.status !== 200) throw new Error('The PC did not understand that. Update Couchside on both.');
    const out = await link.unlock(s.key, `pc ${s.id} ${n}`, r.body.box); if (out.error) throw new Error(out.error); return out.value;
  }
}
module.exports = { PcLink };
