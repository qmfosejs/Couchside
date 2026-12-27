// What was in a tub: every movie is a piece of popcorn, every show a chocolate, every kind of YouTube video a marshmallow, sized by time.
import { h, call } from './lib.js';
import { hours } from './couch.js';
import { themed } from './themes.js';
const NAMES = { today: 'Today', week: 'This week', month: 'This month', year: 'This year' }, SHAPE = { movie: 'kernel', show: 'choc', youtube: 'mallow' }, KIND = { movie: 'Movie', show: 'Show', youtube: 'YouTube' };
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
// Puts circles side by side, biggest first, each as near the middle as it fits. Wide rather than tall, like a spill on a table
export function pack(radii) {
  const out = []; for (const r of radii) {
    if (!out.length) { out.push({ x: 0, y: 0, r }); continue; } let best = null, score = Infinity;
    for (const c of out) for (let a = 0; a < 48; a++) { const t = a / 48 * Math.PI * 2, d = c.r + r + 3, x = c.x + Math.cos(t) * d, y = c.y + Math.sin(t) * d, s = (x / 2.3) ** 2 + y * y; if (s < score && out.every(o => (o.x - x) ** 2 + (o.y - y) ** 2 >= (o.r + r + 2) ** 2)) { score = s; best = { x, y, r }; } }
    out.push(best);
  } return out;
}
const puff = r => { let d = ''; const n = 9; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2 - 0.3, x = Math.cos(a) * r * 0.86, y = Math.sin(a) * r * 0.86; d += i ? `A${(r * 0.33).toFixed(1)} ${(r * 0.33).toFixed(1)} 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}` : `M${x.toFixed(1)} ${y.toFixed(1)}`; } return d + 'z'; };
function wrap(name, most) { const out = ['']; for (const w of name.split(' ')) if ((out.at(-1) + ' ' + w).trim().length <= most || !out.at(-1)) out[out.length - 1] = (out.at(-1) + ' ' + w).trim(); else out.push(w); return out; }
function words(name, r) { const l = wrap(name, 10), size = Math.min(r * 0.34, r * 1.5 / (Math.max(...l.map(x => x.length)) * 0.58)); return l.map((t, i) => `<text class="bit-text" style="font-size:${size.toFixed(1)}px" y="${((i - (l.length - 1) / 2) * size * 1.08 + size * 0.36).toFixed(1)}">${esc(t)}</text>`).join(''); }
// The same as flowers: the title's picture in the heart of a sunflower or daisy, YouTube as tulips
function flower(x, p, i) { const r = p.r, src = x.item && (x.item.poster || x.item.imdb && `https://images.metahub.space/poster/small/${x.item.imdb}/img`), id = `cut${i}`, c = x.kind === 'movie' ? r * .5 : r * .46, art = x.kind === 'movie' ? 'sunflower' : x.kind === 'show' ? 'daisy' : i % 2 ? 'tulip2' : 'tulip', S = r * 2.1; return `<g transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})"><g class="spilled${x.item ? ' bit-hit' : ''}" data-i="${i}" style="--d:${i * 35}ms"><title>${esc(x.name)}, ${hours(x.secs)}</title><image href="art/${art}.webp" x="${-S / 2}" y="${-S / 2}" width="${S}" height="${S}"/>${x.kind === 'youtube' ? `<g class="on-tulip" transform="translate(0 ${r * .22})">${words(x.name, r * .8)}</g>` : `<clipPath id="${id}"><circle r="${c}"/></clipPath>${src ? `<circle r="${c + 2}" fill="${x.kind === 'movie' ? '#3b1d0c' : '#d99a1e'}"/><image href="${esc(src)}" x="${-c}" y="${-c}" width="${c * 2}" height="${c * 2}" preserveAspectRatio="xMidYMin slice" clip-path="url(#${id})"/>` : `<circle r="${c}" fill="#3b1d0c"/>${words(x.name, c * 1.1)}`}`}</g></g>`; }
function piece(x, p, i) {
  if (themed() === 'bookshop') return flower(x, p, i); const r = p.r, src = x.item && (x.item.imdb ? `https://images.metahub.space/poster/small/${x.item.imdb}/img` : x.item.poster), own = x.item?.poster || '', id = `cut${i}`, pic = (w, hh) => src ? `<image href="${esc(own || src)}" x="${-w / 2}" y="${-hh / 2}" width="${w}" height="${hh}" preserveAspectRatio="xMidYMin slice" clip-path="url(#${id})"/>` : words(x.name, r);
  const s = r * 1.48, body = x.kind === 'movie' ? `<clipPath id="${id}"><circle r="${r * 0.83}"/></clipPath><path d="${puff(r)}" fill="#ffe2a0"/><path d="${puff(r * 0.97)}" fill="#fff3d1"/><circle r="${r * 0.86}" fill="#e9a93a"/>${pic(r * 1.7, r * 1.7)}`
    : x.kind === 'show' ? `<clipPath id="${id}"><rect x="${-s * 0.42}" y="${-s * 0.44}" width="${s * 0.84}" height="${s * 0.84}" rx="${r * 0.08}"/></clipPath><rect x="${-s / 2}" y="${-s / 2 + r * 0.1}" width="${s}" height="${s}" rx="${r * 0.16}" fill="#4a2411"/><rect x="${-s / 2}" y="${-s / 2 - r * 0.02}" width="${s}" height="${s}" rx="${r * 0.16}" fill="#84492a"/><rect x="${-s * 0.44}" y="${-s * 0.46}" width="${s * 0.88}" height="${s * 0.88}" rx="${r * 0.1}" fill="#a2623c"/>${pic(s * 0.86, s * 0.9)}`
      : `<path d="M${-r * 0.88} ${-r * 0.4}c0 ${-r * 0.62} ${r * 1.76} ${-r * 0.62} ${r * 1.76} 0v${r * 0.86}c0 ${r * 0.62} ${-r * 1.76} ${r * 0.62} ${-r * 1.76} 0z" fill="#f3b9c6"/><path d="M${-r * 0.88} ${-r * 0.4}c0 ${-r * 0.62} ${r * 1.76} ${-r * 0.62} ${r * 1.76} 0v${r * 0.66}c0 ${r * 0.62} ${-r * 1.76} ${r * 0.62} ${-r * 1.76} 0z" fill="#ffe3e8"/><ellipse cy="${-r * 0.44}" rx="${r * 0.8}" ry="${r * 0.34}" fill="#fffafa"/><g transform="translate(0 ${r * 0.14})">${words(x.name, r)}</g>`;
  return `<g transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})"><g class="spilled${x.item ? ' bit-hit' : ''}" data-i="${i}" style="--d:${i * 35}ms"><title>${esc(x.name)}, ${hours(x.secs)}</title>${body}</g></g>`;
}
export async function spill(modal, span, open) {
  const title = h('h2'), sum = h('p', { class: 'note' }), pile = h('div', { class: 'spill-pile' }), list = h('div', { class: 'spill-list' }), tabs = h('div', { class: 'choices', role: 'group', 'aria-label': 'Time' }, Object.entries(NAMES).map(([k, l]) => h('button', { 'data-k': k, onclick: () => show(k) }, l)));
  const close = modal(title, tabs, sum, pile, list, h('div', { class: 'actions' }, h('button', { class: 'btn main', 'data-first': '', onclick: () => close() }, 'Close')));
  async function show(k) {
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.k === k)); const r = await call('watchDetails', k), most = r.items[0]?.secs || 1, go = x => { close(); open(x.item); };
    title.textContent = `${NAMES[k]}: ${hours(r.total)}`; sum.textContent = !r.items.length ? r.total >= 60 ? 'Couchside only started noting what you watch with this version, so this fills in from now on.' : 'Nothing yet. Watch something and it lands here.' : r.before >= 300 ? `${hours(r.before)} of this is from before Couchside noted what you watch.` : `Bigger ${themed() === 'bookshop' ? 'flowers' : 'pieces'} are what you watched longest.`;
    const top = r.items.slice(0, 26), at = pack(top.map(x => Math.max(15, 78 * Math.sqrt(x.secs / most)))); let x0 = -200, x1 = 200, y0 = -60, y1 = 60; for (const p of at) { x0 = Math.min(x0, p.x - p.r - 8); x1 = Math.max(x1, p.x + p.r + 8); y0 = Math.min(y0, p.y - p.r - 8); y1 = Math.max(y1, p.y + p.r + 10); }
    pile.innerHTML = top.length ? `<svg viewBox="${x0.toFixed(0)} ${y0.toFixed(0)} ${(x1 - x0).toFixed(0)} ${(y1 - y0).toFixed(0)}" role="img" aria-label="Everything watched, sized by time. The list below has the same details.">${top.map((x, i) => piece(x, at[i], i)).join('')}</svg>` : '';
    for (const g of pile.querySelectorAll('.bit-hit')) g.onclick = () => go(top[g.dataset.i]);
    list.replaceChildren(...r.items.slice(0, 60).map(x => { const pic = h('span', {}); pic.innerHTML = `<svg viewBox="-12 -12 24 24" aria-hidden="true"><g class="k"><use href="#${SHAPE[x.kind]}"/></g></svg>`; return h(x.item ? 'button' : 'div', { class: 'spill-row', ...(x.item && { onclick: () => go(x) }) }, pic, h('b', { title: `${x.name}, ${KIND[x.kind]}` }, x.name), h('span', {}, hours(x.secs))); }));
  }
  show(span);
}
