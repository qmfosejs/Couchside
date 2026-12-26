'use strict';
// When the next season or a movie comes out, looked for in one place after another until a date turns up.
const { localDay, wording } = require('./calendar'), { normTitle } = require('./merge');
const UA = { 'user-agent': 'Couchside (personal desktop media app)', accept: 'application/json' }, MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'], pad = n => String(n).padStart(2, '0');
const cap = s => s[0].toUpperCase() + s.slice(1);
const getJson = async (url, get) => { const r = await get(url, { headers: UA, signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };

// TVmaze knows a show by its IMDb number, and what episode is next
async function tvmaze(imdb, get = fetch, now = Date.now()) {
  const s = await getJson(`https://api.tvmaze.com/lookup/shows?imdb=${imdb}`, get).catch(e => { if (e.message === '404') return null; throw e; }); if (!s?.id) return null;
  if (!s._links?.nextepisode) return { over: s.status === 'Ended' }; const e = (await getJson(`https://api.tvmaze.com/shows/${s.id}?embed=nextepisode`, get))._embedded?.nextepisode;
  if (!e || !/^\d{4}-\d\d-\d\d$/.test(e.airdate || '') || e.airdate < localDay(now)) return { over: false };
  const land = (s.network || s.webChannel)?.country, at = Date.parse(e.airstamp || ''); return { over: false, day: e.airdate, at: land && at ? at : null, text: wording(e.season, [{ episode: e.number || 1 }]), on: (s.webChannel || s.network)?.name || null };
}

// ---- reading a date out of plain sentences, for when no list has one ----
const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'], M = MONTHS.join('|');
const PLAN = /\b(premier|releas|debut|schedul|slated|set (?:to|for)|expected|planned|return|launch|stream|air|theat|arriv|come out|coming)/i;
// Every date still ahead in a sentence: a day, a month, or only a year
function dates(text, now = Date.now()) {
  const today = localDay(now), out = [], put = (i, day, about, fine) => { if (!out.some(o => i >= o.i && i < o.i + o.len)) out.push({ i, len: 24, day, about, fine }); }; let m;
  const day = (i, mo, d, y) => { const k = `${y}-${pad(MONTHS.indexOf(mo.toLowerCase()) + 1)}-${pad(d)}`; out.push({ i, len: 18, day: k, about: null, fine: 3, past: k < today }); };
  for (const r of text.matchAll(new RegExp(`\\b(${M}) (\\d{1,2}),? (20\\d\\d)\\b`, 'gi'))) day(r.index, r[1], r[2], r[3]); for (const r of text.matchAll(new RegExp(`\\b(\\d{1,2}) (${M}) (20\\d\\d)\\b`, 'gi'))) day(r.index, r[2], r[1], r[3]);
  for (const r of text.matchAll(new RegExp(`\\b(${M}),? (20\\d\\d)\\b`, 'gi'))) { const k = `${r[2]}-${pad(MONTHS.indexOf(r[1].toLowerCase()) + 1)}`; if (k >= today.slice(0, 7)) put(r.index, null, `${cap(r[1].toLowerCase())} ${r[2]}`, 2); }
  for (const r of text.matchAll(/\b(?:(early|mid|late|spring|summer|fall|autumn|winter)[- ](?:of )?)?(20\d\d)\b/gi)) if (!out.some(o => r.index >= o.i - 12 && r.index < o.i + o.len) && Number(r[2]) >= Number(today.slice(0, 4)) + (r[1] ? 0 : 1)) put(r.index, null, r[1] ? `${r[1].toLowerCase()} ${r[2]}` : r[2], 1);
  return out.filter(o => !o.past).map(({ i, day, about, fine }) => ({ i, day, about, fine }));
}
const season = s => { const a = /\bseason (\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.exec(s), b = new RegExp(`\\b(${ORD.join('|')})(?: and final)? season`, 'i').exec(s); const W = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']; return a ? Number(a[1]) || W.indexOf(a[1].toLowerCase()) + 1 : b ? ORD.indexOf(b[1].toLowerCase()) + 1 : null; };
// film: true for a movie. aired: the last season that is already out
function readText(text, { film = false, aired = 0 } = {}, now = Date.now()) {
  const found = []; for (const s of String(text || '').replace(/\[\d+\]/g, '').split(/(?<=[.!?])\s+(?=[A-Z"“])|\n+/)) {
    if (s.length > 600 || !PLAN.test(s) || /\bfilm(ing|ed)\b|\bproduction\b/i.test(s) && !/premier|releas|debut|\bair\b/i.test(s)) continue; const n = season(s); if (!film && !(n ? n > aired : /\b(new|next|final) season\b/i.test(s))) continue; if (film && /\b(sequel|soundtrack|video game|novel|spin-?off)\b/i.test(s)) continue;
    const d = dates(s, now).at(-1); if (d) found.push({ ...d, season: n }); // the last one named is the newest plan: “delayed from 2026 to 2027”
  }
  const b = found.sort((x, y) => (x.season || 99) - (y.season || 99) || y.fine - x.fine)[0]; if (!b) return null;
  return { day: b.day, at: null, about: b.about, text: film ? 'Movie release' : b.season ? b.season === 1 ? 'New show' : `Season ${b.season} starts` : 'New season starts' };
}
async function wikipedia(name, { film, year, aired }, get = fetch, now = Date.now()) {
  const q = `${name} ${film ? `${year || ''} film` : 'television series'}`, j = await getJson(`https://en.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=4&gsrsearch=${encodeURIComponent(q)}&prop=info`, get);
  const plain = t => normTitle(String(t).replace(/\s*\([^)]*\)\s*$/, '')), want = normTitle(name), p = Object.values(j.query?.pages || {}).sort((a, b) => a.index - b.index).find(x => plain(x.title) === want && (film ? !/\((TV|television|season|novel|video game)/i.test(x.title) : !/\((film|\d{4} film|novel|video game|manga)/i.test(x.title))); if (!p) return null;
  const t = await getJson(`https://en.wikipedia.org/w/api.php?action=query&format=json&prop=extracts&explaintext=1&pageids=${p.pageid}`, get), r = readText(t.query?.pages?.[p.pageid]?.extract, { film, aired }, now); return r && { ...r, from: 'Wikipedia' };
}
module.exports = { tvmaze, wikipedia, readText, dates };
