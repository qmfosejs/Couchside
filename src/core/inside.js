'use strict';
// The subtitles inside a video file (MKV), read straight from it while it plays. They were made for that very file, so they are always in time.
// The file's own index says where each line is, so only those small pieces are fetched, never the video again.
// Also works out the file's OpenSubtitles hash, so that subtitle add-ons can find the ones made for this version.
const zlib = require('zlib');
const ID = { EBML: 0x1A45DFA3, SEG: 0x18538067, SEEK: 0x114D9B74, INFO: 0x1549A966, TRACKS: 0x1654AE6B, CUES: 0x1C53BB6B, FILES: 0x1941A469, CLUSTER: 0x1F43B675 }, TEXT = /^S_TEXT\/(UTF8|ASS|SSA|WEBVTT)|^S_(ASS|SSA)$/, NEAR = 96 * 1024, LINE = 6 * 1024, STEP = 60;
function vint(b, at, keep) { const f = b[at]; if (!f) return null; const n = Math.clz32(f) - 23; if (at + n > b.length) return null; let v = keep ? f : f & (0xff >> n), all = !keep && v === (0xff >> n); for (let i = 1; i < n; i++) { v = v * 256 + b[at + i]; if (b[at + i] !== 255) all = false; } return { v: all ? -1 : v, n }; }
function head(b, at) { const id = vint(b, at, true); if (!id || id.n > 4) return null; const s = vint(b, at + id.n); return s ? { id: id.v, size: s.v, from: at + id.n + s.n, n: id.n + s.n } : null; }
function* kids(b, from = 0, to = b.length) { let at = from; while (at < to) { const h = head(b, at); if (!h || h.size < 0) return; const end = h.from + h.size; yield { id: h.id, b: b.subarray(h.from, Math.min(end, to)), whole: end <= to, from: h.from }; at = end; } }
const uint = b => { let v = 0; for (const x of b) v = v * 256 + x; return v; }, str = b => Buffer.from(b).toString('utf8').replace(/\0+$/, ''), pick = (b, id) => { for (const k of kids(b)) if (k.id === id) return k.b; return null; };
const real = b => b.length === 4 ? Buffer.from(b).readFloatBE() : b.length === 8 ? Buffer.from(b).readDoubleBE() : 0;

