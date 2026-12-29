'use strict';
// Only for the person who gives Couchside away: the signing key, the codes, and the list of codes that were switched off.
// The key stays on this PC, sealed by Windows. It lives in a folder of its own, so removing or updating Couchside never takes it along.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const E = require('./core/entry'), { writeWhole } = require('./core/migrations');
const N = 131072, LABEL = Buffer.from('couchside-owner-backup-1'), minutes = t => Math.floor((t - E.START) / 60e3);
const fresh = () => { const k = crypto.generateKeyPairSync('ed25519'); return { key: k.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'), pub: k.publicKey.export({ format: 'der', type: 'spki' }).subarray(12).toString('base64url') }; };
const load = k => crypto.createPrivateKey({ key: Buffer.from(k, 'base64'), format: 'der', type: 'pkcs8' });
const pubOf = k => crypto.createPublicKey(load(k)).export({ format: 'der', type: 'spki' }).subarray(12).toString('base64url');
const slow = (pw, salt) => new Promise((ok, no) => crypto.scrypt(String(pw).normalize('NFKC'), salt, 32, { N, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }, (e, k) => e ? no(e) : ok(k)));
async function lock(data, pw) { if (String(pw || '').length < 12) throw new Error('Use at least 12 characters for this password.'); const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', await slow(pw, salt), iv); c.setAAD(LABEL); const body = Buffer.concat([c.update(JSON.stringify(data), 'utf8'), c.final()]); return JSON.stringify({ couchside: 'invite backup', v: 1, salt: E.b64(salt), iv: E.b64(iv), tag: E.b64(c.getAuthTag()), data: E.b64(body) }, null, 1); }
async function unlock(text, pw) {
  let j = null; try { j = JSON.parse(text); } catch { } if (j?.couchside !== 'invite backup' || j.v !== 1) throw new Error('That is not a Couchside invite backup.'); const b = k => Buffer.from(String(j[k]), 'base64url');
  try { const d = crypto.createDecipheriv('aes-256-gcm', await slow(pw, b('salt')), b('iv'), { authTagLength: 16 }); d.setAAD(LABEL); d.setAuthTag(b('tag')); return JSON.parse(Buffer.concat([d.update(b('data')), d.final()]).toString('utf8')); } catch { throw new Error('That password does not fit this backup. Nothing was changed.'); }
}

// d: { dir, seal, unseal, urls, keys: the public keys in this version, link: where Couchside is downloaded, fetch?, now? }
class Owner {
  constructor(d) { this.d = { now: Date.now, ...d }; this.file = path.join(d.dir, 'owner.json'); }
  read() { try { return JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw new Error('The invite file on this PC could not be read. Bring back your backup.'); } }
  write(o) { writeWhole(this.file, JSON.stringify(o)); }
  here() { return fs.existsSync(this.file); }
  key(o) { let k = null; try { k = this.d.unseal(o.key); } catch { } if (!k?.key) throw new Error('Windows could not open the signing key. Bring back your backup.'); return load(k.key); }
  state() {
    if (!this.here()) return { here: false }; let o; try { o = this.read(); this.key(o); } catch (e) { return { here: true, broken: e.message, people: [] }; }
    return { here: true, pub: o.pub, spare: o.sparePub, known: (this.d.keys || []).includes(o.pub), backed: o.backed || null, waiting: o.changed > (o.listed || 0), people: o.people.map(p => ({ id: p.id, name: p.name, at: p.at, off: p.off })).sort((a, b) => b.at - a.at) };
  }
  // The backup comes first: save(text) puts it in a file, and only then is anything kept here
  async make(pw, save) {
    if (this.here()) throw new Error('There is already a signing key on this PC.'); const a = fresh(), b = fresh(), now = this.d.now(), sealed = this.d.seal({ key: a.key }); if (!sealed) throw new Error('Windows could not protect the key, so nothing was made. Restart your PC and try again.');
    const o = { v: 1, pub: a.pub, sparePub: b.pub, counter: 0, people: [], extra: [], changed: 0, backed: now };
    if (!await save(await lock({ ...o, key: a.key, spareKey: b.key }, pw))) return this.state(); this.write({ ...o, key: sealed }); return this.state();
  }
  async backup(pw, save) { const o = this.read(), key = this.d.unseal(o.key)?.key; this.key(o); if (!await save(await lock({ ...o, key }, pw))) return this.state(); o.backed = this.d.now(); this.write(o); return this.state(); }
  // spare: the everyday key was lost or stolen, go on with the other one from the first backup
  async restore(text, pw, spare = false) {
    const x = await unlock(text, pw); let k = x.key; if (spare) { if (!x.spareKey) throw new Error('This backup does not hold the spare key. Use the very first backup you made.'); k = x.spareKey; }
    let p; try { p = pubOf(k); } catch { throw new Error('This backup is damaged. Nothing was changed.'); } const key = this.d.seal({ key: k }); if (!key) throw new Error('Windows could not protect the key, so nothing was changed. Restart your PC and try again.');
    let old = null; try { old = this.read(); } catch { } const both = new Map((x.people || []).map(q => [q.id, q])); for (const q of old?.people || []) { const m = both.get(q.id); if (!m || q.changed > m.changed) both.set(q.id, q); }
    const { spareKey, ...rest } = x; void spareKey; const o = { ...rest, key, pub: p, sparePub: spare ? null : x.sparePub, people: [...both.values()], extra: [...new Set([...x.extra || [], ...old?.extra || []])], counter: Math.max(x.counter || 0, old?.counter || 0), merge: true };
    this.write(o); return this.state();
  }
  add(name) {
    name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40); if (!name) throw new Error('Type who this invite is for.'); const o = this.read(), key = this.key(o), id = crypto.randomBytes(8), at = this.d.now();
    o.people.push({ id: id.toString('hex'), name, at, off: false, changed: at }); E.makeCode(key, id, at); this.write(o); return { ...this.state(), made: id.toString('hex') };
  }
  // The same person always gets the same code, so it is made again instead of being kept
  message(id) { const o = this.read(), p = o.people.find(x => x.id === id); if (!p) throw new Error('That invite is gone.'); return `Here is your invite to Couchside.\n\n1. Download it: ${this.d.link}\n2. Open Settings, then More, and paste this whole message under "I have an invite".\n\n${E.makeCode(this.key(o), Buffer.from(p.id, 'hex'), p.at)}`; }
  turn(id, off) { const o = this.read(), p = o.people.find(x => x.id === id); if (!p) throw new Error('That invite is gone.'); this.key(o); p.off = !!off; p.changed = o.changed = Math.max(this.d.now(), (o.listed || 0) + 1); this.write(o); return this.state(); }
  // save(text) puts it in a file for the owner to publish. Nothing changes here when they cancel that.
  // A new list always has a higher number than any before it, also after an old backup came back
  async list(save, sure = false) {
    const o = this.read(), key = this.key(o), keys = [...new Set([...this.d.keys || [], o.pub, o.sparePub].filter(E.goodKey))], got = await E.ask(this.d.urls, keys, this.d.fetch), top = E.best(got)?.list;
    if (!top && !got[0]?.none && !sure) throw new Error('UNSEEN');
    const hash = p => E.hashOf(Buffer.from(p.id, 'hex'));
    if (top && (o.merge || top.counter > o.counter)) { const off = new Set(top.off); for (const p of o.people) if (off.delete(hash(p)) && !p.off && (p.changed || 0) <= top.issued) p.off = true; o.extra = [...new Set([...o.extra || [], ...off])]; }
    const now = this.d.now(); o.counter = Math.max(o.counter || 0, top?.counter || 0, minutes(now)) + 1; if (top || o.merge && sure) o.merge = false;
    const text = E.makeList(key, { counter: o.counter, issued: now, off: [...o.people.filter(p => p.off).map(hash), ...o.extra || []] }); if (!await save(text)) return this.state(); o.listed = Math.max(now, o.changed || 0); this.write(o); return { ...this.state(), saved: true };
  }
}
module.exports = { Owner, fresh, load, lock, unlock };
