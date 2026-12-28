'use strict';
// The Music tab: which videos are songs, which songs go together, their covers and their words.
// Songs play in YouTube's own player. Covers come from Apple's public catalog, words from LRCLIB, both free and without an account.
const { json } = require('./safe'), WHO = require('./who');
const flat = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const NOISE = /\s*[([{][^)\]}]*\b(official|video|audio|lyrics?|visuali[sz]er|hd|hq|4k|mv|m\/v|explicit|clean|remaster(ed)?|full song|with lyrics|color coded|clip)\b[^)\]}]*[)\]}]/gi;
const TAIL = /\s*[-|–—]?\s*\b(official (music )?(video|audio)|official lyric video|lyric video|lyrics?|visuali[sz]er|music video|hd|hq|4k)\s*$/i;
const tidy = s => { s = String(s || '').replace(NOISE, ''); for (let i = 0; i < 3; i++) s = s.replace(TAIL, ''); return s.replace(/\s*\|.*$/, '').replace(/\s*[([]?\b(ft|feat|featuring)\b\.?.*$/i, '').replace(/^["“”']+|["“”']+$/g, '').replace(/\s+/g, ' ').trim(); };
// “Artist - Song (Official Video)”, or a song on the artist's own channel
function songOf(v) {
  const chan = String(v.channel || '').replace(/\s*-\s*Topic$/i, '').replace(/\s*VEVO$/i, '').replace(/([a-z])([A-Z])/g, (m, a, b) => /VEVO$/i.test(v.channel || '') ? `${a} ${b}` : m).trim(), parts = String(v.title || '').split(/\s+[-–—]\s+/); let artist = chan, title = v.title || '';
  if (parts.length > 1 && !/-\s*Topic$/i.test(v.channel || '')) { const a = tidy(parts[0]), rest = tidy(parts.slice(1).join(' - ')); if (flat(rest) === flat(chan)) { artist = rest; title = a; } else if (a && rest) { artist = a; title = rest; } }
  title = tidy(title) || String(v.title || ''); return { id: v.id, title: title.slice(0, 140), artist: artist.slice(0, 100), duration: v.duration || 0, thumb: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`, video: String(v.title || '').slice(0, 200), channel: String(v.channel || '').slice(0, 100), channelId: v.channelId || null };
}
const NOT = /\b(full album|playlist|mix ?tape|megamix|nonstop|non-stop|compilation|karaoke|episode|slowed|reverb|8d audio|nightcore|sped up|1 hour|\d+ hours?|best of|greatest hits|top \d+|collection|shorts?|full concert|full show)\b/i;
const isSong = v => !!v?.id && /^[\w-]{11}$/.test(v.id) && !v.live && (!v.duration || v.duration >= 60 && v.duration <= 13 * 60) && !NOT.test(v.title || '') && !isTalk(v);
// Talk about music is not music
const TALK = /\b(reactions?|reacts?|reacting|reactors?|first time (hearing|listening|watching|reaction)|(hears?|heard|listens?|listening) .{0,60}\bfirst time|never heard|first listen|vocal coach|tier list|(song|album|music) (review|analysis|meaning)|full analysis|explained|tutorial|how to (play|sing)|lesson|interview|documentary|podcast|audiobook|trailer|teaser|behind the scenes|unboxing|vlog|gameplay|#?shorts)\b/i;
// With YouTube's note only the clear cases go, so a song called “Chain Reaction” stays
const CLEAR = /\b(reaction (video|to)|reacts? to|reacting to|first time (hearing|listening)|tutorial|how to (play|sing)|lesson|interview|documentary|podcast|audiobook|trailer|teaser|behind the scenes|#?shorts)\b/i;
const isTalk = v => (v.music ? CLEAR : TALK).test(v.title || '') || !v.music && /\breact(s|ions?)?\b/i.test(v.channel || '');
// Other versions nobody asked for. Somebody who types the word gets them
const ODD = ['karaoke', 'slowed', 'reverb', '8d audio', 'nightcore', 'sped up'];
const LONG = 13 * 60, isLong = s => (s?.duration || 0) > LONG;
// A long mix keeps its whole name, and the channel is who made it
const mixItem = v => ({ ...songOf(v), title: (String(v.title || '').replace(/^\s*[[(【][^\])】]*\bads?\b[^\])】]*[\])】]\s*/i, '').trim() || String(v.title || '')).slice(0, 140), artist: String(v.channel || '').replace(/\s*-\s*Topic$/i, '').replace(/\s*\|.*$/, '').slice(0, 100) });
// Music only: YouTube puts a note on what is music. On a page without a single note, the words in the names decide
function onlyMusic(videos) { const l = (videos || []).filter(v => v && !isTalk(v)); return (videos || []).some(v => v?.music) ? l.filter(v => v.music !== false) : l; }
// What a search found: songs and long mixes, in YouTube's order, each once
function found(videos, q = '', had = new Set()) {
  const asked = flat(q), out = []; for (const v of onlyMusic(videos)) { if (!v.id || !/^[\w-]{11}$/.test(v.id) || v.live || v.duration && v.duration < 60) continue; const t = flat(v.title); if (ODD.some(w => t.includes(w) && !asked.includes(w))) continue; const s = isLong(v) ? mixItem(v) : songOf(v), k = same(s); if (!s.title || had.has(k) || had.has(s.id)) continue; had.add(k); had.add(s.id); out.push(s); } return out;
}
const longs = videos => found(videos).filter(isLong);
const same = s => `${flat(s.artist)}|${flat(s.title)}`;
// Songs only, each once, however many uploads it has
function songs(videos, had = new Set()) { const out = []; for (const v of onlyMusic(videos)) { if (!isSong(v)) continue; const s = songOf(v), k = same(s); if (!s.title || had.has(k) || had.has(s.id)) continue; had.add(k); had.add(s.id); out.push(s); } return out; }
// The list YouTube puts together around one song
function mixOf(data) {
  const text = t => !t ? '' : t.simpleText || t.content || (t.runs || []).map(r => r.text).join(''), secs = s => /^\d+(:\d{1,2}){1,2}$/.test(s) ? s.split(':').reduce((a, b) => a * 60 + Number(b), 0) : 0, out = [];
  (function walk(n, d) { if (!n || typeof n !== 'object' || d > 40) return; if (Array.isArray(n)) { for (const x of n) walk(x, d + 1); return; } for (const [k, r] of Object.entries(n)) if (k === 'playlistPanelVideoRenderer' && r.videoId) out.push({ id: r.videoId, title: text(r.title), channel: text(r.longBylineText || r.shortBylineText), channelId: /"browseId":"(UC[\w-]{22})"/.exec(JSON.stringify(r.longBylineText || r.shortBylineText || {}))?.[1] || null, duration: secs(text(r.lengthText)) }); else walk(r, d + 1); })(data, 0);
  return out;
}
// What someone thought of songs decides what a station plays: nothing they turned down, less of an artist turned down twice, and never one artist in a row for long
function arrange(lists, taste = {}, recent = []) {
  const down = new Set(Object.values(taste).filter(t => t.value < 0).flatMap(t => [t.id, same(t)])), feel = new Map(); for (const t of Object.values(taste)) feel.set(flat(t.artist), (feel.get(flat(t.artist)) || 0) + t.value);
  const seen = new Set(recent), out = [], count = new Map(), deep = Math.max(0, ...lists.map(l => l.length));
  for (let i = 0; i < deep; i++) for (const l of lists) { const s = l[i]; if (!s) continue; const a = flat(s.artist), k = same(s); if (seen.has(s.id) || seen.has(k) || down.has(s.id) || down.has(k) || (feel.get(a) || 0) <= -2 || (count.get(a) || 0) >= ((feel.get(a) || 0) > 0 ? 6 : 4)) continue; seen.add(s.id); seen.add(k); count.set(a, (count.get(a) || 0) + 1); out.push(s); }
  // The same artist twice in a row only when nobody else is left
  const row = []; while (out.length) { const last = row.at(-1), i = out.findIndex(s => !last || flat(s.artist) !== flat(last.artist)); row.push(...out.splice(i < 0 ? 0 : i, 1)); } return row;
}
// What someone's own account says about their taste: artists by how often they turn up, and where a station should start
function yours({ liked = [], lists = [], played = [], rated = [] }, no = new Set()) {
  const keep = l => { const had = new Set(); return songs(l, had).filter(s => !no.has(s.id)); }, L = keep(liked), P = keep(played), R = keep(rated), own = lists.map(l => ({ id: l.id, name: l.name, songs: keep(l.videos) })).filter(l => l.songs.length), by = new Map();
  const add = (l, w) => { for (const s of l) { const k = flat(s.artist); if (!k) continue; const a = by.get(k) || { name: s.artist, weight: 0, songs: [] }; a.weight += w; if (!a.songs.some(x => same(x) === same(s))) a.songs.push(s); by.set(k, a); } }; add(L, 3); add(R, 3); for (const l of own) add(l.songs, 1.5); add(P, 1);
  const had = new Set(), all = []; for (const s of [...L, ...R, ...own.flatMap(l => l.songs), ...P]) if (!had.has(same(s))) { had.add(same(s)); all.push(s); }
  return { liked: L, lists: own, played: P, all, artists: [...by.values()].sort((a, b) => b.weight - a.weight).map(a => ({ name: a.name, weight: a.weight, seed: a.songs[0] })) };
}
// Songs by one artist, also where others sing along
const byWho = a => flat(a).split(/ and | x | feat | ft | featuring | with /).map(x => x.trim()).filter(Boolean);
const only = (list, artist) => { const a = flat(artist), b = byWho(String(artist).replace(/,/g, ' and ')); return list.filter(s => { const x = flat(s.artist); return x === a || byWho(String(s.artist).replace(/,/g, ' and ')).some(y => y === a || b[0] === y); }); };
// Two from the scene, then one by the artist
function weave(others, theirs) { const o = [...others], t = [...theirs], out = []; while (o.length || t.length) { out.push(...o.splice(0, 2), ...t.splice(0, 1)); } return out; }
// Known artists come forward, new ones stay in between so there is always something to find
function familiar(list, artists) { const know = new Set(artists.map(a => flat(a.name))), a = list.filter(s => know.has(flat(s.artist))), b = list.filter(s => !know.has(flat(s.artist))), out = []; while (a.length || b.length) { out.push(...a.splice(0, 2), ...b.splice(0, 1)); } return out; }
const shuffle = (l, r = Math.random) => { l = [...l]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
// ---- covers ----
const ART = /^https:\/\/is\d-ssl\.mzstatic\.com\/image\/thumb\/.+\/\d+x\d+[a-z-]*\.(jpg|png|webp)$/i;
const sized = (url, n) => ART.test(url || '') ? url.replace(/\/\d+x\d+[a-z-]*(?:-\d+)?\.(jpg|png|webp)$/i, `/${n}x${n}bb.jpg`) : null;
function pickCover(results, s) {
  const a = flat(s.artist), t = flat(s.title), ok = (results || []).filter(r => { const x = flat(r.artistName), y = flat(tidy(r.trackName)); return x && y && (x === a || x.includes(a) && a.length > 3 || a.includes(x) && x.length > 3) && (y === t || y.startsWith(t + ' ') || t.startsWith(y + ' ')); });
  const score = r => (flat(tidy(r.trackName)) === t ? 4 : 0) + (s.duration && Math.abs((r.trackTimeMillis || 0) / 1000 - s.duration) < 8 ? 2 : 0) - (/live|karaoke|tribute|greatest|hits|best of|now that/i.test(`${r.collectionName} ${r.trackName}`) ? 3 : 0); const b = ok.sort((p, q) => score(q) - score(p))[0], art = sized(b?.artworkUrl100, 600); if (!art) return null;
  return { art, large: sized(b.artworkUrl100, 3000), album: String(b.collectionName || '').slice(0, 140), year: Number(String(b.releaseDate || '').slice(0, 4)) || null, artist: String(b.artistName || '').slice(0, 100), title: tidy(b.trackName).slice(0, 140) };
}
// ---- words ----
// [01:02.50] at the start of a line says when it is sung
function readLrc(text) {
  const out = []; let shift = 0; for (const l of String(text || '').slice(0, 60000).split(/\r?\n/)) { const o = /^\[offset:\s*([+-]?\d+)\]/i.exec(l); if (o) { shift = Number(o[1]) / 1000; continue; } const at = [...l.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)]; if (!at.length) continue; const words = l.replace(/\[[^\]]*\]/g, '').replace(/<\d+:\d+(\.\d+)?>/g, '').replace(/\s+/g, ' ').trim().slice(0, 300); for (const m of at) out.push({ at: Math.max(0, m[1] * 60 + Number(m[2]) + (m[3] ? Number(m[3]) / 10 ** m[3].length : 0) - shift), words }); }
  return out.sort((a, b) => a.at - b.at).slice(0, 600);
}
class Music {
  constructor({ fetch: get = fetch, now = Date.now, pause = 400 } = {}) { this.get = get; this.now = now; this.pause = pause; this.kept = new Map(); this.line = {}; this.rest = {}; }
  // One question at a time to each service, with a breath in between; told to wait, it waits
  ask(service, url) {
    const go = (this.line[service] || Promise.resolve()).then(async () => { if (this.now() < (this.rest[service] || 0)) throw new Error('busy'); const r = await this.get(url, { headers: { 'user-agent': WHO, accept: 'application/json' }, signal: AbortSignal.timeout(9000) }); if (r.status === 429 || r.status === 403 || r.status >= 500) { this.rest[service] = this.now() + Math.min(3600, Math.max(60, Number(r.headers.get('retry-after')) || 60)) * 1300; throw new Error('busy'); } return r.status === 404 ? null : r.ok ? json(r, 4e6) : null; });
    this.line[service] = go.catch(() => { }).then(() => new Promise(ok => setTimeout(ok, this.pause))); return go;
  }
  async keep(key, make) { const h = this.kept.get(key); if (h) return h; const p = make(); this.kept.set(key, p); p.catch(() => this.kept.delete(key)); if (this.kept.size > 400) this.kept.delete(this.kept.keys().next().value); return p; }
  cover(s, country = 'US') { if (isLong(s)) return Promise.resolve(null); return this.keep('c' + same(s), async () => { const r = await this.ask('covers', `https://itunes.apple.com/search?${new URLSearchParams({ term: `${s.artist} ${s.title}`.slice(0, 200), entity: 'song', limit: '12', country })}`); return pickCover(r?.results, s); }); }
  // Artists with the same sound, from Deezer's public catalog. Only the artist's name is asked for; the songs themselves come from YouTube
  scene(artist) {
    return this.keep('s' + flat(artist), async () => {
      for (const name of [...new Set([String(artist), String(artist).split(/,| & | x | feat\.? | ft\.? /i)[0].trim()])].filter(Boolean)) {
        const r = await this.ask('scene', `https://api.deezer.com/search/artist?${new URLSearchParams({ q: name.slice(0, 100), limit: '8' })}`), hit = (Array.isArray(r?.data) ? r.data : []).filter(x => flat(x.name) === flat(name)).sort((a, b) => (b.nb_fan || 0) - (a.nb_fan || 0))[0]; if (!Number.isInteger(hit?.id)) continue;
        const l = await this.ask('scene', `https://api.deezer.com/artist/${hit.id}/related?limit=30`), names = (Array.isArray(l?.data) ? l.data : []).map(x => String(x.name || '').slice(0, 100)).filter(n => n && flat(n) !== flat(name)); if (names.length) return names.slice(0, 30);
      } return [];
    });
  }
  words(s) {
    if (isLong(s)) return Promise.resolve({ none: 'mix' });
    return this.keep('w' + s.id + Math.round(s.duration || 0), async () => {
      const q = o => `https://lrclib.net/api/${o.path}?${new URLSearchParams(o.q)}`, d = Math.round(s.duration || 0), read = r => !r ? null : r.instrumental ? { none: 'instrumental' } : r.syncedLyrics ? { lines: readLrc(r.syncedLyrics) } : r.plainLyrics ? { plain: String(r.plainLyrics).slice(0, 20000) } : null;
      let hit = read(await this.ask('words', q({ path: 'get', q: { artist_name: s.artist, track_name: s.title, ...(d > 0 && d <= 3600 && { duration: String(d) }) } }))); if (hit?.lines?.length || hit?.none) return hit;
      // A video is often some seconds longer than the record, so the closest one with the same name and singer
      const l = await this.ask('words', q({ path: 'search', q: { artist_name: s.artist, track_name: s.title } })), near = (Array.isArray(l) ? l : []).filter(r => flat(tidy(r.trackName)) === flat(s.title) && (flat(r.artistName).includes(flat(s.artist)) || flat(s.artist).includes(flat(r.artistName))) && (!d || Math.abs(r.duration - d) < 25)).sort((a, b) => !!b.syncedLyrics - !!a.syncedLyrics || Math.abs(a.duration - d) - Math.abs(b.duration - d))[0], got = read(near);
      // Timed to a recording of another length, the words would run ahead or behind
      if (got?.lines?.length && d && Math.abs(near.duration - d) > 3) return { plain: got.lines.map(x => x.words).join('\n') }; return got || hit || { none: 'missing' };
    });
  }
}
const CRATES = [['sixties', 'Sixties', '1960s hits song'], ['seventies', 'Seventies', '1970s hits song'], ['eighties', 'Eighties', '1980s hits official video'], ['nineties', 'Nineties', '1990s hits official video'], ['road', 'Road trip', 'road trip song classic rock official'], ['night', 'Late night', 'late night r&b song official audio'], ['new', 'New arrivals', 'new song official video this week'], ['rock', 'Rock', 'rock song official video'], ['hiphop', 'Hip hop', 'hip hop song official video'], ['country', 'Country', 'country song official video'], ['soul', 'Soul and funk', 'soul funk song official audio'], ['jazz', 'Jazz', 'jazz standard official audio'], ['indie', 'Indie', 'indie song official video'], ['electronic', 'Electronic', 'electronic song official video'], ['blues', 'Blues', 'blues song official audio'], ['classical', 'Classical', 'classical piece official audio']];
module.exports = { Music, only, weave, found, longs, isLong, songOf, isSong, songs, mixOf, arrange, pickCover, readLrc, same, tidy, flat, yours, familiar, shuffle, CRATES };
