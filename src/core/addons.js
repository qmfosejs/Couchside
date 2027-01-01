'use strict';
const { describe } = require('./streams'), { json: readJson, mayPoint, inside, hostOf } = require('./safe');
const CINEMETA = 'https://v3-cinemeta.strem.io/manifest.json';
const API = 'https://api.strem.io/api/';

const cache = new Map(), pending = new Map(); let heard = null; // told what every add-on answers, see inside-home.js
const onAnswer = f => { heard = f; };
async function getJson(url, { timeout = 9000, ttl = 0, fetchImpl = fetch } = {}) {
  const hit = cache.get(url);
  if (hit && hit.until > Date.now()) return hit.value;
  // The same address asked for twice at once is only fetched once
  if (ttl && pending.has(url)) return pending.get(url); const job = load(); if (ttl) { pending.set(url, job); job.catch(() => { }).finally(() => pending.delete(url)); } return job;
  async function load() {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeout), headers: { accept: 'application/json' } });
  if (!res.ok) throw Object.assign(new Error(`The add-on answered with error ${res.status}`), { status: res.status });
  const value = await readJson(res); if (heard) await heard(url, value).catch(() => { });
  if (ttl) { if (cache.size > 800) cache.clear(); cache.set(url, { value, until: Date.now() + ttl }); }
  return value;
  }
}

const enc = encodeURIComponent;
function resourceUrl(addon, resource, type, id, extra) {
  const u = new URL(addon.url);
  const base = u.origin + u.pathname.replace(/\/manifest\.json$/, '');
  const ex = extra && Object.entries(extra).map(([k, v]) => `${enc(k)}=${enc(v)}`).join('&');
  return `${base}/${resource}/${enc(type)}/${enc(id)}${ex ? '/' + ex : ''}.json${u.search}`;
}

function supports(addon, resource, type, id) {
  const m = addon.manifest;
  for (const r of m.resources || []) {
    const name = typeof r === 'string' ? r : r.name;
    if (name !== resource) continue;
    const types = (typeof r === 'object' && r.types) || m.types || [];
    const prefixes = (typeof r === 'object' && r.idPrefixes) || m.idPrefixes;
    if (types.includes(type) && (!prefixes || !prefixes.length || prefixes.some(p => String(id).startsWith(p)))) return true;
  }
  return false;
}

function extras(cat) {
  if (Array.isArray(cat.extra)) return cat.extra;
  return (cat.extraSupported || []).map(name => ({ name, isRequired: (cat.extraRequired || []).includes(name) }));
}

// The files lying in somebody's TorBox, Real-Debrid and the like, which an add-on lists as if each were a title. They play, but under their file names they only get in the way of a search
const FILES = /^(?:torbox|realdebrid|premiumize|alldebrid|debridlink|easydebrid|offcloud|putio|highway|pikpak):/, isFile = e => !e.imdb && !!e.ids?.length && e.ids.every(i => FILES.test(i.id));
const active = addons => addons.filter(a => a.enabled !== false && a.manifest);
const asSource = a => ({ url: a.url, name: a.manifest.name });

