'use strict';
// Plain-language search and taste-based recommendations. Everything runs on this PC.
const { resourceUrl, getJson, active, isLive, isFile } = require('./addons');
const { normTitle } = require('./merge');

const GENRES = {
  Action: 'action explosive explosions fights fighting martial arts superhero superheroes',
  Adventure: 'adventure adventurous quest treasure', Animation: 'animation animated cartoon cartoons anime',
  Biography: 'biography biographical biopic biopics', Comedy: 'comedy comedies funny hilarious laugh laughs humor sitcom sitcoms silly',
  Crime: 'crime gangster gangsters mafia mob heist heists detective detectives', Documentary: 'documentary documentaries docs docuseries',
  Drama: 'drama dramas dramatic emotional sad tearjerker', Family: 'family kids kid children childrens', Fantasy: 'fantasy magic magical wizards dragons',
  History: 'history historical period', Horror: 'horror scary creepy spooky terrifying slasher zombie zombies haunted', Mystery: 'mystery mysteries whodunit detective detectives',
  Romance: 'romance romantic love romcom romcoms', 'Sci-Fi': 'scifi futuristic space aliens alien robots dystopian', Sport: 'sport sports football basketball baseball boxing racing',
  Thriller: 'thriller thrillers suspense suspenseful tense psychological', War: 'war military ww2 wwii', Western: 'western westerns cowboy cowboys', 'Reality-TV': 'reality', 'Talk-Show': 'talkshow', 'Game-Show': 'gameshow',
};
const WORD = new Map();
for (const [g, words] of Object.entries(GENRES)) for (const w of words.split(' ')) WORD.set(w, [...(WORD.get(w) || []), g]);
WORD.set('romcom', ['Comedy', 'Romance']); WORD.set('romcoms', ['Comedy', 'Romance']);
// Words that name a subject as well as a genre still count toward the story
const SUBJECT = new Set('superhero superheroes heist heists mafia detective detectives zombie zombies haunted wizards dragons aliens alien robots space boxing racing football basketball baseball cowboys whodunit treasure magic'.split(' '));
const STOP = new Set('a an the and or of in on at to for with about from by that is are was i me my we us our want wanna watch watching something some any show find give good great really very set where who like similar'.split(' '));
const PHRASES = [[/\bsci[- ]?fi\b|\bscience fiction\b/g, 'scifi'], [/\brom[- ]?coms?\b|\bromantic comed(y|ies)\b/g, 'romcom'], [/\bfeel[- ]good\b/g, 'funny family'], [/\btalk shows?\b/g, 'talkshow'], [/\bgame shows?\b/g, 'gameshow'], [/\breality (tv|shows?)\b/g, 'reality series'], [/\btv shows?\b/g, 'series'], [/\btrue crime\b/g, 'crime documentary']];
const stem = w => w.length > 4 ? w.replace(/(ies)$/, 'y').replace(/(?<!s)s$/, '') : w;
const words = t => normTitle(t).split(' ').filter(w => w.length > 2 && !STOP.has(w)).map(stem);

