'use strict';
// Streaming services: everything each one has in the United States, from JustWatch, most popular first.
// If JustWatch does not answer, the free "Streaming Catalogs" Stremio add-on stands in. It knows only about the 100 best known shows and 100 movies of each.
const { getJson } = require('./addons');
const BASE = 'https://7a82163c306e-stremio-netflix-catalog-addon.baby-beamup.club';
// jw: JustWatch's codes for it in the United States. is: its name in the lists of other countries. `from` is the country whose lineup the add-on lists, when that is not the United States
const SERVICES = [
  { id: 'nfx', jw: ['nfx'], is: /^netflix$/i, name: 'Netflix', color: '#a80f16', from: 'UK' },
  { id: 'hbm', jw: ['mxx'], is: /^(hbo )?max$/i, name: 'HBO Max', color: '#4a2fa8', from: 'Dutch', also: ['hbo', 'max', 'hbo go', 'hbo now'] },
  { id: 'dnp', jw: ['dnp'], is: /^disney(\+| plus)$/i, name: 'Disney+', color: '#12408f', from: 'UK' },
  { id: 'amp', jw: ['amp'], is: /^amazon prime video$/i, name: 'Prime Video', color: '#0a6c94', also: ['amazon', 'amazon prime', 'prime', 'amazon prime video', 'amazon video'] },
  { id: 'atp', jw: ['atp'], is: /^apple tv(\+| plus)?$/i, name: 'Apple TV', color: '#4d4d57', from: 'UK', also: ['apple', 'apple tv plus'] },
  { id: 'hlu', jw: ['hlu'], is: /^hulu$/i, name: 'Hulu', color: '#0b7346' },
  { id: 'pmp', jw: ['ppp', 'ppe'], is: /^paramount(\+| plus)( premium| essential| basic.*| standard)?$/i, name: 'Paramount+', color: '#0b52c4', also: ['cbs all access'] },
  { id: 'pcp', jw: ['pct', 'pcp'], is: /^peacock( premium( plus)?)?$/i, name: 'Peacock', color: '#7a5a06', also: ['peacock premium', 'nbc peacock'] },
  { id: 'cru', jw: ['cru'], is: /^crunchyroll$/i, name: 'Crunchyroll', color: '#b04a08' },
  { id: 'stz', jw: ['stz'], is: /^starz( ?play)?$|^lionsgate\+$/i, name: 'Starz', color: '#12616b' },
  { id: 'shd', jw: ['shd'], is: /^shudder$/i, name: 'Shudder', color: '#8f1d3f' },
  { id: 'bbo', jw: ['bbo'], is: /^britbox$/i, name: 'BritBox', color: '#2a4a7a' },
  { id: 'act', jw: ['act'], is: /^acorn ?tv$/i, name: 'Acorn TV', color: '#3f6b1f', also: ['acorn'] },
  { id: 'mbi', jw: ['mbi'], is: /^mubi$/i, name: 'MUBI', color: '#5a4a3a', only: 'movie' },
];
const DEFAULTS = ['nfx', 'hbm', 'dnp', 'amp', 'atp', 'hlu', 'pmp', 'pcp'];
const IDS = SERVICES.map(s => s.id);
const DAY = 864e5;

