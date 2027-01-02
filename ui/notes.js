// The bell: reminders that came out, updates, and things worth setting up.
import { h, icon, call, toast } from './lib.js';
import { posterArt } from './themes.js';
import { shortDay } from './calendar.js';
const count = h('span', { class: 'count' });
export const bell = h('button', { class: 'icon bell', 'aria-label': 'Notifications', title: 'Notifications' }, icon('bell'), count);
let state = { out: [], soon: [], gone: [], history: false }, told = new Set(), ctx = null;
// ctx: { modal, details, updateForm, update(), guide(), offer(), goCalendar }
export function setup(c) { ctx = c; bell.onclick = open; }
const extra = () => {
  const gone = new Set(state.gone), u = ctx.update(), out = [];
  if (u && !gone.has(`update:${u.version}`)) out.push({ key: `update:${u.version}`, icon: 'fresh', title: `Couchside ${u.version} is ready`, text: 'Press to see what is new and update.', act: ctx.updateForm });
  if (ctx.offer() && !state.history && !gone.has('setup:firefox')) out.push({ key: 'setup:firefox', icon: 'clock', title: 'Bring in your YouTube history', text: 'Carry on videos you started on your phone or TV. We’ll walk you through it.', act: ctx.guide });
  if (ctx.cut?.() && !gone.has('cut:firefox')) out.push({ key: 'cut:firefox', icon: 'clock', title: 'Your YouTube history stopped coming in', text: 'Firefox is no longer connected to Couchside. Press to connect it again.', act: ctx.guide });
  out.push(...(ctx.more?.() || []).filter(n => !gone.has(n.key))); return out.map(n => ({ ...n, read: gone.has('read:' + n.key) }));
};
const draw = () => { const n = [...extra(), ...state.out, ...(state.videos || [])].filter(x => !x.read).length; count.textContent = n > 9 ? '9+' : n || ''; bell.classList.toggle('on', n > 0); bell.setAttribute('aria-label', n ? `Notifications, ${n} new` : 'Notifications'); };
const line = n => n.movie ? `Released ${shortDay(n.day)}. New movies are often only in theaters at first.` : `${n.text === 'New show' ? 'The new show is out' : n.text.replace(/ starts$/, ' is out')}, ${shortDay(n.day)}`;
export async function refresh() {
  const s = await call('notices').catch(() => null); if (!s || !ctx) return; const first = !told.size; state = s; draw();
  for (const n of s.out) { if (!first && !told.has(n.key) && !n.read) toast(`${n.item.name}: ${n.movie ? 'released' : 'out'} ${shortDay(n.day)}`); told.add(n.key); } for (const n of s.videos || []) { if (!first && !told.has(n.key) && !n.read) toast(`${n.video.channel} uploaded: ${n.video.title}`); told.add(n.key); } told.add('');
}
export function clear() { state = { out: [], soon: [], gone: [], history: false }; told = new Set(); draw(); }
function open() {
  const box = h('div', { class: 'notes' }), close = ctx.modal(h('h2', {}, 'Notifications'), box, h('div', { class: 'actions' }, h('button', { class: 'btn', 'data-first': '', onclick: () => { close(); ctx.goCalendar(); } }, icon('calendar'), 'Open calendar')));
  box.closest('.modal').classList.add('corner-box');
  const row = (n, pic, title, text, act) => { const el = h('div', { class: `notice${n.read ? '' : ' new'}` }, h('button', { class: 'notice-main', onclick: () => { close(); act(); } }, pic, h('div', {}, h('b', {}, title), h('span', {}, text))), h('button', { class: 'icon', 'aria-label': `Dismiss ${title}`, title: 'Dismiss', onclick: async () => { await call('dismissAlert', n.key); await refresh(); paint(); } }, icon('x'))); return el; };
  const paint = () => {
    const more = extra(), soon = state.soon.filter(s => s.next).slice(0, 6);
    box.replaceChildren(...more.map(n => row(n, h('span', { class: 'notice-pic' }, icon(n.icon)), n.title, n.text, n.act)), ...state.out.map(n => row(n, posterArt(n.item), n.item.name, line(n), () => ctx.details(n.item))),
      ...(state.videos || []).slice(0, 15).map(n => row(n, h('span', { class: 'art wide-pic' }, h('img', { src: n.video.thumb, alt: '', loading: 'lazy' })), n.video.title, `New from ${n.video.channel}`, () => ctx.watch(n.video))),
      more.length || state.out.length || state.videos?.length ? '' : h('p', { class: 'note' }, soon.length ? 'Nothing new yet.' : 'Nothing new. Open the calendar and press “Remind me” on a show or movie, and it shows up here when it comes out.'),
      ...soon.length ? [h('h3', {}, 'Your reminders'), ...soon.map(s => h('button', { class: 'notice-soon', onclick: () => { close(); ctx.details(s.item); } }, h('b', {}, s.item.name), h('span', {}, `${s.next.text}, ${shortDay(s.next.day)}`)))] : []);
  };
  paint(); const keys = [...extra(), ...state.out, ...(state.videos || [])].filter(n => !n.read).map(n => n.key); if (keys.length) call('noticesRead', keys).then(refresh).catch(() => { });
}
