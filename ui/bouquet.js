// The bookshop's take on couch time: flowers in painted pots instead of snacks in tubs, and the bees that come for them.
import { h } from './lib.js';
export const FLOWERS = ['sunflower', 'daisy', 'daisy2', 'tulip', 'tulip2'];
const img = (n, s, extra = '') => `<image href="art/${n}.webp" x="${-s / 2}" y="${-s / 2}" width="${s}" height="${s}" ${extra}/>`;
// The same names the snacks use, so everything that lists them shows flowers
export const SYMBOLS = [['kernel', 'sunflower'], ['choc', 'daisy'], ['mallow', 'tulip']].map(([id, f]) => `<symbol id="${id}" viewBox="-12 -12 24 24" overflow="visible" width="24" height="24" x="-12" y="-12">${img(f, 23)}</symbol>`).join('');
// Where each flower goes, first to last: middle first, then out to the sides, tall ones behind. [x, y, tilt]
const SPOTS = [[80, 40, 0], [54, 52, -13], [107, 50, 13], [68, 22, -5], [95, 20, 6], [36, 38, -21], [125, 37, 21], [80, 68, 2], [48, 24, -15], [113, 22, 15], [30, 62, -28], [131, 62, 28], [58, 78, -12], [103, 78, 12], [80, 4, 0], [40, 80, -24], [121, 81, 24]];
// The pots stand on one line. Each is drawn twice: whole behind the stems, and from the front of its soil down before them. [width, height, how far down the front lip is]
const POTS = [[82, 100, .335], [81, 103, .30], [81, 102, .335], [80, 101, .30]], pot = (i, back) => { const [w, h, lip] = POTS[i], y = 190 - h, u = `x="${80 - w / 2}" y="${y}" width="${w}" height="${h}" href="assets/themes/cozy-bookshop/pot${i + 1}.webp" preserveAspectRatio="none"`; return back ? `<image ${u}/>` : `<image ${u} style="clip-path:inset(${lip * 100}% 0 0 0)"/>`; };
export function vase(n, { all, full, movies, shows, tube }) {
  const count = all < 60 ? 0 : Math.min(SPOTS.length, Math.max(1, Math.round(1 + (all / full) * (SPOTS.length - 1)))), left = [['sunflower', movies], ['daisy', shows], ['tulip', tube]].map(([f, s]) => ({ f, share: s / (all || 1), got: 0 })).filter(x => x.share > 0), kinds = [];
  for (let i = 0; i < count; i++) { left.sort((a, b) => (b.share * (i + 1) - b.got) - (a.share * (i + 1) - a.got)); left[0].got++; kinds.push(left[0].f); } // each kind by its share of the time
  const size = { sunflower: 40, daisy: 41, tulip: 36 }, order = kinds.map((f, i) => ({ f, i, p: SPOTS[i] })).sort((a, b) => a.p[1] - b.p[1]), grow = i => `style="--d:${i * 90}ms"`;
  const stems = order.map(({ p: [x, y], i }) => ((d) => `<path class="stem" ${grow(i)} style="stroke-width:4.6;--d:${i * 90}ms" d="${d}" stroke="#1c241d"/><path class="stem" ${grow(i)} d="${d}" stroke="${['#5c6b3c', '#4b5d38', '#6c7844'][i % 3]}"/>`)(`M80 116Q${(80 + (x - 80) * .35).toFixed(1)} ${(y + 124) / 2} ${x} ${y + 6}`)).join(''), leaves = count ? [[62, 98, -52, 30], [99, 97, 8, 30], ...count > 5 ? [[44, 92, -70, 26], [117, 91, 28, 26]] : []].map(([x, y, a, s]) => `<g transform="translate(${x} ${y}) rotate(${a})">${img('leaf', s)}</g>`).join('') : '';
  return `<svg viewBox="0 -14 160 204">${pot(n % 4, true)}${stems}${leaves}${order.map(({ f, i, p: [x, y, a] }) => `<g transform="translate(${x} ${y}) rotate(${a})"><g class="bloom" data-x="${x}" data-y="${y}" ${grow(i)}><g class="nod" style="--n:${(i * 7 % 5) * -.9}s">${img(f === 'tulip' && i % 2 ? 'tulip2' : f === 'daisy' && i % 3 === 1 ? 'daisy2' : f, size[f], 'preserveAspectRatio="xMidYMid meet"')}</g></g></g>`).join('')}${pot(n % 4, false)}</svg>`;
}
export const words = year => year < 0.02 ? 'Counting starts now. Watch something and the pots begin to fill.' : year < 2 ? `That is ${Math.round(year * 60)} minutes so far. The first flowers are in.` : null;
// Now and then a bee flies in, gathers pollen from a flower or two, and leaves
const BEE = ['bee-wings', 'bee', 'bee-wings'].map((n, i) => `<img src="assets/themes/cozy-bookshop/${n}.webp" alt="" class="${i === 1 ? 'body' : i ? 'wings' : 'wings far'}">`).join('');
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
