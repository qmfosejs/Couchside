// The calendar page: what comes out when, with a reminder button on everything.
import { h, icon, call, toast } from './lib.js';
import { posterArt } from './themes.js';
// “January 19”, “January 2027” or “early 2027”, with where it was found when that is not one of the usual lists
export const whenLine = n => n.day ? `${n.text}, ${shortDay(n.day)}${n.from ? `, according to ${n.from}` : ''}` : n.about ? `${n.text}, expected ${/^\d/.test(n.about) ? 'in ' : ''}${n.about}${n.from ? `, according to ${n.from}` : ''}` : 'No date announced yet';
const date = d => { const [y, m, x] = d.split('-').map(Number); return new Date(y, m - 1, x, 12); }, key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const longDay = (d, today = key(new Date())) => { const n = Math.round((date(d) - date(today)) / 864e5); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : date(d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }); };
export const shortDay = d => { const today = key(new Date()), n = Math.round((date(d) - date(today)) / 864e5); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : date(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(d.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) }); };

let on = new Set(), listed = new Set();
export const isListed = ref => on.has(ref) || listed.has(ref);
export async function loadReminders() { on = new Set(await call('reminders').catch(() => [])); }
const slim = ({ ref, type, name, imdb, ids, sources, poster, background, genres, year }) => ({ ref, type, name, imdb, ids, sources, poster, background, genres, year: parseInt(year) || null });
// events: what is known to be coming, or null to have Couchside look it up
export function remindButton(item, events, changed) {
  const b = h('button', { class: 'btn remind', onclick: async () => {
    b.disabled = true; try { const now = await call('remind', slim(item), !on.has(item.ref), events); now ? on.add(item.ref) : on.delete(item.ref); document.querySelectorAll('.remind').forEach(x => x.draw?.()); toast(now ? `You’ll get a notification when ${item.name} comes out` : `Reminder off for ${item.name}`); changed?.(); } catch (e) { toast(e.message); } finally { b.disabled = false; b.focus({ preventScroll: true }); }
  } });
  b.draw = () => { const is = on.has(item.ref); b.classList.toggle('on', is); b.setAttribute('aria-pressed', String(is)); b.replaceChildren(icon(is ? 'check' : 'bell'), is ? 'Reminder on' : 'Remind me'); }; b.draw(); return b;
}

