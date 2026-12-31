'use strict';
// Links from Torrentio, Comet and the like only point the way: every use asks TorBox or Debrid anew, which takes seconds and is refused after a few times.
// So the way is asked once and kept for a while. Whoever opens the file gets a link on this PC that leads there right away, and still works hours later, because the way is asked again when it is old.
const crypto = require('crypto');
module.exports = function createWays(find, { fresh = 10 * 60e3, old = 3 * 3600e3, most = 60, now = () => Date.now() } = {}) {
  const known = new Map(), keys = new Map(); // address → { to, at, ask }, key → address
  async function lead(url) {
    let e = known.get(url); if (!e) { known.set(url, e = { to: null, at: 0, ask: null }); while (known.size > most) known.delete(known.keys().next().value); }
    if (e.to && now() - e.at < fresh) return e.to;
    e.ask ||= Promise.resolve().then(() => find(url)).then(to => { if (to) { e.to = to; e.at = now(); } return to; }).finally(() => { e.ask = null; });
    try { const to = await e.ask; if (to) return to; } catch (x) { if (!(e.to && now() - e.at < old)) throw x; } return e.to && now() - e.at < old ? e.to : null; // refused just now: the last way is still good for a while
  }
  const forget = url => { const e = known.get(url); if (e) { e.to = null; e.at = 0; } };
  const here = url => { for (const [k, u] of keys) if (u === url) return k; const k = crypto.randomBytes(16).toString('hex'); keys.set(k, url); while (keys.size > most * 3) keys.delete(keys.keys().next().value); return k; };
  // Answers a request for /way/<key>
  async function serve(q, r, key) { const url = keys.get(key); if (!url) return void r.writeHead(404).end(); let to = null; try { to = await lead(url); } catch { /* the link itself then */ } r.writeHead(302, { location: to || url, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'access-control-allow-origin': '*' }).end(); }
  return { lead, forget, here, serve };
};
