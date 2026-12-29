// History: every show and movie this profile watched, month by month, and the small icons that say how far along and how it was.
import { h, call, icon, toast, art, stills } from './lib.js';
const guard = f => async (...a) => { try { return await f(...a); } catch (e) { toast(e.message); } };
let ctx = null, by = new Map(); const watchers = new Set();
export function setup(x) { ctx = x; }
// Known everywhere, so covers on any page can carry the icon
export async function refresh() { const l = await call('watched').catch(() => []); by = new Map(l.map(x => [x.ref, x])); for (const e of document.querySelectorAll('[data-ref]')) dress(e); for (const f of [...watchers]) f(); return l; }
export const of = ref => by.get(ref);
const said = x => [x.done ? 'Completed' : 'In progress', x.rating > 0 ? 'liked' : x.rating < 0 ? 'not liked' : ''].filter(Boolean).join(', ');
// A half circle: in progress. A check: completed. Green when liked, red when not
export const badge = x => h('span', { class: `seen-badge ${x.done ? 'whole' : 'half'}${x.rating > 0 ? ' good' : x.rating < 0 ? ' bad' : ''}`, role: 'img', 'aria-label': said(x), title: said(x) + (x.movie || !x.total ? '' : `: ${x.seen} of ${x.total} episodes`) }, icon(x.done ? 'check' : 'half'));
export function dress(el) { const a = el.matches?.('.poster') ? el.querySelector(':scope>.art') : null; if (!a) return; a.querySelector(':scope>.seen-badge')?.remove(); const x = by.get(el.dataset.ref); if (x) a.append(badge(x)); }
const far = x => x.movie ? x.done ? 'Watched' : 'Started' : x.total ? `${x.seen} of ${x.total} episodes` : `${x.seen || 'No'} ${x.seen === 1 ? 'episode' : 'episodes'} finished`;
export const button = type => h('button', { class: 'btn small history-btn', onclick: () => { page.type = type; ctx.go('watched'); } }, icon('clock'), 'History');
// ---- the page ----
export async function page(main) {
  let type = page.type || null, q = '', run = 0; const out = h('div', { class: 'hist' }), kinds = h('div', { class: 'choices', role: 'group', 'aria-label': 'What to show' }, [[null, 'Everything'], ['series', 'Shows'], ['movie', 'Movies']].map(([t, l]) => h('button', { 'data-kind': t || 'all', onclick: () => { type = page.type = t; draw(); } }, l))), field = h('input', { class: 'field', type: 'search', placeholder: 'Filter: anime, comedy movies, liked, or a name', 'aria-label': 'Filter your history', maxlength: '80', oninput: () => { q = field.value; clearTimeout(page.t); page.t = setTimeout(draw, 180); } }), box = h('div', { class: 'page hist-page' }, h('h1', {}, 'History'), h('div', { class: 'hist-top' }, kinds, field), out); main.append(box);
  const line = x => {
    const rate = ctx.rateButtons(() => ({ key: x.ref, kind: 'title', item: x.item }), 'tool').els, bar = h('div', { class: 'bar' }, h('i')), text = h('span', { class: 'hist-far' }), mark = h('span', { class: 'hist-mark' }), day = h('small'), el = h('div', { class: 'hist-row', 'data-title': x.ref }, h('button', { class: 'hist-main', onclick: () => ctx.open(x.item) }, art([...stills(x.item)], x.item.name), h('span', { class: 'hist-text' }, h('b', {}, x.item.name), text, day)), mark, h('div', { class: 'hist-rate' }, rate), h('button', { class: 'icon', 'aria-label': `Take ${x.item.name} out of your history`, title: 'Take out of history', onclick: guard(async () => { await call('watchedForget', x.ref); const sec = el.closest('section'); el.remove(); if (!sec.querySelector('.hist-row')) sec.remove(); refresh(); }) }, icon('x')));
    el.querySelector('.art').append(bar); el.draw = x => { bar.firstChild.style.width = x.done ? '100%' : x.total ? `${x.seen / x.total * 100}%` : '0%'; bar.hidden = !x.done && !x.total; text.textContent = far(x); mark.replaceChildren(badge(x), x.done ? 'Completed' : 'In progress'); day.textContent = `Last watched ${new Date(x.at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`; }; el.draw(x); return el;
  };
  async function draw() {
    const mine = ++run; for (const b of kinds.children) b.setAttribute('aria-pressed', String((b.dataset.kind === 'all' ? null : b.dataset.kind) === type)); const l = await call('watched', { type, q }).catch(e => { toast(e.message); return []; }); if (mine !== run || !box.isConnected) return;
    if (!l.length) return out.replaceChildren(h('p', { class: 'note' }, q.trim() ? `Nothing you watched fits “${q.trim()}”.` : 'Nothing here yet. Shows and movies you watch show up by themselves.'));
    const months = new Map(); for (const x of l) { const d = new Date(x.at), k = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }); (months.get(k) || months.set(k, []).get(k)).push(x); }
    const els = new Map(); out.replaceChildren(...[...months].map(([m, l]) => h('section', {}, h('h2', {}, m, h('small', {}, `${l.length} ${l.length === 1 ? 'title' : 'titles'}`)), l.map(x => { const e = line(x); els.set(x.ref, e); return e; }))));
    // How many episodes a show has is asked when its line comes into view
    const ask = l.filter(x => !x.known).map(x => x.ref); let busy = false; const wait = new Set(), go = async () => { if (busy || !wait.size) return; busy = true; const some = [...wait].slice(0, 12); some.forEach(r => wait.delete(r)); const got = await call('watchedCount', some).catch(() => ({})); busy = false; if (mine !== run) return; for (const [r, x] of Object.entries(got)) els.get(r)?.draw(x); go(); }, eye = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { eye.unobserve(e.target); wait.add(e.target.dataset.title); } setTimeout(go, 60); }, { rootMargin: '300px' }); for (const r of ask) eye.observe(els.get(r));
  }
  await draw(); field.focus({ preventScroll: true });
}
// ---- on a title's own page ----
export function summary(d, again) {
  const x = d.watched, movie = !d.videos?.length, b = h('button', { class: 'btn seen-all', onclick: guard(async () => { await call('watchedMark', d, movie ? null : d.videos.filter(v => v.season > 0 && !(v.released && new Date(v.released) > new Date())).map(v => v.id), !x?.done); await refresh(); await again(); }) }, icon('check'), x?.done ? movie ? 'Watched' : 'Completed' : movie ? 'Mark as watched' : 'Mark all as watched'); b.setAttribute('aria-pressed', String(!!x?.done)); b.classList.toggle('on', !!x?.done); if (x?.done) b.title = 'Press to undo'; return b;
}
export const progress = d => d.watched && !d.watched.movie && d.watched.total ? h('div', { class: 'seen-line' }, badge(d.watched), h('span', {}, `${d.watched.seen} of ${d.watched.total} episodes watched`), h('div', { class: 'meter on' }, h('i', { style: { width: `${d.watched.seen / d.watched.total * 100}%` } }))) : null;
// An episode with its own check. Pressing it says watched, or not watched after all
export function tick(d, v, el) { const on = !!d.watched?.eps?.[v.id], b = h('button', { class: `ep-tick${on ? ' on' : ''}`, 'aria-pressed': String(on), 'aria-label': `Episode ${v.episode}: ${on ? 'watched' : 'not watched'}`, title: on ? 'Watched. Press to undo' : 'Mark as watched', onclick: guard(async () => { const now = !b.classList.contains('on'), w = await call('watchedMark', d, [v.id], now); d.watched = w; b.classList.toggle('on', now); b.setAttribute('aria-pressed', String(now)); el.closest('.sheet')?.querySelector('.seen-line')?.replaceWith(progress(d) || ''); refresh(); }) }, icon('check')); return h('div', { class: 'ep-wrap' }, el, b); }
// ---- after the last episode or a movie ----
export function askLiked(item) {
  document.querySelector('.liked-ask')?.remove(); if (!item?.ref || by.get(item.ref)?.rating) return; const done = () => { clearTimeout(t); box.remove(); }, give = v => guard(async () => { done(); await ctx.rate({ key: item.ref, kind: 'title', item }, v); await refresh(); toast(v > 0 ? 'Liked. Expect more like this' : 'Noted. Expect less like this'); }), yes = h('button', { class: 'btn yes', onclick: give(1) }, icon('up'), 'I liked it'), box = h('div', { class: 'liked-ask', role: 'dialog', 'aria-label': `Did you like ${item.name}?` }, h('b', {}, `Did you like ${item.name}?`), h('div', { class: 'actions' }, yes, h('button', { class: 'btn no', onclick: give(-1) }, icon('down'), 'Not for me'), h('button', { class: 'btn quiet', onclick: done }, 'Skip'))), t = setTimeout(done, 25000); document.body.append(box); yes.focus({ preventScroll: true });
}