const SHOW = [['all', 'Everything'], ['mine', 'My shows and movies'], ['shows', 'Shows'], ['movies', 'Movies']];
let filter = 'all';
export function calendarPage({ main, open, alive, changed, searchBar }) {
  const all = h('div'), found = h('div', { class: 'cal-found', 'aria-live': 'polite' }), later = h('section', { class: 'cal-later' });
  const card = (n, tail) => h('div', { class: 'drop' }, h('button', { class: 'drop-pic', 'aria-label': n.item.name, onclick: () => open(n.item) }, posterArt(n.item)), h('div', {}, h('b', {}, n.item.name), h('span', {}, whenLine(n)), remindButton(n.item, n.day ? [{ day: n.day, at: n.at || null, text: n.text }] : null, changed)));
  async function find(q, fresh) {
    all.style.display = q ? 'none' : ''; if (!q) return found.replaceChildren(); found.replaceChildren(h('div', { class: 'wait' }, h('div', { class: 'spin small' }), h('p', {}, 'Searching, and looking up release dates.')));
    let l; try { l = await call('upcoming', q); } catch (e) { l = null; } if (!fresh()) return;
    found.replaceChildren(l?.length ? h('div', { class: 'drops' }, l.map(n => card(n))) : h('p', { class: 'note' }, l ? `Nothing upcoming matches “${q}”. Shows that have ended and movies that are already out are not listed here.` : 'The search is not answering right now. Try again in a minute.'));
  }
  const title = h('h2', { class: 'cal-month' }), grid = h('div', { class: 'cal-grid' }), side = h('section', { class: 'cal-day', 'aria-live': 'polite' }), note = h('p', { class: 'note' });
  const prev = h('button', { class: 'icon', 'aria-label': 'Month before', onclick: () => move(-1) }, icon('back')), next = h('button', { class: 'icon', 'aria-label': 'Next month', onclick: () => move(1) }, icon('right'));
  const picks = h('div', { class: 'choices', role: 'group', 'aria-label': 'Show' }, SHOW.map(([k, l]) => h('button', { 'data-k': k, onclick: () => { filter = k; draw(true); } }, l)));
  main.append(h('div', { class: 'page', id: 'calendar-page' }, h('h1', {}, 'Coming up'), searchBar('Search upcoming shows and movies', find, false, null, null, 'all'), found, all));
  all.append(picks, h('div', { class: 'cal' }, h('div', { class: 'cal-main' }, h('header', {}, title, prev, next), grid), side), later, note);
  let data = null, month = null, day = null;
  const wanted = () => data.events.filter(e => filter === 'mine' ? e.yours || on.has(e.item.ref) : filter === 'shows' ? e.item.type !== 'movie' : filter === 'movies' ? e.item.type === 'movie' : true);
  // The month to open for the chosen day: this one as long as its five weeks reach that far
  const show = () => { const t = date(data.today), last = new Date(t.getFullYear(), t.getMonth(), t.getDate() - t.getDay() + 34, 12), x = date(day) <= last ? t : date(day); month = new Date(x.getFullYear(), x.getMonth(), 1, 12); };
  const move = n => { month = new Date(month.getFullYear(), month.getMonth() + n, 1, 12); const inIt = wanted().filter(e => e.day.slice(0, 7) === key(month).slice(0, 7)), now = data.today.slice(0, 7) === key(month).slice(0, 7); day = (now ? inIt.find(e => e.day >= data.today) : inIt[0])?.day || (now ? data.today : key(month)); draw(); };
  function pick(d) { day = d; for (const c of grid.querySelectorAll('[data-day]')) c.setAttribute('aria-pressed', String(c.dataset.day === d)); showDay(); }
  function showDay() {
    const list = wanted().filter(e => e.day === day);
    side.replaceChildren(h('h2', {}, longDay(day, data.today)), ...list.length ? list.map(e => h('div', { class: 'drop' }, h('button', { class: 'drop-pic', 'aria-label': e.item.name, onclick: () => open(e.item) }, posterArt(e.item)), h('div', {}, h('b', {}, e.item.name), h('span', {}, [e.text, e.on].filter(Boolean).join(', ')), remindButton(e.item, data.events.filter(x => x.item.ref === e.item.ref).map(({ day, at, text }) => ({ day, at, text })), changed)))) : [h('p', { class: 'note' }, filter === 'mine' ? 'Nothing from your shows and movies on this day.' : 'Nothing listed for this day.')]);
    side.scrollTop = 0;
  }
  function draw(jump) {
    for (const b of picks.children) b.setAttribute('aria-pressed', String(b.dataset.k === filter)); if (!data) return;
    const list = wanted(), by = new Map(); for (const e of list) (by.get(e.day) || by.set(e.day, []).get(e.day)).push(e);
    if (jump && !by.has(day)) { const n = list.find(e => e.day >= data.today); if (n) { day = n.day; show(); } }
    title.textContent = month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }); const m = key(month).slice(0, 7); prev.disabled = m <= data.today.slice(0, 7); next.disabled = m >= data.to.slice(0, 7);
    // This month starts at this week and runs on into the next, so there is always something ahead to see
    const current = m === data.today.slice(0, 7), days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate(), first = current ? Math.max(1, date(data.today).getDate() - date(data.today).getDay()) : 1, lead = new Date(month.getFullYear(), month.getMonth(), first, 12).getDay(), count = Math.max(days - first + 1, current ? 35 - lead : 0), end = new Date(month.getFullYear(), month.getMonth(), first + count - 1, 12);
    if (end.getMonth() !== month.getMonth()) title.textContent = `${month.toLocaleDateString('en-US', { month: 'long', ...(end.getFullYear() !== month.getFullYear() && { year: 'numeric' }) })} to ${end.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`;
    grid.replaceChildren(...['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => h('div', { class: 'cal-name' }, d)), ...Array.from({ length: count }, (_, i) => {
      const at = new Date(month.getFullYear(), month.getMonth(), first + i, 12), d = key(at), l = by.get(d) || [], cls = ['cal-cell', d === data.today && 'today', d < data.today && 'past', l.some(e => e.yours || on.has(e.item.ref)) && 'yours'].filter(Boolean).join(' ');
      return h('button', { class: cls, 'data-day': d, 'aria-pressed': String(d === day), 'aria-label': `${longDay(d, data.today)}, ${l.length ? `${l.length} ${l.length === 1 ? 'release' : 'releases'}` : 'nothing listed'}`, ...(i === 0 && { style: { 'grid-column-start': String(lead + 1) } }), onclick: () => pick(d) }, h('span', { class: 'num' }, i && at.getDate() === 1 ? at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : String(at.getDate())), l.length > 0 && h('span', { class: 'minis' }, l.slice(0, 2).map(e => posterArt(e.item))), l.length > 2 && h('span', { class: 'more' }, `+${l.length - 2}`));
    })); showDay();
  }
  const showLater = () => later.replaceChildren(...data?.waiting?.length ? [h('h2', {}, 'No exact day yet'), h('p', { class: 'note' }, 'From your shows, movies and reminders. They move onto the calendar once a day is announced.'), h('div', { class: 'drops' }, data.waiting.map(n => card(n)))] : []);
  draw(); grid.append(h('div', { class: 'cal-wait' }, h('div', { class: 'spin' }), h('p', { class: 'note' }, 'Getting release dates. The first time takes a few seconds.')));
  call('calendar').then(d => {
    listed = new Set(d.events.filter(e => e.day >= d.today).map(e => e.item.ref)); if (!alive()) return; data = d; const n = wanted().find(e => e.day >= d.today); day = n?.day || d.today; show(); draw();
    note.textContent = `${d.missing.length ? `The list of new ${d.missing.join(' and ')} is not answering right now, so only your own titles are shown for ${d.missing.length > 1 ? 'those' : 'that'}. ` : ''}Movies are listed by their first release, which is usually in theaters. Dates can change. Show premieres come from TVmaze (tvmaze.com, CC BY-SA 4.0) and movie dates from Wikidata. Where neither has a date, Wikipedia is checked.`; showLater(); changed?.();
    // The slower part: dates the usual lists do not have
    call('calendar', true).then(x => { if (!alive()) return; const was = data.events.length; data = x; listed = new Set(x.events.filter(e => e.day >= x.today).map(e => e.item.ref)); showLater(); if (x.events.length !== was && !side.contains(document.activeElement)) draw(); changed?.(); }, () => { });
  }).catch(e => { if (alive()) grid.replaceChildren(h('p', { class: 'note' }, e.message)); });
}
