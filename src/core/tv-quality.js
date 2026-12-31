'use strict';
// How good the picture for the TV is. It always starts with the best. Only when it really stutters, and nobody chose a size, it goes one step down.
const SIZES = { 1080: { width: 1920, height: 1080, bits: 12e6 }, 720: { width: 1280, height: 720, bits: 7e6 }, 480: { width: 854, height: 480, bits: 3e6 } }, STEPS = [1080, 720, 480], CHOICES = ['auto', '1080', '720', '480'];
// YouTube's own menu: 'hd720' and the like, or 'auto'. More than full HD cannot go to a TV this way
const GEAR = { highres: 1080, hd2880: 1080, hd2160: 1080, hd1440: 1080, hd1080: 1080, hd720: 720, large: 480, medium: 480, small: 480, tiny: 480 };
// now: picked while it plays on the TV. gear: chosen in the YouTube video. usual: the setting. floor: where Couchside went down to by itself
function choose({ now, gear, usual, floor }) { if (now && now !== 'auto') return { height: Number(now), auto: false }; if (!now) { if (GEAR[gear]) return { height: GEAR[gear], auto: false }; if (usual && usual !== 'auto') return { height: Number(usual), auto: false }; } return { height: floor || STEPS[0], auto: true }; }
const lower = h => STEPS[STEPS.indexOf(h) + 1] || null;
// Counts the pictures in the stream, exactly as the TV gets them. Reads the parts as they come, and keeps next to nothing
const IN = new Set([0x18538067, 0x1F43B675, 0x1654AE6B, 0xAE, 0xA0]);
class Frames {
  constructor() { this.n = 0; this.buf = Buffer.alloc(0); this.skip = 0; this.track = 0; this.video = null; }
  num(i, id) { const f = this.buf[i]; if (f === undefined) return null; let l = 1; while (l <= 8 && !(f & (0x80 >> (l - 1)))) l++; if (l > 8) throw new Error('not a stream'); if (i + l > this.buf.length) return null; let v = id ? f : f & (0xFF >> l), ones = !id && v === (0xFF >> l); for (let k = 1; k < l; k++) { v = v * 256 + this.buf[i + k]; if (this.buf[i + k] !== 0xFF) ones = false; } return { v, l, open: ones }; }
  push(b) {
    if (this.lost) return; if (this.skip >= b.length) { this.skip -= b.length; return; } this.buf = Buffer.concat([this.buf, b.subarray(this.skip)]); this.skip = 0; let i = 0;
    try { for (; ;) { const id = this.num(i, true); if (!id) break; const len = this.num(i + id.l); if (!len) break; const at = i + id.l + len.l; if (IN.has(id.v)) { i = at; continue; } if ([0xD7, 0x83, 0xA3, 0xA1].includes(id.v)) { if (this.buf.length < at + 1) break; const x = this.buf[at]; if (id.v === 0xD7) this.track = x; else if (id.v === 0x83) { if (x === 1) this.video = this.track; } else if ((x & 0x7F) === this.video) this.n++; } if (len.open) throw new Error('no length'); i = at + len.v; if (i >= this.buf.length) break; } } catch { this.lost = true; this.buf = Buffer.alloc(0); return; }
    if (i >= this.buf.length) { this.skip = i - this.buf.length; this.buf = Buffer.alloc(0); } else this.buf = Buffer.from(this.buf.subarray(i));
  }
}
// Looks at five seconds at a time. Two bad stretches in a row, or a TV that had to stop and wait twice within a minute, is stutter; a single hiccup is not
class Stutter {
  constructor(now = Date.now) { this.now = now; this.reset(); }
  reset() { this.from = this.now(); this.last = null; this.bad = 0; this.waits = []; this.waiting = false; }
  // out: pictures sent so far, seen and dropped: pictures of the video itself. → true when it stutters
  look({ out, seen, dropped }) { const t = this.now(); if (t - this.from < 4000) return false; if (!this.last || seen < this.last.seen || out < this.last.out) { this.last = { t, out, seen, dropped }; return false; } const s = (t - this.last.t) / 1000; if (s < 5) return false; const src = (seen - this.last.seen) / s, made = (out - this.last.out) / s, lost = (dropped - this.last.dropped) / Math.max(1, seen - this.last.seen); this.last = { t, out, seen, dropped }; this.bad = src > 10 && (made < Math.min(30, src) * .65 || lost > .25) ? this.bad + 1 : 0; return this.bad >= 2; }
  pause() { this.last = null; this.bad = 0; }
  tv(state) { const t = this.now(), w = state === 'BUFFERING'; if (w && !this.waiting && t - this.from > 9000) this.waits = [...this.waits.filter(x => t - x < 60000), t]; this.waiting = w; return this.waits.length >= 2; }
}
module.exports = { SIZES, CHOICES, choose, lower, Frames, Stutter };
