'use strict';
// What comes out when. Episodes of followed shows come from the add-ons, premieres of other shows from TVmaze
// (tvmaze.com, CC BY-SA 4.0), and movies from Wikidata. None of them is told who is asking.
const DAY = 864e5, pad = n => String(n).padStart(2, '0');
const localDay = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
// Lists write a bare date as midnight UTC. That is a day, not a moment, so it must not slip to the evening before
const dayOf = s => { const t = s ? Date.parse(s) : NaN; return isNaN(t) ? null : /^\d{4}-\d\d-\d\d(T00:00:00(\.0+)?Z)?$/.test(s) ? { day: s.slice(0, 10), at: null } : { day: localDay(t), at: t }; };
const isOut = (e, now = Date.now()) => e.at ? e.at <= now : e.day <= localDay(now);
const add = (day, n) => { const [y, m, d] = day.split('-').map(Number); return localDay(new Date(y, m - 1, d + n, 12)); };
// From a month back, so nothing is missed around the first, to six months ahead
function range(now = Date.now()) { const d = new Date(now), first = localDay(new Date(d.getFullYear(), d.getMonth(), 1, 12)), back = add(localDay(now), -30); return { from: back < first ? back : first, to: localDay(new Date(d.getFullYear(), d.getMonth() + 6, 0, 12)) }; }

function wording(season, eps) {
  const n = eps.map(e => e.episode).sort((a, b) => a - b), first = n[0], last = n.at(-1);
  if (first === 1) return season === 1 ? 'New show' : `Season ${season} starts`;
  return `Season ${season}, ${n.length > 1 ? `episodes ${first} to ${last}` : `episode ${first}`}`;
}
// episodes: [{season, episode, released}]. One line per day, so a whole season on one day stays together
function episodes(list, { from, to }) {
  const by = new Map();
  for (const e of list) { const w = e.season > 0 && dayOf(e.released); if (!w || w.day < from || w.day > to) continue; const k = `${w.day}|${e.season}`, x = by.get(k) || by.set(k, { ...w, season: e.season, eps: [] }).get(k); x.eps.push(e); if (w.at) x.at = Math.min(x.at || Infinity, w.at); }
  return [...by.values()].map(x => ({ day: x.day, at: x.at, text: wording(x.season, x.eps), start: x.eps.some(e => e.episode === 1) })).sort((a, b) => a.day < b.day ? -1 : 1);
}

// ---- premieres everywhere ----
const kept = new Map();
async function daily(key, make) { const k = kept.get(key); if (k?.until > Date.now()) return k.value; const value = await make(); kept.set(key, { value, until: Date.now() + DAY / 2 }); return value; }
// Season premieres people here can watch and are likely to know, from TVmaze's list of every future episode
function premieres(list, country, { from, to }) {
  const by = new Map();
  for (const e of list) {
    const s = e._embedded?.show, w = s?.weight || 0; if (!s || e.number !== 1 || !(e.season > 0 && e.season < 1000) || !/^tt\d+$/.test(s.externals?.imdb || '') || !['Scripted', 'Animation', 'Documentary', 'Reality'].includes(s.type)) continue;
    if (e.airdate < from || e.airdate > to) continue; const at = s.network || s.webChannel, land = at?.country?.code || null;
    if (w < (s.language === 'English' ? !land || land === country ? 95 : 99 : land === null ? 95 : land === 'JP' ? 96 : 101)) continue;
    const id = `${s.externals.imdb}|${e.season}`, t = Date.parse(e.airstamp || ''); if (by.has(id)) continue;
    by.set(id, { imdb: s.externals.imdb, name: s.name, year: parseInt(s.premiered) || null, genres: s.genres || [], poster: s.image?.original || s.image?.medium || null, day: e.airdate, at: land && !isNaN(t) ? t : null, text: e.season === 1 ? 'New show' : `Season ${e.season} starts`, on: at?.name || null, start: true, weight: w });
  }
  return [...by.values()];
}
const shows = (country, span, get = fetch) => daily(`tv ${country} ${span.from}`, async () => { const r = await get('https://api.tvmaze.com/schedule/full', { headers: { accept: 'application/json', 'user-agent': 'Couchside (personal desktop media app)' }, signal: AbortSignal.timeout(45000) }); if (!r.ok) throw new Error('tvmaze'); return premieres(await r.json(), country, span); });

