'use strict';
// Developer build only. Once: brings the normal Couchside's data over and adds what was only watched here.
// The normal Couchside's folder is only ever read. What was here before is kept in "before-joining".
const fs = require('fs'), path = require('path'), { combine } = require('./core/backup'), { parse, readText, writeWhole } = require('./core/migrations'), watched = require('./core/watched');
const SKIP = new Set(['Cache', 'Code Cache', 'GPUCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'Service Worker', 'lockfile', 'LOCK']), NEAR = .75, same = (a, b) => JSON.stringify(a) === JSON.stringify(b), far = r => r?.duration ? r.time / r.duration : 0;
const has = f => fs.existsSync(f), read = f => { const t = readText(f); return t === null ? null : parse(t); };
// Only what changed here since this copy was made counts. Otherwise things deleted in the normal one would come back
function since(dev, fork) {
  const out = structuredClone(dev); if (!fork) return out;
  for (const p of out.profiles) { const f = fork.profiles.find(x => x.id === p.id); if (!f) continue; for (const k of ['progress', 'ratings', 'shows', 'known']) if (p[k] && f[k]) for (const id of Object.keys(p[k])) if (same(p[k][id], f[k][id])) delete p[k][id]; for (const k of ['list', 'friends', 'hidden', 'follows', 'dismissed']) if (Array.isArray(p[k]) && Array.isArray(f[k])) p[k] = p[k].filter(x => !f[k].some(y => same(x, y))); }
  out.addons = out.addons.filter(a => !fork.addons.some(b => b.url === a.url)); return out;
}
function joined(normal, dev, fork) {
  const add = since(dev, fork), out = combine(normal, add); let episodes = 0;
  for (const d of add.profiles) { const p = out.profiles.find(x => x.id === d.id); if (!p) continue;
    for (const [k, r] of Object.entries(d.progress || {})) { if (r.kind !== 'mark') continue; if (far(r) > far(p.progress[k])) p.progress[k] = r; // the furthest somebody got, not the last time it was opened
      if (r.ref && r.videoId && far(r) >= NEAR) { const all = watched.book(p); if (!all[r.ref]) watched.note(p, r, r.at); const t = all[r.ref]; if (t && !t.eps[r.videoId]) { t.eps[r.videoId] = r.at; episodes++; } } } }
  return { data: out, episodes };
}
function copyTree(a, b, link) { fs.mkdirSync(b, { recursive: true }); for (const e of fs.readdirSync(a, { withFileTypes: true })) { if (SKIP.has(e.name)) continue; const x = path.join(a, e.name), y = path.join(b, e.name); if (e.isDirectory()) copyTree(x, y, link); else if (e.isFile()) { if (link && !has(y)) try { fs.linkSync(x, y); continue; } catch { /* another disk: copy it */ } if (!link || !has(y)) fs.copyFileSync(x, y); } } }
// running: is the normal Couchside open? ask: returns false to stop
function join({ dir, from, running, ask, now = Date.now() }) {
  const done = path.join(dir, 'joined.json'); if (has(done)) return null; const src = path.join(from, 'couchside-2.json'); if (!has(src)) return null;
  while (running()) if (!ask()) return { stop: true };
  const normal = read(src); if (!normal?.profiles.length) throw new Error('The normal Couchside’s data is not whole.');
  const old = path.join(dir, 'before-joining'), mine = path.join(dir, 'couchside-2.json');
  if (!has(path.join(old, 'whole'))) { fs.rmSync(old, { recursive: true, force: true }); for (const [n, d] of [['dev', dir], ['normal', from]]) { fs.mkdirSync(path.join(old, n), { recursive: true }); for (const f of fs.readdirSync(d)) if (/^(couchside.*\.json(\.bak)?|marks\.json|entry\.json|Local State)$/.test(f)) fs.copyFileSync(path.join(d, f), path.join(old, n, f)); } fs.writeFileSync(path.join(old, 'whole'), ''); }
  // always from the kept copies, so a second try after a power cut starts from the same place
  const dev = has(path.join(old, 'dev', 'couchside-2.json')) ? read(path.join(old, 'dev', 'couchside-2.json')) : null, fork = has(path.join(old, 'dev', 'couchside.json')) ? read(path.join(old, 'dev', 'couchside.json')) : null, r = dev ? joined(normal, dev, fork) : { data: normal, episodes: 0 };
  if (has(path.join(from, 'Partitions'))) { const p = path.join(dir, 'Partitions'), n = p + '.new'; fs.rmSync(n, { recursive: true, force: true }); copyTree(path.join(from, 'Partitions'), n); fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); fs.renameSync(n, p); }
  for (const d of ['downloads', 'prints', 'addon-posters']) if (has(path.join(from, d))) copyTree(path.join(from, d), path.join(dir, d), true);
  for (const f of ['places.json', 'intros.json', 'entry.json']) if (has(path.join(from, f))) fs.copyFileSync(path.join(from, f), path.join(dir, f));
  const j = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } }; writeWhole(path.join(dir, 'marks.json'), JSON.stringify({ ...j(path.join(old, 'dev', 'marks.json')), ...j(path.join(from, 'marks.json')) }));
  for (const f of ['couchside.json', 'couchside-2.json.bak']) { fs.rmSync(path.join(dir, f), { force: true }); if (has(path.join(from, f))) fs.copyFileSync(path.join(from, f), path.join(dir, f)); }
  const text = JSON.stringify(r.data); writeWhole(mine, text); if (fs.readFileSync(mine, 'utf8') !== text) throw new Error('The combined data did not arrive whole.');
  const out = { at: now, episodes: r.episodes, profiles: r.data.profiles.length, addons: r.data.addons.length }; writeWhole(done, JSON.stringify(out)); return out;
}
module.exports = { join, joined, since };
