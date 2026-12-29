'use strict';
// Invite codes. This part only checks and remembers. In this version nothing is ever blocked by it.
// Everything about it is kept in a file of its own, so profiles, progress and add-ons are never written from here.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { writeWhole } = require('./migrations');
const PREFIX = 'INVITE-', GRACE = 14 * 864e5, MOST = 2e5, START = Date.UTC(2020, 0, 1);
// A code and a list are signed under different names, so one can never pass for the other
const CODE = Buffer.from('couchside-code-1\0'), LIST = Buffer.from('couchside-list-1\0'), DER = Buffer.from('302a300506032b6570032100', 'hex');
const b64 = b => Buffer.from(b).toString('base64url'), hashOf = id => crypto.createHash('sha256').update(id).digest('hex');
const pub = k => crypto.createPublicKey({ key: Buffer.concat([DER, Buffer.from(k, 'base64url')]), format: 'der', type: 'spki' });
const goodKey = k => typeof k === 'string' && /^[\w-]{43}$/.test(k);
const signedBy = (keys, label, bytes, sig) => sig.length === 64 && keys.filter(goodKey).some(k => { try { return crypto.verify(null, Buffer.concat([label, bytes]), pub(k), sig); } catch { return false; } });

// ---- codes: version (1), random ID (8), day made (2), signature (64) ----
function makeCode(key, id = crypto.randomBytes(8), at = Date.now()) {
  const head = Buffer.alloc(11); head[0] = 1; Buffer.from(id).copy(head, 1); head.writeUInt16BE(Math.max(0, Math.floor((at - new Date(at).getTimezoneOffset() * 60e3 - START) / 864e5)), 9);
  return PREFIX + b64(Buffer.concat([head, crypto.sign(null, Buffer.concat([CODE, head]), key)]));
}
// Finds a code anywhere in a pasted message, also when the message broke it over lines. null: there is none, or it was not made by the owner
function readCode(text, keys) {
  text = String(text ?? '').slice(0, 20000);
  for (let at = text.indexOf(PREFIX); at >= 0; at = text.indexOf(PREFIX, at + 1)) {
    const c = text.slice(at + PREFIX.length, at + 400).replace(/[\s\u200b>]+/g, '').slice(0, 100); if (!/^[\w-]{100}$/.test(c)) continue;
    const b = Buffer.from(c, 'base64url'); if (b.length !== 75 || b[0] !== 1 || !signedBy(keys, CODE, b.subarray(0, 11), b.subarray(11))) continue;
    return { code: PREFIX + c, hash: hashOf(b.subarray(1, 9)), day: START + b.readUInt16BE(9) * 864e5 };
  }
  return null;
}
const hasCode = t => String(t ?? '').includes(PREFIX);

// ---- the list of codes that were switched off ----
function makeList(key, { counter, off, issued = Date.now() }) { const p = Buffer.from(JSON.stringify({ v: 1, counter, issued, off: [...new Set(off)].sort() })); return JSON.stringify({ p: b64(p), s: b64(crypto.sign(null, Buffer.concat([LIST, p]), key)) }) + '\n'; }
function readList(text, keys) {
  try {
    if (typeof text !== 'string' || text.length > MOST) return null; const j = JSON.parse(text), p = Buffer.from(String(j.p), 'base64url');
    if (!signedBy(keys, LIST, p, Buffer.from(String(j.s), 'base64url'))) return null; const l = JSON.parse(p.toString('utf8'));
    if (l.v !== 1 || !Number.isSafeInteger(l.counter) || l.counter < 1 || !Number.isFinite(l.issued) || !Array.isArray(l.off) || !l.off.every(x => /^[0-9a-f]{64}$/.test(x))) return null;
    return { counter: l.counter, issued: l.issued, off: l.off, mark: hashOf(p) };
  } catch { return null; }
}
// Asks every address at once. Each: { url, list, text, none: nothing there yet, answered, time: the server's clock }
async function ask(urls, keys, get = fetch, ms = 15000) {
  return Promise.all(urls.map(async url => {
    const out = { url, list: null, text: null, none: false, answered: false, time: null };
    try {
      const r = await get(url, { cache: 'no-store', signal: AbortSignal.timeout(ms) }); out.answered = true; out.none = r.status === 404; const t = Date.parse(r.headers.get('date') || ''); if (t > START) out.time = t;
      if (!r.ok || Number(r.headers.get('content-length')) > MOST) return out; let n = 0; const parts = []; for await (const c of r.body) { n += c.length; if (n > MOST) return out; parts.push(Buffer.from(c)); }
      const text = Buffer.concat(parts).toString('utf8'); out.list = readList(text, keys); if (out.list) out.text = text;
    } catch { /* no answer */ }
    return out;
  }));
}
const best = got => got.reduce((a, x) => x.list && (!a || x.list.counter > a.list.counter) ? x : a, null);

