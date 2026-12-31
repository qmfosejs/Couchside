'use strict';
const path = require('path');
const { WebContentsView, session, shell } = require('electron');
const { protect } = require('./ublock'), { even } = require('./even'), { keepVolume, nudgeCode } = require('./one-volume');

const partition = id => session.fromPartition(`persist:youtube-${id}`);
const isShort = url => /^https?:\/\/([\w-]+\.)?youtube\.com\/shorts(\/|$|\?)/i.test(url);
const BAR = 56, SIDE = 400;
const { BLOCKED } = require('./embed');
const HIDE_SHORTS = `ytd-reel-shelf-renderer,ytd-rich-shelf-renderer[is-shorts],a[href^="/shorts"],ytd-video-renderer:has(a[href^="/shorts"]),ytd-compact-video-renderer:has(a[href^="/shorts"]),yt-lockup-view-model:has(a[href^="/shorts"]),grid-shelf-view-model:has(a[href^="/shorts"]),ytd-guide-entry-renderer:has(a[title="Shorts"]),ytd-mini-guide-entry-renderer[aria-label="Shorts"]{display:none!important}`;

// Some owners, sports leagues above all, only let a video play on YouTube's own page. This shows that page as just the video.
// Sign-in, age and cookie questions from YouTube still appear on top.
const JUST_VIDEO = `html:has(#movie_player),html:has(#movie_player) body{overflow:hidden!important;background:#000!important}html:has(#movie_player) :is(#masthead-container,ytd-mini-guide-renderer,tp-yt-app-drawer#guide,#secondary,#below,#comments){display:none!important}ytd-app:has(#movie_player),ytd-app *:has(#movie_player){transform:none!important;contain:none!important;filter:none!important;overflow:visible!important;z-index:auto!important;clip-path:none!important}#movie_player{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;z-index:2100!important;border-radius:0!important}#movie_player .html5-video-container{position:absolute!important;inset:0!important;width:100%!important;height:100%!important}#movie_player video.html5-main-video{left:0!important;top:0!important;width:100%!important;height:100%!important;object-fit:contain!important}`;

// For kids: nothing to press that leads to another video
const ONLY_THIS = `.ytp-endscreen-content,.ytp-ce-element,.ytp-pause-overlay,.ytp-pause-overlay-container,.ytp-suggestion-set,.ytp-videowall-still,.ytp-fullscreen-grid,.ytp-cards-teaser,.ytp-cards-button,.ytp-watermark,.ytp-title,.ytp-chrome-top,.ytp-share-panel,.ytp-overflow-panel,.ytp-youtube-button,.ytp-impression-link,.ytp-paid-content-overlay,.ytp-contextmenu,.ytp-show-cards-title,.ytp-modern-videowall-still,.ytp-autonav-endscreen-upnext-container{display:none!important}`;

class YouTubeView {
  constructor(win, emit, skipsFor, chaptersFor) { this.chaptersFor = chaptersFor; this.win = win; this.emit = emit; this.skipsFor = skipsFor; this.focusUi = () => { }; this.side = false; this.view = null; this.immersive = false; win.on('resize', () => this.layout()); }

  // While its picture goes to a TV: at the size the TV gets, below everything else in the window
  under() { if (!this.view) return; this.win.contentView.addChildView(this.view, 0); this.view.webContents.send('pad', false); this.layout(); this.focusUi(); }
  layout() {
    if (!this.view || this.isAway?.()) return; if (this.casting) return this.view.setBounds({ x: 0, y: 0, ...this.casting });
    const { y, width, height } = this.area(), top = this.immersive ? 0 : BAR;
    this.view.setBounds({ x: 0, y: y + top, width: this.side && !this.immersive ? width - Math.min(this.wide || SIDE, Math.max(300, Math.round(width * .6))) : width, height: Math.max(0, height - top) });
  }
  setImmersive(on) { this.immersive = on; this.layout(); this.emit('yt-immersive', on); }

