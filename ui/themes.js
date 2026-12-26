// Looks a profile can choose. A theme is a stylesheet scoped to html[data-theme], a few window colors, and optionally its own posters.
import { h, art, call } from './lib.js';
import { scene } from './scenes.js';
export const THEMES = [
  { id: 'classic', name: 'Classic', about: 'Dark, with your profile color', dots: ['#15101d', '#241b31', '#ffb52e'], bar: '#0f0b16', bg: '#15101d', text: '#b5a9c2' },
  { id: 'bookshop', name: 'Cozy bookshop', about: 'Bottle green, walnut shelves and lamplight', dots: ['#12302a', '#5d3820', '#e9b04e'], accent: '#e9b04e', bar: '#0a1a17', bg: '#10251f', text: '#cbbf9c', posters: 'travel' },
];
// Only for kid profiles
const KID = [{ id: 'kids', bar: '#8fd0ef', bg: '#a9def8', text: '#15324c', accent: '#ffc93c' }, { id: 'kidspace', bar: '#141238', bg: '#1c1a4a', text: '#c9c5f2', accent: '#ffd04d' }];
// How shows and movies are pictured, chosen apart from the theme. To add a style: draw(item) gives its poster, still(item) the wide picture,
// and look(sample) a small one for Settings. A theme can name the style that suits it best, used by people who leave it on “Match my theme”.
export const POSTERS = [
  { id: 'original', name: 'Original posters', about: 'The ones made for each title' },
  { id: 'travel', name: 'Travel posters', about: 'An original scene drawn for each title', draw: i => travel(i), still: i => h('div', { class: 'art travel' }, h('img', { src: picture(i, true).src, alt: '', loading: 'lazy' })) },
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
  call('look', { bar: now.bar, bg: now.bg, text: now.text }).catch(() => { });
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
// The continue watching row gets the same scene, laid out wide
export const stillArt = (src, i) => style.still && !i.live ? style.still(i) : art(src, i.name);

// ---------- the shop window beside the popcorn ----------
export function shopWindow() {
  if (now.id !== 'bookshop') return '';
  let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, pick = a => a[Math.floor(r() * a.length)], C = ['#8f3a26', '#c8702f', '#d9a441', '#e7d3a1', '#2f6258', '#1f4640', '#5a3a52', '#93a08a', '#b5523a', '#6d4a2c'];
  const books = (x0, x1, y) => { let x = x0, o = ''; while (x < x1 - 9) { if (r() < 0.07) { x += 9 + r() * 10; continue; } const w = 6 + r() * 8, t = 34 + r() * 21, c = pick(C), lean = r() < 0.08; if (x + w > x1) break; o += `<g${lean ? ` transform="rotate(${(5 + r() * 5).toFixed(1)} ${(x + w).toFixed(1)} ${y})"` : ''}><rect x="${x.toFixed(1)}" y="${(y - t).toFixed(1)}" width="${w.toFixed(1)}" height="${t.toFixed(1)}" rx="1" fill="${c}"/>${r() < 0.6 ? `<path d="M${(x + 1.5).toFixed(1)} ${(y - t + 7).toFixed(1)}h${(w - 3).toFixed(1)}M${(x + 1.5).toFixed(1)} ${(y - 8).toFixed(1)}h${(w - 3).toFixed(1)}" stroke="#f3dfae" stroke-opacity=".6"/>` : ''}</g>`; x += w + 0.8 + (lean ? 5 : 0); } return o; };
  const lamp = (x, l) => `<path d="M${x} 34v${l}" stroke="#1a120c" stroke-width="2"/><ellipse cx="${x}" cy="${46 + l}" rx="66" ry="58" fill="url(#glow)"/><path d="M${x - 17} ${42 + l}q2-15 17-15t17 15z" fill="#23423a"/><ellipse cx="${x}" cy="${43 + l}" rx="8" ry="5" fill="#fff0c4"/>`;
  const vine = (x, y, n) => Array.from({ length: n }, (_, i) => { const a = i / (n - 1) * Math.PI * 1.3 - 0.25 * Math.PI + (r() - 0.5) * 0.4, l = 17 + r() * 17, ex = x - Math.cos(a) * l, ey = y - Math.sin(a) * l * 0.9; return `<path d="M${x} ${y}Q${(x + ex) / 2 + 5} ${(y + ey) / 2 - 8} ${ex} ${ey}q-3 7-9 6 0-6 9-6" fill="${pick(['#4f7d4b', '#3d6b45', '#6d9355'])}"/>`; }).join('') + `<path d="M${x - 12} ${y}h24l-3 18h-18z" fill="#b5613a"/>`;
  const bulbs = Array.from({ length: 13 }, (_, i) => { const x = 22 + i * 43, y = 38 + Math.sin(i / 12 * Math.PI) * 15 + (i % 2) * 3; return `<circle cx="${x}" cy="${y}" r="8" fill="#ffcf7a" opacity=".22"/><circle cx="${x}" cy="${y}" r="2.6" fill="#ffe9b8"/>`; }).join('');
  const t = document.createElement('template'); t.innerHTML = `<svg class="shop" viewBox="0 0 560 306" aria-hidden="true"><defs><radialGradient id="glow"><stop stop-color="#ffd98c" stop-opacity=".75"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient><linearGradient id="room" x2="0" y2="1"><stop stop-color="#7d4a25"/><stop offset="1" stop-color="#4b2a16"/></linearGradient><linearGradient id="wood" x2="0" y2="1"><stop stop-color="#7a4b2b"/><stop offset="1" stop-color="#3e2414"/></linearGradient></defs>
  <rect width="560" height="306" rx="4" fill="#3a2213"/><rect x="12" y="14" width="536" height="264" fill="url(#room)"/><rect x="12" y="14" width="536" height="264" fill="#ffcf7a" opacity=".07"/>
  ${books(20, 262, 116)}${books(330, 540, 116)}${books(20, 190, 194)}${books(250, 540, 194)}${books(20, 330, 270)}${books(452, 540, 270)}
  <path d="M12 118h536M12 196h536" stroke="url(#wood)" stroke-width="7"/><path d="M12 119h536M12 197h536" stroke="#2c190d" stroke-width="7"/><path d="M12 115.500h536M12 193.500h536" stroke="#9a6438" stroke-width="1.500"/>
  <rect x="272" y="50" width="48" height="58" fill="#c08a35"/><rect x="277" y="55" width="38" height="48" fill="#2f5a52"/><path d="M277 90l13-15 9 9 8-11 8 12v18h-38z" fill="#d98a4a"/><circle cx="304" cy="66" r="5" fill="#f3dfae"/>
  ${vine(220, 178, 12)}${lamp(150, 26)}${lamp(410, 16)}
  <path d="M352 272c-9-22 4-44 23-47l1-17 9 8c4-1 8-1 11 0l9-8 1 17c5 5 5 13 0 18 14 8 17 20 15 29z" fill="#c2662c"/><path d="M364 272c0-12 9-19 17-19s15 7 15 19z" fill="#f0dcb4"/><path d="M349 271c-20 3-32-5-29-17 2-8 11-8 12-2-1 9 9 9 20 7z" fill="#a9531f"/><path d="M382 229l3 2M398 229l-3 2M390 234v2" stroke="#2a150a" stroke-width="2" stroke-linecap="round"/>
  <g fill="none" stroke="url(#wood)" stroke-width="7"><path d="M146 14v264M280 14v264M414 14v264"/></g><path d="M12 146h536" stroke="#4a2c1a" stroke-width="5"/><rect x="6" y="8" width="548" height="272" rx="3" fill="none" stroke="url(#wood)" stroke-width="13"/>
  <path d="M12 36q134 34 268 16t268-14" fill="none" stroke="#1a120c" stroke-width="1.300"/>${bulbs}<path d="M30 20l80 0-92 200v-190z" fill="#fff" opacity=".045"/><path d="M300 20h60l-120 252h-60z" fill="#fff" opacity=".035"/>
  <rect y="280" width="560" height="26" rx="3" fill="url(#wood)"/><path d="M0 282h560" stroke="#a9713f" stroke-width="2"/></svg>`;
  return t.content.firstChild;
}
