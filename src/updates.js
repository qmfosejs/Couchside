'use strict';
// Looks at the GitHub releases page for a newer Couchside. Nothing is downloaded or run until the person presses Update.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { app } = require('electron');
const REPO = require('../package.json').updates;
const parts = v => (/(\d+)\.(\d+)(?:\.(\d+))?/.exec(v) || []).slice(1).map(n => Number(n || 0));
const newer = (a, b) => { const x = parts(a), y = parts(b); if (!x.length) return false; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const text = md => String(md || '').replace(/\r/g, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`#>]/g, '').trim().slice(0, 900);

const mark = j => j && !j.draft && j.prerelease && /^dev-v\d/.test(j.tag_name);
const read = (j, mine) => mark(j) && newer(j.tag_name, mine) ? pack(j) : null;
// The version right before this one, for going back when something is wrong with the new one
const before = (list, mine) => (Array.isArray(list) ? list : []).filter(j => mark(j) && newer(mine, j.tag_name)).sort((a, b) => newer(a.tag_name, b.tag_name) ? -1 : 1).map(pack).find(x => x?.digest) || null;
function pack(j) {
  const a = (j.assets || []).find(x => /^Couchside-Dev-Setup.*\.exe$/i.test(x.name)); if (!a || a.size > 600e6) return null;
  if (!a.browser_download_url.toLowerCase().startsWith(`https://github.com/${REPO}/releases/download/`.toLowerCase())) return null;
  return { version: parts(j.tag_name).join('.').replace(/\.0$/, ''), notes: text(j.body), size: a.size, url: a.browser_download_url, digest: /^sha256:([0-9a-f]{64})$/i.exec(a.digest || '')?.[1].toLowerCase() || null };
}
let found = null, last = null, tag = null; // tag: GitHub's mark for the last answer, so an unchanged page costs next to nothing
async function check() {
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`, { headers: { accept: 'application/vnd.github+json', ...(tag && { 'if-none-match': tag }) }, cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (r.status === 304) return found; if (r.status === 404) return found = null; // nothing published yet
  if (!r.ok) throw new Error('Couchside could not check for updates. Try again later.');
  found = (await r.json()).filter(mark).sort((a, b) => newer(a.tag_name, b.tag_name) ? -1 : 1).map(j => read(j, app.getVersion())).find(Boolean) || null; tag = r.headers.get('etag'); return found;
}
async function older() {
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`, { headers: { accept: 'application/vnd.github+json' }, cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('Couchside could not look up the version before this one. Try again later.'); return last = before(await r.json(), app.getVersion());
}
async function install(onProgress, back = false) {
  const u = back ? last : found; if (!u) throw new Error('There is no update to install.');
  if (!u.digest) throw new Error('GitHub did not give a checksum for this update, so it was not installed.');
  const dir = path.join(app.getPath('temp'), 'couchside-dev-update'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'Couchside-Dev-Setup.exe'), hash = crypto.createHash('sha256'), out = fs.createWriteStream(file); let got = 0, shown = -1;
  try {
    const r = await fetch(u.url, { signal: AbortSignal.timeout(30 * 60e3) }); if (!r.ok) throw new Error();
    for await (const chunk of r.body) { const b = Buffer.from(chunk); got += b.length; if (got > u.size) throw new Error(); hash.update(b); if (!out.write(b)) await new Promise(ok => out.once('drain', ok)); const p = Math.floor(got / u.size * 100); if (p !== shown) onProgress(shown = p); }
    await new Promise((ok, no) => out.end(e => e ? no(e) : ok()));
  } catch { out.destroy(); fs.rmSync(dir, { recursive: true, force: true }); throw new Error('The download did not finish. Check your internet connection and try again.'); }
  if (got !== u.size || hash.digest('hex') !== u.digest) { fs.rmSync(dir, { recursive: true, force: true }); throw new Error('The downloaded update did not match the original, so it was not installed. Try again.'); }
  await new Promise((ok, no) => { const c = require('child_process').spawn(file, ['/S'], { detached: true, stdio: 'ignore' }); c.once('error', () => no(new Error('Windows would not open the update.'))); c.once('spawn', () => { c.unref(); ok(); }); });
}
module.exports = { check, older, install, read, before, newer, REPO };
