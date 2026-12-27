'use strict';
// Small checks for what comes from outside: add-ons, friends and the network.
const net = require('net');
// An address inside a home, or on this PC itself
function inside(host) {
  let h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, ''); if (!h) return true; if (h === 'localhost' || /\.(localhost|local|lan|home|internal|arpa)$/.test(h)) return true; const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(h)?.[1] || (() => { const m = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(h); if (!m) return null; const [a, b] = [parseInt(m[1], 16), parseInt(m[2], 16)]; return [a >> 8, a & 255, b >> 8, b & 255].join('.'); })(); if (mapped) h = mapped;
  if (net.isIPv4(h)) { const [a, b] = h.split('.').map(Number); return a === 0 || a === 10 || a === 127 || a === 169 && b === 254 || a === 172 && b > 15 && b < 32 || a === 192 && b === 168 || a === 100 && b > 63 && b < 128 || a >= 224; }
  if (net.isIPv6(h)) return h === '::1' || h === '::' || /^f[cdef]/.test(h); return !h.includes('.');
}
const hostOf = u => { try { return new URL(u).hostname; } catch { return ''; } };
// An add-on on the internet has no business sending Couchside to a router or another device at home. One that runs at home may
const mayPoint = (addon, target) => !inside(hostOf(target)) || !!addon && inside(hostOf(addon));
// Reads an answer, but never more than fits
async function json(res, most = 40e6) { if (Number(res.headers?.get?.('content-length')) > most) { res.body?.cancel?.().catch(() => { }); throw new Error('That answer is too large.'); } if (!res.body?.getReader) return res.json(); const rd = res.body.getReader(), parts = []; let n = 0; for (; ;) { const { value, done } = await rd.read(); if (done) break; n += value.length; if (n > most) { rd.cancel().catch(() => { }); throw new Error('That answer is too large.'); } parts.push(value); } return JSON.parse(Buffer.concat(parts).toString('utf8').replace(/^\uFEFF/, '')); }
// At most so many in a stretch of time. Forgets by itself
class Pace { constructor(most, ms) { this.most = most; this.ms = ms; this.by = new Map(); } ok(who = '', now = Date.now()) { let l = this.by.get(who); if (!l || now - l.at > this.ms) { if (this.by.size > 500) this.by.clear(); this.by.set(who, l = { at: now, n: 0 }); } return ++l.n <= this.most; } }
module.exports = { inside, hostOf, mayPoint, json, Pace };
