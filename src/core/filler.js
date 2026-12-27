'use strict';
// Which episodes of an anime are filler: not part of the original story. Listed by viewers on MyAnimeList, read through Tenrai (tenrai.org), which took over from Jikan.
const { getJson } = require('./addons'), { normTitle } = require('./merge');
const DAY = 864e5, day = t => { const n = Date.parse(t || ''); return Number.isFinite(n) ? Math.floor(n / DAY) : null; }, words = s => normTitle(String(s || '')).replace(/[^\p{L}\p{N}]+/gu, '');
const isAnime = m => (m?.genres || []).includes('Anime') || /japan/i.test(m?.country || '') && (m?.genres || []).includes('Animation');
let turn = Promise.resolve(); // about one question a second is polite
const ask = (path, get) => { const mine = turn.then(() => get(`https://api.tenrai.org/v1/${path}`)); turn = mine.catch(() => { }).then(() => new Promise(r => setTimeout(r, module.exports.gap))); return mine; };
// Puts MyAnimeList's episodes next to the add-on's, whose seasons are cut differently: by the day they came out, then by name, then by counting
function match(list, videos) {
  const v = videos.filter(x => x.season > 0).sort((a, b) => a.season - b.season || a.episode - b.episode), byDay = new Map(), byName = new Map(), out = new Set(); if (!v.length) return out;
  for (const x of v) { const d = day(x.released); if (d !== null) (byDay.get(d) || byDay.set(d, []).get(d)).push(x); const n = words(x.name); if (n.length > 3 && !/^episode\d+$/.test(n)) byName.set(n, byName.has(n) ? null : x); }
  const count = list.length === v.length || Math.abs(list.length - v.length) <= 2 && list.length > 20; let first = null; if (count) first = v; // the same number of episodes: they are the same ones in the same order
  for (const e of list) {
    if (!e.filler) continue; let hit = byName.get(words(e.title)) || null; const d = day(e.aired);
    if (!hit && d !== null) for (const near of [0, 1, -1]) { const l = byDay.get(d + near); if (!l) continue; const same = list.filter(x => day(x.aired) === d); hit = l.length === 1 && same.length === 1 ? l[0] : l.length === same.length ? l[same.indexOf(e)] : null; if (hit) break; } // two in one evening: in the order they ran
    if (!hit && first && list.length === v.length) hit = first[e.n - 1] || null; if (hit) out.add(hit.id);
  } return out;
}
async function find({ name, year, videos }, get = u => getJson(u, { timeout: 15000, ttl: DAY })) {
  const want = words(name), r = (await ask(`anime?q=${encodeURIComponent(name.slice(0, 80))}&limit=20`, get)).data || [], days = videos.filter(v => v.season > 0).map(v => day(v.released)).filter(x => x !== null), from = Math.min(...days), to = Math.max(...days), names = a => [a.title, a.title_english, ...(a.title_synonyms || []), ...(a.titles || []).map(t => t.title)].map(words);
  // The show itself, and later parts that MyAnimeList counts as shows of their own, as long as they ran while this one did
  const parts = r.filter(a => ['TV', 'ONA', null].includes(a.type ?? null)).filter(a => { const s = day(a.aired?.from), n = names(a); if (n.includes(want)) return s === null || !days.length || s >= from - 40 && s <= to + 40 || Math.abs((parseInt(a.aired.from) || 0) - (parseInt(year) || 0)) <= 1; return days.length && s !== null && s >= from - 3 && s <= to && n.some(x => x.startsWith(want)); }).slice(0, 5);
  const out = new Set(); for (const a of parts) { const list = []; for (let p = 1; p <= 15; p++) { const x = await ask(`anime/${a.mal_id}/episodes?page=${p}`, get); for (const e of x.data || []) list.push({ n: e.mal_id, title: e.title, aired: e.aired, filler: !!e.filler }); if (!x.pagination?.has_next_page) break; } for (const id of match(list, videos)) out.add(id); }
  return { known: parts.length > 0, ids: [...out] };
}
// Is it really an anime, and what did the manga it came from look like? The lists only say “animation”, so the exact name and year decide.
// url is the cover of the oldest manga of that name, usually its first volume
async function cover({ name, year, key }, store, get = u => getJson(u, { timeout: 15000, ttl: DAY })) {
  const all = store.data.covers ||= {}, id = 'manga:' + key, was = all[id]; if (was && Date.now() - was.at < (was.url ? 90 : 20) * DAY) return { anime: was.anime, url: was.url };
  const want = words(name), y = parseInt(year) || 0, q = encodeURIComponent(String(name).slice(0, 80)), fits = a => [a.title, a.title_english, a.title_japanese, ...(a.title_synonyms || []), ...(a.titles || []).map(t => t.title)].some(t => words(t) === want), began = a => parseInt(a.aired?.from || a.published?.from) || 0;
  const anime = ((await ask(`anime?q=${q}&limit=10`, get)).data || []).some(a => fits(a) && (!y || !began(a) || Math.abs(began(a) - y) <= 1)); let url = null;
  if (anime) { const l = ((await ask(`manga?q=${q}&limit=15`, get)).data || []).filter(a => fits(a) && !/novel|doujin|one.?shot/i.test(a.type || '') && !(y && began(a) > y + 1)).sort((a, b) => (Date.parse(a.published?.from || '') || 9e15) - (Date.parse(b.published?.from || '') || 9e15)); for (const a of l) { const u = a.images?.webp?.large_image_url || a.images?.jpg?.large_image_url || ''; if (/^https:\/\//.test(u) && !/questionmark|qm_50/.test(u)) { url = u; break; } } }
  all[id] = { at: Date.now(), anime, url }; const k = Object.keys(all); if (k.length > 800) for (const x of k.sort((a, b) => all[a].at - all[b].at).slice(0, 200)) delete all[x]; store.soon(); return { anime, url };
}
module.exports = { find, cover, match, isAnime, gap: 1100 };
