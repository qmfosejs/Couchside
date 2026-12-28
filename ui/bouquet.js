// The bookshop's take on couch time: flowers in painted vases instead of snacks in tubs, and the bees that come for them.
import { h } from './lib.js';
export const FLOWERS = ['sunflower', 'daisy', 'tulip'];
const img = (n, s, extra = '') => `<image href="art/${n}.webp" x="${-s / 2}" y="${-s / 2}" width="${s}" height="${s}" ${extra}/>`;
// The same names the snacks use, so everything that lists them shows flowers
export const SYMBOLS = [['kernel', 'sunflower'], ['choc', 'daisy'], ['mallow', 'tulip']].map(([id, f]) => `<symbol id="${id}" viewBox="-12 -12 24 24" overflow="visible" width="24" height="24" x="-12" y="-12">${img(f, 23)}</symbol>`).join('');
// Where each flower goes, first to last: middle first, then out to the sides, tall ones behind. [x, y, tilt]
const SPOTS = [[80, 40, 0], [54, 52, -13], [107, 50, 13], [68, 22, -5], [95, 20, 6], [36, 38, -21], [125, 37, 21], [80, 68, 2], [48, 24, -15], [113, 22, 15], [30, 62, -28], [131, 62, 28], [58, 78, -12], [103, 78, 12], [80, 4, 0], [40, 80, -24], [121, 81, 24]];
// The vases stand on one line. Each is drawn twice: whole behind the stems, and from its front lip down before them. [width, height, how far down the front lip is]
const POTS = [[58, 85, .05], [37, 94, .055], [67, 83, .1], [62, 88, .11]], pot = (i, back) => { const [w, h, lip] = POTS[i], y = 190 - h, u = `x="${80 - w / 2}" y="${y}" width="${w}" height="${h}" href="assets/themes/cozy-bookshop/vase${i + 1}.webp" preserveAspectRatio="none"`; return back ? `<image ${u}/>` : `<image ${u} style="clip-path:inset(${lip * 100}% 0 0 0)"/>`; };
export function vase(n, { all, full, movies, shows, tube }) {
  const count = all < 60 ? 0 : Math.min(SPOTS.length, Math.max(1, Math.round(1 + (all / full) * (SPOTS.length - 1)))), left = [['sunflower', movies], ['daisy', shows], ['tulip', tube]].map(([f, s]) => ({ f, share: s / (all || 1), got: 0 })).filter(x => x.share > 0), kinds = [];
  for (let i = 0; i < count; i++) { left.sort((a, b) => (b.share * (i + 1) - b.got) - (a.share * (i + 1) - a.got)); left[0].got++; kinds.push(left[0].f); } // each kind by its share of the time
  const size = { sunflower: 45, daisy: 36, tulip: 34 }, order = kinds.map((f, i) => ({ f, i, p: SPOTS[i] })).sort((a, b) => a.p[1] - b.p[1]), grow = i => `style="--d:${i * 90}ms"`;
  const stems = order.map(({ p: [x, y], i }) => `<path class="stem" ${grow(i)} d="M80 116Q${(80 + (x - 80) * .35).toFixed(1)} ${(y + 124) / 2} ${x} ${y + 6}" stroke="${['#3f7a40', '#2f6638', '#5a9a4c'][i % 3]}"/>`).join(''), leaves = count ? [[62, 98, -52, 30], [99, 97, 8, 30], ...count > 5 ? [[44, 92, -70, 26], [117, 91, 28, 26]] : []].map(([x, y, a, s]) => `<g transform="translate(${x} ${y}) rotate(${a})">${img('leaf', s)}</g>`).join('') : '';
  return `<svg viewBox="0 -14 160 204">${pot(n % 4, true)}${stems}${leaves}${order.map(({ f, i, p: [x, y, a] }) => `<g transform="translate(${x} ${y}) rotate(${a})"><g class="bloom" data-x="${x}" data-y="${y}" ${grow(i)}><g class="nod" style="--n:${(i * 7 % 5) * -.9}s">${img(f === 'tulip' && i % 2 ? 'tulip2' : f, size[f], 'preserveAspectRatio="xMidYMid meet"')}</g></g></g>`).join('')}${pot(n % 4, false)}</svg>`;
}
export const words = year => year < 0.02 ? 'Counting starts now. Watch something and the vases begin to fill.' : year < 2 ? `That is ${Math.round(year * 60)} minutes so far. The first flowers are in.` : null;
// Now and then a bee flies in, gathers pollen from a flower or two, and leaves
const BEE = '<svg viewBox="0 0 40 34" aria-hidden="true"><g class="wings"><ellipse cx="17" cy="9" rx="6" ry="9" transform="rotate(-24 17 9)"/><ellipse cx="25" cy="9" rx="5.500" ry="8.500" transform="rotate(20 25 9)"/></g><ellipse cx="20" cy="21" rx="12.500" ry="8.500" fill="#f5b829"/><path d="M15 13.200q-3 7.800 0 15.600h4.200q-3-7.800 0-15.600zM23.500 12.900q-2.500 8 0 16.200l4-1.400q-2-6.700 0-13.400z" fill="#3a2412"/><circle cx="32" cy="20" r="5.200" fill="#3a2412"/><circle cx="33.600" cy="18.700" r="1.300" fill="#fff"/><path d="M34 15.500q2-4 4.500-4M32 15q.5-4 3-5.500" stroke="#3a2412" stroke-width="1.200" fill="none" stroke-linecap="round"/></svg>';
export function bees(slot) {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return; clearTimeout(slot.beeTimer); const later = ms => { slot.beeTimer = setTimeout(visit, ms); };
  async function visit() {
    if (!slot.isConnected) return; const flowers = [...slot.querySelectorAll('.bloom')]; if (!flowers.length || document.hidden || document.querySelector('.modal,.sheet') || slot.getBoundingClientRect().bottom < 120) return later(9000); const n = flowers.length > 8 && Math.random() < .45 ? 2 : 1; await Promise.all(Array.from({ length: n }, (_, i) => new Promise(r => setTimeout(r, i * 1300)).then(() => fly(flowers)))); later(9000 + Math.random() * 17000);
  }
  async function fly(flowers) {
    const bee = h('div', { class: 'bee' }), base = slot.getBoundingClientRect(), W = base.width, spot = f => { const b = f.getBoundingClientRect(), s = slot.getBoundingClientRect(); return [b.x - s.x + b.width / 2 - 13, b.y - s.y + b.height * .42 - 15]; }; bee.innerHTML = BEE; slot.append(bee); let at = [Math.random() < .5 ? -50 : W + 50, 60 + Math.random() * 130], face = 1;
    const go = async (to, ms) => { const a = at, turn = to[0] >= a[0] ? 1 : -1, bend = (Math.random() - .5) * 130, steps = 26, frames = Array.from({ length: steps + 1 }, (_, i) => { const t = i / steps, k = t * t * (3 - 2 * t), x = a[0] + (to[0] - a[0]) * k, y = a[1] + (to[1] - a[1]) * k + Math.sin(t * Math.PI) * -Math.abs(bend) * .6 + Math.sin(t * 21) * 7 * (1 - t); return { transform: `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scaleX(${turn}) rotate(${(Math.sin(t * 17) * 8 * (1 - t)).toFixed(1)}deg)` }; }); face = turn; const m = bee.animate(frames, { duration: ms, fill: 'forwards' }); await m.finished.catch(() => { }); at = to; };
    const stops = [...flowers].sort(() => Math.random() - .5).slice(0, Math.random() < .5 ? 2 : 1);
    for (const f of stops) { if (!f.isConnected || !slot.isConnected) break; const to = spot(f); await go(to, 1500 + Math.hypot(to[0] - at[0], to[1] - at[1]) * 4.2); bee.classList.add('busy'); f.classList.add('visited'); const [x, y] = to; await bee.animate([0, 5, -4, 6, 0].map((d, i) => ({ transform: `translate(${x + d}px,${y + (i % 2 ? 3 : 0)}px) scaleX(${i === 2 ? -face : face}) rotate(${i % 2 ? 10 : -6}deg)` })), { duration: 2600 + Math.random() * 1600, fill: 'forwards', easing: 'ease-in-out' }).finished.catch(() => { }); bee.classList.remove('busy'); bee.classList.add('pollen'); f.classList.remove('visited'); }
    await go([at[0] > W / 2 ? W + 60 : -60, 20 + Math.random() * 120], 3400); bee.remove();
  }
  later(3500 + Math.random() * 4000);
}
