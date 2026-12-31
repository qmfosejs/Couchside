'use strict';
// Right before an update everything is copied to a file of its own, and the first start of the new version compares. What is missing is put back.
const fs = require('fs'), path = require('path'), { writeWhole, parse } = require('./core/migrations'), { combine } = require('./core/backup'), vault = require('./core/vault');
const KEEP = 3, FRESH = 864e5, OLD = 30 * 864e5, NAME = /^before-update-(\d+)\.json$/, dirOf = dir => path.join(dir, 'before-update');
const files = dir => { try { return fs.readdirSync(dirOf(dir)).filter(f => NAME.test(f)).sort((a, b) => Number(NAME.exec(b)[1]) - Number(NAME.exec(a)[1])); } catch { return []; } };
const drop = f => { try { fs.rmSync(f, { force: true }); } catch { /* the next time */ } };
function take(dir, data, app, now = Date.now()) {
  const f = path.join(dirOf(dir), `before-update-${now}.json`), text = vault.text(data, x => ({ app, at: now, data: x })); writeWhole(f, text); if (fs.readFileSync(f, 'utf8') !== text) { drop(f); throw new Error('The copy did not arrive whole.'); }
  for (const x of files(dir).slice(KEEP)) drop(path.join(dirOf(dir), x)); return f;
}
function last(dir) { for (const f of files(dir)) try { const x = JSON.parse(fs.readFileSync(path.join(dirOf(dir), f), 'utf8')), data = vault.read(parse(JSON.stringify(x.data))); if (data && Number.isFinite(x.at)) return { app: String(x.app), at: x.at, data }; } catch { /* the one before */ } return null; }
// What the copy has and the data of now does not, counted by kind
function lacking(now, old) {
  const n = { profiles: 0, history: 0, episodes: 0, lists: 0, ratings: 0, friends: 0, addons: 0 }, gone = (a, b, key) => { const have = new Set((a || []).map(key)); return (b || []).filter(x => !have.has(key(x))).length; };
  for (const o of old.profiles) {
    const p = now.profiles.find(x => x.id === o.id); if (!p) { n.profiles++; continue; }
    for (const [k, x] of Object.entries(o.progress || {})) if (!p.progress?.[k] || (x?.at || 0) > (p.progress[k].at || 0)) n.history++;
    for (const [ref, s] of Object.entries(o.shows || {})) { const m = p.shows?.[ref]; if (!m) { n.episodes += Math.max(1, Object.keys(s.eps || {}).length); continue; } for (const e of Object.keys(s.eps || {})) if (!m.eps?.[e]) n.episodes++; if (s.done && !m.done) n.episodes++; }
    for (const k of Object.keys(o.ratings || {})) if (!p.ratings?.[k]) n.ratings++; n.lists += gone(p.list, o.list, x => x.ref); n.friends += gone(p.friends, o.friends, x => x.key || x.fid || x.name);
  }
  n.addons = gone(now.addons, old.addons, x => x.url); if (old.authKey && !now.authKey) n.addons++; n.all = Object.values(n).reduce((a, b) => a + b, 0); return n;
}
// Once, at the first start after an update. Gives back { data, kept }, or null when there is nothing to compare
function check(dir, data, app, now = Date.now()) {
  for (const f of files(dir)) if (now - Number(NAME.exec(f)[1]) > OLD) drop(path.join(dirOf(dir), f));
  const s = last(dir); if (!s || s.app === app || data.kept?.at === s.at || now - s.at > FRESH || s.at > now + 6e5) return null;
  const n = lacking(data, s.data), kept = { at: s.at, from: s.app, to: app, back: n.all }; let out = data; if (n.all) { out = combine(data, s.data); const rest = lacking(out, s.data).all; if (rest) kept.rest = rest; } out.kept = kept; return { data: out, kept, what: n };
}
module.exports = { take, check, last, lacking, KEEP };
