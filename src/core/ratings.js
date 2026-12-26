'use strict';
// Finds the age rating of a show or movie. Several places are asked, exact ones first. Without an answer a title has no rating, and nothing is guessed.
const { normTitle } = require('./merge');
const MOVIE = ['G', 'PG', 'PG-13', 'R', 'NC-17'], TV = ['TV-Y', 'TV-G', 'TV-Y7', 'TV-PG', 'TV-14', 'TV-MA'], ALL = [...MOVIE, ...TV];
const AGE = { G: 0, PG: 8, 'PG-13': 13, R: 17, 'NC-17': 18, 'TV-Y': 0, 'TV-G': 0, 'TV-Y7': 7, 'TV-PG': 8, 'TV-14': 14, 'TV-MA': 17 };
// “Rated PG-13”, “TV-Y7-FV” or “tvpg” as one of the ratings above. Not Rated, Approved and the like are no rating
function read(raw) {
  const s = String(raw || '').toUpperCase().replace(/^RATED\s+/, '').replace(/[\s_]+/g, '-').trim(); const t = /^TV-?(Y7|Y|G|PG|14|MA)(-|$)/.exec(s); if (t) return `TV-${t[1]}`;
  const m = /^(G|PG-?13|PG|R|NC-?17)$/.exec(s); return m ? m[1].replace(/^PG-?13$/, 'PG-13').replace(/^NC-?17$/, 'NC-17') : null;
}
const strictest = l => l.filter(Boolean).sort((a, b) => AGE[b] - AGE[a] || ALL.indexOf(b) - ALL.indexOf(a))[0] || null;

const UA = { 'user-agent': 'Couchside (personal desktop media app)', accept: 'application/json' };
const json = async (url, get, ms = 15000) => { const r = await get(url, { headers: UA, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status }); return r.json(); };

