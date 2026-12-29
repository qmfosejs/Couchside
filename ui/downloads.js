// Saved episodes and movies: the button on a title, and the page with what is on this PC.
import { h, call, icon, toast, art, stills } from './lib.js';
import { capabilities } from './player.js';
const GB = 1e9, BIG = 8 * GB;
export const size = b => !b ? '' : b >= GB ? `${(b / GB).toFixed(b < 10 * GB ? 1 : 0)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`;
const left = s => s === null || s === undefined ? '' : s < 90 ? 'about a minute left' : s < 5400 ? `about ${Math.round(s / 60)} minutes left` : `about ${(s / 3600).toFixed(1).replace(/\.0$/, '')} hours left`;
const quality = r => r >= 2160 ? '4K' : r ? `${r}p` : '', part = v => v ? v.season === null ? v.name || 'Episode' : `Season ${v.season || 'special'}, episode ${v.episode}${v.name ? `: ${v.name}` : ''}` : 'Movie';
const WHY = { private: 'This one can’t be downloaded privately. You can still stream it.', sound: 'This one needs Stremio on this PC to play its sound. Install Stremio, then try again.', broke: 'The download stopped and could not be finished. Try again later.', full: 'Paused: less than 10 GB would be left on this PC. It goes on when there is room.', offline: 'Waiting for the internet.' };
export const heavy = text => h('span', { class: 'dl-heavy', role: 'note' }, icon('disk'), text);
let state = { list: [], used: 0, prefs: { quality: 1080, tidy: false } }, ctx = null, listening = false; const watchers = new Set();
const guard = f => async (...a) => { try { return await f(...a); } catch (e) { toast(e.message); } };
async function refresh() { const s = await call('downloads').catch(() => null); if (s) state = s; for (const f of [...watchers]) f(); }
export function setup(x) {
  ctx = x; if (listening) return; listening = true; x.listeners.downloads = refresh;
  // The last check of a new file: it has to open and show a picture here, or it does not count as finished
  x.listeners['download-test'] = ({ id, url }) => { const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; let over = false; const end = ok => { if (over) return; over = true; clearTimeout(t); v.removeAttribute('src'); v.load(); call('downloadTested', id, ok).catch(() => { }); }, t = setTimeout(() => end(false), 25000); v.onloadeddata = () => end(v.videoWidth > 0 && v.duration > 0); v.onerror = () => end(false); v.src = url; };
}
export const load = refresh;
// Shown in the top bar only when there is something to see
export function topButton() { const b = h('button', { class: 'icon dl-top', 'data-tab': 'downloads', 'aria-label': 'Downloads', title: 'Downloads', hidden: true, onclick: () => ctx.go('downloads') }, icon('save'), h('i')), f = () => { if (b.isConnected) b.dataset.seen = '1'; else if (b.dataset.seen) return watchers.delete(f); const busy = state.list.find(e => e.state === 'downloading'); b.hidden = !state.list.length; b.classList.toggle('busy', !!busy); b.lastChild.style.setProperty('--p', `${busy?.size ? busy.got / busy.size * 100 : 0}%`); }; watchers.add(f); refresh(); return b; }
const entryOf = (ref, id) => state.list.find(e => e.item.ref === ref && (e.video?.id || null) === (id || null));
// ---- on a title's own page ----
const keep = d => ({ ref: d.ref, type: d.type, metaType: d.metaType, name: d.name, year: parseInt(d.year) || null, imdb: d.imdb, ids: d.ids, poster: d.poster, background: d.background, genres: d.genres });
const start = guard(async (d, videos) => { await call('downloadAdd', keep(d), videos.map(v => v && { id: v.id, season: v.season, episode: v.episode, name: v.name, thumb: v.thumb }), capabilities()); await refresh(); toast(videos.length > 1 ? `${videos.length} episodes are in line` : 'Downloading. Find it under Downloads', null); });
export function button(d, next) {
  if (d.live || !['movie', 'series', 'anime'].includes(d.type)) return null; const b = h('button', { class: 'btn dl-btn', onclick: () => press() });
  const f = () => { if (b.isConnected) b.dataset.seen = '1'; else if (b.dataset.seen) return watchers.delete(f); const mine = state.list.filter(e => e.item.ref === d.ref), one = !d.videos?.length && mine[0], done = mine.filter(e => e.state === 'ready').length; b.replaceChildren(icon(one?.state === 'ready' ? 'check' : 'save'), one ? one.state === 'ready' ? 'Downloaded' : one.state === 'downloading' && one.size ? `Downloading ${Math.floor(one.got / one.size * 100)}%` : 'In line' : done ? `Download (${done} saved)` : 'Download'); }; watchers.add(f); f();
  const press = guard(async () => {
    if (!d.videos?.length) { const had = entryOf(d.ref); if (had && had.state !== 'missing' && had.state !== 'failed') return ctx.go('downloads', true); return ask(d, [{ label: d.name, videos: [null] }]); }
    const l = d.videos.filter(v => !(v.released && new Date(v.released) > new Date())), at = Math.max(0, l.findIndex(v => v.id === next()?.id)), free = v => !entryOf(d.ref, v.id), from = l.slice(at).filter(v => v.season > 0 || l[at].season === 0), season = l.filter(v => v.season === l[at]?.season && free(v));
    if (!l.length) return toast('There is no episode to download yet'); const o = [{ label: part(l[at]), videos: [l[at]].filter(free) }, { label: 'The next 3 episodes', videos: from.filter(free).slice(0, 3) }, { label: `All of ${l[at].season ? `season ${l[at].season}` : 'the specials'}, ${season.length} ${season.length === 1 ? 'episode' : 'episodes'}`, videos: season }].filter(x => x.videos.length);
    if (!o.length) return ctx.go('downloads', true); return ask(d, o);
  });
  return b;
}
// What it takes, before anything starts. Sizes of more than one episode are a guess from the first
function ask(d, options) {
  const list = h('div', { class: 'dl-options' }, h('div', { class: 'line' }, h('div', { class: 'spin small' }), h('p', { class: 'note' }, 'Looking for a copy that can be saved…'))), close = ctx.modal(h('h2', {}, `Download ${d.name}`), list), first = options[0].videos[0];
  call('downloadLook', keep(d), first && { id: first.id, season: first.season, episode: first.episode }).then(r => {
    if (!list.isConnected) return; if (!r.ok) return list.replaceChildren(h('p', {}, r.why), h('div', { class: 'actions' }, h('button', { class: 'btn', 'data-first': '', onclick: () => close() }, 'OK')));
    const room = r.free - 10 * GB; list.replaceChildren(...options.map((o, i) => { const all = r.size * o.videos.length, full = r.size > 0 && all > room; return h('button', { class: 'dl-option', disabled: full, ...(i === 0 && { 'data-first': '' }), onclick: () => { close(); start(d, o.videos); } }, icon('save'), h('span', {}, h('b', {}, o.label), h('small', {}, [quality(r.resolution), r.size ? `about ${size(all)}` : 'size not known'].filter(Boolean).join(', '), full ? '. Not enough room: 10 GB always stays free' : '')), !full && (all > BIG || r.resolution > 1080) && heavy('Takes a lot of disk space')); }),
      h('p', { class: 'note' }, `${size(r.free) || 'Some'} free on this PC. Only private (https) copies are used. Your internet provider can see the service, not the title.`)); list.querySelector('button:not(:disabled)')?.focus();
  }, e => { if (list.isConnected) list.replaceChildren(h('p', { class: 'err' }, e.message)); });
}
// ---- the page ----
export async function page(main) {
  const rows = h('div', { class: 'dl-list' }), sum = h('p', { class: 'note' }), box = h('div', { class: 'page dl-page' }, h('h1', {}, 'Downloads'), sum, rows); main.append(box); const els = new Map();
  const play = e => { const more = state.list.filter(x => x.item.ref === e.item.ref && x.video && x.state === 'ready').map(x => x.video).sort((a, b) => a.season - b.season || a.episode - b.episode); ctx.play(e.item, e.video, more); };
  const line = e => {
    const act = h('div', { class: 'dl-acts' }), text = h('small'), meter = h('div', { class: 'meter' }, h('i')), pic = art(stills(e.item, e.video?.thumb), e.item.name), el = h('div', { class: 'dl-row' }, h('button', { class: 'dl-pic', 'aria-label': `Play ${e.item.name}`, onclick: () => { if (el.e.state === 'ready') play(el.e); } }, pic), h('div', { class: 'dl-text' }, h('b', {}, e.item.name), h('span', {}, part(e.video)), text, meter), act);
    el.draw = e => { el.e = e; const busy = e.state === 'downloading', p = e.size ? e.got / e.size * 100 : 0; el.dataset.state = e.state; meter.classList.toggle('on', ['downloading', 'waiting', 'paused', 'full', 'offline', 'verifying'].includes(e.state)); meter.firstChild.style.width = p + '%'; const q = quality(e.resolution);
      text.replaceChildren(...[e.state === 'ready' ? [q, size(e.size), e.subs ? 'English subtitles saved' : ''].filter(Boolean).join(', ') : busy ? [e.size ? `${size(e.got) || '0 MB'} of ${size(e.size)}` : 'Starting', e.speed ? `${(e.speed / 1e6).toFixed(1)} MB a second` : '', left(e.left)].filter(Boolean).join(', ') : e.state === 'verifying' ? 'Checking the file…' : e.state === 'waiting' ? 'In line' : e.state === 'paused' ? 'Paused' : e.state === 'missing' ? 'The file is gone from this PC' : WHY[e.why] || WHY[e.state] || WHY.broke, (e.size > BIG || e.resolution > 1080) && heavy('Takes a lot of disk space')].filter(Boolean));
      const want = state.kid ? e.state : e.state + '!'; if (act.dataset.k === want) return; act.dataset.k = want; const b = (i, l, f) => h('button', { class: 'icon', 'aria-label': `${l}: ${e.item.name}, ${part(e.video)}`, title: l, onclick: guard(async () => { await f(); await refresh(); }) }, icon(i));
      act.replaceChildren(...[e.state === 'ready' && h('button', { class: 'btn main', onclick: () => play(e) }, icon('play'), 'Play'), !state.kid && ['downloading', 'waiting', 'verifying', 'offline', 'full'].includes(e.state) && b('pause', 'Pause', () => call('downloadPause', e.id)), !state.kid && ['paused', 'full', 'offline'].includes(e.state) && b('play', 'Go on', () => call('downloadResume', e.id, capabilities())), !state.kid && ['failed', 'missing'].includes(e.state) && h('button', { class: 'btn', onclick: guard(async () => { await call('downloadResume', e.id, capabilities()); await refresh(); }) }, e.state === 'missing' ? 'Download again' : 'Try again'), !state.kid && b('trash', 'Delete', () => call('downloadDelete', e.id))].filter(Boolean)); };
    return el;
  };
  const draw = () => {
    if (box.isConnected) box.dataset.seen = '1'; else if (box.dataset.seen) return watchers.delete(draw); const l = [...state.list].sort((a, b) => (a.state === 'ready') - (b.state === 'ready') || a.item.name.localeCompare(b.item.name) || (a.video?.season || 0) - (b.video?.season || 0) || (a.video?.episode || 0) - (b.video?.episode || 0)), ids = new Set(l.map(e => e.id));
    sum.textContent = l.length ? state.kid ? 'Ready to watch, also without internet.' : `${size(state.used) || '0 MB'} used on this PC. Finished ones play without internet.` : ''; for (const [id, el] of els) if (!ids.has(id)) { el.remove(); els.delete(id); }
    if (!l.length) return rows.replaceChildren(h('p', { class: 'note dl-none' }, state.kid ? 'Nothing is saved here yet.' : 'Nothing is saved yet. Open a show or movie and press Download, and it waits for you here, also without internet.')); rows.querySelector('.dl-none')?.remove();
    l.forEach((e, i) => { let el = els.get(e.id); if (!el) els.set(e.id, el = line(e)); el.draw(e); if (rows.children[i] !== el) rows.insertBefore(el, rows.children[i] || null); });
  }; watchers.add(draw); await refresh(); draw();
}
// ---- in Settings ----
export function settings() {
  const sec = h('section', { id: 'download-settings', 'data-g': 'watch' }, h('h2', {}, 'Downloads')), draw = p => { const warn = h('p', { class: 'note dl-warn' }, heavy('These take much more disk space, often 15 to 60 GB for one movie.')); warn.hidden = p.quality === 1080;
    sec.replaceChildren(sec.firstChild, h('p', { class: 'note' }, 'The sharpest copy to save. 10 GB always stays free on this PC.'), h('div', { class: 'choices', role: 'group', 'aria-label': 'Best quality to save' }, [[1080, 'Up to 1080p'], [2160, 'Up to 4K'], [0, 'Best there is']].map(([q, l]) => h('button', { 'data-q': String(q), 'aria-pressed': String(p.quality === q), onclick: guard(async () => draw(await call('downloadPrefs', { quality: q }))) }, q === 1080 ? l : [icon('disk'), l]))), warn,
      h('div', { class: 'switch-line' }, h('div', {}, h('b', {}, 'Delete after watching'), h('p', { class: 'note' }, 'When you finish an episode or movie, the saved copy goes.')), h('button', { class: 'toggle', role: 'switch', 'aria-checked': String(p.tidy), 'aria-label': 'Delete after watching', onclick: guard(async () => draw(await call('downloadPrefs', { tidy: !p.tidy }))) })), h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => ctx.go('downloads') }, 'Open Downloads'))); };
  draw(state.prefs); refresh().then(() => { if (sec.isConnected) draw(state.prefs); }); return sec;
}
