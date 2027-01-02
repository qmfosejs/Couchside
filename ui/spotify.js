// Spotify playlists: the shelf on the Music page, the songs of one list, choosing which lists show, and the setup steps in Settings.
// The covers stay exactly as Spotify gives them: whole, with nothing on top. The songs play from YouTube.
import { h, call, icon, toast, clock } from './lib.js';
const count = n => n === 1 ? '1 song' : `${n} songs`, safe = f => async (...a) => { try { return await f(...a); } catch (e) { toast(e.message); } };
const cover = (src, cls, sign = 'queue') => src ? h('img', { class: cls, src, alt: '', loading: 'lazy' }) : h('span', { class: `${cls} blank` }, icon(sign));
// Liked Songs has no cover of its own at Spotify, so it goes through the covers of the songs liked last, one at a time
function big(l) {
  if (!l.arts) return cover(l.art, 'sp-cover', sign(l)); const box = h('span', { class: 'sp-cover sp-turn' }, h('img', { src: l.arts[0], alt: '' })); let i = 0, was = false;
  const t = setInterval(() => { if (!box.isConnected) { if (was) clearInterval(t); return; } was = true; if (document.hidden || !box.offsetParent) return; const im = h('img', { src: l.arts[i = (i + 1) % l.arts.length], alt: '' }); im.decode().then(() => { if (!box.isConnected) return; box.append(im); requestAnimationFrame(() => requestAnimationFrame(() => im.classList.add('in'))); setTimeout(() => { while (box.children.length > 1 && box.lastChild === im) box.firstChild.remove(); }, 1100); }).catch(() => { }); }, 6000); return box;
}
const sign = l => l.id === 'likedsongs' ? 'heart' : 'queue';
export const openIn = id => h('button', { class: 'icon sp-open', title: 'Open in Spotify', 'aria-label': 'Open in Spotify', onclick: safe(() => call('spotifyOpen', id)) }, icon('out'));

// Liked Songs needs one more yes from Spotify when somebody connected before Couchside asked for it
const likedButton = done => { let waiting = false; const b = h('button', { class: 'btn', 'data-liked': '', onclick: async () => { if (waiting) return call('spotifyCancel'); waiting = true; b.textContent = 'Approve it in your browser. Press here to cancel'; try { if (await call('spotifyConnect')) toast('Liked Songs added'); } catch (e) { toast(e.message); } waiting = false; b.textContent = 'Add Liked Songs'; done(); } }, 'Add Liked Songs'); return b; };

// Which playlists show. Nothing is changed on Spotify
export async function chooseLists(modal, done) {
  const box = h('div', { class: 'sp-pick' }, h('p', { class: 'note' }, 'Reading your playlists…')), err = h('p', { class: 'err' }), all = h('button', { class: 'btn quiet', hidden: true }, 'Choose all'), ok = h('button', { class: 'btn main', disabled: true }, 'Save'); let close;
  const on = new Set(); close = modal(h('h2', {}, 'Which playlists do you want here?'), h('p', {}, 'They show on your Music page, only in this profile, and new songs appear by themselves.'), box, err, h('div', { class: 'actions' }, ok, all, h('button', { class: 'btn', onclick: () => close() }, 'Cancel')));
  let l; try { l = await call('spotifyLists', true); } catch (e) { box.replaceChildren(); err.textContent = e.message; return; }
  for (const x of l) if (x.on) on.add(x.id); if (!l.length) { box.replaceChildren(h('p', { class: 'note' }, 'There are no playlists in this Spotify account yet. Make one in Spotify, then come back.')); return; }
  const label = () => { ok.textContent = on.size ? `Show ${on.size === 1 ? '1 playlist' : `${on.size} playlists`}` : 'Show none'; all.textContent = on.size === l.length ? 'Choose none' : 'Choose all'; }, draw = () => { box.replaceChildren(...l.map(x => h('label', {}, h('input', { type: 'checkbox', checked: on.has(x.id), onchange: e => { e.target.checked ? on.add(x.id) : on.delete(x.id); label(); } }), cover(x.art, 'sp-small', sign(x)), h('span', {}, h('b', {}, x.name), h('small', {}, [x.by, count(x.count)].filter(Boolean).join(', ')), x.closed && h('small', { class: 'sp-closed' }, x.closed))))); label(); }; draw(); ok.disabled = false; all.hidden = false;
  all.onclick = () => { if (on.size === l.length) on.clear(); else for (const x of l) on.add(x.id); draw(); }; ok.onclick = async () => { ok.disabled = true; try { await call('spotifyChoose', l.filter(x => on.has(x.id)).map(x => x.id)); close(); done(); } catch (e) { err.textContent = e.message; ok.disabled = false; } }; box.querySelector('input')?.focus();
}