// ---- movies, many at once ----
// Other countries' film ratings, as the closest US one, rounded up. Used only where there is no US rating
const ABROAD = {
  P2629: ['UK', [[/^U\b/, 'G'], [/^PG/, 'PG'], [/^12/, 'PG-13'], [/^(15|18|AA|X|R18)/, 'R']]], P1981: ['Germany', [[/FSK 0/, 'G'], [/FSK 6/, 'PG'], [/FSK 12/, 'PG-13'], [/FSK 1[68]/, 'R']]],
  P3216: ['Brazil', [[/^L$/, 'G'], [/^10/, 'PG'], [/^1[24]/, 'PG-13'], [/^1[68]/, 'R']]], P3156: ['Australia', [[/^G$/, 'G'], [/^PG$/, 'PG'], [/^M$/, 'PG-13'], [/^(MA|R|X)/, 'R']]],
  P3650: ['Austria', [[/all ages/, 'G'], [/6 years/, 'PG'], [/1[02] years/, 'PG-13'], [/1[468] years/, 'R']]], P7573: ['Ireland', [[/^G$/, 'G'], [/^PG$/, 'PG'], [/^12/, 'PG-13'], [/^(15|16|18)/, 'R']]],
};
function abroad(list) { // [{ p, label }]
  const got = []; for (const { p, label } of list) { const [where, map] = ABROAD[p] || []; const r = map?.find(([re]) => re.test(label))?.[1]; if (r) got.push({ r, where, label }); }
  const r = strictest(got.map(g => g.r)); if (!r) return null; const g = got.find(x => x.r === r); return { r, by: 'Wikidata', from: `${g.where}: ${g.label.replace(/ certificate$/, '')}` };
}
async function wikidata(ids, get = fetch) {
  const out = new Map(); for (let i = 0; i < ids.length; i += 150) {
    const part = ids.slice(i, i + 150).filter(x => /^tt\d+$/.test(x)); if (!part.length) continue;
    const q = `SELECT ?id ?p ?rLabel WHERE { VALUES ?id { ${part.map(x => `"${x}"`).join(' ')} } VALUES ?p { wdt:P1657 ${Object.keys(ABROAD).map(p => `wdt:${p}`).join(' ')} } ?n wdt:P345 ?id ; ?p ?r . SERVICE wikibase:label { bd:serviceParam wikibase:language "en" } }`;
    let rows = null; for (const host of ['query.wikidata.org', 'query-next.wikidata.org']) try { rows = (await json(`https://${host}/sparql?format=json&query=${encodeURIComponent(q)}`, get, 25000)).results.bindings; break; } catch { /* the second address */ }
    if (!rows) throw new Error('wikidata'); const by = new Map(); for (const b of rows) (by.get(b.id.value) || by.set(b.id.value, []).get(b.id.value)).push({ p: b.p.value.split('/').pop(), label: b.rLabel?.value || '' });
    for (const [id, l] of by) { const us = strictest(l.filter(x => x.p === 'P1657').map(x => read(x.label))); const r = us ? { r: us, by: 'Wikidata' } : abroad(l); if (r) out.set(id, r); }
  } return out;
}
// ---- one at a time ----
const base = s => normTitle(String(s || '').replace(/\s*\((?:19|20)\d\d\)\s*$/, '').replace(/,?\s*(season|vol(ume)?\.?|series)\s*\d+.*$/i, ''));
// Apple's store. The name has to match exactly; of several matches the strictest counts
async function apple(item, get = fetch) {
  const film = item.type === 'movie', j = await json(`https://itunes.apple.com/search?term=${encodeURIComponent(item.name.slice(0, 80))}&country=US&limit=25&${film ? 'media=movie&entity=movie' : 'media=tvShow&entity=tvSeason'}`, get), want = base(item.name);
  const hit = (j.results || []).filter(x => base(film ? x.trackName : x.artistName) === want || !film && base(x.collectionName) === want).filter(x => { const y = parseInt(x.releaseDate); return !item.year || !y || (film ? Math.abs(y - item.year) <= 1 : y >= item.year - 1); });
  const r = strictest(hit.map(x => read(x.contentAdvisoryRating))); return r ? { r, by: 'Apple' } : null;
}
async function kitsu(item, get = fetch) { // anime
  const j = await json(`https://kitsu.io/api/edge/anime?filter[text]=${encodeURIComponent(item.name)}&page[limit]=5&fields[anime]=canonicalTitle,titles,ageRating,ageRatingGuide,startDate`, get), want = base(item.name);
  const hit = (j.data || []).map(d => d.attributes).filter(a => [a.canonicalTitle, ...Object.values(a.titles || {})].some(t => base(t) === want) && (!item.year || !a.startDate || Math.abs(parseInt(a.startDate) - item.year) <= 1));
  const r = strictest(hit.map(a => ({ G: 'TV-G', R: 'TV-MA', R18: 'TV-MA' })[a.ageRating] || (a.ageRating === 'PG' ? /1[2-7]|teen/i.test(a.ageRatingGuide || '') ? 'TV-14' : 'TV-PG' : null))); return r ? { r, by: 'Kitsu' } : null;
}
// The Movie Database, when Couchside has a key for it. It knows most titles by IMDb number
async function tmdb(item, key, get = fetch) {
  if (!key || !item.imdb) return null; const long = key.length > 60, api = p => json(`https://api.themoviedb.org/3${p}${long ? '' : `${p.includes('?') ? '&' : '?'}api_key=${encodeURIComponent(key)}`}`, (u, o) => get(u, long ? { ...o, headers: { ...o.headers, authorization: `Bearer ${key}` } } : o));
  const f = await api(`/find/${item.imdb}?external_source=imdb_id`), tv = f.tv_results?.[0], mv = f.movie_results?.[0];
  if (tv && item.type !== 'movie') { const c = await api(`/tv/${tv.id}/content_ratings`), r = strictest((c.results || []).filter(x => x.iso_3166_1 === 'US').map(x => read(x.rating))); return r ? { r, by: 'TMDB' } : null; }
  if (mv) { const c = await api(`/movie/${mv.id}/release_dates`), r = strictest((c.results || []).filter(x => x.iso_3166_1 === 'US').flatMap(x => x.release_dates.map(d => read(d.certification)))); return r ? { r, by: 'TMDB' } : null; } return null;
}
const own = m => read(m?.certification || m?.app_extras?.certification || m?.contentRating || m?.rated); // some add-ons say it themselves

