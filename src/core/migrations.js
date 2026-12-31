'use strict';
// Saved data from any older Couchside becomes what this one needs, step by step, whatever versions were skipped.
// Every numbered form of the data has a file of its own. The file of the form before is never written to again: it is the way back,
// and an older Couchside opens it by itself. It is deleted after 30 days.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), vault = require('./vault');
const KEEP = 30 * 864e5;

// 1.26 gave every page a few rows to start with. An older arrangement is kept to go back to, and what was hidden on purpose stays hidden
function tidyRows(data) { for (const p of data.profiles) { if (p.rowsV >= 2) continue; p.rowsV = 2; const old = p.rows; if (!old || !Object.keys(old).length) continue; p.rowsOld = old; p.rows = {}; for (const [page, l] of Object.entries(old)) { const off = (l.off || []).filter(x => /^(couch|services|continue|mine:.*)$/.test(x)); if (off.length) p.rows[page] = { order: [], off, on: [] }; } } }
// In order. A step may run twice without harm, and only ever adds or rearranges
const STEPS = [
  { to: 2, what: 'page rows, and a file of its own', up: tidyRows },
  { to: 3, what: 'add-on links with settings in them are locked (vault.js), which an older Couchside cannot read', up() { } }
];
const LATEST = STEPS.at(-1).to;
const fileOf = (first, n) => n === 1 ? first : first.replace(/(\.json)?$/, `-${n}.json`);
const mark = text => crypto.createHash('sha256').update(text).digest('hex').slice(0, 32), short = t => mark(String(t)).slice(0, 16);

const wait = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// Another program, such as a virus scanner, can hold a file for a moment. That is not a damaged file, and must never look like an empty one
function readText(file, tries = 12) { for (let i = 0; ; i++) try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; if (i >= tries - 1) { const x = new Error('Couchside cannot open its saved data right now.'); x.code = 'LOCKED'; x.cause = e; throw x; } wait(150); } }
// null: not whole
function parse(text) { try { const d = JSON.parse(text); if (!d || typeof d !== 'object' || Array.isArray(d) || !Array.isArray(d.profiles) || d.addons !== undefined && !Array.isArray(d.addons)) return null; d.addons ||= []; d.authKey ??= null; return d; } catch { return null; } }
function writeWhole(file, text) { fs.mkdirSync(path.dirname(file), { recursive: true }); const h = fs.openSync(file + '.tmp', 'w', 0o600); try { fs.writeFileSync(h, text); fs.fsyncSync(h); } finally { fs.closeSync(h); } fs.renameSync(file + '.tmp', file); }
// A file that is not whole is set aside under a name of its own before anything takes its place
function setAside(file, text) { const base = `${file}.damaged`, m = mark(text).slice(0, 8), to = `${base}-${m}`; if (!fs.existsSync(to)) writeWhole(to, text); return to; }
// One form of the data: the file, or its copy of the day before when the file is not whole
function readForm(file) {
  const text = readText(file); if (text !== null) { const data = vault.read(parse(text)); if (data) return { data, text }; setAside(file, text); }
  const b = readText(file + '.bak'), data = b !== null && vault.read(parse(b)); return data ? { data, text: b, restored: true } : text !== null ? { data: null, broken: true } : null;
}
// Runs only the steps that are still missing. The original is not touched
function climb(data, steps = STEPS) { const d = structuredClone(data); let v = Number.isInteger(d.version) && d.version > 0 ? d.version : 1; for (const s of steps) if (v < s.to) { s.up(d); v = s.to; } d.version = v; return d; }

