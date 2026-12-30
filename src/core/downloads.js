'use strict';
// The rules for saving episodes and movies: which links may be used, what is kept about a file, and who may see it.
// Nothing here touches the network or the disk by itself, apart from the list, which is one small file of its own.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), net = require('net'), vault = require('./vault');
const { inside, hostOf } = require('./safe');
const GB = 1e9, FREE = 10 * GB, V = 1, SLICE = 256 * 1024, BIG = 8 * GB;
const NO = 'This one can’t be downloaded privately. You can still stream it.';
class Refused extends Error { constructor(why, message = NO) { super(message); this.why = why; } }

// ---- links ----
// One step of a link. home: the add-on itself runs at home and sent a home address, so plain http inside the home is fine
function mayUse(url, { home = false } = {}) {
  let u; try { u = new URL(url); } catch { throw new Refused('address'); } if (u.username || u.password) throw new Refused('address');
  if ((u.hostname === '127.0.0.1' || u.hostname === 'localhost') && u.port === '11470') throw new Refused('torrent'); // Stremio's own torrent service
  if (inside(u.hostname) && !home) throw new Refused('inside'); if (u.protocol === 'https:') return u; if (u.protocol === 'http:' && home && inside(u.hostname)) return u; throw new Refused('not private');
}
// What the name turned out to be. Every answer is checked, and the connection goes to exactly that address
function mayReach(addresses, url, { home = false } = {}) {
  const l = addresses.filter(a => net.isIP(a.address)); if (!l.length) throw new Error('No address'); const u = new URL(url);
  if (home && inside(u.hostname)) { if (u.protocol === 'http:' && !l.every(a => inside(a.address))) throw new Refused('not private'); return l[0]; }
  if (l.some(a => inside(a.address))) throw new Refused('inside'); return l[0];
}
// Which of the found copies can be saved, best first. most: 1080, 2160, or 0 for any. The order the app already chose is kept
function choose(list, most = 1080) {
  return list.filter(s => { if (s.kind !== 'direct' || s.poor || s.waiting || s.hdr === 'dv' || /\.(m3u8|mpd|ts)(\?|$)/i.test(s.url)) return false; if (most && s.resolution > most) return false; try { mayUse(s.url, { home: inside(hostOf(s.url)) }); return true; } catch { return false; } });
}
// Knows a copy again after its link ran out, without keeping its name or its link
const copyKey = s => crypto.createHash('sha256').update(`${s.file || ''}|${s.bytes || s.size || 0}|${s.resolution || 0}|${s.addon || ''}`).digest('hex').slice(0, 24);
// How long a busy service asks us to wait, in ms
function waitFor(header, tries, now = Date.now()) { const n = Number(header), at = header && !Number.isFinite(n) ? Date.parse(header) - now : NaN, asked = header && Number.isFinite(n) ? n * 1000 : at; return Math.min(3600e3, Math.max(Number.isFinite(asked) ? asked : 0, Math.min(300e3, 5000 * 2 ** Math.min(tries, 6)))); }
const room = (free, left) => free - left >= FREE;

