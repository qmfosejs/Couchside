'use strict';
// Sealed letters between friends. A friend code is a public key: anyone who has it can write to you, and only you can open what they write.
const crypto = require('crypto'); const { createHash, createPublicKey, createPrivateKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, createCipheriv, createDecipheriv } = crypto;
const b64 = b => Buffer.from(b).toString('base64url'), un = s => Buffer.from(String(s), 'base64url'), pub = raw => createPublicKey({ key: { kty: 'OKP', crv: 'X25519', x: b64(raw) }, format: 'jwk' }), priv = k => createPrivateKey({ key: { kty: 'OKP', crv: 'X25519', x: k.x, d: k.d }, format: 'jwk' });
const make = () => { const { x, d } = generateKeyPairSync('x25519').privateKey.export({ format: 'jwk' }); return { x, d }; };
// CS1- and 43 letters, with two more that catch a typing mistake
const check = x => b64(createHash('sha256').update('couchside code ' + x).digest()).replace(/[^A-Za-z0-9]/g, '').slice(0, 2), codeOf = x => `CS1-${x}${check(x)}`;
function readCode(text) { const m = /CS1-([\w-]{43})(\w{2})/.exec(String(text || '').replace(/\s+/g, '')); if (!m || check(m[1]) !== m[2]) throw new Error('That does not look like a friend code. Copy the whole code and try again.'); return m[1]; }
// Where the letters wait. It cannot be turned back into the code
const box = x => 'cs' + createHash('sha256').update('couchside letterbox ' + x).digest('hex').slice(0, 40);
const key = (parts, info) => Buffer.from(hkdfSync('sha256', Buffer.concat(parts), Buffer.alloc(0), info, 32));
function lock(k, aad, text) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', k, iv); c.setAAD(Buffer.from(aad)); const o = Buffer.concat([c.update(text, 'utf8'), c.final()]); return b64(Buffer.concat([iv, c.getAuthTag(), o])); }
function open(k, aad, text) { const b = un(text), d = createDecipheriv('aes-256-gcm', k, b.subarray(0, 12)); d.setAAD(Buffer.from(aad)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); }
// The inner lock needs the sender's own key, which proves who wrote it. The outer one hides even that from whoever carries it
function seal(me, to, letter) {
  const both = diffieHellman({ privateKey: priv(me), publicKey: pub(un(to)) }), inner = lock(key([both], 'couchside inner'), `${me.x}>${to}`, JSON.stringify(letter)), e = make(), once = diffieHellman({ privateKey: priv(e), publicKey: pub(un(to)) });
  return JSON.stringify({ c: 1, e: e.x, b: lock(key([once, un(e.x), un(to)], 'couchside outer'), to, JSON.stringify({ f: me.x, m: inner })) });
}
function unseal(me, text) {
  const l = JSON.parse(text); if (l?.c !== 1 || !/^[\w-]{43}$/.test(l.e || '') || typeof l.b !== 'string') throw new Error('not a letter'); const once = diffieHellman({ privateKey: priv(me), publicKey: pub(un(l.e)) }), o = JSON.parse(open(key([once, un(l.e), un(me.x)], 'couchside outer'), me.x, l.b)); if (!/^[\w-]{43}$/.test(o.f || '')) throw new Error('no sender');
  const both = diffieHellman({ privateKey: priv(me), publicKey: pub(un(o.f)) }); return { from: o.f, letter: JSON.parse(open(key([both], 'couchside inner'), `${o.f}>${me.x}`, o.m)) };
}
module.exports = { make, codeOf, readCode, box, seal, unseal };
