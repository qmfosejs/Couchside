// The bookshop through the day: sunrise, day, sunset and night by the real sun, or whichever one you keep, and your weather outside it.
import { tone } from './tone.js';
import { h, call } from './lib.js';
import { cat } from './cat.js';
import { moment, weatherNow, watchOutside, weatherFx, trialNow } from './outside.js';
export const HOURS = [['auto', 'Follow the sun'], ['dawn', 'Sunrise'], ['day', 'Day'], ['dusk', 'Sunset'], ['night', 'Night']];
const root = document.documentElement, WINDOW = { dawn: ['#152b35', '#243f4a'], day: ['#0f4246', '#1b5c5e'], dusk: ['#102422', '#1c3533'], night: ['#071422', '#0c1e31'] };
let me = {}, on = false, stop = null, hour = null; const fronts = new Set();
const hourOf = () => { const t = tone(); if (t === 'night') return 'night'; if (t === 'day') return ['dawn', 'dusk'].includes(me.shopHour) ? me.shopHour : 'day'; if (me.shopHour && me.shopHour !== 'auto') return me.shopHour; const m = moment(); return m.alt < -5 ? 'night' : m.alt > 9 ? 'day' : m.morning ? 'dawn' : 'dusk'; };
function draw() { if (!on) return; const now = trialNow()?.hour || hourOf(); if (now !== hour) { hour = now; root.dataset.hour = now; call('look', { bar: WINDOW[now][0], bg: WINDOW[now][1], text: '#d9e6dc' }).catch(() => { }); } for (const f of fronts) f(); }
export function startShop(who) { me = who || {}; if (on) return draw(); on = true; hour = null; draw(); watchOutside(draw).then(s => { if (on) stop = s; else s(); }); }
export function stopShop() { if (!on) return; on = false; stop?.(); stop = null; hour = null; fronts.clear(); delete root.dataset.hour; }
document.addEventListener('visibilitychange', () => { for (const f of fronts) f(); });
export function shop() {
  const art = h('div', { class: 'front-art' }), snow = h('div', { class: 'front-snow' }), dull = h('div', { class: 'front-dull' }), fog = h('div', { class: 'front-fog' }), cv = h('canvas', { class: 'front-fx' }), el = h('div', { class: 'front' }, art, snow, dull, fog, cv, cat()), fx = weatherFx(cv, () => false); let shown = null;
  const f = () => {
    if (!el.isConnected && el.dataset.on) { fronts.delete(f); fx.stop(); return; } if (el.isConnected) el.dataset.on = '1';
    if (hour && hour !== shown) { const pic = h('div', { class: shown ? 'coming' : '', style: { 'background-image': `url(assets/themes/cozy-bookshop/${hour}.webp)` } }), old = [...art.children]; shown = hour; art.append(pic); if (old.length) { const i = new Image(); i.onload = i.onerror = () => { pic.offsetWidth; pic.className = ''; setTimeout(() => old.forEach(o => o.remove()), 2600); }; i.src = `assets/themes/cozy-bookshop/${hour}.webp`; } }
    const w = me.shopWeather === false ? { cloud: 0, fog: 0, rain: 0, snow: 0, storm: false, ground: 0, wind: 0 } : weatherNow(), white = Math.max(w.ground || 0, w.snow > .3 ? .8 : 0);
    snow.style.opacity = Math.min(1, white * 1.3); fog.style.opacity = w.fog || 0; dull.style.opacity = Math.max(0, w.cloud - .45) * (w.storm ? .85 : .45); fx.set({ rain: w.rain, snow: w.snow, storm: w.storm, wind: w.wind });
  }; fronts.add(f); queueMicrotask(() => requestAnimationFrame(f)); f(); return el;
}