function understand(query, now = new Date().getFullYear()) {
  let q = ' ' + String(query).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, '') + ' ';
  const out = { type: null, genres: [], keywords: [], from: null, to: null, minRating: 0, maxMinutes: 0, like: null };
  const like = /\b(?:something |movies? |films? |shows? |series )?(?:like|similar to) (.+?)\s*$/.exec(q);
  if (like && !/^(me|you|this|that|it)$/.test(like[1])) { out.like = like[1].trim(); q = q.slice(0, like.index) + ' ' + (/(movie|film|show|series)/.exec(like[0].split(/like|similar/)[0])?.[0] || '') + ' '; }
  for (const [re, w] of PHRASES) q = q.replace(re, w);
  const eat = (re, fn) => { q = q.replace(re, (...m) => { fn(m); return ' '; }); };
  eat(/\b(?:from |in )?(?:the )?((?:19|20)?\d0)s\b/, m => { let y = Number(m[1]); if (y < 100) y += y <= now % 100 ? 2000 : 1900; out.from = y; out.to = y + 9; });
  eat(/\b(?:since|after) ((?:19|20)\d\d)\b/, m => { out.from = Number(m[1]); out.to = now + 1; });
  eat(/\bbefore ((?:19|20)\d\d)\b/, m => { out.from = 1900; out.to = Number(m[1]) - 1; });
  if (!out.from) eat(/\b((?:19|20)\d\d)\b/, m => { out.from = out.to = Number(m[1]); });
  if (!out.from) eat(/\b(new|newest|latest|recent)\b/, () => { out.from = now - 1; out.to = now + 1; });
  if (!out.from) eat(/\b(old|classics?)\b/, () => { out.from = 1920; out.to = 1985; });
  eat(/\b(best|top|top rated|highly rated|acclaimed)( rated)?\b/, () => { out.minRating = 7.5; });
  eat(/\bunder (\d+(?:\.\d+)?) ?(hours?|hrs?|minutes?|mins?)\b/, m => { out.maxMinutes = Number(m[1]) * (/^h/.test(m[2]) ? 60 : 1); });
  eat(/\bshort (?=movies?|films?)/, () => { out.maxMinutes = 100; });
  for (const w of q.replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean)) {
    if (/^(movies?|films?)$/.test(w)) { out.type = 'movie'; continue; }
    if (/^(shows|series|tv)$/.test(w) || (w === 'show' && !out.type && !/\bshow me\b/.test(q))) { out.type = 'series'; continue; }
    if (STOP.has(w)) continue;
    const g = WORD.get(w);
    if (g) out.genres.push({ any: g, subject: SUBJECT.has(w) ? stem(w) : null }); else if (w.length > 1) out.keywords.push(stem(w));
  }
  out.intent = Boolean(out.genres.length || out.from || out.minRating || out.maxMinutes || out.like);
  return out;
}

function describe(u, likeName) {
  if (u.like) return likeName ? `Like ${likeName}` : null;
  const gs = [...new Set(u.genres.map(g => g.any[0] === 'Comedy' && g.any.includes('Romance') ? 'romantic comedy' : g.any[0].toLowerCase()))];
  const noun = u.type === 'movie' ? 'movies' : u.type === 'series' ? 'shows' : 'movies and shows';
  let s = [u.minRating ? 'top-rated' : '', gs.join(' '), noun].filter(Boolean).join(' ');
  if (u.maxMinutes) s += ` under ${u.maxMinutes} minutes`;
  if (u.from) s += u.from === u.to ? ` from ${u.from}` : u.to - u.from === 9 ? ` from the ${u.from}s` : u.from < 1930 ? ` from before ${u.to + 1}` : ` since ${u.from}`;
  if (u.keywords.length) s += ` about ${u.keywords.join(' ')}`;
  return s[0].toUpperCase() + s.slice(1);
}

