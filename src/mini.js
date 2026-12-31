'use strict';
// The small floating player. The view that is playing moves into a little always-on-top window and back again,
// so nothing reloads, and a transparent layer above it holds the buttons.
const path = require('path'), fs = require('fs');
const { BrowserWindow, WebContentsView, ipcMain, screen, app } = require('electron'), { tell } = require('./core/clean');
const VIDEO = `(document.querySelector('.player > video')||document.querySelector('video.html5-main-video')||document.querySelector('video'))`;
// The full YouTube page is mostly not video, so stretch its player over everything while small
const FILL = `#movie_player{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;z-index:99999!important;background:#000}#movie_player .html5-video-container,#movie_player video{width:100%!important;height:100%!important;left:0!important;top:0!important;object-fit:contain!important}`;

class Mini {
  constructor({ win, origin, getStage, getYouTube, getMusic, emit, store }) {
    Object.assign(this, { win, origin, getStage, getYouTube, getMusic, emit, store }); this.view = null; this.music = false; // music: a song's video, only ever by its own button
    this.logFile = path.join(app.getPath('userData'), 'mini-player.log'); try { const l = fs.readFileSync(this.logFile, 'utf8').split('\n'); if (l.length > 400) fs.writeFileSync(this.logFile, l.slice(-300).join('\n')); } catch { /* only for troubleshooting */ } this.log('---- start');
    ipcMain.on('mini', (e, cmd, arg) => { if (e.sender === this.controls?.webContents) this.command(cmd, arg); else if (this.dot && !this.dot.isDestroyed() && e.sender === this.dot.webContents) this.dotCommand(cmd); });
    this.build();
  }
  log(...a) { try { fs.appendFileSync(this.logFile, `${new Date().toISOString()} ${app.getVersion()} ${a.map(tell).join(' ')}\n`); } catch { /* ignore */ } }
  build() {
    const s = this.store.data.mini || {};
    const w = this.box = new BrowserWindow({ width: s.width || 480, height: s.height || 270, minWidth: 320, minHeight: 180, show: false, frame: false, resizable: true, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, backgroundColor: '#000000', title: 'Couchside player' });
    w.setAlwaysOnTop(true, 'screen-saver');
    this.controls = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'mini-preload.js'), sandbox: true, contextIsolation: true, backgroundThrottling: false } });
    this.controls.setBackgroundColor('#00000000'); this.controls.webContents.loadURL(this.origin + '/mini.html');
    w.contentView.addChildView(this.controls);
    // The window always has the shape of the video. Only its width is remembered, and only after a resize done by hand: Windows rounds sizes on
    // scaled screens, and what it announces before a resize does not have the right shape yet, which used to leave black bars after a move
    this.ratio = 16 / 9; this.size = { width: Math.max(320, s.width || 480) }; this.shape(16 / 9); w.on('will-resize', () => { this.byHand = Date.now(); });
    w.on('resize', () => { if (Date.now() - (this.byHand || 0) < 1000 && !this.dragging) { this.byHand = Date.now(); this.setWidth(this.box.getBounds().width); } this.layout(); });
    w.on('close', e => { if (!this.quitting) { e.preventDefault(); this.command('close'); } });
  }
  layout() { const { width, height } = this.box.getContentBounds(), b = { x: 0, y: 0, width, height }; this.view?.setBounds(b); this.controls.setBounds(b); }
  setWidth(w) { this.size = { width: w, height: Math.round(w / this.ratio) }; }
  shape(ratio) { this.ratio = Math.max(1, Math.min(2.6, ratio)); this.setWidth(this.size.width); this.box.setMinimumSize(320, Math.round(320 / this.ratio)); this.box.setAspectRatio(this.ratio); }
  // Another video, or one with another shape: keeps the corner it sits in
  reshape(s) { if (!(s.w > 0 && s.h > 0) || this.dragging || Date.now() - (this.byHand || 0) < 1000) return; const want = Math.max(1, Math.min(2.6, s.w / s.h)); if (Math.abs(want - this.ratio) < 0.01) return; const b = this.box.getBounds(), a = screen.getDisplayMatching(b).workArea; this.shape(want); const { width, height } = this.size; this.box.setBounds({ x: b.x, y: b.y + b.height / 2 > a.y + a.height / 2 ? b.y + b.height - height : b.y, width, height }); this.layout(); }
  target() { return this.music ? this.getMusic() : this.getYouTube() || this.getStage(); }
  tell(x) { this.emit(this.music ? 'music-mini' : 'mini', { ...x, youtube: this.isYouTube }); }
  run(code) { if (!this.target()) return Promise.resolve(null); return this.target().webContents.executeJavaScript(`(()=>{const v=${VIDEO};${code}})()`, true).catch(e => { this.log('run failed', e.message); return null; }); }

  place() {
    const s = this.store.data.mini, { width, height } = this.size;
    const seen = s && screen.getAllDisplays().some(d => s.x + 60 < d.workArea.x + d.workArea.width && s.x + width - 60 > d.workArea.x && s.y >= d.workArea.y - 5 && s.y + 60 < d.workArea.y + d.workArea.height);
    if (seen) return this.box.setBounds({ x: s.x, y: s.y, width, height });
    const a = screen.getDisplayMatching(this.win.getNormalBounds()).workArea; this.box.setBounds({ x: a.x + a.width - width - 24, y: a.y + a.height - height - 24, width, height });
  }
  // stay: the person is browsing Couchside, so it keeps floating until they ask for it back
  async open(byHand, stay = false, music = false) {
    if (this.music && !music) this.close(); // a show or a video takes its place
    if (this.view && stay) { this.stay = true; return true; }
    if (this.view || this.opening) return false;
    this.opening = true; this.music = music; this.touched = 0;
    try {
      const state = await this.run('return v?{ready:v.readyState,paused:v.paused,w:v.videoWidth,h:v.videoHeight}:null');
      this.log('open', stay ? 'browse' : byHand ? 'button' : 'auto', JSON.stringify(state));
      if (!state || state.ready < 1 || (state.paused && (!byHand || stay) && !music) || this.view || this.music !== music || !this.target()) return false;
      if (!byHand && this.win.isFocused() && !this.win.isMinimized()) return false; // came straight back
      this.stay = stay; const play = !state.paused || byHand && !music && !!this.pressed?.();
      const view = this.view = this.target(); this.isYouTube = !music && view === this.getYouTube(); if (music) this.onMusic(view);
      if (state.w > 0 && state.h > 0) this.shape(state.w / state.h); this.box.contentView.addChildView(view, 0); this.place(); this.layout();
      if (this.isYouTube) this.css = await view.webContents.insertCSS(FILL).catch(() => null);
      this.tell({ on: true, stay }); this.onMove();
      this.box.showInactive(); this.box.setAlwaysOnTop(true, 'screen-saver');
      this.timer = setInterval(() => this.tick(), 400); this.tick();
      this.controls.webContents.send('state', { fresh: true, tip: Date.now() - (this.padAt || 0) < 6e5 }); if (play) this.keepPlaying(view);
      this.log('shown', JSON.stringify(this.box.getBounds()), 'visible', this.box.isVisible());
      return true;
    } catch (e) { this.log('open failed', e.stack); return false; } finally { this.opening = false; if (!this.view) this.music = false; }
  }
  // What was playing goes on playing. YouTube can stop a video that moves to another window, and the press that opened the small window can reach the video as well
  keepPlaying(view) {
    clearInterval(this.keep); const end = Date.now() + 2500; this.keep = setInterval(async () => { if (Date.now() > end || this.view !== view || this.touched || this.quitting) return clearInterval(this.keep); if (await this.run('if(v&&v.paused&&!v.ended){v.play().catch(()=>{});return true}return false')) this.log('played on'); }, 120);
  }
  async tick() { const s = await this.run('return v?{w:v.videoWidth,h:v.videoHeight,paused:v.paused,time:v.currentTime,duration:isFinite(v.duration)?v.duration:0}:{gone:true}'); if (!this.view || !s) return; if (s.gone) return; if (this.tiny) { if (this.dot && !this.dot.isDestroyed()) this.dot.webContents.send('state', s); return; } this.reshape(s); this.controls.webContents.send('state', s); }
  // Only the sound: the video goes away and a small round button stays on top, which brings it back
  async shrink() {
    if (!this.view || this.tiny) return false; this.stopDrag(); this.tiny = true; const D = 72, b = this.box.getBounds(), a = screen.getDisplayMatching(b).workArea;
    if (!this.dot || this.dot.isDestroyed()) {
      this.dot = new BrowserWindow({ width: D, height: D, show: false, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, title: 'Couchside sound', webPreferences: { preload: path.join(__dirname, 'mini-preload.js'), sandbox: true, contextIsolation: true } });
      this.dot.on('close', e => { if (!this.quitting) { e.preventDefault(); this.grow(); } }); await this.dot.loadURL(this.origin + '/mini-dot.html').catch(e => this.log('dot failed', e.message));
    }
    if (!this.view || !this.tiny || this.quitting) { this.tiny = false; return false; }
    const right = b.x + b.width / 2 > a.x + a.width / 2, low = b.y + b.height / 2 > a.y + a.height / 2; this.dot.setBounds({ x: right ? b.x + b.width - D : b.x, y: low ? b.y + b.height - D : b.y, width: D, height: D }); this.home = this.dot.getBounds();
    this.dot.setAlwaysOnTop(true, 'screen-saver'); this.dot.showInactive(); this.box.hide(); this.tick(); this.log('small'); return true;
  }
  grow() {
    if (!this.tiny) return; this.tiny = false; clearInterval(this.dotDrag); const d = this.dot.getBounds(); this.dot.hide(); if (!this.view) return;
    // Moved while it was small: the video opens where the button is
    if (Math.hypot(d.x - this.home.x, d.y - this.home.y) > 8) { const a = screen.getDisplayMatching(d).workArea, { width, height } = this.size, fit = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v))); this.box.setBounds({ x: fit(d.x + d.width / 2 > a.x + a.width / 2 ? d.x + d.width - width : d.x, a.x, a.x + a.width - width), y: fit(d.y + d.height / 2 > a.y + a.height / 2 ? d.y + d.height - height : d.y, a.y, a.y + a.height - height), width, height }); }
    this.layout(); this.box.showInactive(); this.box.setAlwaysOnTop(true, 'screen-saver'); this.controls.webContents.send('state', { fresh: true }); this.log('back');
  }
  padGone() { if (this.padOn) { this.byPad(false); this.emit('mini-gone'); } }
  hideDot() { this.tiny = false; clearInterval(this.dotDrag); if (this.dot && !this.dot.isDestroyed()) this.dot.hide(); }
  dotCommand(cmd) {
    if (cmd === 'back') this.grow(); else if (cmd === 'drop') clearInterval(this.dotDrag);
    else if (cmd === 'drag') { const c = screen.getCursorScreenPoint(), b = this.dot.getBounds(); clearInterval(this.dotDrag); this.dotDrag = setInterval(() => { const n = screen.getCursorScreenPoint(); this.dot.setBounds({ x: b.x + n.x - c.x, y: b.y + n.y - c.y, width: b.width, height: b.height }); }, 12); }
  }
  // The controller hops here and back. Couchside stays in front, so it is still Couchside that hears the controller
  byPad(on) { if (on && !this.view) return false; if (on && this.tiny) this.grow(); if (this.padOn === on) return on; this.padOn = on; this.controls.webContents.send('state', { pad: on }); return on; }
  // Puts the video back in the main window
  close() {
    if (!this.view) return;
    clearInterval(this.timer); this.stopDrag();
    const v = this.view, b = this.box.getBounds(); this.view = null; this.stay = false;
    this.store.data.mini = { x: b.x, y: b.y, ...this.size }; this.store.soon();
    if (!v.webContents.isDestroyed()) {
      this.win.contentView.addChildView(v); if (this.css) { v.webContents.removeInsertedCSS(this.css).catch(() => { }); }
      if (this.music) this.onMusic(null); else this.onReturn(v);
    }
    this.css = null; this.padGone(); this.hideDot(); this.box.hide(); this.tell({ on: false }); this.music = false; this.onMove(); this.log('closed');
  }
  // The view is about to be destroyed
  forget(view) { if (this.view === view) { clearInterval(this.timer); this.stopDrag(); this.view = null; this.stay = false; this.css = null; this.box.contentView.removeChildView(view); this.padGone(); this.hideDot(); this.box.hide(); this.tell({ on: false, ended: true }); this.music = false; this.onMove(); return true; } return false; }
  stopDrag() { clearInterval(this.dragging); this.dragging = null; }
  command(cmd, arg) {
    if (cmd !== 'drag' && cmd !== 'drop') this.touched = Date.now();
    if (cmd === 'toggle') this.run('if(v)v.paused?v.play():v.pause()').then(() => this.tick());
    else if (cmd === 'skip' && Number.isFinite(arg)) this.run(`if(v)v.currentTime=Math.max(0,Math.min((v.duration||1e9)-1,v.currentTime+(${arg})))`).then(() => this.tick());
    else if (cmd === 'seek' && Number.isFinite(arg)) this.run(`if(v&&v.duration)v.currentTime=v.duration*${Math.min(0.999, Math.max(0, arg))}`).then(() => this.tick());
    else if (cmd === 'expand') { if (this.win.isMinimized()) this.win.restore(); this.win.show(); this.win.focus(); this.close(); }
    else if (cmd === 'close') { if (this.music) this.close(); else if (this.stay) this.onEnd(this.isYouTube); else this.run('if(v)v.pause()').then(() => this.close()); }
    else if (cmd === 'small') this.shrink();
    else if (cmd === 'drag') { const c = screen.getCursorScreenPoint(), b = this.box.getBounds(); this.stopDrag(); this.dragging = setInterval(() => { const n = screen.getCursorScreenPoint(); this.box.setBounds({ x: b.x + n.x - c.x, y: b.y + n.y - c.y, ...this.size }); }, 12); }
    else if (cmd === 'drop') this.stopDrag();
  }
  quit() { this.quitting = true; clearInterval(this.dotDrag); if (this.dot && !this.dot.isDestroyed()) this.dot.destroy(); this.box.destroy(); }
}
module.exports = { Mini };
