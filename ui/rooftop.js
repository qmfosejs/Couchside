// Rooftop Dusk: a painted city that follows your sun and your weather. The same painting code dresses the Music scene in billboard.js.
import { h } from './lib.js';
import { lit } from './tone.js';
import { moment, weatherNow, watchOutside, weatherFx } from './outside.js';
const AT = 'assets/themes/rooftop/', CALM = matchMedia('(prefers-reduced-motion:reduce)'), pic = (kind, n) => `url(${AT}${kind}-${n}.webp)`;
const soft = (x, a, b) => { const f = Math.min(1, Math.max(0, (x - a) / (b - a))); return f * f * (3 - 2 * f); }, mix = (a, b, f) => a.map((x, i) => Math.round(x + (b[i] - x) * f)).join();
// On a picture 1600 wide. Windows are dark in the night picture and lit in the one at dusk. Lamps are the red lights on top of the towers
const KINDS = {
  city: { high: 686, windows: [[8, 426, 35, 38], [1259, 452, 21, 49], [1355, 481, 25, 47], [225, 491, 28, 30], [1409, 496, 28, 55], [546, 515, 22, 41], [382, 544, 26, 46], [230, 574, 30, 49], [1525, 637, 35, 48]], lamps: [[568, 47], [332, 113], [1243, 156]] },
  corner: { high: 900, windows: [], lamps: [[1476, 210]] },
};
// The height of the sun as this profile sees it: always day or always night if they chose so
export const sunHeight = () => lit(moment()).alt;
export function painting(kind, { rain = true } = {}) {
  const { high, windows, lamps } = KINDS[kind], box = ([x, y, w, t]) => ({ left: `${x / 16}%`, top: `${y / high * 100}%`, width: `${w / 16}%`, height: `${t / high * 100}%` });
  const night = h('i', { class: 'rt-pic' }), dusk = h('i', { class: 'rt-pic' }), day = h('i', { class: 'rt-pic' }), snow = h('i', { class: 'rt-pic' }), sky = h('canvas', { class: 'rt-sky', width: '480', height: String(Math.round(high * .168)) }), dull = h('i', { class: 'rt-dull' }), fog = h('i', { class: 'rt-fog' }), wet = h('i', { class: 'rt-wet' }), drops = h('canvas', { class: 'rt-drops' });
  const panes = windows.map(w => h('i', { style: { ...box(w), 'background-size': `${1600 / w[2] * 100}% ${high / w[3] * 100}%`, 'background-position': `${w[0] / (1600 - w[2]) * 100}% ${w[1] / (high - w[3]) * 100}%` } })), town = h('div', { class: 'rt-town' }, panes), tops = h('div', { class: 'rt-lamps' }, lamps.map(([x, y], i) => h('i', { style: { left: `${x / 16}%`, top: `${y / high * 100}%`, 'animation-delay': `${-i * 1.7}s` } })));
  const el = h('div', { class: `rt rt-${kind}`, 'aria-hidden': 'true', style: { 'aspect-ratio': `1600/${high}` } }, night, dusk, town, day, snow, dull, sky, tops, fog, wet, rain && drops), fx = rain ? weatherFx(drops, () => day.style.opacity > .5) : null; sky.style.maskImage = pic(kind, 'sky');
  let state = null, dead = false, resting = false, seen = false, timer = 0, prev = 0, glow = 0, nextGlow = 0, first = true;
  // A picture is only fetched when it is about to show
  const show = (e, n, o) => { if (o > 0 && !e.style.backgroundImage) e.style.backgroundImage = pic(kind, n); e.style.opacity = String(o); };
  const clouds = Array.from({ length: 14 }, (_, i) => ({ x: (i * .381) % 1.3, y: .1 + (i * .271) % .62, r: .5 + (i * .619) % .6, v: .6 + (i * .433) % .8 })), stars = Array.from({ length: 46 }, (_, i) => ({ x: (i * .6180339) % 1, y: (i * .3819) % .55, r: .4 + (i * .237) % .5, p: i }));
  function light(alt, w = {}) {
    const d = soft(alt, 1, 10), u = soft(alt, -11, -4), white = Math.min(1, Math.max(w.ground || 0, w.snow > .3 ? .85 : 0) * 1.3); state = { alt, w, d, u, white };
    show(night, 'night', u < 1 && white < 1 ? 1 : 0); show(dusk, 'dusk', d < 1 && white < 1 ? u : 0); show(day, 'day', white < 1 ? d : 0); show(snow, 'snow', white); snow.style.filter = `brightness(${(.74 + .26 * u + .3 * d).toFixed(2)}) saturate(${(1 - .35 * d).toFixed(2)})`;
    dull.style.opacity = String(Math.min(.55, Math.max(0, (w.cloud || 0) - .45) * (w.storm ? 1.1 : .75))); fog.style.opacity = String(Math.min(.95, (w.fog || 0) * 1.15)); fog.style.setProperty('--fog', mix([92, 98, 142], mix([150, 132, 170], [214, 224, 232], d).split(',').map(Number), u).replaceAll(',', ' ')); wet.style.opacity = String(w.rain ? .35 + .45 * Math.min(1, w.rain) : 0); tops.style.opacity = String(1 - d);
    for (const p of panes) if (u < 1 && !p.style.backgroundImage) p.style.backgroundImage = pic(kind, 'dusk'); town.style.opacity = String(white > .5 ? 0 : (1 - u) * (1 - d)); fx?.set({ rain: w.rain || 0, snow: w.snow || 0, wind: w.wind || 0 }); // a storm lights up the clouds slowly, in draw(), and never flashes
    el.dataset.time = d > .5 ? 'day' : u > .5 ? 'dusk' : 'night'; if (first) { first = false; requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('soft'))); } draw(performance.now()); wake();
  }
  function draw(t) {
    if (!state) return; const g = sky.getContext('2d'), W = sky.width, H = sky.height, { w, d, u } = state, dt = prev ? Math.min(400, t - prev) : 0; prev = t; g.clearRect(0, 0, W, H); const dark = (1 - u) * (1 - Math.min(1, (w.cloud || 0) * 1.1)) * (w.rain || w.snow ? 0 : 1);
    if (dark > .05) { g.fillStyle = '#f0efff'; for (const s of stars) { g.globalAlpha = dark * (.45 + .4 * Math.sin(t / 1500 + s.p * 2.4)); g.beginPath(); g.arc(s.x * W, s.y * H, s.r, 0, 7); g.fill(); } g.globalAlpha = 1; }
    if (w.storm && !CALM.matches) { if (t > nextGlow) { glow = t; nextGlow = t + 11000 + Math.random() * 14000; } const a = Math.sin(Math.PI * Math.min(1, (t - glow) / 3200)) * .34, x = (glow / 7 % 1) * W; if (a > .01) { const l = g.createRadialGradient(x, H * .4, 0, x, H * .4, H * .9); l.addColorStop(0, `rgba(196,190,240,${a})`); l.addColorStop(1, 'rgba(150,140,220,0)'); g.fillStyle = l; g.fillRect(0, 0, W, H); } }
    const many = Math.round(clouds.length * Math.min(1, w.cloud || 0)), c = mix(mix([44, 46, 88], [150, 108, 158], u).split(',').map(Number), w.rain || w.storm ? [176, 186, 202] : [250, 251, 253], d), a = .17 + .16 * (w.cloud || 0);
    for (let i = 0; i < many; i++) { const k = clouds[i]; if (!CALM.matches) k.x += dt / 1000 * (.0012 + (w.wind || 4) * .00008) * k.v; if (k.x > 1.25) k.x = -.25; for (let j = 0; j < 5; j++) { const r = H * (.1 + .07 * ((i + j) % 3)) * k.r * 1.5, x = k.x * W + (j - 2) * r * 1.15, y = k.y * H + (j % 2 ? -1 : 1) * r * .18, l = g.createRadialGradient(x, y, 0, x, y, r * 1.5); l.addColorStop(0, `rgba(${c},${a})`); l.addColorStop(1, `rgba(${c},0)`); g.fillStyle = l; g.save(); g.translate(0, y * .45); g.scale(1, .55); g.fillRect(x - r * 1.5, y - r * 1.5, r * 3, r * 3); g.restore(); } }
  }
  // One window at a time goes on or off, now and then
  let turn = 0; const window1 = () => { const p = panes[Math.floor(Math.random() * panes.length)]; p?.classList.toggle('on'); }; panes.forEach((p, i) => p.classList.toggle('on', i % 3 === 0));
  const awake = () => seen && !dead && !resting && !document.hidden && !document.documentElement.classList.contains('asleep');
  const beat = () => { timer = 0; if (!awake()) return; draw(performance.now()); if (++turn % 60 === 0) window1(); timer = setTimeout(beat, 110); };
  const wake = () => { el.classList.toggle('still', !awake()); fx?.wake(); if (awake() && !timer && !CALM.matches) { prev = 0; timer = setTimeout(beat, 110); } };
  const eye = new IntersectionObserver(l => { seen = l.at(-1).isIntersecting; wake(); }); eye.observe(el); document.addEventListener('visibilitychange', wake); const nap = new MutationObserver(wake); nap.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return { el, light, wake, rest(v) { resting = !!v; wake(); }, stop() { dead = true; clearTimeout(timer); eye.disconnect(); nap.disconnect(); fx?.stop(); document.removeEventListener('visibilitychange', wake); } };
}
// ---------- behind the top of Home ----------
let on = false, end = null; const fronts = new Set(), draw = () => { for (const f of fronts) f(); };
export function startRoof() { if (on) return draw(); on = true; watchOutside(draw).then(s => { if (on) end = s; else s(); }); }
export function stopRoof() { if (!on) return; on = false; end?.(); end = null; for (const f of fronts) f.over(); fronts.clear(); }
export function roof() {
  const p = painting('city'), el = h('div', { class: 'city' }, p.el); let was = false;
  const f = () => { if (el.isConnected) was = true; else if (was) { f.over(); fronts.delete(f); return; } p.light(sunHeight(), weatherNow()); }; f.over = () => p.stop(); for (const o of [...fronts]) o(); fronts.add(f); f(); return el;
}
