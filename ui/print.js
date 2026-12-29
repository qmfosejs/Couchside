// The posters of the Travel and Vintage styles: each title's own artwork, pressed as a print, with its name lettered on top.
// The press itself is in press.js and runs in a worker. A title with no artwork gets a drawn scene of its real place, pressed the same way.
import { h, call, covers as pictures, tryPictures } from './lib.js';
import { B, C, E, G, P, L, many, mix, dim, dice, hash, THINGS } from './ink.js';
import { SKIES, LANDS } from './places.js';
import { spec } from './facts.js';
import { ageOf } from './press.js';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// ---------- lettering ----------
const FACES = { block: ['Anton', 400, 1, 1], slant: ['Oswald', 600, 1.02, 1], serif: ['Abril Fatface', 400, .98, 0], geo: ['Josefin Sans', 700, .98, 1], small: ['Josefin Sans', 700, 1, 0] }; // family, weight, line height, capitals
let pen = null, ready = false, waiting = null; const css = (f, s = 100) => `${FACES[f][1]} ${s}px "Print ${FACES[f][0]}", sans-serif`;
const fonts = () => waiting ||= Promise.all(Object.keys(FACES).map(f => document.fonts.load(css(f)).catch(() => { }))).then(() => { ready = true; });
const wide = (t, f, track = 0) => { pen ||= document.createElement('canvas').getContext('2d'); pen.font = css(f); return pen.measureText(t).width / 100 + track * t.length; };
const say = (f, t) => FACES[f][3] ? t.toUpperCase() : t;
const T = (x, y, s, t, c, f, m = '') => `<text x="${x}" y="${y.toFixed(1)}" font-size="${s.toFixed(1)}" fill="${c}" font-family="Print ${FACES[f][0]}" font-weight="${FACES[f][1]}" ${m}>${esc(t)}</text>`, MID = 'text-anchor="middle"';
// A line that never runs past w
const line = (x, y, s, t, c, f, w, m = MID, track = 0) => t ? T(x, y, Math.min(s, w / wide(t, f, track)), t, c, f, `${m}${track ? ` letter-spacing="${track}em"` : ''}`) : '';
// The title in one to four lines, at the largest size that fits a box. How the words are split is tried every way
function block(name, f, w, tall, most, max = 4) {
  const t = say(f, name), words = t.split(' '), n = words.length, lead = FACES[f][2]; let best = null;
  const split = (from, k) => { if (k === 1) { const s = words.slice(from).join(' '); return [[s], wide(s, f)]; } let b = null; for (let e = from + 1; e <= n - k + 1; e++) { const a = words.slice(from, e).join(' '), [rest, rw] = split(e, k - 1), m = Math.max(wide(a, f), rw); if (!b || m < b[1]) b = [[a, ...rest], m]; } return b; };
  for (let k = 1; k <= Math.min(max, n, n > 9 ? 3 : 4); k++) { const [lines, m] = split(0, k), s = Math.min(most, w / m, tall / (k * lead)); if (!best || s > best.s * 1.04) best = { s, lines }; }
  return { ...best, lead: best.s * lead, high: best.lines.length * best.s * lead };
}
// Sets a title block with its last line resting on y
const set = (b, x, y, c, f, m = MID) => b.lines.map((t, i) => T(x, y - (b.lines.length - 1 - i) * b.lead, b.s, t, c, f, m)).join('');
const sky = (list, r) => list.map((c, i) => B(0, i * 163 - 1, 600, 166, c)).join('');
const small = s => [s.place, s.time].filter(Boolean).join(', ') || [s.genre, s.made && parseInt(s.made)].filter(Boolean).join(', ');


