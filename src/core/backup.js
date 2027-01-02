'use strict';
// A backup: everything people made or chose in Couchside, in one file that only opens with its password.
// Sign-ins are locked to a PC by Windows. They are opened on the way in, travel inside the locked file, and are locked again to the PC that takes them.
const crypto = require('crypto'), zlib = require('zlib'), { climb, join, parse, LATEST } = require('./migrations');
const N = 131072, V = 1, LABEL = Buffer.from('couchside-backup-1'), MOST = 6, BIG = 300e6, SHORT = 12;
// What belongs to one PC and not to the people: paired phones, window places, the way back to an older version, problem reports, the backup's own settings
const STAYS = ['phones', 'pcId', 'upgrade', 'mini', 'reports', 'tries', 'backup', 'version', 'kept', 'addonHomes', 'homeAllowed', 'addonsHeld', 'linksHeld', 'opened'];
const DAMAGED = 'This backup is damaged. Nothing was changed.', b64 = b => Buffer.from(b).toString('base64url'), un = s => Buffer.from(String(s || ''), 'base64url');

// ---- the lock ----
const slow = (pw, salt) => new Promise((ok, no) => crypto.scrypt(String(pw).normalize('NFKC'), salt, 32, { N, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }, (e, k) => e ? no(e) : ok(k)));
// The key made from a password. The weekly backup keeps this, and never the password
async function keyFrom(pw) { if (String(pw || '').length < SHORT) throw new Error(`Use at least ${SHORT} characters for this password.`); const salt = crypto.randomBytes(16); return { salt: b64(salt), key: b64(await slow(pw, salt)) }; }
function lock(inside, k) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', un(k.key), iv); c.setAAD(LABEL); const body = Buffer.concat([c.update(zlib.gzipSync(JSON.stringify(inside))), c.final()]); return JSON.stringify({ couchside: 'backup', v: V, salt: k.salt, iv: b64(iv), tag: b64(c.getAuthTag()), data: b64(body) }); }
async function unlock(text, pw) {
  let j = null; try { j = JSON.parse(text); } catch { /* said below */ } if (j?.couchside === 'invite backup') throw new Error('That is a backup of your invite key. Bring it back under Settings, Invites.'); if (j?.couchside !== 'backup') throw new Error('That is not a whole Couchside backup. Nothing was changed.'); if (j.v > V) throw newer();
  if (un(j.salt).length !== 16 || un(j.iv).length !== 12 || un(j.tag).length !== 16) throw new Error(DAMAGED); let raw; const key = await slow(pw, un(j.salt));
  try { const d = crypto.createDecipheriv('aes-256-gcm', key, un(j.iv), { authTagLength: 16 }); d.setAAD(LABEL); d.setAuthTag(un(j.tag)); raw = Buffer.concat([d.update(un(j.data)), d.final()]); } catch { throw new Error('That password does not open this backup, or the file is damaged. Nothing was changed.'); }
  try { return check(JSON.parse(zlib.gunzipSync(raw, { maxOutputLength: BIG }).toString('utf8'))); } catch (e) { if (e.newer) throw e; throw new Error(DAMAGED); }
}
const newer = () => Object.assign(new Error('This backup was made by a newer Couchside. Update Couchside first, then try again.'), { newer: true });
function check(x) { if (!x || typeof x !== 'object' || !x.data) throw new Error(DAMAGED); if (Number(x.data.version) > LATEST) throw newer(); const data = parse(JSON.stringify(x.data)); if (!data || !data.profiles.length || data.profiles.length > MOST || !data.profiles.every(p => p && typeof p.id === 'string' && typeof p.name === 'string')) throw new Error(DAMAGED); return { ...x, data }; }

// ---- sign-ins ----
const walk = (x, f) => { const y = f(x); if (y !== undefined) return y; if (Array.isArray(x)) return x.map(v => walk(v, f)); if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v, f)])); return x; };
// lost counts sign-ins that Windows could not open. Those have to be connected again
function loose(x, unseal) { let lost = 0; const out = walk(x, v => { if (typeof v !== 'string' || !v.startsWith('enc:')) return undefined; const open = unseal(v); if (open === null || open === undefined) { lost++; return null; } return { $open: open }; }); return { out, lost }; }
function bind(x, seal) { let lost = 0; const out = walk(x, v => { if (!v || typeof v !== 'object' || Array.isArray(v) || !Object.hasOwn(v, '$open')) return undefined; const s = seal(v.$open); if (!s) { lost++; return null; } return s; }); return { out, lost }; }

