'use strict';
// The small floating player. The view that is playing moves into a little always-on-top window and back again,
// so nothing reloads, and a transparent layer above it holds the buttons.
const path = require('path'), fs = require('fs');
const { BrowserWindow, WebContentsView, ipcMain, screen, app } = require('electron');
const VIDEO = `(document.querySelector('.player > video')||document.querySelector('video.html5-main-video')||document.querySelector('video'))`;
// The full YouTube page is mostly not video, so stretch its player over everything while small
const FILL = `#movie_player{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;z-index:99999!important;background:#000}#movie_player .html5-video-container,#movie_player video{width:100%!important;height:100%!important;left:0!important;top:0!important;object-fit:contain!important}`;

class Mini {
  constructor({ win, origin, getStage, getYouTube, emit, store }) {
    Object.assign(this, { win, origin, getStage, getYouTube, emit, store }); this.view = null;
    this.logFile = path.join(app.getPath('userData'), 'mini-player.log'); try { fs.writeFileSync(this.logFile, ''); } catch { /* only for troubleshooting */ }
    ipcMain.on('mini', (e, cmd, arg) => { if (e.sender === this.controls?.webContents) this.command(cmd, arg); });
    this.build();
  }
  log(...a) { try { fs.appendFileSync(this.logFile, `${new Date().toISOString()} ${app.getVersion()} ${a.join(' ')}\n`); } catch { /* ignore */ } }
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
  target() { return this.getYouTube() || this.getStage(); }
  run(code) { if (!this.target()) return Promise.resolve(null); return this.target().webContents.executeJavaScript(`(()=>{const v=${VIDEO};${code}})()`, true).catch(e => { this.log('run failed', e.message); return null; }); }

  place() {
    const s = this.store.data.mini, { width, height } = this.size;
    const seen = s && screen.getAllDisplays().some(d => s.x + 60 < d.workArea.x + d.workArea.width && s.x + width - 60 > d.workArea.x && s.y >= d.workArea.y - 5 && s.y + 60 < d.workArea.y + d.workArea.height);
    if (seen) return this.box.setBounds({ x: s.x, y: s.y, width, height });
    const a = screen.getDisplayMatching(this.win.getNormalBounds()).workArea; this.box.setBounds({ x: a.x + a.width - width - 24, y: a.y + a.height - height - 24, width, height });
  }
  // stay: the person is browsing Couchside, so it keeps floating until they ask for it back
  async open(byHand, stay = false) {
    if (this.view && stay) { this.stay = true; return true; }
    if (this.view || this.opening) return false;
    this.opening = true;
    try {
      const state = await this.run('return v?{ready:v.readyState,paused:v.paused,w:v.videoWidth,h:v.videoHeight}:null');
      this.log('open', stay ? 'browse' : byHand ? 'button' : 'auto', JSON.stringify(state));
      if (!state || state.ready < 1 || (state.paused && (!byHand || stay)) || this.view) return false;
      if (!byHand && this.win.isFocused() && !this.win.isMinimized()) return false; // came straight back
      this.stay = stay;
      const view = this.view = this.target(); this.isYouTube = view === this.getYouTube();
      if (state.w > 0 && state.h > 0) this.shape(state.w / state.h); this.box.contentView.addChildView(view, 0); this.place(); this.layout();
      if (this.isYouTube) this.css = await view.webContents.insertCSS(FILL).catch(() => null);
      this.emit('mini', { on: true, youtube: this.isYouTube, stay }); this.onMove();
      this.box.showInactive(); this.box.setAlwaysOnTop(true, 'screen-saver');
      this.timer = setInterval(() => this.tick(), 400); this.tick();
      this.controls.webContents.send('state', { fresh: true });
      this.log('shown', JSON.stringify(this.box.getBounds()), 'visible', this.box.isVisible());
      return true;
    } catch (e) { this.log('open failed', e.stack); return false; } finally { this.opening = false; }
  }
  async tick() { const s = await this.run('return v?{w:v.videoWidth,h:v.videoHeight,paused:v.paused,time:v.currentTime,duration:isFinite(v.duration)?v.duration:0}:{gone:true}'); if (!this.view || !s) return; if (s.gone) return; this.reshape(s); this.controls.webContents.send('state', s); }
  // Puts the video back in the main window
  close() {
    if (!this.view) return;
    clearInterval(this.timer); this.stopDrag();
    const v = this.view, b = this.box.getBounds(); this.view = null; this.stay = false;
    this.store.data.mini = { x: b.x, y: b.y, ...this.size }; this.store.soon();
    if (!v.webContents.isDestroyed()) {
      this.win.contentView.addChildView(v); if (this.css) { v.webContents.removeInsertedCSS(this.css).catch(() => { }); }
      this.onReturn(v);
    }
    this.css = null; this.box.hide(); this.emit('mini', { on: false, youtube: this.isYouTube }); this.onMove(); this.log('closed');
  }
  // The view is about to be destroyed
  forget(view) { if (this.view === view) { clearInterval(this.timer); this.stopDrag(); this.view = null; this.stay = false; this.css = null; this.box.contentView.removeChildView(view); this.box.hide(); this.emit('mini', { on: false, youtube: this.isYouTube, ended: true }); this.onMove(); return true; } return false; }
  stopDrag() { clearInterval(this.dragging); this.dragging = null; }
  command(cmd, arg) {
    if (cmd === 'toggle') this.run('if(v)v.paused?v.play():v.pause()').then(() => this.tick());
    else if (cmd === 'skip' && Number.isFinite(arg)) this.run(`if(v)v.currentTime=Math.max(0,Math.min((v.duration||1e9)-1,v.currentTime+(${arg})))`).then(() => this.tick());
    else if (cmd === 'seek' && Number.isFinite(arg)) this.run(`if(v&&v.duration)v.currentTime=v.duration*${Math.min(0.999, Math.max(0, arg))}`).then(() => this.tick());
    else if (cmd === 'expand') { if (this.win.isMinimized()) this.win.restore(); this.win.show(); this.win.focus(); this.close(); }
    else if (cmd === 'close') { if (this.stay) this.onEnd(this.isYouTube); else this.run('if(v)v.pause()').then(() => this.close()); }
    else if (cmd === 'drag') { const c = screen.getCursorScreenPoint(), b = this.box.getBounds(); this.stopDrag(); this.dragging = setInterval(() => { const n = screen.getCursorScreenPoint(); this.box.setBounds({ x: b.x + n.x - c.x, y: b.y + n.y - c.y, ...this.size }); }, 12); }
    else if (cmd === 'drop') this.stopDrag();
  }
  quit() { this.quitting = true; this.box.destroy(); }
}
module.exports = { Mini };
