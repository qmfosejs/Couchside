'use strict';
// Checks whether a copy really is the episode that was asked for. Shows are split into seasons in more than one way: what one list calls season 2 episode 17
// is another episode in the next, and add-ons mix those up. The name of the file mostly gives it away.
const ENOUGH = .6, STOP = new Set('the and for with from that this you your his her its are was not but out all new who how why what when where part episode season series complete final dual audio multi sub subs subbed dub dubbed english japanese french german spanish italian russian portuguese latino uncut uncensored remastered web webrip webdl bluray remux dvd dvdrip hdtv rip hdr repack proper batch group end mkv mp4 avi'.split(' '));
const flat = s => String(s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’`]/g, ''), wordsOf = s => (flat(s).match(/\p{L}+/gu) || []).filter(w => w.length > 2 && !STOP.has(w));
const VIDEO = /[^\n/\\]+\.(?:mkv|mp4|avi|m4v|mov|webm|wmv|ts|ogm|flv)\b/gi;
// The file's own name where the add-on tells it, otherwise the first line that is not about size or people
function nameOf(s) { if (s.file) return s.file; const t = String(s.about || ''), v = t.match(VIDEO); return v ? v.at(-1).trim() : null; }
const ROMAN = { ii: 2, iii: 3, iv: 4, v: 5 };
function seasonIn(t) { const m = /(?:^|[^a-z0-9])(?:s|season[ ._-]*)0?(\d{1,2})(?![0-9a-z])/i.exec(t) || /(?:^|[^a-z0-9])(\d)(?:st|nd|rd|th)[ ._-]+season/i.exec(t); return m ? Number(m[1]) : null; }
// Season and episode, or only a number, as written in the name. show: the words of the title, which may hold numbers themselves
function numbersOf(name, show = '') {
  let t = flat(name).replace(/\.(?:mkv|mp4|avi|m4v|mov|webm|wmv|ts|ogm|flv)$/, '').replace(/[[(][0-9a-f]{8}[\])]/g, ' ');
  const se = /(?:^|[^a-z0-9])s(\d{1,2})[ ._-]*e(?:p?[ ._-]*)(\d{1,4})(?:[ ._]*(?:-|~|&|\+)?[ ._]*e(\d{1,4})|-(\d{2,4})(?![0-9pi]))?/.exec(t) || /(?:^|[^a-z0-9])(\d{1,2})x(\d{2,4})(?![0-9])/.exec(t) || /season[ ._-]*(\d{1,2})[ ._,-]*(?:episode|ep)[ ._-]*(\d{1,4})/.exec(t);
  if (se && Number(se[3] || se[4]) - Number(se[2]) > 30) se[3] = se[4] = undefined; // a year or a size, not a range
  const plain = flat(show).match(/[\p{L}\p{N}]+/gu); if (plain) t = t.replace(new RegExp(plain.join('[^\\p{L}\\p{N}]*'), 'u'), ' ');
  t = t.replace(/\b(?:19|20)\d\d\b/g, ' ').replace(/\b\d{3,4}\s?x\s?\d{3,4}\b|\b\d{3,4}[pi]\b|\b(?:x|h)[ .]?26[45]\b|\b\d{1,2}[ -]?bits?\b|\b(?:aac|ac3|ddp?|eac3|dts|flac|opus)[ ._-]?\d(?:[ .]\d)?\b|\b[257][ .][01]\b|\b\d+(?:\.\d+)?\s?(?:gb|mb|kbps|fps)\b/g, ' ').replace(/s\d{1,2}[ ._-]*e(?:p?[ ._-]*)\d{1,4}/g, ' ').replace(/\b(?:s|season[ ._-]*)\d{1,2}\b|\b\d(?:st|nd|rd|th)[ ._-]+season\b/g, ' ');
  const lone = [...t.matchAll(/(?:^|[^a-z0-9.]|[ ._-](?:e|ep|episode)[ ._-]*)0*(\d{1,4})(?:v\d)?(?![0-9a-z])/g)].map(m => Number(m[1]));
  return { season: se ? Number(se[1]) : null, from: se ? Number(se[2]) : null, to: se ? Number(se[3] || se[4] || se[2]) : null, lone };
}
// want: { show, season, episode, videos: [{ season, episode, name }], anime }. Gives back a check for one copy:
// 3 it is this one, by its title or by its number counted from the very first episode. 2 the season and number fit. 1 the name does not say. 0 the numbers do not fit. -1 it carries another episode's title
function checker({ show = '', season, episode, videos = [], anime = false }) {
  const all = videos.filter(v => v.season > 0), before = all.filter(v => v.season < season).length, count = all.length && all.some(v => v.season === season && v.episode === episode) ? before + episode : null, own = new Set(wordsOf(show));
  const titles = all.map(v => ({ mine: v.season === season && v.episode === episode, words: [...new Set(wordsOf(v.name))].filter(w => !own.has(w)) })).filter(v => v.words.length > 1), mine = titles.find(v => v.mine), same = v => mine && v.words.length === mine.words.length && v.words.every(w => mine.words.includes(w)), others = titles.filter(v => !v.mine && !same(v)), shared = !!mine && titles.some(v => !v.mine && same(v));
  const longest = Math.max(0, ...Object.values(all.reduce((o, v) => { o[v.season] = (o[v.season] || 0) + 1; return o; }, {}))), hit = (v, has) => { const n = v.words.filter(w => has.has(w)).length; return n > 1 ? n / v.words.length : 0; };
  const check = s => {
    const name = nameOf(s); if (!name) return { ep: 1 }; const has = new Set(wordsOf(name)), n = numbersOf(name, show), fits = n.season === season && n.from <= episode && episode <= n.to, own = mine ? hit(mine, has) : 0;
    const other = others.length ? Math.max(...others.map(v => hit(v, has))) : 0; if (own >= ENOUGH && own >= other && !shared) return { ep: 3 }; if (other >= .8 && other > own) return { ep: -1, mixed: fits };
    const byCount = anime && count !== null && count !== episode;
    if (n.season !== null) { if (byCount && (n.from === count || n.lone.includes(count) && n.lone.length < 3)) return { ep: 3 }; return { ep: fits ? 2 : 0 }; }
    if (!anime || !n.lone.length) return { ep: 1 }; if (byCount && n.lone.includes(count)) return { ep: 3 }; const said = seasonIn(name) ?? seasonIn(String(s.about || ''));
    if (n.lone.includes(episode)) return { ep: season === 1 || said === season ? 2 : said === null ? 1 : 0 }; return { ep: 0 };
  };
  return { check, count, odd: anime && season > 1 && longest > 27 };
}
// Marks every copy. mine: what this profile said about copies of this show. Afterwards "strict" says whether the seasons are known to be mixed up, so proof counts for more than sharpness
const packOf = s => s.infoHash || /(?:^|[/=])([a-f0-9]{40})(?:[/?&]|$)/i.exec(s.url || '')?.[1]?.toLowerCase() || null;
const keyOf = s => { const p = packOf(s), f = nameOf(s); return p && (f || s.fileIdx !== null && s.fileIdx !== undefined) ? `${p}:${f || s.fileIdx}` : f ? `${f}|${s.bytes || s.size || 0}` : p; };
function mark(streams, want, mine = null) {
  const c = checker(want), at = `${want.season}:${want.episode}`, bad = new Set(mine?.bad?.[at] || []), packs = new Set((mine?.packs || []).filter(x => x.startsWith(want.season + ':')).map(x => x.slice(x.indexOf(':') + 1))), chosen = mine?.good?.[at]; let mixed = false;
  for (const s of streams) { if (!['direct', 'torrent'].includes(s.kind)) continue; const r = c.check(s), k = keyOf(s); s.ep = r.ep; if (r.mixed) mixed = true; if (s.ep !== 3 && s.ep > 0 && packs.has(packOf(s))) s.ep = 0; if (s.ep > 0 && mine?.pack && mine.pack === packOf(s)) s.ep = 3; if (k && k === chosen) s.ep = 4; if (k && bad.has(k)) s.ep = -1; }
  const strict = mixed || c.odd || packs.size > 0 || !!mine?.pack || !!chosen; for (const s of streams) s.strict = strict; return streams;
}
module.exports = { mark, checker, numbersOf, nameOf, keyOf, packOf };