// ---------- the drawn scene, for a title without artwork ----------
function scene(s) {
  const { r } = s, [skies, land] = LANDS[s.land], tone = s.kind === 'horror' && skies.find(x => /blood|dusk|teal|night/.test(x)) || r.pick(skies), band = SKIES[tone], flies = ['plane', 'dragon', 'rocket'].includes(s.thing), left = r.yes(.5), x = left ? r.in(170, 250) : r.in(350, 430), k = { a: '#f6ead0', b: '#c9b48c', c: r.pick(['#d5452c', '#e0912f', '#2f7f8c', '#b8392f']), d: '#1c1722' };
  return sky(band) + (s.land === 'space' ? '' : C(left ? 420 : 190, r.in(150, 300), r.in(52, 92), /night|teal|blood|dusk/.test(tone) ? '#f7e7bd' : '#fff4d6')) + land(r, { sky: tone, era: s.year }) + (flies ? G(x, r.in(230, 300), 1.3, THINGS[s.thing](k), s.thing === 'rocket' ? 'rotate(28)' : '') : G(x, 690, 1.7, THINGS[s.thing](k)));
}
// ---------- the lettering, laid over the finished print so it stays sharp ----------
const PAPER = '#fbf0d6', specks = (r, n, c, y0, y1) => many(n, () => C(r.in(40, 560), r.in(y0, y1), r.in(.8, 2.6), c)), bright = (inks, not) => inks.slice(1, -1).map(c => [c, parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]).map(([c, a, b, d]) => [c, Math.max(a, b, d) - Math.min(a, b, d) + (a + b + d) / 9]).sort((a, b) => b[1] - a[1])[0]?.[0] || not;
const LETTERS = {
  travel(s, inks) { // a national park poster: a dark band, plain wide letters, the place and the year
    const key = inks[0] || '#17303a', b = block(s.name, 'geo', 500, 104, 76, 3), top = 806 - b.high - 10; return `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${key}" stop-opacity="0"/><stop offset="1" stop-color="${key}"/></linearGradient></defs>` + B(19.5, top - 74, 561, 76, 'url(#g)') + B(19.5, top, 561, 880.5 - top, key) + set(b, 300, 798, PAPER, 'geo') + line(300, 838, 25, small(s), mix(bright(inks, '#e0a24a'), '#ffffff', .5), 'small', 480, MID, .06);
  },
  pulp(s, inks) { // heavy block letters on a solid footer
    const key = inks[0] || '#2b1a14', hot = mix(bright(inks, '#c8402a'), '#c8402a', .35), b = block(s.name, 'block', 500, 150, 118, 3), top = 796 - b.high - 16; return B(19.5, top, 561, 880.5 - top, key) + B(19.5, top, 561, 5, PAPER) + B(19.5, top + 9, 561, 2, hot) + set(b, 304, 800, hot, 'block') + set(b, 300, 796, '#f6e3b4', 'block') + specks(s.r, 34, key, top + 16, 800) + line(300, 838, 25, small(s), '#e8cf97', 'small', 480, MID, .05);
  },
  litho(s, inks) { // condensed and leaning, on a band cut at a slant
    const key = inks[0] || '#14233f', hot = bright(inks, '#d9492f'), b = block(s.name, 'slant', 470, 132, 104, 3), top = 790 - b.high - 14; return P(`M0 ${top + 26}L600 ${top - 26}V900H0z`, key) + P(`M0 ${top + 16}L600 ${top - 36}V${top - 24}L0 ${top + 28}z`, hot) + `<g transform="translate(300 790) skewX(-9) translate(-300 -790)">${set(b, 304, 794, hot, 'slant')}${set(b, 300, 790, PAPER, 'slant', `${MID} stroke="${key}" stroke-width="2.5" paint-order="stroke"`)}</g>` + line(300, 838, 25, small(s), '#cfe0dc', 'small', 480, MID, .05) + `<rect x="20.5" y="20.5" width="559" height="859" fill="none" stroke="${PAPER}" stroke-width="2.6"/>`;
  },
  manga(s, inks) { // a red label across the foot, like the spine text of a tankobon
    const key = inks[0] || '#14110f', red = '#c5302a', b = block(s.name, 'block', 500, 128, 104, 3), top = 794 - b.high - 14; return B(19.5, top, 561, 880.5 - top, red) + B(19.5, top - 7, 561, 7, key) + set(b, 303, 797, key, 'block') + set(b, 300, 794, '#fffaf0', 'block') + line(300, 838, 25, small(s), '#ffe6d6', 'small', 480, MID, .05); },
  paperback(s, inks) { // a fat serif over a dark fade, a little rubbed off
    const key = inks[0] || '#15130f', hot = mix(bright(inks, '#b5522a'), '#ffffff', .12), b = block(s.name, 'serif', 512, 160, 112, 3), top = 798 - b.high - 6; return `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${key}" stop-opacity="0"/><stop offset=".45" stop-color="${key}" stop-opacity=".9"/><stop offset="1" stop-color="${key}"/></linearGradient></defs>` + B(0, top - 130, 600, 1030 - top, 'url(#g)') + set(b, 300, 798, '#f7e9c8', 'serif', `${MID} stroke="${key}" stroke-width="5" paint-order="stroke"`) + specks(s.r, 46, key, top, 800) + line(300, 838, 25, small(s), hot, 'small', 480, MID, .05);
  },
};
// ---------- pressing, one picture at a time, the ones on screen first ----------
let worker = null, no = 0; const jobs = new Map(), line2 = [], done = new Map(); let busy = 0;
function work(msg, move = []) { worker ||= Object.assign(new Worker('press-worker.js', { type: 'module' }), { onmessage: ({ data }) => { jobs.get(data.id)?.(data); jobs.delete(data.id); } }); return new Promise(ok => { const id = ++no, t = setTimeout(() => { jobs.delete(id); ok({ error: 'too slow' }); }, 30000); jobs.set(id, d => { clearTimeout(t); ok(d); }); worker.postMessage({ id, ...msg }, move); }); }
const bitmap = svg => new Promise((ok, no) => { const im = new Image(); im.onload = () => { const cv = document.createElement('canvas'); cv.width = 400; cv.height = 600; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, 400, 600); ok(g.getImageData(0, 0, 400, 600).data); }; im.onerror = no; im.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900">${svg}</svg>`); });
const metahub = (i, what) => { const id = imdbOf(i); return id ? `https://images.metahub.space/${what}/medium/${id}/img` : null; };
// Posters brought in from the add-ons of whoever is watching (Settings, Look). They come before every other picture in the Vintage style
let own = null; const ownOf = async ref => { own ||= call('addonPosterMap').catch(() => ({})); const m = await own; return ref && Object.hasOwn(m, ref) ? m[ref] : null; };
export function ownPosters(refs) { own = null; for (const k of [...done.keys()]) if (k.startsWith('vintage|') && (!refs || refs.includes(k.split('|').slice(2).join('|')))) done.delete(k); }
async function owned(i, look, seed) {
  const o = await ownOf(i.ref); if (!o) return null; const press = o.asIs ? 'asis' : look, key = `${VERSION}|${press}|addon:${o.sha}`, out = (file, inks) => ({ src: URL.createObjectURL(new Blob([file], { type: 'image/webp' })), inks, ...(o.asIs && { real: true }) });
  const was = await call('printLoad', key).catch(() => null); if (was) return out(was.file, was.inks); const bytes = await call('addonPosterFile', i.ref).catch(() => null); if (!bytes) return null;
  const r = await work({ bytes, look: press, seed }); if (r.error) return null; call('printSave', key, r.inks, new Uint8Array(r.file)).catch(() => { }); return out(r.file, r.inks);
}
async function make(i, look, facts) {
  const seed = hash(i.ref || i.name) % 9973 + 1, urls = i.sample ? [] : look === 'travel' ? [i.background, metahub(i, 'background'), i.poster, ...i.posters || []] : [i.poster, metahub(i, 'poster'), ...i.posters || [], i.background];
  if (look !== 'travel' && !i.sample) { const p = await owned(i, look, seed); if (p) return p; }
  if (look === 'manga') { const url = (await cover(i))?.url, p = url && await one(url, 'cover', seed); if (p) return { ...p, real: true }; }
  for (const url of [...new Set(urls.filter(u => /^https:/.test(u || '')))]) { const p = await one(url, look, seed); if (p) return p; }
  const r = await work({ pixels: await bitmap(scene(spec({ ...i, anime: isAnime(i) }, facts))), w: 400, h: 600, look, seed }); if (r.error) throw new Error(r.error); return { src: URL.createObjectURL(new Blob([r.file], { type: 'image/webp' })), inks: r.inks, drawn: true };
}
// One picture from its address: the print kept on disk, or a new one
async function one(url, look, seed) {
  const key = `${VERSION}|${look}|${url}`, out = (file, inks) => ({ src: URL.createObjectURL(new Blob([file], { type: 'image/webp' })), inks }), was = await call('printLoad', key).catch(() => null); if (was) return out(was.file, was.inks);
  const bytes = await call('printArt', url).catch(() => null); if (!bytes) return null; const r = await work({ bytes, look, seed }); if (r.error) return null; call('printSave', key, r.inks, new Uint8Array(r.file)).catch(() => { }); return out(r.file, r.inks);
}
const VERSION = 1; // raised when the press changes, so old prints are made again
function next() { while (busy < 2 && line2.length) { const j = line2.pop(); busy++; j().finally(() => { busy--; next(); }); } }
const eye = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { eye.unobserve(e.target); const f = e.target.__press; delete e.target.__press; if (f) { line2.push(f); next(); } } }, { rootMargin: '300px 600px', scrollMargin: '300px 600px' });
// ---------- on the page ----------
const known = new Map(), asked = new Set(), waitingFor = new Map(); let queue = null;
const imdbOf = i => /^tt\d+$/.test(i.imdb || '') ? i.imdb : i.ids?.map(x => /^tt\d+/.exec(x.id || '')?.[0]).find(Boolean) || /\btt\d{5,}/.exec(i.ref || '')?.[0] || null;
const isAnime = i => i.type === 'anime' || (i.genres || []).includes('Anime') || i.ids?.some(x => /^(kitsu|mal|anilist):/.test(x.id || ''));
const covers = new Map(), cover = i => { const k = i.ref || i.name; if (!covers.has(k)) covers.set(k, call('animeCover', { ref: i.ref, type: i.type, name: i.name, year: i.year, imdb: i.imdb, ids: i.ids }).catch(() => null)); return covers.get(k); };
// Where and when a story takes place, asked for all titles on the page at once
function facts(i) { const id = imdbOf(i); if (!id || i.sample) return Promise.resolve(null); if (known.has(id)) return Promise.resolve(known.get(id)); return new Promise(ok => { (waitingFor.get(id) || waitingFor.set(id, []).get(id)).push(ok); if (asked.has(id)) return; asked.add(id); queue ||= setTimeout(async () => { queue = null; const ids = [...waitingFor.keys()].slice(0, 200), got = await call('posterFacts', ids).catch(() => null); for (const x of ids) { const l = waitingFor.get(x) || []; waitingFor.delete(x); if (got) known.set(x, got[x] || null); else asked.delete(x); l.forEach(f => f(got?.[x] || null)); } }, 250); }); }
const lookOf = (i, kind) => kind === 'travel' ? 'travel' : i.look || ageOf(i.year, i.genres || []);
export function printed(i, kind) {
  let look = lookOf(i, kind); const el = h('div', { class: `art printed ${kind} ${look}`, role: 'img', 'aria-label': i.name }, h('span', { class: 'noart' }, i.name), pictures(i).some(Boolean) && tryPictures(h('img', { class: 'before', alt: '', loading: 'lazy' }), pictures(i))), key = `${kind}|${i.look || ''}|${i.ref || i.name}`;
  const show = async p => { look = p.look; el.classList.toggle('manga', look === 'manga'); el.replaceChildren(h('img', { src: p.src, alt: '' }), ...[...el.children].filter(c => !c.matches('img,.noart,.print-text'))); /* what lies on the poster stays: the small print, how far along */ el.classList.add('pressed'); el.classList.toggle('real', !!p.real); if (p.real) return; await fonts(); const over = h('span', { class: 'print-text' }), put = f => { over.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900" aria-hidden="true">${LETTERS[look](spec({ ...i, anime: isAnime(i) }, f), p.inks).replaceAll('"g"', `"g${key.length}${look}"`).replaceAll('url(#g)', `url(#g${key.length}${look})`)}</svg>`; }; put(known.get(imdbOf(i)) || null); el.querySelector('img').after(over); el.classList.add('pressed'); const f = await facts(i); if (f) put(f); };
  if (done.has(key)) { show(done.get(key)); return el; }
  el.__press = async () => { try { if (kind === 'vintage' && !i.sample && !done.has(key) && (isAnime(i) || (i.genres || []).some(g => /animation/i.test(g)))) { const c = await cover(i); if (c?.anime || isAnime(i)) { look = 'manga'; el.classList.remove('pulp', 'litho', 'paperback'); } } const p = done.get(key) || await make(i, look, known.get(imdbOf(i)) || await Promise.race([facts(i), new Promise(r => setTimeout(r, 2500))]) || null); if (done.size > 400) { const [k, v] = done.entries().next().value; done.delete(k); URL.revokeObjectURL(v.src); } p.look = look; done.set(key, p); await show(p); } catch { /* the ordinary poster stays */ } }; eye.observe(el); return el;
}
// ---------- small print: 4K, HDR and Dolby Atmos, where a version with them was really found ----------
const marks = new Map(), wants = new Map(); let soon = null; const markKey = i => /^tt\d+$/.test(i.imdb || '') ? i.imdb : i.ref;
const stamp = (el, l) => { el.querySelector('.marks')?.remove(); if (l?.length) el.append(h('span', { class: 'marks', 'aria-label': `Available in ${l.join(', ')}` }, l.map(x => h('i', {}, x)))); };
export function gotMarks(all) { for (const [k, l] of Object.entries(all || {})) { marks.set(k, l); for (const el of document.querySelectorAll(`.art[data-mark="${CSS.escape(k)}"]`)) stamp(el, l); } }
export function marked(el, i) {
  if (i.live || i.sample || !i.ref || i.type === 'channel') return el; const k = markKey(i); el.dataset.mark = k; if (marks.has(k)) { stamp(el, marks.get(k)); return el; }
  wants.set(k, { ref: i.ref, type: i.type, imdb: i.imdb }); soon ||= setTimeout(async () => { soon = null; const l = [...wants.values()]; wants.clear(); gotMarks(await call('marks', l).catch(() => null)); }, 400); return el;
}
