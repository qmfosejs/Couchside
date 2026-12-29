// The Music page in Rooftop Dusk: a terrace across from a huge billboard. The video plays on the billboard, the cover is the record sleeve by the player, and the lit sign has the name of the song. It has the same parts as desk.js, so the Music page can use either.
import { onto } from './desk.js';
import { press } from './sleeve.js';
import { painting } from './rooftop.js';
import { lit } from './tone.js';
const W = 1600, H = 900, el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
// Corners on the picture, from top left around
export const PLACES = { tv: [[789, 181], [1383.5, 153], [1367, 526], [790, 468]], sign: [[812, 621], [1231, 676], [1231, 738], [813, 672]], sleeve: [[230, 721.8], [332, 688], [358.5, 798.3], [259, 841]], disc: [[106, 630], [223, 630], [223, 668], [106, 668]] };
export function createBillboard() {
  const paint = painting('corner'), board = el('div', 'bb-board', el('i'), el('b', '', 'Pick a song')), sign = el('div', 'bb-sign', el('b'), el('span')), cover = el('div', 'dk-cover bb-cover'), disc = el('div', 'bb-disc', el('i')), spill = el('div', 'bb-spill'), bulbs = el('div', 'bb-bulbs');
  const scene = el('div', 'dk-scene', paint.el, spill, bulbs, disc, cover, sign, board, el('div', 'dk-edge bb-edge')), root = el('div', 'desk bill', scene); root.setAttribute('aria-hidden', 'true');
  for (const [e, w, h, q] of [[board, 640, 360, PLACES.tv], [sign, 640, 92, PLACES.sign], [cover, 300, 300, PLACES.sleeve], [disc, 200, 200, PLACES.disc]]) e.style.transform = onto(w, h, q);
  const fit = () => { const w = root.clientWidth, h = root.clientHeight; if (!w || !h) return; const worded = root.closest('.worded.full'), s = Math.min(Math.max(w / W, h / H), Math.min(w / W, h / H) * (worded ? 9 : root.closest('.shop') ? 1.3 : 1.14)); root.classList.toggle('narrow', W * s < w - 2); scene.style.transform = `translate(${(w - W * s) * (W * s <= w ? .5 : worded || root.closest('.shop') ? .92 : .5)}px,${(h - H * s) * (h > H * s ? .5 : .4)}px) scale(${s})`; }, size = new ResizeObserver(fit); size.observe(root);
  return {
    el: root, ready: Promise.resolve(root.classList.add('ready')), wake: paint.wake, rest: paint.rest,
    // Keeps to the light or dark this profile chose. What the page passes on is the real sun
    outside(alt, w) { paint.light(lit({ alt, moon: { alt: 0 } }).alt, w); root.dataset.time = paint.el.dataset.time; },
    play(p) { root.classList.toggle('playing', !!p); }, progress() { },
    song(s) { const [a, b] = sign.children; a.textContent = s?.title || 'Nothing playing'; b.textContent = s?.artist || ''; sign.classList.toggle('long', (s?.title || '').length > 26); root.classList.toggle('has-song', !!s); },
    // Pictures: addresses, best first. The billboard shows the cover too while no video is on it
    cover(...urls) { const l = urls.filter(Boolean), mine = cover.want = Symbol(), old = [...cover.children]; if (!l.length) { old.forEach(e => e.remove()); board.firstChild.style.backgroundImage = ''; return; } const i = new Image(); i.alt = ''; let n = 0; i.onerror = () => { if (++n < l.length) i.src = l[n]; }; i.onload = () => { if (cover.want !== mine) return; board.firstChild.style.backgroundImage = `url("${i.src.replace(/["\\]/g, '')}")`; const p = press(i); p.className = 'in'; cover.append(p); p.offsetWidth; p.classList.remove('in'); for (const e of old) { e.classList.add('out'); setTimeout(() => e.remove(), 1000); } }; i.src = l[0]; },
    screen(s) { root.classList.toggle('tv-on', s !== 'off'); },
    // Where the face of the billboard is on the page: a box around it, and its four corners inside that box. Flat: a clean picture, without the look of the old TV
    glass() { const r = root.getBoundingClientRect(), m = new DOMMatrix(getComputedStyle(scene).transform), p = PLACES.tv.map(([x, y]) => [r.x + m.e + x * m.a, r.y + m.f + y * m.d]), x = Math.floor(Math.min(...p.map(a => a[0]))), y = Math.floor(Math.min(...p.map(a => a[1]))); return { x, y, width: Math.ceil(Math.max(...p.map(a => a[0]))) - x, height: Math.ceil(Math.max(...p.map(a => a[1]))) - y, corners: p.map(a => [a[0] - x, a[1] - y]), flat: true }; },
    stop() { paint.stop(); size.disconnect(); },
  };
}