// ---- in and out ----
// saved: the list of downloaded titles, never the files. entry: the sealed invite code, if there is one
function pack({ data, saved, entry, app, now = Date.now() }, unseal) {
  const all = Object.fromEntries(Object.entries(data).filter(([k]) => !STAYS.includes(k))), l = loose({ data: all, entry: entry || null }, unseal);
  const lists = Object.fromEntries(Object.entries(saved?.lists || {}).filter(([id]) => data.profiles.some(p => p.id === id)).map(([id, l]) => [id, l.map(({ id, item, video, at, resolution, most }) => ({ id, item, video, at, resolution, most }))]));
  return { made: now, app, lost: l.lost, data: { ...l.out.data, version: data.version }, entry: l.out.entry, saved: { lists, prefs: saved?.prefs || {} } };
}
const about = x => ({ made: x.made, app: x.app, lost: x.lost || 0, profiles: x.data.profiles.map(p => ({ id: p.id, name: p.name, color: p.color, pic: p.pic || null, kid: !!p.kid })), addons: x.data.addons.length, titles: Object.values(x.saved?.lists || {}).reduce((n, l) => n + l.length, 0) });

const newest = (a, b) => { const o = { ...a }; for (const [k, x] of Object.entries(b || {})) if (!o[k] || (x?.at || 0) > (o[k]?.at || 0)) o[k] = x; return o; }, both = (a, b, key) => { const have = new Set((a || []).map(key)); return [...a || [], ...(b || []).filter(x => !have.has(key(x)))]; };
// Two states of the same people. What is here stays, what only the backup has is added, and of the same thing the newer one counts
function combine(here, there) {
  const now = structuredClone(here), old = structuredClone(there); const extra = old.profiles.filter(p => !now.profiles.some(x => x.id === p.id)).length;
  if (now.profiles.length + extra > MOST) throw new Error(`Together that would be ${now.profiles.length + extra} profiles, and ${MOST} is the limit. Delete one first, or replace everything instead.`);
  join(now, structuredClone(old), { addons: [], keys: [], profiles: [] });
  for (const o of old.profiles) {
    const p = now.profiles.find(x => x.id === o.id), mine = here.profiles.find(x => x.id === o.id); if (!mine) continue;
    if (o.shows || p.shows) { const all = p.shows ||= {}; for (const [ref, x] of Object.entries(o.shows || {})) { const m = all[ref]; if (!m) { all[ref] = x; continue; } const a = (x.at || 0) > (m.at || 0) ? x : m, b = a === x ? m : x; all[ref] = { ...b, ...a, eps: newestDays(a.eps, b.eps), first: Math.min(a.first || Infinity, b.first || Infinity) || a.at }; if (!Number.isFinite(all[ref].first)) delete all[ref].first; } }
    if (o.music && p.music) { const m = p.music, t = o.music; m.stations = both(m.stations, t.stations, x => x.id); m.recent = both(m.recent, t.recent, x => x.id || x); for (const k of ['taste']) if (t[k] && !Array.isArray(t[k])) m[k] = { ...t[k], ...m[k] }; else if (t[k]) m[k] = both(m[k], t[k], x => x.id || x); }
    for (const [k, v] of Object.entries(o)) if (p[k] === undefined || p[k] === null) p[k] = v; // whatever is only in the backup
  }
  for (const [k, v] of Object.entries(old)) if (!STAYS.includes(k) && (now[k] === undefined || now[k] === null)) now[k] = v; return now;
}
const newestDays = (a, b) => { if (!a || !b || typeof a !== 'object') return a || b; const o = { ...b }; for (const [k, v] of Object.entries(a)) o[k] = v; return o; };

// here: what is on this PC. mode: replace or combine. twin: the other computer stays in use, so this one gets friend codes of its own
function bring(here, inside, { mode, twin, seal }) {
  const b = bind({ data: climb(inside.data), entry: inside.entry }, seal), from = b.out.data;
  if (twin) for (const p of from.profiles) { if (mode === 'combine' && here.profiles.some(x => x.id === p.id)) continue; if (p.post) p.post = { ...p.post, key: null, out: [], asks: [], had: [], since: 0 }; delete p.fid; for (const f of p.friends || []) delete f.back; }
  const data = mode === 'combine' ? combine(here, from) : from; for (const k of STAYS) if (k !== 'version') { if (here[k] === undefined) delete data[k]; else data[k] = here[k]; } data.version = LATEST;
  return { data, entry: b.out.entry, lost: b.lost + (inside.lost || 0) };
}
// The downloads list for this PC: the titles come back as "can be fetched again", because the files did not travel
function lists(here, inside, mode) { const out = { v: here?.v || 1, blobs: mode === 'combine' ? here?.blobs || {} : {}, lists: mode === 'combine' ? { ...here?.lists } : {}, prefs: { ...inside?.prefs, ...mode === 'combine' && here?.prefs } }; for (const [id, l] of Object.entries(inside?.lists || {})) { const have = out.lists[id] || [], k = e => `${e.item?.ref}|${e.video?.id || ''}`; out.lists[id] = [...have, ...l.filter(e => e?.item?.ref && !have.some(x => k(x) === k(e))).map(e => ({ ...e, state: 'missing', blob: null }))]; } return out; }
module.exports = { keyFrom, lock, unlock, pack, about, bring, combine, lists, loose, bind, STAYS, MOST, V };