// On the Music page. Says nothing at all until somebody connects, apart from one quiet line
export async function shelf({ modal, setup, open }) {
  const el = h('section', { class: 'sp-shelf' }), show = s => {
    const head = (...b) => h('div', { class: 'sp-head' }, h('h2', {}, 'From Spotify'), h('div', { class: 'actions' }, b)), choose = main => h('button', { class: main ? 'btn main' : 'btn quiet', onclick: () => chooseLists(modal, draw) }, 'Choose playlists');
    if (!s.connected) return el.replaceChildren(head(), h('p', { class: 'sp-say' }, s.again ? 'Spotify signed Couchside out. Connect again and your playlists come back.' : 'Your Spotify playlists can hang here too. Their songs play from YouTube, without ads.'), h('div', { class: 'sp-say' }, h('button', { class: 'btn', onclick: setup }, s.again ? 'Connect again' : 'Set up Spotify')));
    if (!s.lists.length) return el.replaceChildren(head(), h('p', { class: 'sp-say' }, s.problem || `Connected as ${s.name}. Choose the playlists you want to see here.`), h('div', { class: 'sp-say' }, choose(true)));
    el.replaceChildren(...[head(choose(), openIn()), s.problem && h('p', { class: 'sp-say' }, `${s.problem} This is how your playlists looked last time.`), s.more && h('div', { class: 'sp-say sp-more' }, h('span', {}, 'Your Liked Songs can be here too. Spotify asks you once more for that.'), likedButton(draw)), h('div', { class: 'sp-wall' }, s.lists.map(l => h('button', { class: 'sp-list', 'data-list': l.id, onclick: () => open(l) }, big(l), h('b', {}, l.name), h('small', {}, l.closed ? 'Cannot be read' : count(l.count)))))].filter(Boolean));
  };
  // What is known comes at once. Spotify is asked behind it, and the shelf only changes when something did
  const draw = async () => { let old = null; try { const q = await call('spotifyShelf', true); if (q.lists.length) { show(q); old = JSON.stringify(q.lists); } } catch { /* the real answer follows */ } const real = call('spotifyShelf').then(s => { if (old && !s.problem && JSON.stringify(s.lists) === old) return; const on = el.contains(document.activeElement) ? document.activeElement.dataset.list : null; show(s); if (on) el.querySelector(`[data-list="${on}"]`)?.focus({ preventScroll: true }); }, () => { if (!old) el.replaceChildren(); }); if (!old) await real; };
  await draw(); return el;
}

