'use strict';
// Merges the same show or film arriving from several add-ons into one entry.

const GROUP = { anime: 'series', show: 'series', tvshow: 'series', film: 'movie' };
const group = type => GROUP[type] || type;

function normTitle(name) {
  return String(name || '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\((?:19|20)\d{2}\)\s*$/, '')
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/^(the|a|an) (?=\S)/, '')
    .trim();
}

function yearOf(meta) {
  const m = String(meta.releaseInfo || meta.year || meta.released || '').match(/(?:19|20)\d{2}/)
    || String(meta.name || '').match(/\(((?:19|20)\d{2})\)\s*$/);
  return m ? Number(m[1] || m[0]) : null;
}

function imdbOf(meta) {
  for (const v of [meta.imdb_id, meta.imdbId, meta.id, meta.behaviorHints?.defaultVideoId]) {
    const m = /^(tt\d{5,})/.exec(v || '');
    if (m) return m[1];
  }
  return null;
}

class TitleIndex {
  constructor() { this.byKey = new Map(); this.byAlias = new Map(); this.byName = new Map(); this.n = 0; }

  get(key) { return this.byAlias.get(key) || null; }

  _aliases(meta) {
    const g = group(meta.type), out = [];
    const imdb = imdbOf(meta);
    if (imdb) out.push(`${g}|${imdb}`);
    if (meta.id) out.push(`${g}|${meta.id}`);
    const tmdb = meta.moviedb_id || meta.tmdb_id;
    if (tmdb) out.push(`${g}|tmdb:${tmdb}`);
    return out;
  }

  _byName(meta, imdb, year) {
    const list = [...(this.byName.get(`${group(meta.type)}|${normTitle(meta.name)}`) || [])]
      .filter(e => !(imdb && e.imdb && imdb !== e.imdb)); // different IMDb ids are different titles
    const dated = list.filter(e => year && e.year && Math.abs(e.year - year) <= 1);
    if (dated.length) return dated.find(e => e.year === year) || dated[0];
    const undated = list.filter(e => !year || !e.year);
    return undated.length === 1 && list.length === 1 ? undated[0] : null; // never guess between remakes
  }

  add(meta, addon) {
    if (!meta || !meta.id || !meta.name || !meta.type) return null;
    const imdb = imdbOf(meta), year = yearOf(meta), aliases = this._aliases(meta);
    const hits = [...new Set(aliases.map(a => this.byAlias.get(a)).filter(Boolean))];
    if (!hits.length) { const h = this._byName(meta, imdb, year); if (h) hits.push(h); }
    let entry = hits[0];
    if (!entry) {
      entry = { key: `t${++this.n}`, type: meta.type, name: meta.name, year: null, imdb: null, ids: [], sources: [], poster: null, background: null, logo: null, description: null, genres: [], rating: null, cast: [], director: [], runtime: null, popularity: 0 };
      this.byKey.set(entry.key, entry);
      this.byAlias.set(entry.key, entry);
    }
    for (const other of hits.slice(1)) this._absorb(entry, other);
    this._fill(entry, meta, addon, imdb, year);
    for (const a of aliases) this.byAlias.set(a, entry);
    const nk = `${group(meta.type)}|${normTitle(meta.name)}`;
    if (!this.byName.has(nk)) this.byName.set(nk, new Set());
    this.byName.get(nk).add(entry);
    return entry;
  }

  // Every add-on's picture is kept, a few at most: the first one shows, the others step in when it does not load
  _pics(e, l) { for (const p of l) if (typeof p === 'string' && /^(https?:|data:image)/.test(p) && p.length < 2000 && p !== e.poster && !(e.posters ||= []).includes(p) && e.posters.length < 4) e.posters.push(p); }
  _fill(e, meta, addon, imdb, year) {
    e.imdb ||= imdb; e.year ||= year;
    for (const f of ['poster', 'background', 'logo', 'description']) e[f] ||= meta[f] || null; this._pics(e, [meta.poster]);
    if (!e.genres.length) e.genres = [].concat(meta.genres || meta.genre || []).slice(0, 4);
    if (!e.cast.length) e.cast = [].concat(meta.cast || []).slice(0, 6);
    if (!e.director.length) e.director = [].concat(meta.director || []).slice(0, 3);
    e.runtime ||= meta.runtime || null; e.popularity ||= Number(meta.popularity) || 0; e._bag = null;
    e.rating ||= meta.imdbRating || null;
    if (!e.ids.some(i => i.id === meta.id && i.type === meta.type)) e.ids.push({ type: meta.type, id: meta.id, addon: addon?.url || null });
    if (addon?.name && !e.sources.includes(addon.name)) e.sources.push(addon.name);
  }

  _absorb(into, other) {
    for (const f of ['imdb', 'year', 'poster', 'background', 'logo', 'description', 'rating']) into[f] ||= other[f]; this._pics(into, [other.poster, ...other.posters || []]);
    for (const i of other.ids) if (!into.ids.some(x => x.id === i.id && x.type === i.type)) into.ids.push(i);
    for (const s of other.sources) if (!into.sources.includes(s)) into.sources.push(s);
    for (const [k, v] of this.byAlias) if (v === other) this.byAlias.set(k, into);
    for (const set of this.byName.values()) if (set.delete(other)) set.add(into);
    this.byKey.delete(other.key);
  }
}

module.exports = { TitleIndex, normTitle, yearOf, imdbOf, group };