// Sorts one service's lists into rows. Every row is complete; the page removes repeats when it shows them together.
function arrange(shows, movies, now = Date.now()) {
  const year = new Date(now).getFullYear(), all = [];
  for (let i = 0; i < Math.max(shows.length, movies.length); i++) all.push(...[shows[i], movies[i]].filter(Boolean));
  const out = x => { const t = Date.parse(x.released || ''); return Number.isFinite(t) ? t : null; };
  const soon = x => out(x) ? out(x) > now : x.entry.year > year;
  const ready = all.filter(x => !soon(x)), rows = [], add = (label, l) => { const items = [...new Set(l.map(x => x.entry))]; if (items.length) rows.push({ label, items }); };
  add('Trending shows', ready.filter(x => x.show)); add('Trending movies', ready.filter(x => !x.show));
  add('New releases', ready.filter(x => out(x) && now - out(x) < 365 * DAY).sort((a, b) => out(b) - out(a)));
  add('Top rated', ready.filter(x => Number(x.entry.rating) >= 7.8).sort((a, b) => b.entry.rating - a.entry.rating));
  const by = new Map(); for (const x of ready) for (const g of x.entry.genres || []) by.set(g, [...(by.get(g) || []), x]);
  for (const [g, l] of [...by].filter(([, l]) => l.length >= 6).sort((a, b) => b[1].length - a[1].length).slice(0, 8)) add(g, l);
  add('Coming soon', all.filter(soon).sort((a, b) => (out(a) || Infinity) - (out(b) || Infinity)));
  return rows;
}
// ---- JustWatch ----
const QUERY = `query Titles($c: Country!, $f: TitleFilter!, $n: Int!, $o: Int) { popularTitles(country: $c, filter: $f, first: $n, sortBy: POPULAR, sortRandomSeed: 0, offset: $o) { totalCount edges { node { objectType content(country: $c, language: "en") { title originalReleaseYear originalReleaseDate shortDescription genres { shortName } externalIds { imdbId } scoring { imdbScore } } } } } }`;
const GENRES = { act: 'Action', ani: 'Animation', cmy: 'Comedy', crm: 'Crime', doc: 'Documentary', drm: 'Drama', fnt: 'Fantasy', hst: 'History', hrr: 'Horror', fml: 'Family', msc: 'Music', trl: 'Thriller', rma: 'Romance', scf: 'Sci-Fi', spt: 'Sport', war: 'War', wsn: 'Western', rly: 'Reality-TV' };
const kept = new Map(), PAGE = 100; let turn = Promise.resolve();
// One question at a time, and answers are kept: a day's lists hardly change, and it is a favor that JustWatch answers at all
function ask(query, variables, ttl) {
  const key = JSON.stringify([query.length, variables]), hit = kept.get(key); if (hit && hit.until > Date.now()) return hit.job;
  const job = turn.then(async () => { const r = await fetch('https://apis.justwatch.com/graphql', { method: 'POST', signal: AbortSignal.timeout(12000), headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ query, variables }) }); if (!r.ok) throw new Error(`JustWatch answered with error ${r.status}`); const d = (await r.json()).data; if (!d) throw new Error('JustWatch gave no list'); return d; });
  turn = job.catch(() => { }); if (kept.size > 300) kept.clear(); kept.set(key, { until: Date.now() + ttl, job }); job.catch(() => kept.delete(key)); return job;
}
const watch = async (c, filter, { first = PAGE, offset = 0, ttl = 6 * 3600e3 } = {}) => { const p = (await ask(QUERY, { c, f: filter, n: first, o: offset }, ttl)).popularTitles; if (!p) throw new Error('JustWatch gave no list'); return { total: p.totalCount || 0, list: p.edges.map(e => meta(e.node)).filter(Boolean) }; };
// The countries JustWatch follows. The United States is always the one shown unless another is picked
const COUNTRIES = 'US AD AE AG AL AO AR AT AU AZ BA BB BE BF BG BH BM BO BR BS BY BZ CA CD CH CI CL CM CO CR CU CV CY CZ DE DK DO DZ EC EE EG ES FI FJ FR GB GF GG GH GI GQ GR GT GY HK HN HR HU ID IE IL IN IQ IS IT JM JO JP KE KR KW LB LC LI LT LU LV LY MA MC MD ME MG MK ML MT MU MW MX MY MZ NE NG NI NL NO NZ OM PA PE PF PG PH PK PL PS PT PY QA RO RS RU SA SC SE SG SI SK SM SN SV TC TD TH TN TR TT TW TZ UA UG UY VA VE XK YE ZA ZM ZW'.split(' ');
const PACKAGES = 'query Packages($c: Country!) { packages(country: $c, platform: WEB, includeAddons: false) { shortName clearName } }';
// “nfx@GB” is Netflix in the United Kingdom
const split = key => { const [id, c = 'US'] = String(key || '').split('@'); return { s: service(id), c: COUNTRIES.includes(c) ? c : 'US' }; };
async function codes(s, c) { if (c === 'US') return s.jw; const l = (await ask(PACKAGES, { c }, 7 * DAY)).packages.filter(p => s.is.test(p.clearName.trim())).map(p => p.shortName); if (!l.length) throw Object.assign(new Error(`JustWatch does not list ${s.name} in that country.`), { none: true }); return l; }
function meta({ objectType, content: c }) {
  const id = c?.externalIds?.imdbId; if (!/^tt\d+$/.test(id || '') || !c.title) return null; const type = objectType === 'SHOW' ? 'series' : 'movie', art = k => `https://images.metahub.space/${k}/medium/${id}/img`;
  return { id, type, name: c.title, releaseInfo: c.originalReleaseYear ? String(c.originalReleaseYear) : undefined, released: c.originalReleaseDate || undefined, description: c.shortDescription || undefined, genres: (c.genres || []).map(g => GENRES[g.shortName]).filter(Boolean), imdbRating: c.scoring?.imdbScore ? String(c.scoring.imdbScore) : undefined, poster: art('poster'), background: art('background') };
}
const service = id => { const s = SERVICES.find(x => x.id === id); if (!s) throw new Error('That streaming service is not available.'); return s; };
const put = (index, l) => l.map(m => ({ entry: index.add(m, null), released: m.released, show: m.type === 'series' })).filter(x => x.entry);
async function catalog(key, index) {
  const { s, c } = split(key), kinds = s.only === 'movie' ? ['MOVIE'] : ['SHOW', 'MOVIE'];
  try {
    const packages = await codes(s, c), got = await Promise.all(kinds.map(k => watch(c, { packages, objectTypes: [k] }))), of = k => got[kinds.indexOf(k)] || { total: 0, list: [] }; if (!got.some(g => g.list.length)) throw new Error('empty');
    return { rows: arrange(put(index, of('SHOW').list), put(index, of('MOVIE').list)), partial: false, whole: true, totals: { series: of('SHOW').total, movie: of('MOVIE').total } };
  } catch (e) { if (c !== 'US') throw e.none ? e : new Error('The list for that country is not answering right now. Try again in a minute.'); return smallCatalog(s, index); }
}
// The next stretch of everything a service has, most popular first
async function more(key, type, offset, index) { const { s, c } = split(key), r = await watch(c, { packages: await codes(s, c), objectTypes: [type === 'movie' ? 'MOVIE' : 'SHOW'] }, { offset: Math.max(0, Math.min(5000, Math.floor(offset) || 0)) }); return { items: put(index, r.list).map(x => x.entry), next: offset + PAGE < r.total && r.list.length ? offset + PAGE : null, total: r.total }; }
// Looks through the whole of one service. “vision quest” also finds “VisionQuest”
async function search(key, q, index) {
  const { s, c } = split(key), words = String(q || '').trim().slice(0, 80), ways = [...new Set([words, words.replace(/[\s\-:'’.]+/g, '')])].filter(x => x.length > 1); if (!ways.length) return []; const packages = await codes(s, c);
  const got = await Promise.allSettled(ways.map(searchQuery => watch(c, { packages, searchQuery }, { first: 40, ttl: 3600e3 }))); if (got.every(g => g.status === 'rejected')) throw got[0].reason;
  return [...new Set(got.flatMap(g => g.status === 'fulfilled' ? put(index, g.value.list) : []).map(x => x.entry))];
}
// What people watch now, and what just came out, over all the services above together. Each title says which service has it
const WIDE = sort => `query Wide($c: Country!, $f: TitleFilter!, $n: Int!) { popularTitles(country: $c, filter: $f, first: $n, sortBy: ${sort}, sortRandomSeed: 0) { edges { node { objectType content(country: $c, language: "en") { title originalReleaseYear originalReleaseDate shortDescription genres { shortName } externalIds { imdbId } scoring { imdbScore } } offers(country: $c, platform: WEB) { monetizationType package { shortName } } } } } }`;
const ALL = [...new Set(SERVICES.flatMap(s => s.jw))];
// Of the services that have a title, one this person uses, else the first
function home(offers, mine = []) { const l = [...new Set((offers || []).filter(o => ['FLATRATE', 'FREE', 'ADS'].includes(o.monetizationType)).map(o => SERVICES.find(s => s.jw.includes(o.package?.shortName))).filter(Boolean))]; const s = l.find(s => mine.includes(s.id)) || l[0]; return s ? { id: s.id, name: s.name } : null; }
async function wide(what, type, index, mine, now = Date.now()) {
  const fresh = what === 'fresh', f = { packages: ALL, objectTypes: [type === 'movie' ? 'MOVIE' : 'SHOW'], ...(fresh && { releaseYear: { min: new Date(now - 150 * DAY).getFullYear() } }) }, r = (await ask(WIDE(fresh ? 'POPULAR' : 'TRENDING'), { c: 'US', f, n: fresh ? 100 : 60 }, 3 * 3600e3)).popularTitles;
  let l = (r?.edges || []).map(e => ({ m: meta(e.node), on: home(e.node.offers, mine) })).filter(x => x.m && x.on).map(x => ({ entry: index.add(x.m, null), on: x.on, out: Date.parse(x.m.released || '') || 0 })).filter(x => x.entry && x.out <= now); if (fresh) l = l.filter(x => now - x.out < 150 * DAY).sort((a, b) => b.out - a.out);
  const seen = new Set(); return l.filter(x => !seen.has(x.entry) && seen.add(x.entry)).slice(0, 30);
}
async function smallCatalog(s, index) {
  const get = async type => { const { metas } = await getJson(`${BASE}/catalog/${type}/${s.id}.json`, { ttl: 3600e3, timeout: 20000 }); return put(index, (metas || []).map(m => ({ ...m, type }))); };
  const [shows, movies] = await Promise.allSettled([s.only === 'movie' ? [] : get('series'), get('movie')]);
  if (movies.status === 'rejected' && (shows.status === 'rejected' || s.only)) throw new Error('The list of what is on each service is not answering right now. Try again in a minute.');
  return { rows: arrange(shows.value || [], movies.value || []), partial: shows.status !== movies.status, whole: false };
}
module.exports = { SERVICES, DEFAULTS, IDS, COUNTRIES, arrange, catalog, more, search, split, wide, home };