// ---- can this PC play it without help? Read from the first (and for some files the last) part of the file ----
const CODEC = { 'V_MPEG4/ISO/AVC': 'h264', 'V_MPEGH/ISO/HEVC': 'hevc', V_VP8: 'vp8', V_VP9: 'vp9', V_AV1: 'av1', A_OPUS: 'opus', A_VORBIS: 'vorbis', A_FLAC: 'flac', 'A_MPEG/L3': 'mp3', A_AC3: 'ac3', A_EAC3: 'eac3', A_DTS: 'dts', A_TRUEHD: 'truehd', avc1: 'h264', avc3: 'h264', hvc1: 'hevc', hev1: 'hevc', dvh1: 'dv', dvhe: 'dv', vp08: 'vp8', vp09: 'vp9', av01: 'av1', mp4a: 'aac', Opus: 'opus', fLaC: 'flac', '.mp3': 'mp3', 'ac-3': 'ac3', 'ec-3': 'eac3', dtsc: 'dts', dtse: 'dts', mlpa: 'truehd' };
const vint = (b, at, keep) => { const f = b[at]; if (!f) return null; const n = Math.clz32(f) - 23; if (at + n > b.length) return null; let v = keep ? f : f & (0xff >> n), all = !keep && v === (0xff >> n); for (let i = 1; i < n; i++) { v = v * 256 + b[at + i]; if (b[at + i] !== 255) all = false; } return { v: all ? -1 : v, n }; };
function* boxes(b, from = 0, to = b.length) { let at = from; while (at < to) { const id = vint(b, at, true), s = id && vint(b, at + id.n); if (!s) return; const start = at + id.n + s.n, end = s.v < 0 ? to : start + s.v; yield { id: id.v, b: b.subarray(start, Math.min(end, to)), whole: end <= to }; if (s.v < 0) return; at = end; } }
function mkv(b) {
  const out = { kind: 'mkv', tracks: [], secs: 0 }; let scale = 1e6;
  for (const seg of boxes(b)) if (seg.id === 0x18538067) for (const k of boxes(seg.b)) {
    if (k.id === 0x1549A966) for (const x of boxes(k.b)) { if (x.id === 0x2AD7B1) scale = x.b.reduce((n, y) => n * 256 + y, 0); if (x.id === 0x4489) out.secs = x.b.length === 8 ? Buffer.from(x.b).readDoubleBE() : x.b.length === 4 ? Buffer.from(x.b).readFloatBE() : 0; }
    if (k.id === 0x1654AE6B) { if (!k.whole) return null; for (const t of boxes(k.b)) if (t.id === 0xAE) { let type = 0, codec = '', ch = 1; for (const x of boxes(t.b)) { if (x.id === 0x83) type = x.b[0]; if (x.id === 0x86) codec = Buffer.from(x.b).toString().replace(/\0+$/, ''); if (x.id === 0xE1) for (const y of boxes(x.b)) if (y.id === 0x9F) ch = y.b[0]; } if (type === 1 || type === 2) out.tracks.push({ kind: type === 1 ? 'video' : 'audio', codec: CODEC[codec] || (codec.startsWith('A_AAC') ? 'aac' : codec.startsWith('A_DTS') ? 'dts' : codec || '?'), channels: ch }); } }
  }
  out.secs = out.secs * scale / 1e9; return out.tracks.length ? out : null;
}
function* atoms(b, from = 0, to = b.length) { let at = from; while (at + 8 <= to) { let n = b.readUInt32BE(at), skip = 8; const type = b.toString('latin1', at + 4, at + 8); if (n === 1) { if (at + 16 > to) return; n = Number(b.readBigUInt64BE(at + 8)); skip = 16; } else if (n === 0) n = to - at; if (n < skip) return; yield { type, at, size: n, b: b.subarray(at + skip, Math.min(at + n, to)), whole: at + n <= to }; at += n; } }
const within = (b, ...way) => { let l = [b]; for (const w of way) l = l.flatMap(x => [...atoms(x)].filter(a => a.type === w).map(a => a.b)); return l; };
// moovAt: where the index is, when it is not in the part that was read
function mp4(b) {
  const top = [...atoms(b)]; if (top[0]?.type !== 'ftyp') return null; const moov = top.find(a => a.type === 'moov'); if (!moov || !moov.whole) { const last = top.at(-1); return moov ? { need: { from: moov.at, size: moov.size } } : last ? { need: { from: last.at + last.size, size: 0 } } : null; } return index(moov.b);
}
function index(moov) {
  const out = { kind: 'mp4', tracks: [], secs: 0 }, head = within(moov, 'mvhd')[0]; if (head) out.secs = head[0] === 1 ? Number(head.readBigUInt64BE(24)) / head.readUInt32BE(20) : head.readUInt32BE(16) / head.readUInt32BE(12);
  for (const trak of within(moov, 'trak')) { const type = within(trak, 'mdia', 'hdlr')[0]?.toString('latin1', 8, 12), d = within(trak, 'mdia', 'minf', 'stbl', 'stsd')[0]; if (!d || !['vide', 'soun'].includes(type)) continue; const c = d.toString('latin1', 12, 16); out.tracks.push({ kind: type === 'vide' ? 'video' : 'audio', codec: CODEC[c] || c, channels: type === 'soun' ? d.readUInt16BE(32) : 0 }); } return out.tracks.length ? out : null;
}
const look = b => b.length > 12 && b.readUInt32BE(0) === 0x1A45DFA3 ? mkv(b) : b.toString('latin1', 4, 8) === 'ftyp' ? mp4(b) : null;
// caps: what the player on this PC can show and play, as ui/player.js tells it
function plays(info, caps) {
  if (!info?.tracks) return false; const v = info.tracks.filter(t => t.kind === 'video'), a = info.tracks.filter(t => t.kind === 'audio'); return v.length > 0 && caps.video.includes(v[0].codec) && (!a.length || caps.audio.includes(a[0].codec));
}

// With Stremio's converter on the PC, other sound and pictures work too: it changes them while they play. Only kinds that it knows
const HELPED = new Set(['h264', 'hevc', 'vp8', 'vp9', 'av1', 'aac', 'mp3', 'opus', 'vorbis', 'flac', 'ac3', 'eac3', 'dts', 'truehd']), helped = info => !!info?.tracks?.some(t => t.kind === 'video') && info.tracks.filter((t, i, l) => l.findIndex(x => x.kind === t.kind) === i).every(t => HELPED.has(t.codec));