// One file on a server that can send pieces of it
class File {
  constructor(url, headers = null, get = (...a) => fetch(...a)) { Object.assign(this, { url, headers, get, size: 0, to: null, first: null, pause: 1200 }); }
  // Links such as Torrentio's only point the way: every use asks TorBox anew, which is slow and is refused after a few times. So the way is asked once, and then the file itself is used
  async part(from, n, wait = 12000) {
    if (!this.to && this.first) await this.first.catch(() => { }); const ask = this.ask(from, n, wait); if (!this.first) this.first = ask; return ask;
  }
  async ask(from, n, wait) {
    for (let i = 0; ; i++) {
      if (!this.to && File.way) this.to = await File.way(this.url, this.headers).catch(() => null); // the app itself cannot see it in an answer
      const to = this.to || this.url, r = await this.get(to, { headers: { ...this.headers, range: `bytes=${from}-${from + n - 1}` }, cache: 'no-store' /* through the cache, pieces of one file wait for each other */, signal: AbortSignal.timeout(wait) });
      if (r.status !== 206) { // never the whole file
        r.body?.cancel?.().catch(() => { }); if (i < 2 && this.to && to === this.to) { this.to = null; File.way?.forget?.(this.url); if (i) await new Promise(ok => setTimeout(ok, this.pause)); continue; } if (i < 2 && [429, 500, 502, 503].includes(r.status)) { await new Promise(ok => setTimeout(ok, this.pause * (i + 1))); continue; } throw new Error('No pieces');
      }
      if (/^https?:/.test(r.url || '') && r.url !== this.url) this.to = r.url; const all = Number(/\/(\d+)$/.exec(r.headers.get('content-range') || '')?.[1]); if (all) this.size = all; const l = []; let got = 0; for await (const c of r.body) { l.push(c); got += c.length; if (got >= n) break; } return Buffer.concat(l).subarray(0, n);
    }
  }
}
File.way = null; // (address, headers) → where it leads, set by the desktop app
async function hashOf(file) { // size + the first and last 64 KB, added up as 64-bit numbers
  const N = 65536, a = await file.part(0, N, 9000); if (file.size < N * 2) return null; const b = await file.part(file.size - N, N, 9000); if (a.length < N || b.length < N) return null; let h = BigInt(file.size); for (const x of [a, b]) for (let i = 0; i < N; i += 8) h += x.readBigUInt64LE(i); return { hash: (h & 0xffffffffffffffffn).toString(16).padStart(16, '0'), size: file.size };
}
async function open(file) {
  const b = await file.part(0, 256 * 1024), top = head(b, 0); if (top?.id !== ID.EBML) return null; const seg = head(b, top.from + top.size); if (seg?.id !== ID.SEG) return null; const S = seg.from, at = {}; let info = null, tracks = null;
  for (const k of kids(b, S)) { if (k.id === ID.CLUSTER) break; if (k.id === ID.SEEK) for (const s of kids(k.b)) { if (s.id !== 0x4DBB) continue; const id = pick(s.b, 0x53AB), p = pick(s.b, 0x53AC); if (id && p) at[uint(id)] ??= S + uint(p); } if (k.whole && k.id === ID.INFO) info = k.b; if (k.whole && k.id === ID.TRACKS) tracks = k.b; }
  const load = async (id, most) => { const p = at[id]; if (!p) return null; const x = p + 16 <= b.length ? b.subarray(p, p + 16) : await file.part(p, 16), h = head(x, 0); if (h?.id !== id || h.size < 0 || h.size > most) return null; return file.part(p + h.n, h.size, 25000); };
  tracks ||= await load(ID.TRACKS, 4e6); if (!tracks) return null; info ||= await load(ID.INFO, 1e6); const scale = info && uint(pick(info, 0x2AD7B1) || []) || 1e6, list = [], pics = [], sound = [];
  for (const t of kids(tracks)) {
    if (t.id !== 0xAE) continue; const v = id => pick(t.b, id), codec = str(v(0x86) || []), kind = uint(v(0x83) || []); if (kind === 2) sound.push({ tag: str(v(0x22B59D) || v(0x22B59C) || []), name: str(v(0x536E) || []) }); if (kind !== 0x11) continue; const name = str(v(0x536E) || []), enc = v(0x6D80); let pack = null;
    if (enc) { const e = pick(enc, 0x6240), c = e && pick(e, 0x5034); if (!c) continue; const how = uint(pick(c, 0x4254) || []); if (how !== 0 && how !== 3) continue; pack = { how, front: how === 3 ? Buffer.from(pick(c, 0x4255) || []) : null }; }
    const ass = /ASS|SSA/.test(codec); let top = ass && v(0x63A2); if (top && pack) try { top = zlib.inflateSync(top, { maxOutputLength: 2e6 }); } catch { /* only the lines are packed */ }
    (TEXT.test(codec) ? list : pics).push({ n: uint(v(0xD7) || []), ass, head: top ? str(top) : null, lang: str(v(0x22B59D) || v(0x22B59C) || Buffer.from('eng')), name, main: v(0x88) ? !!uint(v(0x88)) : true, partial: !!uint(v(0x55AA) || []) || /sign|song|forced|karaoke/i.test(name) && !/full|dialog/i.test(name), pack, at: [] });
  }
  if (!list.length && !pics.length) return { scale, list, pics, sound }; const cues = await load(ID.CUES, 12e6); if (!cues) return { scale, list: [], pics: [], sound }; const by = new Map([...list, ...pics].map(t => [t.n, t]));
  const clusters = new Map();
  for (const p of kids(cues)) { if (p.id !== 0xBB) continue; const t = uint(pick(p.b, 0xB3) || []); for (const k of kids(p.b)) { if (k.id !== 0xB7) continue; const tr = by.get(uint(pick(k.b, 0xF7) || [])), c = pick(k.b, 0xF1), r = pick(k.b, 0xF0), d = pick(k.b, 0xB2); if (c && !clusters.has(uint(c))) clusters.set(uint(c), { t: t * scale / 1e9, pos: S + uint(c) }); if (tr && c && r) tr.at.push({ t: t * scale / 1e9, pos: S + uint(c) + uint(r), len: d ? uint(d) * scale / 1e9 : null }); } }
  return { scale, list, pics, sound, files: at[ID.FILES] || 0, end: at[ID.CUES] > S ? at[ID.CUES] : file.size, clusters: [...clusters.values()].sort((a, b) => a.pos - b.pos) };
}
// A line of the ASS kind, without its drawing and effect codes. null: nothing to read
function assText(raw) {
  let i = -1; for (let n = 0; n < 8; n++) { i = raw.indexOf(',', i + 1); if (i < 0) return null; } const line = raw.slice(i + 1), codes = (line.match(/\{[^}]*\}/g) || []).join('');
  if (/\\p[1-9]/.test(codes) || /\\k[fo]?\d/i.test(codes) || /^(fx|karaoke)$/i.test(raw.split(',')[7] || '')) return null; const text = line.replace(/\{[^}]*\}/g, '').replace(/\\N/g, '\n').replace(/\\n/g, ' ').replace(/\\h/g, ' ').trim(); return text ? { text, top: /\\an?[789]\b/.test(codes) && /\\an[789]/.test(codes), sign: /\\(pos|move|org|clip|iclip)\s*\(/.test(codes) } : null;
}
function block(b, at, tr, scale) { // the line that starts here, if this is where one starts
  const h = head(b, at); if (!h || h.id !== 0xA0 && h.id !== 0xA3 || h.size < 5 || h.from + h.size > b.length) return null; let d = b.subarray(h.from, h.from + h.size), len = null; if (h.id === 0xA0) { const x = pick(d, 0x9B); if (x) len = uint(x) * scale / 1e9; d = pick(d, 0xA1); } if (!d) return null;
  const n = vint(d, 0); if (!n || n.v !== tr.n || d.length < n.n + 4 || d[n.n + 2] & 0x06) return null; let t = Buffer.from(d.subarray(n.n + 3)); try { if (tr.pack?.how === 0) t = zlib.inflateSync(t, { maxOutputLength: 1e6 }); else if (tr.pack) t = Buffer.concat([tr.pack.front, t]); } catch { return null; } return { raw: str(t), len, rel: d.readInt16BE ? d.readInt16BE(n.n) : Buffer.from(d).readInt16BE(n.n) };
}
// Lines of a track that the index leaves out: the whole stretch of the file is read, unless that is too much
async function walk(file, m, tr, from, to) {
  const l = m.clusters || [], a = [...l].reverse().find(c => c.t <= Math.max(0, from - 6)) || l[0], b = l.find(c => c.t > to), end = b ? b.pos : m.end, out = []; if (!a || !(end > a.pos) || end - a.pos > 120e6) return out; const buf = await file.part(a.pos, end - a.pos, 45000);
  for (const c of kids(buf)) { if (c.id !== ID.CLUSTER) continue; const base = uint(pick(c.b, 0xE7) || []); let at = 0; while (at < c.b.length) { const h = head(c.b, at); if (!h || h.size < 0) break; if (h.id === 0xA0 || h.id === 0xA3) { const x = block(c.b, at, tr, m.scale); if (x) out.push({ x, t: (base + x.rel) * m.scale / 1e9 }); } at = h.from + h.size; } } return out;
}
// The times of a full subtitle track inside the file, whatever its language: how the video itself runs. dots: only when something changed, as picture subtitles have it
function clock(m) {
  const all = [...m?.list || [], ...m?.pics || []].filter(t => !t.partial && t.at.length > 40).sort((a, b) => (b.at.filter(x => x.len).length > b.at.length / 2) - (a.at.filter(x => x.len).length > a.at.length / 2) || /^en/i.test(b.lang) - /^en/i.test(a.lang) || b.at.length - a.at.length), t = all[0]; if (!t) return null;
  const dots = t.at.filter(x => x.len).length <= t.at.length / 2, l = t.at.map(x => [x.t, x.t + (x.len || .3)]).filter(x => x[1] > x[0] && x[1] - x[0] < 20).sort((a, b) => a[0] - b[0]); return l.length > 40 && l.length < 9000 ? { dots, list: l } : null;
}
// The fonts that came with the file, for subtitles in their own style
async function fonts(file, m, most = 45e6) {
  if (!m?.files) return []; const h = head(await file.part(m.files, 16), 0); if (h?.id !== ID.FILES || h.size < 1 || h.size > most) return []; const b = await file.part(m.files + h.n, h.size, 60000), out = [];
  for (const k of kids(b)) { if (k.id !== 0x61A7 || !k.whole) continue; const name = str(pick(k.b, 0x466E) || []), d = pick(k.b, 0x465C); if (d && /\.(ttf|otf|ttc|otc)$/i.test(name) && out.length < 80) out.push(new Uint8Array(d)); } return out;
}
// The places in the file where these lines are, near ones taken together
function runsOf(l) { const runs = []; for (const c of [...l].sort((a, b) => a.pos - b.pos)) { const r = runs.at(-1); if (r && c.pos - r.end < NEAR && c.pos - r.from < 2e6) { r.end = c.pos + LINE; r.l.push(c); } else runs.push({ from: c.pos, end: c.pos + LINE, l: [c] }); } return runs; }
function lineOf(tr, x, t, long) { const a = tr.ass ? assText(x.raw) : { text: x.raw.replace(/<[^>]*>|\{\\[^}]*\}/g, '').trim() }, len = long ?? x.len ?? 4; return a?.text && len > .005 ? { start: t, end: t + len, text: a.text.slice(0, 600), top: !!a.top, sign: !!a.sign } : null; }
function inRun(b, r, m, tr, add) { for (const c of r.l) { let x = null; for (const k of [tr.k, 8, 1, 2, 3, 4, 5, 6, 7]) if (k && (x = block(b, c.pos - r.from + 4 + k, tr, m.scale))) { tr.k = k; break; } /* the index counts from inside the group, whose own start is 5 to 12 bytes long */ if (x) add(x, c.t, c.len); } }
// Moving signs are written as many short pieces with the same words: joined to one
function joined(out) { const kept = [], last = new Map(); for (const x of [...out].sort((a, b) => a.start - b.start || a.end - b.end)) { const p = last.get(x.text); if (p && x.start - p.end < .15) { p.end = Math.max(p.end, x.end); continue; } const y = { ...x }; last.set(x.text, y); kept.push(y); } return kept.filter(x => !x.sign || x.end - x.start > .4).map(({ sign, ...x }) => x); }
async function lines(file, m, tr, from, to, raw = false, most = 700, at = 4) {
  const l = tr.at.filter(c => c.t < to && c.t + (c.len ?? 5) > from).slice(0, raw ? 5000 : most), runs = runsOf(l), out = []; let read = 0;
  const add = (x, t, long) => { read++; if (raw) { const len = long ?? x.len ?? 4; if (len > .005 && x.raw.length < 20000) out.push({ start: t, end: t + len, raw: x.raw.replace(/[\r\n]+/g, '') }); return; } const y = lineOf(tr, x, t, long); if (y) out.push(y); };
  if (!tr.at.length) for (const { x, t } of await walk(file, m, tr, from, to)) if (t < to && t + (x.len ?? 4) > from) add(x, t);
  let i = 0; await Promise.all(Array.from({ length: at }, async () => { while (i < runs.length) { const r = runs[i++], n = r.end - r.from; inRun(await file.part(r.from, n).catch(() => file.part(r.from, n)), r, m, tr, add); } }));
  if (l.length > 2 && !read) throw new Error('These lines cannot be read'); // the index says they are there
  return raw ? out.sort((a, b) => a.start - b.start) : joined(out);
}
// Every line of the video, for a TV, which wants them in one piece. A long movie has thousands of them all over a large file, and reading them takes a minute or more.
// So it begins at the spot being watched, and what is there can be used at any time. from: that spot, in seconds
// → { lines(), done: a promise of true when it went well, state: 'reading' | 'done' | 'failed', share: how far along, reach(t): until when everything from t on is here }
// pace(): how many pieces may be on their way at once right now. The video itself always goes first: 0 while it is loading. stop(): nobody needs them anymore
function whole(file, m, tr, from = 0, at = 8, pace = null) {
  let gone = false;
  const runs = runsOf(tr.at.slice(0, 40000)).map(r => ({ ...r, a: Math.min(...r.l.map(c => c.t)), b: Math.max(...r.l.map(c => c.t)) })), near = runs.filter(r => r.b >= from - 5), again = [], order = [...near.sort((x, y) => x.a - y.a), ...runs.filter(r => r.b < from - 5).sort((x, y) => y.a - x.a)], missing = [], out = []; let i = 0, read = 0, bad = 0, ready = 0;
  const w = { state: 'reading', stop() { gone = true; if (w.state === 'reading') w.state = 'failed'; }, lines: () => joined(out), get share() { return runs.length ? ready / runs.length : 1; }, reach(t) { let end = Infinity; for (const r of runs) if (!r.here && r.b >= t - 5) end = Math.min(end, Math.max(r.a, t)); return end; } };
  const one = async r => { const n = r.end - r.from; inRun(await file.part(r.from, n), r, m, tr, (x, t, long) => { read++; const y = lineOf(tr, x, t, long); if (y) out.push(y); }); r.here = true; ready++; bad = 0; };
  w.done = (async () => {
    await Promise.all(Array.from({ length: at }, async (_, k) => { while ((again.length || i < order.length) && bad < 12) { while (!gone && pace && k >= pace() && (again.length || i < order.length)) await new Promise(ok => setTimeout(ok, 250)); if (gone) return; if (!again.length && i >= order.length) return; const r = again.shift() || order[i++]; try { await one(r); } catch { bad++; r.tries = (r.tries || 0) + 1; await new Promise(ok => setTimeout(ok, file.pause ? 400 * r.tries : 0)); if (r.tries < 3) again.push(r); /* next in line, so there is no hole where somebody is watching */ else missing.push(r); } } }));
    if (gone) throw new Error('Stopped'); if (bad >= 12) throw new Error('The file stopped answering'); for (const r of missing) await one(r).catch(() => { r.lost = true; }); // one piece that does not come is a line or two, not a reason to give up on all of them
    const lost = missing.filter(r => r.lost).length; if (tr.at.length > 2 && !read || lost > Math.max(3, runs.length * .1)) throw new Error('These lines cannot be read'); for (const r of missing) r.here = true; w.state = 'done'; return true;
  })().catch(() => { w.state = 'failed'; return false; }); return w;
}
module.exports = { File, hashOf, open, lines, whole, clock, fonts, assText, STEP };
