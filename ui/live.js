// The National park theme: a park poster behind the page that keeps in step with the sun, the season and the weather outside.
import { h, call } from './lib.js';
import { lit } from './tone.js';
import { moment, weatherNow, placeNow, trialNow, watchOutside, weatherFx, tell } from './outside.js';
export { liveNow, onLive, placeChanged, tryLive, words, degrees } from './outside.js';
let box = null, worker = null, stop = null, n = 0, last = '', fx = null, day = true;
const VARS = ['--bg', '--raise', '--line', '--text', '--dim', '--tint', '--sky-ink', '--sky-halo'], root = document.documentElement;
const sceneOf = () => trialNow()?.scene || placeNow()?.park?.art || placeNow()?.scene || placeNow()?.auto || 'woods';
export function startLive() {
  if (box) return; const sheet = c => h('div', { class: `live-${c}` }); box = h('div', { class: 'live', 'aria-hidden': 'true' }, sheet('sky'), sheet('clouds'), sheet('land'), h('canvas', { class: 'live-fx' }), h('div', { class: 'live-fade' })); document.body.prepend(box);
  worker = new Worker('live-worker.js', { type: 'module' }); worker.onmessage = show; addEventListener('resize', soon); document.addEventListener('visibilitychange', wake); const mine = box; watchOutside(draw).then(s => { if (box === mine) stop = s; else s(); });
}
export function stopLive() { if (!box) return; stop?.(); stop = null; worker.terminate(); removeEventListener('resize', soon); document.removeEventListener('visibilitychange', wake); fx?.stop(); fx = null; box.remove(); box = worker = null; last = ''; delete root.dataset.light; for (const v of VARS) root.style.removeProperty(v); }
let wait; const soon = () => { clearTimeout(wait); wait = setTimeout(() => draw(true), 250); }, wake = () => fx?.wake();
export const relight = () => draw(true);
function draw(fresh) {
  if (fresh) last = ''; if (!box || document.hidden && last) return; const m = trialNow() ? moment() : lit(moment()), w = weatherNow(), k = Math.min(1, 1920 / innerWidth), W = Math.max(640, Math.round(innerWidth * k / 8) * 8), H = Math.max(400, Math.round(innerHeight * k / 8) * 8);
  const env = { place: sceneOf(), park: trialNow()?.scene ? null : placeNow()?.park?.id || null, morning: !!m.morning, alt: m.alt, sunX: m.sunX, moon: m.moon, season: m.season, cloud: w.cloud, fog: w.fog, snow: Math.max(w.ground || 0, w.snow > .3 ? .8 : 0), storm: w.storm }; const key = [env.place, env.park, env.morning && env.alt < 14, env.alt.toFixed(1), env.sunX.toFixed(2), env.season.toFixed(1), env.cloud.toFixed(1), env.fog, env.snow.toFixed(1), env.storm, env.alt < -3 ? (env.moon.x * 50 | 0) : '', W, H].join(); if (key === last) return; last = key; worker.postMessage({ id: ++n, W, H, env });
  fx ||= weatherFx(box.querySelector('.live-fx'), () => day); fx.set({ rain: w.rain, snow: w.snow, storm: w.storm, wind: w.wind, leaves: env.season > 2.55 && env.season < 3.5 && ['woods', 'plains', 'pnw', 'smoky', 'rainier', 'yosemite', 'rockies'].includes(env.place) && w.wind > 4 ? .5 : 0 });
}
function show({ data: { id, out, look } }) {
  if (!box || id !== n) return out.forEach(b => b.close()); ['sky', 'clouds', 'land'].forEach((c, i) => { const holder = box.querySelector(`.live-${c}`), old = [...holder.children], cv = document.createElement('canvas'); cv.width = out[i].width; cv.height = out[i].height; cv.getContext('bitmaprenderer').transferFromImageBitmap(out[i]); if (old.length) cv.className = 'coming'; holder.append(cv); if (old.length) { cv.offsetWidth; cv.className = ''; if (c !== 'sky') old.forEach(o => { o.className = 'coming'; }); setTimeout(() => old.forEach(o => o.remove()), 2600); } });
  day = look.day; root.dataset.light = day ? 'day' : 'night'; const v = { '--bg': look.bg, '--raise': look.raise, '--line': look.line, '--text': look.text, '--dim': look.dim, '--tint': look.tint, '--sky-ink': look.ink, '--sky-halo': look.halo }; for (const k in v) root.style.setProperty(k, v[k]); call('look', { bar: look.bar, bg: look.bg, text: look.dim }).catch(() => { }); tell();
}
export const away = on => { document.body.classList.toggle('live-away', on); fx?.wake(); };
// The park's name across the sky, lettered like a poster
export function parkName(who) { // whose page this is, and above it, small, the park in the picture
  const el = h('div', { class: 'park-name' }), draw = () => { const p = placeNow()?.park; el.parentElement?.classList.toggle('named', !!p); if (el.dataset.p === (p?.id || '')) return; el.dataset.p = p?.id || ''; el.style.setProperty('--n', Math.max(14, who.length + 12)); el.replaceChildren(...p ? [h('span', {}, `${p.name} ${p.kind || 'National Park'}`), h('b', {}, `${who}’s home page`)] : []); };
  const off = (f => { f = () => el.isConnected || !el.dataset.on ? draw() : gone(); return f; })(); let gone = () => { }; import('./outside.js').then(o => { gone = o.onLive(off); }); queueMicrotask(() => { el.dataset.on = '1'; draw(); }); return el;
}
