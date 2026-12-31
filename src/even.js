'use strict';
// Even volume: YouTube and Twitch are made much louder than shows and movies, so going from one to the other makes people reach for the volume.
// This runs in the video's own page. It listens to how loud the sound is over time and turns it down by just that much. It never makes anything louder, and the volume slider stays where it was put.
// Whatever does not work leaves the sound exactly as it is.
const WORLD = 1571;
function inside(on) {
  const LEVEL = -23, MOST = 15, START = -7; // about what shows and movies are at; the most it takes away; where it begins, before it has heard anything
  const S = window.__even ||= { on: false, kept: new WeakMap(), ctx: null, now: null };
  S.on = on; if (S.timer) return; const db = x => 10 * Math.log10(x);
  const video = () => { const l = [...document.querySelectorAll('video')].filter(v => v.readyState > 1 && !v.ended); return l.find(v => !v.paused) || l[0] || null; };
  function attach(v) {
    if (S.kept.has(v) || v.mediaKeys || !/^blob:|^$/.test(v.src || '') && new URL(v.currentSrc || v.src, location.href).origin !== location.origin) return; // protected or from elsewhere: routing it would silence it
    S.ctx ||= new AudioContext({ latencyHint: 'playback' }); if (S.ctx.state !== 'running') { S.ctx.resume().catch(() => { }); return; }
    let src; try { src = S.ctx.createMediaElementSource(v); } catch { S.kept.set(v, null); return; }
    const c = S.ctx, gain = c.createGain(), low = c.createBiquadFilter(), high = c.createBiquadFilter(), ear = c.createAnalyser(); gain.gain.value = S.on ? 10 ** (START / 20) : 1; low.type = 'highpass'; low.frequency.value = 38; low.Q.value = .5; high.type = 'highshelf'; high.frequency.value = 1500; high.gain.value = 4; ear.fftSize = 8192;
    src.connect(gain).connect(c.destination); src.connect(low).connect(high).connect(ear); S.kept.set(v, { gain, ear, buf: new Float32Array(8192), mean: null, heard: 0, cut: S.on ? START : 0 });
  }
  S.timer = setInterval(() => {
    const v = video(); if (!v) return; if (S.on && !S.kept.has(v) && !v.paused && v.currentTime > 0) attach(v); const k = S.kept.get(v); if (!k) return; S.now = k; if (S.ctx.state !== 'running') S.ctx.resume().catch(() => { });
    if (S.src !== v.currentSrc) { S.src = v.currentSrc; k.mean = null; k.heard = 0; }
    if (S.on && !v.paused && !v.muted && v.volume > .02) {
      k.ear.getFloatTimeDomainData(k.buf); let e = 0; for (const x of k.buf) e += x * x; const at = window.__evenAt > .02 ? window.__evenAt : v.volume; e = e / k.buf.length / (at * at); const l = db(e + 1e-12) - .7;
      if (l > -48) { k.heard += .2; const w = k.mean === null ? 1 : Math.max(l > db(k.mean) + 5 ? .25 : 0, .2 / Math.min(9, 1 + k.heard)); k.mean = k.mean === null ? e : k.mean + (e - k.mean) * w; }
      if (k.mean !== null) k.want = Math.max(-MOST, Math.min(0, LEVEL - (db(k.mean) - .7)));
    } else if (!S.on) k.want = 0;
    if (k.want === undefined || Math.abs(k.want - k.cut) < .4) return; const down = k.want < k.cut; k.cut = k.want; k.gain.gain.setTargetAtTime(10 ** (k.cut / 20), S.ctx.currentTime, down ? .25 : S.on ? 2.5 : .3);
  }, 200);
}
// Told again on every page the video opens
function even(wc, on) { return wc.isDestroyed() ? Promise.resolve() : wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `(${inside})(${!!on});0` }]).catch(() => { }); }
// Where the slider stands. YouTube turns loud videos down below it by itself; that already counts, so it is not taken off a second time
function sliderAt(wc, n) { return wc.isDestroyed() ? Promise.resolve() : wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `window.__evenAt=${Number(n) || 0};0` }]).catch(() => { }); }
module.exports = { even, sliderAt, WORLD };