// ---- the list ----
// blobs: files, by a name that says nothing. lists: per profile, which titles point to which file
class List {
  constructor(file) {
    this.file = file; this.data = { v: V, blobs: {}, lists: {}, prefs: {} };
    for (const f of [file, file + '.bak']) try { const d = vault.read(JSON.parse(fs.readFileSync(f, 'utf8'))); if (d?.v > V) { this.newer = true; return; } if (d?.v && d.blobs && d.lists) { Object.assign(this.data, d); this.data.prefs ||= {}; break; } } catch { /* the copy, or a new one */ }
  }
  // Written by a newer Couchside: it is left alone
  save() { if (this.newer) return; fs.mkdirSync(path.dirname(this.file), { recursive: true }); const t = vault.text(this.data), h = fs.openSync(this.file + '.tmp', 'w', 0o600); try { fs.writeFileSync(h, t); fs.fsyncSync(h); } finally { fs.closeSync(h); } if (fs.existsSync(this.file)) try { fs.copyFileSync(this.file, this.file + '.bak'); } catch { /* only a spare */ } fs.renameSync(this.file + '.tmp', this.file); }
  of(profile) { return this.data.lists[profile] ||= []; }
  all() { return Object.entries(this.data.lists).flatMap(([profile, l]) => l.map(e => ({ profile, e }))); }
  find(id) { return this.all().find(x => x.e.id === id) || null; }
  has(profile, ref, videoId) { return this.of(profile).find(e => e.item.ref === ref && (e.video?.id || null) === (videoId || null)) || null; }
  users(blob) { return this.all().filter(x => x.e.blob === blob); }
  prefs(profile) { return { quality: 1080, tidy: false, ...this.data.prefs[profile] }; }
  setPrefs(profile, p) { const now = this.prefs(profile); if ([1080, 2160, 0].includes(p?.quality)) now.quality = p.quality; if (typeof p?.tidy === 'boolean') now.tidy = p.tidy; this.data.prefs[profile] = now; this.save(); return now; }
  // Takes one title off one profile's list. Gives back the file that nobody uses any more, if any
  remove(id) { const x = this.find(id); if (!x) return null; const l = this.data.lists[x.profile]; l.splice(l.indexOf(x.e), 1); if (!l.length) delete this.data.lists[x.profile]; const b = x.e.blob; let gone = null; if (b && !this.users(b).length) { gone = this.data.blobs[b] || null; delete this.data.blobs[b]; } this.save(); return gone; }
}
// What is kept about a title: enough to show and play it without internet. Never a link: pictures only from public addresses without anything extra in them
const words = (x, n) => String(x ?? '').slice(0, n), pic = u => { try { const x = new URL(u); return x.protocol === 'https:' && !x.search && !x.username && !/[A-Za-z0-9_-]{32,}/.test(x.pathname) ? x.href.slice(0, 300) : null; } catch { return null; } };
const keepItem = i => ({ ref: words(i.ref, 120), type: words(i.type, 20), metaType: i.metaType ? words(i.metaType, 20) : undefined, name: words(i.name, 200), year: parseInt(i.year) || null, imdb: /^tt\d+$/.test(i.imdb || '') ? i.imdb : null, ids: (Array.isArray(i.ids) ? i.ids : []).slice(0, 8).map(x => ({ type: words(x.type, 20), id: words(x.id, 80) })), poster: pic(i.poster), background: pic(i.background), genres: (Array.isArray(i.genres) ? i.genres : []).slice(0, 8).map(g => words(g, 30)) });
const keepVideo = v => v ? { id: words(v.id, 120), season: Number.isFinite(v.season) ? v.season : null, episode: Number.isFinite(v.episode) ? v.episode : null, name: words(v.name, 200), thumb: pic(v.thumb) } : null;
// What a page gets to see. Not the file's name on the disk, and never why in technical words
const show = (e, blob, live) => ({ id: e.id, item: e.item, video: e.video, state: e.state, why: e.why || null, size: blob?.size || e.size || 0, got: live?.got ?? e.got ?? 0, speed: live?.speed || 0, left: live?.speed > 0 && blob?.size ? Math.round((blob.size - (live.got || 0)) / live.speed) : null, resolution: e.resolution || 0, subs: (blob?.subs || []).length, at: e.at });
module.exports = { FREE, BIG, SLICE, NO, Refused, mayUse, mayReach, choose, copyKey, waitFor, room, look, index, plays, helped, List, keepItem, keepVideo, show };
