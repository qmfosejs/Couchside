// Looks a profile can choose. A theme is a stylesheet scoped to html[data-theme], a few window colors, and optionally its own posters.
import { h, art, call, covers } from './lib.js';
import { printed, marked } from './print.js';
import { startLive, stopLive, parkName, relight } from './live.js';
import { setTone, tone, onTone, deepen } from './tone.js';
import { startRoof, stopRoof, roof } from './rooftop.js';
import { startShop, stopShop, shop } from './shop-sky.js';
export const THEMES = [
  { id: 'classic', name: 'Classic', about: 'Your own little cinema, with your profile color', bar: '#0f0b16', bg: '#15101d', text: '#b5a9c2' },
  { id: 'live', name: 'National park', about: 'The park nearest you, painted, with your real sun, season and weather', accent: '#f2a93b', bar: '#0f1830', bg: '#131b36', text: '#b9c2d6' },
  { id: 'bookshop', name: 'Cozy bookshop', about: 'A painted shopfront and a sleepy cat, from sunrise to night', accent: '#f2b544', bar: '#0b3138', bg: '#123f48', text: '#d9e6dc', posters: 'travel' },
  { id: 'rooftop', name: 'Rooftop Dusk', about: 'A painted city at your own time of day and weather, with music videos on a billboard', accent: '#ffb02e', bar: '#101125', bg: '#15162e', text: '#b7badb' },
  { id: 'clean', name: 'Clean', about: 'Only the essentials: plain, quiet and quick, light or dark', bar: '#111314', bg: '#111314', text: '#a0a7ab' },
];
// Only for kid profiles
const KID = [{ id: 'kids', bar: '#8fd0ef', bg: '#a9def8', text: '#15324c', accent: '#ffc93c' }, { id: 'kidspace', bar: '#141238', bg: '#1c1a4a', text: '#c9c5f2', accent: '#ffd04d' }];
// How shows and movies are pictured, chosen apart from the theme. To add a style: draw(item) gives its poster. Only covers are drawn: episodes and Continue watching keep their real pictures.
// and look(sample) a small one for Settings. A theme can name the style that suits it best, used by people who leave it on “Match my theme”.
export const POSTERS = [
  { id: 'original', name: 'Original posters', about: 'The ones made for each title' },
  { id: 'travel', name: 'Travel posters', about: 'Each title’s own scene as a national park silkscreen, with its real place and year', draw: i => printed(i, 'travel') },
  { id: 'vintage', name: 'Vintage posters', about: 'The real poster as an old print: pulp, lithograph or paperback, by its age and kind', draw: i => printed(i, 'vintage') },
];
const suits = t => POSTERS.find(p => p.id === (t.posters || 'original'));
const SAMPLES = [{ name: 'The Long Orbit', year: 1956, look: 'litho', genres: ['Sci-Fi'], description: 'A rocket to a distant planet.', ref: 's1' }, { name: 'Harbor Town', year: 1938, look: 'pulp', genres: ['Drama'], description: 'A boat, the sea and a harbor.', ref: 's2' }, { name: 'Dust Trail', year: 1979, look: 'paperback', genres: ['Western'], description: 'A cowboy rides across the desert.', ref: 's3' }].map(x => ({ ...x, sample: true }));
export function posterChoices(me) { // what Settings offers, each with a small preview
  const fits = suits(THEMES.find(t => t.id === me.theme) || THEMES[0]), pics = s => s.draw ? SAMPLES.map(s.draw) : SAMPLES.map((x, n) => h('div', { class: `art plain p${n}` }, h('span', {}, x.name)));
  return [{ id: 'theme', name: 'Match my theme', about: `Now: ${fits.name.toLowerCase()}`, pics: pics(fits) }, ...POSTERS.map(s => ({ id: s.id, name: s.name, about: s.about, pics: pics(s) }))];
}
let now = THEMES[0], style = POSTERS[0];
let who = null; onTone(() => applyTheme(who));
const WHITE = { bar: '#ffffff', bg: '#ffffff', text: '#596066' }, windowsDark = matchMedia('(prefers-color-scheme:dark)'), cleanLight = () => (tone() || (windowsDark.matches ? 'night' : 'day')) === 'day'; windowsDark.addEventListener('change', () => { if (now.id === 'clean') applyTheme(who); });
const PAPER = { bar: '#efe8e0', bg: '#f7f3ee', text: '#5b5166' }; // Classic by day
export function applyTheme(me) {
  who = me; setTone(me?.tone);
  now = [...THEMES, ...KID].find(t => t.id === me?.theme) || THEMES[0]; style = POSTERS.find(p => p.id === me?.posters) || suits(now); const d = document.documentElement;
  d.dataset.hero = me?.hero || ({ classic: 'large', clean: 'small' }[now.id] || 'medium');
  if (now.id === 'classic') delete d.dataset.theme; else d.dataset.theme = now.id; const paper = now.id === 'classic' && !!me && tone() === 'day'; d.classList.toggle('paper', paper); const plain = now.id === 'clean' && cleanLight(); d.classList.toggle('plain', plain);
  if (me) d.style.setProperty('--accent', paper || plain ? deepen(me.color) : now.accent || me.color); else d.style.removeProperty('--accent');
  if (now.id === 'bookshop') startShop(me); else stopShop(); if (now.id === 'rooftop') startRoof(); else stopRoof();
  if (now.id === 'live') { startLive(); relight(); } else stopLive(); if (!['live', 'bookshop'].includes(now.id)) { call('look', paper ? PAPER : plain ? WHITE : { bar: now.bar, bg: now.bg, text: now.text }).catch(() => { }); }
}
export const posterStyle = () => style.id;
export const themed = () => now.id;

// The cover of a title, in the style this profile chose, with its small print
export const posterArt = i => marked(style.draw && !i.live ? style.draw(i) : art(covers(i), i.name), i);

// ---------- what stands behind the top of Home, whichever rows are shown ----------
export const homeFront = me => now.id === 'bookshop' ? shop() : now.id === 'rooftop' ? roof() : now.id === 'live' ? parkName(me.name) : now.id === 'classic' ? h('div', { class: 'cine', 'aria-hidden': 'true' }, h('i', { class: 'cine-night' }), h('i', { class: 'cine-day' }), h('i', { class: 'cine-glow' })) : null;
