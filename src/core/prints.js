'use strict';
// The finished prints, kept on disk so each poster is pressed once, and the artwork they are made from.
const fs = require('fs'), path = require('path'), { createHash } = require('crypto');
const HOSTS = /(^|\.)(metahub\.space|strem\.io|strem\.fun|tmdb\.org|themoviedb\.org|media-imdb\.com|media-amazon\.com|ssl-images-amazon\.com|kitsu\.(io|app)|kitsu-users\.b-cdn\.net|myanimelist\.net|fanart\.tv|thetvdb\.com|tvmaze\.com|ratingposterdb\.com|anilist\.co)$/i, HEAD = 'CSP1';
class Prints {
  constructor(dir, { get = fetch, most = 1500, hosts = HOSTS } = {}) { this.dir = dir; this.get = get; this.most = most; this.hosts = hosts; this.n = 0; try { fs.mkdirSync(dir, { recursive: true }); } catch { /* prints are then made each time */ } }
  file(key) { return path.join(this.dir, createHash('sha256').update(String(key)).digest('hex').slice(0, 32) + '.print'); }
  async load(key) { try { const f = this.file(key), b = await fs.promises.readFile(f); if (b.subarray(0, 4).toString() !== HEAD) return null; const n = b.readUInt16LE(4), inks = JSON.parse(b.subarray(6, 6 + n)); fs.promises.utimes(f, new Date(), new Date()).catch(() => { }); return { inks, file: new Uint8Array(b.subarray(6 + n)) }; } catch { return null; } }
  async save(key, inks, file) {
    inks = (Array.isArray(inks) ? inks : []).filter(x => /^#[0-9a-f]{6}$/.test(x)).slice(0, 8); const body = Buffer.from(file || []); if (body.length < 500 || body.length > 6e5 || body.subarray(8, 12).toString() !== 'WEBP') return; const head = Buffer.from(JSON.stringify(inks)), pre = Buffer.alloc(6); pre.write(HEAD); pre.writeUInt16LE(head.length, 4); const f = this.file(key); await fs.promises.writeFile(f + '.tmp', Buffer.concat([pre, head, body])); await fs.promises.rename(f + '.tmp', f); if (++this.n % 60 === 1) this.tidy().catch(() => { });
  }
  async tidy() { const l = await Promise.all((await fs.promises.readdir(this.dir)).map(async n => ({ n, at: (await fs.promises.stat(path.join(this.dir, n))).mtimeMs }))); if (l.length > this.most) for (const x of l.sort((a, b) => a.at - b.at).slice(0, l.length - this.most + 200)) await fs.promises.unlink(path.join(this.dir, x.n)).catch(() => { }); }
  // Pictures only, and only from the places posters come from
  async art(url) {
    let u; try { u = new URL(url); } catch { return null; } if (u.protocol !== 'https:' || u.port || !this.hosts.test(u.hostname)) return null;
    const r = await this.get(u.href, { signal: AbortSignal.timeout(20000) }); if (!r.ok || !/^image\/(jpeg|png|webp|avif)/.test(r.headers.get('content-type') || '')) return null; const b = await r.arrayBuffer(); return b.byteLength > 1000 && b.byteLength < 8e6 ? new Uint8Array(b) : null;
  }
}
module.exports = { Prints };