// Remembers every answer. d: { all (saved: imdb or ref → { r, by, from, at }), save, meta(item), key() }
class Ratings {
  constructor(d, get = fetch) { Object.assign(this, d); this.get = get; this.wait = 0; this.chain = Promise.resolve(); this.asking = new Map(); }
  id(i) { return i.imdb || i.ref; }
  of(i) { const x = this.all[this.id(i)]; return x?.r ? x : null; }
  put(i, x) { const id = this.id(i); if (this.all[id]?.by === 'parent') return; this.all[id] = { ...(x || { r: null }), at: Date.now(), ...(!x && { name: i.name }) }; this.save(); }
  set(i, r) { const id = this.id(i); if (r === null) delete this.all[id]; else if (!ALL.includes(r)) throw new Error('Choose one of the ratings.'); else this.all[id] = { r, by: 'parent', at: Date.now() }; this.save(); }
  known(i) { const x = this.all[this.id(i)]; return !!x && (!!x.r || Date.now() - x.at < 7 * 864e5); } // asked again after a week
  // Apple allows about twenty questions a minute, so these go one after another
  turn(fn) { const mine = this.chain.then(async () => { const w = this.wait - Date.now(); if (w > 0) await new Promise(r => setTimeout(r, Math.min(w, 60e3))); this.wait = Date.now() + (this.gap ?? 700); try { return await fn(); } catch (e) { if (e.status === 403 || e.status === 429) this.wait = Date.now() + (this.gap ?? 60e3); throw e; } }); this.chain = mine.catch(() => { }); return mine; }
  async one(i) {
    let sure = true, r = null; const m = await this.meta(i).catch(() => null), o = own(m); const item = { ...i, year: parseInt(i.year) || parseInt(m?.releaseInfo) || null };
    if (o) r = { r: o, by: 'your add-on' };
    for (const ask of [() => tmdb(item, this.key?.(), this.get), () => this.turn(() => apple(item, this.get)), ...(/japan/i.test(m?.country || '') || (i.genres || m?.genres || []).includes('Anime') ? [() => kitsu(item, this.get)] : [])]) { if (r) break; try { r = await ask(); } catch { sure = false; } }
    if (r || sure) this.put(i, r); return r;
  }
  // Rates many. Each answer is reported as it comes
  async many(items, each = () => { }, stop = () => false) {
    const todo = [...new Map(items.filter(i => !this.known(i)).map(i => [this.id(i), i])).values()]; if (!todo.length) return;
    const films = todo.filter(i => i.type === 'movie' && i.imdb); if (films.length) try { const got = await wikidata(films.map(f => f.imdb), this.get); for (const f of films) if (got.has(f.imdb)) { this.put(f, got.get(f.imdb)); each(f); } } catch { /* the others are asked below */ }
    const rest = todo.filter(i => !this.known(i)); let n = 0; await Promise.all(Array.from({ length: 4 }, async () => { while (n < rest.length && !stop()) { const i = rest[n++], id = this.id(i); let p = this.asking.get(id); if (!p) { p = this.one(i).catch(() => null); this.asking.set(id, p); p.finally(() => this.asking.delete(id)); } if (await p) each(i); } }));
  }
}
module.exports = { MOVIE, TV, ALL, AGE, read, strictest, abroad, wikidata, apple, kitsu, tmdb, own, base, Ratings };
