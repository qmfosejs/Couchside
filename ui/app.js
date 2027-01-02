import { calendarPage, remindButton, loadReminders, isListed, whenLine } from './calendar.js';
import * as gem from './ask.js';
import { entrySections } from './entry.js';
import { capabilities } from './player.js';
import * as dls from './downloads.js';
import * as seen from './watched.js';
import { kidPages, kidShell, kidSection, timeUp, withParent, askCode, hideFromKids, KID_TABS } from './kids.js';
import * as notes from './notes.js';
import * as party from './party.js';
import { firefoxGuide } from './firefox-guide.js';
import { board, arrange } from './rows.js';
import { spill } from './spill.js';
import { order, plain } from './search-order.js';
import { weatherBox } from './weather-box.js'; import { tvList } from './tvs.js';
import { hello, noGreeting } from './hello.js';
import { padPicture, cardAction } from './pad.js';
import './hints.js';
import { learn } from './keys.js';
import { controlsSections } from './controls-page.js';
import { away as liveAway, tryLive, placeChanged } from './live.js';
import { liveSettings, shopSettings, townSettings } from './live-settings.js';
import { TONES } from './tone.js';
import { gotMarks, ownPosters } from './print.js'; import { addonPosters, posterNews } from './addon-posters.js';
import { applyTheme, posterStyle, THEMES, posterChoices, posterArt, homeFront } from './themes.js';
import { pictureField, face as faceOf } from './picture.js';
import { walkthrough, addKitsu, AIMS, aimSays } from './welcome.js';
import { backupSection, bringBack } from './backup.js';
const forBackup = () => ({ modal, withParent, confirmBox, faceOf });
import { couchTime } from './couch.js';
import * as stopTimer from './timer.js';
import { titleStars, videoStars } from './stars.js';
import { h, icon, call, toast, art, clock, stills, addAddon, asks } from './lib.js';
import { onAction, focusFirst, suspendPad, setAway, act } from './input.js';
import { watchSmall, leaveSmall } from './small.js';
import { phoneSection, browserSection, pairAsk } from './phones.js';
import { keepSpot } from './spot.js';
import { remoteBtn, openRemote, playOnPc, connectPanel } from './remote-page.js';
import { createSidebar, sideEdge } from './sidebar.js';
import { createMusic } from './music.js'; import * as spotify from './spotify.js'; import { createTwitch } from './twitch.js'; import * as reports from './reports.js'; reports.watch();

const app = document.querySelector('#app'), phone = !!window.couchside.phone; // the same interface runs on both
let me = null, page = 'home', main = null, sheetStack = [], browseToken = 0, follows = [], ytSigned = false, yt = {}, colors = [];
const listeners = {};
const guard = fn => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message); } };
window.couchside.on((name, data) => listeners[name]?.(data));
if (!phone) watchSmall(() => { if (tvBtn.style.display === 'none') return false; tvBtn.click(); return true; }); listeners['mini-gone'] = leaveSmall;
listeners.away = on => { setAway(on); if (on) leaveSmall(); liveAway(on); document.documentElement.classList.toggle('asleep', !!on); }; listeners.place = () => placeChanged(); if (location.hash === '#test') window.tryLive = tryLive; listeners['timer-menu'] = () => stopTimer.openTimer(modal);
listeners.mini = m => {
  document.body.classList.toggle('mini-yt', m.on && m.youtube);
  if (m.on && m.stay) { if (m.youtube) nowYouTube?.stash(); refreshAfterWatching(); }
  else if (!m.on && m.youtube && !m.ended) nowYouTube?.unstash();
};
let nowYouTube = null; // the open video's bar and sidebar, kept while it floats
listeners.marks = gotMarks; listeners['addon-posters'] = posterNews;
listeners['yt-gone'] = () => nowYouTube?.dispose(); listeners['yt-tv-show'] = () => nowYouTube?.unstash();
listeners['stage-closed'] = () => { tvBtn.style.display = 'none'; if (playedFrom?.isConnected) playedFrom.focus(); refreshAfterWatching(); if (me && !me.kid && !phone) seen.refresh(); };
listeners['play-youtube'] = v => watchYouTube(v, 0);
listeners['addons-changed'] = ({ added = [], removed = [], problem }) => {
  if (!me) return; const some = l => l.length > 2 ? `${l.length} add-ons` : l.join(' and ');
  if (problem) return toast('Stremio signed you out. Open Settings to sign in again.');
  if (added.length) toast(`Added ${some(added)} from Stremio`); if (removed.length) toast(`Removed ${some(removed)}, as in Stremio`);
  // Show it right away, unless that would pull the page out from under someone
  if (!sheetStack.length && !document.querySelector('.modal') && !document.activeElement?.matches('input,textarea') && (page === 'settings' || ['home', 'series', 'movie'].includes(page) && main.scrollTop < 200)) { const at = main.scrollTop; go(page); if (page === 'settings') setTimeout(() => { main.scrollTop = at; }, 400); }
};
const tvBtn = h('button', { class: 'btn small tv-chip', style: { display: 'none' }, onclick: () => call('castShow') });
// The video plays in Couchside, where ads are blocked, and only its picture and sound go to the TV (tube-cast.js). Never YouTube's own app on the TV, which shows ads
const TUBE_TV = true;
let ytTv = null, onTvStatus = null; // the TV that plays the YouTube video, while one does
listeners['cast-away'] = name => toast(`Still playing on ${name}${[...navigator.getGamepads()].some(Boolean) ? '. Press in the left stick for its controls' : ''}`, () => tvBtn.click(), 'Show controls');
listeners['cast-status'] = s => { onTvStatus?.(s); const on = !s.gone && (s.state !== 'IDLE' || !s.why); tvBtn.style.display = on ? '' : 'none'; if (on) tvBtn.replaceChildren(icon('cast'), `${s.state === 'PAUSED' ? 'Paused' : 'Playing'} on ${s.device}`); };
listeners.timer = stopTimer.setUntil; call('stopTimer').then(stopTimer.setUntil);
listeners['time-up'] = () => { closeSheets(); stopTimer.touchGrass(modal); };
stopTimer.button.onclick = () => stopTimer.openTimer(modal);
// ---------- a phone as the remote, and in sync ----------
listeners['remote-act'] = n => { document.body.classList.add('pad'); act(n); };
listeners['remote-page'] = p => { if (me && TABS.concat([['search'], ['settings']]).some(t => t[0] === p)) { closeSheets(); go(p); } };
listeners['remote-text'] = t => { if (!me) return; const now = document.activeElement?.matches('input.field:not([type=password]),textarea') ? document.activeElement : null; if (!now) { closeSheets(); if (page !== 'search') go('search'); } const i = now || document.querySelector('.searchbar input'); if (i) { i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); } };
listeners['remote-open'] = guard(async o => {
  if (o.profile && me?.id !== o.profile) { const p = (await call('profiles')).profiles.find(x => x.id === o.profile); if (p) await enter(p); } if (!me) return toast('Choose a profile first'); document.querySelectorAll('.modal').forEach(x => x.remove());
  if (o.youtube) return watchYouTube(o.youtube, o.at); if (!o.item) return; if (o.item.live) return tune(o.item); const d = await call('details', o.item).catch(() => o.item); if (o.video) return play(d, o.video, d.videos || [], o.at); if (d.type === 'movie') return play(d, null, [], o.at); closeSheets(); details(o.item);
});
remoteBtn.onclick = () => openRemote(listeners); listeners.note = toast; if (phone) window.__back = () => { const before = document.activeElement; if (document.querySelector('.who') || !me) return false; if (page === 'home' && !sheetStack.length && !document.querySelector('.modal,body:not(.docked) .player,.ytbar,.remote,.welcome')) return false; act('back'); return true; };
const pcButton = msg => phone && h('button', { class: 'btn', onclick: () => playOnPc(msg(), me) }, 'Play on PC');
listeners['pair-ask'] = a => pairAsk(modal, a);
listeners.synced = async ({ profile }) => { if (!me) return document.querySelector('.who') && whoPage(); if (!profile) return whoPage(); const old = me; me = profile; applyTheme(me); ratings = await call('ratings').catch(() => ratings); saved = new Set((await call('myList').catch(() => [])).map(x => x.ref)); loadYouTube(); if (old.pic !== me.pic || old.name !== me.name || JSON.stringify(old.hidden) !== JSON.stringify(me.hidden)) drawTabs(); if (old.theme !== me.theme || old.posters !== me.posters || JSON.stringify(old.rows) !== JSON.stringify(me.rows)) go(page); if (JSON.stringify(old.services) !== JSON.stringify(me.services)) document.querySelector('#services')?.refresh(); if (old.pic !== me.pic || old.name !== me.name) document.querySelector('.chip')?.replaceChildren(faceOf(me)); refreshAfterWatching(); };
listeners['app-note'] = t => toast(t); listeners['yt-account'] = () => { refreshAfterWatching(); notes.refresh(); };
listeners.goto = where => { if (!me) return; closeSheets(); if (/^setup:\w+$/.test(where)) { if (!me.kid) welcome(where.slice(6), true); return; } if (where === 'spotify') return toSetting('#spotify-settings'); go(where); };
const css = u => `url("${String(u).replace(/["\\\n]/g, encodeURIComponent)}")`;

// ---------- profiles ----------
// ---------- first-time setup ----------
let bySelf = false;
async function welcome(from, canLeave) {
  await lookAtFirefox();
  const w = walkthrough({ root: app, canLeave, guide: () => openFirefoxGuide(), offer: () => !phone && !!firefoxIs?.signed && !firefoxIs.history, phone: phone && { connect: done => connectPanel(listeners, done), after: async () => { const r = await call('profiles'); if (r.profiles.length) { whoPage(); return true; } return false; } }, onBack: fn => onAction(a => a === 'back' ? fn() : !['up', 'down', 'left', 'right', 'accept'].includes(a)),
    create: async name => { const p = await call('createProfile', { name, fresh: true }); me = await call('selectProfile', p.id); applyTheme(me); yt = {}; follows = []; },
    restore: !phone && (() => bringBack(forBackup())), profile: () => me, done: () => enter(me), bySelf: () => { bySelf = true; whoPage(); }, stremio: async () => (await call('addons')).connected,
    youtube: { load: loadYouTube, state: () => yt, follows: () => follows } });
  w.start(from || (await call('addons')).connected && me ? from || 'youtube' : me ? 'stremio' : 'hello');
}
// ---------- updates ----------
const TVQ = [['auto', 'Auto'], ['1080', '1080p'], ['720', '720p'], ['480', '480p']];
const PHONES = false; // turn on when the Android app comes out
let pcLinked = false; if (phone) { const see = () => call('pcState').then(s => { pcLinked = !!s; }); see(); setInterval(see, 5000); listeners.pc = see; }
let update = null;
const updateBtn = h('button', { class: 'btn main small update', style: { display: 'none' }, onclick: () => updateForm() }, 'Update');
async function lookForUpdate() { update = await call('updateCheck'); updateBtn.style.display = update ? '' : 'none'; if (me) notes.refresh(); return update; }
listeners['update-found'] = u => { update = u; if (!me?.kid) { updateBtn.style.display = ''; if (me) { notes.refresh(); toast(`Couchside ${u.version} is ready. Press Update at the top`); } } };
listeners['update-open'] = u => { update = u; if (me && !me.kid) { document.querySelectorAll('.modal').forEach(x => x.remove()); updateForm(); } };
let firefoxIs = null; const startFirefox = { on: false, set: async v => { startFirefox.on = await call('firefoxStart', v); } };
const openFirefoxGuide = at => firefoxGuide({ at, modal, listeners, name: me.name, start: startFirefox });
async function lookAtFirefox() { if (phone) return; firefoxIs = await call('firefoxState').catch(() => null); startFirefox.on = !!firefoxIs?.start; notes.refresh(); }
notes.setup({ watch: v => watchYouTube(v, 0), modal: (...a) => modal(...a), details: i => details(i), updateForm: () => updateForm(), update: () => update, guide: () => openFirefoxGuide().catch(e => toast(e.message)), offer: () => !phone && !!firefoxIs?.signed && !me?.hidden?.includes('youtube'), cut: () => !phone && !!firefoxIs?.history && !firefoxIs.connected && !me?.hidden?.includes('youtube'), goCalendar: () => { closeSheets(); go('calendar'); }, more: () => phone ? [] : party.notices(() => { closeSheets(); go('friends'); }) });
if (!phone) dls.setup({ listeners, modal: (...a) => modal(...a), go: (id, over) => { if (over) closeSheets(); go(id); }, play: (item, video, more) => play(item, video, more, 0) });
seen.setup({ go: id => go(id), open: i => details(i), rateButtons: (...a) => rateButtons(...a), rate: async (w, v) => { const n = await call('rate', w, v); if (n) ratings[w.key] = n; else delete ratings[w.key]; } }); listeners['ask-liked'] = i => { if (me && !me.kid) setTimeout(async () => { await seen.refresh(); seen.askLiked(i); }, 900); };
gem.setup({ me: () => me, phone, modal: (...a) => modal(...a), setting: s => toSetting(s) });
if (!phone) party.setup({ me: () => me, modal: (...a) => modal(...a), confirmBox: (...a) => confirmBox(...a), listeners, notes: () => notes.refresh(), addonsChanged: () => { if (page === 'settings') go('settings'); }, goFriends: () => { closeSheets(); go('friends'); }, open: openTogether, look: c => c.kind === 'youtube' ? watchYouTube(c.video, 0) : details({ poster: null, ...c.item }) });
// Opens what the party is watching, found with this person's own add-ons
async function openTogether(c, at, next) {
  if (c.kind === 'youtube') return watchYouTube({ thumb: `https://i.ytimg.com/vi/${c.video.id}/hqdefault.jpg`, ...c.video }, at);
  const d = await call('details', c.item).catch(() => c.item), l = d.videos || [], v = c.video; if (!v) return play(d, null, l, at); let i = l.findIndex(e => v.season !== null && e.season === v.season && e.episode === v.episode); if (i < 0) i = l.findIndex(e => e.id === v.id); if (next && i < 0) i = l.findIndex(e => e.season > v.season || e.season === v.season && e.episode > v.episode); else if (next && l[i + 1]) i++; play(d, l[i] || v, l, at);
}
setInterval(() => { if (me) notes.refresh(); }, 60e3); const ringBells = () => { if (me && !me.kid && !phone) call('bellCheck').then(n => n && notes.refresh()).catch(() => { }); }; setInterval(ringBells, 15 * 60e3); setInterval(() => { if (me) call('calendar', true).then(notes.refresh, () => { }); }, 6 * 3600e3); // new dates, for reminders
function updateForm() {
  const err = h('p', { class: 'err' }), note = h('p', { class: 'note' }, phone ? 'Your web browser downloads the update. Open it when it is done and press Update. Your profiles, lists and accounts stay as they are.' : 'Couchside closes, updates itself and opens again in about a minute. Your profiles, lists and accounts stay as they are.'), bar1 = h('div', { class: 'meter' }, h('i'));
  const now = h('button', { class: 'btn main', 'data-first': '', onclick: async () => {
    now.disabled = true; err.textContent = ''; bar1.classList.add('on'); listeners['update-progress'] = p => { bar1.firstChild.style.width = p + '%'; note.textContent = p < 100 ? `Downloading, ${p}% done. You can leave this open.` : 'Installing. Couchside will close and open again.'; };
    try { await call('updateInstall'); } catch (e) { err.textContent = e.message; now.disabled = false; bar1.classList.remove('on'); note.textContent = 'Nothing was changed.'; }
  } }, 'Update now');
  const close = modal(h('h2', {}, `Couchside ${update.version} is ready`), update.notes && h('p', { class: 'whatsnew' }, update.notes), note, bar1, err, h('div', { class: 'actions' }, now, h('button', { class: 'btn', onclick: () => close() }, 'Later')));
}
setTimeout(() => lookForUpdate().catch(() => { }), 4000); setInterval(() => lookForUpdate().catch(() => { }), 6 * 3600e3);
async function whoPage(manage = false) { party.putAway(); tunes?.stop(); streams?.gone();
  await call('leaveProfile').catch(() => { }); document.querySelector('.time-up')?.remove(); document.body.classList.remove('kid-on'); me = null; notes.clear(); applyTheme(null);
  const r = await call('profiles'); colors = r.colors; if (!r.profiles.length && !bySelf) return welcome();
  const face = p => h('button', { class: 'face', style: { '--c': p.color }, onclick: () => !manage ? enter(p) : p.kid ? kidEdit(p.id) : profileForm(p) }, h('span', { class: 'disc' }, faceOf(p)), p.lock && h('span', { class: 'lock', title: 'Needs a code' }, icon('lock')), p.name);
  app.replaceChildren(h('div', { class: 'who' },
    h('img', { src: 'logo-big.svg', alt: 'Couchside', class: 'logo-big' }), h('h1', {}, !r.profiles.length ? 'Who is this for?' : manage ? 'Choose a profile to edit' : "Who's watching?"),
    h('div', { class: 'faces' }, r.profiles.map(face), r.profiles.length < 6 && h('button', { class: 'face', onclick: () => profileForm() }, h('span', { class: 'disc add' }, icon('plus')), 'Add a profile')),
    r.profiles.length > 0 && h('button', { class: 'btn quiet', onclick: guard(async () => { if (!manage && r.profiles.some(p => p.kid) && !await withParent(modal, async () => { const s = await call('parentState'); if (s.set && !s.ok) throw new Error('PARENT'); return true; })) return; if (manage) call('parentDone'); whoPage(!manage); }) }, manage ? 'Done' : 'Edit profiles')));
  focusFirst();
}
const kidEdit = async id => { const { kidForm } = await import('./kids.js'); kidForm({ modal, colors, pictureField, id, confirmBox, saved: () => whoPage(true) }).catch(e => toast(e.message)); };
function modal(...kids) {
  // A small x in the corner that stays in sight, and a press beside the window, both close it. Only a window marked data-keep has to be answered
  const keep = kids.some(k => k?.matches?.('[data-keep]')), leave = () => (close.via || close)(), x = !keep && h('button', { class: 'icon modal-x', type: 'button', 'aria-label': 'Close', title: 'Close', onclick: () => leave() }, icon('x'));
  const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' }, h('div', {}, kids, x)), before = document.activeElement;
  // Not when something was typed, and not when a drag only ended out there
  let typed = false, down = false; box.addEventListener('input', e => { if (e.target.matches('input:not([type=checkbox],[type=radio],[type=range],[type=search]),textarea')) typed = true; }); box.addEventListener('pointerdown', e => { down = e.target === box; }); box.addEventListener('click', e => { if (e.target === box && down && !typed && !keep && !box.classList.contains('grass')) leave(); down = false; });
  const off = onAction(a => { if (a === 'back') { if (!keep) leave(); return true; } return !['up', 'down', 'left', 'right', 'accept'].includes(a); });
  const close = () => { off(); box.remove(); if (before?.isConnected) before.focus(); };
  document.body.append(box); focusFirst(box); return close;
}
function profileForm(p, after = whoPage) {
  let color = p?.color || null;
  const name = h('input', { class: 'field', value: p?.name || '', placeholder: 'Name', maxlength: '24', 'aria-label': 'Name', 'data-first': '' });
  const err = h('p', { class: 'err' }), photo = pictureField(p, () => name.value, t => { err.textContent = t; });
  name.oninput = () => photo.letter();
  const sw = h('div', { class: 'swatches', role: 'group', 'aria-label': 'Color' }, colors.map(c => h('button', { type: 'button', style: { '--c': c }, 'aria-label': `Color ${colors.indexOf(c) + 1}`, 'aria-pressed': String(c === color), onclick: e => { color = c; photo.el.style.setProperty('--c', c); for (const b of sw.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); } })));
  const form = h('form', { onsubmit: async e => { e.preventDefault(); try { p ? await withParent(modal, () => call('updateProfile', p.id, { name: name.value, color, ...photo.value() })) : await withParent(modal, () => call('createProfile', { name: name.value, color, fresh: !bySelf, ...photo.value() })); close(); after(); } catch (x) { err.textContent = x.message; } } },
    photo.el, name, sw, err, h('div', { class: 'actions' }, h('button', { class: 'btn main' }, p ? 'Save' : 'Add profile'), h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'),
      p && h('button', { class: 'btn quiet', type: 'button', onclick: () => { close(); confirmBox(`Delete ${p.name}?`, 'This removes their list, watch progress and YouTube sign-in from this PC.', 'Delete profile', async () => { await withParent(modal, () => call('deleteProfile', p.id)); whoPage(); }); } }, 'Delete')));
  const close = modal(h('h2', {}, p ? `Edit ${p.name}` : 'Add a profile'), form);
}
function confirmBox(head, body, action, fn) {
  const close = modal(h('h2', {}, head), h('p', { class: 'note' }, body), h('div', { class: 'actions' }, h('button', { class: 'btn', 'data-first': '', onclick: () => close() }, 'Cancel'), h('button', { class: 'btn main', onclick: guard(async () => { close(); await fn(); }) }, action)));
}
asks.home = () => new Promise(ok => { const done = v => () => { close(); ok(v); }, close = modal(h('h2', {}, 'This add-on is on your home network'), h('p', { class: 'note' }, 'It runs on a device in your home, not on the internet. Add it only if you or someone you trust set it up.'), h('div', { class: 'actions' }, h('button', { class: 'btn', 'data-first': '', onclick: done(false) }, 'Cancel'), h('button', { class: 'btn main', onclick: done(true) }, 'Add it'))); close.via = done(false); });
// Links from the internet that led into the home and were stopped. Shows only when there are any
function homeStops() { const box = h('div', { id: 'home-stops' }), draw = l => box.replaceChildren(...l.length ? [h('p', { class: 'note' }, 'A link from the internet led to a device in your home, so Couchside stopped it. If you set this up yourself, allow it.'), ...l.map(x => h('div', { class: 'line' }, h('b', {}, x.host), h('button', { class: 'btn small', onclick: guard(async () => { draw(await call('homeAllow', x.host)); toast('Allowed. Try it again'); }) }, 'Allow')))] : []); if (!phone) call('homeStops').then(draw, () => { }); return box; }
// Opens a profile, asking for its password or the parent code when it needs one
async function unlock(p) {
  try { return await call('selectProfile', p.id); } catch (e) {
    if (e.message !== 'LOCKED' && e.message !== 'PARENT') throw e; let got = null; const own = e.message === 'LOCKED';
    if (own) await askCode(modal, { title: `Password for ${p.name}`, button: 'Open', check: async c => { got = await call('selectProfile', p.id, c); } }); else got = await withParent(modal, () => call('selectProfile', p.id)) || null; return got;
  }
}
async function enter(p) {
  const opened = await unlock(p).catch(e => { toast(e.message); return null; }); if (!opened) return; me = opened; gem.refresh(); document.body.classList.toggle('kid-on', !!me.kid); document.body.classList.toggle('novotes', !me.votes);
  applyTheme(me); ownPosters(); // each profile has its own look, color and posters
  if (phone || me.kid) noGreeting(); else hello(me);
  yt = {}; ytSigned = false; follows = []; loadYouTube(); ratings = await call('ratings').catch(() => ({})); if (!me.kid) await seen.refresh(); saved = new Set((await call('myList').catch(() => [])).map(x => x.ref));
  if (me.kid) { await kidStart(); go('home'); if (me.up) kidUp(); return; }
  call('kidList').then(l => { anyKids = l.length > 0; }, () => { }); await loadReminders(); shell(); go('home'); if (!phone) party.start().then(notes.refresh); notes.refresh(); loadBells(); setTimeout(ringBells, 25e3); lookAtFirefox(); const who = me.id; setTimeout(() => { if (me?.id === who) call('calendar', true).then(notes.refresh, () => { }); }, 8000);
  if (me.fresh && !me.kid) { const close = modal(h('h2', {}, `Hi ${me.name}`), h('p', { class: 'note' }, 'Want some help setting up your page? It goes one small step at a time.'), h('div', { class: 'actions' }, h('button', { class: 'btn main', 'data-first': '', onclick: () => { close(); welcome(null, true); } }, 'Yes, show me how'), h('button', { class: 'btn', onclick: () => { close(); call('setupDone'); } }, 'No thanks'))); }
}

