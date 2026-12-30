'use strict';
// Many add-on links hold their owner's settings, even keys to paid accounts. Inside the app they are ordinary links. In every file Couchside writes for itself
// they stand as "lnk:…", and the links are in a list at the end of the file that only this Windows account can open.
// Whatever goes wrong here may never cost anybody an add-on: a link that cannot be locked is written the way it always was, and one that cannot be opened is kept as it is.
const crypto = require('crypto'); const PLAIN = /^(stremio|addons?|api|v\d{1,2})$/i, TOKEN = /^lnk:[0-9a-f]{32}$/, END = /\/manifest\.json(?:[?#]|$)/i;
let lock = null, open = null; const made = new Map(); // link → { id, sealed }, so Windows is asked once for each
// d: { encrypt(text) → 'enc:…' or null, decrypt('enc:…') → text }. Without it, as on the phone, nothing is changed
const use = d => { lock = d?.encrypt || null; open = d?.decrypt || null; made.clear(); };
// Has more in it than the name of a site and everyday folders
function secret(url) { if (typeof url !== 'string' || url.length > 8000 || !/^https?:\/\//i.test(url) || !END.test(url)) return false; let u; try { u = new URL(url); } catch { return false; } return !!(u.username || u.password || u.search || u.hash) || !u.pathname.replace(/\/manifest\.json$/i, '').split('/').filter(Boolean).every(f => PLAIN.test(f)); }
const idOf = url => 'lnk:' + crypto.createHash('sha256').update('couchside-link\n' + url).digest('hex').slice(0, 32);
function sealed(url) {
  const had = made.get(url); if (had) return had; let s = null; try { s = lock(url); if (typeof s !== 'string' || !s.startsWith('enc:') || open(s) !== url) s = null; } catch { s = null; } // opened again at once: a lock nobody can open is worse than none
  if (!s) return null; const x = { id: idOf(url), sealed: s }; if (made.size > 2000) made.clear(); made.set(url, x); return x;
}
// The text to write. around: puts the data into something larger, as the copies do
function text(data, around = x => x) {
  const { linksHeld, addonsHeld, ...rest } = data || {}; if (!lock || !open) return JSON.stringify(around(data)); const links = { ...linksHeld };
  const swap = v => { if (typeof v !== 'string' || !secret(v)) return v; const s = sealed(v); if (!s) return v; links[s.id] = s.sealed; return s.id; };
  const out = JSON.parse(JSON.stringify(rest), (_k, v) => swap(v)); if (addonsHeld?.length) out.addons = [...out.addons || [], ...addonsHeld]; if (Object.keys(links).length) out.links = links; return JSON.stringify(around(out));
}
// What was read, with its links back. An older file has none, and passes through as it is
function read(data) {
  if (!data || typeof data !== 'object' || !data.links || typeof data.links !== 'object') return data; const { links, ...rest } = data, known = new Map(), held = {};
  for (const [id, s] of Object.entries(links)) { let u = null; try { u = open && typeof s === 'string' ? open(s) : null; } catch { u = null; } if (typeof u === 'string' && idOf(u) === id) { known.set(id, u); if (lock) made.set(u, { id, sealed: s }); } else held[id] = s; }
  const back = v => Array.isArray(v) ? v.map(back) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, back(x)])) : typeof v === 'string' && TOKEN.test(v) ? known.get(v) ?? v : v, out = back(rest);
  if (Array.isArray(out.addons)) { const shut = out.addons.filter(a => TOKEN.test(a?.url || '')); if (shut.length) { out.addonsHeld = shut; out.addons = out.addons.filter(a => !shut.includes(a)); }
    const seen = new Set(); out.addons = out.addons.filter(a => !secret(a?.url) || !seen.has(a.url) && !!seen.add(a.url)); // it may have been added again while its lock would not open
  } if (Object.keys(held).length) out.linksHeld = held; return out;
}
module.exports = { use, text, read, secret, idOf, TOKEN };
