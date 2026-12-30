'use strict';
// A Twitch stream in Twitch's own player, with Twitch's own chat beside it. In full screen the chat becomes bubbles over the picture.
const path = require('path'), { WebContentsView, session, shell } = require('electron'), { protect } = require('./ublock'), { even } = require('./even'), { Chat, NAME, channelOf } = require('./core/twitch');
const BAR = 56, partition = id => session.fromPartition(`persist:twitch-${id}`), HOME = /^https:\/\/([\w-]+\.)*twitch\.tv\//;
class TwitchView {
  constructor(win, emit, chat) { this.win = win; this.emit = emit; this.view = null; this.talk = null; this.wide = 360; this.area = () => { const [width, height] = win.getContentSize(); return { y: 0, width, height }; }; let last = 0; this.chat = chat || new Chat(m => this.bubble(m)); this.bubble = m => { const n = Date.now(); if (!this.full || n - last < 700) return; last = n; this.view?.webContents.send('bubble', m); }; win.on('resize', () => this.layout()); }
  layout() { if (!this.view) return; const { y, width, height } = this.area(), top = this.full ? 0 : BAR, side = this.talk && this.side && !this.full ? Math.min(this.wide, Math.round(width * .5)) : 0; this.view.setBounds({ x: 0, y: y + top, width: width - side, height: Math.max(0, height - top) }); this.talk?.setVisible(!!side); if (side) this.talk.setBounds({ x: width - side, y: y + top, width: side, height: Math.max(0, height - top) }); }
  setFull(on) { on = !!on; if (!this.view || this.full === on) return; this.full = on; this.layout(); this.win.setFullScreen(on); this.emit('twitch-full', on); if (on && this.what.channel && this.bubbles !== false) this.chat.join(this.what.channel); else { this.chat.leave(); this.view.webContents.send('bubbles-off'); } }
  setSide(on) { this.side = !!on; if (this.side) this.openTalk(); this.layout(); }
  setWidth(px) { this.wide = Math.min(700, Math.max(280, Math.round(px) || 360)); this.layout(); }
  _make(ses, preload) {
    const v = new WebContentsView({ webPreferences: { session: ses, sandbox: true, contextIsolation: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required', ...(preload && { preload }) } }), wc = v.webContents; v.setBackgroundColor('#0e0b13');
    // Another channel opens here; anything outside Twitch goes to the web browser. Twitch's sign-in may open its own window
    wc.setWindowOpenHandler(({ url }) => { const c = HOME.test(url) && channelOf(url); if (c) this.emit('twitch-open', { login: c, name: c }); else if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    wc.on('will-navigate', e => { if (!HOME.test(e.url)) return e.preventDefault(); const c = channelOf(e.url); if (c) { e.preventDefault(); this.emit('twitch-open', { login: c, name: c }); } }); wc.on('before-input-event', (e, i) => { if (i.type !== 'keyDown') return; if (i.key === 'Escape') { e.preventDefault(); this.full ? this.setFull(false) : this.emit('twitch-back'); } if (i.key === 'F11') { e.preventDefault(); this.setFull(!this.full); } });
    this.win.contentView.addChildView(v); return v;
  }
  even() { if (this.view) even(this.view.webContents, this.evened?.()); }
  openTalk() { if (this.talk || !this.view || !this.what.channel) return; this.talk = this._make(this.ses); this.talk.webContents.loadURL(`https://www.twitch.tv/popout/${this.what.channel}/chat?popout=&darkpopout`).catch(() => { }); }
  // what: { channel } for a live stream, { video } for a past one
  async open(profileId, what, side) {
    const channel = NAME.test(what.channel || '') ? what.channel.toLowerCase() : null, video = /^\d{5,14}$/.test(what.video || '') ? what.video : null; if (!channel && !video) throw new Error('That channel was not found on Twitch.');
    this.close(); const token = this.token = {}, ses = this.ses = partition(profileId), guarded = await protect(ses); if (this.token !== token) return { guarded }; this.what = { channel, video }; this.full = false; this.side = !!side && !!channel;
    const view = this.view = this._make(ses, path.join(__dirname, 'twitch-preload.js')), wc = view.webContents; wc.on('render-process-gone', (_e, d) => { if (d.reason === 'clean-exit' || this.view !== view) return; this.onGone?.(d); this.close(); this.emit('twitch-gone'); });
    wc.on('dom-ready', () => even(wc, this.evened?.())); wc.on('enter-html-full-screen', () => this.setFull(true)); wc.on('leave-html-full-screen', () => this.setFull(false)); wc.loadURL(`https://player.twitch.tv/?${new URLSearchParams({ ...(channel ? { channel } : { video: 'v' + video }), parent: 'www.twitch.tv', autoplay: 'true', muted: 'false' })}`).catch(() => { }); if (this.side) this.openTalk(); this.layout(); wc.focus(); return { guarded };
  }
  owns(wc) { return this.view?.webContents === wc; }
  pause() { this.view?.webContents.executeJavaScript("document.querySelector('video')?.pause()", true).catch(() => { }); }
  close() { this.token = null; this.chat.leave(); if (this.full) this.win.setFullScreen(false); this.full = false; for (const v of [this.view, this.talk]) if (v) try { this.win.contentView.removeChildView(v); v.webContents.close(); } catch { /* the window is closing */ } this.view = this.talk = null; }
}
module.exports = { TwitchView, partition };
