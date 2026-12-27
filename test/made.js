'use strict';
// Made-up music and talk, as different files would have them: other volume, other compression, other start
const HZ = 8000, rnd = s => () => (s = s * 16807 % 2147483647) / 2147483647;
function music(sec, seed) { const r = rnd(seed), x = new Float32Array(sec * HZ); for (let t = 0; t < sec; t += .25 + .25 * Math.floor(r() * 2)) for (let v = 0; v < 4; v++) { const f = 110 * 2 ** (Math.floor(r() * 36) / 12), at = t * HZ | 0; for (let i = 0; i < HZ * .7 && at + i < x.length; i++) for (let k = 1; k < 6; k++) x[at + i] += .06 / k * Math.sin(2 * Math.PI * f * k * i / HZ) * Math.exp(-i / 2600); } return x; }
function talk(sec, seed) { const r = rnd(seed), x = new Float32Array(sec * HZ); let f = 150, on = 1, q = [700, 1400]; for (let i = 0; i < x.length; i++) { if (i % 900 === 0) { f = 100 + r() * 120; on = r() > .25 ? 1 : 0; q = [300 + r() * 600, 900 + r() * 1200]; } const p = i * f / HZ % 1; x[i] = on * .2 * (Math.sin(2 * Math.PI * q[0] * p / f) + .6 * Math.sin(2 * Math.PI * q[1] * p / f)) * Math.exp(-p * 5) + .01 * (r() - .5); } return x; }
const join = (...l) => { const o = new Float32Array(l.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of l) { o.set(x, at); at += x.length; } return o; };
module.exports = { HZ, music, talk, join };
