// Looks a profile can choose. A theme is a stylesheet scoped to html[data-theme], a few window colors, and optionally its own posters.
import { h, art, call } from './lib.js';
import { scene } from './scenes.js';
import { startLive, stopLive, parkName } from './live.js';
import { startShop, stopShop, shop } from './shop-sky.js';
export const THEMES = [
  { id: 'classic', name: 'Classic', about: 'Dark, with your profile color', dots: ['#15101d', '#241b31', '#ffb52e'], bar: '#0f0b16', bg: '#15101d', text: '#b5a9c2' },
  { id: 'live', name: 'National park', about: 'A poster of the park nearest you, changing with the real sun, season and weather', dots: ['#5fa9d0', '#f9b46c', '#24564a'], accent: '#f2a93b', bar: '#0f1830', bg: '#131b36', text: '#b9c2d6' },
  { id: 'bookshop', name: 'Cozy bookshop', about: 'A painted shopfront and a sleepy cat, from sunrise to night', dots: ['#1d7a7e', '#e8902a', '#f6dca6'], accent: '#f2b544', bar: '#0b3138', bg: '#123f48', text: '#d9e6dc', posters: 'travel' },
];
// Only for kid profiles
const KID = [{ id: 'kids', bar: '#8fd0ef', bg: '#a9def8', text: '#15324c', accent: '#ffc93c' }, { id: 'kidspace', bar: '#141238', bg: '#1c1a4a', text: '#c9c5f2', accent: '#ffd04d' }];
// How shows and movies are pictured, chosen apart from the theme. To add a style: draw(item) gives its poster. Only covers are drawn: episodes and Continue watching keep their real pictures.
// and look(sample) a small one for Settings. A theme can name the style that suits it best, used by people who leave it on “Match my theme”.
export const POSTERS = [
  { id: 'original', name: 'Original posters', about: 'The ones made for each title' },
  { id: 'travel', name: 'Travel posters', about: 'An original scene drawn for each title', draw: i => travel(i) },
];
const suits = t => POSTERS.find(p => p.id === (t.posters || 'original'));
const SAMPLES = [{ name: 'The Long Orbit', year: 2024, genres: ['Sci-Fi'], description: 'An astronaut alone on a distant planet.', ref: 's1' }, { name: 'Harbor Town', year: 2021, genres: ['Drama'], description: 'A fisherman returns to the sea and the harbor where he grew up.', ref: 's2' }, { name: 'Dust Trail', year: 2019, genres: ['Western'], description: 'A cowboy rides across the desert.', ref: 's3' }];
export function posterChoices(me) { // what Settings offers, each with a small preview
  const fits = suits(THEMES.find(t => t.id === me.theme) || THEMES[0]), pics = s => s.draw ? SAMPLES.map(s.draw) : SAMPLES.map((x, n) => h('div', { class: `art plain p${n}` }, h('span', {}, x.name)));
  return [{ id: 'theme', name: 'Match my theme', about: `Now: ${fits.name.toLowerCase()}`, pics: pics(fits) }, ...POSTERS.map(s => ({ id: s.id, name: s.name, about: s.about, pics: pics(s) }))];
}
let now = THEMES[0], style = POSTERS[0];
export function applyTheme(me) {
  now = [...THEMES, ...KID].find(t => t.id === me?.theme) || THEMES[0]; style = POSTERS.find(p => p.id === me?.posters) || suits(now); const d = document.documentElement;
  if (now.id === 'classic') delete d.dataset.theme; else d.dataset.theme = now.id;
  if (me) d.style.setProperty('--accent', now.accent || me.color); else d.style.removeProperty('--accent');
  if (now.id === 'bookshop') startShop(me); else stopShop();
  if (now.id === 'live') startLive(); else stopLive(); if (!['live', 'bookshop'].includes(now.id)) { call('look', { bar: now.bar, bg: now.bg, text: now.text }).catch(() => { }); }
}
export const themed = () => now.id;

// ---------- travel posters: an original scene drawn for each title from its description and genres ----------
const drawings = new Map(), picture = (i, wide) => { const k = `${i.ref || i.name}|${wide ? 1 : 0}|${(i.description || '').length}`; let d = drawings.get(k); if (!d) { const s = scene(i, wide); d = { src: `data:image/svg+xml;utf8,${encodeURIComponent(s.svg)}`, accent: s.accent }; if (drawings.size > 500) drawings.clear(); drawings.set(k, d); } return d; };
// The largest lettering at which the title, wrapped, fits under the scene. Sizes are hundredths of the poster's width
function fit(words, w, tall, most, run) { for (let s = most; s > 4.6; s -= 0.25) { let lines = 1, x = 0; const wide = words.map(a => a.length * s * run); if (Math.max(...wide) > w) continue; for (const a of wide) { if (x && x + s * 0.5 + a > w) { lines++; x = a; } else x += (x ? s * 0.5 : 0) + a; } if (lines * s * 1.22 <= tall) return s; } return 4.6; }
export const posterArt = i => style.draw && !i.live ? style.draw(i) : art(i.poster, i.name);
function travel(i) {
  const d = picture(i, false), name = i.name.replace(/\s+/g, ' ').trim();
  return h('div', { class: 'art travel', style: { '--ink': d.accent, '--t': fit(name.split(' '), 84, 25, 10.5, 0.98).toFixed(2) } }, h('img', { src: d.src, alt: '', loading: 'lazy' }), h('span', { class: 'travel-text' }, h('b', {}, name), h('small', {}, [i.genres?.[0], i.year].filter(Boolean).join('  '))));
}

// ---------- what stands behind the top of Home, whichever rows are shown ----------
export const homeFront = () => now.id === 'bookshop' ? shop() : now.id === 'live' ? parkName() : null;
