// Problem reports: the question asked once, the switch in Settings, and the list for the person who looks after Couchside.
import { h, call, toast } from './lib.js';
// Mistakes in the pages themselves are written down by the app, which takes everything private out
let told = 0; const tell = (error, message, where) => { if (told++ > 30) return; try { call('problem', { where, name: String(error?.name || 'Error').slice(0, 60), message: String(error?.message || message || '').slice(0, 2000), stack: String(error?.stack || '').slice(0, 8000) }).catch(() => { }); } catch { /* nothing to tell it to */ } };
export function watch(where = 'page') {
  addEventListener('error', e => { if (e.error || e.message) tell(e.error, e.message, where); });
  addEventListener('unhandledrejection', e => { if (e.reason instanceof Error && /^(Type|Reference|Range|Syntax)Error$/.test(e.reason.name)) tell(e.reason, '', where); });
}
const WHERE = { main: 'Couchside itself', page: 'The pages', player: 'The player', video: 'A video', process: 'A part that stopped', request: 'Something you pressed' }, when = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const what = x => h('details', { class: 'problem' }, h('summary', {}, h('b', {}, x.text || x.kind), h('small', {}, `${WHERE[x.where] || ''}, ${x.n === 1 ? 'once' : `${x.n} times`}, last on ${when(x.last)}`)), h('pre', {}, [`${x.kind}${x.action ? ` in ${x.action}` : ''}`, x.text, ...x.at, `Couchside ${x.app}, ${x.system}`].join('\n')));
const PLAIN = 'When something in Couchside breaks, a short note goes to the person who makes it, so it can be fixed without you having to say anything. It holds the error, Couchside’s version and your Windows version. It never holds your name, what you watch, your links or your messages, and only the maker can open it.';
export function reportSection() {
  const sec = h('section', { id: 'report-settings' }), go = f => async () => { try { draw(await f()); } catch (e) { toast(e.message); } };
  const draw = s => sec.replaceChildren(h('h2', {}, 'Problem reports'), h('p', { class: 'note' }, s.own ? 'Reports from your friends’ PCs come to this one, together with the problems Couchside noticed here.' : PLAIN),
    ...s.own ? [] : [h('div', { class: 'choices', role: 'group', 'aria-label': 'Problem reports' }, [[true, 'Send them'], [false, 'Don’t send']].map(([v, l]) => h('button', { 'aria-pressed': String(s.on === v), onclick: go(() => call('reportsOn', v)) }, l)))],
    ...s.own ? [s.got.length ? h('div', { class: 'problems' }, s.got.slice(0, 40).map(x => { const el = what(x); if (x.fixed) el.classList.add('fixed'); el.querySelector('small').textContent += `, ${x.pcs === 1 ? '1 PC' : `${x.pcs} PCs`}, version ${x.app}${x.fixed ? ', fixed' : ''}`; el.append(h('button', { class: 'btn quiet', onclick: go(() => call('reportsFixed', x.id, !x.fixed)) }, x.fixed ? 'Not fixed after all' : 'Mark as fixed')); return el; })) : h('p', { class: 'good' }, 'No problems so far.'), h('p', { class: 'note' }, 'The same list is kept in the Claude Progress folder in your Downloads.'), h('div', { class: 'actions' }, h('button', { class: 'btn quiet', onclick: go(() => call('reportsOwn', false)) }, 'Stop collecting here'))]
      : s.mine.length ? [h('details', { class: 'problem' }, h('summary', {}, h('b', {}, s.mine.length === 1 ? 'See the note Couchside wrote' : `See the ${s.mine.length} notes Couchside wrote`)), ...s.mine.map(what), h('button', { class: 'btn quiet', onclick: go(() => call('reportsClear')) }, 'Delete them'))] : [],
    ...!s.own && !s.ready ? [h('div', { class: 'actions' }, h('button', { class: 'btn quiet', onclick: go(() => call('reportsOwn', true)) }, 'I make Couchside: collect reports on this PC'))] : []);
  call('reportsState').then(s => { draw(s); if (s.fresh) call('reportsSeen').catch(() => { }); }, () => sec.remove()); return sec;
}
// Asked once on each PC, by a grown-up's profile, and only when there is somewhere to send them
export async function askOnce(modal) {
  const s = await call('reportsState').catch(() => null); if (!s || s.own || !s.ready || s.on !== null || document.querySelector('.modal,.sheet')) return;
  const close = modal(h('h2', {}, 'Help fix problems?'), h('p', {}, PLAIN), h('p', { class: 'note' }, 'You can change this any time, under Help in Settings.'), h('div', { class: 'actions' }, h('button', { class: 'btn main', 'data-first': '', onclick: () => { close(); call('reportsOn', true).catch(() => { }); toast('Thank you'); } }, 'Send reports'), h('button', { class: 'btn', onclick: () => { close(); call('reportsOn', false).catch(() => { }); } }, 'No thanks')));
}