  setWidth(px) { this.wide = Math.min(900, Math.max(300, Math.round(px) || SIDE)); this.layout(); }
  setSide(on) { this.side = on; this.layout(); }
  // The controller drives either the video or the sidebar, never both
  focus(video) { if (!this.view) return; this.view.webContents.send('pad', video); if (video) this.view.webContents.focus(); else this.focusUi(); }
  async sendSkips() { const id = this.video.id, wc = this.view?.webContents, r = await this.skipsFor(id); if (this.view?.webContents === wc && this.video.id === id) wc.send('skips', r.list, r.mode); }
  async sendChapters() { if (this.kid || !this.chaptersFor) return; const id = this.video.id, wc = this.view?.webContents, l = await this.chaptersFor(id).catch(() => []); if (this.view?.webContents === wc && this.video.id === id) { wc.send('chapters', l.map(c => c.start)); this.emit('yt-chapters', { id, list: l }); } }
  changed(video) { this.video = video; this.emit('yt-video', video); this.sendSkips(); this.sendChapters(); }

  async open(profileId, video, start, referrer, kid = false) {
    this.close();
    const token = this.token = {};
    const ses = partition(profileId);
    const guarded = await protect(ses);
    if (this.token !== token) return { guarded };
    const view = this.view = new WebContentsView({ webPreferences: { session: ses, sandbox: true, contextIsolation: true, preload: path.join(__dirname, 'youtube-preload.js'), backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } });
    const wc = view.webContents;
    view.setBackgroundColor('#000000'); wc.on('render-process-gone', (_e, d) => { if (d.reason === 'clean-exit' || this.view !== view) return; this.onGone?.(d); this.close(); this.emit('yt-gone'); this.emit('app-note', 'The video stopped. Open it again to carry on where you were.'); });
    this.video = video; this.full = false; this.kid = kid;
    this.win.contentView.addChildView(view); this.layout(); wc.focus();

    // Links to other videos stay in the app; only links that leave YouTube go to the browser.
    wc.setWindowOpenHandler(({ url }) => {
      if (kid) return { action: 'deny' };
      if (isShort(url)) return { action: 'deny' };
      let u; try { u = new URL(url); } catch { return { action: 'deny' }; }
      const id = /(^|\.)youtube\.com$/.test(u.hostname) ? u.searchParams.get('v') : u.hostname === 'youtu.be' ? u.pathname.slice(1) : null;
      const chan = /(^|\.)youtube\.com$/.test(u.hostname) && /^\/(channel\/UC[\w-]{22}|@[\w.%-]{2,90}|c\/[\w.%-]{1,90}|user\/[\w.%-]{1,90})(\/|$)/.exec(u.pathname)?.[1];
      if (chan) { this.emit('yt-channel', { id: chan.replace(/^channel\//, ''), name: this.video.channel || '' }); return { action: 'deny' }; } // the round picture and the name on the video
      if (id) { if (id !== this.video.id) this.changed({ id, title: '', channel: '', thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` }); this.fullPage(); }
      else if (u.protocol === 'https:' && !/(^|\.)youtube\.com$/.test(u.hostname)) shell.openExternal(url);
      return { action: 'deny' };
    });
    wc.on('will-navigate', e => { if (kid) return e.preventDefault(); if (isShort(e.url) || !/^https:\/\/([\w-]+\.)*(youtube|youtube-nocookie|google)\.com\//.test(e.url)) e.preventDefault(); });
    wc.on('did-navigate-in-page', (_e, url, main) => { if (main && isShort(url)) wc.navigationHistory.goBack(); });
    wc.on('dom-ready', () => { this.buttons(); even(wc, this.evened?.()); if (kid) wc.insertCSS(ONLY_THIS).catch(() => { }); wc.insertCSS(HIDE_SHORTS).catch(() => { }); if (this.full && this.justVideo && /^https:\/\/www\.youtube\.com\/watch/.test(wc.getURL())) wc.insertCSS(JUST_VIDEO).then(() => wc.executeJavaScript("dispatchEvent(new Event('resize'))")).catch(() => { }); this.sendSkips(); this.sendChapters(); });
    wc.on('focus', () => { if (this.view === view) { wc.send('pad', true); this.emit('yt-focus'); } });
    wc.on('enter-html-full-screen', () => { this.setImmersive(true); this.win.setFullScreen(true); });
    wc.on('leave-html-full-screen', () => { this.setImmersive(false); this.leaveFull ? this.leaveFull() : this.win.setFullScreen(false); });
    wc.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key === 'Escape' && !this.immersive) { e.preventDefault(); this.emit('yt-back'); } });

    const q = new URLSearchParams({ autoplay: '1', rel: '0', ...(kid && { iv_load_policy: '3', disablekb: '0', modestbranding: '1' }), start: String(Math.floor(start || 0)) });
    // YouTube's player requires a referring page.
    wc.loadURL(`https://www.youtube.com/embed/${encodeURIComponent(video.id)}?${q}`, { httpReferrer: referrer }).catch(() => { if (this.view === view) this.emit('yt-error'); });
    let polls = 0; this.quiet?.(); if (this.volume) this.quiet = keepVolume(wc, { want: () => this.volume.get(), fixed: () => !!this.casting, changed: n => this.volume.set(n) });
    this.timer = setInterval(async () => {
      const s = await wc.executeJavaScript(`(()=>{const v=document.querySelector('video');const id=new URLSearchParams(location.search).get('v');return {id,title:document.title.replace(/^\\(\\d+\\) /,'').replace(/ - YouTube$/,''),time:v?v.currentTime:0,duration:v&&isFinite(v.duration)?v.duration:0,error:${BLOCKED},ended:!!(v&&v.ended),on:(()=>{try{return document.querySelector('#movie_player').getVideoData().video_id||null}catch{return null}})()}})()`).catch(() => null);
      if (!s || this.view !== view) return;
      polls++;
      // A kid's video ends where it ends, and never turns into another one
      if (kid) { if (s.error) { this.emit('yt-kid-stop', 'This video can’t play here. Pick another one!'); return; } if (s.ended || s.on && s.on !== this.video.id) { this.emit('yt-kid-stop', null); return; } if (s.time > 0) this.emit('yt-progress', { video: this.video, time: s.time, duration: s.duration }); return; }
      if (s.error && !this.full && polls < 20) return this.fullPage(); // owner blocks the plain player
      // Another video was chosen on the full page: remember that one from here on.
      if (s.id && (s.id !== this.video.id || !this.video.title)) this.changed({ id: s.id, title: s.title || 'YouTube video', channel: '', thumb: `https://i.ytimg.com/vi/${s.id}/hqdefault.jpg` });
      if (s.time > 0 && this.video.title) this.emit('yt-progress', { video: this.video, time: s.time, duration: s.duration });
    }, 3000);
    return { guarded };
  }
  // whole: the ordinary page, for someone who asked for it
  fullPage(whole) {
    if (!this.view || this.kid) return;
    this.full = true; this.justVideo = !whole;
    this.view.webContents.loadURL(`https://www.youtube.com/watch?v=${encodeURIComponent(this.video.id)}`).catch(() => { });
  }
  buttons() { if (this.view && this.buttonsNow) this.view.webContents.send('buttons', this.buttonsNow()); }
  nudge(d) { if (this.view) this.view.webContents.executeJavaScript(nudgeCode(d)).catch(() => { }); }
  even() { if (this.view) even(this.view.webContents, this.evened?.()); }
  owns(wc) { return this.view?.webContents === wc; }
  close() {
    this.token = null; clearInterval(this.timer); this.casting = null;
    if (!this.view) return;
    const v = this.view; this.view = null; this.immersive = false;
    if (!this.onClose?.(v)) this.win.contentView.removeChildView(v); v.webContents.close();
  }
}

module.exports = { YouTubeView, partition, JUST_VIDEO };
