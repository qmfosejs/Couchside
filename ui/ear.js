// Finds a show's intro by its music. Episodes are listened to while they play; what sounds the same in two of them is the intro.
// Only a small print of the sound is kept (32 bits for every eighth of a second), never the sound itself.
export const RATE = 8, HZ = 8000, WIN = 4096, HOP = HZ / RATE;
const BANDS = 33, hann = Float32Array.from({ length: WIN }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / WIN)), edge = Array.from({ length: BANDS + 1 }, (_, i) => Math.round(280 * (2100 / 280) ** (i / BANDS) * WIN / HZ));
const re = new Float32Array(WIN), im = new Float32Array(WIN), rev = new Uint16Array(WIN), cs = new Float32Array(WIN / 2), sn = new Float32Array(WIN / 2);
for (let i = 0; i < WIN; i++) { let r = 0; for (let b = 1, x = i; b < WIN; b <<= 1, x >>= 1) r = r << 1 | x & 1; rev[i] = r; } for (let i = 0; i < WIN / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / WIN); sn[i] = -Math.sin(2 * Math.PI * i / WIN); }
function bands(x) { // energy in 33 bands, low to high
  for (let i = 0; i < WIN; i++) { re[rev[i]] = x[i] * hann[i]; im[i] = 0; }
  for (let n = 2; n <= WIN; n <<= 1) { const h = n >> 1, st = WIN / n; for (let i = 0; i < WIN; i += n) for (let j = 0, k = 0; j < h; j++, k += st) { const a = i + j, b = a + h, tr = re[b] * cs[k] - im[b] * sn[k], ti = re[b] * sn[k] + im[b] * cs[k]; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; } }
  const e = new Float32Array(BANDS); for (let b = 0; b < BANDS; b++) { let s = 0; for (let k = edge[b]; k < Math.max(edge[b] + 1, edge[b + 1]); k++) s += re[k] * re[k] + im[k] * im[k]; e[b] = s; } return e;
}
// Turns sound into prints, one for every HOP samples. A print of 0 means silence
export function listener() {
  const buf = new Float32Array(WIN); let was = null;
  return { reset() { was = null; buf.fill(0); }, hear(hop) { buf.copyWithin(0, HOP); buf.set(hop, WIN - HOP); const e = bands(buf), p = was; was = e; if (!p) return 0; let sum = 0; for (const v of e) sum += v; if (sum < 1) return 0; let bits = 0; for (let b = 0; b < BANDS - 1; b++) if (e[b] - e[b + 1] - (p[b] - p[b + 1]) > 0) bits |= 1 << b; return (bits >>> 0) || 1; } };
}
const pop = v => { v -= v >>> 1 & 0x55555555; v = (v & 0x33333333) + (v >>> 2 & 0x33333333); return (v + (v >>> 4) & 0x0f0f0f0f) * 0x01010101 >>> 24; };
export const apart = (a, b) => a && b ? pop(a ^ b) : 16; // of 32 bits; silence says nothing
const LONG = 32; // four seconds
// Is the end of what was just heard inside this song? Returns how far into the song it is, in prints, or -1
export function inSong(now, song) {
  if (now.length < LONG || now.filter(Boolean).length < LONG * .8) return -1; let best = LONG * 32 * .27, at = -1; const tail = now.slice(-LONG);
  for (let k = 0; k + LONG <= song.length; k++) { let d = 0; for (let i = 0; i < LONG && d < best; i++) d += apart(tail[i], song[k + i]); if (d < best) { best = d; at = k + LONG; } } return at;
}
// The longest stretch that is in both: { a, b, n } in prints, or null. Gives way now and then, so the picture never stutters
export async function shared(a, b, { least = 12, most = 180, rest = () => new Promise(r => setTimeout(r)) } = {}) {
  const W = 24, LIM = W * 32 * .33; let best = null, t = Date.now();
  for (let d = -(b.length - W); d <= a.length - W; d++) {
    if (Date.now() - t > 9) { await rest(); t = Date.now(); }
    const i0 = Math.max(0, d), n = Math.min(a.length, b.length + d) - i0; if (n < least * RATE) continue; let sum = 0, from = -1, last = -1;
    const close = () => { if (from >= 0 && last - from + 1 >= least * RATE && last - from + 1 <= most * RATE && (!best || last - from + 1 > best.n)) best = { a: i0 + from, b: i0 + from - d, n: last - from + 1 }; from = -1; };
    for (let i = 0; i < n; i++) { sum += apart(a[i0 + i], b[i0 + i - d]); if (i >= W) sum -= apart(a[i0 + i - W], b[i0 + i - W - d]); if (i < W - 1) continue; if (sum < LIM) { if (from < 0) from = i - W + 1; last = i; } else if (from >= 0 && i - last > 20) close(); } close();
  }
  if (!best) return null; const ok = i => { let s = 0; for (let j = 0; j < 8; j++) s += apart(a[best.a + i + j], b[best.b + i + j]); return s < 8 * 32 * .3; }; // the edges, more exactly
  let x = 0, y = best.n; while (x < 40 && !ok(x)) x++; while (y > best.n - 40 && !ok(y - 8)) y--; return y - x >= least * RATE ? { a: best.a + x, b: best.b + x, n: y - x } : null;
}
export const pack = l => { const u = new Uint8Array(Uint32Array.from(l).buffer); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
export const unpack = s => { try { const b = atob(s); return new Uint32Array(Uint8Array.from(b, c => c.charCodeAt(0)).buffer); } catch { return new Uint32Array(0); } };

// Listens to a playing video without touching what comes out of the speakers. each(hop samples, time in the video)
export const listen = (el, each) => sound(el, each);
export async function sound(el, each, how = {}) {
  if (!el.captureStream) return null; const all = el.captureStream(); all.getVideoTracks().forEach(t => { t.stop(); all.removeTrack(t); });
  const wait = Date.now(); while (!all.getAudioTracks().length) { if (Date.now() - wait > 8000) return null; await new Promise(r => setTimeout(r, 250)); }
  const ctx = new AudioContext({ sampleRate: HZ, latencyHint: 'playback' });
  try { await ctx.audioWorklet.addModule('ear-worklet.js'); } catch (e) { ctx.close(); throw e; }
  await ctx.resume(); const node = new AudioWorkletNode(ctx, 'ear', { numberOfOutputs: 0, processorOptions: how, ...(how.voice && { channelCount: 6, channelCountMode: 'max', channelInterpretation: 'discrete' }) }), src = ctx.createMediaStreamSource(new MediaStream(all.getAudioTracks())); src.connect(node); node.port.onmessage = e => each(e.data, el.currentTime);
  return () => { node.port.onmessage = null; src.disconnect(); all.getTracks().forEach(t => t.stop()); ctx.close().catch(() => { }); };
}
