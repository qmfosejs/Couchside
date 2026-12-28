'use strict';
// Puts subtitles from an add-on in time. They are compared with something that belongs to the video itself: the times of any
// subtitles inside the file (their language does not matter), or the moments somebody is heard talking.
// One move for the whole video, plus the few speeds films are really sold at. No cutting into parts: that guesses wrong too easily.
const STEP = .2, HEAR = .1, MOST = 90, SPEEDS = [1, 25 / 23.976, 23.976 / 25, 25 / 24, 24 / 25, 24 / 23.976, 23.976 / 24];
const rest = () => new Promise(r => setImmediate(r));

// Start and end of every line in SRT, VTT or ASS, without notes such as [music]
function times(text) {
  const out = [], sec = t => { const p = t.replace(',', '.').split(':').map(Number); return p.reduce((a, x) => a * 60 + x, 0); };
  if (/^Dialogue:/m.test(text)) { text = text.slice(0, 12e6); for (const m of text.matchAll(/^Dialogue:[^,\n]*,\s*([\d:.]+),\s*([\d:.]+),([^\n]*)/gm)) if (!/\\(pos|move|p[1-9]|k[fo]?\d)/i.test(m[3])) out.push([sec(m[1]), sec(m[2])]); }
  else { let now = null, words = ''; const done = () => { if (now && /[\p{L}\d]/u.test(words.replace(/<[^<>]*>|\{[^{}]*\}/g, '').replace(/\[[^\[\]]*\]|\([^()]*\)|[♪♫#].*/g, ''))) out.push(now); now = null; words = ''; };
    for (const l of text.slice(0, 6e6).split(/\r?\n|\r/, 150000)) { const m = l.length < 200 && /^\s*((?:\d{1,3}:)?\d{1,2}:\d{1,2}[.,]\d{1,3}) *--> *((?:\d{1,3}:)?\d{1,2}:\d{1,2}[.,]\d{1,3})/.exec(l); if (m) { done(); now = [sec(m[1]), sec(m[2])]; } else if (!l.trim()) done(); else if (now && words.length < 300) words += ' ' + l.slice(0, 300); } done(); }
  return out.filter(([a, b]) => a >= 0 && b > a && b - a < 20 && a < 6 * 3600).sort((x, y) => x[0] - y[0]);
}
// 1 while there are words, 0 while there are none, for every tenth of a second
function lay(list, n, step, speed = 1) { const o = new Float32Array(n); for (const [a, b] of list) { const x = a * speed / step, y = b * speed / step; for (let i = Math.max(0, Math.floor(x)); i < Math.min(n, y); i++) o[i] = Math.max(o[i], Math.min(i + 1, y) - Math.max(i, x)); } return o; }
// How well sub fits on ref at every move, from -1 to 1. known: which tenths of ref were really heard (all of them when left out)
function match(ref, sub, reach, known) {
  const N = ref.length, S = new Float64Array(sub.length + 1), out = new Float64Array(reach * 2 + 1); for (let i = 0; i < sub.length; i++) S[i + 1] = S[i] + sub[i];
  const at = []; for (let i = 0; i < N; i++) if (!known || known[i]) at.push(i); const n = at.length; if (!n) return out; let R = 0, RR = 0; for (const i of at) { R += ref[i]; RR += ref[i] * ref[i]; } const vr = RR - R * R / n; if (vr < 1e-6) return out;
  const idx = Int32Array.from(at), val = Float32Array.from(at, i => ref[i]);
  for (let d = -reach; d <= reach; d++) { let x = 0, s = 0, ss = 0; for (let k = 0; k < n; k++) { const j = idx[k] - d; if (j < 0 || j >= sub.length) continue; const v = sub[j]; if (v) { x += v * val[k]; s += v; ss += v * v; } } const vs = ss - s * s / n; out[d + reach] = vs > 1e-6 ? (x - R * s / n) / Math.sqrt(vr * vs) : 0; } return out;
}
// The best move, and how far it stands out from every other one
function peak(c, step) { let b = 0; for (let i = 1; i < c.length; i++) if (c[i] > c[b]) b = i; let next = -1, m = 0, v = 0, n = 0; for (let i = 0; i < c.length; i++) if (Math.abs(i - b) * step > 1.5) { next = Math.max(next, c[i]); m += c[i]; v += c[i] * c[i]; n++; } m /= n || 1; const sd = Math.sqrt(Math.max(1e-9, v / (n || 1) - m * m)); return { at: b, top: c[b], next, z: (c[b] - m) / sd }; }
// ref: [start, end] pairs that belong to the video. Returns { speed, shift, score } or null when nothing fits for certain
async function fit(ref, sub, { dots = false } = {}) {
  if (ref.length < 12 || sub.length < 12) return null; if (dots) { ref = ref.map(x => [Math.max(0, x[0] - .15), x[0] + .15]); sub = sub.flatMap(([a, b]) => [[Math.max(0, a - .15), a + .15], [b - .15, b + .15]]).sort((x, y) => x[0] - y[0]); }
  const end = ref.at(-1)[1], n = Math.ceil(end / STEP) + 1, R = lay(ref, n, STEP), reach = Math.round(MOST / STEP); let best = null;
  for (const speed of SPEEDS) { await rest(); const p = peak(match(R, lay(sub, Math.ceil((sub.at(-1)[1] * speed + 1) / STEP), STEP, speed), reach), STEP); if (!best || p.top > best.top + (best.speed === 1 ? .04 : 0)) best = { ...p, speed }; }
  const sure = best.top > .3 && best.z > 7 && best.top - best.next > .12 || best.top > .6 && best.top - best.next > .2; if (!sure) return { sure: false, score: best.top };
  // To the hundredth of a second, around the tenth just found
  const fine = .02, rough = (best.at - reach) * STEP, N = Math.ceil(end / fine) + 1, F = lay(ref, N, fine), G = lay(sub, Math.ceil((end + 120) / fine), fine, best.speed), near = Math.round(.3 / fine), off = Math.round(rough / fine), H = new Float32Array(G.length); for (let i = 0; i < H.length; i++) H[i] = G[i - off] || 0;
  await rest(); const c = match(F, H, near); let b = 0; for (let i = 1; i < c.length; i++) if (c[i] > c[b]) b = i; let shift = (off + b - near) * fine;
  // Lines that start together say it most exactly
  if (!dots) { const starts = ref.map(x => x[0]), gaps = []; let j = 0; for (const [a] of sub) { const t = a * best.speed + shift; while (j < starts.length - 1 && Math.abs(starts[j + 1] - t) <= Math.abs(starts[j] - t)) j++; if (Math.abs(starts[j] - t) < .35) gaps.push(starts[j] - t); } if (gaps.length > sub.length * .3) { gaps.sort((x, y) => x - y); shift += gaps[gaps.length >> 1]; } }
  return { sure: true, speed: best.speed, shift: Math.round(shift * 1000) / 1000, score: best.top };
}
// The same with what was heard: loud: how much voice there was in every tenth of a second, from a moment on; below zero: not heard
async function hear(from, loud, sub) {
  const n = loud.length; if (n < 600 || sub.length < 12) return null; const known = new Uint8Array(n), v = new Float32Array(n), W = 100; let sum = 0, cnt = 0, h = 0;
  for (let i = -W; i < n; i++) { const a = i + W, b = i - W - 1; if (a < n && loud[a] >= 0) { sum += loud[a]; cnt++; } if (b >= 0 && loud[b] >= 0) { sum -= loud[b]; cnt--; } if (i >= 0 && loud[i] >= 0) { known[i] = 1; h++; v[i] = Math.max(-12, Math.min(12, loud[i] - sum / cnt)); } } // louder or quieter than around it
  if (h < 600) return null; const reach = Math.round(MOST / HEAR), len = n + reach * 2, near = sub.map(([a, b]) => [a - from + MOST, b - from + MOST]).filter(x => x[1] > 0 && x[0] < len * HEAR); if (near.length < 12) return null;
  const L = lay(near, len, HEAR), S = new Float32Array(len); for (let i = 0; i < len; i++) S[i] = L[i]; await rest();
  // Slid along; a move of d tenths means the words come d tenths later than written
  const out = new Float64Array(reach * 2 + 1), at = []; for (let i = 0; i < n; i++) if (known[i]) at.push(i); let R = 0, RR = 0; for (const i of at) { R += v[i]; RR += v[i] * v[i]; } const vr = RR - R * R / h; if (vr < 1e-6) return null;
  for (let d = -reach; d <= reach; d++) { let x = 0, s = 0, ss = 0; for (const i of at) { const w = S[i + reach - d]; if (w) { x += w * v[i]; s += w; ss += w * w; } } const vs = ss - s * s / h; out[d + reach] = vs > h * .03 ? (x - R * s / h) / Math.sqrt(vr * vs) : 0; }
  const p = peak(out, HEAR), g = i => out[i] ?? 0, a = g(p.at - 1), b = g(p.at), c = g(p.at + 1), bend = a - 2 * b + c, off = bend < 0 ? Math.max(-.5, Math.min(.5, (a - c) / (2 * bend))) : 0;
  return { sure: p.top > .22 && p.z > 5 && p.top - p.next > .07, speed: 1, shift: Math.round((p.at + off - reach) * HEAR * 1000) / 1000, score: p.top, z: p.z, next: p.next };
}
module.exports = { times, fit, hear, SPEEDS };