async function loadYouTube() { const who = me?.id; try { const r = await call('youtubeState'); if (me?.id === who) { yt = r; ytSigned = r.signedIn; follows = r.follows; } } catch { /* shown where it matters */ } }

// ---------- frame ----------
const streams = phone ? null : createTwitch({ listeners, onAction, modal: (...a) => modal(...a), suspendPad, clear: () => closeSheets() });
const tunes = phone ? null : createMusic({ modal, listeners, onAction, openChannel: c => openChannel(c), subButton: () => subButtons(), clear: () => closeSheets(), watch: (v, at) => watchYouTube(v, at) });
const TABS = [['home', 'Home'], ['series', 'Shows'], ['movie', 'Movies'], ['live', 'Live'], ['sports', 'Sports'], ['youtube', 'YouTube'], ...phone ? [] : [['twitch', 'Twitch'], ['music', 'Music']], ['list', 'My list']];
const tabs = () => TABS.filter(([id]) => !me?.hidden?.includes(id)); // Home always stays
const drawTabs = () => document.querySelector('.top nav')?.replaceChildren(...tabs().map(([id, label]) => h('button', { 'data-tab': id, onclick: () => go(id) }, label)));
let anyKids = false; // whether this home has kid profiles
let kid = null; // a kid profile's own pages
const kidUp = () => { closeSheets(); document.querySelectorAll('.modal').forEach(m => m.remove()); const who = me; if (who?.kid) timeUp({ modal, root: document.body, name: who.name, onAction, leave: () => whoPage(), done: () => go('home') }); };
listeners['kid-time-up'] = () => kidUp(); listeners['kid-more'] = () => kid?.more(); listeners['yt-kid-stop'] = t => { if (t) toast(t); nowYouTube?.close(); };
async function kidStart() {
  const o = await call('kidTopics').catch(() => []);
  const sheet = name => { const before = document.activeElement, body = h('div'), el = h('div', { class: 'sheet kid-sheet', role: 'dialog', 'aria-label': name }, h('button', { class: 'icon close', 'aria-label': 'Back', onclick: () => close() }, icon('back')), body), close = () => { el.remove(); sheetStack = sheetStack.filter(c => c !== close); if (before?.isConnected) before.focus(); }; sheetStack.push(close); document.body.append(el); focusFirst(el); return { body, close, open: () => el.isConnected }; };
  trail = []; spot = -1; const x = { me: () => me, main: () => main, modal, row, searchBar, topics: o, face: faceOf, go: id => go(id), leave: () => whoPage(), play, playButton, watch: (v, at) => watchYouTube(v, at), sheet };
  kid = kidPages(x); kid.downloads = () => dls.page(main); const s = kidShell(x); if (!phone) s.top.querySelector('.kid-time').before(dls.topButton()); main = h('main', { onscroll: () => s.top.classList.toggle('solid', main.scrollTop > 40) }); app.replaceChildren(h('div', { class: 'shell kid' }, s.back, s.top, main));
}
function shell() {
  learn();
  kid = null; trail = []; spot = -1;
  main = h('main', { onscroll: () => { top.classList.toggle('solid', main.scrollTop > 40); document.documentElement.style.setProperty('--deep', String(Math.min(.9, Math.max(0, main.scrollTop - 120) / 480).toFixed(2))); } });
  const top = h('div', { class: 'top' }, h('span', { class: 'mark' }, h('img', { src: 'logo.svg', alt: '', class: 'logo-mark' }), 'Couchside'),
    h('nav', { 'aria-label': 'Main' }, tabs().map(([id, label]) => h('button', { 'data-tab': id, onclick: () => go(id) }, label))),
    phone && remoteBtn, h('button', { class: 'icon', 'data-tab': 'search', 'aria-label': 'Search', onclick: () => go('search') }, icon('search')), stopTimer.button, tvBtn, updateBtn,
    h('button', { class: 'icon', 'data-tab': 'calendar', 'aria-label': 'Calendar', title: 'Calendar', onclick: () => go('calendar') }, icon('calendar')), !phone && dls.topButton(), !phone && party.friendsBtn, !phone && party.chatsBtn, notes.bell,
    h('button', { class: 'icon', 'data-tab': 'settings', 'aria-label': 'Settings', onclick: () => go('settings') }, icon('gear')),
    !phone && h('button', { class: 'icon to-desk', 'aria-label': 'Go to the desktop', title: 'Go to the desktop', onclick: () => call('toDesktop') }, icon('desk')),
    h('button', { class: 'disc chip', style: { '--c': me.color }, 'aria-label': `${me.name}, switch profile`, onclick: () => whoPage() }, faceOf(me)));
  app.replaceChildren(h('div', { class: 'shell' }, top, main));
}
// The main pages someone went through, for the back and forward buttons of a mouse. Windows and titles are not pages
let trail = [], spot = -1, travelling = false, wentAt = 0;
function travel(step) {
  if (!me || Date.now() - wentAt < 250 || document.querySelector('.who,.welcome,.time-up')) return; wentAt = Date.now(); if (document.querySelector('.modal.grass')) return; if (document.querySelector('.ytbar')) { if (step < 0) act('back'); return; }
  for (const m of [...document.querySelectorAll('.modal')].reverse()) { m.querySelector('.modal-x')?.click(); if (m.isConnected) return; }
  if (sheetStack.length) { closeSheets(); return; } // a title lies over its page: back shows the page
  const ok = i => trail[i] && (kid || trail[i] === 'home' || !me.hidden?.includes(trail[i])); let i = spot + step; while (trail[i] && !ok(i)) i += step; if (!trail[i]) return; spot = i; travelling = true; try { go(trail[i]); } finally { travelling = false; }
}
listeners.travel = step => travel(step); addEventListener('mouseup', e => { if (e.button === 3 || e.button === 4) { e.preventDefault(); travel(e.button === 3 ? -1 : 1); } }, true);
function go(id) {
  if (!travelling && trail[spot] !== id) { trail = [...trail.slice(0, spot + 1), id].slice(-50); spot = trail.length - 1; }
  if (id === 'settings' && page !== id) openGroups.clear(); // tidy again each time
  page = id; browseToken++; main.scrollTop = 0; main.classList.remove('named');
  for (const b of document.querySelectorAll('[data-tab]')) b.dataset.tab === id ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  main.replaceChildren(); if (kid) { (kid[id] || kid.home)(); if (id !== 'search') document.querySelector(`[data-tab=${id}]`)?.focus({ preventScroll: true }); return; }
  ({ home: () => browsePage(), series: () => browsePage('series'), movie: () => browsePage('movie'), live: livePage, sports: sportsPage, youtube: youtubePage, music: () => tunes.page(main), twitch: () => streams.page(main), list: listPage, downloads: () => dls.page(main), watched: () => seen.page(main), friends: () => party.friendsPage(main), calendar: () => { const t = browseToken; calendarPage({ main, searchBar, open: i => details(i), alive: () => t === browseToken, changed: notes.refresh }); }, service: servicePage, history: historyPage, connections: connectionsPage, search: searchPage, settings: settingsPage })[id]();
  if (id !== 'search') document.querySelector(`[data-tab=${id}]`)?.focus({ preventScroll: true });
}
let holding = null; // the video whose dislike button is held down: that means its whole channel
onAction((a, again) => {
  if (a === 'lt' && me && !document.querySelector('.modal,.time-up,body:not(.docked) .player,.ytbar')) { if (!again) { const c = document.activeElement?.closest?.('.clipcard'); holding = c?.hideIt ? { go: c.hideIt, at: Date.now(), spot: { box: c.parentElement, next: c.nextElementSibling } } : null; } else if (holding && Date.now() - holding.at > 750) { const x = holding; holding = null; x.go(x.spot); return true; } else if (holding) return true; }
  if (['x', 'lt', 'rt', 'view', 'r3'].includes(a) && me && !document.querySelector('.modal,.time-up,body:not(.docked) .player,.ytbar') && cardAction(a, again)) return true;
  if (!me || document.querySelector('.modal,.time-up,body:not(.docked) .player,.ytbar')) return false;
  if (a === 'back') { if (sheetStack.length) sheetStack.at(-1)(); else if (page !== 'home') go('home'); else whoPage(); return true; }
  if (a === 'search') { closeSheets(); go('search'); return true; }
  if (a === 'start') { if (kid) return true; closeSheets(); go('settings'); return true; }
  if ((a === 'lb' || a === 'rb') && !sheetStack.length) { const all = kid ? KID_TABS : tabs(), i = all.findIndex(t => t[0] === page); go(all[(i + (a === 'rb' ? 1 : -1) + all.length) % all.length][0]); return true; }
  return false;
});

// ---------- cards ----------
const where = i => i.sources?.length > 2 ? `${i.sources[0]} and ${i.sources.length - 1} more` : (i.sources || []).join(', ');
const posterCard = i => { const c = h('button', { class: 'poster', 'data-ref': i.ref, title: i.sources?.length ? `From ${i.sources.join(', ')}` : null, onclick: () => details(i) }, posterArt(i), h('div', { class: 'under' }, h('b', {}, i.name), h('span', {}, [i.year, i.type === 'movie' ? 'Movie' : i.type === 'series' ? 'Show' : null].filter(Boolean).join(', ')), titleStars(i))); seen.dress(c); return c; };
const bar = p => p > 0 && h('div', { class: 'bar' }, h('i', { style: { width: Math.min(100, p) + '%' } }));

// ---------- saving YouTube videos ----------
let saved = new Set(); // what is on this profile's Couchside list
const videoRef = id => `youtube|${id}`;
const paint = (b, on, label) => { b.replaceChildren(icon(on ? 'check' : label.icon)); b.classList.toggle('on', on); b.title = on ? label.on : label.off; b.setAttribute('aria-label', b.title); b.setAttribute('aria-pressed', String(on)); };
const LIST = { icon: 'plus', on: 'Remove from My list', off: 'Add to My list' }, LATER = { icon: 'clock', on: 'Remove from Watch Later on YouTube', off: 'Watch Later on YouTube' };
// ---------- likes and dislikes, which shape this profile's recommendations ----------
let ratings = {};
const UP = { icon: 'up', on: 'Liked. Press to undo', off: 'Like: recommend more like this' }, DOWN = { icon: 'down', on: 'Disliked. Press to undo', off: 'Dislike: recommend less like this' };
function rateButtons(what, cls) {
  const make = value => { const b = h('button', { class: `${cls} rate-${value > 0 ? 'up' : 'down'}`, tabindex: cls === 'tool' ? '-1' : '0', onclick: guard(async () => {
    const w = what(), now = await call('rate', w, ratings[w.key] === value ? 0 : value); if (now) ratings[w.key] = now; else delete ratings[w.key]; draw();
    const v = w.video; if (now < 0 && v?.channelId && !kid && !ratings['channel|' + v.channelId]) toast('Disliked. Expect less like this', () => hideChannel({ id: v.channelId, name: v.channel }), `Hide ${v.channel || 'this channel'}`);
    else toast(now > 0 ? 'Liked. Expect more like this' : now < 0 ? 'Disliked. Expect less like this' : 'Rating removed');
    const card = now && (b.closest('.recs') || now < 0 && b.closest('[data-offers]')) && b.closest('.rated,.clipcard'); if (card && now < 0) { const sec = card.closest('.row'); card.remove(); if (!sec.querySelector('.rated,.clipcard')) sec.remove(); }
  }) }); return b; };
  const up = make(1), down = make(-1), one = (b, on, l) => { b.replaceChildren(icon(l.icon)); b.classList.toggle('on', on); b.title = on ? l.on : l.off; b.setAttribute('aria-label', l.icon === 'up' ? 'Like' : 'Dislike'); b.setAttribute('aria-pressed', String(on)); };
  const draw = () => { const r = ratings[what()?.key]; one(up, r === 1, UP); one(down, r === -1, DOWN); };
  draw(); return { els: [up, down], draw };
}
const slim = ({ id, title, channel, channelId, thumb, length, duration }) => ({ id, title, channel, channelId, thumb, length, duration });
const rateVideo = (get, cls) => rateButtons(() => { const v = get(); return v && { key: videoRef(v.id), kind: 'youtube', video: slim(v) }; }, cls);
// Nothing from this channel is offered again. What is on the page goes too, and comes back with an undo
const hideChannel = guard(async (c, spot = null) => {
  await call('hideChannel', c, true); ratings['channel|' + c.id] = -1; follows = follows.filter(f => f.id !== c.id);
  const gone = [...document.querySelectorAll('.clipcard')].filter(x => x.dataset.ch === c.id && !x.closest('.channel-sheet,[data-keeps]')).map(x => [x, x.parentElement, x.nextElementSibling]), was = document.activeElement?.closest('.clipcard'), near = gone.some(g => g[0] === was) && [...was.parentElement.children].find(x => x.matches('.clipcard') && x.dataset.ch !== c.id);
  // A card stays where the videos were, with the way back on it, until the page is left. The controller is on it right away: A brings the channel back
  const at = gone.find(g => g[0] === was) || spot?.box?.isConnected && [null, spot.box, spot.next?.isConnected ? spot.next : null] || gone[0], undo = guard(async () => {
    if (!note.isConnected && done) return; done = true; await call('hideChannel', c, false); delete ratings['channel|' + c.id]; follows = (await call('youtubeState')).follows; loadBells(); const on = note.contains(document.activeElement); let back = null;
    for (const [x, box, next] of [...gone].reverse()) if (box.isConnected) { box.insertBefore(x, next?.parentElement === box ? next : null); if (x === at?.[0] || !back) back = x; } note.remove(); if (on) (back || at?.[1])?.querySelector?.('button')?.focus({ preventScroll: true }); toast(`${c.name || 'This channel'} is back`);
  }); let done = false; const note = h('div', { class: 'clipcard hid', role: 'group', 'aria-label': `${c.name || 'This channel'} is hidden` }, h('div', {}, h('b', {}, `${c.name || 'This channel'} is hidden`), h('span', {}, 'Nothing from it shows up anymore'), h('button', { class: 'btn main undo-hide', onclick: undo }, 'Undo')));
  if (at?.[1]) at[1].insertBefore(note, at[0] || at[2]); for (const [x] of gone) x.remove();
  if (note.isConnected) { if (document.body.classList.contains('pad') || was) note.querySelector('button').focus({ preventScroll: true }); } else near?.querySelector?.('button')?.focus({ preventScroll: true });
  for (const b of document.querySelectorAll('#toasts .undo')) if (b.textContent.startsWith('Hide ')) b.parentElement.remove(); // that is done now
  toast(`${c.name || 'This channel'} is hidden`, undo, 'Undo', 12000);
});
const pickCard = i => h('div', { class: 'rated' }, posterCard(i), h('div', { class: 'tools' }, rateButtons(() => ({ key: i.ref, kind: 'title', item: i }), 'tool').els));
// A recommended title or video with a way to say no. The row closes the gap, and the taste of this profile learns from it
function skippable(card, what, name) {
  const no = h('button', { class: 'corner nope', title: 'Not interested', 'aria-label': `Not interested in ${name}`, onclick: guard(async () => {
    const w = what(), line = card.parentElement, next = card.nextElementSibling, near = (card.nextElementSibling || card.previousElementSibling)?.querySelector('button'); await call('rate', w, -1); ratings[w.key] = -1; card.remove(); near?.focus({ preventScroll: true });
    toast('Got it. Expect less like this', guard(async () => { await call('rate', w, 0); delete ratings[w.key]; if (line.isConnected) line.insertBefore(card, next?.isConnected ? next : null); })); }) }, icon('x'), h('span', {}, 'Not interested'));
  card.querySelector('.corner')?.remove(); card.append(no); return card;
}
const skipVideo = v => skippable(videoCard(v), () => ({ key: videoRef(v.id), kind: 'youtube', video: slim(v) }), v.title), skipTitle = (card, i) => skippable(card, () => ({ key: i.ref, kind: 'title', item: i }), i.name);
const alertCard = a => { const c = h('div', { class: 'rated alert' }, posterCard(a.item), h('button', { class: 'corner', 'aria-label': `Dismiss alert for ${a.item.name}`, title: 'Dismiss', onclick: guard(async () => { await call('dismissAlert', a.key); const sec = c.closest('.row'); c.remove(); if (!sec.querySelector('.alert')) sec.remove(); }) }, icon('x')));
  c.querySelector('.under b').after(h('span', { class: `news${a.out ? '' : ' soon'}` }, a.text)); return c; };
function saveButtons(get, cls) {
  const rate = rateVideo(get, cls);
  const list = h('button', { class: `${cls} save-list`, tabindex: cls === 'tool' ? '-1' : '0', onclick: guard(async () => {
    const video = slim(get()), id = video.id, on = await call('toggleList', { ref: videoRef(id), kind: 'youtube', video });
    on ? saved.add(videoRef(id)) : saved.delete(videoRef(id)); draw(); toast(on ? 'Added to My list' : 'Removed from My list'); if (page === 'list' && list.closest('main')) go('list');
  }) });
  const later = h('button', { class: `${cls} save-later`, tabindex: cls === 'tool' ? '-1' : '0', onclick: guard(async () => {
    const id = get().id, on = !yt.later?.includes(id);
    if (!yt.canEdit) await loadYouTube(); // it may have been approved from the comments sidebar
    if (!yt.canEdit) return askToEdit(() => later.click());
    later.disabled = true; try { await call('setYouTubeLater', id, on); } finally { later.disabled = false; }
    yt.later = on ? [...(yt.later || []), id] : yt.later.filter(x => x !== id); draw(); toast(on ? 'Saved to Couchside Watch Later on YouTube' : 'Removed from Watch Later'); document.querySelector('#later-row')?.refresh();
  }) });
  const draw = () => { const id = get()?.id; paint(list, saved.has(videoRef(id)), LIST); paint(later, !!yt.later?.includes(id), LATER); later.style.display = ytSigned ? '' : 'none'; rate.draw(); };
  draw(); return { els: [list, later, ...rate.els], draw };
}
function askToEdit(then, sub = false) {
  const close = modal(h('h2', {}, sub ? 'Subscribe from Couchside' : 'Turn on Watch Later'), h('p', { class: 'note' }, 'Google needs to approve this once for your profile. Its page will say Couchside can manage your YouTube videos, ratings and comments, because Google has no smaller permission.' + (sub ? '' : ' Couchside keeps saved videos in a private playlist called Couchside Watch Later, since Google does not let apps use the built-in Watch Later list.')),
    h('div', { class: 'actions' }, h('button', { class: 'btn main', 'data-first': '', onclick: guard(async () => { close(); toast('Approve it in your browser'); if (await call('youtubeConnect', true)) { await loadYouTube(); then(); } }) }, 'Continue')));
}
function laterRow() {
  const slot = h('div', { id: 'later-row' });
  slot.refresh = () => call('youtubeLater').then(vs => slot.replaceChildren(...vs.length ? [row('Watch Later', vs.map(v => { const c = videoCard(v); c.dataset.keeps = ''; return c; }))] : [])).catch(() => { });
  slot.refresh(); return slot;
}

// Following a channel in Couchside, unless this profile's YouTube account is subscribed already
function followButton(c, cls = 'follow') {
  if (!c.id || yt.subscribed?.includes(c.id)) return null; const on = () => follows.some(f => f.id === c.id), b = h('button', { class: cls, onclick: guard(async () => { const now = await call('follow', { id: c.id, name: c.name }); follows = now ? [...follows, { id: c.id, name: c.name }] : follows.filter(f => f.id !== c.id); b.textContent = now ? `Following ${c.name}` : `Follow ${c.name}`; }) }, on() ? `Following ${c.name}` : `Follow ${c.name}`); return b;
}
// Subscribe and the bell, for the bar over a video and for a channel's page. Without a connected account it follows the channel in Couchside instead
let bells = []; const loadBells = () => call('bells').then(l => { bells = l; }).catch(() => { bells = []; });
function subButtons() {
  let c = null; const sub = h('button', { class: 'btn sub' }), ring = h('button', { class: 'icon ring' }), linked = () => yt.signedIn || yt.canEdit, on = () => linked() ? !!yt.subscribed?.includes(c.id) : follows.some(f => f.id === c.id);
  const draw = () => { const ok = !!c?.id && !kid; sub.style.display = ring.style.display = ok ? '' : 'none'; if (!ok) return; const s = on(), r = bells.includes(c.id), w = linked() ? ['Subscribe', 'Subscribed'] : ['Follow', 'Following']; sub.textContent = w[+s]; sub.classList.toggle('on', s); sub.setAttribute('aria-pressed', String(s)); sub.title = s ? `Press to ${linked() ? 'unsubscribe' : 'stop following'}` : linked() ? 'Subscribes with your YouTube account' : 'Follows this channel in Couchside'; ring.replaceChildren(icon('bell')); ring.classList.toggle('on', r); ring.setAttribute('aria-pressed', String(r)); ring.title = r ? 'You are told when this channel uploads. Press to turn off' : 'Tell me when this channel uploads'; ring.setAttribute('aria-label', ring.title); };
  sub.onclick = guard(async () => { const x = c, want = !on(); if (linked()) { if (!yt.canEdit) await loadYouTube().catch(() => { }); if (!yt.canEdit) return askToEdit(() => sub.click(), true); // it may have been approved from the comments
    sub.disabled = true; try { const now = await call('youtubeSubscribe', x.id, x.name, want); yt.subscribed = (yt.subscribed || []).filter(i => i !== x.id).concat(now ? x.id : []); if (!now) bells = bells.filter(i => i !== x.id); toast(now ? `Subscribed to ${x.name}` : `Unsubscribed from ${x.name}`, now ? null : guard(async () => { await call('youtubeSubscribe', x.id, x.name, true); yt.subscribed.push(x.id); draw(); })); } finally { sub.disabled = false; } } else { const now = await call('follow', { id: x.id, name: x.name }); follows = now ? [...follows, { id: x.id, name: x.name }] : follows.filter(f => f.id !== x.id); } draw(); });
  ring.onclick = guard(async () => { const now = await call('bell', c.id, c.name, !bells.includes(c.id)); bells = bells.filter(i => i !== c.id).concat(now ? c.id : []); toast(now ? `You will be told when ${c.name} uploads` : `No more notices from ${c.name}`); draw(); });
  return { els: [sub, ring], set(x) { c = x; draw(); } };
}
// A channel's name that opens the channel. Kid profiles only see its name
const channelName = v => !v.channel ? null : kid || !v.channelId ? v.channel : h('a', { class: 'chan', title: `Open ${v.channel}`, onclick: e => { e.preventDefault(); e.stopPropagation(); openChannel({ id: v.channelId, name: v.channel }); } }, v.channel);
const between = l => l.filter(Boolean).flatMap((x, i) => i ? [', ', x] : [x]);
// One channel: its videos, live streams and playlists, and a search through them. Shorts are left out here as everywhere
function openChannel(c) {
  const before = document.activeElement, body = h('div', { class: 'page channel' }), sheet = h('div', { class: 'sheet channel-sheet', role: 'dialog', 'aria-label': c.name || 'Channel' }, h('button', { class: 'icon close', 'aria-label': 'Back', onclick: () => close() }, icon('back')), body);
  const close = () => { sheet.remove(); sheetStack = sheetStack.filter(x => x !== close); if (before?.isConnected) before.focus(); }; sheetStack.push(close); document.body.append(sheet);
  const chanSub = subButtons(), top = h('header', { class: 'channel-top' }), out = h('div', { class: 'channel-out' }), tabs = h('div', { class: 'seasons', role: 'group', 'aria-label': 'Parts of this channel' }), look = searchBar(`Search ${c.name || 'this channel'}`, async (q, fresh) => { if (!q) return show(tab); mark(null); await fill(() => call('youtubeChannel', c.id, 'search', q), r => r.videos, `Nothing on ${c.name} matches “${q}”.`, fresh); }, false, null, null, 'youtube'); let tab = 'videos', run = 0, drawn = false;
  const hideBtn = h('button', { class: 'btn quiet', id: 'hide-channel', onclick: guard(async () => { if (ratings['channel|' + c.id]) { await call('hideChannel', { id: c.id, name: c.name }, false); delete ratings['channel|' + c.id]; toast(`${c.name} can show up again`); } else await hideChannel({ id: c.id, name: c.name }); hideWord(); }) }), hideWord = () => { hideBtn.textContent = ratings['channel|' + c.id] ? 'Show this channel again' : 'Hide this channel'; };
  const mark = id => { for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.t === id)); }, grid = vs => h('div', { class: 'grid wide' }, vs.map(v => videoCard(v)));
  const head = r => { if (drawn || !r.name) return; drawn = true; c.name = r.name; if (r.id) c.id = r.id; look.querySelector('input').placeholder = `Search ${r.name}`; const pic = h('span', { class: 'channel-pic' }, (r.name[0] || '?').toUpperCase(), r.avatar && h('img', { src: r.avatar, alt: '', referrerpolicy: 'no-referrer', onerror: e => e.target.remove() })), subbed = yt.subscribed?.includes(c.id);
    top.replaceChildren(...[r.banner && h('img', { class: 'channel-banner', src: r.banner, alt: '', referrerpolicy: 'no-referrer', onerror: e => e.target.remove() }), h('div', { class: 'channel-who' }, pic, h('div', {}, h('h1', {}, r.name), h('p', { class: 'note' }, [r.fans, subbed && 'You are subscribed on YouTube'].filter(Boolean).join('. '))), h('div', { class: 'channel-acts' }, chanSub.els, hideBtn))].filter(Boolean)); chanSub.set(c); hideWord();
    const has = n => !r.tabs.length || r.tabs.includes(n); tabs.replaceChildren(...[['videos', 'Videos', true], ['live', 'Live', r.tabs.includes('Live')], ['playlists', 'Playlists', has('Playlists')]].filter(x => x[2]).map(([id, l]) => h('button', { 'data-t': id, onclick: () => { look.querySelector('input').value = ''; show(id); } }, l))); mark(tab); };
  async function fill(ask, pick, none, fresh = () => true) { const mine = ++run; out.replaceChildren(h('div', { class: 'grid wide' }, ghosts(true, 8))); try { const r = await ask(); if (mine !== run || !fresh() || !sheet.isConnected) return; head(r); const l = pick(r); out.replaceChildren(l.length ? grid(l) : h('p', { class: 'note' }, none)); } catch (e) { if (mine === run) out.replaceChildren(h('p', { class: 'note' }, e.message), h('button', { class: 'btn', onclick: () => show(tab) }, 'Try again')); } }
  async function show(id) { tab = id; mark(id); if (id !== 'playlists') return fill(() => call('youtubeChannel', c.id, id), r => r.videos, id === 'live' ? 'No live streams here.' : 'No videos here yet.'); const mine = ++run; out.replaceChildren(h('div', { class: 'grid wide' }, ghosts(true, 8)));
    try { const r = await call('youtubeChannel', c.id, 'playlists'); if (mine !== run) return; head(r); out.replaceChildren(r.playlists.length ? h('div', { class: 'grid wide' }, r.playlists.map(p => { const pic = art(p.thumb, p.title); if (p.count) pic.append(h('span', { class: 'len' }, p.count)); return h('div', { class: 'clipcard' }, h('button', { onclick: () => list(p) }, pic, h('div', { class: 'under' }, h('b', {}, p.title)))); })) : h('p', { class: 'note' }, 'No playlists here.')); } catch (e) { if (mine === run) out.replaceChildren(h('p', { class: 'note' }, e.message)); } }
  async function list(p) { const back = h('button', { class: 'btn quiet', onclick: () => show('playlists') }, icon('back'), 'All playlists'); await fill(() => call('youtubePlaylist', p.id), l => l, 'This playlist has nothing that can play here.'); if (sheet.isConnected) { out.prepend(h('div', { class: 'line playlist-line' }, back, h('h2', {}, p.title))); back.focus(); } }
  body.append(top, look, tabs, out); show('videos'); focusFirst(sheet);
}

