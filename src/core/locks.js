'use strict';
// Passwords for profiles and the parent code. Only a salted, slow hash is kept, never the words themselves.
const crypto = require('crypto');
const clean = s => String(s ?? '').normalize('NFKC').trim();
const slow = (s, salt) => crypto.scryptSync(s, salt, 32, { N: 16384, r: 8, p: 1 }).toString('base64');
function make(word, least = 4) { const w = clean(word); if (w.length < least) throw new Error(`Use at least ${least} letters or numbers.`); if (w.length > 64) throw new Error('That is too long. Use up to 64 letters or numbers.'); const salt = crypto.randomBytes(16).toString('base64'); return { salt, hash: slow(w, salt) }; }
const fits = (lock, word) => { if (!lock?.hash) return false; const a = Buffer.from(slow(clean(word), lock.salt)), b = Buffer.from(lock.hash); return a.length === b.length && crypto.timingSafeEqual(a, b); };
// Eight easy characters for a lost code, without ones that look alike
const spare = () => { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; return Array.from({ length: 8 }, () => A[crypto.randomInt(A.length)]).join('').replace(/(.{4})/, '$1-'); };
// After five wrong tries, each further one has to wait longer. Kept in the saved file, so a restart does not help
class Tries {
  constructor(data, save) { this.all = data.tries ||= {}; this.save = save; }
  check(who, now = Date.now()) { const t = this.all[who]; if (t?.until > now) { const s = Math.ceil((t.until - now) / 1000); throw new Error(`Too many wrong tries. Wait ${s < 90 ? `${s} seconds` : `${Math.ceil(s / 60)} minutes`} and try again.`); } }
  wrong(who, now = Date.now()) { const t = this.all[who] ||= { n: 0 }; t.n++; if (t.n >= 5) t.until = now + Math.min(3600e3, 30e3 * 2 ** (t.n - 5)); this.save(); }
  right(who) { if (this.all[who]) { delete this.all[who]; this.save(); } }
}
module.exports = { make, fits, spare, Tries, clean };
