'use strict';
// YouTube on a TV without ads. The TV's own YouTube app shows them, so that app is never used. The video keeps playing in Couchside, out of sight, where ads are blocked,
// and its picture and sound go to the TV as they are played. Pausing stops both sides at once; a jump starts the stream again from the new spot, so nobody waits for what the TV had in store.
const path = require('path'), { BrowserWindow, ipcMain, session, screen } = require('electron'), { copyOnce } = require('./harden'), { SIZES, CHOICES, choose, lower, Frames, Stutter } = require('./core/tv-quality');
const MOST = 48e6, NO_BARS = '.ytp-chrome-top,.ytp-chrome-bottom,.ytp-gradient-top,.ytp-gradient-bottom,.ytp-pause-overlay,.ytp-pause-overlay-container,.ytp-watermark,.ytp-ce-element,.ytp-cards-teaser,.ytp-cards-button,.ytp-endscreen-content,.ytp-spinner,.ytp-bezel,.ytp-bezel-text-wrapper,.ytp-title,.cs-chapters{display:none!important}';
const V = `document.querySelector('#movie_player video')||document.querySelector('video')`, wait = ms => new Promise(r => setTimeout(r, ms));
// What was made of the video so far, for a TV that comes for it. It is made while it plays, so there is no end to it
class Live {
  constructor() { this.parts = []; this.size = 0; this.open = new Set(); this.whole = true; this.over = false; this.first = new Promise(r => { this.here = r; }); }
  push(b) { this.parts.push(b); this.size += b.length; this.here(); while (this.size > MOST) { this.size -= this.parts.shift().length; this.whole = false; } for (const r of this.open) if (r.writableLength > MOST) r.destroy(); else r.write(b); }
  serve(q, r, cors) { if (!this.whole || this.over) return r.writeHead(404, cors).end(); r.writeHead(200, { ...cors, 'content-type': 'video/webm', 'cache-control': 'no-store' }); if (q.method === 'HEAD') return r.end(); for (const b of this.parts) r.write(b); this.open.add(r); r.on('close', () => this.open.delete(r)); }
  end() { this.over = true; for (const r of this.open) r.end(); this.open.clear(); this.parts = []; }
}
// d: { yt: the YouTube view, caster, origin(), emit, lost(): the video or the TV is gone, usual(): the quality in Settings, note(): says something to the person }
class TubeCast {
  // A new stream begins with its own first piece: the tail of the one before is left out
  constructor(d) { this.d = d; this.on = false; this.live = null; this.now = null; this.floor = null; this.gear = null; this.eyes = new Stutter(); ipcMain.on('tv-part', (e, b) => { if (e.sender === this.rec?.webContents && b?.length) { const x = Buffer.from(b); if (!this.live || !this.live.size && this.live.whole && x.length > 3 && x.readUInt32BE(0) !== 0x1A45DFA3) return; this.live.push(x); this.frames?.push(x); } }); ipcMain.on('tv-trouble', (e, why) => { if (e.sender === this.rec?.webContents) this.fail?.(new Error(why)); }); }
  // The best first, on every PC. What the person chose counts before what Couchside thinks
  pick() { return choose({ now: this.now, gear: this.gear, usual: this.d.usual?.(), floor: this.floor }); }
  size() { return SIZES[this.pick().height]; }
  fit() { const s = this.size(), f = screen.getPrimaryDisplay().scaleFactor || 1; this.d.yt.casting = { width: Math.round(s.width / f), height: Math.round(s.height / f) }; this.d.yt.under(); }
  // Another size while it plays: the stream starts again from the same spot
  async again() { const mine = this.run; if (!this.on || !mine) return; this.fit(); if (this.paused) { this.stale = true; return this.tell(); } try { await wait(250); if (this.run === mine) await this.stream(mine); } catch (e) { if (this.run === mine && this.on) this.d.lost(e.message); } this.tell(); }
  async quality(q) { q = String(q); if (!CHOICES.includes(q)) throw new Error('This quality is not known.'); const was = this.pick().height; this.now = q; if (q === 'auto') this.floor = null; if (this.pick().height !== was) await this.again(); else this.tell(); }
  stutters() { const p = this.pick(), to = p.auto && lower(p.height); this.eyes.reset(); if (!to || !this.on || this.paused) return; this.floor = to; this.d.note?.(`The picture stuttered on the TV, so it is ${to}p now.`); this.again(); }
  tvSays(s) { if (this.on && !this.paused && this.eyes.tv(s.state)) this.stutters(); }
  async recorder() {
    if (this.rec && !this.rec.isDestroyed()) return this.rec; const ses = session.fromPartition('couchside-recorder');
    const r = this.rec = new BrowserWindow({ show: false, width: 200, height: 100, skipTaskbar: true, webPreferences: { session: ses, sandbox: true, contextIsolation: true, backgroundThrottling: false, preload: path.join(__dirname, 'recorder-preload.js') } }); await r.loadURL(this.d.origin() + '/recorder.html'); return r;
  }
  page(code) { const v = this.d.yt.view; return v ? v.webContents.executeJavaScript(`(()=>{const v=${V};${code}})()`, true).catch(() => null) : Promise.resolve(null); }
  // video: { id, title, channel, thumb }. The view is open and has that video
  async start(video) {
    this.halt(); const mine = this.run = {}; this.video = video; const { yt } = this.d, view = yt.view; this.gear = await this.page('try{return document.querySelector("#movie_player").getPreferredQuality()}catch{return null}'); if (this.run !== mine) throw new Error('stopped'); this.fit(); if (!this.css || this.cssOn !== view) { this.cssOn = view; this.css = await view.webContents.insertCSS(NO_BARS).catch(() => null); view.webContents.on('dom-ready', () => { if (yt.casting) view.webContents.insertCSS(NO_BARS).catch(() => { }); }); view.webContents.once('destroyed', () => { if (this.on && this.cssOn === view) this.d.lost(); }); }
    let ok = false; for (let i = 0; i < 100 && this.run === mine; i++) { const x = await this.page('return v?{r:v.readyState,t:v.currentTime,p:v.paused}:null'); if (x && x.r > 2 && x.t > 0) { ok = true; if (x.p) await this.page('v.play()'); break; } if (x?.p && i > 8) await this.page('v.play()'); await wait(200); } if (this.run !== mine) throw new Error('stopped'); if (!ok) throw new Error('The video did not start, so it could not go to the TV.');
    await this.stream(mine); this.on = true; this.paused = false; clearInterval(this.timer); this.timer = setInterval(() => this.tell(), 1000); this.tell();
  }
  // A fresh stream from the spot the video is at. One at a time: a second change waits for the first
  async stream(mine) { const before = this.busy; let done; this.busy = new Promise(r => { done = r; }); try { await before; if (this.run !== mine) throw new Error('stopped'); await this.make(mine); } finally { done(); } }
  async make(mine) {
    const { caster, yt } = this.d, r = await this.recorder(), s = this.size(), live = new Live(); this.live?.end(); this.live = live; this.frames = new Frames(); this.stale = false; const bad = new Promise((_, no) => { this.fail = no; }); bad.catch(() => { });
    copyOnce(yt.view.webContents, r.webContents); r.webContents.send('go', { id: yt.view.webContents.getMediaSourceId(r.webContents), width: s.width, height: s.height, bits: s.bits }); const got = await Promise.race([live.first.then(() => true), bad, wait(12000)]); if (this.run !== mine) throw new Error('stopped'); if (!got) throw new Error('Couchside could not record the video for the TV.');
    this.fail = () => { if (this.on) this.d.lost('The picture for the TV stopped.'); }; await caster.live(live, { title: this.video.title || 'YouTube', line: this.video.channel || '', poster: this.video.thumb }); this.eyes.reset();
  }
  async tell() {
    const mine = this.run, x = await this.page('return v?{t:v.currentTime,d:isFinite(v.duration)?v.duration:0,p:v.paused,e:v.ended,...(q=>({n:q.totalVideoFrames,x:q.droppedVideoFrames}))(v.getVideoPlaybackQuality())}:null'); if (!x || this.run !== mine || !this.on) return; const base = { youtube: true, video: this.video.id, device: this.d.caster.device?.name, time: x.t, duration: x.d, volume: this.d.caster.volume ?? 1, quality: this.pick().height, auto: this.pick().auto }; if (this.paused || x.p || x.e) this.eyes.pause(); else if (this.frames && !this.frames.lost && this.eyes.look({ out: this.frames.n, seen: x.n, dropped: x.x })) this.stutters();
    if (x.e) { if (!this.done) { this.done = Date.now(); } if (Date.now() - this.done > 4000) { this.halt(); this.d.emit({ ...base, state: 'IDLE', why: 'FINISHED' }); return; } } else this.done = 0; // the TV is a little behind
    this.d.emit({ ...base, state: this.paused || x.p && !x.e ? 'PAUSED' : 'PLAYING' });
  }
  async command(what, n) {
    const { caster } = this.d, r = this.rec?.webContents; if (what === 'volume') return caster.command('volume', n); if (!this.on) return; if (what === 'quality') return this.quality(n);
    if (what === 'pause') { this.paused = true; r?.send('pause'); caster.command('pause'); await this.page('v.pause()'); return this.tell(); }
    if (what === 'play') { this.paused = false; await this.page('return v.play()'); if (this.stale) return this.again(); r?.send('resume'); caster.command('play'); return this.tell(); }
    if (what === 'seek') { const mine = this.run, t = Math.max(0, Number(n) || 0); await this.page(`v.currentTime=${t};${this.paused ? 'v.play();' : ''}`); this.paused = false; clearTimeout(this.jump); this.jump = setTimeout(async () => { if (this.run !== mine) return; try { await wait(350); await this.stream(mine); } catch (e) { if (this.run === mine && this.on) this.d.lost(e.message); } }, 350); return this.tell(); }
  }
  halt() { this.on = false; this.run = null; this.done = 0; clearInterval(this.timer); clearTimeout(this.jump); this.live?.end(); this.live = null; this.fail = null; if (this.rec && !this.rec.isDestroyed()) this.rec.webContents.send('end'); }
  stop() { this.halt(); this.now = this.floor = this.gear = null; this.css = null; this.d.yt.casting = null; const r = this.rec; this.rec = null; if (r && !r.isDestroyed()) r.destroy(); }
}
module.exports = { TubeCast, Live };
