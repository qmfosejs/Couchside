'use strict';
// One volume for Music and YouTube: what the person set last counts on both. Set through YouTube's own player where there is one,
// because that also levels loud videos by itself. Without it the same number sounds very different on the two pages.
const { sliderAt } = require('./even');
const P = `const p=document.querySelector('#movie_player'),v=document.querySelector('video.html5-main-video')||document.querySelector('video');`;
const GET = `(p&&p.getVolume&&p.setVolume?p.getVolume()/100:v.volume)`, put = (n, sound) => { const x = Math.round(Math.min(1, Math.max(0, Number(n) || 0)) * 100); return `if(p&&p.getVolume&&p.setVolume){p.setVolume(${x});${sound ? 'p.isMuted&&p.isMuted()&&p.unMute();' : ''}}else{v.volume=${x / 100};${sound ? 'v.muted=false;' : ''}}`; };
const setCode = (n, sound = true) => `(()=>{${P}if(!v)return;${put(n, sound)}})()`, nudgeCode = d => `(()=>{${P}if(!v)return;const n=Math.min(1,Math.max(0,${GET}+(${Number(d) || 0})));if(p&&p.getVolume&&p.setVolume)p.setVolume(Math.round(n*100));else v.volume=n})()`;
// What to do with what is seen in the page. fresh: a page or video that Couchside has not set yet
class Keeper {
  constructor(now = Date.now) { this.now = now; this.last = null; this.since = 0; }
  // → { put: number } to set it there, { keep: number } when the person changed it there, or null
  look({ vol, fresh, want, fixed }) {
    if (fresh) { this.since = this.now(); this.last = null; } if (want === null) { if (fresh) return null; if (this.now() - this.since > 2000) { this.last = vol; return { keep: vol }; } return null; }
    const off = Math.abs(vol - want) > .012; if (!off) { this.last = vol; return null; }
    // YouTube puts its own remembered volume back while a page opens; that is not the person
    if (!fixed && this.last !== null && Math.abs(vol - this.last) > .012 && this.now() - this.since > 2000) { this.last = vol; return { keep: vol }; } this.last = want; return { put: want };
  }
}
// d: { view(): the view now, want(): the volume or null, fixed(): true while it must not count as the person's, changed(n) }
function keepVolume(wc, d) {
  const k = new Keeper(); let told = null; const timer = setInterval(async () => {
    if (wc.isDestroyed()) return clearInterval(timer); const s = await wc.executeJavaScript(`(()=>{${P}if(!v||!v.readyState)return null;const fresh=!v.csVol;v.csVol=1;return {vol:${GET},fresh}})()`).catch(() => null); if (!s || wc.isDestroyed()) return;
    const fixed = !!d.fixed?.(), r = k.look({ ...s, want: fixed ? 1 : d.want(), fixed }); let now = s.vol; if (r?.put !== undefined) { now = r.put; await wc.executeJavaScript(setCode(r.put, false)).catch(() => { }); } else if (r && !fixed) d.changed(r.keep);
    if (s.fresh || told === null || Math.abs(told - now) > .004) { told = now; sliderAt(wc, now); }
  }, 350); return () => clearInterval(timer);
}
module.exports = { setCode, nudgeCode, keepVolume, Keeper };