function videoCard(v, { onRemove, progress, from = 'Continue watching' } = {}) {
  const pic = art(v.thumb, v.title);
  const pct = progress ?? v.watched;
  if (v.length || v.live) pic.append(h('span', { class: 'len' }, v.live ? 'Live' : v.length));
  if (pct) pic.append(bar(pct));
  const fb = followButton({ id: v.channelId, name: v.channel });
  const card = h('div', { class: 'clipcard', 'data-ch': v.channelId || '' }, h('button', { onclick: () => watchYouTube(v, v.resume ?? (v.watched && v.duration ? v.duration * v.watched / 100 : 0)) }, pic,
    h('div', { class: 'under' }, h('b', {}, v.title), h('span', {}, between([channelName(v), v.published || v.views])), videoStars(v.id))),
    onRemove && h('button', { class: 'corner', 'aria-label': `Remove ${v.title} from ${from}`, onclick: onRemove }, icon('x')), h('div', { class: 'tools' }, saveButtons(() => v, 'tool').els), fb);
  if (v.channelId && !kid) card.hideIt = spot => hideChannel({ id: v.channelId, name: v.channel }, spot); return card;
}
function continueCard(r, refresh) {
  const remove = guard(async () => { await call('forgetProgress', r.key); refresh(); });
  const pct = r.duration ? r.time / r.duration * 100 : 0;
  if (r.kind === 'youtube') return videoCard({ ...r.video, resume: r.time, watched: 0 }, { progress: pct, onRemove: remove });
  const pic = art(stills(r.item, r.video?.thumb), r.item.name); // always the real picture, whatever the poster style
  if (pct) pic.append(bar(pct));
  const line = r.video ? `Season ${r.video.season}, episode ${r.video.episode}` : r.duration ? `${clock(r.duration - r.time)} left` : '';
  return h('div', { class: 'clipcard' }, h('button', { onclick: guard(async () => { const full = r.video ? await call('details', r.item) : r.item; play(full, r.video, full.videos || [], r.time); }) }, pic,
    h('div', { class: 'under' }, h('b', {}, r.item.name), h('span', {}, r.next || (r.video && r.time <= 20) ? `Up next: ${line.toLowerCase()}` : line), titleStars(r.item))),
    h('button', { class: 'corner', 'aria-label': `Remove ${r.item.name} from Continue watching`, onclick: remove }, icon('x')),
    r.video && h('button', { class: 'follow', onclick: () => details(r.item) }, 'All episodes'));
}
const row = (label, cards, extra) => h('section', { class: 'row' }, h('header', {}, h('h2', {}, label), extra), rail(cards));
// A row that scrolls sideways, with mouse buttons that appear over its far edges
function rail(cards) {
  const strip = h('div', { class: 'strip' }, cards), side = d => h('button', { class: `nudge ${d < 0 ? 'left' : 'right'}`, tabindex: '-1', 'aria-hidden': 'true', onclick: () => {
    const [a, b] = strip.children, step = b ? b.offsetLeft - a.offsetLeft : strip.clientWidth / 2;
    strip.scrollBy({ left: d * step * 3, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  } }, h('span', {}, icon(d < 0 ? 'back' : 'right')));
  const left = side(-1), right = side(1), check = () => { left.hidden = strip.scrollLeft < 8; right.hidden = strip.scrollLeft + strip.clientWidth > strip.scrollWidth - 8; };
  strip.addEventListener('scroll', check, { passive: true }); new ResizeObserver(check).observe(strip); strip.addEventListener('pointerenter', check);
  return h('div', { class: 'rail' }, strip, left, right);
}
const ghosts = (wide, n = 7) => Array.from({ length: n }, () => h('div', { class: wide ? 'ghost w' : 'ghost' }));

function continueRow(kind) {
  const slot = h('div', { 'data-offers': '' });
  const fill = async () => {
    const list = (await call('continueWatching').catch(() => [])).filter(r => !kind || (kind === 'youtube' ? r.kind === 'youtube' : r.kind === 'title' && (kind === 'titles' || (r.item.type === 'movie') === (kind === 'movie'))));
    const cards = list.map(r => continueCard(r, fill));
    slot.replaceChildren(...cards.length ? [row(kind === 'youtube' && page === 'home' ? 'Continue watching on YouTube' : 'Continue watching', cards)] : []);
  };
  fill(); if (kind !== 'youtube') call('continueCheck').then(changed => { if (changed && slot.isConnected) fill(); }).catch(() => { });
  slot.refresh = fill; return slot;
}
// Says what is wrong with the YouTube sign-in, with the button that fixes it right there
function ytFix(p, then) {
  const err = h('p', { class: 'err' }), kids = [h('p', { class: 'note' }, p.message)], go1 = (l, f, main) => h('button', { class: `btn small${main ? ' main' : ''}`, onclick: async e => { const b = e.currentTarget, was = b.textContent; b.disabled = true; err.textContent = ''; try { await f(b); } catch (x) { err.textContent = x.message; } finally { b.disabled = false; b.textContent = was; } } }, l);
  const connect = go1('Connect again', async b => { b.textContent = 'Waiting for your browser…'; if (await call('youtubeConnect')) { toast('YouTube is connected again'); await loadYouTube(); then(); } }, true), why = go1('Signed out every week?', async () => weekly());
  if (p.code === 'expired' || p.code === 'refused') kids.push(connect, why); else if (p.code === 'quota') { /* it comes back by itself */ } else if (p.code === 'sealed' || p.code === 'api-off') kids.push(go1('Fix it in Settings', async () => { toSetting('#yt-settings'); }, true)); else kids.push(go1('Try again', async () => { await call('youtubeRecheck').catch(() => { }); then(); }, true));
  return h('div', { class: 'yt-fix', role: 'status' }, kids, err);
}
function weekly() {
  const close = modal(h('h2', {}, 'Stop Google signing you out'), h('p', {}, 'While your Google key is marked “Testing”, Google ends its sign-ins after 7 days. One setting stops that.'), h('ol', { class: 'steps' }, h('li', {}, h('p', {}, 'Open Google’s page, signed in as the account that made the key.'), h('button', { class: 'btn', onclick: () => call('googlePage', 'audience') }, 'Open the page')), h('li', {}, h('p', {}, 'If it says “Testing”, press “Publish app”, then “Confirm”. If it already says “In production”, there is nothing to change.')), h('li', {}, h('p', {}, 'Come back and press Connect again. The new sign-in stays.'))), h('p', { class: 'note' }, 'Publishing does not make anything of yours public. The key is still only on this PC. Google may show a page that says it has not checked this app. That is your own key: choose Advanced, then continue.'));
}
function uploadsRow(grid = false) {
  const slot = h('div', { 'data-offers': '' });
  const wrap = kids => grid ? h('section', { class: 'row' }, h('header', {}, h('h2', {}, 'New from channels you follow')), kids) : null;
  const fill = async () => {
    slot.replaceChildren(row('New from channels you follow', ghosts(true, 5)));
    let r; try { r = await call('youtubeUploads'); } catch (e) { r = { videos: [], state: 'error', message: e.message }; }
    const fix = r.problem && ytFix(r.problem, fill); if (r.videos.length && fix) { const one = row('New from channels you follow', r.videos.map(v => videoCard(v))); one.querySelector('header').after(fix); return slot.replaceChildren(one); } if (fix) return slot.replaceChildren(h('section', { class: 'row' }, h('header', {}, h('h2', {}, 'New from channels you follow')), fix));
    if (r.videos.length) return slot.replaceChildren(grid ? wrap(h('div', { class: 'grid wide' }, r.videos.map(v => videoCard(v)))) : row('New from channels you follow', r.videos.map(v => videoCard(v))));
    const msg = { none: 'Connect your YouTube account to see new videos from the channels you subscribe to, or follow channels from YouTube search.', ok: 'No new videos right now.', problem: r.problem?.message, error: r.message }[r.state];
    slot.replaceChildren(h('section', { class: 'row' }, h('header', {}, h('h2', {}, 'New from channels you follow')), h('div', { class: 'empty' }, h('p', { class: 'note' }, msg),
      r.state === 'ok' ? null : r.state === 'error' ? h('button', { class: 'btn', onclick: fill }, 'Try again') : h('button', { class: 'btn main', onclick: () => { toSetting('#yt-settings'); } }, r.state === 'problem' ? 'Fix it in Settings' : 'Connect YouTube'))));
  };
  fill(); return slot;
}
// ---------- rows made from the person's own keywords ----------
function customRow(r, where, took) {
  const one = h('div', { class: 'custom recs' }), edit = () => h('button', { class: 'btn quiet small', 'aria-label': `Edit ${r.name}`, onclick: () => customRowForm(r, where) }, 'Edit'), yt = r.kind === 'youtube';
  const note = text => one.replaceChildren(h('section', { class: 'row' }, h('header', {}, h('h2', {}, r.name), edit()), h('p', { class: 'note' }, text))); one.append(row(r.name, ghosts(yt, 5), edit()));
  call(yt ? 'customRowVideos' : 'customRowTitles', r.id).then(l => { if (!yt && l.length) took?.(new Set(l.map(i => i.ref))); return l; }).then(l => l.length ? one.replaceChildren(row(r.name, l.map(yt ? v => videoCard(v) : posterCard), edit())) : note(yt ? 'Nothing new matches these keywords. Try different ones.' : 'Nothing matches this. Try different words.')).catch(e => note(e.message));
  return one;
}
function customRowForm(r, where) {
  const kinds = [where !== 'youtube' && ['titles', 'Shows and movies'], where !== 'youtube' && ['service', 'A streaming service'], ['home', 'youtube'].includes(where) && ['youtube', 'YouTube']].filter(Boolean); let kind = r?.kind || kinds[0][0], [pick, land] = r?.kind === 'service' ? [r.words.split('@')[0], r.words.split('@')[1] || 'US'] : [null, 'US'];
  const words = h('input', { class: 'field', value: r && r.kind !== 'service' ? r.words : '', maxlength: '200', 'aria-label': 'Keywords', 'data-first': '' }), about = h('p', { class: 'note' }), list = h('div', { class: 'choices', role: 'group', 'aria-label': 'Streaming service' }), where2 = h('div', { class: 'line land-line' }, h('span', { class: 'note' }, 'Country'), countryPick(() => land, c => { land = c; }));
  const name = h('input', { class: 'field', value: r?.name || '', placeholder: 'Row name (optional)', maxlength: '40', 'aria-label': 'Row name' }), err = h('p', { class: 'err' }), done = () => { if (page === where) go(where); };
  const tabs = kinds.length > 1 && h('div', { class: 'choices', role: 'group', 'aria-label': 'Kind of row' }, kinds.map(([k, l]) => h('button', { type: 'button', 'data-k': k, onclick: () => { kind = k; draw(); } }, l)));
  const draw = () => { for (const b of tabs?.children || []) b.setAttribute('aria-pressed', String(b.dataset.k === kind)); for (const b of list.children) b.setAttribute('aria-pressed', String(b.dataset.s === pick)); words.hidden = kind === 'service'; list.hidden = where2.hidden = kind !== 'service'; words.placeholder = kind === 'youtube' ? 'Keywords, such as motorcycle camping, van builds' : 'An idea, such as funny 90s movies or space horror'; about.textContent = kind === 'youtube' ? 'Put commas between topics to mix several in one row. Your likes and dislikes shape it too.' : kind === 'service' ? 'Shows what is trending on the service you choose.' : 'Describe it by genre, mood, decade or story.'; };
  allServices().then(l => { list.append(...l.map(s => h('button', { type: 'button', 'data-s': s.id, onclick: () => { pick = s.id; draw(); } }, s.name))); draw(); });
  const form = h('form', { onsubmit: async e => { e.preventDefault(); try { await call('saveCustomRow', { id: r?.id, words: kind === 'service' ? pick && `${pick}@${land}` : words.value, name: name.value, kind, page: where }); close(); done(); } catch (x) { err.textContent = x.message; } } }, tabs, about, words, list, where2, name, err,
    h('div', { class: 'actions' }, h('button', { class: 'btn main' }, r ? 'Save' : 'Add row'), h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'), r && h('button', { class: 'btn quiet', type: 'button', onclick: guard(async () => { await call('removeCustomRow', r.id); close(); done(); }) }, 'Delete row'))); draw();
  const close = modal(h('h2', {}, r ? 'Edit row' : 'Add your own row'), form);
}
function videoRow(label, method, card = videoCard) {
  const slot = h('div', { 'data-offers': '' });
  call(method).then(vs => { if (vs.length) slot.append(row(label, vs.map(v => card(v)))); }).catch(() => { });
  return slot;
}
function libraryRows() {
  const slot = h('div', { 'data-offers': '' });
  call('youtubeLibrary').then(rows => slot.append(...rows.map(r => row(r.label, r.videos.map(v => videoCard(v)))))).catch(() => { });
  return slot;
}

// ---------- connections ----------
function connectionsPage() {
  const verdict = h('div', { class: 'verdict-box', role: 'status' }), lines = h('div', { class: 'links' }), past = h('div'), again = h('button', { class: 'btn main', onclick: () => run() }, 'Check again'); let mine = 0, chosen = null;
  const line = (name, what) => { const dot = h('span', { class: 'lamp' }), out = h('span', { class: 'link-out' }, 'Checking'), el = h('div', { class: 'link' }, dot, h('div', {}, h('b', {}, name), h('p', { class: 'note' }, what)), out); return { el, set(state, text) { dot.className = `lamp ${state}`; out.textContent = text; } }; };
  const mbps = n => `${n >= 10 ? Math.round(n) : Math.round(n * 10) / 10} Mbps`, secs = ms => ms < 1000 ? 'under a second' : `${(ms / 1000).toFixed(1)} seconds`;
  const stateText = t => t.state === 'playing' ? `Played${t.took > 1500 ? `, started in ${Math.round(t.took / 1000)} seconds` : ''}${t.stalls ? `, stopped to load ${t.stalls === 1 ? 'once' : `${t.stalls} times`}` : ''}` : t.state === 'failed' ? `Did not play: ${t.why || 'no answer'}` : 'Was still starting';
  async function run() {
    const no = ++mine, live = () => no === mine && lines.isConnected; again.disabled = true; verdict.replaceChildren(h('div', { class: 'line' }, h('div', { class: 'spin small' }), h('p', { class: 'note' }, 'Testing each step. This takes about 15 seconds.')));
    const tried = await call('recentTries'), t = tried.find(x => x.id === chosen) || tried.find(x => x.state !== 'playing' || x.stalls) || tried[0] || null; if (!live()) return; chosen = t?.id || null;
    const net = line('Your internet', 'How fast this ' + (phone ? 'phone' : 'PC') + ' can download'), file = t && line(t.kind === 'torrent' ? 'The torrent' : t.from || 'The service', t.kind === 'torrent' ? `People sharing ${t.title}` : `Sends the video for ${t.title}`), part = !phone && line('Stremio’s background part', 'Opens torrents and converts videos on this PC'); const card = !phone && line('Graphics card', 'Draws Couchside and helps with 4K'); lines.replaceChildren(...[net, file, part, card].filter(Boolean).map(x => x.el));
    if (card) { const own = capabilities().video.includes('hevc'); call('graphicsCard').catch(() => null).then(g => card.set(own ? 'good' : 'warn', `${g?.card ? `${g.card}. ` : ''}${own ? 'Plays 4K movies by itself' : /^not/.test(g?.video || '') ? 'Not helping with video. Update its driver, then check Graphics in Windows’ display settings' : 'Most 4K movies have to be converted, so 1080p goes first'}`)); }
    const list = await call('checkAddons'), adds = list.map(a => { const l = line(a.name, `Add-on at ${a.host}`); lines.append(l.el); return call('checkAddon', a.url).then(r => l.set(r?.ok ? r.ms > 5000 ? 'warn' : 'good' : 'bad', r?.ok ? `Answered in ${secs(r.ms)}` : r?.status ? `Error ${r.status}` : 'Not answering'), () => l.set('bad', 'Not answering')); });
    const up = part ? call('checkPlayer').catch(() => false).then(x => { part.set(x ? 'good' : 'bad', x ? 'Running' : 'Not running'); return x; }) : null, n = await call('checkInternet').catch(() => ({ ok: false })); if (!live()) return; net.set(n.ok ? n.mbps < 9 ? 'warn' : 'good' : 'bad', n.ok ? mbps(n.mbps) : 'Not reachable');
    let r = {}; if (t) { r = await call('checkTry', t.id).catch(() => null) || {}; if (!live()) return; if (r.from) file.el.querySelector('b').textContent = r.from;
      if (t.kind === 'torrent') file.set(!r.torrent ? 'warn' : r.torrent.peers ? 'good' : 'bad', phone ? 'Opened by your PC' : r.torrent ? `${r.torrent.peers} sharing, ${mbps(r.torrent.mbps)}` : 'Not active now'); else file.set(!r.file?.ok || r.file.clip ? 'bad' : r.file.ms > 8000 ? 'warn' : 'good', !r.file ? 'Could not test' : r.file.clip ? 'Sent a notice instead' : r.file.ok ? `${mbps(r.file.mbps)}${r.file.ms ? `, answered in ${secs(r.file.ms)}` : ''}` : r.file.status ? `Error ${r.file.status}` : 'Not answering'); }
    const player = await up; await Promise.allSettled(adds); const j = await call('judge', { id: t?.id, net: n, file: r.file, torrent: r.torrent || undefined, player: player ?? undefined }); if (!live()) return;
    if (j.part === 'service' || j.part === 'torrent') file?.el.querySelector('.lamp').classList.add('bad'); if (j.part === 'internet') net.el.querySelector('.lamp').classList.add('bad');
    verdict.replaceChildren(h('h2', {}, j.head), h('p', {}, j.text), t && h('p', { class: 'note' }, `Tested with ${t.title}.`)); again.disabled = false;
    past.replaceChildren(...tried.length ? [h('h2', {}, 'What Couchside tried lately'), h('p', { class: 'note' }, 'Press one to test it.'), h('div', { class: 'links' }, tried.map(x => h('button', { class: 'link', 'aria-pressed': String(x.id === chosen), onclick: () => { chosen = x.id; main.scrollTop = 0; run(); } }, h('span', { class: `lamp ${x.state === 'playing' ? x.stalls ? 'warn' : 'good' : 'bad'}` }), h('div', {}, h('b', {}, x.title), h('p', { class: 'note' }, [x.kind === 'torrent' ? 'Torrent' : x.from, x.resolution ? `${x.resolution}p` : null, x.addon].filter(Boolean).join(', '))), h('span', { class: 'link-out' }, stateText(x)))))] : []);
  }
  main.append(h('div', { class: 'page', id: 'connections' }, h('h1', {}, 'Connections'), verdict, h('div', { class: 'actions' }, again), lines, past)); run();
}
// ---------- YouTube history ----------
const historyCard = (v, gone) => { const c = videoCard(v, { from: 'history', onRemove: guard(async () => { await call('youtubeForget', v.id); c.remove(); gone?.(); }) }); c.dataset.keeps = ''; return c; };
function historyRow() {
  const slot = h('div', { id: 'history-row' });
  slot.refresh = () => call('youtubeHistory', '', 30).then(r => slot.replaceChildren(row('History', r.videos.length ? r.videos.map(v => historyCard(v, slot.refresh)) : [h('p', { class: 'note' }, 'YouTube videos you watch in Couchside show up here.')], h('button', { class: 'btn quiet small', onclick: () => go('history') }, 'See all and search')))).catch(() => { });
  slot.refresh(); return slot;
}
function historyPage() {
  const out = h('div'), note = h('p', { class: 'note' }), more = h('button', { class: 'btn', onclick: () => load(true) }, 'Show more'); let q = '', n = 0, run = 0;
  const load = guard(async add => {
    const mine = ++run, r = await call('youtubeHistory', q, 60, add ? n : 0); if (mine !== run || !out.isConnected) return; if (!add) { n = 0; out.replaceChildren(h('div', { class: 'grid wide' })); }
    n += r.videos.length; out.firstChild.append(...r.videos.map(v => historyCard(v))); more.style.display = n < r.total ? '' : 'none'; note.textContent = r.total ? `${r.total.toLocaleString('en-US')} ${r.total === 1 ? 'video' : 'videos'}` : q ? `Nothing in your history matches “${q}”.` : 'YouTube videos you watch in Couchside show up here.';
  });
  const bring = () => { const close = modal(h('h2', {}, 'Bring in your YouTube history'), h('p', { class: 'note' }, 'Google does not let apps read your YouTube history, but it lets you download it.'),
    h('ol', { class: 'steps' }, h('li', {}, h('p', {}, 'Open Google Takeout and press “Deselect all”.')), h('li', {}, h('p', {}, 'Tick “YouTube and YouTube Music”. Under “All YouTube data included”, keep only “history”.')), h('li', {}, h('p', {}, 'Create the export. Google emails you when it is ready, usually within minutes.')), h('li', {}, h('p', {}, 'Download it, open the zip, and choose the file called watch-history here.'))),
    h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => call('openExternal', 'https://takeout.google.com/') }, 'Open Google Takeout'), h('button', { class: 'btn main', onclick: guard(async () => { const r = await call('youtubeImportHistory'); if (!r) return; close(); toast(`${r.added.toLocaleString('en-US')} videos added to your history`); load(); }) }, 'Choose the file'), h('button', { class: 'btn quiet', onclick: () => close() }, 'Cancel'))); };
  main.append(h('div', { class: 'page', id: 'history-page' }, h('h1', {}, 'YouTube history'), searchBar('Search your history', (x) => { q = x; load(); }), h('div', { class: 'actions' }, !phone && h('button', { class: 'btn', onclick: bring }, 'Bring in history from YouTube'), h('button', { class: 'btn quiet', onclick: () => confirmBox('Clear your YouTube history?', `This empties the history and the YouTube continue watching row for ${me.name}. It cannot be undone.`, 'Clear history', async () => { await call('youtubeClearHistory'); load(); }) }, 'Clear history')), note, out, more)); load();
}
// ---------- pages ----------
const PAGE_NAMES = { home: 'Home', series: 'Shows', movie: 'Movies', youtube: 'YouTube' };
// The same as “Arrange rows” at the bottom, where people look for it first
const editRows = (b, id) => { rowControls(b, id); return h('button', { class: 'btn small edit-rows', onclick: () => b.edit() }, icon('rows'), 'Edit rows'); };
function rowControls(b, id) {
  const open = b.edit = () => arrange({ page: id, name: PAGE_NAMES[id], b, me, modal, saved: p => { me = p; }, done: () => page === id && go(id), addRow: () => customRowForm(null, id), editRow: r => customRowForm(r, id), deleteRow: r => call('removeCustomRow', r.id) });
  return h('div', { class: 'actions row-controls' }, h('button', { class: 'btn', onclick: () => customRowForm(null, id) }, icon('plus'), 'Add your own row'), h('button', { class: 'btn', onclick: open }, 'Arrange rows'));
}
// Where a title can be watched, as a small mark on its poster
const onMark = o => o && SITES[o.id] ? h('span', { class: 'on-mark', title: `On ${o.name}` }, h('img', { src: `https://www.google.com/s2/favicons?sz=64&domain=${SITES[o.id]}`, alt: `On ${o.name}`, loading: 'lazy', referrerpolicy: 'no-referrer', onerror: e => e.target.parentElement.remove(), onload: e => e.target.naturalWidth < 32 && e.target.parentElement.classList.add('small') })) : null;
const topCard = i => { const c = pickCard(i), m = onMark(i.on); if (m) c.querySelector('.art').append(m); if (i.by) c.querySelector('.under b').after(h('span', { class: 'from-friend' }, icon('friends'), `From ${i.by}`)); return c; };
// The time, and what it is like outside, at the top of Home
const helloChip = () => weatherBox(() => toSetting('#live-settings,#shop-settings,#town-settings'));
async function browsePage(type) {
  const id = type || 'home', token = ++browseToken, b = board(id, me), slots = [], live = () => token === browseToken, home = !type;
  const slot = (key, label, def, make) => { const x = b.add(key, label, def, make); if (x?.refresh) slots.push(x); return x; };
  const front = home && homeFront(me); if (front) main.append(front); main.append(editRows(b, id), me.kid ? '' : seen.button(type || null), home ? '' : serviceLine(), b.el); if (home) main.append(helloChip()); main.cont = slots;
  // Every title has one place on the page: the row that comes first keeps it, whichever loads first
  const owner = new Map(), claim = (rank, refs) => { for (const r of refs) { const was = owner.get(r); if (was !== undefined && was < rank) continue; if (was !== undefined && was > rank) for (const c of b.el.querySelectorAll(`[data-claim="${was}"] [data-ref="${CSS.escape(r)}"]`)) { const row = c.closest('.row'); (c.closest('.rated') || c).remove(); if (!row.querySelector('.poster,.clipcard')) row.remove(); } owner.set(r, rank); } }, free = (rank, ref) => !owner.has(ref) || owner.get(ref) === rank;
  let shown = 0; const jobs = [];
  const fill = (key, label, def, ask, extra) => b.add(key, label, def, () => { const el = h('div', { class: 'recs', 'data-claim': def }, row(label, ghosts())); jobs.push(ask().catch(() => []).then(l => { if (!live()) return; const fresh = l.filter(x => { const ref = x.ref || x.item?.ref; return !ref || !owner.has(ref) || owner.get(ref) > def; }); claim(def, fresh.map(x => x.ref || x.item?.ref).filter(Boolean)); el.replaceChildren(...fresh.length ? [row(label, fresh.map(x => key === 'recs' ? x.video ? skipVideo(x.video) : skipTitle(topCard(x.item || x), x.item || x) : x.video ? videoCard(x.video) : topCard(x.item || x)))] : []); if (fresh.length) shown++; return fresh; })); return el; }, extra);
  const heroSlot = h('div', { class: 'hero-slot', style: { 'min-height': '74vh' } }), pool = new Map(), put = (l, label) => (l || []).map(x => x.item || x).filter(i => i.ref && !i.by && (i.background || i.imdb) && !i.live).slice(0, 40).forEach((i, k) => pool.has(i.ref) || pool.set(i.ref, { i, k, row: label }));
  if (home) { slot('couch', 'Couch time', 0, () => couchTime(span => spill(modal, span, i => details(i)))); b.add('services', 'Streaming services', 1, serviceRow); slot('continue', 'Continue watching', 2, () => continueRow('')); fill('recs', `Recommended for ${me.name}`, 3, () => call('homeRecs')); fill('fresh', 'New releases', 4, () => call('homeFresh')); b.add('hero', 'Featured title', 10, () => heroSlot, { opt: true }); }
  else { const noun = type === 'movie' ? 'movies' : 'shows'; b.add('hero', 'Featured title', 0, () => heroSlot); slot('continue', 'Continue watching', 1, () => continueRow(type)); fill('trend', `Top 30 ${noun} right now`, 2, () => call('topRow', 'trending', type)); fill('fresh', 'New releases', 3, () => call('topRow', 'fresh', type)); fill('recs', `Recommended for ${me.name}`, 4, () => call('pageRecs', type)); fill('anime', 'Anime', 5, () => call('animeRow', type)); }
  if (home) { const news = h('div', { id: 'news' }); b.add('news', 'New seasons and sequels', 11, () => { call('alerts').then(l => { if (live() && l.length) { claim(-1, l.map(a => a.item.ref)); news.append(row('New seasons and sequels', l.map(alertCard))); } }).catch(() => { }); return news; }, { opt: true }); b.add('uploads', 'New from channels you follow', 12, () => uploadsRow(), { opt: true }); }
  call('customRows').then(l => { if (live()) l.filter(r => r.page === id).forEach((r, i) => b.add(`mine:${r.id}`, r.name, 20 + i, () => { const el = h('div', { 'data-claim': 20 + i }); el.append(customRow(r, id, refs => claim(20 + i, refs))); return el; }, { custom: r })); }).catch(() => { });
  // Everything the add-ons offer is there too, waiting in “Edit rows”
  const labels = await call('rowLabels', type).catch(() => []); if (!live()) return; let any = false; labels.forEach((l, i) => { b.add(`cat:${l}`, l, 100 + i, null, { opt: true }); if (!b.off.has(`cat:${l}`)) { any = true; b.known.delete(`cat:${l}`); } });
  if (any) {
    listeners.row = r => { if (r.token !== token || !live()) return; const i = labels.indexOf(r.label), def = 100 + Math.max(0, i); if (!b.off.has(`cat:${r.label}`)) { const fresh = r.items.filter(x => free(def, x.ref)); if (fresh.length) { shown++; claim(def, fresh.map(x => x.ref)); if (b.known.get(`cat:${r.label}`)?.wait) b.known.delete(`cat:${r.label}`); b.add(`cat:${r.label}`, r.label, def, () => { const el = h('div', { 'data-claim': def }); el.append(row(r.label, fresh.map(posterCard))); return el; }, { opt: true }); } } };
    jobs.push(call('browse', token, type, undefined, labels.filter(l => !b.off.has(`cat:${l}`))).then(() => { labels.forEach((l, i) => b.known.has(`cat:${l}`) || b.known.set(`cat:${l}`, { id: `cat:${l}`, label: l, rank: 1100 + i, opt: true, wait: true })); }).catch(() => { }));
  }
  if (heroSlot.isConnected) { const from = home ? [call('homeFresh'), call('homeRecs')] : [call('topRow', 'trending', type), call('topRow', 'fresh', type)]; const got = await Promise.all(from.map(p => p.catch(() => []))); if (!live()) return; got.forEach((l, i) => put(l, i ? 'New releases' : 'Trending')); if (pool.size) showHero(heroSlot, pool, token, id); else { heroSlot.replaceChildren(h('div', { style: { height: '96px' } })); heroSlot.style.minHeight = 0; } }
  main.append(rowControls(b, id)); await Promise.all(jobs); if (!live() || shown || home && b.el.querySelector('.clipcard,.poster')) return;
  main.querySelector('.row-controls')?.before(h('div', { class: 'empty', style: { padding: '30px var(--edge)' } }, h('h2', {}, 'Nothing came through'), h('p', { class: 'note' }, 'Check your internet connection, then try again.'), h('button', { class: 'btn main', onclick: () => go(page) }, 'Try again')));
}
// Five titles take turns in the big spot. They change once a day, and when a friend sends something
let heroTimer = null, drawnAhead = false, readTimer = null;
// Has the reviews of what is on the page summed up quietly, so they are there when a title is opened
function soonRead(items) { if (kid || phone) return; clearTimeout(readTimer); readTimer = setTimeout(() => call('reviewsAhead', items.map(i => ({ ref: i.ref, name: i.name, type: i.type, year: i.year, imdb: i.imdb }))).catch(() => { }), 6000); }
async function showHero(slot, pool, token, kind) {
  clearInterval(heroTimer); const page = () => [...pool.values()].filter(x => !(ratings[x.i.ref] < 0)).map(x => x.i); let list = await call('featured', kind, page()).catch(() => []); if (token !== browseToken) return; if (!list.length) list = page().slice(0, 5).map(item => ({ item })); if (!list.length) return;
  drawnAhead = false; let at = 0, drawn = 0, still = false; const got = new Map(), load = x => got.get(x.item.ref) || got.set(x.item.ref, call('details', x.item).catch(() => x.item)).get(x.item.ref), stage = h('div', { class: 'hero-turn' }), dots = h('div', { class: 'hero-dots', role: 'group', 'aria-label': 'Featured titles' });
  const show = async (n, hold) => {
    at = (n + list.length) % list.length; const mine = ++drawn, x = list[at], d = await load(x); if (mine !== drawn || token !== browseToken) return; const had = stage.contains(document.activeElement) ? document.activeElement.dataset.h : null;
    const no = h('button', { class: 'btn quiet', 'data-h': 'no', onclick: guard(async e => { e.currentTarget.disabled = true; list = await call('notInterested', kind, x.item, page()); ratings[x.item.ref] = -1; toast('Got it. Expect less like this'); if (!list.length) return slot.replaceChildren(); await show(Math.min(at, list.length - 1), true); stage.querySelector('[data-h=no]')?.focus({ preventScroll: true }); }) }, icon('x'), 'Not interested');
    const why = x.by ? h('p', { class: 'hero-why friend' }, icon('friends'), `Recommended by ${x.by}`) : x.why ? h('p', { class: 'hero-why' }, x.why) : null, hero = heroBlock(d, why, h('p', { class: 'clip' }, d.description || ''), h('div', { class: 'actions' }, playButton(d), h('button', { class: 'btn', 'data-h': 'more', onclick: () => details(d) }, 'More about this'), no)); hero.querySelector('.btn.main')?.setAttribute('data-h', 'play');
    slot.style.minHeight = ''; if (!drawnAhead) { drawnAhead = true; soonRead(list.map(y => y.item)); } stage.replaceChildren(hero); if (had) stage.querySelector(`[data-h="${had}"]`)?.focus({ preventScroll: true }); dots.replaceChildren(...list.length > 1 ? list.map((y, i) => h('button', { 'aria-label': `${y.item.name}, ${i + 1} of ${list.length}`, title: y.item.name, 'aria-pressed': String(i === at), onclick: () => { still = true; show(i, true); } })) : []); if (list.length > 1) load(list[(at + 1) % list.length]).then(z => { if (z.background) new Image().src = z.background; });
  };
  slot.replaceChildren(stage, dots); await show(0);
  heroTimer = setInterval(() => { if (!slot.isConnected || token !== browseToken) return clearInterval(heroTimer); if (still || list.length < 2 || document.hidden || slot.matches(':hover') || slot.contains(document.activeElement) || sheetStack.length || document.querySelector('.modal,.ytbar') || document.body.classList.contains('live-away') || main.scrollTop > innerHeight) return; show(at + 1); }, 12000);
}
function heroBlock(d, ...kids) {
  const title = () => h('h1', {}, d.name);
  return h('div', { class: 'hero' }, h('div', { class: 'bg', style: d.background || d.poster ? { 'background-image': css(d.background || d.poster) } : {} }),
    h('div', { class: 'copy' }, d.logo ? h('img', { class: 'logo', src: d.logo, alt: d.name, onerror: e => e.target.replaceWith(title()) }) : title(), kids));
}
function resumePoint(d) {
  const l = d.last;
  if (l?.video) { const v = d.videos.find(x => x.id === l.video.id) || l.video; return { video: v, time: l.time, label: `${l.next || l.time <= 20 ? 'Play' : 'Resume'} season ${v.season}, episode ${v.episode}` }; }
  if (l && l.time > 20 && l.time / l.duration < 0.93) return { video: null, time: l.time, label: `Resume at ${clock(l.time)}` };
  if (d.videos?.length) { const v = d.videos.find(x => x.season > 0) || d.videos[0]; return { video: v, time: 0, label: 'Play' }; }
  return { video: null, time: 0, label: 'Play' };
}
function playButton(d) { const r = resumePoint(d); return h('button', { class: 'btn main', 'data-first': '', onclick: () => play(d, r.video, d.videos || [], r.time) }, icon('play'), r.label); }

function youtubePage() {
  const results = h('div'), b = board('youtube', me), cont = b.add('continue', 'Continue watching', 0, () => continueRow('youtube')), token = ++browseToken; b.add('trending', 'Trending', 1, () => videoRow('Trending', 'youtubeTrending'));
  b.add('uploads', 'New from channels you follow', 2, () => uploadsRow()); b.add('picks', 'Recommended', 3, () => h('div', { class: 'recs' }, videoRow('Recommended', 'youtubePicks', skipVideo))); b.add('later', 'Watch Later', 4, laterRow);
  const seen = b.add('history', 'History', 5, historyRow, { opt: true }); b.add('library', 'Your playlists and liked videos', 81, libraryRows, { opt: true }); main.cont = [cont, seen].filter(Boolean); const rest = h('div', {}, editRows(b, 'youtube'), b.el, rowControls(b, 'youtube'));
  call('customRows').then(l => { if (token === browseToken) l.filter(r => r.page === 'youtube').forEach((r, i) => b.add(`mine:${r.id}`, r.name, 20 + i, () => customRow(r, 'youtube'), { custom: r })); }).catch(() => { });
  main.append(h('div', { class: 'page' }, h('h1', {}, 'YouTube'), searchBar('Search YouTube', async (q, fresh) => {
    rest.style.display = q ? 'none' : ''; if (!q) return results.replaceChildren();
    results.replaceChildren(h('div', { class: 'grid wide' }, ghosts(true, 8)));
    try { const v = await call('youtubeSearch', q); if (fresh()) results.replaceChildren(v.length ? h('div', { class: 'grid wide' }, v.map(x => videoCard(x))) : h('p', { class: 'note' }, `No YouTube videos match “${q}”.`)); }
    catch (e) { if (fresh()) results.replaceChildren(h('p', { class: 'note' }, e.message)); }
  }, false, null, q => call('youtubeSuggest', q), 'youtube', async (q, fresh, plain) => {
    rest.style.display = 'none'; results.replaceChildren(h('p', { class: 'note' }, 'Asking Gemini…'), h('div', { class: 'grid wide' }, ghosts(true, 8)));
    try { const r = await call('ask', q, 'youtube'); if (fresh()) results.replaceChildren(gem.answerLine(r.say, plain), r.videos.length ? h('div', { class: 'grid wide' }, r.videos.map(x => videoCard(x))) : h('p', { class: 'note' }, 'YouTube had nothing for that.')); }
    catch (e) { if (fresh()) { toast(e.message); plain(); } }
  }), results, rest));
}
// Suggestions under a search field while typing. Arrows walk through them, Enter takes one, Escape puts them away
function offers(box, input, fire, offer) {
  const list = h('div', { class: 'offers', role: 'listbox', 'aria-label': 'Suggestions' }); let t, n = 0, at = -1, typed = ''; box.append(list); input.setAttribute('autocomplete', 'off'); input.setAttribute('aria-expanded', 'false');
  const hide = () => { clearTimeout(t); n++; at = -1; list.replaceChildren(); input.setAttribute('aria-expanded', 'false'); }, take = q => { input.value = q; hide(); fire(); };
  const mark = i => { const l = [...list.children]; at = i; l.forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-selected', String(k === i)); }); input.value = i < 0 ? typed : l[i].dataset.q; };
  const line = q => { const same = q.toLowerCase().startsWith(typed.toLowerCase()) ? typed.length : 0; return h('button', { type: 'button', role: 'option', 'data-q': q, onpointerdown: e => e.preventDefault(), onclick: () => { take(q); input.focus(); } }, icon('search'), h('span', {}, q.slice(0, same), h('b', {}, q.slice(same)))); };
  input.addEventListener('input', () => { typed = input.value.trim(); clearTimeout(t); const mine = ++n; if (typed.length < 2) return hide(); t = setTimeout(async () => { const l = await offer(typed).catch(() => []); if (mine !== n || !input.isConnected || document.activeElement !== input) return; at = -1; list.replaceChildren(...l.filter(q => q.toLowerCase() !== typed.toLowerCase()).map(line)); input.setAttribute('aria-expanded', String(!!list.childElementCount)); }, 140); });
  input.addEventListener('keydown', e => { const c = list.childElementCount; if (e.key === 'Enter') return hide(); if (!c) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); mark(e.key === 'ArrowDown' ? at + 1 >= c ? -1 : at + 1 : at < 0 ? c - 1 : at - 1); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hide(); } });
  input.addEventListener('done', hide); box.addEventListener('focusout', e => { if (!box.contains(e.relatedTarget)) hide(); });
}
// ask: what Gemini looks for from this field. onAsk: shows it right here; without it the search page does
let toAsk = null; const askElsewhere = (q, kind) => { closeSheets(); toAsk = { q, kind }; go('search'); };
function searchBar(label, run, autofocus, enter, offer, ask, onAsk) {
  let t, n = 0, last = '';
  const fire = () => { clearTimeout(t); const q = input.value.trim(); if (q === last) return; last = q; const mine = ++n; run(q, () => mine === n && input.isConnected); };
  const gemini = q => { clearTimeout(t); if (!onAsk) return askElsewhere(q, ask); last = q; const mine = ++n; onAsk(q, () => mine === n && input.isConnected, () => { last = ''; fire(); }); };
  const sent = async () => { const q = input.value.trim(); if (!ask || !q || !gem.askFirst()) { fire(); return enter?.(q); } if (await enter?.(q)) return; gemini(q); }; // the exact name of a service still opens it
  const input = h('input', { class: 'field', type: 'search', placeholder: label, 'aria-label': label, spellcheck: 'false', oninput: () => { clearTimeout(t); t = setTimeout(fire, 450); }, onkeydown: e => { if (e.key === 'Enter') sent(); }, ondone: sent });
  if (autofocus) queueMicrotask(() => input.focus());
  const box = h('div', { class: 'searchbar' }, icon('search'), input, ask && gem.askButton(input, gemini)); box.ask = q => { input.value = q; gemini(q); }; if (offer) offers(box, input, fire, offer); return box;
}
// ---------- streaming services ----------
let serviceList = null, service = null;
const allServices = () => serviceList ||= call('services').catch(() => { serviceList = null; return []; });
const openService = s => { closeSheets(); service = s; go('service'); };
// Each service's own icon, as its website shows it, blended into its button. Without one, the name is enough
const SITES = { nfx: 'netflix.com', hbm: 'hbomax.com', dnp: 'disneyplus.com', amp: 'primevideo.com', atp: 'tv.apple.com', hlu: 'hulu.com', pmp: 'paramountplus.com', pcp: 'peacocktv.com', cru: 'crunchyroll.com', stz: 'starz.com', shd: 'shudder.com', bbo: 'britbox.com', act: 'acorn.tv', mbi: 'mubi.com' };
const serviceTile = s => h('button', { class: 'service', 'data-service': s.id, style: { '--s': s.color }, onclick: () => openService(s) }, SITES[s.id] && h('img', { src: `https://www.google.com/s2/favicons?sz=256&domain=${SITES[s.id]}`, alt: '', loading: 'lazy', draggable: 'false', referrerpolicy: 'no-referrer', onerror: e => e.target.remove(), onload: e => e.target.naturalWidth < 32 && e.target.remove() }), h('span', {}, s.name));
const squash = t => t.toLowerCase().replace(/\+|\bplus\b/g, '').replace(/[^a-z0-9]/g, '');
// Services whose name, or another name people use, starts with what was typed. `sure`: typed in full, and not a word that could just as well be a title
const findServices = (list, q) => { const t = squash(q); if (t.length < 3) return []; return list.map(s => ({ s, names: [s.name, ...s.also || []].map(squash) })).filter(x => x.names.some(n => n.startsWith(t))).map(x => ({ ...x.s, sure: x.names.includes(t) && !['max', 'prime', 'apple', 'amazon', 'peacock', 'acorn', 'shudder'].includes(t) })); };
function serviceRow() {
  const slot = h('div', { id: 'services' });
  slot.refresh = async () => { const list = (await allServices()).filter(s => me.services.includes(s.id)); slot.replaceChildren(...list.length ? [row('Streaming services', list.map(serviceTile), h('button', { class: 'btn quiet small', onclick: () => { const close = modal(h('h2', {}, `Streaming services for ${me.name}`), h('p', { class: 'note' }, 'Choose which buttons show on your Home page.'), servicePicker(() => slot.refresh())); } }, 'Choose'))] : []); };
  slot.refresh(); return slot;
}
// The same services on Shows and Movies: a small line that always stays on top
function serviceLine() { const el = h('nav', { class: 'svc-line', 'aria-label': 'Streaming services' }); allServices().then(l => el.append(...l.filter(s => me.services.includes(s.id)).map(s => { const t = serviceTile(s); return h('button', { style: { '--s': s.color }, title: `Open ${s.name}`, onclick: () => t.click() }, h('i'), s.name); }))).catch(() => { }); return el; }
function servicePicker(then) {
  const box = h('div', { class: 'choices', role: 'group', 'aria-label': 'Streaming services' });
  allServices().then(list => box.append(...list.map(s => h('button', { 'aria-pressed': String(me.services.includes(s.id)), onclick: guard(async e => { const b = e.currentTarget, on = !me.services.includes(s.id); me = await call('updateProfile', me.id, { services: on ? [...me.services, s.id] : me.services.filter(x => x !== s.id) }); b.setAttribute('aria-pressed', String(on)); then?.(); }) }, s.name))));
  return box;
}
// A poster that fills in when the title comes out, a few at a time and only once it is on screen
let asking = 0; const line = [], ask = () => { while (asking < 3 && line.length) { const [el, i, put] = line.shift(); if (!el.isConnected) continue; asking++; call('comesOut', i).then(n => { if (n && !n.over) put(n); }, () => { }).finally(() => { asking--; ask(); }); } };
const soonCard = i => { const c = posterCard(i), t = h('span', { class: 'news soon' }); c.querySelector('.under b').after(t); new IntersectionObserver((es, o) => { if (es.some(e => e.isIntersecting)) { o.disconnect(); line.push([c, i, n => { t.textContent = whenLine(n); }]); ask(); } }).observe(c); return c; };
const landName = c => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(c); } catch { return c; } };
function countryPick(get, set) { // the United States first, then everywhere else by name
  const sel = h('select', { class: 'field land', 'aria-label': 'Country', onchange: () => set(sel.value) }); call('serviceCountries').then(l => { sel.append(...l.map(c => [c, landName(c)]).sort((a, b) => (b[0] === 'US') - (a[0] === 'US') || a[1].localeCompare(b[1])).map(([c, n]) => h('option', { value: c }, n))); sel.value = get(); }, () => { }); return sel;
}
const inLand = c => c === 'US' ? 'the United States' : ['GB', 'NL', 'AE', 'CZ', 'DO', 'PH', 'BS'].includes(c) ? `the ${landName(c)}` : landName(c);
// A card in the order, with its number, when it is set and a tick for watched
function marvelCard(x, redraw) {
  const c = posterCard(x.item), tick = h('button', { class: `tool seen${x.done ? ' on' : ''}`, 'aria-pressed': String(x.done), title: x.done ? 'Watched. Press to undo' : 'Mark as watched', 'aria-label': `${x.item.name}: ${x.done ? 'watched' : 'not watched'}`, onclick: guard(async e => { e.stopPropagation(); redraw(await call('marvelSeen', x.item.imdb, !x.done)); }) }, icon('check')); c.querySelector('.under span').textContent = x.set === 'New' ? 'New' : `Set: ${x.set}`; c.querySelector('.art').append(h('span', { class: 'order-no' }, String(x.n)));
  return h('div', { class: `ordered${x.done ? ' done' : ''}${x.next ? ' next' : ''}`, 'data-n': x.n }, c, tick, x.next && h('span', { class: 'news' }, 'Watch next'));
}
async function servicePage(country = 'US') {
  const s = { ...service, id: country === 'US' ? service.id : `${service.id}@${country}` }, token = ++browseToken, rows = h('div', {}, row('Loading', ghosts())), chips = h('div', { class: 'seasons groups', role: 'group', 'aria-label': 'Browse' }), bar = searchBar(`Search everything on ${s.name}`, (q, fresh) => show('', q, fresh), false, null, null, 'all'), about = h('p', { class: 'note fine' });
  main.append(h('div', { class: 'page service-page', style: { '--s': s.color } }, h('div', { class: 'line service-head' }, h('h1', {}, s.name), countryPick(() => country, c => { main.replaceChildren(); servicePage(c); }), h('button', { class: 'btn small', onclick: guard(async () => { await call('saveCustomRow', { kind: 'service', page: 'home', words: s.id, name: `${s.name}, ${landName(country)}` }); toast(`${s.name}, ${landName(country)} is now a row on Home`); }) }, icon('plus'), 'Add to Home')), bar, chips, rows, about));
  let r, run = 0; try { r = await call('serviceTitles', s.id); } catch (e) { r = { rows: [], error: e.message }; } if (token !== browseToken) return;
  about.textContent = r.whole ? `What is on ${s.name} in ${inLand(country)} comes from JustWatch.` : `The full list from JustWatch is not answering, so this is a shorter one from Streaming Catalogs, a free Stremio add-on.${s.from ? ` For ${s.name} it follows the ${s.from} lineup.` : ''}`;
  if (!r.rows.length) { chips.remove(); bar.remove(); about.remove(); return rows.replaceChildren(h('div', { class: 'empty', style: { padding: '30px 0' } }, h('p', { class: 'note' }, r.error || `Nothing is listed for ${s.name} right now.`), h('button', { class: 'btn main', onclick: () => { main.replaceChildren(); servicePage(country); } }, 'Try again'))); }
  const grid = (label, items, card = posterCard) => h('section', { class: 'row' }, h('header', {}, h('h2', {}, label)), h('div', { class: 'grid' }, items.map(card))), every = { 'All shows': 'series', 'All movies': 'movie' }, ORDER = 'Marvel in story order'; let marvel = service.id === 'dnp' ? await call('marvelOrder').catch(() => null) : null; if (token !== browseToken) return;
  const marvelRow = () => { const slot = h('div'), draw = l => { marvel = l; const old = slot.querySelector('.strip')?.scrollLeft, w = row(ORDER, l.map(x => marvelCard(x, draw))); slot.replaceChildren(w); const strip = w.querySelector('.strip'); requestAnimationFrame(() => { const n = w.querySelector('.next'); strip.scrollLeft = old ?? Math.max(0, (n?.offsetLeft || 0) - 60); }); }; draw(marvel); return slot; }, marvelGrid = () => { const draw = l => { marvel = l; const top = main.scrollTop; rows.replaceChildren(grid(ORDER, l, x => marvelCard(x, draw)), h('p', { class: 'note fine' }, 'By when each story mostly takes place. Fans disagree about a few of them.')); main.scrollTop = top; }; draw(marvel); };
  // Everything of one kind, a hundred at a time as the end comes near
  function all(label, mine) {
    const sec = grid(`${label} (${r.totals[every[label]].toLocaleString('en-US')})`, []), box = sec.lastChild, end = h('div', { class: 'more-end' }), seen = new Set(); let next = 0, busy = false, watch = null;
    const load = async () => { if (busy || next === null || mine !== run) return; busy = true; end.replaceChildren(h('div', { class: 'spin small' })); try { const x = await call('serviceMore', s.id, every[label], next); if (mine !== run || token !== browseToken) return; next = x.next; box.append(...x.items.filter(i => !seen.has(i.ref) && seen.add(i.ref)).map(posterCard)); end.replaceChildren(); if (next === null) { watch.disconnect(); end.remove(); } else { watch.unobserve(end); watch.observe(end); } } catch { end.replaceChildren(h('button', { class: 'btn', onclick: () => load() }, 'Show more')); } finally { busy = false; } };
    watch = new IntersectionObserver(es => es.some(e => e.isIntersecting) && load(), { root: main, rootMargin: '900px' }); sec.append(end); rows.replaceChildren(sec); load();
  }
  async function show(label, q, fresh = () => true) {
    if (!r) return; const mine = ++run; for (const b of chips.children) b.setAttribute('aria-pressed', String(!q && b.dataset.g === label)); chips.style.display = q ? 'none' : '';
    if (q) { // the lists already here first, then all of the service
      const words = plain(q), seen = new Set(), here = r.rows.flatMap(x => x.items).filter(i => plain(i.name).includes(words) && !seen.has(i.ref) && seen.add(i.ref)), put = (l, note) => rows.replaceChildren(l.length ? grid(`On ${s.name}`, l) : h('p', { class: 'note', style: { padding: '20px 0' } }, note)); put(here, `Looking through ${s.name}`);
      const found = r.whole ? await call('serviceSearch', s.id, q).catch(() => null) : null; if (mine !== run || token !== browseToken || !fresh()) return; const l = found ? found.concat(here.filter(i => !found.some(f => f.ref === i.ref))) : here; if (l.length) return put(l);
      return rows.replaceChildren(h('div', { style: { padding: '20px 0' } }, h('p', { class: 'note' }, r.whole && found ? `${s.name} does not have “${q}” in ${inLand(country)}.` : `Nothing in the ${s.name} list matches “${q}”.`), h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => { go('search'); const f = document.querySelector('.searchbar input'); if (f) { f.value = q; f.dispatchEvent(new Event('input', { bubbles: true })); } } }, 'Search everywhere'))));
    }
    if (every[label]) return all(label, mine); if (label === ORDER) return marvelGrid(); const one = r.rows.find(x => x.label === label); if (one) return rows.replaceChildren(grid(one.label, one.items, label === 'Coming soon' ? soonCard : posterCard));
    const used = new Set(); // together, every title appears once
    rows.replaceChildren(...r.rows.map(x => { const items = x.items.filter(i => !used.has(i.ref)).slice(0, 20); items.forEach(i => used.add(i.ref)); return items.length >= 3 || x.label === 'Coming soon' && items.length ? row(x.label, items.map(x.label === 'Coming soon' ? soonCard : posterCard)) : null; }).filter(Boolean)); if (marvel) rows.insertBefore(marvelRow(), rows.children[1] || null);
  }
  chips.append(...['', ...marvel ? [ORDER] : [], ...Object.keys(every).filter(k => r.whole && r.totals?.[every[k]]), ...r.rows.map(x => x.label)].map(l => h('button', { 'data-g': l, onclick: () => show(l) }, l || 'All'))); show('');
  if (!document.activeElement || document.activeElement === document.body) chips.firstChild.focus({ preventScroll: true });
}
// ---------- live ----------
const tune = guard(async i => { const d = await call('details', i).catch(() => null); d?.videos?.length > 1 ? details(i) : play({ ...i, ...(d && { background: d.background || i.background }), live: true }, null, [], 0); });
function liveCard(i) {
  const b = h('button', { class: 'tool save-list', tabindex: '-1' }), draw = () => paint(b, saved.has(i.ref), LIST);
  b.onclick = guard(async () => { const on = await call('toggleList', i); on ? saved.add(i.ref) : saved.delete(i.ref); draw(); toast(on ? 'Added to My channels' : 'Removed from My channels'); if (page === 'live') document.querySelector('#my-channels')?.refresh(); else if (page === 'list') go('list'); }); draw();
  return h('div', { class: 'clipcard livecard', 'data-ref': i.ref }, h('button', { onclick: () => tune(i) }, art(i.poster || i.logo || i.background, i.name), h('div', { class: 'under' }, h('b', {}, i.name), i.genres?.length ? h('span', {}, i.genres.slice(0, 2).join(', ')) : null)), h('div', { class: 'tools' }, b));
}
async function sportsPage() {
  const token = ++browseToken, rows = h('div', {}, row('Loading', ghosts(true, 5))), titles = h('div'), chips = h('div', { class: 'seasons groups', role: 'group', 'aria-label': 'Sports' });
  main.append(h('div', { class: 'page' }, h('h1', {}, 'Sports'), chips, rows, titles));
  call('sportTitles').then(l => { if (token === browseToken && l.length) titles.append(row('Sports movies and shows', l.map(posterCard))); }).catch(() => { });
  let r; try { r = await call('sports'); } catch (e) { r = { rows: [], error: e.message }; } if (token !== browseToken) return;
  if (!r.rows.length) { chips.remove(); return rows.replaceChildren(h('div', { class: 'empty' }, h('p', { class: 'note' }, r.error || (r.failed && r.failed === r.asked ? 'Your live add-on is not answering right now. Try again in a minute.' : r.asked ? 'None of your live channels is a sports channel right now.' : 'None of your add-ons has live sports yet. Add one in Stremio and it shows up here.')))); }
  const show = s => { for (const b of chips.children) b.setAttribute('aria-pressed', String(b.dataset.g === s)); titles.style.display = s ? 'none' : ''; const one = r.rows.find(x => x.label === s); rows.replaceChildren(...one ? [h('section', { class: 'row' }, h('header', {}, h('h2', {}, one.label)), h('div', { class: 'grid wide' }, one.items.map(liveCard)))] : r.rows.map(x => row(x.label, x.items.map(liveCard)))); };
  if (r.rows.length > 1) chips.append(...['', ...r.rows.map(x => x.label)].map(s => h('button', { 'data-g': s, onclick: () => show(s) }, s || 'All'))); else chips.remove(); show('');
}
let liveGroup = null;
async function livePage() {
  const token = ++browseToken, rows = h('div'), out = h('div'), mine = h('div', { id: 'my-channels' }), chips = h('div', { class: 'seasons groups', role: 'group', 'aria-label': 'Groups' });
  mine.refresh = async () => { const l = (await call('myList').catch(() => [])).filter(i => i.live); mine.replaceChildren(...l.length ? [row('My channels', l.map(liveCard))] : []); }; mine.refresh();
  main.append(h('div', { class: 'page' }, h('h1', {}, 'Live'), searchBar('Search live channels and events', async (q, fresh) => {
    chips.style.display = mine.style.display = rows.style.display = q ? 'none' : ''; if (!q) return out.replaceChildren();
    out.replaceChildren(h('div', { class: 'grid wide' }, ghosts(true, 8)));
    const hit = await call('search', q).then(l => l.filter(i => i.live), () => []), known = [...rows.querySelectorAll('.livecard')].filter(c => c.textContent.toLowerCase().includes(q.toLowerCase())), have = new Set(hit.map(i => i.ref)); if (!fresh()) return;
    const more = known.filter(c => !have.has(c.dataset.ref) && have.add(c.dataset.ref)).map(c => shown.get(c.dataset.ref));
    out.replaceChildren(hit.length + more.length ? h('div', { class: 'grid wide' }, [...hit, ...more].map(liveCard)) : h('p', { class: 'note' }, `No live channels match “${q}”.`));
  }, false, null, null, 'all'), chips, out, mine, rows));
  const shown = new Map(), { groups, any } = await call('liveGroups'); if (token !== browseToken) return;
  if (!any) return rows.append(h('div', { class: 'empty' }, h('p', { class: 'note' }, 'None of your add-ons has live channels yet. Add one in Stremio, or browse the list in Settings, and its channels show up here.'), h('div', { class: 'actions' }, h('button', { class: 'btn main', onclick: () => go('settings') }, 'Open Settings'))));
  if (!groups.includes(liveGroup)) liveGroup = null;
  const load = async g => {
    const t = ++browseToken; liveGroup = g; for (const b of chips.children) b.setAttribute('aria-pressed', String(b.dataset.g === (g || ''))); rows.replaceChildren(row('Loading', ghosts(true, 5)));
    let first = true; const seen = new Set();
    listeners.row = r => { if (r.token !== t || t !== browseToken) return; const items = r.items.filter(i => !seen.has(i.ref) && seen.add(i.ref)); if (!items.length) return; if (first) { rows.replaceChildren(); first = false; } items.forEach(i => shown.set(i.ref, i)); rows.append(g ? h('section', { class: 'row' }, h('header', {}, h('h2', {}, r.label)), h('div', { class: 'grid wide' }, items.map(liveCard))) : row(r.label, items.map(liveCard))); };
    const res = await call('browse', t, 'live', g).catch(e => ({ error: e.message })); if (t !== browseToken || !first) return;
    rows.replaceChildren(h('p', { class: 'note' }, res.error || (res.failed ? 'Your live add-on is not answering right now. Try again in a minute.' : 'Nothing is listed here right now.')));
  };
  if (groups.length) chips.append(...['', ...groups].map(g => h('button', { 'data-g': g, onclick: () => load(g || null) }, g || 'All'))); else chips.remove();
  load(liveGroup);
}
function searchPage() {
  const out = h('div'), bar = searchBar(phone ? 'Title, idea or service' : 'Try a title, “funny 90s movies” or a service like Hulu', async (q, fresh) => {
    if (!q) return out.replaceChildren();
    const a = h('div'), b = h('div'), found = findServices(await allServices(), q); if (!fresh()) return; out.replaceChildren(found.length ? row('Streaming services', found.map(serviceTile)) : '', a, b);
    a.replaceChildren(row('Shows and movies', ghosts())); b.replaceChildren(row('YouTube', ghosts(true, 5)));
    const none = (label, m) => h('section', { class: 'row' }, h('header', {}, h('h2', {}, label)), h('p', { class: 'note' }, m));
    // Titles show the moment they are found; ideas like “funny 90s movies” take longer and join them
    let t = null, s;
    const show = () => {
      if (!fresh() || !t) return; const all = t.value || [], titles = all.filter(i => !i.live), onAir = tabs().some(t => t[0] === 'live' || t[0] === 'sports') ? all.filter(i => i.live) : [], rows = order(q, titles, s);
      if (s === undefined && !rows.length) return; // may still be a description
      const kids = rows.map(r => row(r.label, r.items.map(posterCard))); if (onAir.length) kids.push(row('Live', onAir.map(liveCard)));
      const held = a.contains(document.activeElement) ? document.activeElement.dataset.ref : null; a.replaceChildren(...kids.length ? kids : found.length ? [] : [none('Shows and movies', t.reason ? t.reason.message : `No shows or movies match “${q}”.`)]); if (held) a.querySelector(`[data-ref="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
    };
    call('search', q).then(value => { t = { value }; show(); }, reason => { t = { reason }; show(); }); call('smartSearch', q).catch(() => null).then(v => { s = v; show(); });
    call('searchAll', q).then(value => { if (value.length > (t?.value?.length || 0)) { t = { value }; show(); } }, () => { }); // add-ons that took longer
    call('youtubeSearch', q).then(r => fresh() && b.replaceChildren(r.length ? row('YouTube', r.map(v => videoCard(v))) : none('YouTube', `No YouTube videos match “${q}”.`)), e => fresh() && b.replaceChildren(none('YouTube', e.message)));
  }, true, async q => { const s = findServices(await allServices(), q).find(x => x.sure); if (s && page === 'search') { openService(s); return true; } }, null, 'all', async (q, fresh, plain) => {
    const kind = from?.q === q ? from.kind : 'all'; out.replaceChildren(h('p', { class: 'note ask-wait' }, 'Asking Gemini…'), ...kind === 'youtube' ? [row('YouTube', ghosts(true, 5))] : [row('Shows and movies', ghosts())]);
    try {
      const r = await call('ask', q, kind); if (!fresh()) return; const parts = [gem.answerLine(r.say, plain)];
      if (r.titles.length) parts.push(row('Shows and movies', r.titles.map(posterCard))); if (r.more?.length) parts.push(row(r.titles.length ? 'More that may fit' : 'Shows and movies', r.more.map(posterCard))); if (r.videos.length) parts.push(row('YouTube', r.videos.map(v => videoCard(v)))); if (parts.length === 1) parts.push(h('p', { class: 'note' }, 'None of your add-ons have what Gemini suggested. Try saying it another way.')); out.replaceChildren(...parts);
    } catch (e) { if (!fresh()) return; toast(e.message); plain(); } // the normal search still answers
  }); const from = toAsk; toAsk = null; main.append(h('div', { class: 'page' }, bar, out)); if (from) queueMicrotask(() => bar.ask(from.q));
}
async function listPage() {
  const list = await call('myList').catch(() => []);
  if (page !== 'list') return;
  main.append(h('div', { class: 'page', 'data-keeps': '' }, h('h1', {}, 'My list'), ...list.length ? [['Shows', x => ['series', 'anime'].includes(x.type)], ['Movies', x => x.type === 'movie'], ['YouTube videos', x => x.kind === 'youtube'], ['Live channels', x => x.live], ['More', x => x.kind !== 'youtube' && !x.live && !['series', 'anime', 'movie'].includes(x.type)]].map(([label, is]) => [label, list.filter(is)]).filter(([, l]) => l.length).map(([label, l]) => row(label, l.map(x => x.kind === 'youtube' ? videoCard(x.video) : x.live ? liveCard(x) : posterCard(x)))) : [h('div', { class: 'empty' }, h('p', { class: 'note' }, 'Open any show or movie and choose “Add to my list” to keep it here. For YouTube, point at a video and press the plus button.'))]));
}

// ---------- details ----------
const fillMark = () => h('i', { class: 'fill-mark', role: 'img', title: 'Filler episode', 'aria-label': 'Filler episode' }, '!');
function closeSheets() { while (sheetStack.length) sheetStack.at(-1)(); }
async function details(item) {
  const before = document.activeElement, body = h('div', {}, heroBlock(item, h('div', { class: 'spin' })));
  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-label': item.name }, h('button', { class: 'icon close', 'aria-label': 'Back', onclick: () => close() }, icon('back')), body);
  const close = () => { sheet.remove(); sheetStack = sheetStack.filter(c => c !== close); if (before?.isConnected) before.focus(); if (page === 'list' && changed) go('list'); };
  let changed = false; sheetStack.push(close); document.body.append(sheet); focusFirst(sheet);
  sheet.refresh = async () => {
    let d; try { d = await call('details', item, true); } catch (e) { toast(e.message); d = { ...item, videos: [], genres: item.genres || [], cast: [], progress: {} }; }
    if (!sheet.isConnected) return;
    const listBtn = h('button', { class: 'btn', onclick: guard(async () => { const { videos, progress, last, ...keep } = d; changed = true; label(await call('toggleList', { ...keep, year: parseInt(d.year) || null })); }) });
    const label = on => listBtn.replaceChildren(icon(on ? 'check' : 'plus'), on ? 'On my list' : 'Add to my list'); label(d.inList);
    const seasons = [...new Set(d.videos.map(v => v.season))].sort((a, b) => (a || 999) - (b || 999)), eps = h('div', { class: 'eps' });
    let cur = d.last?.video?.season ?? seasons[0];
    const showSeason = s => { cur = s; for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.s === String(s))); eps.replaceChildren(...d.videos.filter(v => v.season === s).map(v => { const p = d.progress[v.id], pic = art(v.thumb, String(v.episode)); if (p?.duration) pic.append(bar(p.time / p.duration * 100)); if (v.filler) pic.append(fillMark()); const one = h('button', { class: 'ep', onclick: () => play(d, v, d.videos, p && p.time / p.duration < 0.93 ? p.time : 0) }, pic, h('div', {}, h('b', {}, `${v.episode}. ${v.name || 'Episode ' + v.episode}`), v.overview && h('p', { class: 'clip' }, v.overview))); return phone || me.kid ? one : seen.tick(d, v, one); })); };
    const tabs = h('div', { class: 'seasons', role: 'group', 'aria-label': 'Seasons' }, seasons.map(s => h('button', { 'data-s': String(s), onclick: () => showSeason(s) }, s ? `Season ${s}` : 'Specials')));
    // Anime: episodes that are not part of the original story can be left out, here and in “Next episode”
    const fill = h('div', { class: 'filler' }), fillBtn = f => { const b = h('button', { class: 'toggle', role: 'switch', 'aria-checked': String(f.hide), 'aria-label': 'Hide filler episodes', onclick: guard(async () => { await call('fillerHide', d.ref, !f.hide); await sheet.refresh(); sheet.querySelector('.filler .toggle')?.focus(); }) }); fill.replaceChildren(b, h('span', {}, h('b', {}, 'Hide filler episodes'), h('small', {}, `${f.count} ${f.count === 1 ? 'episode is' : 'episodes are'} not part of the original story${f.hide ? ', and left out' : ', marked with '}`, f.hide ? '' : fillMark()))); };
    if (d.filler) fillBtn(d.filler); else if (d.anime && !phone && d.videos.length > 1) call('filler', { type: d.type, name: d.name, year: parseInt(d.year) || null, imdb: d.imdb, ids: d.ids, ref: d.ref }).then(n => { if (!n || !fill.isConnected) return; sheet.refresh(); }).catch(() => { });
    body.replaceChildren(heroBlock(d, h('div', { class: 'facts' }, [String(d.year || '').replace(/[-–]$/, ''), d.runtime, d.rating && `IMDb ${d.rating}`, d.genres?.join(', ')].filter(Boolean).map(x => h('span', {}, String(x)))), h('p', { class: 'clip', style: { '-webkit-line-clamp': '5' } }, d.description || ''),
      h('div', { class: 'actions' }, playButton(d), !phone && !me.kid && dls.button(d, () => resumePoint(d).video), phone && pcLinked && pcButton(() => ({ item: { ...d, videos: undefined }, video: d.type === 'movie' ? null : d.last?.video || d.videos.find(v => v.season > 0) || null, at: d.last?.time || 0 })), listBtn, !phone && !d.live && ['movie', 'series', 'anime'].includes(d.type) && party.shareButton(() => { const v = resumePoint(d); return { kind: 'title', item: { type: d.type, name: d.name, year: parseInt(d.year) || null, imdb: d.imdb, ids: d.ids, ref: d.ref }, video: v.video || null, art: d.background || d.poster || null }; }, () => { const v = resumePoint(d); play(d, v.video, d.videos || [], v.time); }), rateButtons(() => { const { videos, progress, last, ...keep } = d; return { key: d.ref, kind: 'title', item: { ...keep, year: parseInt(d.year) || null } }; }, 'btn thumb').els, anyKids && h('button', { class: 'btn', onclick: guard(() => hideFromKids({ modal, d })) }, 'Kids'), !phone && !me.kid && !d.live && seen.summary(d, sheet.refresh), (isListed(d.ref) || coming(d)) && remindButton(d, null, notes.refresh), d.trailer && h('button', { class: 'btn', onclick: () => watchYouTube({ id: d.trailer, title: `${d.name} trailer`, channel: '', thumb: d.background, trailer: true }, 0) }, 'Trailer')),
      d.spoken ? spokenIn(d) : null, !phone && !me.kid ? seen.progress(d) : null, soonLine(d), d.sources?.length ? h('p', { class: 'note' }, `Found in ${where(d)}`) : null), ...aboutTitle(d), reviewSummary(d), ...seasons.length ? [fill, tabs, eps] : [], reviewsRow(d));
    if (seasons.length) showSeason(cur);
    if (sheet.contains(document.activeElement) || document.activeElement === document.body) sheet.querySelector('[data-first]')?.focus({ preventScroll: true });
  };
  await sheet.refresh();
}
// A title from another country: its own voices with English subtitles, or English voices. Kept for this title
function spokenIn(d) {
  const own = (() => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(d.spoken.original); } catch { return 'Original'; } })(), box = h('div', { class: 'choices spoken', role: 'group', 'aria-label': 'Sound and subtitles' });
  const draw = () => box.replaceChildren(...[['original', `${own} audio, English subtitles`], ['english', 'English audio']].map(([m, l]) => h('button', { 'data-mode': m, 'aria-pressed': String(d.spoken.mode === m), onclick: guard(async () => { await call('chooseLanguage', null, d.ref, m); d.spoken.mode = m; draw(); box.querySelector(`[data-mode=${m}]`)?.focus(); }) }, l))); draw(); return box;
}
// On a title's own page: when the next part comes out
function soonLine(d) { if (!isListed(d.ref) && !coming(d)) return null; const p = h('p', { class: 'next-up', 'aria-live': 'polite' }); call('comesOut', { ref: d.ref, type: d.type, name: d.name, imdb: d.imdb, ids: d.ids, sources: d.sources, poster: d.poster, background: d.background, genres: d.genres, year: parseInt(d.year) || null }).then(n => { if (n && !n.over && (n.day || n.about)) p.replaceChildren(icon('calendar'), whenLine(n)); }, () => { }); return p; }
// Worth a reminder: a movie that is not out yet, or a show with more on the way
function coming(d) { const later = t => t && new Date(t) > new Date(); return d.live ? false : d.type === 'movie' ? later(d.about?.released) || !d.about?.released && parseInt(d.year) >= new Date().getFullYear() : /continu|return|production/i.test(d.about?.status || '') || d.videos.some(v => later(v.released)); }
function aboutTitle(d) {
  const a = d.about || {}, day = a.released && !isNaN(new Date(a.released)) ? new Date(a.released).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }) : null;
  const facts = [['Directed by', a.directors?.join(', ')], ['Written by', a.writers?.join(', ')], ['Cast', d.cast?.join(', ')], ['Awards', a.awards], ['First released', day], ['Country', a.country], ['Status', a.status]].filter(([, v]) => v);
  const ask = encodeURIComponent(`${d.name} ${parseInt(d.year) || ''} ${d.type === 'movie' ? 'movie' : 'show'} discussion`);
  return [facts.length ? h('dl', { class: 'about' }, facts.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, String(v))))) : '',
    h('div', { class: 'actions about-links' }, d.imdb && h('button', { class: 'btn', onclick: () => call('openExternal', `https://www.imdb.com/title/${d.imdb}/`) }, 'IMDb page'), h('button', { class: 'btn', onclick: () => call('openExternal', `https://www.reddit.com/search/?q=${ask}`) }, 'Reddit discussions'))];
}
function reviewSummary(d) {
  const sec = h('section', { class: 'verdict' }), head = h('h2', {}, 'What people are saying');
  const make = async () => {
    sec.replaceChildren(head, h('div', { class: 'line' }, h('div', { class: 'spin small' }), h('p', { class: 'note' }, 'Reading the reviews…')));
    try { draw(await call('reviewSummary', { ref: d.ref, name: d.name, type: d.type, year: parseInt(d.year) || null, imdb: d.imdb })); }
    catch (e) { sec.replaceChildren(head, h('p', { class: 'note' }, e.message), h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: make }, 'Try again'))); }
  };
  const draw = r => sec.replaceChildren(head, h('div', { class: 'verdict-grid' }, [r.sections.filter(s => !s.items.some(i => i.bullet)), r.sections.filter(s => s.items.some(i => i.bullet))].filter(l => l.length).map(l => h('div', { class: l[0].items.some(i => i.bullet) ? 'said lists' : 'said' }, l.map(s => h('div', {}, h('h3', {}, s.title), s.items.map(i => h('p', { class: i.bullet ? 'dot' : '' }, i.parts.map(p => [p.text, p.cites.map(n => h('button', { class: 'cite', title: r.sources[n].title, 'aria-label': `Source: ${r.sources[n].title}`, onclick: () => call('openExternal', r.sources[n].url) }, String(n + 1)))])))))))),
    h('p', { class: 'note tiny' }, `Written by ${r.by || 'AI'} from ${r.sources.length === 1 ? '1 source' : `${r.sources.length} sources`} on ${new Date(r.at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}. AI can get things wrong. The numbers open the sources in your browser.`), h('div', { class: 'actions' }, h('button', { class: 'btn quiet', onclick: make }, 'Write it again')));
  call('reviewState', d.ref).then(s => {
    if (s.saved) draw(s.saved);
    else if (s.none) sec.replaceChildren(head, h('p', { class: 'note' }, 'No reviews yet for this title.'));
    else if (s.ready) make(); // by itself, a few seconds after the page opens
    else sec.replaceChildren(head, h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => { toSetting('#ai-settings'); } }, 'Set up AI review summaries')));
  }).catch(() => { });
  return sec;
}
function reviewsRow(d) {
  const slot = h('div', { style: { 'padding-bottom': '60px' } });
  call('youtubeSearch', `${d.name} ${parseInt(d.year) || ''} ${d.type === 'movie' ? 'movie' : 'series'} review`).then(vs => {
    const list = vs.filter(v => /review|worth|thoughts|explained|critic/i.test(v.title)).slice(0, 15); if (list.length) slot.append(row('Video reviews', list.map(v => videoCard(v))));
  }).catch(() => { });
  return slot;
}
function refreshAfterWatching() { const s = document.querySelector('.sheet'); if (s) s.refresh?.(); for (const c of main?.cont || []) if (c.isConnected) c.refresh(); }
let playedFrom = null;
function play(item, video, episodes, start) { playedFrom = document.activeElement; call('openStage', { item, video, episodes, start }).catch(e => toast(e.message)); }