// Somebody went back to an older Couchside for a while and now returns. Both files have something the other lacks: nothing of either is lost
function join(now, old, had) {
  const newest = (a = {}, b = {}) => { const o = { ...a }; for (const [k, x] of Object.entries(b || {})) if (!o[k] || (x?.at || 0) > (o[k]?.at || 0)) o[k] = x; return o; }, both = (a = [], b = [], key) => { const have = new Set((a || []).map(key)); return [...a || [], ...(b || []).filter(x => !have.has(key(x)))]; };
  // What the older one already had at the upgrade and is gone here was removed on purpose, so it stays gone
  now.addons = both(now.addons, old.addons.filter(a => !had.addons.includes(short(a.url))), x => x.url); const signed = k => k && !(had.keys || []).includes(short(k)); if (!now.authKey && signed(old.authKey)) now.authKey = old.authKey;
  for (const o of old.profiles) {
    const p = now.profiles.find(x => x.id === o.id); if (!p) { if (!had.profiles.includes(o.id)) now.profiles.push(o); continue; }
    p.progress = newest(p.progress, o.progress); if (p.ratings || o.ratings) p.ratings = newest(p.ratings, o.ratings);
    p.list = both(p.list, o.list, x => x.ref); p.follows = both(p.follows, o.follows, x => x.id); if (o.friends || p.friends) p.friends = both(p.friends, o.friends, x => x.key || x.fid || x.name); if (o.inbox || p.inbox) p.inbox = both(p.inbox, o.inbox, x => x.id); if (o.plans || p.plans) p.plans = both(p.plans, o.plans, x => x.id); if (o.customRows || p.customRows) p.customRows = both(p.customRows, o.customRows, x => x.id); p.fid ||= o.fid; if (!p.google && signed(o.google)) p.google = o.google;
    if (o.watch) { p.watch ||= {}; for (const [day, w] of Object.entries(o.watch)) { const m = p.watch[day]; if (!m || (w.t || 0) + (w.y || 0) > (m.t || 0) + (m.y || 0)) p.watch[day] = w; } }
    if (!p.post) { if (o.post) p.post = o.post; } else if (o.post) { const a = p.post, b = o.post; if (!a.key) a.key = b.key; if (a.key === b.key || a.since || b.since) { a.had = [...new Set([...a.had || [], ...b.had || []])].slice(-600); a.since = Math.max(a.since || 0, b.since || 0); a.out = both(a.out, b.out, x => x.id); a.asks = both(a.asks, b.asks, x => x.key); a.chats ||= {}; for (const [k, l] of Object.entries(b.chats || {})) a.chats[k] = both(a.chats[k], l, x => x.id).sort((x, y) => x.at - y.at).slice(-150); } }
  }
  return now;
}

// first: the file of the first form. → { file, data, restored, fresh, upgraded, joined }
function open(first, { now = Date.now(), steps = STEPS } = {}) {
  const latest = steps.at(-1).to, file = fileOf(first, latest), own = readForm(file); let from = null, was = null, hurt = false;
  for (let n = latest - 1; n >= 1 && !was; n--) { const f = fileOf(first, n); let x = null; try { x = readForm(f); } catch (e) { if (!own?.data) throw e; continue; } if (x?.broken) hurt = true; if (x?.data) { was = x; from = f; } }
  const start = (x, extra) => { const data = climb(x.data, steps); data.upgrade = { at: now, from: path.basename(from), mark: mark(x.text), had: { addons: x.data.addons.map(a => short(a.url)), profiles: x.data.profiles.map(p => p.id), keys: [x.data.authKey, ...x.data.profiles.map(p => p.google)].filter(Boolean).map(short) } }; return { file, data, restored: !!x.restored, upgraded: true, ...extra }; };
  if (own?.data) {
    const u = own.data.upgrade; if (was && u?.from === path.basename(from) && !was.restored && mark(was.text) !== u.mark) { const j = start(was); return { ...j, data: { ...join(own.data, j.data, u.had || { addons: [], profiles: [] }), version: latest, upgrade: j.data.upgrade }, restored: !!own.restored, joined: true }; }
    return { file, data: own.data, restored: !!own.restored, upgraded: false };
  }
  if (was) return { ...start(was), restored: !!own?.broken || !!was.restored || hurt };
  return { file, data: null, restored: false, fresh: !own?.broken };
}
// The way back is over after 30 days: the older files go, and only then
function expire(first, data, { now = Date.now(), steps = STEPS } = {}) {
  const u = data?.upgrade; if (!u?.at || u.over || now - u.at < KEEP) return false; const own = fileOf(first, steps.at(-1).to); if (!parse(readText(own) || '')) return false; // never the last whole copy
  for (let n = steps.at(-1).to - 1; n >= 1; n--) { const f = fileOf(first, n), dir = path.dirname(f), name = path.basename(f); for (const x of fs.existsSync(dir) ? fs.readdirSync(dir) : []) if (x === name || x === name + '.bak' || x === name + '.tmp' || x === name + '.damaged' || x.startsWith(name + '.damaged-')) fs.rmSync(path.join(dir, x), { force: true }); }
  data.upgrade = { at: u.at, over: true }; return true;
}
module.exports = { open, expire, climb, join, tidyRows, writeWhole, fileOf, parse, readText, STEPS, LATEST, KEEP };
