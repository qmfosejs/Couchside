'use strict';
// What a profile has watched, title by title, for good: which episodes, when, and whether a show or movie is finished.
// Kept apart from "Continue watching", which forgets the oldest things.
const smart = require('./smart');
const MOST = 3000, SEEN = .9, THROUGH = .93;
const small = i => ({ ref: i.ref, type: i.type, metaType: i.metaType, name: i.name, year: parseInt(i.year) || null, imdb: i.imdb || null, ids: i.ids || [], poster: i.poster || null, background: i.background || null });
const isMovie = t => (t.i?.type || String(t.ref || '').split('|')[0]) === 'movie';
// The first time, everything that is still known from before goes in: progress, days of couch time and ratings
function book(p) {
  if (p.shows) return p.shows; const all = p.shows = {}, day = d => new Date(`${d}T20:00:00`).getTime();
  for (const [d, x] of Object.entries(p.watch || {}).sort()) for (const [ref, secs] of Object.entries(x.k || {})) { if (ref.startsWith('yt:') || secs < 120 || !p.known?.[ref] || p.known[ref].live) continue; const t = all[ref] ||= { i: small(p.known[ref]), g: p.known[ref].genres || [], eps: {}, first: day(d), at: 0 }; t.at = Math.max(t.at, day(d)); }
  for (const r of Object.values(p.progress || {}).sort((a, b) => a.at - b.at)) note(p, r, r.at);
  for (const [ref, t] of Object.entries(all)) if (!t.i?.name) delete all[ref]; return all;
}
// One line of progress from the player. Marks say which episode, title lines say what it is called
function note(p, r, now = Date.now()) {
  const all = p.shows || book(p); if (r.kind === 'title' && r.item?.ref && !r.item.live) { const t = all[r.item.ref]; if (t) { t.i = { ...small(r.item) }; if (r.item.genres?.length) t.g = r.item.genres.slice(0, 6); } else if (r.time > 60 || r.next) all[r.item.ref] = { i: small(r.item), g: (r.item.genres || []).slice(0, 6), eps: {}, first: now, at: now }; return; }
  if (r.kind !== 'mark' || !r.ref || !r.duration || !(r.time > 60)) return; const t = all[r.ref] ||= { i: p.known?.[r.ref] ? small(p.known[r.ref]) : null, g: p.known?.[r.ref]?.genres || [], eps: {}, first: now, at: now }; t.at = Math.max(t.at || 0, now); const f = r.time / r.duration;
  if (r.videoId) { if (f > SEEN) t.eps[r.videoId] ||= now; } else if (f > THROUGH) t.done ||= now;
  const keys = Object.keys(all); if (keys.length > MOST) delete all[keys.sort((a, b) => all[a].at - all[b].at)[0]];
}
// Somebody says it by hand: these episodes, or this movie, were watched or not
function mark(p, item, ids, on, now = Date.now()) { const all = book(p), t = all[item.ref] ||= { i: small(item), g: item.genres || [], eps: {}, first: now, at: now }; if (ids?.length) for (const id of ids.slice(0, 3000)) { if (on) t.eps[id] ||= now; else delete t.eps[id]; } else if (on) t.done ||= now; else delete t.done; if (on) t.at = now; if (!on && !Object.keys(t.eps).length && !t.done) delete all[item.ref]; return t; }
// How many episodes there are, without specials and what is still to come
function count(p, ref, videos, about = {}, now = Date.now()) { const t = p.shows?.[ref]; if (!t) return false; const l = (videos || []).filter(v => v.season > 0 && !(v.released && new Date(v.released).getTime() > now)), before = JSON.stringify([t.n, t.ids?.length, t.a, t.g]); if (l.length) { t.n = l.length; t.sp = (videos || []).filter(v => !(v.season > 0)).map(v => v.id).filter(id => t.eps[id]); } if (about.genres?.length) t.g = about.genres.slice(0, 6); if (typeof about.anime === 'boolean') t.a = about.anime; t.asked = now; return before !== JSON.stringify([t.n, t.ids?.length, t.a, t.g]); }
function line(p, ref, t) { const movie = isMovie({ ...t, ref }), sp = new Set(t.sp || []), seen = movie ? 0 : Object.keys(t.eps).filter(id => !sp.has(id)).length, n = t.n ? Math.max(t.n, seen) : 0, done = movie ? !!t.done : n > 0 && seen >= n; return { ref, item: { ...t.i, ref, genres: t.g }, movie, seen, total: n, done, at: t.at, first: t.first, rating: p.ratings?.[ref]?.value || 0, anime: !!t.a, genres: t.g || [], known: movie || !!t.asked }; }
const PLAIN = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
// Every word has to fit: a kind (anime, comedy), a state (liked, completed) or a part of the name
function fits(x, q) {
  let s = PLAIN(q).replace(/sci[- ]?fi|science fiction/g, 'scifi').replace(/rom[- ]?coms?/g, 'romcom').replace(/did ?n.?t like|not liked/g, 'disliked').replace(/in progress/g, 'watching').trim(); if (!s) return true; if (PLAIN(x.item.name).includes(s)) return true;
  const g = new Set([...x.genres.map(PLAIN), ...(x.anime ? ['anime', 'animation'] : [])]), all = s.split(/[\s,]+/).filter(w => !/^(and|the|a|with|only)$/.test(w));
  return all.length > 0 && all.every(w => { if (/^anime$/.test(w)) return x.anime || g.has('anime'); if (/^(movie|film)s?$/.test(w)) return x.movie; if (/^(show|serie|tv)s?$/.test(w)) return !x.movie; if (/^liked$/.test(w)) return x.rating > 0; if (/^disliked$/.test(w)) return x.rating < 0; if (/^(completed?|finished|done)$/.test(w)) return x.done; if (/^(watching|started|unfinished)$/.test(w)) return !x.done; if (w === 'romcom') return g.has('comedy') && g.has('romance'); const u = smart.understand(w).genres.flatMap(y => y.any || [y]).map(PLAIN); return u.some(y => g.has(y)) || g.has(w) || PLAIN(x.item.name).split(/\W+/).some(y => y.startsWith(w)) || String(x.item.year) === w; });
}
// Newest first. type: 'movie', 'series' or null for both
function view(p, { type = null, q = '' } = {}) { return Object.entries(book(p)).filter(([, t]) => t.i?.name).map(([ref, t]) => line(p, ref, t)).filter(x => (!type || (type === 'movie') === x.movie) && fits(x, q)).sort((a, b) => b.at - a.at); }
function forget(p, ref) { const all = book(p); delete all[ref]; }
module.exports = { book, note, mark, count, view, line, fits, forget };