// ---------- YouTube playback ----------
async function watchYouTube(v, start) {
  nowYouTube?.dispose();
  const before = document.activeElement; let inSide = false, open = false;
  const subs = subButtons(), title = h('b', {}), byline = h('button', { class: 'btn quiet by', onclick: async () => { const c = { id: current.channelId, name: current.channel }; await goBack(); openChannel(c); } }), fold = (i, name, cls, fn) => h('button', { class: `btn wordy ${cls}`, 'aria-label': name, title: name, onclick: fn }, icon(i), h('span', {}, name)), sideBtn = fold('chat', 'Comments and more', 'grown last', () => setSide(!open));
  const side = createSidebar({ onPlay: x => load(x, 0), onHide: () => setSide(false), onChannel: async c => { await goBack(); openChannel(c); }, onSeek: t => ytTv ? tvSeek(t) : call('youtubeSeek', t), onSettings: async () => { await close(); toSetting('#yt-settings'); } });
  // While a TV plays it, this page is the remote
  const tvPic = h('img', { alt: '', referrerpolicy: 'no-referrer' }), tvSay = h('p', { class: 'yt-tv-say', role: 'status' }), tvTime = h('span', { class: 'yt-tv-time' }), tvPlay = h('button', { class: 'icon big', onclick: () => { const on = tvIs.playing; call('castCommand', on ? 'pause' : 'play'); tvIs = { ...tvIs, time: tvPos(), at: Date.now(), playing: !on }; drawTv(); } });
  const slide = (label, max, fn) => { let wait; const x = h('input', { type: 'range', min: '0', max, value: '0', 'aria-label': label, oninput: () => { x.style.setProperty('--p', x.value / x.max * 100 + '%'); clearTimeout(wait); wait = setTimeout(() => fn(Number(x.value)), 200); } }); return x; };
  const tvBar = slide('Where in the video', '1000', n => tvIs.duration && tvSeek(n / 1000 * tvIs.duration)), tvVol = slide('Volume on the TV', '100', n => call('castCommand', 'volume', n / 100));
  const tvEl = h('div', { class: 'yt-tv', hidden: true }, tvPic, tvSay, h('div', { class: 'yt-tv-line' }, tvBar, tvTime), h('div', { class: 'yt-tv-acts' }, h('button', { class: 'icon', 'aria-label': 'Back 10 seconds', title: 'Back 10 seconds', onclick: () => tvSeek(tvPos() - 10) }, icon('rew')), tvPlay, h('button', { class: 'icon', 'aria-label': 'Forward 10 seconds', title: 'Forward 10 seconds', onclick: () => tvSeek(tvPos() + 10) }, icon('fwd')), icon('vol'), tvVol), h('div', { class: 'yt-tv-acts yt-tv-q', role: 'group', 'aria-label': 'Quality on the TV' }, TVQ.map(([q, l]) => h('button', { class: 'btn', 'data-q': q, onclick: async () => { try { await call('castCommand', 'quality', q); me = await call('updateProfile', me.id, { tvQuality: q }); tvIs = { ...tvIs, auto: q === 'auto', quality: q === 'auto' ? tvIs.quality : Number(q) }; drawTv(); } catch (e) { toast(e.message); } } }, l))), h('div', { class: 'yt-tv-acts' }, h('button', { class: 'btn', onclick: () => playHere() }, 'Play on this PC')));
  let tvIs = { time: 0, at: 0, duration: 0, playing: false, state: '' }; const tvPos = () => { const t = tvIs.time + (tvIs.playing ? (Date.now() - tvIs.at) / 1000 : 0); return tvIs.duration ? Math.min(tvIs.duration, t) : t; };
  const tvSeek = t => { t = Math.max(0, tvIs.duration ? Math.min(tvIs.duration - 1, t) : t); tvIs = { ...tvIs, time: t, at: Date.now() }; call('castCommand', 'seek', t); drawTv(); };
  function drawTv() {
    barEl.classList.toggle('yt-casting', !!ytTv); tvEl.hidden = !ytTv; if (!ytTv) return; const src = current.thumb || `https://i.ytimg.com/vi/${current.id}/hqdefault.jpg`; if (tvPic.getAttribute('src') !== src) tvPic.src = src;
    const s = tvIs.state; tvSay.textContent = { wait: `Connecting to ${ytTv.name}`, other: `${ytTv.name} moved on to another video`, gone: `${ytTv.name} stopped playing`, done: `Finished on ${ytTv.name}` }[s] || `${tvIs.playing ? 'Playing' : 'Paused'} on ${ytTv.name}`;
    tvEl.classList.toggle('idle', ['wait', 'other', 'gone', 'done'].includes(s)); const n = tvIs.playing ? 'Pause' : 'Play'; if (tvPlay.title !== n) { tvPlay.title = n; tvPlay.setAttribute('aria-label', n); tvPlay.replaceChildren(icon(tvIs.playing ? 'pause' : 'play')); }
    for (const b of tvEl.querySelectorAll('[data-q]')) { const auto = b.dataset.q === 'auto', on = tvIs.quality ? auto ? !!tvIs.auto : !tvIs.auto && b.dataset.q === String(tvIs.quality) : false; if (b.getAttribute('aria-pressed') !== String(on)) b.setAttribute('aria-pressed', String(on)); if (auto) { const t = tvIs.auto && tvIs.quality ? `Auto (${tvIs.quality}p)` : 'Auto'; if (b.textContent !== t) b.textContent = t; } }
    tvTime.textContent = tvIs.duration ? `${clock(tvPos())} / ${clock(tvIs.duration)}` : ''; if (document.activeElement !== tvBar && tvIs.duration) { tvBar.value = tvPos() / tvIs.duration * 1000; tvBar.style.setProperty('--p', tvBar.value / 10 + '%'); }
  }
  // The list of TVs takes the place of the sidebar, because the video itself lies on top of everything else
  let picker = null; const shutPicker = () => { if (!picker) return false; const p = picker; picker = null; p.el.remove(); if (p.forced) { setSide(false, false); call('youtubeSideOnce', false); } else toVideo(); return true; };
  function showTvs() {
    if (shutPicker()) return; const forced = !open; if (forced) { setSide(true, false); call('youtubeSideOnce', true); }
    const l = tvList({ on: ytTv?.id, same: () => shutPicker(), here: () => { shutPicker(); playHere(); }, pick: d => { shutPicker(); toTv(d, current, ytTv ? tvPos() : reached); } }), el = h('div', { class: 'side yt-tv-side' }, h('button', { class: 'icon', 'aria-label': 'Close', title: 'Close', onclick: () => shutPicker() }, icon('x')), l.box);
    barEl.append(el); picker = { el, forced }; inSide = true; suspendPad(false); call('youtubeFocus', false); l.look(); l.box.querySelector('button')?.focus();
  }
  async function toTv(d, x, at) {
    const was = ytTv; if (!was) { barEl.classList.add('tv-wait'); toast(`Connecting to ${d.name}`); } else { ytTv = d; tvIs = { time: at, at: 0, duration: 0, playing: false, state: 'wait' }; drawTv(); }
    try { const r = await call('castYouTube', d.id, { id: x.id, title: x.title, channel: x.channel, channelId: x.channelId, thumb: x.thumb, length: x.length, duration: x.duration }, was ? at : reached || at); if (nowYouTube !== self) { if (!nowYouTube) call('castStop'); return; } ytTv = { id: r.id, name: r.name }; if (!tvIs.state || tvIs.state === 'wait') tvIs = { ...tvIs, time: tvIs.time || at, at: Date.now(), playing: true, state: '' }; call('keepAwake', false); drawTv(); toVideo(); }
    catch (e) { toast(e.message); if (was && nowYouTube === self) { ytTv = null; drawTv(); load(x, at); } }
    finally { barEl.classList.remove('tv-wait'); }
  }
  function playHere() { const at = tvIs.state === 'done' ? 0 : tvPos(); ytTv = null; tvIs = { time: 0, at: 0, duration: 0, playing: false, state: '' }; drawTv(); call('keepAwake', true); load(current, at); }
  const barEl = h('div', { class: 'ytbar' }, h('div', {}, h('button', { class: 'icon', 'aria-label': 'Back', title: 'Back', 'data-first': '', onclick: () => goBack() }, icon('back')), h('span', { class: 'what' }, title, byline, subs.els),
    h('button', { class: 'icon', 'aria-label': 'Home', title: 'Home', onclick: () => goBack('home') }, icon('home')), h('button', { class: 'icon', 'aria-label': 'Search', title: 'Search', onclick: () => goBack('search') }, icon('search')), h('span', { class: 'saves' }), tunes && !me.kid && !v.trailer && h('button', { class: 'icon grown', 'aria-label': 'Listen in Music', title: 'Listen in Music: goes on from here', onclick: () => toMusic() }, icon('tune')),
    TUBE_TV && !v.trailer && !me.kid && !phone && h('button', { class: 'icon grown tv-pick-btn', 'aria-label': 'Play on a TV', title: 'Play on a TV', onclick: () => showTvs() }, icon('cast')),
    fold('page', 'Open the full YouTube page', 'quiet grown not-tv', () => call('youtubeFullPage')), h('button', { class: 'icon not-tv', 'aria-label': 'Picture in picture', title: 'Picture in picture', onclick: () => call('popOut') }, icon('pip')), h('button', { class: 'icon', 'aria-label': 'Stop timer', title: 'Stop timer', onclick: () => call('stopTimerMenu') }, icon('timer')), !v.trailer && h('button', { class: 'icon grown not-tv', 'aria-label': 'Watch with friends', title: 'Watch with friends', onclick: () => call('partyMenu') }, icon('friends')), sideBtn, fold('full', 'Full screen', 'not-tv', () => { call('youtubeImmersive', true); call('fullscreen', true); }), h('button', { class: 'icon', 'aria-label': 'Stop watching', title: 'Stop watching', onclick: () => close() }, icon('x'))), h('div', { class: 'wait' }, h('div', { class: 'spin' }), h('p', { class: 'note away-note' }, 'Playing in the small window')), side.el, tvEl);
  barEl.append(sideEdge(barEl, me)); let current = v, reached = start || 0; const toMusic = async () => { const x = current, t = reached; await close(); listeners.goto('music'); tunes.take(x, t); }; const saves = saveButtons(() => current, 'icon');
  // When the row gets too full, words turn into pictures, one group after the other, so nothing ever lies on top of something else
  const row = barEl.firstChild, what = row.querySelector('.what'); function snug() { row.classList.remove('tight', 'tighter', 'tightest'); for (const c of ['tight', 'tighter', 'tightest']) { if (what.scrollWidth <= what.clientWidth + 1 && row.scrollWidth <= row.clientWidth + 1) return; row.classList.add(c); } }
  new ResizeObserver(snug).observe(row); new MutationObserver(snug).observe(what, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['style', 'hidden'] }); document.fonts.ready.then(snug);
  function setSide(on, remember = true) {
    open = on; barEl.classList.toggle('with-side', on); { const n = on ? 'Hide sidebar' : 'Comments and more'; sideBtn.lastChild.textContent = n; sideBtn.title = n; sideBtn.setAttribute('aria-label', n); snug(); } if (remember) { me.sidebar = on; call('youtubeSide', on); } if (on) side.load(current); else toVideo();
  }
  const toVideo = () => { inSide = false; if (ytTv) { suspendPad(false); call('youtubeFocus', false); if (!tvEl.contains(document.activeElement)) tvPlay.focus({ preventScroll: true }); return; } suspendPad(true); call('youtubeFocus', true); };
  const toSide = () => { if (me?.kid) return; if (!open) setSide(true); inSide = true; suspendPad(false); call('youtubeFocus', false); if (!side.el.contains(document.activeElement)) side.el.querySelector('[aria-selected=true]')?.focus(); };
  side.el.addEventListener('focusin', () => { if (!inSide) toSide(); });
  let off = null; const actions = a => {
    if (picker) { if (a === 'back') { shutPicker(); return true; } return !['up', 'down', 'left', 'right', 'accept'].includes(a); }
    if (inSide) {
      if (a === 'back') { toVideo(); return true; }
      if (a === 'x') { setSide(false); return true; }
      if (a === 'lb' || a === 'rb') { const l = [...side.el.querySelectorAll('[role=tab]')].filter(b => !b.hidden), t = l[(l.findIndex(b => b.getAttribute('aria-selected') === 'true') + (a === 'rb' ? 1 : -1) + l.length) % l.length]; t.click(); t.focus(); return true; }
      return !['up', 'down', 'left', 'right', 'accept'].includes(a);
    }
    if (a === 'back') { goBack(); return true; } if (!ytTv) return true;
    if (a === 'x') { tvPlay.click(); return true; } if (a === 'lb' || a === 'rb') { tvSeek(tvPos() + (a === 'rb' ? 10 : -10)); return true; } return !['up', 'down', 'left', 'right', 'accept'].includes(a);
  };
  barEl.querySelector('.saves').append(...v.trailer ? [] : saves.els);
  const self = {
    stash() { if (!barEl.isConnected) return; off?.(); off = null; inSide = false; barEl.remove(); suspendPad(false); if (before?.isConnected) before.focus(); },
    unstash() { if (barEl.isConnected || nowYouTube !== self) return; document.body.append(barEl); off = onAction(actions); if (ytTv) { drawTv(); toVideo(); } else suspendPad(true); },
    close: () => close(), dispose() { clearInterval(tvTick); if (onTvStatus === tvStatus) onTvStatus = null; off?.(); off = null; barEl.remove(); suspendPad(false); if (nowYouTube === self) nowYouTube = null; document.body.classList.remove('mini-yt'); refreshAfterWatching(); },
  };
  const close = async () => { if (nowYouTube !== self) return; self.dispose(); ytTv = null; call('keepAwake', false); await call('closeYouTube'); if (before?.isConnected) before.focus(); refreshAfterWatching(); };
  // While it is playing, going back keeps it going in the small window. Trailers just close.
  const goBack = async where => { if (shutPicker()) { if (!where) return; } if (ytTv && !['gone', 'other', 'done'].includes(tvIs.state)) { self.stash(); if (where) listeners.goto(where); refreshAfterWatching(); return; } if (!v.trailer && await call('browseWhilePlaying', where || null).catch(() => false)) return; await close(); if (where) listeners.goto(where); };
  const who = () => { byline.textContent = current.channel || ''; byline.style.display = current.channel && current.channelId && !v.trailer ? '' : 'none'; subs.set(v.trailer ? null : { id: current.channelId, name: current.channel }); };
  async function load(x, at) {
    current = x; reached = at || 0; saves.draw(); title.textContent = x.title; who(); inSide = false; suspendPad(true); if (open) side.load(x); if (ytTv) return toTv(ytTv, x, at || 0);
    try { const r = await call('openYouTube', { id: x.id, title: x.title, channel: x.channel, channelId: x.channelId, thumb: x.thumb, length: x.length, duration: x.duration }, at || 0); if (!r.guarded) toast('Ad blocking did not start. Restart Couchside to turn it back on.'); }
    catch (e) { close(); toast(e.message); }
  }
  listeners['yt-back'] = () => goBack(); listeners['yt-error'] = () => { close(); toast('That video could not load. Check your internet connection and try again.'); };
  listeners['yt-channel'] = async c => { if (nowYouTube !== self || v.trailer) return; await goBack(); openChannel(c); };
  listeners['yt-panel'] = toSide; listeners['yt-focus'] = () => { inSide = false; suspendPad(true); };
  listeners['yt-video'] = x => { if (nowYouTube !== self) return; if (x.id !== current.id) reached = 0; current = x; saves.draw(); if (x.title) title.textContent = x.title; who(); if (open) side.load(x); };
  listeners['yt-chapters'] = r => { if (nowYouTube === self && r.id === current.id) side.chapters(r.id, r.list); }; listeners['yt-progress'] = p => { if (nowYouTube === self && p.video?.id === current.id) { reached = p.time; side.at(p.time); } };
  const tvStatus = s => {
    if (s.gone) { if (s.asked || !ytTv) { if (s.asked) ytTv = null; return; } if (!barEl.isConnected) { ytTv = null; self.dispose(); return; } tvIs = { ...tvIs, time: tvPos(), playing: false, state: 'gone' }; return drawTv(); }
    if (!s.youtube || !ytTv) return; if (tvIs.state === 'wait' && s.video !== current.id) return; if (s.video && s.video !== current.id) { tvIs = { ...tvIs, playing: false, state: 'other' }; return drawTv(); }
    if (s.state === 'IDLE' && s.why === 'FINISHED') { tvIs = { ...tvIs, playing: false, state: 'done' }; return drawTv(); } if (s.state === 'IDLE') return;
    tvIs = { time: s.time, at: Date.now(), duration: s.duration || tvIs.duration, playing: s.state === 'PLAYING', state: '', quality: s.quality, auto: s.auto }; reached = s.time; side.at(s.time); if (document.activeElement !== tvVol) { tvVol.value = s.volume * 100; tvVol.style.setProperty('--p', tvVol.value + '%'); } drawTv();
  }, tvTick = setInterval(() => { if (ytTv && barEl.isConnected && tvIs.playing) drawTv(); }, 1000); onTvStatus = tvStatus;
  nowYouTube = self; document.body.append(barEl); off = onAction(actions); if (!ytTv) call('keepAwake', true);
  setSide(me.sidebar !== false && !v.trailer, !v.trailer); if (v.trailer) call('youtubeSideOnce', false);
  load(v, start);
}
// Escape with nothing left to close leaves full screen
const hdrScreen = matchMedia('(dynamic-range:high)'); if (!phone) { const tell = () => call('screenHdr', hdrScreen.matches).catch(() => { }); hdrScreen.addEventListener('change', tell);  tell(); const can = () => call('pcCan', capabilities()).catch(() => { }); can(); setTimeout(can, 8000); }
let isFull = false; addEventListener('keydown', e => { if (e.key === 'Escape' && isFull && !document.querySelector('.modal,.sheet,.dock,.osk,.player,.ytbar,.menu.how,.room-find.open')) { e.stopImmediatePropagation(); call('fullscreen', 'menu').catch(() => { }); } }, true);
listeners['pad-full'] = on => document.body.classList.toggle('pad-full', on); if (!phone) call('padFullNow').then(listeners['pad-full']).catch(() => { });
listeners.fullscreen = on => { isFull = on; tunes?.screenIs(on); if (!on && document.querySelector('.ytbar')) call('youtubeImmersive', false); };

