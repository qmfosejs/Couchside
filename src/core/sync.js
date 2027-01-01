'use strict';
// Keeps a PC and a phone the same. Each remembers how things stood after the last sync ("base"), so a
// change, an addition and a removal on either side can all be told apart.
const INFO = ['name', 'color', 'pic', 'maxResolution', 'hdr', 'aim', 'skip', 'pip', 'even', 'tvQuality', 'controls', 'sidebar', 'tone', 'hero', 'votes', 'hidden', 'services', 'theme', 'posters', 'shopHour', 'shopWeather', 'rows', 'lang', 'langAnime', 'laterList', 'bells'];
const LISTS = { list: x => x.ref, follows: x => x.id, customRows: x => x.id };
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const pick = (o, ks) => Object.fromEntries(ks.filter(k => o[k] !== undefined && o[k] !== null).map(k => [k, o[k]]));
const sorted = o => o && typeof o === 'object' ? Array.isArray(o) ? o.map(sorted) : Object.fromEntries(Object.keys(o).sort().map(k => [k, sorted(o[k])])) : o;

function snapshot(data, unseal, readKey) {
  const profiles = {};
  for (const p of data.profiles) profiles[p.id] = { info: pick(p, INFO), progress: p.progress || {}, ratings: p.ratings || {}, langs: p.langs || {}, watch: p.watch || {}, seen: p.seen || {}, known: p.known || {}, reminders: p.reminders || {}, dismissed: Object.fromEntries((p.dismissed || []).map(k => [k, 1])), google: unseal(p.google) || null, ...Object.fromEntries(Object.keys(LISTS).map(k => [k, p[k] || []])) };
  return sorted(JSON.parse(JSON.stringify({ stremio: readKey() || null, order: data.profiles.map(p => p.id), addons: data.addons.map(a => ({ url: a.url, manifest: a.manifest, enabled: a.enabled !== false, fromAccount: !!a.fromAccount })), profiles })));
}
const one = (base, a, b) => same(a, b) ? a : same(a, base) ? b : same(b, base) ? a : a === undefined ? b : b === undefined ? a : (b?.at || 0) > (a?.at || 0) ? b : a;
function map(base = {}, a = {}, b = {}) { const out = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const v = one(base[k], a[k], b[k]); if (v !== undefined && v !== null) out[k] = v; } return out; }
function list(base = [], a = [], b = [], id, front) {
  const by = l => Object.fromEntries(l.map(x => [id(x), x])), m = map(by(base), by(a), by(b)), seen = new Set(a.map(id)), kept = a.filter(x => m[id(x)]).map(x => m[id(x)]), extra = b.filter(x => !seen.has(id(x)) && m[id(x)]).map(x => m[id(x)]);
  return front ? [...extra, ...kept] : [...kept, ...extra];
}
// Time spent watching adds up across both
function hours(base = {}, a = {}, b = {}) {
  const out = {}, add = (x, y, z) => Math.max(0, Math.round(((x || 0) + (y || 0) - (z || 0)) * 10) / 10);
  for (const d of new Set([...Object.keys(a), ...Object.keys(b)])) { const x = a[d] || {}, y = b[d] || {}, z = base[d] || {}, o = out[d] = { t: add(x.t, y.t, z.t), y: add(x.y, y.y, z.y) }; if (x.s || y.s) o.s = add(x.s, y.s, z.s); if (x.k || y.k) o.k = Object.fromEntries([...new Set([...Object.keys(x.k || {}), ...Object.keys(y.k || {})])].map(w => [w, add(x.k?.[w], y.k?.[w], z.k?.[w])])); } return out;
}
function profile(base = {}, a, b) {
  return { info: map(base.info, a.info, b.info), progress: map(base.progress, a.progress, b.progress), ratings: map(base.ratings, a.ratings, b.ratings), langs: map(base.langs, a.langs, b.langs), seen: map(base.seen, a.seen, b.seen), known: map(base.known, a.known, b.known), reminders: map(base.reminders, a.reminders, b.reminders), dismissed: map(base.dismissed, a.dismissed, b.dismissed), watch: hours(base.watch, a.watch, b.watch), google: one(base.google ?? null, a.google, b.google), ...Object.fromEntries(Object.entries(LISTS).map(([k, id]) => [k, list(base[k], a[k], b[k], id, k === 'list')])) };
}
// a is the PC, b the phone. The first time, people with the same name are taken to be the same person.
function merge(base, a, b) {
  if (!base) { base = { stremio: null, addons: [], profiles: {} }; const m = {}; for (const [id, p] of Object.entries(b.profiles)) { const twin = Object.entries(a.profiles).find(([x, q]) => !b.profiles[x] && !m[x] && q.info.name.trim().toLowerCase() === p.info.name.trim().toLowerCase()); m[twin ? twin[0] : id] = p; } b = { ...b, profiles: m }; }
  const profiles = {};
  for (const id of new Set([...Object.keys(a.profiles), ...Object.keys(b.profiles)])) { const o = base.profiles[id], x = a.profiles[id], y = b.profiles[id]; if (x && y) profiles[id] = profile(o, x, y); else if (!o || !same(o, x || y)) profiles[id] = x || y; }
  return sorted({ stremio: one(base.stremio, a.stremio, b.stremio) || null, addons: list(base.addons, a.addons, b.addons, x => x.url), order: [...new Set([...(a.order || []), ...(b.order || [])])].filter(id => profiles[id]), profiles });
}
function apply(data, snap, seal, encrypt) {
  const was = new Map(data.profiles.map(p => [p.id, p]));
  data.profiles = [...data.profiles.filter(p => snap.profiles[p.id]).map(p => p.id), ...Object.keys(snap.profiles).filter(id => !was.has(id))].map(id => {
    const s = snap.profiles[id], p = was.get(id) || { id, maxResolution: 0 }; for (const k of INFO) if (s.info[k] !== undefined) p[k] = s.info[k]; else if (k !== 'maxResolution') delete p[k];
    Object.assign(p, { progress: s.progress, ratings: s.ratings, langs: s.langs, watch: s.watch, seen: s.seen || {}, known: s.known || {}, reminders: s.reminders || {}, dismissed: Object.keys(s.dismissed), list: s.list, follows: s.follows, customRows: s.customRows }); if (s.google) p.google = seal(s.google) || p.google; else delete p.google; return p;
  });
  const at = id => { const i = (snap.order || []).indexOf(id); return i < 0 ? 1e9 : i; }; data.profiles.sort((a, b) => at(a.id) - at(b.id));
  data.addons = snap.addons; data.authKey = snap.stremio ? encrypt(snap.stremio) : null;
}
module.exports = { snapshot, merge, apply, same };
