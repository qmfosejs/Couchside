'use strict';
// The private connection between a phone and a PC. Both make fresh keys, then show the same six digits,
// so nobody else on the Wi-Fi can slip in between. After that every message is encrypted.
const sub = () => globalThis.crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();
const b64 = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); }, un64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const join = (...a) => { const l = a.map(x => typeof x === 'string' ? enc.encode(x) : new Uint8Array(x)), out = new Uint8Array(l.reduce((n, x) => n + x.length + 4, 0)); let i = 0; for (const x of l) { new DataView(out.buffer).setUint32(i, x.length); out.set(x, i + 4); i += x.length + 4; } return out; };
const hash = async (...a) => new Uint8Array(await sub().digest('SHA-256', join(...a)));
const random = n => globalThis.crypto.getRandomValues(new Uint8Array(n));
async function keys() { const k = await sub().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']); return { priv: k.privateKey, pub: b64(await sub().exportKey('raw', k.publicKey)) }; }
const commit = async (pub, nonce) => b64(await hash('couchside commit', pub, nonce));
const digits = async (pcPub, phonePub, pcNonce, phoneNonce) => { const h = await hash('couchside digits', pcPub, phonePub, pcNonce, phoneNonce); return String(new DataView(h.buffer).getUint32(0) % 1e6).padStart(6, '0'); };
async function secret(priv, otherPub, pcPub, phonePub) {
  const other = await sub().importKey('raw', un64(otherPub), { name: 'ECDH', namedCurve: 'P-256' }, false, []), bits = await sub().deriveBits({ name: 'ECDH', public: other }, priv, 256);
  return b64(await hash('couchside key', bits, pcPub, phonePub));
}
const cache = new Map();
const key = async s => { if (!cache.has(s)) cache.set(s, await sub().importKey('raw', un64(s), 'AES-GCM', false, ['encrypt', 'decrypt'])); return cache.get(s); };
// tag ties a message to its direction and number, so one cannot be replayed as another
async function lock(s, tag, data) { const iv = random(12), box = await sub().encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(tag) }, await key(s), enc.encode(JSON.stringify(data))); return b64(iv) + '.' + b64(box); }
async function unlock(s, tag, text) { const [iv, box] = String(text).split('.').map(un64); return JSON.parse(dec.decode(await sub().decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(tag) }, await key(s), box))); }
module.exports = { keys, commit, digits, secret, lock, unlock, random, b64, hash };
