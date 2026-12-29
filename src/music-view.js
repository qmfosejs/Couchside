'use strict';
// Plays songs in YouTube's own player, in a small picture that stays in the corner while someone looks around Couchside.
const path = require('path'), { WebContentsView } = require('electron'), { protect } = require('./ublock'), { partition } = require('./youtube-view');
const V = "document.querySelector('video')";
// The four corners of the painted TV: the matrix that lays the picture on them
function onto(w, h, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) { const a = x1 - x2, b = x3 - x2, sx = x0 - x1 + x2 - x3, c = y1 - y2, e = y3 - y2, sy = y0 - y1 + y2 - y3, d = a * e - b * c, g = (sx * e - b * sy) / d, k = (a * sy - sx * c) / d; return [(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1].map(n => Number(n.toFixed(8))); }
// How a video looks on it: soft colours, a round glass, scan lines, a rolling band and a little static
const T = 'html.cs-tv', TV = `html.cs-still,html.cs-still *{cursor:none!important}${T},${T} body,${T} #player{background:#0000!important;overflow:hidden!important}${T} :is(#movie_player,body>video),#cs-tv{position:fixed!important;left:0!important;top:0!important;width:var(--cs-w)!important;height:var(--cs-h)!important;transform-origin:0 0;transform:var(--cs-m)!important;border-radius:12%/16%;overflow:hidden}${T} :is(#movie_player,body>video){filter:contrast(1.14) saturate(.76) sepia(.22) brightness(1.04);background:#000!important}${T} .html5-video-container{width:100%!important;height:100%!important}${T} video{left:0!important;top:0!important;width:100%!important;height:100%!important;object-fit:cover!important}${T} body>video{width:var(--cs-w)!important;height:var(--cs-h)!important}#cs-tv{pointer-events:none;z-index:9999}html:not(.cs-tv) #cs-tv{display:none}#cs-tv canvas{position:absolute;inset:0;width:100%;height:100%;opacity:.13;transition:opacity .5s}#cs-tv.tune canvas{opacity:.92;transition:none}#cs-tv::before{content:'';position:absolute;left:0;right:0;top:-24%;height:20%;background:linear-gradient(#0000,#ffffff1c,#0000);animation:cs-roll 6.5s linear infinite}@keyframes cs-roll{to{transform:translateY(660%)}}#cs-tv::after{content:'';position:absolute;inset:0;background:radial-gradient(115% 115% at 50% 50%,#0000 52%,#000c 100%),linear-gradient(155deg,#ffffff2b 0,#ffffff08 24%,#0000 38%),repeating-linear-gradient(#0000 0 2px,#0000004a 2px 3px)}@media(prefers-reduced-motion:reduce){#cs-tv::before{display:none}}${T}.cs-flat :is(#movie_player,body>video){filter:none;border-radius:0}${T}.cs-flat video{object-fit:contain!important}html.cs-flat #cs-tv{display:none}`; // flat: a clean picture on a billboard, all of it in view
class MusicView {
  constructor(win, emit) { this.win = win; this.emit = emit; this.view = null; this.rect = null; this.volume = 1; this.area = () => ({ y: 0 }); win.on('resize', () => this.layout()); }
  get playing() { return !!this.view; }
  // On the painted TV, or a plain picture in the corner
  dress(tune) {
    const wc = this.view?.webContents; if (!wc || this.floating) return; const r = this.rect, c = this.tv, flat = !!(c && this.flat), high = flat ? r.width * 9 / 16 : r?.height, m = c && onto(r.width, high, c), key = m ? `${m}|${r.width}|${flat}` : ''; if (!tune && key === this.dressed) return; this.dressed = key; this.view.setBackgroundColor(m ? '#00000000' : '#000000');
    wc.executeJavaScript(m ? `(()=>{const d=document.documentElement,s=d.style;s.setProperty('--cs-w','${r.width}px');s.setProperty('--cs-h','${high}px');s.setProperty('--cs-m','matrix3d(${m})');d.classList.add('cs-tv');d.classList.toggle('cs-flat',${flat});let e=document.getElementById('cs-tv');if(!e&&document.body){e=document.createElement('div');e.id='cs-tv';const v=document.createElement('canvas');v.width=128;v.height=96;e.append(v);document.body.append(e);const g=v.getContext('2d'),i=g.createImageData(128,96),t=i.data,hiss=()=>{for(let n=0;n<t.length;n+=4){t[n]=t[n+1]=t[n+2]=20+Math.random()*200;t[n+3]=255}g.putImageData(i,0,0)};hiss();if(!matchMedia('(prefers-reduced-motion:reduce)').matches)setInterval(()=>{if(d.classList.contains('cs-tv')&&!document.hidden)hiss()},80)}if(e&&${!!tune}){e.classList.add('tune');const f=()=>setTimeout(()=>e.classList.remove('tune'),260),v=document.querySelector('video');v&&v.readyState<3?v.addEventListener('playing',f,{once:true}):f();setTimeout(f,4000)}})()` : `document.documentElement.classList.remove('cs-tv','cs-flat')`).catch(() => { });
  }
  layout() { if (!this.view || this.floating) return; const r = this.rect, y = this.area().y; if (!r || this.covered) return this.view.setVisible(false); this.view.setVisible(true); this.view.setBounds({ x: r.x, y: r.y + y, width: r.width, height: r.height }); this.dress(); }
  // In the small window over everything it is the plain video, without the old TV around it. Back in the app it is dressed again
  float(on) { this.floating = on; this.dressed = null; if (!this.view) return; if (on) { this.view.setVisible(true); this.view.setBackgroundColor('#000000'); this.view.webContents.executeJavaScript(`document.documentElement.classList.remove('cs-tv','cs-flat','cs-still');document.documentElement.style.cursor=''`).catch(() => { }); } else this.layout(); }
  // The menus say where the little picture goes; null hides it, and with it goes the sound
  place(r) { const n = k => Math.round(Number(r?.[k])); this.rect = r && [n('x'), n('y'), n('width'), n('height')].every(Number.isFinite) && n('width') >= 100 && n('width') <= 4000 && n('height') <= 4000 ? { x: n('x'), y: n('y'), width: n('width'), height: n('height') } : null; const c = r?.corners; this.tv = this.rect && Array.isArray(c) && c.length === 4 && c.every(p => Array.isArray(p) && p.length === 2 && p.every(x => Number.isFinite(x) && x > -50 && x < 4050)) ? c.map(p => [p[0], p[1]]) : null; this.flat = r?.flat === true; this.layout(); }
  async open(profileId, id, referrer, at = 0) {
    if (!/^[\w-]{11}$/.test(id)) throw new Error('This song could not be found.'); const token = this.token = {}, ses = partition(profileId), guarded = await protect(ses); if (this.token !== token) return { guarded };
    if (!this.view || this.who !== profileId) {
      this.drop(); this.who = profileId; const view = this.view = new WebContentsView({ webPreferences: { session: ses, sandbox: true, contextIsolation: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } }), wc = view.webContents; view.setBackgroundColor('#000000');
      wc.on('render-process-gone', (_e, d) => { if (d.reason === 'clean-exit' || this.view !== view) return; this.onGone?.(d); this.close(); this.emit('music-gone'); }); wc.setWindowOpenHandler(() => ({ action: 'deny' })); wc.on('will-navigate', e => e.preventDefault());
      wc.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key === 'Escape') { e.preventDefault(); this.focusUi?.(); } });
      wc.on('dom-ready', () => wc.insertCSS('.ytp-chrome-top,.ytp-pause-overlay,.ytp-watermark,.ytp-ce-element,.ytp-endscreen-content,.ytp-cards-teaser,.ytp-cards-button,.ytp-show-cards-title,.ytp-modern-videowall-still,.ytp-fullscreen-grid{display:none!important}' + TV).catch(() => { }).then(() => { if (this.view === view && this.tv) this.dress(true); }));
      this.win.contentView.addChildView(view);
    }
    const view = this.view, wc = view.webContents; this.id = id; this.over = false; this.dressed = null; this.layout(); clearInterval(this.timer); let tries = 0, was = '';
    wc.loadURL(`https://www.youtube.com/embed/${id}?${new URLSearchParams({ autoplay: '1', rel: '0', controls: '0', disablekb: '1', fs: '0', iv_load_policy: '3', playsinline: '1', start: String(Math.floor(at) || 0) })}`, { httpReferrer: referrer }).catch(() => { });
    const look = async () => {
      const s = await wc.executeJavaScript(`(()=>{const v=${V},e=document.querySelector('.ytp-error');if(v&&!v.csMusic){v.csMusic=1;v.volume=${this.volume}}return {t:v?v.currentTime:0,d:v&&isFinite(v.duration)?v.duration:0,p:v?v.paused:true,end:!!(v&&v.ended),bad:!!(e&&e.offsetParent),ad:!!document.querySelector('.ad-showing')}})()`).catch(() => null); if (!s || this.view !== view || this.id !== id || this.token !== token) return; tries++;
      if (s.bad || !s.d && tries > 60) { clearInterval(this.timer); return this.emit('music-end', { id, bad: true }); }
      if (s.end && !this.over) { this.over = true; clearInterval(this.timer); return this.emit('music-end', { id }); }
      const now = `${s.t.toFixed(1)}|${s.p}|${s.d}`; if (now !== was) { was = now; this.emit('music-at', { id, time: s.t, duration: s.d, paused: s.p, ad: s.ad }); }
    }; this.timer = setInterval(look, 400); return { guarded };
  }
  run(code) { return this.view ? this.view.webContents.executeJavaScript(`(()=>{const v=${V};if(!v)return;${code}})()`, true).catch(() => { }) : Promise.resolve(); }
  control(op, x) {
    const n = Number(x) || 0; if (op === 'volume') { this.volume = Math.min(1, Math.max(0, n)); return this.run(`v.volume=${this.volume}`); }
    return this.run({ toggle: 'v.paused?v.play():v.pause()', play: 'v.play()', pause: 'v.pause()', seek: `v.currentTime=Math.max(0,${n})` }[op] || '');
  }
  // A show, a video or a call for quiet: the music stops where it is and waits
  cover(on) { if (!!this.covered === !!on) return; this.covered = !!on; if (on) this.control('pause'); this.layout(); if (this.view) this.emit('music-covered', !!on); }
  // The pointer rests with the controls. Without a move the system keeps showing the old one, so it is told again where the pointer is
  still(on) { if (!this.floating) this.view?.webContents.executeJavaScript(`document.documentElement.style.cursor=${on ? "'none'" : "''"};document.documentElement.classList.toggle('cs-still',${!!on})`).catch(() => { }); }
  drop() { clearInterval(this.timer); this.floating = false; const v = this.view; this.view = null; if (v) { try { if (!this.forget?.(v)) this.win.contentView.removeChildView(v); v.webContents.close(); } catch { /* the window is closing */ } } }
  close() { this.token = null; this.id = null; this.drop(); }
}
module.exports = { MusicView };
