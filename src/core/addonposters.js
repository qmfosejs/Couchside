'use strict';
// Posters brought in from the add-ons someone already has, for My list and Continue watching. Only when they ask for it, never while browsing.
// What is kept: the picture, the add-on's id and the name of its site. Never an address, because add-on and poster links can hold private keys.
const fs = require('fs'), path = require('path'), { createHash } = require('crypto');
const { mayPoint, json, hostOf } = require('./safe'), { measure } = require('./pictures'), { normTitle } = require('./merge'), { resourceUrl, supports, active } = require('./addons');
const WAIT = 9000, AT_ONCE = 2, DAY = 864e5, FLOOR = 400, PAGES = 3, LISTS = 12, MOST = 300, BIG = 8e6;
const site = u => { const l = hostOf(u).split('.'); if (/^[\d.]+$|:/.test(hostOf(u)) || l.length < 3) return hostOf(u); return l.slice(l.at(-1).length === 2 && l.at(-2).length < 4 ? -3 : -2).join('.'); };
const idOf = a => String(a.manifest.id || '').slice(0, 120), keyOf = a => `${idOf(a)}|${site(a.url)}`;
const yearOf = x => /\d{4}/.exec(String(x ?? ''))?.[0] || null, kindOf = t => t === 'movie' ? 'movie' : 'series';
const extras = c => Array.isArray(c.extra) ? c.extra : (c.extraSupported || []).map(name => ({ name, isRequired: (c.extraRequired || []).includes(name) }));
const listsOf = a => (a.manifest.catalogs || []).filter(c => ['movie', 'series', 'anime'].includes(c.type));
const canHelp = a => listsOf(a).length > 0 || ['movie', 'series', 'anime'].some(t => (a.manifest.resources || []).some(r => (r.name || r) === 'meta') && ((a.manifest.types || []).includes(t) || (a.manifest.resources || []).some(r => r.name === 'meta' && r.types?.includes(t))));
const slim = m => m && typeof m.poster === 'string' ? { id: String(m.id || ''), imdb: /^tt\d+$/.test(m.imdb_id || m.id || '') ? m.imdb_id || m.id : null, tmdb: m.moviedb_id ? `tmdb:${m.moviedb_id}` : null, name: String(m.name || ''), type: m.type, year: yearOf(m.releaseInfo || m.year || m.released), poster: m.poster, wide: !!m.posterShape && m.posterShape !== 'poster' } : null;
// The same title: by its IMDb or TMDB number, else by its name, kind and exact year. Without a year it is not sure enough
function same(item, m) {
  const ids = new Set([item.imdb, ...(item.ids || []).map(x => x.id)].filter(Boolean)); if (item.imdb && m.imdb) return item.imdb === m.imdb; if ([m.id, m.imdb, m.tmdb].some(x => x && ids.has(x))) return true;
  const y = yearOf(item.year); return !!y && y === m.year && kindOf(item.type) === kindOf(m.type || item.type) && normTitle(item.name) === normTitle(m.name) && !!normTitle(item.name);
}
class AddonPosters {
  constructor({ dir, get = (...a) => fetch(...a), tell = () => { }, now = Date.now }) { Object.assign(this, { dir, get, tell, now, run: null, n: 0, told: new Map() }); this.data = { v: 1, who: {} }; try { fs.mkdirSync(dir, { recursive: true }); const d = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')); if (d?.v === 1 && d.who && typeof d.who === 'object') this.data = d; } catch { /* nothing kept yet */ } }
  of(id) { if (!Object.hasOwn(this.data.who, id)) Object.defineProperty(this.data.who, id, { value: { order: [], off: null, asIs: [], got: {}, no: [] }, enumerable: true, configurable: true, writable: true }); return this.data.who[id]; }
  save() { try { const f = path.join(this.dir, 'index.json'); fs.writeFileSync(f + '.tmp', JSON.stringify(this.data)); fs.renameSync(f + '.tmp', f); } catch { /* tried again with the next change */ } }
  // ---------- which add-ons, in which order ----------
  list(id, addons) {
    const p = this.of(id), seen = new Set(), l = active(addons).filter(canHelp).map(a => ({ a, key: keyOf(a) })).filter(x => !seen.has(x.key) && seen.add(x.key)), at = k => { const i = p.order.indexOf(k); return i < 0 ? 1e4 : i; };
    // Cinemeta has the posters that are there already, so it starts switched off
    return l.map((x, i) => ({ ...x, i })).sort((x, y) => at(x.key) - at(y.key) || x.i - y.i).map(({ a, key }) => ({ a, key, use: p.off ? !p.off.includes(key) : !/cinemeta/i.test(`${idOf(a)} ${a.manifest.name}`), asIs: p.asIs.includes(key) }));
  }
  state(id, addons) { const p = this.of(id); return { addons: this.list(id, addons).map(({ a, key, use, asIs }) => ({ key, name: a.manifest.name, site: site(a.url), use, asIs })), got: Object.entries(p.got).sort((x, y) => y[1].at - x[1].at).map(([ref, g]) => ({ ref, item: g.item, from: g.from, lock: !!g.lock })), run: this.run?.who === id ? { ...this.run.at } : null }; }
  setAddon(id, addons, key, { use, asIs } = {}) { const p = this.of(id), l = this.list(id, addons); if (!l.some(x => x.key === key)) return; if (use !== undefined) { p.off = [...new Set([...(p.off || []), ...l.filter(x => x.key === key ? !use : !x.use).map(x => x.key)])].filter(k => k !== key || !use); } if (asIs !== undefined) p.asIs = asIs ? [...new Set([...p.asIs, key])] : p.asIs.filter(k => k !== key); this.save(); }
  move(id, addons, key, by) { const l = this.list(id, addons).map(x => x.key), i = l.indexOf(key), j = i + Math.sign(by); if (i < 0 || j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; this.of(id).order = l; this.save(); }
  // ---------- the posters that were kept ----------
  map(id) { const p = this.of(id); return Object.fromEntries(Object.entries(p.got).map(([ref, g]) => [ref, { sha: g.sha, asIs: p.asIs.includes(g.addon) }])); }
  async file(id, ref) { const g = Object.hasOwn(this.of(id).got, ref) && this.of(id).got[ref]; if (!g) return null; try { return new Uint8Array(await fs.promises.readFile(path.join(this.dir, g.sha + '.pic'))); } catch { delete this.of(id).got[ref]; this.save(); return null; } }
  lock(id, ref, on) { const p = this.of(id); if (Object.hasOwn(p.got, ref)) { p.got[ref].lock = !!on; this.save(); } }
  drop(id, ref) { const p = this.of(id); if (!Object.hasOwn(p.got, ref)) return; delete p.got[ref]; p.no = [...new Set([...p.no, ref])].slice(-500); this.save(); this.tidy(); }
  forget(id) { delete this.data.who[id]; if (this.run?.who === id) this.run.stop = true; this.save(); this.tidy(); }
  tidy() { if (this.run) return; const keep = new Set(Object.values(this.data.who).flatMap(p => Object.values(p.got).map(g => g.sha + '.pic'))); try { for (const f of fs.readdirSync(this.dir)) if (f.endsWith('.pic') && !keep.has(f)) fs.unlinkSync(path.join(this.dir, f)); } catch { /* next time */ } }
  // ---------- asking an add-on: nine seconds, two at a time, and never again in this run once it says it is busy ----------
  async turn(run, a, job) { const k = a.key; let g = run.gates.get(k); if (!g) run.gates.set(k, g = { n: 0, line: [] }); if (g.n >= AT_ONCE) await new Promise(ok => g.line.push(ok)); else g.n++; try { if (run.stop || run.rest.has(k)) return null; return await job(); } catch (e) { if (e.name === 'TimeoutError') { const n = (run.slow.get(k) || 0) + 1; run.slow.set(k, n); if (n >= 3) run.rest.add(k); } return null; } finally { const nx = g.line.shift(); if (nx) nx(); else g.n--; } }
  async ask(run, a, url) {
    const id = createHash('sha256').update(url).digest('hex'), was = this.told.get(id); if (was && !run.again && this.now() - was.at < DAY) return was.l;
    if (run.asked.has(id)) return run.asked.get(id); const job = this.turn(run, a, async () => {
      const r = await this.get(url, { signal: AbortSignal.timeout(WAIT), headers: { accept: 'application/json', ...(was?.etag && { 'if-none-match': was.etag }) } }); if (r.status === 304 && was) { was.at = this.now(); return was.l; } if (r.status === 429 || r.status >= 500) { run.rest.add(a.key); return null; } if (!r.ok) return null; run.slow.delete(a.key);
      const v = await json(r, 2e7), l = (Array.isArray(v?.metas) ? v.metas.slice(0, 500) : v?.meta ? [v.meta] : []).map(slim).filter(Boolean); if (this.told.size > 500) this.told.clear(); this.told.set(id, { at: this.now(), etag: r.headers.get('etag') || null, l }); return l;
    }); run.asked.set(id, job); return job;
  }
  async found(run, a, item) { // every match this add-on has, the surest first
    const { a: ad } = a, type = kindOf(item.type), ids = [...new Map([...(item.imdb ? [{ type, id: item.imdb }] : []), ...(item.ids || [])].map(x => [x.id, x])).values()], out = [];
    for (const x of ids) for (const t of [...new Set([x.type || type, type])]) if (supports(ad, 'meta', t, x.id)) { const l = await this.ask(run, a, resourceUrl(ad, 'meta', t, x.id)); if (l?.[0] && (!item.imdb || !l[0].imdb || l[0].imdb === item.imdb)) return [l[0]]; }
    const lists = listsOf(ad).filter(c => kindOf(c.type) === type).slice(0, LISTS), find = lists.filter(c => extras(c).some(e => e.name === 'search') && !extras(c).some(e => e.isRequired && e.name !== 'search'));
    if (find.length) { for (const c of find) { const l = await this.ask(run, a, resourceUrl(ad, 'catalog', c.type, c.id, { search: item.name })); out.push(...(l || []).filter(m => same(item, m))); if (out.length) break; } return out; }
    for (const c of lists) { if (extras(c).some(e => e.isRequired)) continue; let from = 0; for (let n = 0; n < PAGES; n++) { const l = await this.ask(run, a, resourceUrl(ad, 'catalog', c.type, c.id, from ? { skip: from } : undefined)); if (!l?.length) break; const hit = l.find(m => same(item, m)); if (hit) return [hit]; from += l.length; if (!extras(c).some(e => e.name === 'skip')) break; } }
    return out;
  }
  // The picture itself: a real one, upright, at least 400 wide, and not from somewhere inside the home
  async picture(run, a, url) {
    return this.turn(run, a, async () => {
      let u = url, r; for (let hop = 0; ; hop++) { if (hop > 3 || !/^https?:\/\//i.test(u) || !mayPoint(a.a.url, u)) return null; r = await this.get(u, { signal: AbortSignal.timeout(WAIT), redirect: 'manual' }); if (r.status < 300 || r.status > 399) break; const to = r.headers.get('location'); r.body?.cancel?.().catch(() => { }); if (!to) return null; u = new URL(to, u).href; }
      if (hostOf(u) === hostOf(a.a.url) && (r.status === 429 || r.status >= 500)) run.rest.add(a.key); if (!r.ok || Number(r.headers.get('content-length')) > BIG) return null; const parts = []; let n = 0; for await (const c of r.body) { n += c.length; if (n > BIG) return null; parts.push(c); } const b = Buffer.concat(parts), m = measure(b); return m && m.width >= FLOOR && m.width <= 6000 && m.height >= m.width * 1.2 && m.height <= m.width * 1.9 ? { b, ...m } : null;
    });
  }
  async one(run, item, ref) {
    for (const a of run.addons) {
      if (run.stop) return false; if (run.rest.has(a.key)) continue;
      for (const m of await this.found(run, a, item)) { if (m.wide || m.poster === item.poster) continue; const p = await this.picture(run, a, m.poster); if (!p) continue; if (run.stop || !Object.hasOwn(this.data.who, run.who)) return false;
        const sha = createHash('sha256').update(p.b).digest('hex'), f = path.join(this.dir, sha + '.pic'); if (!fs.existsSync(f)) { const tmp = `${f}.${++this.n}.tmp`; await fs.promises.writeFile(tmp, p.b); await fs.promises.rename(tmp, f); }
        const q = this.of(run.who); q.no = q.no.filter(x => x !== ref); q.got[ref] = { sha, width: p.width, height: p.height, source: 'addon_meta', addon: a.key, from: String(a.a.manifest.name).slice(0, 80), site: site(a.a.url), at: this.now(), lock: !!q.got[ref]?.lock, item: { ref, type: item.type, name: item.name, year: item.year, imdb: item.imdb, genres: (item.genres || []).slice(0, 6) } }; this.save(); return true; }
    }
    return false;
  }
  // items: [{ ref, ...title }]. again: also the ones that are here already, but never one that is locked. One title by itself may replace a locked one
  async pull(id, addons, items, { again = false, only = false } = {}) {
    if (this.run) throw new Error('Couchside is already getting posters. Wait until it is done.'); const p = this.of(id), use = this.list(id, addons).filter(x => x.use); if (!use.length) throw new Error('Switch on at least one add-on first.');
    const l = [...new Map(items.map(i => [i.ref, i])).values()].slice(0, MOST), todo = l.filter(i => only || (Object.hasOwn(p.got, i.ref) ? again && !p.got[i.ref].lock : again || !p.no.includes(i.ref)));
    const run = this.run = { who: id, addons: use, again: again || only, stop: false, gates: new Map(), asked: new Map(), rest: new Set(), slow: new Map(), at: { done: 0, of: todo.length, found: 0, had: l.length - todo.length, name: '' } }, say = () => this.tell({ who: id, ...run.at });
    try { say(); let i = 0; await Promise.all(Array.from({ length: 4 }, async () => { while (i < todo.length && !run.stop) { const t = todo[i++]; run.at.name = t.name; if (await this.one(run, t, t.ref).catch(() => false)) run.at.found++; run.at.done++; say(); } })); }
    finally { this.run = null; this.tidy(); this.tell({ who: id, ...run.at, over: true }); }
    return { ...run.at, stopped: run.stop, busy: use.filter(x => run.rest.has(x.key)).map(x => x.a.manifest.name) };
  }
  halt(id) { if (this.run?.who === id) this.run.stop = true; }
}
module.exports = { AddonPosters, same, site };
