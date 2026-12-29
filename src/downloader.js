'use strict';
// Fetches saved episodes and movies: one at a time, over https only, in pieces that go on after a break. Runs in the app itself, never in a page.
const fs = require('fs'), fsp = fs.promises, path = require('path'), crypto = require('crypto'), dns = require('dns'), https = require('https'), http = require('http');
const D = require('./core/downloads'), { inside, hostOf } = require('./core/safe');
const sha = (...l) => { const h = crypto.createHash('sha256'); for (const x of l) h.update(x); return h.digest('hex'); }, id = () => crypto.randomBytes(9).toString('hex'), sleep = (ms, s) => new Promise(ok => { const t = setTimeout(ok, ms); s?.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
const lookup = (host, ask = dns.promises.lookup) => ask(host, { all: true, verbatim: true });
class Stopped extends Error { }
// One request. Every step of a link is checked before and after its name is looked up, and the connection goes to the address that was checked
async function open(url, { headers = {}, range = null, signal, home = false, ask, agent = {}, wait = 30000 } = {}) {
  let own = { ...headers }, from = null;
  for (let hop = 0; hop < 7; hop++) {
    const u = D.mayUse(url, { home }), host = u.hostname.replace(/^\[|\]$/g, ''), at = D.mayReach(await lookup(host, ask), url, { home }); if (signal?.aborted) throw new Stopped();
    // What an add-on wants sent along is for its own address only
    if (from && from !== u.origin) own = Object.fromEntries(Object.entries(own).filter(([k]) => /^(user-agent|accept)$/i.test(k))); from = u.origin;
    const res = await new Promise((ok, no) => {
      const q = (u.protocol === 'https:' ? https : http).request(u, { agent: false, ...agent, method: 'GET', signal, headers: { 'user-agent': 'Couchside', accept: '*/*', 'accept-encoding': 'identity', ...own, ...(range && { range }) }, lookup: (_h, o, cb) => o?.all ? cb(null, [{ address: at.address, family: at.family }]) : cb(null, at.address, at.family) }, ok);
      q.setTimeout(wait, () => q.destroy(new Error('slow'))); q.on('error', e => no(signal?.aborted ? new Stopped() : e)); q.end();
    });
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.destroy(); url = new URL(res.headers.location, u).href; if (home && !inside(hostOf(url))) home = false; continue; }
    return { res, home };
  } throw new Error('Too many steps');
}
const body = async (res, most) => { const l = []; let n = 0; for await (const c of res) { l.push(c); n += c.length; if (n >= most) break; } res.destroy(); return Buffer.concat(l).subarray(0, most); };
const total = r => { const m = /\/(\d+)$/.exec(r.headers['content-range'] || ''); return m ? Number(m[1]) : r.statusCode === 200 ? Number(r.headers['content-length']) || 0 : 0; };
const mark = r => { const e = r.headers.etag; return { etag: e && !/^W\//.test(e) ? sha(e).slice(0, 24) : null, on: r.headers['last-modified'] || null }; };

class Downloader {
  // find(profile, item, video): the copies, best first. subs(item, video, about): texts of English subtitles. test(id): opens the finished file once, in the app's own player part
  // help: is Stremio's converter on this PC?
  constructor({ dir, find, subs, test, caps, emit, help = () => false, awake = () => { }, free, ask, agent, pace = 1 }) {
    Object.assign(this, { dir, find, subs, test, caps, emit, help, awake, ask, agent, pace }); this.free = free || (async () => { const s = await fsp.statfs(this.dir); return Number(s.bavail) * Number(s.bsize); });
    fs.mkdirSync(dir, { recursive: true }); this.list = new D.List(path.join(dir, 'downloads.json')); this.key = crypto.randomBytes(18).toString('base64url'); this.now = null; this.stopped = false; this.sweep();
  }
  part(e) { return path.join(this.dir, `${e.id}.part`); }
  file(b) { return path.join(this.dir, `${b.name}`); }
  save() { try { this.list.save(); } catch { /* the next change writes it again */ } }
  tell() { clearTimeout(this.told); this.told = setTimeout(() => this.emit(), 250); }
  // After a crash: what was busy waits in line again, and files that belong to nothing go
  sweep() {
    if (this.list.newer) return; const keep = new Set(['downloads.json', 'downloads.json.bak']); for (const { e } of this.list.all()) { if (['downloading', 'verifying'].includes(e.state)) e.state = 'waiting'; if (e.state !== 'ready') keep.add(`${e.id}.part`); } for (const b of Object.values(this.list.data.blobs)) { keep.add(b.name); for (const s of b.subs || []) keep.add(s.name); }
    for (const f of fs.readdirSync(this.dir)) if (/^[0-9a-f]{18}(\.[\w-]+)+$/.test(f) && !keep.has(f)) fs.rmSync(path.join(this.dir, f), { force: true });
    for (const { e } of this.list.all()) if (e.state === 'ready' && !this.there(e)) { e.state = 'missing'; }
    this.save();
  }
  there(e) { const b = this.list.data.blobs[e.blob]; try { return !!b && fs.statSync(this.file(b)).size === b.size; } catch { return false; } }
  add(profile, item, videos, quality) {
    const now = this.list.of(profile), out = []; if (this.list.newer) throw new Error('This list was made by a newer Couchside. Update to use it.');
    for (const v of videos?.length ? videos.slice(0, 200) : [null]) { const i = D.keepItem(item), x = D.keepVideo(v), had = this.list.has(profile, i.ref, x?.id); if (had) { if (['failed', 'missing', 'paused', 'full'].includes(had.state)) this.resume(had.id); out.push(had.id); continue; } const e = { id: id(), item: i, video: x, state: 'waiting', at: Date.now(), most: [1080, 2160, 0].includes(quality) ? quality : this.list.prefs(profile).quality }; now.push(e); out.push(e.id); }
    this.save(); this.tell(); this.next(); return out;
  }
  // Shared by everybody who has it, so only the last one really deletes the file
  remove(entryId) { const x = this.list.find(entryId); if (!x) return; if (this.now?.e.id === entryId) this.now.stop.abort(); fs.rm(this.part(x.e), { force: true }, () => { }); const b = this.list.remove(entryId); if (b) this.erase(b); this.tell(); this.next(); }
  erase(b, tries = 0) { fs.rm(this.file(b), { force: true }, e => { if (e && tries < 20) setTimeout(() => this.erase(b, tries + 1), 3000).unref?.(); }); for (const s of b.subs || []) fs.rm(path.join(this.dir, s.name), { force: true }, () => { }); }
  pause(entryId) { const x = this.list.find(entryId); if (!x || ['ready', 'missing'].includes(x.e.state)) return; x.e.state = 'paused'; x.e.why = null; if (this.now?.e.id === entryId) this.now.stop.abort(); this.save(); this.tell(); this.next(); }
  resume(entryId) { const x = this.list.find(entryId); if (!x || x.e.state === 'ready' && this.there(x.e)) return; if (x.e.state === 'missing' || x.e.state === 'ready') { const b = this.list.data.blobs[x.e.blob]; x.e.blob = null; if (b && !this.list.users(b.id).length) { delete this.list.data.blobs[b.id]; this.erase(b); } } x.e.state = 'waiting'; x.e.why = null; x.e.tries = 0; this.save(); this.tell(); this.next(); }
  view(l) { return l.map(e => D.show(e, this.list.data.blobs[e.blob], this.now?.e === e ? this.now : null)); }
  used() { return Object.values(this.list.data.blobs).reduce((n, b) => n + b.size, 0); }
  close() { this.stopped = true; this.now?.stop.abort(); clearTimeout(this.told); clearTimeout(this.again); this.save(); }
  // ---- one after the other ----
  async next() {
    if (this.now || this.stopped || this.list.newer) return; const x = this.list.all().filter(x => x.e.state === 'waiting').sort((a, b) => a.e.at - b.e.at)[0]; if (!x) return this.awake(false);
    const e = x.e, job = this.now = { e, profile: x.profile, stop: new AbortController(), got: 0, speed: 0 }; e.state = 'downloading'; e.why = null; this.awake(true); this.save(); this.tell();
    try { await this.fetch(job); }
    catch (err) {
      if (e.state === 'downloading' || e.state === 'verifying') { const stop = err instanceof Stopped || job.stop.signal.aborted; e.state = stop ? 'waiting' : err.state || 'failed'; if (!stop) e.why = err instanceof D.Refused ? 'private' : err.why || 'broke'; if (e.state === 'failed') fs.rm(this.part(e), { force: true }, () => { }); }
    } finally { this.now = null; this.save(); this.tell(); }
    if (e.state === 'full' || e.state === 'offline') { clearTimeout(this.again); this.again = setTimeout(() => { for (const { e } of this.list.all()) if (['full', 'offline'].includes(e.state)) e.state = 'waiting'; this.next(); }, 60e3 * this.pace); this.again.unref?.(); }
    if (!this.stopped) setImmediate(() => this.next());
  }
  halt(state, why) { return Object.assign(new Error(why), { state, why }); }
  async space(left) { if (!D.room(await this.free(), left)) throw this.halt('full', 'full'); }
  // Asks again when a service is busy or the connection drops, a little later every time and never in a tight loop
  async patient(job, f) {
    for (let n = 0; ; n++) {
      try { return await f(); } catch (e) {
        if (e instanceof Stopped || job.stop.signal.aborted) throw new Stopped(); if (e instanceof D.Refused || e.state || e.fresh) throw e; if (n >= 8) throw this.halt('offline', 'offline');
        job.speed = 0; this.tell(); await sleep(D.waitFor(e.after, n) * this.pace, job.stop.signal); if (job.stop.signal.aborted) throw new Stopped();
      }
    }
  }
  async ask1(s, range, job, home) {
    const { res } = await open(s.url, { headers: s.headers || {}, range, signal: job.stop.signal, home, ask: this.ask, agent: this.agent }), c = res.statusCode; if (c === 200 || c === 206) return res; res.destroy();
    if (c === 416) return null; if ([429, 502, 503, 504].includes(c)) throw Object.assign(new Error('busy'), { after: res.headers['retry-after'] }); throw Object.assign(new Error('gone'), { fresh: true }); // the link ran out: another one is asked for
  }
  async fetch(job) {
    const { e, profile } = job, tried = new Map(); let fresh = 0;
    for (; ;) {
      const found = await this.patient(job, () => this.find(profile, e.item, e.video)), l = D.choose(found.list, e.most).filter(s => (tried.get(D.copyKey(s)) || 0) < 3); if (!found.list.length && found.offline) throw this.halt('offline', 'offline');
      if (!l.length) { // Nothing plays by itself. Then a copy that Stremio's converter can handle, when it is there
        if (job.needs && !job.helped && this.help()) { job.helped = true; tried.clear(); continue; } if (tried.size) throw this.halt('failed', job.needs && !job.helped ? 'sound' : job.unfit && !job.other ? 'private' : 'broke'); throw new D.Refused('none'); }
      const s = l.find(s => D.copyKey(s) === e.copy) || l[0], k = D.copyKey(s); if (e.copy !== k) { e.copy = k; e.size = e.got = 0; e.mark = null; await fsp.rm(this.part(e), { force: true }); } e.resolution = s.resolution; e.original = found.original || null;
      try { return await this.one(job, s); } catch (err) {
        if (err instanceof Stopped || err.state || job.stop.signal.aborted) throw err; tried.set(k, (tried.get(k) || 0) + (err instanceof D.Refused || err.unfit ? 3 : 1)); if (err instanceof D.Refused || err.unfit) { job.unfit = true; e.copy = null; } else job.other = true; if (++fresh > 12) throw this.halt('failed', 'broke');
        if (err.fresh) await sleep(1500 * this.pace, job.stop.signal);
      }
    }
  }
  async one(job, s) {
    const { e } = job, home = inside(hostOf(s.url)), part = this.part(e), get = (range) => this.patient(job, () => this.ask1(s, range, job, home));
    // Is it the video, can this PC play it, and does somebody here have it already?
    const first = await get(`bytes=0-${D.SLICE * 4 - 1}`); if (!first) throw Object.assign(new Error('empty'), { unfit: true }); const pieces = first.statusCode === 206, size = total(first), was = mark(first), head = await body(first, D.SLICE * 4);
    const bad = () => { throw Object.assign(new Error('unfit'), { unfit: true }); }; if (!size || /mpegurl|text\/|json/i.test(first.headers['content-type'] || '') || head.toString('latin1', 0, 7) === '#EXTM3U') bad();
    if (s.bytes > 0 && Math.abs(size - s.bytes) > s.bytes * .1 || !s.bytes && s.size > 3e8 && size < s.size * .3) throw Object.assign(new Error('not ready'), { unfit: true }); // the short "not ready yet" clip that services send
    let info = D.look(head); if (info?.need && pieces) { const from = info.need.from, r = from < size && size - from < 80e6 ? await get(`bytes=${from}-${size - 1}`) : null; if (!r || r.statusCode !== 206) bad(); const tail = await body(r, size - from); info = D.look(Buffer.concat([Buffer.from([0, 0, 0, 16]), Buffer.from('ftypisom\0\0\0\0', 'latin1'), tail])); }
    const alone = D.plays(info, this.caps()); if (!alone && D.helped(info)) { job.needs = true; if (!job.helped) bad(); } else if (!alone) bad(); e.secs = Math.round(info.secs) || 0;
    const slice = async at => { const r = await get(`bytes=${at}-${at + D.SLICE - 1}`); if (!r || r.statusCode !== 206) return null; return body(r, D.SLICE); };
    if (pieces && size > D.SLICE * 8) { const mid = await slice(Math.floor(size / 2)), end = await slice(size - D.SLICE), print = mid && end && sha(String(size), head.subarray(0, D.SLICE), mid, end), old = print && Object.values(this.list.data.blobs).find(b => b.print === print); if (old && fs.existsSync(this.file(old))) { e.blob = old.id; e.state = 'ready'; e.size = size; e.got = size; e.copy = e.mark = null; await fsp.rm(part, { force: true }); return; } e.print = print || null; } else e.print = null;
    // From where it stopped, but only when it is certainly the same file
    let got = (await fsp.stat(part).catch(() => null))?.size || 0; const m = e.mark || {}; if (got && (e.size !== size || got > size || !pieces || m.etag && was.etag && m.etag !== was.etag || !(m.etag && was.etag) && m.on && was.on && m.on !== was.on)) got = 0;
    if (got) { const n = Math.min(got, 65536), h = await fsp.open(part, 'r'), have = Buffer.alloc(n); try { await h.read(have, 0, n, got - n); } finally { await h.close(); } const r = await get(`bytes=${got - n}-${got - 1}`), there = r?.statusCode === 206 ? await body(r, n) : null; if (!there?.equals(have)) got = 0; }
    if (!got) await fsp.rm(part, { force: true }); e.size = size; e.got = got; e.mark = was; job.got = got; this.save(); await this.space(size - got);
    await this.patient(job, async () => { // every try goes on from what is really on the disk
      got = (await fsp.stat(part).catch(() => null))?.size || 0; if (got >= size) return; const r = await this.ask1(s, pieces ? `bytes=${got}-` : null, job, home); if (!r) throw Object.assign(new Error('range'), { fresh: true });
      if (got && (r.statusCode !== 206 || !String(r.headers['content-range']).startsWith(`bytes ${got}-`))) { r.destroy(); await fsp.rm(part, { force: true }); throw new Error('again'); } if (total(r) !== size) { r.destroy(); throw Object.assign(new Error('other file'), { fresh: true }); }
      await this.pour(job, r, part, got, size); got = (await fsp.stat(part)).size; if (got < size) throw new Error('dropped');
    });
    await this.finish(job, s, part, size, info, !alone);
  }
  async pour(job, res, part, got, size) {
    const h = await fsp.open(part, got ? 'r+' : 'w'); let at = got, since = Date.now(), n = 0, checked = Date.now(); job.got = at;
    try {
      for await (const c of res) { if (job.stop.signal.aborted) throw new Stopped(); if (at + c.length > size) throw Object.assign(new Error('too long'), { fresh: true }); await h.write(c, 0, c.length, at); at += c.length; n += c.length; job.got = job.e.got = at; const now = Date.now(); if (now - since > 1000) { const v = n / (now - since) * 1000; job.speed = job.speed ? job.speed * .7 + v * .3 : v; n = 0; since = now; this.tell(); } if (now - checked > 5000) { checked = now; await this.space(size - at); this.save(); } }
    } catch (e) { if (job.stop.signal.aborted) throw new Stopped(); if (e.code === 'ENOSPC') throw this.halt('full', 'full'); throw e; } finally { res.destroy(); await h.sync().catch(() => { }); await h.close(); }
  }
  async finish(job, s, part, size, info, help = false) {
    const { e } = job; e.state = 'verifying'; job.speed = 0; this.save(); this.tell(); if ((await fsp.stat(part)).size !== size) throw new Error('size');
    const h = await fsp.open(part, 'r'), rd = async at => { const b = Buffer.alloc(Math.min(D.SLICE, size)); await h.read(b, 0, b.length, at); return b; }; let print; try { print = sha(String(size), await rd(0), await rd(Math.floor(size / 2)), await rd(Math.max(0, size - D.SLICE))); } finally { await h.close(); }
    if (e.print && print !== e.print) { await fsp.rm(part, { force: true }); throw Object.assign(new Error('changed'), { fresh: true }); }
    const b = { id: id(), size, print, secs: e.secs, kind: info.kind, subs: [], ...(help && { help }) }; b.name = `${b.id}.${info.kind === 'mkv' ? 'mkv' : 'mp4'}`;
    for (const [n, t] of (await Promise.resolve(this.subs(e.item, e.video, { file: s.file, hash: s.hash, size })).catch(() => [])).slice(0, 3).entries()) { const name = `${b.id}.en${n + 1}.sub`; await fsp.writeFile(path.join(this.dir, name), t.slice(0, 5e6)).then(() => b.subs.push({ name, lang: 'eng' }), () => { }); }
    if (job.stop.signal.aborted) throw new Stopped(); await fsp.rename(part, this.file(b)); this.list.data.blobs[b.id] = b; e.blob = b.id; this.save();
    const ok = await this.test(this.url(b), b).catch(() => false); if (!ok) { delete this.list.data.blobs[b.id]; e.blob = null; this.erase(b); throw Object.assign(new Error('does not open'), { unfit: true }); }
    e.state = 'ready'; e.got = size; e.copy = e.mark = e.print = null; this.save();
  }
  // ---- playing ----
  url(b, sub) { return `/saved/${this.key}/${b.id}${sub ? `/s${sub}` : `/${b.kind === 'mkv' ? 'video.mkv' : 'video.mp4'}`}`; }
  ready(e) { if (e?.state !== 'ready') return null; if (this.there(e)) return this.list.data.blobs[e.blob]; e.state = 'missing'; this.save(); this.tell(); return null; }
  // Answers the app's own player, in pieces. Only for this run of the app, by a secret name
  serve(req, res, pathname) {
    const m = /^\/saved\/([\w-]+)\/([0-9a-f]{18})\/(s(\d)|video\.(mkv|mp4))$/.exec(pathname), key = Buffer.from(m?.[1] || ''), own = Buffer.from(this.key), b = m && key.length === own.length && crypto.timingSafeEqual(key, own) && this.list.data.blobs[m[2]]; if (!b) return res.writeHead(404).end();
    const sub = m[4] && b.subs[m[4] - 1], file = m[4] ? sub && path.join(this.dir, sub.name) : this.file(b); if (!file) return res.writeHead(404).end();
    fs.stat(file, (err, st) => {
      if (err) return res.writeHead(404).end(); const base = { 'content-type': m[4] ? 'text/plain; charset=utf-8' : b.kind === 'mkv' ? 'video/x-matroska' : 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin' }, r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''); let from = 0, to = st.size - 1, code = 200;
      if (r && (r[1] || r[2])) { from = r[1] ? Number(r[1]) : Math.max(0, st.size - Number(r[2])); to = r[1] && r[2] ? Math.min(Number(r[2]), to) : to; if (from > to || from >= st.size) return res.writeHead(416, { ...base, 'content-range': `bytes */${st.size}` }).end(); code = 206; base['content-range'] = `bytes ${from}-${to}/${st.size}`; }
      res.writeHead(code, { ...base, 'content-length': Math.max(0, to - from + 1) }); if (req.method === 'HEAD' || !st.size) return res.end(); const f = fs.createReadStream(file, { start: from, end: to }); f.on('error', () => res.destroy()); res.on('close', () => f.destroy()); f.pipe(res);
    });
  }
}
module.exports = { Downloader, open, Stopped };