// ---------- settings ----------
function setupGuide(state) {
  const jump = id => { document.querySelector(id)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); document.querySelector(id)?.querySelector('input,button')?.focus({ preventScroll: true }); };
  const link = (label, url) => h('button', { class: 'btn', onclick: () => call('openExternal', url) }, label);
  const step = (done, title, text, ...btns) => h('li', {}, h('b', {}, title, done ? h('span', { class: 'done' }, icon('check'), 'Done') : null), h('p', {}, text), btns.length ? h('div', { class: 'actions' }, btns) : null);
  const body = h('ol', { class: 'steps guide' },
    step(true, 'Make a profile', 'Everyone gets their own list, watch history and recommendations. Add more people with the round button in the top right corner.'),
    step(state.connected, 'Create a free Stremio account', 'Stremio is a free app that keeps track of the add-ons Couchside uses. Sign up on its website with your own email and a password you do not use anywhere else.', link('Open Stremio’s website', 'https://www.stremio.com/')),
    !phone && step(false, 'Install Stremio on this PC', 'Couchside uses it in the background to play some kinds of video. Install it, open it once, and sign in with the account you just made. After that you can leave it alone.', link('Download Stremio', 'https://www.stremio.com/downloads')),
    step(state.connected, 'Connect Stremio to Couchside', 'Type the same email and password into the Stremio box below. If you signed up with Facebook, Apple or Google, choose the link under the box instead.', h('button', { class: 'btn', onclick: () => jump('#stremio-settings') }, 'Go to the Stremio box')),
    !phone && step(false, 'Make a TorBox account, if you want one', 'TorBox is a paid service that gets videos ready so they start fast. Couchside also works without it. On its page, choose Sign Up, then pick a plan. Essential is enough for most people.', link('Open TorBox', 'https://torbox.app/login')),
    !phone && step(false, 'Copy your TorBox key', 'In your TorBox settings, scroll down to API Key and press Copy API Key. It works like a password, so do not send it to anyone.', link('Open TorBox settings', 'https://torbox.app/settings?section=account')),
    !phone && step(state.addons.some(a => /comet|torbox/i.test(a.name)), 'Connect TorBox to Stremio', 'A free add-on called Comet does this. On its setup page, choose TorBox as the debrid service, paste your key, and press Install. Stremio opens and asks once more. Then come back and press Refresh add-ons below.', link('Open Comet’s setup page', 'https://comet.elfhosted.com/configure'), h('button', { class: 'btn', onclick: () => jump('#stremio-settings') }, 'Go to Refresh add-ons')),
    step(state.addons.some(a => /anime ?kitsu/i.test(a.name)), 'Add Anime Kitsu for anime', 'A free add-on with rows and pages full of anime.', h('button', { class: 'btn', onclick: guard(async e => { const b = e.currentTarget; b.disabled = true; try { toast(await addKitsu() ? 'Anime Kitsu added' : 'You already have Anime Kitsu'); go('settings'); } finally { b.disabled = false; } }) }, 'Add Anime Kitsu')),
    step(false, 'Pick more add-ons', 'Add-ons decide what shows up in Couchside. Browse the list below and choose Add. If you add one in Stremio instead, it shows up here by itself. Add-ons are made by different people, so only use ones you trust, for things you have the right to watch.', h('button', { class: 'btn', onclick: () => jump('#addon-settings') }, 'Go to add-ons')),
    step(ytSigned || follows.length > 0, 'Set up YouTube', 'Search and ad blocking already work. The quick way to get new videos on your home page is to choose Follow under any video. To use your own subscriptions, follow the YouTube steps below.', h('button', { class: 'btn', onclick: () => jump('#yt-settings') }, 'Go to YouTube steps')),
    step(false, 'Find something to watch', 'Open Search and type a title, or something like “funny 90s movies”. ' + (phone ? 'Some videos need your PC to open them; those play when the phone is connected to it at home.' : 'If nothing plays, make sure Stremio is open, then try again.'), h('button', { class: 'btn', onclick: () => go('search') }, 'Open Search')));
  const sec = h('section', { id: 'guide' }, h('h2', {}, 'Setup guide'));
  const draw = open => sec.replaceChildren(sec.firstChild, h('p', { class: 'note' }, 'New to Couchside? Let it walk you through, one small step per screen, or read the whole list yourself.'), h('div', { class: 'actions' }, h('button', { class: 'btn main', onclick: () => welcome(state.connected ? 'youtube' : 'stremio', true) }, 'Walk me through it'), h('button', { class: 'btn', 'aria-expanded': String(open), onclick: () => draw(!open) }, open ? 'Hide the list' : 'Read the list')), open ? body : '');
  draw(!state.connected); return sec;
}
function addonBrowser(onAdded) {
  const wrap = h('div', { class: 'browse' });
  const open = guard(async () => {
    wrap.replaceChildren(h('div', { class: 'line' }, h('div', { class: 'spin small' }), h('p', { class: 'note' }, 'Loading Stremio’s add-on list.')));
    let list; try { list = await call('addonDirectory'); } catch (e) { wrap.replaceChildren(h('p', { class: 'note' }, e.message), h('button', { class: 'btn', onclick: open }, 'Try again')); return; }
    let show = 30; const out = h('div'), more = h('button', { class: 'btn', onclick: () => { show += 30; draw(); } }, 'Show more');
    const find = h('input', { class: 'field', type: 'search', placeholder: 'Search add-ons', 'aria-label': 'Search add-ons', oninput: () => { show = 30; draw(); } });
    const draw = () => {
      const q = find.value.trim().toLowerCase(), hits = list.filter(a => !q || (a.name + ' ' + a.description).toLowerCase().includes(q));
      out.replaceChildren(...hits.length ? hits.slice(0, show).map(a => {
        const add = h('button', { class: 'btn', disabled: a.added, onclick: async () => {
          if (a.setup) { await call('openExternal', a.setup); toast('Set it up in your browser, then paste its link below'); return; }
          add.disabled = true; try { const r = await addAddon(a.url); a.added = true; add.textContent = 'Added'; toast(`${a.name} added`); onAdded(r); } catch (e) { add.disabled = false; toast(e.message); }
        } }, a.added ? 'Added' : a.setup ? 'Set up' : 'Add');
        const tags = [a.official ? 'Official' : 'Community', a.p2p && 'Uses torrents'].filter(Boolean).join(', ');
        return h('div', { class: 'addon dir' }, a.logo ? h('img', { src: a.logo, alt: '', loading: 'lazy', onerror: e => e.target.replaceWith(h('div', { class: 'ph' })) }) : h('div', { class: 'ph' }), h('div', {}, h('b', {}, a.name), h('small', { class: 'two' }, a.description), h('small', {}, tags)), add);
      }) : [h('p', { class: 'note' }, `No add-ons match “${find.value}”.`)]);
      more.style.display = hits.length > show ? '' : 'none';
    };
    wrap.replaceChildren(h('p', { class: 'note' }, 'From Stremio’s public list. Community add-ons are made by other people, and Couchside does not check them.'), find, out, more); draw(); find.focus();
  });
  wrap.append(h('button', { class: 'btn', onclick: open }, 'Browse Stremio add-ons')); return wrap;
}
function youtubeSection() {
  const sec = h('section', { id: 'yt-settings' });
  const again = async () => { await loadYouTube(); if (sec.isConnected) draw(); };
  const err = h('p', { class: 'err' });
  const go1 = fn => async e => { const b = e.currentTarget; b.disabled = true; err.textContent = ''; try { await fn(); } catch (x) { err.textContent = x.message; } finally { b.disabled = false; } };
  const btn = (label, fn, main) => h('button', { class: main ? 'btn main' : 'btn', onclick: go1(fn) }, label);
  const connect = async () => {
    const wait = h('div', { class: 'actions' }, h('p', { class: 'note' }, 'Waiting for you to approve in your browser.'), h('button', { class: 'btn quiet', onclick: () => call('youtubeCancelConnect') }, 'Cancel'));
    err.before(wait); try { if (await call('youtubeConnect')) toast('YouTube connected'); } finally { wait.remove(); } await again();
  };
  const importRow = () => h('div', { class: 'actions' }, btn('Import subscriptions file', async () => { const n = await call('youtubeImport'); if (n === null) return; toast(n === 1 ? 'Following 1 more channel' : `Following ${n} more channels`); await again(); }),
    follows.length ? h('span', { class: 'note' }, follows.length === 1 ? `Following ${follows[0].name}` : `Following ${follows.length} channels in Couchside`) : null,
    follows.length ? h('button', { class: 'btn quiet', onclick: () => confirmBox('Stop following all channels?', 'This only affects Couchside. Your YouTube subscriptions stay as they are.', 'Stop following', async () => { await call('unfollowAll'); await again(); }) }, 'Stop following all') : null);
  const hidden = h('div', { id: 'hidden-channels' }), drawHidden = l => hidden.replaceChildren(...l.length ? [h('h3', {}, 'Hidden channels'), h('p', { class: 'note' }, 'Nothing from these channels shows up in rows or in search.'), ...l.map(c => h('div', { class: 'line' }, h('b', {}, c.name || 'A channel without a name'), h('button', { class: 'btn small', 'aria-label': `Show ${c.name} again`, onclick: guard(async () => { drawHidden(await call('hideChannel', c, false)); delete ratings['channel|' + c.id]; }) }, 'Show again')))] : []); call('hiddenChannels').then(drawHidden).catch(() => { });
  function draw() {
    const kids = [h('h2', {}, `YouTube for ${me.name}`)], p = yt.problem;
    if (ytSigned && p?.code === 'api-off') kids.push(h('p', { class: 'note' }, 'You are connected, with one step left. Open the page, choose Enable, wait a minute, then check again.'), h('div', { class: 'actions' }, btn('Open the page', () => call('googlePage', 'api'), true), btn('Check again', async () => { await call('youtubeRecheck'); await again(); })));
    else if (ytSigned) kids.push(h('p', { class: 'note' }, p ? p.message : `Connected. ${yt.subscribed?.length || 0} subscriptions, only in this profile. Videos play here in Couchside.`), h('div', { class: 'actions' }, ['expired', 'refused'].includes(p?.code) && btn('Connect again', connect, true), ['expired', 'refused'].includes(p?.code) && btn('Signed out every week?', async () => weekly()), btn('Disconnect YouTube', async () => { await call('youtubeSignOut'); toast('YouTube disconnected'); await again(); })));
    else if (phone) return sec.replaceChildren(kids[0], h('p', { class: 'note' }, 'To use your own YouTube account, connect it in Couchside on your PC, then connect this phone to the PC. It comes across by itself. Until then, follow channels here with the Follow button under any video.'), hidden);
    else kids.push(h('p', { class: 'note' }, 'You do this once per profile. Use a computer browser signed in to the YouTube account this profile should use.'),
      h('ol', { class: 'steps' },
        h('li', {}, h('p', {}, 'Create your key. On Google’s page, make a new project, keep “Desktop app”, turn off the AI agent option, choose Continue, then Download JSON.'), btn('Open Google', () => call('googlePage', 'client'), !yt.hasClient)),
        h('li', {}, h('p', {}, yt.hasClient ? 'Key added.' : 'Add the file you just downloaded.'), btn(yt.hasClient ? 'Choose a different file' : 'Choose file', async () => { if (await call('youtubeClientFile')) await again(); })),
        h('li', {}, h('p', {}, 'Turn on YouTube for that key. Choose Enable on the page that opens.'), btn('Open the page', () => call('googlePage', 'api'))),
        h('li', {}, h('p', {}, 'Approve Couchside in your browser. This step only lets it view your account.'), h('button', { class: yt.hasClient ? 'btn main' : 'btn', disabled: !yt.hasClient, onclick: go1(connect) }, 'Connect YouTube'))));
    kids.push(err, h('p', { class: 'note' }, 'You can also bring in channels from a Google Takeout file (subscriptions.csv), with no account connected.'), importRow());
    sec.replaceChildren(...kids, hidden);
  }
  draw(); again(); return sec;
}
// Settings are folded into groups. Each remembers whether it was open, and a link to one of its parts opens it
const GROUPS = [['You', 'Profile, password, kids and backup', '#my-settings,#kid-settings,#backup-settings'], ['Look', 'Theme, posters, tabs and the welcome', '#theme-settings,#poster-settings,#live-settings,#shop-settings,#town-settings,#hello-settings,#tab-settings,#service-settings'], ['Watching', 'Quality, language, skipping and review summaries', '[data-g=watch],#ai-settings'], ['Friends', 'Messages and Discord', '#message-settings,#discord-settings'], ['YouTube', 'Your account and like ratings', '#yt-settings,[data-g=yt],#firefox-settings'], ['Spotify', 'Your playlists on the Music page', '#spotify-settings'], ['Stremio and add-ons', 'Where shows and movies come from', '#stremio-settings,#addon-settings'], ['Controls', 'Mouse, keyboard and controller', '[data-g=controls]'], ['Your phone', 'Use it as the remote', '#phone-settings'], ['Help', 'Setup guide, connection test and problem reports', '#guide,#connection-settings,#report-settings']];
let openGroups = new Set();
function fold(wrap) {
  try { const t = JSON.parse(localStorage.getItem('test-settings')); if (t) openGroups = new Set(t); } catch { /* as they are */ }
  const all = [...wrap.children], last = all.pop(), left = new Set(all), out = [];
  for (const [name, about, sel] of GROUPS) { const mine = all.filter(x => left.has(x) && x.matches?.(sel)); if (!mine.length) continue; mine.forEach(x => left.delete(x)); out.push(group(name, about, mine)); }
  if (left.size) out.push(group('More', 'Everything else', [...left])); wrap.replaceChildren(...out, last);
}
function group(name, about, parts) {
  const inside = h('div', { class: 'fold-in' }, parts), btn = h('button', { class: 'fold-head', 'aria-expanded': 'false', onclick: () => set(inside.hidden) }, h('span', {}, h('b', {}, name), h('small', {}, about)), icon('down2')), el = h('div', { class: 'fold', 'data-group': name }, btn, inside);
  const set = on => { inside.hidden = !on; btn.setAttribute('aria-expanded', String(on)); on ? openGroups.add(name) : openGroups.delete(name); }; el.unfold = () => set(true); inside.hidden = !openGroups.has(name); btn.setAttribute('aria-expanded', String(!inside.hidden)); return el;
}
// Goes to one part of Settings, opening the group it is in
function toSetting(sel) { closeSheets(); if (page !== 'settings') go('settings'); let n = 0; const look = () => { const el = document.querySelector(sel); if (!el) return ++n < 30 && setTimeout(look, 100); el.closest('.fold')?.unfold(); el.scrollIntoView({ block: 'start' }); main.scrollTop -= 90; el.querySelector('button:not(:disabled),input,select')?.focus({ preventScroll: true }); }; setTimeout(look, 60); }
// Every version and what it brought, newest first
async function showVersions(now) {
  const l = await fetch('versions.json').then(r => r.json()).catch(() => []), short = String(now).replace(/^(\d+\.\d+)\.0$/, '$1'); const item = (x, i) => { const inside = h('ul', {}, x.notes.map(n => { const [, k, t] = /^(#|-|--) (.*)$/.exec(n) || [null, '', n]; return h('li', { class: { '#': 'v-kind', '-': 'v-place', '--': 'v-more' }[k] || '' }, t); })), b = h('button', { class: 'fold-head', 'aria-expanded': String(i === 0), ...(i === 0 && { 'data-first': '' }), onclick: () => { inside.hidden = !inside.hidden; b.setAttribute('aria-expanded', String(!inside.hidden)); } }, h('span', {}, h('b', {}, `Version ${x.v}`), h('small', {}, `${x.on ? new Date(x.on).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : 'Just out'}${x.v === short ? ', the one you have' : ''}`)), icon('down2')); inside.hidden = i !== 0; return h('div', { class: 'fold version' }, b, inside); };
  const close = modal(h('h2', {}, 'What changed in every version'), h('div', { class: 'versions' }, l.map(item)));
}
// Back to the version before this one, when something in the new one is wrong
async function goBackForm() {
  const u = await call('versionBefore'); if (!u) return toast('There is no earlier version to go back to'); if (u.empty) return toast('This computer started with this version, so there is nothing to go back to');
  const err = h('p', { class: 'err' }), note = h('p', { class: 'note' }, `Couchside closes, puts version ${u.version} back and opens again in about a minute.`), meter = h('div', { class: 'meter' }, h('i')), now = h('button', { class: 'btn main', onclick: async () => {
    now.disabled = true; err.textContent = ''; meter.classList.add('on'); listeners['update-progress'] = p => { meter.firstChild.style.width = p + '%'; note.textContent = p < 100 ? `Downloading, ${p}% done. You can leave this open.` : 'Installing. Couchside will close and open again.'; };
    try { await call('versionBack'); } catch (e) { err.textContent = e.message; now.disabled = false; meter.classList.remove('on'); note.textContent = 'Nothing was changed.'; }
  } }, `Go back to ${u.version}`), close = modal(h('h2', {}, `Go back to version ${u.version}?`), h('p', {}, u.old ? 'Your profiles, add-ons and sign-ins will be as they were on the day you updated. What you add or watch after that comes back when you update again.' : 'Your profiles, add-ons and sign-ins stay as they are.'), note, meter, err, h('div', { class: 'actions' }, now, h('button', { class: 'btn', 'data-first': '', onclick: () => close() }, 'Stay on this version')));
}
async function settingsPage() {
  const wrap = h('div', { class: 'panel' }); main.append(h('div', { class: 'page' }, h('h1', {}, 'Settings'), wrap)); keepSpot(wrap);
  let state = await call('addons'), ai = await call('reviewState', ''), aiOn = ai.ready, version = await call('version'); const discordOn = !phone && await call('discordReady').catch(() => false);
  const mine = h('div'), directory = addonBrowser(r => { state.addons = r; drawMine(); });
  const drawMine = () => mine.replaceChildren(...state.addons.map(a => h('div', { class: 'addon' }, a.logo ? h('img', { src: a.logo, alt: '', onerror: e => e.target.replaceWith(h('div', { class: 'ph' })) }) : h('div', { class: 'ph' }), h('div', {}, h('b', {}, a.name), h('small', {}, a.description), a.gives && h('small', { class: 'gives' }, a.gives), a.home && h('small', { class: 'gives' }, 'On your home network')),
        h('button', { class: 'toggle', role: 'switch', 'aria-checked': String(a.enabled), 'aria-label': `Use ${a.name}`, onclick: guard(async e => { const b = e.currentTarget, on = b.getAttribute('aria-checked') !== 'true'; state.addons = await call('enableAddon', a.url, on); b.setAttribute('aria-checked', String(on)); a.enabled = on; }) }),
        !phone && !me.kid ? h('button', { class: 'icon', 'aria-label': `Send ${a.name} to a friend`, title: 'Send to a friend', onclick: () => party.sendAddon(a) }, icon('friends')) : h('span'),
        a.fromAccount ? h('span') : h('button', { class: 'icon', 'aria-label': `Remove ${a.name}`, onclick: guard(async () => { state.addons = await call('removeAddon', a.url); draw(); }) }, icon('x')))));
  // Friends may see what is used here, unless this is off
  const shareSwitch = () => { const b = h('button', { class: 'toggle', role: 'switch', 'aria-checked': 'true', 'aria-label': 'Let friends see my add-ons', onclick: guard(async () => { b.setAttribute('aria-checked', String(await call('postWaresShow', b.getAttribute('aria-checked') !== 'true'))); }) }); call('postWaresOn').then(v => b.setAttribute('aria-checked', String(v)), () => { }); return b; };
  const draw = () => {
    const at = main.scrollTop; drawMine();
    const err = h('p', { class: 'err' }), email = h('input', { class: 'field', type: 'email', placeholder: 'Stremio email', 'aria-label': 'Stremio email', autocomplete: 'off' }), pass = h('input', { class: 'field', type: 'password', placeholder: 'Stremio password', 'aria-label': 'Stremio password', autocomplete: 'off' });
    const link = h('input', { class: 'field', placeholder: 'Paste an add-on link', 'aria-label': 'Add-on link', spellcheck: 'false' }), linkErr = h('p', { class: 'err' });
    let found = ''; const whose = () => { const b = h('b', {}, 'the same account'); call('stremioEmail').then(e => { if (e) b.textContent = e; }).catch(() => { }); return b; };
    const run = (fn, box, done) => async e => { e?.preventDefault(); const b = e?.submitter || e?.currentTarget; if (b) b.disabled = true; box.textContent = ''; try { const r = await fn(); if (r) { state = { addons: r, ...await call('addons') }; toast(typeof done === 'function' ? done() : done); draw(); } } catch (x) { box.textContent = x.message; } finally { if (b) b.disabled = false; } };
    const q = [[0, 'Best available'], [2160, 'Up to 4K'], [1080, 'Up to 1080p'], [720, 'Up to 720p']];
    wrap.replaceChildren(
      h('section', { id: 'my-settings' }, h('h2', {}, 'Your profile'), h('div', { class: 'my-face', style: { '--c': me.color } }, h('span', { class: 'disc' }, faceOf(me)), h('div', {}, h('b', {}, me.name), h('div', { class: 'actions' }, h('button', { class: 'btn main', onclick: () => profileForm(me, async () => { me = (await call('profiles')).profiles.find(p => p.id === me.id) || me; applyTheme(me); shell(); go('settings'); }) }, 'Change picture, name or color'))))),
      !phone && !me.kid && backupSection(forBackup()),
      setupGuide(state),
      h('section', { id: 'stremio-settings' }, h('h2', {}, 'Stremio'), state.connected
        ? [h('p', { class: 'note' }, state.syncProblem || `Your Stremio account is connected. Add-ons you add or remove in Stremio show up here by themselves when you come back to Couchside.${state.syncedAt ? ` Last checked ${new Date(state.syncedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}.` : ''}`), h('p', { class: 'note' }, 'Missing one? Check that the Stremio app is signed in to ', whose(), '. Add-ons installed while Stremio is signed out, or signed in to a different account, stay there and cannot reach Couchside.'), state.skipped?.length ? h('p', { class: 'note' }, `Not usable here, made for older versions of Stremio: ${state.skipped.join(', ')}.`) : '', err, h('div', { class: 'actions' }, h('button', { class: 'btn main', onclick: run(async () => { const was = new Set(state.addons.map(x => x.url)), r = await call('stremioSync'), fresh = r.filter(x => !was.has(x.url)).map(x => x.name), who = await call('stremioEmail'); found = fresh.length ? `Added ${fresh.join(', ')}` : `Nothing new in ${who || 'this Stremio account'}`; return r; }, err, () => found) }, 'Refresh add-ons'), h('button', { class: 'btn', onclick: run(() => call('stremioLogout'), err, 'Stremio disconnected') }, 'Disconnect'))]
        : [h('p', { class: 'note' }, 'Sign in to bring in every add-on you use in Stremio. Your password goes straight to Stremio and is not saved.'), h('form', { onsubmit: run(() => call('stremioLogin', email.value.trim(), pass.value), err, 'Stremio connected') }, email, pass, err, h('div', { class: 'actions' }, h('button', { class: 'btn main' }, 'Connect Stremio'), h('button', { class: 'btn quiet', type: 'button', onclick: run(() => call('stremioWebLogin'), err, 'Stremio connected') }, 'I sign in with Facebook, Apple or Google')))]),
      h('section', { id: 'addon-settings' }, h('h2', {}, 'Add-ons'), mine, homeStops(),
        !phone && !me.kid && h('div', { class: 'ware-bar' }, h('button', { class: 'btn', onclick: guard(() => party.friendAddons()) }, icon('friends'), 'See what your friends use'), h('label', { class: 'ware-share' }, h('span', {}, h('b', {}, 'Let friends see mine'), h('small', {}, 'They see names. Links with your own settings or keys are never shared.')), shareSwitch())),
        directory,
        h('form', { onsubmit: run(() => addAddon(link.value), linkErr, 'Add-on added') }, h('div', { class: 'line' }, link, h('button', { class: 'btn' }, 'Add')), linkErr)),
      youtubeSection(), !phone && !me.kid ? spotify.settings({ me, modal, goMusic: () => { go('music'); } }) : null,
      h('section', { 'data-g': 'watch' }, h('h2', {}, `Picture quality for ${me.name}`), h('p', { class: 'note' }, 'Couchside picks the highest quality it can find. Set a limit if your internet struggles.'), h('div', { class: 'choices', role: 'group' }, q.map(([v, l]) => h('button', { 'aria-pressed': String(me.maxResolution === v), onclick: guard(async () => { me = await call('updateProfile', me.id, { maxResolution: v }); draw(); }) }, l))), 
        h('h3', {}, 'What matters most'), h('div', { class: 'choices', role: 'group', 'aria-label': 'What matters most', id: 'aim-pick' }, AIMS.map(([v, l]) => h('button', { 'aria-pressed': String(me.aim === v), onclick: guard(async () => { me = await call('updateProfile', me.id, { aim: v }); draw(); }) }, l))),
        h('p', { class: 'note' }, AIMS.find(x => x[0] === me.aim)?.[2]),
        h('div', { class: 'line' }, h('button', { class: 'btn', id: 'aim-test', onclick: async e => { const b = e.currentTarget, out = b.nextElementSibling; b.disabled = true; out.textContent = 'Testing. This takes about 5 seconds.'; const r = await call('connectionTest').catch(() => null); b.disabled = false; out.textContent = aimSays(r); } }, 'Test my connection'), h('p', { class: 'note', role: 'status' })),
        h('h3', {}, 'HDR'), h('div', { class: 'choices', role: 'group', 'aria-label': 'HDR', id: 'hdr-pick' }, [['auto', 'When this screen shows it'], ['always', 'Always'], ['never', 'Never']].map(([v, l]) => h('button', { 'aria-pressed': String((me.hdr || 'auto') === v), onclick: guard(async () => { me = await call('updateProfile', me.id, { hdr: v }); draw(); }) }, l))),
        phone ? '' : h('p', { class: 'note', id: 'hdr-note' }, hdrScreen.matches ? 'HDR is on for this screen. The player shows an HDR label when a copy has it.' : 'HDR is off for this screen right now. If your TV or monitor has it, turn on “Use HDR” in Windows, under Settings, System, Display. “Always” picks HDR copies anyway, which is useful for casting to an HDR TV, but on this screen the colors can look paler.')),
      h('section', { id: 'lang-settings', 'data-g': 'watch' }, h('h2', {}, `Language for ${me.name}`), h('p', { class: 'note' }, 'For shows and movies made in another language. If there is no English audio, English subtitles turn on instead. You can choose differently for one title, on its own page or while it plays, and Couchside remembers it.'), h('div', { class: 'choices', role: 'group' }, [['english', 'English audio'], ['original', 'Original audio, English subtitles']].map(([v, l]) => h('button', { 'aria-pressed': String(me.lang === v), onclick: guard(async () => { me = await call('updateProfile', me.id, { lang: v }); draw(); }) }, l))),
        h('h3', {}, 'Anime'), h('div', { class: 'choices', role: 'group', 'aria-label': 'Language for anime', id: 'anime-lang' }, [[null, 'Same as above'], ['original', 'Japanese audio, English subtitles'], ['english', 'English audio']].map(([v, l]) => h('button', { 'aria-pressed': String((me.langAnime || null) === v), onclick: guard(async () => { me = await call('updateProfile', me.id, { langAnime: v }); draw(); }) }, l)))),
      h('section', { id: 'filler-settings', 'data-g': 'watch' }, h('h2', {}, `Filler episodes for ${me.name}`), h('p', { class: 'note' }, 'Long anime have episodes that are not part of the original story. Couchside knows which ones from lists that viewers keep. One show can be set differently on its own page.'), h('div', { class: 'choices', role: 'group' }, [[false, 'Show them'], [true, 'Hide them in every anime']].map(([v, l]) => h('button', { 'aria-pressed': String(!!me.noFiller === v), onclick: guard(async () => { me = await call('updateProfile', me.id, { noFiller: v }); draw(); }) }, l)))),
      h('section', { 'data-g': 'watch' }, h('h2', {}, `Skipping for ${me.name}`), h('p', { class: 'note' }, 'Skips recaps, intros and credits in shows, and intros, sponsor messages and end screens on YouTube, when other viewers have marked where they are.'), h('div', { class: 'choices', role: 'group' }, [['auto', 'Skip automatically'], ['ask', 'Show a skip button'], ['off', 'Off']].map(([v, l]) => h('button', { 'aria-pressed': String(me.skip === v), onclick: guard(async () => { me = await call('updateProfile', me.id, { skip: v }); draw(); }) }, l)))),
      phone || me.kid ? '' : dls.settings(), h('section', { id: 'connection-settings' }, h('h2', {}, 'Connections'), h('p', { class: 'note' }, 'Something slow to load? This tests your internet, each add-on, and the service or torrent behind the last video, and tells you which one is the problem. The speed test downloads a little from Cloudflare.'), h('div', { class: 'actions' }, h('button', { class: 'btn main', onclick: () => go('connections') }, 'Check connections'))), ...phone || me.kid ? [] : [reports.reportSection()],
      h('section', { 'data-g': 'watch' }, h('h2', {}, `Picture in picture for ${me.name}`), h('p', { class: 'note' }, phone ? 'Keeps shows, movies and YouTube playing in a corner when you go back to the menus, and in a small window over your other apps when you leave Couchside.' : 'Keeps shows, movies and YouTube playing in a small window on top when you go back to the menus, minimize Couchside or switch to another window. The button in its corner brings it back to full size.'), h('div', { class: 'choices', role: 'group' }, [[true, 'Automatic'], [false, 'Only when I press the button']].map(([v, l]) => h('button', { 'aria-pressed': String(me.pip === v), onclick: guard(async () => { me = await call('updateProfile', me.id, { pip: v }); draw(); }) }, l)))),
      phone || me.kid || !TUBE_TV ? '' : h('section', { id: 'tvq-settings', 'data-g': 'watch' }, h('h2', {}, 'YouTube on a TV'), h('p', { class: 'note' }, 'Auto starts with the best picture, and only goes down when it stutters. A size you choose stays. If you chose one in the YouTube video itself, that one counts.'), h('div', { class: 'choices', role: 'group', 'aria-label': 'Quality of YouTube on a TV' }, TVQ.map(([v, l]) => h('button', { 'aria-pressed': String((me.tvQuality || 'auto') === v), onclick: guard(async () => { me = await call('updateProfile', me.id, { tvQuality: v }); draw(); }) }, l)))),
      phone || me.kid ? '' : h('section', { id: 'even-settings', 'data-g': 'watch' }, h('h2', {}, `Even volume for ${me.name}`), h('p', { class: 'note' }, 'YouTube and Twitch are often much louder than shows and movies. This turns the loud ones down to about the same level, so nothing jumps out at you after a quiet movie. Shows, movies and music are never changed.'), h('div', { class: 'choices', role: 'group', 'aria-label': 'Even volume' }, [[true, 'On'], [false, 'Off']].map(([v, l]) => h('button', { 'aria-pressed': String(me.even === v), onclick: guard(async () => { me = await call('updateProfile', me.id, { even: v }); draw(); }) }, l)))),
      kidSection({ modal, colors, pictureField, face: faceOf, me, confirmBox, changed: () => { } }),
      h('section', { id: 'theme-settings' }, h('h2', {}, `Theme for ${me.name}`), h('div', { class: 'themes looks', role: 'group' }, THEMES.map(t => h('button', { class: 'theme-card', 'aria-pressed': String(me.theme === t.id), onclick: guard(async () => { me = await call('updateProfile', me.id, { theme: t.id }); applyTheme(me); draw(); }) }, h('img', { src: `assets/themes/previews/${t.id}.webp`, alt: '', width: '720', height: '444', loading: 'lazy' }), h('span', {}, h('b', {}, t.name), h('small', {}, t.about))))),
        h('h3', {}, 'Light or dark'), h('p', { class: 'note' }, 'Works with every theme. In the National park, dark is always night and light is always day. The bookshop keeps its painted walls and changes the street outside.'), h('div', { class: 'choices', id: 'tone', role: 'group', 'aria-label': 'Light or dark' }, TONES.map(([v, l]) => h('button', { 'aria-pressed': String((me.tone || 'theme') === v), onclick: guard(async () => { me = await call('updateProfile', me.id, { tone: v }); applyTheme(me); draw(); }) }, l))),
        h('h3', {}, 'Featured titles'), h('p', { class: 'note' }, 'How big the featured show or movie is on your pages.'), h('div', { class: 'choices', role: 'group', id: 'hero-size', 'aria-label': 'Featured titles' }, [['large', 'Large'], ['medium', 'Medium'], ['small', 'Small']].map(([v, l]) => h('button', { 'aria-pressed': String(document.documentElement.dataset.hero === v), onclick: guard(async () => { me = await call('updateProfile', me.id, { hero: v }); applyTheme(me); draw(); }) }, l))),
        h('h3', {}, 'Posters'), h('p', { class: 'note' }, 'For shows and movies, with any theme. YouTube thumbnails always stay as they are.'), h('div', { class: 'themes', id: 'poster-styles', role: 'group', 'aria-label': 'Posters' }, posterChoices(me).map(c => h('button', { class: 'theme-card', 'data-style': c.id, 'aria-pressed': String(me.posters === c.id), onclick: guard(async () => { me = await call('updateProfile', me.id, { posters: c.id }); applyTheme(me); draw(); }) }, h('div', { class: 'samples', 'aria-hidden': 'true' }, c.pics), h('span', {}, h('b', {}, c.name), h('small', {}, c.about)))))),
      ...phone || me.kid ? [] : [addonPosters({ me, vintage: posterStyle() === 'vintage', useVintage: guard(async () => { me = await call('updateProfile', me.id, { posters: 'vintage' }); applyTheme(me); draw(); }) })],
      ...me.theme === 'live' ? [liveSettings()] : me.theme === 'bookshop' ? [shopSettings(me, guard(async patch => { me = await call('updateProfile', me.id, patch); applyTheme(me); }))] : phone || me.kid ? [] : [townSettings()],
      ...phone || me.kid ? [] : [h('section', { id: 'hello-settings' }, h('h2', {}, 'Welcome message'), h('p', { class: 'note' }, 'A short “Welcome back” when you open Couchside, with a sound that fits your theme: the weather outside, or the bell over the shop door. It never plays when you only switch profiles.'), h('div', { class: 'choices', role: 'group', 'aria-label': 'Welcome message' }, [['on', 'With sound'], ['quiet', 'Without sound'], ['off', 'Off']].map(([v, l]) => h('button', { 'aria-pressed': String((me.hello || 'on') === v), onclick: guard(async () => { me = await call('updateProfile', me.id, { hello: v }); draw(); }) }, l))))],
      ...phone || me.kid ? [] : [h('section', { id: 'message-settings' }, h('h2', {}, `Messages for ${me.name}`), ...[['chime', 'Chime when a message comes in', 'A soft sound when a friend writes or shares something. It stays quiet while you are watching.'], ['receipts', 'Read receipts', 'Friends see when you have read their messages, and you see when they have read yours. When this is off, neither of you does.']].map(([k, l, d]) => h('div', { class: 'switch-line' }, h('div', {}, h('b', {}, l), h('p', { class: 'note' }, d)), h('button', { class: 'toggle', role: 'switch', 'aria-checked': String(me[k] !== false), 'aria-label': l, 'data-k': k, onclick: guard(async e => { const b = e.currentTarget, on = b.getAttribute('aria-checked') !== 'true'; me = await call('updateProfile', me.id, { [k]: on }); b.setAttribute('aria-checked', String(on)); }) }))))],
      ...!discordOn ? [] : [h('section', { id: 'discord-settings' }, h('h2', {}, `Discord status for ${me.name}`), h('p', { class: 'note' }, me.discordName ? `Linked to ${me.discordName}. It only shows there while this profile is watching. If someone else is signed in to Discord on this PC, nothing is shown.` : 'Shows your Discord friends what you are watching, the way it shows a game. Each profile links to its own Discord account, so nobody else’s watching shows on yours. Open the Discord app on this PC, signed in as you, then link it.'),
        me.discordName ? [h('div', { class: 'choices', role: 'group', 'aria-label': 'Discord status' }, [['off', 'Off'], ['app', 'Only “Watching Couchside”'], ['title', 'What I’m watching']].map(([v, l]) => h('button', { 'aria-pressed': String(me.discord === v), onclick: guard(async () => { me = await call('updateProfile', me.id, { discord: v }); draw(); }) }, l))), h('button', { class: 'btn quiet', onclick: guard(async () => { me = await call('discordUnlink'); draw(); }) }, 'Unlink Discord')]
          : h('button', { class: 'btn', onclick: guard(async e => { const b = e.currentTarget; b.disabled = true; try { me = await call('discordLink'); toast(`Linked to ${me.discordName} on Discord`); draw(); } finally { b.disabled = false; } }) }, 'Link my Discord'))],
      h('section', { id: 'tab-settings' }, h('h2', {}, `Tabs for ${me.name}`), h('p', { class: 'note' }, 'Choose which tabs show at the top. Press one to turn it off or on. Home always stays, and nothing you saved is lost.'), h('div', { class: 'choices', role: 'group' }, TABS.slice(1).map(([id, label]) => h('button', { 'aria-pressed': String(!me.hidden.includes(id)), onclick: guard(async e => {
        const b = e.currentTarget, off = me.hidden.includes(id) ? me.hidden.filter(x => x !== id) : [...me.hidden, id]; me = await call('updateProfile', me.id, { hidden: off }); b.setAttribute('aria-pressed', String(!off.includes(id))); drawTabs(); }) }, label)))),
      h('section', { id: 'service-settings' }, h('h2', {}, `Streaming services for ${me.name}`), h('p', { class: 'note' }, 'Choose which buttons show on your Home page. You can open any of them from search too.'), servicePicker()),
      h('section', { 'data-g': 'yt' }, h('h2', {}, `YouTube like ratings for ${me.name}`), h('p', { class: 'note' }, 'Shows stars and the share of likes under YouTube videos. YouTube hides dislikes, so these are estimates from Return YouTube Dislike. Its website is sent the ID of each video you scroll past, but not your name or account.'), h('div', { class: 'choices', role: 'group' }, [[true, 'Show'], [false, 'Hide']].map(([v, l]) => h('button', { 'aria-pressed': String(me.votes === v), onclick: guard(async () => { me = await call('updateProfile', me.id, { votes: v }); document.body.classList.toggle('novotes', !v); draw(); }) }, l))), h('div', { class: 'actions' }, h('button', { class: 'btn quiet', onclick: () => call('openExternal', 'https://returnyoutubedislike.com') }, 'About Return YouTube Dislike'))),
      (() => {
        const key = h('input', { class: 'field', type: 'password', placeholder: 'Paste your Gemini key', 'aria-label': 'Key for review summaries', autocomplete: 'off' }), aiErr = h('p', { class: 'err' }), open = (t, url, main) => h('button', { class: `btn${main ? ' main' : ''}`, type: 'button', onclick: () => call('openExternal', url) }, t);
        if (!ai.free && !aiOn) return ''; return h('section', { id: 'ai-settings' }, h('h2', {}, 'Gemini'), aiOn
          ? [h('p', { class: 'note' }, 'On for every profile, with your free Gemini key. Every movie and show page sums up its reviews by itself, and the small G beside a search field finds things in your own words.'), !me.kid && h('div', { class: 'switch-line' }, h('div', {}, h('b', {}, `Search with Gemini first for ${me.name}`), h('p', { class: 'note' }, 'Pressing Enter in a search field asks Gemini. While you type you still get the normal results.')), h('button', { class: 'toggle', role: 'switch', 'data-k': 'ask', 'aria-checked': String(!!me.ask), 'aria-label': 'Search with Gemini first', onclick: guard(async e => { const b = e.currentTarget; me = await call('updateProfile', me.id, { ask: !me.ask }); b.setAttribute('aria-checked', String(!!me.ask)); gem.refresh(); }) })), h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: guard(async () => { await call('removeAiKey'); gem.refresh(); ai = await call('reviewState', ''); aiOn = false; draw(); toast('Key removed'); }) }, 'Remove key'))]
          : [h('p', { class: 'note' }, 'Sums up what critics and viewers say about a title, without spoilers, and lets you search in your own words, such as “a cozy mystery in a small town”. It needs a key of your own. The key is encrypted and stays on this PC.'),
            h('div', { class: 'ai-way' }, h('h3', {}, 'Free, with Google Gemini'), h('ol', {}, h('li', {}, 'Press the button and sign in with your Google account. You have to be 18 or older.'), h('li', {}, 'Choose Create API key, then copy it.'), h('li', {}, 'Paste it below and press Save key.')), h('p', { class: 'note' }, 'It costs nothing and needs no card. It reads what Wikipedia says about the reviews, so small titles may have nothing yet. With a free key, Google may use what is sent to improve its products. Couchside sends only the title and those public texts, nothing about you.'), h('div', { class: 'actions' }, open('Get a free Gemini key', 'https://aistudio.google.com/apikey', true))),
            h('form', { onsubmit: async e => { e.preventDefault(); const b = e.submitter; if (b) b.disabled = true; aiErr.textContent = ''; try { await call('saveAiKey', key.value); ai = await call('reviewState', ''); aiOn = true; gem.refresh(); toast('Gemini is on'); draw(); } catch (x) { aiErr.textContent = x.message; } finally { if (b) b.disabled = false; } } }, key, aiErr, h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Save key')))]);
      })(),
      phone ? h('section', {}, h('h2', {}, 'Your PC'), h('p', { class: 'note' }, pcLinked ? 'This phone is connected to your PC. Everything stays the same on both while they are on the same Wi-Fi.' : 'Connect to Couchside on your PC to use this phone as its remote and keep everything the same on both.'), h('div', { class: 'actions' }, h('button', { class: 'btn main', onclick: () => openRemote(listeners) }, pcLinked ? 'Open the remote' : 'Connect to my PC'), pcLinked && h('button', { class: 'btn', onclick: guard(async () => { await call('pcSync'); toast('Everything is up to date'); }) }, 'Sync now'))) : PHONES ? phoneSection({ modal, confirmBox, listeners }) : '', phone ? '' : browserSection({ modal, confirmBox, listeners, guide: openFirefoxGuide, start: startFirefox, name: me.name }),
      ...phone ? [] : me.kid ? [h('section', { 'data-g': 'controls' }, h('h2', {}, 'Xbox controller'), padPicture())] : controlsSections({ full: { on: () => !!me.padFull, set: async v => { me = await call('updateProfile', me.id, { padFull: v }); } },  modal, picture: padPicture }),
      ...phone || me.kid ? [] : entrySections(modal, confirmBox),
      devSection(),
      h('section', {}, h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => whoPage(true) }, 'Edit profiles'), h('button', { class: 'btn quiet', onclick: () => call('quit') }, 'Quit Couchside')), h('div', { class: 'actions' }, h('button', { class: 'btn quiet', id: 'version', title: 'See what changed in every version', onclick: () => showVersions(version) }, `Couchside version ${version}`), h('button', { class: 'btn quiet', onclick: guard(async () => { await lookForUpdate() ? updateForm() : toast('You have the newest version'); }) }, 'Check for updates'), !phone && !me.kid && h('button', { class: 'btn quiet', id: 'version-back', onclick: guard(goBackForm) }, 'Go back a version')), h('p', { class: 'note' }, phone ? 'Couchside for Android' : 'Ads are blocked by uBlock Origin 1.78.2 by Raymond Hill and contributors, used under the GPLv3 license. Skip times come from SkipDB (skipdb.tv), IntroDB (introdb.app) and SponsorBlock (sponsor.ajay.app), made by their contributors. YouTube like ratings come from Return YouTube Dislike (returnyoutubedislike.com). Show premieres in the calendar come from TVmaze (tvmaze.com, CC BY-SA 4.0). Filler episodes come from MyAnimeList viewers, through Tenrai (tenrai.org). Movie dates, sequels and where stories take place are looked up in Wikidata by IMDb title number. Poster lettering uses fonts under the SIL Open Font License.')));
    fold(wrap); main.scrollTop = at;
  };
  draw();
}
whoPage();

// Developer build: only in the first profile
function devSection() {
  const box = h('section', { id: 'dev-settings' }); box.hidden = true;
  call('devState').then(s => { if (!s.first) return; box.hidden = false; box.append(h('h2', {}, 'Developer'), h('p', { class: 'note' }, `Couchside Dev ${s.version}. Only you see this part.`), h('ul', { class: 'note' }, s.came && h('li', {}, `Brought over from the normal Couchside on ${new Date(s.came.at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}: ${s.came.profiles} profiles, ${s.came.addons} add-ons, and ${s.came.episodes} episodes that were only here`), h('li', {}, `Saved data: ${s.files.map(f => `${f.name} (${Math.ceil(f.size / 1024)} KB)`).join(', ')}`)), h('div', { class: 'actions' }, h('button', { class: 'btn quiet', onclick: () => call('devFolder') }, 'Open the data folder'))); }, () => { });
  return box;
}