// The songs of one playlist, like the back of a record
export function songList(l, songs, { play, add, playing }) {
  if (!songs.length) return h('p', { class: 'shop-note' }, 'There are no songs in this playlist.'); const rows = new Map(), sum = () => { const total = songs.reduce((n, s) => n + s.duration, 0); return `${count(songs.length)}, ${total > 3600 ? `${Math.floor(total / 3600)} hr ${Math.round(total % 3600 / 60)} min` : `${Math.max(1, Math.round(total / 60))} min`}${l.by ? `. Made by ${l.by} on Spotify` : ''}`; };
  const gone = s => { s.missing = true; const r = rows.get(s.track); r?.classList.add('gone'); const t = r?.querySelector('.sp-name small'); if (t) t.textContent = `Not on YouTube. ${s.artist}`; }, go = safe(async (list, i) => { el.setAttribute('aria-busy', 'true'); try { await play(l.id, list, i, gone); } finally { el.removeAttribute('aria-busy'); } });
  const mix = () => { const a = songs.filter(s => !s.missing); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const row = (s, i) => { const r = h('li', { class: s.missing ? 'gone' : '', 'data-track': s.track }, h('button', { class: 'sp-song', onclick: () => go(songs, i) }, h('span', { class: 'sp-n' }, String(i + 1)), cover(s.art, 'sp-small'), h('span', { class: 'sp-name' }, h('b', {}, s.title), h('small', {}, s.missing ? `Not on YouTube. ${s.artist}` : s.artist)), h('span', { class: 'sp-time' }, s.duration ? clock(s.duration) : '')), h('button', { class: 'icon', 'aria-label': `Add ${s.title} to your queue`, title: 'Add to your queue', onclick: safe(async () => { const x = await call('spotifyFind', l.id, s.track); if (!x) { gone(s); return toast(`YouTube does not have “${s.title}”`); } add(x); }) }, icon('plus'))); rows.set(s.track, r); return r; };
  let ol, head; const el = h('div', { class: 'sp-songs' }, h('div', { class: 'sp-top' }, big(l), h('div', {}, head = h('p', {}, sum()), h('div', { class: 'actions' }, h('button', { class: 'btn main', 'data-first': '', onclick: () => go(songs, 0) }, icon('play'), 'Play'), h('button', { class: 'btn', onclick: () => go(mix(), 0) }, icon('shuffle'), 'Shuffle'), openIn(l.id)))),
    ol = h('ol', {}));
  // The first screens at once, the rest of a long list while nobody waits for it
  let n = 0, soon = null; const more = k => { const part = document.createDocumentFragment(); for (const end = Math.min(songs.length, n + k); n < end; n++) part.append(row(songs[n], n)); ol.append(part); marked = undefined; }, rest = () => { clearTimeout(soon); if (n < songs.length) soon = setTimeout(() => { if (el.was && !el.isConnected) return; more(150); rest(); }, 30); };
  // The list changed on Spotify: the same page, with the highlight and the song somebody looks at where they were
  el.renew = fresh => {
    const f = document.activeElement?.closest?.('.sp-songs li'), box = el.closest('.shop-out,.out') || el.parentElement, seen = f && ol.contains(f) ? f : [...ol.children].find(r => r.getBoundingClientRect().bottom > 120), key = seen?.dataset.track, y = seen?.getBoundingClientRect().top, which = f ? [...f.querySelectorAll('button')].indexOf(document.activeElement) : -1;
    songs = fresh; rows.clear(); n = 0; head.textContent = sum(); ol.replaceChildren(); more(Math.max(80, songs.findIndex(s => s.track === key) + 60)); const r = rows.get(key); if (r && which >= 0) r.querySelectorAll('button')[which]?.focus({ preventScroll: true });
    if (r && y < innerHeight) { let p = box; while (p && !(p.scrollHeight > p.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement; p?.scrollBy({ top: r.getBoundingClientRect().top - y, behavior: 'instant' }); } rest(); mark();
  };
  let marked = null; const mark = () => { const t = playing(), r = rows.get(t) || null; if (r === marked) return; for (const x of ol.querySelectorAll('li.on')) x.classList.remove('on'); r?.classList.add('on'); marked = r; }; more(80); rest(); mark(); const timer = setInterval(() => { if (el.isConnected) return mark(); if (el.was) clearInterval(timer); }, 700); requestAnimationFrame(() => { el.was = true; }); return el;
}

// Settings: three steps, once for each profile
export function settings({ me, modal, goMusic }) {
  const sec = h('section', { id: 'spotify-settings' }), err = h('p', { class: 'err', role: 'alert' }), draw = async () => {
    let s; try { s = await call('spotifyState'); } catch { return sec.remove(); } const field = h('input', { class: 'field', placeholder: 'Client ID', 'aria-label': 'Spotify Client ID', value: s.client || '', maxlength: '60', spellcheck: 'false', autocomplete: 'off' });
    const connect = async e => { const b = e.currentTarget, wait = h('div', { class: 'actions' }, h('p', { class: 'note' }, 'Waiting for you to approve in your browser.'), h('button', { class: 'btn quiet', onclick: () => call('spotifyCancel') }, 'Cancel')); err.textContent = ''; b.disabled = true; err.before(wait); let ok = false; try { ok = await call('spotifyConnect', field.value.trim()); } catch (x) { err.textContent = x.message; } finally { wait.remove(); b.disabled = false; } if (ok) { toast('Spotify connected'); await draw(); chooseLists(modal, () => { draw(); }); } };
    const go = label => h('button', { class: 'btn main', onclick: connect }, label), steps = () => h('ol', { class: 'steps' },
      h('li', {}, h('p', {}, 'Open Spotify’s page for app keys and sign in. This needs Spotify Premium. Press “Create app”, and type Couchside as the name and the description.'), h('button', { class: 'btn', onclick: safe(() => call('spotifyDashboard')) }, 'Open the page')),
      h('li', {}, h('p', {}, 'Under “Redirect URIs”, paste this address and press Add. If it asks which APIs you will use, tick “Web API”. Then accept the terms and press Save.'), h('div', { class: 'actions' }, h('code', { class: 'sp-code' }, s.redirect), h('button', { class: 'btn', onclick: safe(async () => { await call('spotifyCopy'); toast('Copied'); }) }, 'Copy'))),
      h('li', {}, h('p', {}, 'Copy the Client ID from that page and paste it here. The client secret is not needed, so leave that one alone.'), h('div', { class: 'actions' }, field, go(s.again ? 'Connect again' : 'Connect Spotify'))));
    if (s.connected) sec.replaceChildren(h('h2', {}, `Spotify for ${me.name}`), h('p', { class: 'note' }, `Connected as ${s.name}. ${s.chosen ? `${s.chosen === 1 ? '1 playlist shows' : `${s.chosen} playlists show`} on your Music page.` : 'No playlists are chosen yet.'} Couchside only reads them and never changes anything on Spotify.`), h('div', { class: 'actions' }, h('button', { class: 'btn main', onclick: () => chooseLists(modal, draw) }, 'Choose playlists'), h('button', { class: 'btn', onclick: goMusic }, 'Go to Music'), s.more && likedButton(draw), h('button', { class: 'btn', onclick: safe(async () => { await call('spotifyOut'); toast('Spotify disconnected'); draw(); }) }, 'Disconnect Spotify')), h('p', { class: 'note' }, 'Your sign-in stays on this PC and is never part of a backup. On a new PC, connect again.'), err);
    else sec.replaceChildren(h('h2', {}, `Spotify for ${me.name}`), h('p', { class: 'note' }, s.again ? 'Spotify signed Couchside out. Press Connect again, and your playlists come back.' : 'Your playlists on the Music page, with the songs playing from YouTube without ads. You do this once for each profile, with that person’s own Spotify account.'), steps(), err);
  }; draw(); return sec;
}