const extras = c => Array.isArray(c.extra) ? c.extra : (c.extraSupported || []).map(name => ({ name, options: name === 'genre' ? c.genres : undefined }));
// Gathers titles to choose from: matching genre and year lists from every add-on, a few pages deep.
async function pool(addons, index, { genres = [], years = [], type = null, pages = 2 }) {
  const jobs = [];
  for (const a of active(addons)) for (const c of a.manifest.catalogs || []) {
    if (isLive(c.type) || type && c.type !== type && !(type === 'series' && c.type === 'anime')) continue;
    const ex = extras(c), genre = ex.find(e => e.name === 'genre'), opts = (genre?.options || []).filter(Boolean).map(String);
    if (ex.some(e => e.isRequired && e.name !== 'genre')) continue;
    const byYear = opts.length && opts.every(o => /^\d{4}$/.test(o)), picks = [];
    if (byYear) picks.push(...years.map(String).filter(y => opts.includes(y)).map(y => ({ genre: y })));
    else {
      const m = genres.map(g => opts.find(o => normTitle(o) === normTitle(g))).filter(Boolean);
      picks.push(...m.map(g => ({ genre: g }))); if (!m.length && !genre?.isRequired) picks.push(null);
    }
    for (const p of picks) jobs.push([a, c, p, ex.some(e => e.name === 'skip') && !byYear ? pages : 1]);
  }
  const found = new Set(), queue = jobs.slice(0, 60);
  await Promise.all(Array.from({ length: 10 }, async () => {
    for (let j; (j = queue.shift());) {
      const [a, c, p, n] = j; let skip = 0;
      for (let i = 0; i < n; i++) {
        let metas; try { ({ metas } = await getJson(resourceUrl(a, 'catalog', c.type, c.id, p || skip ? { ...p, ...(skip && { skip }) } : null), { ttl: 60 * 60e3 })); } catch { break; }
        if (!metas?.length) break;
        for (const m of metas) { const e = index.add(m, { url: a.url, name: a.manifest.name }); if (e) found.add(e); }
        skip += metas.length;
      }
    }
  }));
  return [...new Set([...found].map(e => index.get(e.key) || e))].filter(e => !isFile(e));
}

const has = (e, g) => e.genres.some(x => normTitle(x) === normTitle(g));
const minutes = e => { const h = /(\d+)\s*h/.exec(e.runtime || ''), m = /(\d+)\s*m/.exec(e.runtime || ''); return (h ? h[1] * 60 : 0) + (m ? Number(m[1]) : 0); };
const bag = e => e._bag ||= new Set([...words(e.description || ''), ...words(e.name)]);

// Movies and shows about sport, best rated first
async function aboutSport(addons, index) { return (await pool(addons, index, { genres: ['Sport'], pages: 2 })).filter(e => has(e, 'Sport') || has(e, 'Sports')).sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0)).slice(0, 40); }
async function smartSearch(addons, query, index, findTitle) {
  const u = understand(query);
  if (u.like) {
    const seed = await findTitle(u.like);
    if (seed) { const list = (await similar(addons, index, [{ facts: seed, weight: 1 }], new Set([seed.ref]))).filter(e => !u.type || e.type === u.type); return { label: describe(u, seed.name), items: list.slice(0, 40) }; }
    u.keywords.push(...words(u.like)); u.like = null;
  }
  if (!u.intent && !u.keywords.length) return null;
  const years = []; if (u.from) for (let y = u.to; y >= u.from && years.length < 12; y--) years.push(y);
  const all = await pool(addons, index, { genres: [...new Set(u.genres.flatMap(g => g.any))], years, type: u.type, pages: u.keywords.length ? 4 : 3 });
  const scored = [];
  for (const e of all) {
    if (u.type && (e.type === 'anime' ? 'series' : e.type) !== u.type) continue;
    if (u.from && !(e.year >= u.from && e.year <= u.to)) continue;
    if (u.minRating && !(Number(e.rating) >= u.minRating)) continue;
    if (u.maxMinutes && !(minutes(e) && minutes(e) <= u.maxMinutes)) continue;
    // Each genre word must fit, though a word can cover two ("detective" is crime or mystery)
    const rom = g => g.any.includes('Comedy') && g.any.includes('Romance');
    if (!u.genres.every(g => rom(g) ? g.any.every(x => has(e, x)) : g.any.some(x => has(e, x)))) continue;
    const name = new Set(words(e.name)), people = normTitle([...e.cast, ...e.director].join(' ')).split(' ').map(stem);
    let hits = 0, score = 0;
    for (const k of u.keywords) { const s = (name.has(k) ? 4 : 0) + (people.includes(k) ? 4 : 0) + (bag(e).has(k) ? 2 : 0); if (s) hits++; score += s; }
    if (u.keywords.length && !hits) continue;
    for (const g of u.genres) if (g.subject && bag(e).has(g.subject)) score += 2.5;
    scored.push([hits * 6 + score + (Number(e.rating) || 5) / 4 + Math.min(2, e.popularity || 0) / 2 + (e.genres.length && u.genres.some(g => g.any.includes(e.genres[0])) ? 0.6 : 0), e]);
  }
  if (!u.intent && u.keywords.length > 1) { const full = scored.filter(([s]) => s >= u.keywords.length * 6); if (full.length) return finish(full); }
  return finish(scored);
  function finish(list) { return { label: u.intent ? describe(u) : 'Matches in the story or cast', items: list.sort((a, b) => b[0] - a[0]).map(x => x[1]).slice(0, 60) }; }
}

