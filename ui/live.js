// The live weather theme: keeps the scene in step with the sun, the season and the weather outside.
import { h, call } from './lib.js';
import { sunAt, moonAt, sunTimes, seasonAt } from './sun.js';
let box = null, worker = null, timer = null, n = 0, place = null, weather = null, last = '', fx = null, chip = null, day = true;
const VARS = ['--bg', '--raise', '--line', '--text', '--dim', '--tint'], root = document.documentElement, listeners = new Set(); let trial = null; // trial: another moment or weather, to look at
export const liveNow = () => ({ place, weather, ...moment() }), onLive = f => { listeners.add(f); return () => listeners.delete(f); };
// Without a town: the clock of this PC, somewhere in the middle latitudes
const spot = () => place?.lat != null ? place : { lat: 42, lon: -new Date().getTimezoneOffset() / 4 };
function moment() { const t = trial?.t || Date.now(), { lat, lon } = spot(), s = sunAt(t, lat, lon), m = moonAt(t, lat, lon), times = sunTimes(t, lat, lon), across = (x, a, b) => Math.min(1.05, Math.max(-.05, (x - a) / (b - a))), flip = lat < 0; const sx = times.rise && times.set ? .08 + .84 * across(t, times.rise, times.set) : .5 + s.ha / 360; const mx = .5 + m.ha / 200; return { t, alt: s.alt, sunX: flip ? 1 - sx : sx, moon: { alt: m.alt, x: Math.min(.95, Math.max(.05, flip ? 1 - mx : mx)), age: m.age }, season: seasonAt(t, lat), times, lat }; }
const wx = () => trial?.weather || weather || { cloud: .15, fog: 0, rain: 0, snow: 0, storm: false, ground: 0, wind: 6 };
const sceneOf = () => trial?.scene || place?.scene || place?.auto || 'woods';
export async function startLive() {
  if (box) return; const sheet = c => h('div', { class: `live-${c}` }); box = h('div', { class: 'live', 'aria-hidden': 'true' }, sheet('sky'), sheet('clouds'), sheet('land'), h('canvas', { class: 'live-fx' }), h('div', { class: 'live-fade' })); document.body.prepend(box);
  worker = new Worker('live-worker.js', { type: 'module' }); worker.onmessage = show; addEventListener('resize', soon); document.addEventListener('visibilitychange', seen);
  place = await call('placeGet').catch(() => null); draw(); learn(); timer = setInterval(() => { draw(); if (Date.now() - asked > 15 * 60e3) learn(); }, 60e3);
}
export function stopLive() { if (!box) return; clearInterval(timer); worker.terminate(); removeEventListener('resize', soon); document.removeEventListener('visibilitychange', seen); fx?.stop(); fx = null; box.remove(); box = worker = null; last = ''; delete root.dataset.light; for (const v of VARS) root.style.removeProperty(v); }
export async function placeChanged() { if (!box) return; place = await call('placeGet').catch(() => null); weather = null; last = ''; draw(); learn(); }
export function tryLive(t) { trial = t; last = ''; draw(); }
let asked = 0; async function learn() { asked = Date.now(); const w = await call('weatherNow').catch(() => null); if (!box) return; if (w) { weather = w; last = ''; draw(); } listeners.forEach(f => f()); }
let wait; const soon = () => { clearTimeout(wait); wait = setTimeout(() => { last = ''; draw(); }, 250); }, seen = () => { if (!document.hidden) { draw(); if (Date.now() - asked > 15 * 60e3) learn(); } fx?.wake(); };
function draw() {
  if (!box || document.hidden && last) return; const m = moment(), w = wx(), k = Math.min(1, 1920 / innerWidth), W = Math.max(640, Math.round(innerWidth * k / 8) * 8), H = Math.max(400, Math.round(innerHeight * k / 8) * 8);
  const env = { place: sceneOf(), alt: m.alt, sunX: m.sunX, moon: m.moon, season: m.season, cloud: w.cloud, fog: w.fog, snow: Math.max(w.ground || 0, w.snow > .3 ? .8 : 0), storm: w.storm }; const key = [env.place, env.alt.toFixed(1), env.sunX.toFixed(2), env.season.toFixed(1), env.cloud.toFixed(1), env.fog, env.snow.toFixed(1), env.storm, env.alt < -3 ? (env.moon.x * 50 | 0) : '', W, H].join(); if (key === last) return; last = key; worker.postMessage({ id: ++n, W, H, env });
  fx ||= weatherFx(box.querySelector('.live-fx')); fx.set({ rain: w.rain, snow: w.snow, storm: w.storm, wind: w.wind, leaves: env.season > 2.55 && env.season < 3.5 && ['woods', 'plains', 'pnw'].includes(env.place) && w.wind > 4 ? .5 : 0 });
}
function show({ data: { id, out, look } }) {
  if (!box || id !== n) return out.forEach(b => b.close()); ['sky', 'clouds', 'land'].forEach((c, i) => { const holder = box.querySelector(`.live-${c}`), old = [...holder.children], cv = document.createElement('canvas'); cv.width = out[i].width; cv.height = out[i].height; cv.getContext('bitmaprenderer').transferFromImageBitmap(out[i]); if (old.length) cv.className = 'coming'; holder.append(cv); if (old.length) { cv.offsetWidth; cv.className = ''; if (c !== 'sky') old.forEach(o => { o.className = 'coming'; }); setTimeout(() => old.forEach(o => o.remove()), 2600); } });
  day = look.day; root.dataset.light = day ? 'day' : 'night'; const v = { '--bg': look.bg, '--raise': look.raise, '--line': look.line, '--text': look.text, '--dim': look.dim, '--tint': look.tint }; for (const k in v) root.style.setProperty(k, v[k]); call('look', { bar: look.bar, bg: look.bg, text: look.dim }).catch(() => { }); listeners.forEach(f => f());
}
// Rain, snow, falling leaves and lightning. Still while nothing falls, out of sight, or the person prefers less motion
function weatherFx(cv) {
  const g = cv.getContext('2d'), calm = matchMedia('(prefers-reduced-motion:reduce)'); let s = {}, on = false, bits = [], flash = 0, next = 0, prev = 0, raf = 0;
  const count = () => Math.round((s.rain * 260 + s.snow * 190 + s.leaves * 16) * innerWidth / 1400), fresh = top => { const z = .35 + Math.random() * .65; return { x: Math.random() * 1.2 - .1, y: top ? -.05 - Math.random() * .1 : Math.random(), z, w: Math.random() * 6.28, k: Math.random() }; };
  const step = t => { raf = 0; if (!on) return; if (t - prev < 30) { raf = requestAnimationFrame(step); return; } const dt = Math.min(.08, (t - prev) / 1000 || .03); prev = t; if (cv.width !== innerWidth || cv.height !== innerHeight) { cv.width = innerWidth; cv.height = innerHeight; } const W = cv.width, H = cv.height, lean = Math.min(.5, s.wind / 60); g.clearRect(0, 0, W, H);
    if (s.storm) { if (t > next) { if (next) flash = 1; next = t + 6000 + Math.random() * 16000; } if (flash > .02) { g.fillStyle = `rgba(235,240,255,${flash * .5})`; g.fillRect(0, 0, W, H); flash *= .82; } }
    g.lineCap = 'round'; for (const b of bits) { if (s.rain) { b.y += dt * (1.5 + b.z * 1.1); b.x += dt * lean * 1.4; g.strokeStyle = day ? `rgba(70,100,130,${.2 + b.z * .3})` : `rgba(190,210,240,${.12 + b.z * .26})`; g.lineWidth = 1 + b.z; const l = 12 + b.z * 20; g.beginPath(); g.moveTo(b.x * W, b.y * H); g.lineTo(b.x * W - lean * l, b.y * H - l); g.stroke(); } else if (s.snow) { b.y += dt * (.05 + b.z * .1); b.w += dt * (1 + b.k); b.x += dt * (Math.sin(b.w) * .02 + lean * .12); g.fillStyle = `rgba(255,255,255,${.45 + b.z * .5})`; g.beginPath(); g.arc(b.x * W, b.y * H, 1.2 + b.z * 3, 0, 7); g.fill(); } else { b.y += dt * (.05 + b.z * .05); b.w += dt * 2.2; b.x += dt * (.03 + lean * .2 + Math.sin(b.w) * .03); g.save(); g.translate(b.x * W, b.y * H); g.rotate(Math.sin(b.w) * 1.2 + b.k * 6); g.fillStyle = ['#f2b23c', '#df7a2c', '#b8452a'][Math.floor(b.k * 3)]; g.beginPath(); g.ellipse(0, 0, 7 * b.z + 3, (3 * b.z + 1.5) * Math.abs(Math.cos(b.w)) + 1, 0, 0, 7); g.fill(); g.restore(); } if (b.y > 1.05 || b.x > 1.15) Object.assign(b, fresh(true)); }
    raf = requestAnimationFrame(step); };
  const wake = () => { const was = on; on = !document.hidden && !calm.matches && !document.body.classList.contains('live-away') && (count() > 0 || s.storm); if (on && !raf) { prev = 0; raf = requestAnimationFrame(step); } if (!on && was) { cancelAnimationFrame(raf); raf = 0; g.clearRect(0, 0, cv.width, cv.height); } };
  return { set(x) { s = { rain: 0, snow: 0, leaves: 0, ...x }; const c = count(); bits = bits.slice(0, c); while (bits.length < c) bits.push(fresh()); if (!c && !s.storm) g.clearRect(0, 0, cv.width, cv.height); wake(); }, wake, stop() { on = false; cancelAnimationFrame(raf); } };
}
export const away = on => { document.body.classList.toggle('live-away', on); fx?.wake(); };
// “41°, raining” for the top of Home, and what Settings says
export function words() { const w = trial?.weather || weather; if (!w || !Number.isFinite(w.temp)) return null; const f = ['US', 'BS', 'BZ', 'KY', 'PW', 'LR'].includes(place?.country); return { temp: `${Math.round(f ? w.temp * 9 / 5 + 32 : w.temp)}°`, text: w.text, town: place?.name || '' }; }