function normaliseUrl(input) {
  let s = String(input || '').trim().replace(/^stremio:\/\//i, 'https://');
  if (!/^https?:\/\//i.test(s)) throw new Error('Paste the full add-on link, starting with https:// or stremio://');
  const u = new URL(s);
  if (!u.pathname.endsWith('/manifest.json')) u.pathname = u.pathname.replace(/\/(configure)?\/?$/, '') + '/manifest.json';
  return u.href;
}

async function loadManifest(input) {
  let url = normaliseUrl(input), manifest = null; const plain = /^http:/i.test(url), loose = /^stremio:/i.test(String(input).trim());
  // The locked way first. Devices at home rarely have it, so there the link is taken as it is
  if (plain && !inside(hostOf(url))) { const safe = url.replace(/^http:/i, 'https:'), m = await getJson(safe, { timeout: 5000 }).catch(() => null); if (m?.id && Array.isArray(m.resources)) { url = safe; manifest = m; } }
  try { manifest ||= await getJson(url); } catch (e) { if (!loose || e.status) throw e; url = url.replace(/^https:/i, 'http:'); manifest = await getJson(url).catch(() => { throw e; }); }
  if (!manifest?.id || !Array.isArray(manifest.resources)) throw new Error('That link is not a Stremio add-on.');
  return { url, manifest, enabled: true };
}

// Rows available for a page. type: undefined | 'movie' | 'series'
// Live TV, sports and event channels, under whatever name an add-on gives them
const isLive = type => /^(tv|channels?|events?|sports?|live.*|iptv|radio)$/i.test(type || '');
const liveCatalogs = addons => active(addons).flatMap(a => (a.manifest.catalogs || []).filter(c => isLive(c.type)).map(c => ({ a, c })));
const genresOf = c => extras(c).find(e => e.name === 'genre')?.options?.filter(Boolean).map(String) || [];
// The groups to choose from on the Live page, such as Sports or News, in the order the add-ons list them
const liveGroups = addons => [...new Set(liveCatalogs(addons).flatMap(x => genresOf(x.c)))].slice(0, 60);
// Everything to do with sport in the live catalogs, gathered by sport: [{ sport, items }]
async function sports(addons, index) {
  const { sportOf, ORDER } = require('./sports'), jobs = [], by = new Map(), taken = new Set(); let failed = 0;
  for (const { a, c } of liveCatalogs(addons)) {
    const all = genresOf(c), groups = all.map(g => [g, sportOf(g, all)]).filter(x => x[1]), must = extras(c).filter(e => e.isRequired), whole = sportOf(`${c.name || ''} ${c.type} ${a.manifest.name}`);
    if (must.some(e => e.name !== 'genre')) continue;
    for (const [g, sport] of groups.slice(0, 25)) jobs.push([a, c, { genre: g }, sport, true]);
    if (!must.length) jobs.push([a, c, null, whole, false]);
  }
  const lists = await Promise.all(jobs.slice(0, 80).map(async ([a, c, extra, sport, sure]) => { try { const { metas } = await getJson(resourceUrl(a, 'catalog', c.type, c.id, extra), { ttl: 5 * 60e3 }); return { a, sport, sure, metas: metas || [] }; } catch { failed++; return null; } }));
  // Groups the add-on named itself are the surest, so they are sorted in first
  for (const l of lists.filter(Boolean).sort((x, y) => y.sure - x.sure)) for (const m of l.metas) {
    const own = sportOf([m.name, ...[].concat(m.genres || m.genre || [])].join(' , ')), kind = [l.sport, own].find(k => k && k !== 'Sports channels') || l.sport || own; if (!kind) continue;
    const e = index.add(m, asSource(l.a)); if (!e || taken.has(e)) continue; taken.add(e); by.set(kind, [...(by.get(kind) || []), e]);
  }
  return { rows: [...by].sort((x, y) => ORDER.indexOf(x[0]) - ORDER.indexOf(y[0])).map(([sport, items]) => ({ sport, items: items.slice(0, 80) })), failed, asked: jobs.length };
}
function catalogRows(addons, type, group) {
  const rows = [], labels = new Map();
  for (const a of active(addons)) for (const c of a.manifest.catalogs || []) {
    const req = extras(c).filter(e => e.isRequired);
    let extra = null;
    if (req.length) {
      // e.g. "New, by genre": use the first option when it is a genre, skip search-only catalogs
      if (req.length > 1 || req[0].name !== 'genre' || !req[0].options?.length) continue;
      const opts = req[0].options.map(String);
      // For catalogs listed by year, open on the latest one
      extra = { genre: opts.every(o => /^\d{4}$/.test(o)) ? opts.reduce((a, b) => b > a ? b : a) : opts[0] };
    }
    if (type === 'live' ? !isLive(c.type) : type ? !(c.type === type || (type === 'series' && c.type === 'anime')) : isLive(c.type)) continue;
    if (group) { if (!genresOf(c).includes(group)) continue; extra = { ...extra, genre: group }; }
    const noun = { movie: 'movies', series: 'shows', anime: 'anime' }[c.type] || c.type;
    const name = c.name || a.manifest.name;
    const label = isLive(c.type) ? name : new RegExp(noun.replace(/s$/, ''), 'i').test(name) ? name : `${name} ${noun}`;
    const row = { addon: a, catalog: c, extra, label };
    if (labels.has(label)) { row.label = `${label} from ${a.manifest.name}`; }
    labels.set(label, row);
    rows.push(row);
  }
  return rows.slice(0, 40);
}

async function fetchRow(row, index) {
  const { metas = [] } = await getJson(resourceUrl(row.addon, 'catalog', row.catalog.type, row.catalog.id, row.extra), { ttl: 15 * 60e3 });
  return dedupe((metas || []).map(m => index.add(m, asSource(row.addon))));
}

function dedupe(list) { return [...new Set(list.filter(Boolean))]; }

async function searchTitles(addons, query, index, grace = 3000) {
  const jobs = [];
  for (const a of active(addons)) for (const c of a.manifest.catalogs || []) {
    if (!extras(c).some(e => e.name === 'search')) continue;
    if (extras(c).some(e => e.isRequired && e.name !== 'search')) continue;
    const ask = () => getJson(resourceUrl(a, 'catalog', c.type, c.id, { search: query }), { ttl: 5 * 60e3 }); // a stumble gets a second try
    jobs.push(ask().catch(() => new Promise(ok => setTimeout(ok, 700)).then(ask)).then(r => ({ a, metas: r.metas || [] })));
  }
  // One add-on that is slow to answer does not hold back what the others found
  const done = []; let found = () => { }; const some = new Promise(ok => { found = ok; }); jobs.forEach((j, i) => j.then(v => { done[i] = v; if (v.metas.length) found(); }, () => { }));
  let wait; await Promise.race([Promise.allSettled(jobs), ...grace ? [some.then(() => new Promise(ok => { wait = setTimeout(ok, grace); }))] : []]); clearTimeout(wait);
  const lists = done.filter(Boolean).map(value => ({ value })).map(s => dedupe(s.value.metas.map(m => index.add(m, asSource(s.value.a)))));
  // Interleave the add-ons' results so the best match of each is near the top.
  const out = [];
  for (let i = 0; i < Math.max(0, ...lists.map(l => l.length)); i++) for (const l of lists) if (l[i]) out.push(l[i]);
  const { normTitle } = require('./merge'), q = normTitle(query);
  const tight = t => t.replace(/ /g, ''), qt = tight(q); // “vision quest” finds VisionQuest
  const score = e => { const n = normTitle(e.name), nt = tight(n); return n === q || nt === qt ? 0 : nt.startsWith(qt) ? 1 : nt.includes(qt) && qt.length > 4 ? 2 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3; };
  return dedupe(out.map(e => index.get(e.key) || e)).filter(e => !isFile(e)).map((e, i) => [score(e), i, e]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(x => x[2]).slice(0, 120);
}

async function fetchMeta(addons, entry) {
  const ids = [...entry.ids].sort((a, b) => b.id.startsWith('tt') - a.id.startsWith('tt'));
  if (entry.imdb && !ids.some(i => i.id === entry.imdb)) ids.unshift({ type: entry.type === 'anime' ? 'series' : entry.type, id: entry.imdb });
  let best = null;
  for (const { type, id } of ids) for (const a of active(addons)) {
    if (!supports(a, 'meta', type, id)) continue;
    try {
      const { meta } = await getJson(resourceUrl(a, 'meta', type, id), { ttl: 30 * 60e3 });
      if (!meta) continue; const mine = m => Object.defineProperty(m, 'by', { value: a }); // whose answer it is. Not to be listed: an add-on's address can hold a key
      if (type === 'movie' || meta.videos?.length) return mine({ ...meta, type });
      best ||= mine({ ...meta, type });
    } catch { /* try the next add-on */ }
  }
  return best;
}

// Some add-ons send the link along with the episode, and answer no question about it later. That is how Torrentio lists the files in somebody's TorBox
function ownStreams(meta, id) {
  const v = meta?.by && (meta.videos || []).find(v => v.id === id), l = v && Array.isArray(v.streams) ? v.streams.slice(0, 50) : [], name = meta?.by?.manifest.name;
  return l.map(s => describe({ ...s, name: s.name || name, title: s.title || s.description || v.title || v.name }, name)).filter(s => s && (s.kind !== 'direct' || mayPoint(meta.by.url, s.url)));
}

// Once a copy worth starting is in hand, slow add-ons only get a few more seconds
const strong = s => s.kind !== 'elsewhere' && s.kind !== 'notice' && !s.poor && !s.waiting && (s.kind !== 'torrent' || s.seeds === null || s.seeds >= 5);
async function fetchStreams(addons, targets, grace = 3000) {
  const jobs = [], got = [], said = []; let good = () => { }; const enough = new Promise(ok => { good = ok; });
  for (const { type, id } of targets) for (const a of active(addons)) {
    if (!supports(a, 'stream', type, id)) continue; const n = jobs.length; got.push([]); const mine = { name: a.manifest.name, state: 'waiting' }; said.push(mine);
    jobs.push(getJson(resourceUrl(a, 'stream', type, id), { timeout: 15000 }).then(r => { mine.state = 'answered'; got[n] = (Array.isArray(r.streams) ? r.streams : []).slice(0, 2000).map(s => describe(s, a.manifest.name)).filter(s => s && (s.kind !== 'direct' || mayPoint(a.url, s.url))); if (got.flat().filter(strong).length >= 2) good(); }, e => { mine.state = e.status || 'silent'; }));
  }
  let t; await Promise.race([Promise.allSettled(jobs), enough.then(() => new Promise(ok => { t = setTimeout(ok, grace); }))]); clearTimeout(t);
  return { asked: jobs.length, streams: got.flat(), said };
}

// extra: the hash, size and name of the file that plays, so that an add-on can put the subtitles made for it first
async function fetchSubtitles(addons, { type, id }, extra) {
  const jobs = active(addons).filter(a => supports(a, 'subtitles', type, id)).map(async a => { if (extra) { const r = await getJson(resourceUrl(a, 'subtitles', type, id, extra), { ttl: 30 * 60e3 }).catch(() => null); if (r?.subtitles?.length) return r; } return getJson(resourceUrl(a, 'subtitles', type, id), { ttl: 30 * 60e3 }); });
  return (await Promise.allSettled(jobs)).flatMap(s => s.status === 'fulfilled' && Array.isArray(s.value.subtitles) ? s.value.subtitles : []);
}

// ---- Stremio account ----
async function api(method, body) {
  const res = await fetch(API + method, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`Stremio answered with error ${res.status}. Try again in a minute.`);
  const out = await res.json();
  if (out.error) throw new Error(out.error.message || 'Stremio refused the request.');
  return out.result;
}
const login = async (email, password) => (await api('login', { type: 'Login', email, password, facebook: false })).authKey;
const accountEmail = authKey => api('getUser', { type: 'GetUser', authKey }).then(u => u?.email || null);
async function accountAddons(authKey) {
  const { addons = [] } = await api('addonCollectionGet', { type: 'AddonCollectionGet', authKey, update: true });
  const usable = a => /\/manifest\.json(\?|$)/.test(a.transportUrl || '') && a.manifest;
  const list = addons.filter(usable).map(a => ({ url: a.transportUrl, manifest: a.manifest, enabled: true, fromAccount: true }));
  list.skipped = addons.filter(a => !usable(a)).map(a => a.manifest?.name || a.transportName || 'an unnamed add-on'); // made for older Stremio versions
  return list;
}

module.exports = { CINEMETA, getJson, resourceUrl, supports, catalogRows, fetchRow, searchTitles, fetchMeta, ownStreams, isFile, fetchStreams, fetchSubtitles, loadManifest, normaliseUrl, onAnswer, login, accountAddons, accountEmail, isLive, sports, liveGroups, liveCatalogs, active };
