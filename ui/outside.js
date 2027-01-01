// What it is like outside, for themes that follow it: the sun and moon, the season and the weather where you live.
import { h, call } from './lib.js';
import { sunAt, moonAt, sunTimes, seasonAt } from './sun.js';
let place = null, weather = null, trial = null, timer = null, asked = 0; const watching = new Set(), listeners = new Set();
export const placeNow = () => place, weatherNow = () => trial?.weather || weather || { cloud: .15, fog: 0, rain: 0, snow: 0, storm: false, ground: 0, wind: 6 }, trialNow = () => trial;
// Without a town: the clock of this PC, somewhere in the middle latitudes
const spot = () => place?.lat != null ? place : { lat: 42, lon: -new Date().getTimezoneOffset() / 4 };
export function moment() { const t = trial?.t || Date.now(), { lat, lon } = spot(), s = sunAt(t, lat, lon), m = moonAt(t, lat, lon), times = sunTimes(t, lat, lon), across = (x, a, b) => Math.min(1.05, Math.max(-.05, (x - a) / (b - a))), flip = lat < 0; const sx = times.rise && times.set ? .08 + .84 * across(t, times.rise, times.set) : .5 + s.ha / 360; const mx = .5 + m.ha / 200; return { t, alt: s.alt, morning: s.ha < 0, sunX: flip ? 1 - sx : sx, moon: { alt: m.alt, x: Math.min(.95, Math.max(.05, flip ? 1 - mx : mx)), age: m.age }, season: seasonAt(t, lat), times, lat }; }
export const liveNow = () => ({ place, weather, ...moment() }), onLive = f => { listeners.add(f); return () => listeners.delete(f); }, tell = () => listeners.forEach(f => f());
const all = fresh => { for (const f of watching) f(fresh); tell(); };
async function learn() { asked = Date.now(); const w = await call('weatherNow').catch(() => null); if (w && watching.size) { weather = w; all(true); } }
const tick = () => { all(); if (Date.now() - asked > 15 * 60e3) learn(); }, seen = () => { if (!document.hidden) tick(); };
// Calls back once a minute, and when the weather or the town changes. Gives back a way to stop
export async function watchOutside(f) {
  watching.add(f); if (watching.size === 1) { timer = setInterval(tick, 60e3); document.addEventListener('visibilitychange', seen); }
  place = await call('placeGet').catch(() => null); if (watching.has(f)) { f(true); tell(); learn(); }
  return () => { watching.delete(f); if (!watching.size) { clearInterval(timer); document.removeEventListener('visibilitychange', seen); } };
}
export async function placeChanged() { place = await call('placeGet').catch(() => null); if (!watching.size) return; weather = null; all(true); await learn(); }
export function tryLive(t) { trial = t; all(true); }
export const degrees = c => `${Math.round(['US', 'BS', 'BZ', 'KY', 'PW', 'LR'].includes(place?.country) ? c * 9 / 5 + 32 : c)}°`;
// “41°, raining” for the top of Home, and what Settings says
export function words() { const w = trial?.weather || weather; if (!w || !Number.isFinite(w.temp)) return null; return { temp: degrees(w.temp), text: w.text, town: place?.name || '' }; }
// Rain, snow, falling leaves and lightning. Still while nothing falls, out of sight, or the person prefers less motion
export function weatherFx(cv, isDay = () => true) {
  const g = cv.getContext('2d'), calm = matchMedia('(prefers-reduced-motion:reduce)'); let s = {}, on = false, bits = [], flash = 0, next = 0, prev = 0, raf = 0, rest = 0;
  const wide = () => cv.clientWidth || innerWidth, count = () => Math.round((s.rain * 260 + s.snow * 190 + s.leaves * 16) * wide() / 1400), fresh = top => { const z = .35 + Math.random() * .65; return { x: Math.random() * 1.2 - .1, y: top ? -.05 - Math.random() * .1 : Math.random(), z, w: Math.random() * 6.28, k: Math.random() }; };
  const step = t => { raf = 0; if (!on) return; if (t - prev < 30) { again(); return; } if (!cv.isConnected) { on = false; return; } const dt = Math.min(.08, (t - prev) / 1000 || .03); prev = t; const fine = Math.min(1, 1600 / wide()), w = Math.round(wide() * fine), hh = Math.round((cv.clientHeight || innerHeight) * fine); if (cv.width !== w || cv.height !== hh) { cv.width = w; cv.height = hh; } const W = cv.width, H = cv.height, lean = Math.min(.5, s.wind / 60), day = isDay(); g.clearRect(0, 0, W, H);
    if (s.storm) { if (t > next) { if (next) flash = 1; next = t + 6000 + Math.random() * 16000; } if (flash > .02) { g.fillStyle = `rgba(235,240,255,${flash * .5})`; g.fillRect(0, 0, W, H); flash *= .82; } }
    g.lineCap = 'round'; for (const b of bits) { if (s.rain) { b.y += dt * (1.5 + b.z * 1.1); b.x += dt * lean * 1.4; g.strokeStyle = day ? `rgba(70,100,130,${.2 + b.z * .3})` : `rgba(190,210,240,${.12 + b.z * .26})`; g.lineWidth = 1 + b.z; const l = 12 + b.z * 20; g.beginPath(); g.moveTo(b.x * W, b.y * H); g.lineTo(b.x * W - lean * l, b.y * H - l); g.stroke(); } else if (s.snow) { b.y += dt * (.05 + b.z * .1); b.w += dt * (1 + b.k); b.x += dt * (Math.sin(b.w) * .02 + lean * .12); g.fillStyle = `rgba(255,255,255,${.45 + b.z * .5})`; g.beginPath(); g.arc(b.x * W, b.y * H, 1.2 + b.z * 3, 0, 7); g.fill(); } else { b.y += dt * (.05 + b.z * .05); b.w += dt * 2.2; b.x += dt * (.03 + lean * .2 + Math.sin(b.w) * .03); g.save(); g.translate(b.x * W, b.y * H); g.rotate(Math.sin(b.w) * 1.2 + b.k * 6); g.fillStyle = ['#f2b23c', '#df7a2c', '#b8452a'][Math.floor(b.k * 3)]; g.beginPath(); g.ellipse(0, 0, 7 * b.z + 3, (3 * b.z + 1.5) * Math.abs(Math.cos(b.w)) + 1, 0, 0, 7); g.fill(); g.restore(); } if (b.y > 1.05 || b.x > 1.15) Object.assign(b, fresh(true)); }
    again(); };
  // 30 pictures a second are plenty. Waiting in between spares fast screens, of 165 a second, from asking for nothing
  const again = () => { raf = -1; clearTimeout(rest); rest = setTimeout(() => { if (on) raf = requestAnimationFrame(step); else raf = 0; }, 20); };
  const wake = () => { const was = on; on = !document.hidden && !calm.matches && !document.body.classList.contains('live-away') && (count() > 0 || s.storm); if (on && !raf) { prev = 0; raf = requestAnimationFrame(step); } if (!on && was) { clearTimeout(rest); cancelAnimationFrame(raf); raf = 0; g.clearRect(0, 0, cv.width, cv.height); } };
  return { set(x) { s = { rain: 0, snow: 0, leaves: 0, ...x }; const c = count(); bits = bits.slice(0, c); while (bits.length < c) bits.push(fresh()); if (!c && !s.storm) g.clearRect(0, 0, cv.width, cv.height); wake(); }, wake, stop() { on = false; clearTimeout(rest); cancelAnimationFrame(raf); } };
}