// ---- movies ----
const LAND = { US: 'Q30', CA: 'Q16', GB: 'Q145', AU: 'Q408', NZ: 'Q664', IE: 'Q27', DE: 'Q183', FR: 'Q142', ES: 'Q29', IT: 'Q38', NL: 'Q55', MX: 'Q96', BR: 'Q155', IN: 'Q668', SE: 'Q34', NO: 'Q20', DK: 'Q35', FI: 'Q33', PL: 'Q36' };
async function wikidata(q, get) {
  for (const host of ['query.wikidata.org', 'query-next.wikidata.org']) try { const r = await get(`https://${host}/sparql?format=json&query=${encodeURIComponent(q)}`, { headers: { accept: 'application/sparql-results+json', 'user-agent': 'Couchside (personal desktop media app)' }, signal: AbortSignal.timeout(25000) }); if (r.ok) return (await r.json()).results.bindings; } catch { /* the second address, or another day */ }
  throw new Error('wikidata');
}
// Series, seasons, episodes, specials and games also have IMDb numbers
const NOT_FILM = new Set(['Q5398426', 'Q581714', 'Q63952888', 'Q1259759', 'Q15416', 'Q3464665', 'Q21191270', 'Q1983062', 'Q7889', 'Q526877', 'Q117467246', 'Q21664088', 'Q24862']);
// A film has a date for each country and for festivals. The one for this country counts, or else the very first anywhere
function filmDay(dates, land) { const here = dates.filter(d => d.land === land).map(d => d.day).sort(); return here[0] || dates.map(d => d.day).sort()[0] || null; }
async function films(country, span, more = [], get = fetch) {
  const land = LAND[country] || LAND.US, tomorrow = add(span.to, 1);
  // Three small questions. Asked as one, Wikidata needs half a minute; apart, under a second
  const known = await daily(`film ${span.from}`, async () => {
    const found = new Map(); for (const b of await wikidata(`SELECT ?id ?l WHERE { ?n wdt:P577 ?d . hint:Prior hint:rangeSafe true . FILTER(?d >= "${span.from}T00:00:00Z"^^xsd:dateTime && ?d < "${tomorrow}T00:00:00Z"^^xsd:dateTime) ?n wdt:P345 ?id ; wikibase:sitelinks ?l . FILTER(?l > 3) }`, get)) if (/^tt\d+$/.test(b.id.value)) found.set(b.id.value, Number(b.l.value) || 0);
    const top = [...found].sort((a, b) => b[1] - a[1]).slice(0, 260); if (!top.length) return []; const about = new Map();
    for (const b of await wikidata(`SELECT ?id ?name ?mul ?k WHERE { VALUES ?id { ${top.map(x => `"${x[0]}"`).join(' ')} } ?n wdt:P345 ?id ; wdt:P31 ?k . OPTIONAL { ?n rdfs:label ?name . FILTER(LANG(?name) = "en") } OPTIONAL { ?n rdfs:label ?mul . FILTER(LANG(?mul) = "mul") } }`, get)) { const x = about.get(b.id.value) || about.set(b.id.value, { name: b.name?.value || b.mul?.value || '', kinds: [] }).get(b.id.value); x.kinds.push(b.k.value.split('/').pop()); }
    return top.map(([id, weight]) => ({ id, weight, ...about.get(id) })).filter(f => f.name && !f.kinds.some(k => NOT_FILM.has(k)));
  });
  const want = [...new Set([...known.map(f => f.id), ...more.filter(i => /^tt\d+$/.test(i))])]; if (!want.length) return [];
  const dates = await daily(`dates ${want.join()}`, async () => { const by = new Map(); for (const b of await wikidata(`SELECT ?id ?d ?pl WHERE { VALUES ?id { ${want.map(i => `"${i}"`).join(' ')} } ?n wdt:P345 ?id ; p:P577 ?s . ?s psv:P577 [ wikibase:timeValue ?d ; wikibase:timePrecision 11 ] . OPTIONAL { ?s pq:P291 ?pl } }`, get)) (by.get(b.id.value) || by.set(b.id.value, []).get(b.id.value)).push({ day: b.d.value.slice(0, 10), land: b.pl?.value.split('/').pop() || null }); return by; });
  const about = new Map(known.map(f => [f.id, f])), out = [];
  for (const id of want) { const day = filmDay(dates.get(id) || [], land); if (day && day >= span.from && day <= span.to) out.push({ imdb: id, name: about.get(id)?.name || '', weight: about.get(id)?.weight || 0, asked: more.includes(id), day, at: null, text: 'Movie release', start: true }); }
  return [...out.filter(f => f.asked), ...out.filter(f => !f.asked).sort((a, b) => b.weight - a.weight).slice(0, 70)];
}

// ---- reminders ----
// r: { ref, item, at (when it was set), events: [{day, at, text}] }. The newest thing that came out since it was set, or null
function due(r, now = Date.now()) {
  const since = localDay(r.at), old = add(localDay(now), -30);
  const e = (r.events || []).filter(e => e.day >= since && e.day >= old && isOut(e, now) && !(e.at && e.at < r.at)).sort((a, b) => a.day < b.day ? 1 : -1)[0]; return e ? { key: `drop:${r.ref}|${e.day}`, item: r.item, day: e.day, text: e.text, movie: r.item.type === 'movie' } : null;
}
const next = (r, now = Date.now()) => (r.events || []).filter(e => !isOut(e, now)).sort((a, b) => a.day < b.day ? -1 : 1)[0] || null;
module.exports = { wording, localDay, dayOf, isOut, range, episodes, premieres, shows, films, filmDay, due, next };
