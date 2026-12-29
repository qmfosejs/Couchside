// Couch time: four popcorn tubs that fill up with hours watched.
import { h, call } from './lib.js';
import { themed } from './themes.js';
import { vase, words, SYMBOLS, bees } from './bouquet.js';
import { plant, plantFor, plantWords, symbols } from './plant.js';
import { house, houseWords, LIGHTS } from './houses.js';
import { onLive } from './outside.js';
let kind = 'apple'; const dark = () => document.documentElement.dataset.light === 'night';
const TUB = 'assets/themes/classic/tub.webp', PIECES = (() => { // a heap that grows out of the tub, listed from the bottom up
  const out = []; let n = 7; const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (let r = 0; r < 7; r++) { const w = 92 * Math.sqrt(1 - (r / 7.4) ** 2), c = Math.max(2, Math.round(w / 12.5)), line = []; for (let i = 0; i < c; i++) { const t = c > 1 ? i / (c - 1) * 2 - 1 : 0; line.push([80 + t * (w / 2 - 5) + rnd() * 5 - 2.5, 69 - r * 8.6 - t * t * 5 + rnd() * 5 - 2.5, Math.floor(rnd() * 360)]); } out.push(...line.sort(() => rnd() - 0.5)); }
  return out;
})();
export const hours = s => s < 60 ? '0 min' : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(s < 36000 ? 1 : 0).replace(/\.0$/, '')} ${Math.abs(s / 3600 - 1) < 0.05 ? 'hour' : 'hours'}`;
let poured = false;
export const SHAPES = `<symbol id="choc" viewBox="-12 -12 24 24" overflow="visible" width="24" height="24" x="-12" y="-12"><rect x="-8" y="-7" width="16" height="15" rx="2.500" fill="#4a2411"/><rect x="-8" y="-8.500" width="16" height="14" rx="2.500" fill="#84492a"/><rect x="-5" y="-6" width="10" height="9" rx="1.500" fill="#a2623c"/><path d="M-3.500 -4.300h6" stroke="#d29a70" stroke-width="1.300" stroke-linecap="round"/></symbol><symbol id="mallow" viewBox="-12 -12 24 24" overflow="visible" width="24" height="24" x="-12" y="-12"><path d="M-8 -4c0-6 16-6 16 0v7c0 6-16 6-16 0z" fill="#f3b9c6"/><path d="M-8 -4c0-6 16-6 16 0v4.500c0 6-16 6-16 0z" fill="#ffe3e8"/><ellipse cy="-4.300" rx="7.200" ry="3.300" fill="#fffafa"/></symbol>`;
function tub(label, { t, s = 0, y, full }, open, n) {
  const all = t + y, k = all < 60 ? 0 : Math.min(PIECES.length, Math.max(1, Math.round(all / full * PIECES.length))), yt = Math.round(k * y / (all || 1)), sh = Math.round(k * s / (all || 1)), left = { mallow: yt, choc: sh, kernel: k - yt - sh };
  // The three kinds are mixed evenly through the pile
  const kinds = PIECES.slice(0, k).map((_, i) => { let best = 'kernel', most = -1; for (const [n, total] of [['kernel', k - yt - sh], ['choc', sh], ['mallow', yt]]) { const due = left[n] / (total || 1); if (left[n] > 0 && due + total * 1e-6 > most) { most = due + total * 1e-6; best = n; } } left[best]--; return best; });
  const kernels = PIECES.slice(0, k).map(([x, py, a], i) => `<g class="k" style="--d:${i * 11}ms"><use href="#${kinds[i]}" transform="translate(${x.toFixed(1)} ${py.toFixed(1)}) rotate(${kinds[i] === 'mallow' ? a % 50 - 25 : a})"/></g>`).join('');
  const pic = h('div', { class: 'tub-pic', 'aria-hidden': 'true' }), text = `${hours(Math.max(0, t - s))} of movies, ${hours(s)} of shows, ${hours(y)} of YouTube`;
  if (themed() === 'bookshop') pic.innerHTML = vase(n, { all, full, movies: Math.max(0, t - s), shows: s, tube: y }); else if (themed() === 'live') pic.innerHTML = plant(n, kind, { full, movies: Math.max(0, t - s), shows: s, tube: y }); else if (themed() === 'rooftop') pic.innerHTML = house(n, { all, full, movies: Math.max(0, t - s), shows: s, tube: y }); else pic.innerHTML = `<svg viewBox="0 0 160 190"><image href="${TUB}" x="27" y="48" width="106" height="140"/>${kernels}<image href="${TUB}" x="27" y="48" width="106" height="140" style="clip-path:path('M0 12Q3 25 53 27Q103 25 106 12L106 140L0 140z')"/></svg>`;
  return h('button', { class: 'tub', title: `${text}. Press to see what`, onclick: open }, pic, h('div', { class: 'cap' }, h('strong', {}, hours(all)), h('span', {}, label)), h('span', { class: 'sr' }, text));
}
const line = s => { const year = (s.year.t + s.year.y) / 3600; if (themed() === 'bookshop' && words(year)) return words(year); if (themed() === 'live' && plantWords(year, kind)) return plantWords(year, kind); if (themed() === 'rooftop') return houseWords(year);
  if (year < 0.02) return 'Counting starts now. Watch something and the tubs begin to fill.';
  if (year < 2) return `That is ${Math.round(year * 60)} minutes so far. The popcorn is still warm.`;
  if (year < 24) return `Enough for ${Math.floor(year / 2)} two-hour ${Math.floor(year / 2) === 1 ? 'movie' : 'movies'} this year.`;
  return `That adds up to ${(year / 24).toFixed(1)} full days on the couch this year.`; };
export const couchPlant = () => kind;
export function couchTime(open = () => { }) {
  const slot = h('section', { class: 'row couch' });
  slot.refresh = async () => {
    const [s, place] = await Promise.all([call('watchStats').catch(() => null), themed() === 'live' ? call('placeGet').catch(() => null) : null]); if (!s) return; kind = plantFor(place);
    const box = h('div', { class: `tubs${poured ? '' : ' pour'}` }, [['Today', 'today'], ['This week', 'week'], ['This month', 'month'], ['This year', 'year']].map(([l, n], i) => tub(l, s[n], () => open(n), i)), themed() === 'bookshop' ? h('i', { hidden: true }) : null); slot.classList.toggle('vases', themed() === 'bookshop'); slot.classList.toggle('plants', themed() === 'live'); slot.classList.toggle('houses', themed() === 'rooftop');
    const defs = h('div', { class: 'defs' }); defs.innerHTML = '<svg width="0" height="0">' + (themed() === 'bookshop' ? SYMBOLS + '</svg>' : themed() === 'live' ? symbols(kind, dark()) + '</svg>' : themed() === 'rooftop' ? LIGHTS + '</svg>' : SHAPES + '<symbol id="kernel" viewBox="-12 -12 24 24" overflow="visible" width="24" height="24" x="-12" y="-12"><circle cx="-4" cy="-3" r="5.500"/><circle cx="4" cy="-3.500" r="5"/><circle cx="0.500" cy="4" r="5.500"/><circle class="hull" cx="0" cy="-0.500" r="2.200"/></symbol></svg>');
    slot.replaceChildren(defs, h('header', {}, h('h2', {}, 'Couch time'), h('div', { class: 'legend' }, [['kernel', 'Movies'], ['choc', 'Shows'], ['mallow', 'YouTube']].map(([n, l]) => { const x = h('span', {}); x.innerHTML = `<svg class="bit" viewBox="-12 -12 24 24" aria-hidden="true"><g class="k"><use href="#${n}"/></g></svg>`; x.append(l); return x; }))), box, h('p', { class: 'note' }, line(s)));
    new IntersectionObserver((e, o) => { if (e.some(x => x.isIntersecting)) { box.classList.add('go'); poured = true; o.disconnect(); } }, { threshold: 0.3 }).observe(box); if (themed() === 'bookshop') bees(slot);
  };
  // butterflies turn into glow bugs at dusk
  if (themed() === 'live') { let was = dark(), seen = false; const off = onLive(() => { if (slot.isConnected) seen = true; else { if (seen) off(); return; } if (dark() !== was) { was = dark(); slot.refresh(); } }); }
  slot.refresh(); return slot;
}