// ---- recommendations ----
// seeds: [{facts: {genres, cast, director, description, name}, weight}]
// tired(ref): shown for days without being opened. Those go behind the others
async function similar(addons, index, seeds, skip, tired = () => false) {
  const taste = new Map(), plus = (k, w) => taste.set(k, (taste.get(k) || 0) + w);
  const traits = e => [...(e.genres || []).map(g => ['g:' + normTitle(g), 1]), ...(e.cast || []).slice(0, 5).map(c => ['c:' + normTitle(c), 1.4]), ...[].concat(e.director || []).slice(0, 2).map(d => ['d:' + normTitle(d), 1.6]), ...[...new Set(words(e.description || ''))].map(w => ['w:' + w, 0.55])];
  for (const { facts, weight } of seeds) for (const [k, w] of traits(facts)) plus(k, w * weight);
  const top = [...taste].filter(([k, w]) => k.startsWith('g:') && w > 0).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => Object.keys(GENRES).find(g => normTitle(g) === k.slice(2))).filter(Boolean);
  if (!taste.size) return [];
  const all = (await pool(addons, index, { genres: top, pages: 2 })).filter(e => !skip.has(refOf(e)) && e.genres.length);
  // Traits that almost everything shares say little, so rare ones count for more
  const df = new Map(), sets = new Map();
  for (const e of all) { const t = new Map(traits(e)); sets.set(e, t); for (const k of t.keys()) df.set(k, (df.get(k) || 0) + 1); }
  const idf = k => Math.log(1 + all.length / (df.get(k) || 1));
  const ranked = all.map(e => { let s = 0, n = 0; for (const [k, w] of sets.get(e)) { const v = w * idf(k); s += (taste.get(k) || 0) * v; n += v * v; } return [s / Math.sqrt(n + 4) + (Number(e.rating) || 5.5) * 0.06 * Math.min(1, seeds.length), e]; }).sort((a, b) => b[0] - a[0]);
  // Keep the row varied: each repeat of the same lead genre lowers the next one a little
  const out = [], used = new Map(), rested = ranked.filter(([, e]) => !tired(refOf(e))), late = ranked.filter(([, e]) => tired(refOf(e))), rest = rested.slice(0, 150);
  while (rest.length && out.length < 40) {
    let bi = 0, bs = -Infinity;
    rest.forEach(([s, e], i) => { const v = s * Math.pow(0.95, used.get(e.genres[0]) || 0); if (v > bs) { bs = v; bi = i; } });
    const [[, e]] = rest.splice(bi, 1); used.set(e.genres[0], (used.get(e.genres[0]) || 0) + 1); out.push(e);
  }
  return [...out, ...late.map(x => x[1])].slice(0, 40);
}
const { group } = require('./merge');
const refOf = e => e.ref || `${group(e.type)}|${e.imdb || e.ids[0].id}`;

// How much each watched title says about someone: finished and recent counts most, quit early counts slightly against.
function watchWeight(r, now = Date.now()) {
  const days = (now - r.at) / 864e5, part = r.next || r.video?.episode > 1 ? 1 : r.duration ? r.time / r.duration : 0.3;
  if (part < 0.12 && days > 2) return -0.25;
  return (0.35 + 0.65 * Math.min(1, part)) * Math.pow(0.5, days / 60);
}
module.exports = { aboutSport, words, understand, describe, smartSearch, similar, watchWeight };