// d: { file, keys, urls, existing(): people already used Couchside here, seal, unseal, fetch?, now?, note?(text) }
class Entry {
  constructor(d) {
    this.d = { now: Date.now, note: () => { }, ...d }; this.keys = (d.keys || []).filter(goodKey); this.s = {};
    try {
      let s = null; try { s = JSON.parse(fs.readFileSync(d.file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') this.d.note('The invite file could not be read'); }
      if (s && typeof s === 'object' && !Array.isArray(s)) this.s = s;
      // Written once, at the first start of a version that knows invites. Whoever was here before stays a friend for good
      else { this.s = { v: 1, first: this.d.now() }; if (d.existing?.()) this.s.friend = { at: this.d.now() }; this.save(); }
    } catch { this.d.note('The invite check could not start'); }
  }
  get on() { return this.keys.length > 0; }
  save() { try { writeWhole(this.d.file, JSON.stringify(this.s)); } catch { this.d.note('The invite file could not be saved'); } }
  list() { return this.s.list ? readList(this.s.list, this.keys) : null; }
  mine() { try { const c = this.s.code && this.d.unseal(this.s.code); return c ? readCode(c.code, this.keys) : null; } catch { return null; } }
  use(text) {
    const c = readCode(text, this.keys); if (!c) throw new Error(hasCode(text) ? 'This invite code is not complete or was changed. Copy the whole message again.' : /CS1-/.test(text) ? 'That is a friend code. Add it under Friends instead.' : 'There is no invite code in that text. It starts with INVITE-.');
    if (this.list()?.off.includes(c.hash)) throw new Error('This invite code was switched off. Ask for a new one.');
    const sealed = this.d.seal({ code: c.code }); if (!sealed) throw new Error('Windows could not protect the code, so it was not saved. Restart your PC and try again.');
    this.s.code = sealed; this.save(); return this.state();
  }
  // Whatever goes wrong in here, the answer is "allowed"
  state() {
    try {
      if (!this.on) return { on: false, allowed: true, friend: !!this.s.friend }; const c = this.mine(), off = !!c && !!this.list()?.off.includes(c.hash);
      return { on: true, allowed: true, friend: !!this.s.friend, code: !!c, day: c?.day || null, off, due: (this.s.waited || 0) >= GRACE, checked: this.s.good || null };
    } catch { return { on: this.on, allowed: true }; }
  }
  // Days only count while nobody answers at all. A clock set back does not win time, and one good answer puts everything right
  async check() {
    if (!this.on || !this.d.urls?.length) return null; if (this.busy) return this.busy;
    return this.busy = (async () => {
      const got = await ask(this.d.urls, this.keys, this.d.fetch, this.d.ms), clock = this.d.now(), have = this.list(), top = best(got); let how = got.some(x => x.answered) ? 'paused' : 'silent';
      if (top && (!have || top.list.counter > have.counter)) { this.s.list = top.text; how = 'good'; }
      else if (top && top.list.counter === have.counter) { if (top.list.mark === have.mark) how = 'good'; else this.d.note('Two different invite lists have the same number'); }
      if (how === 'good') { const t = got.find(x => x.list && x.time)?.time || clock; this.s.good = t; this.s.seen = t; this.s.waited = 0; }
      else { const now = Math.max(clock, this.s.seen || 0); if (how === 'silent') this.s.waited = (this.s.waited || 0) + (this.s.seen ? now - this.s.seen : 0); this.s.seen = now; }
      this.save(); return how;
    })().catch(() => { this.d.note('The invite list could not be checked'); return null; }).finally(() => { this.busy = null; });
  }
}
module.exports = { Entry, makeCode, readCode, makeList, readList, ask, best, hasCode, hashOf, goodKey, b64, GRACE, START, PREFIX };
