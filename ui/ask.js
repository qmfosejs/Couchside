// The small G beside a search field: search with Gemini, in your own words. It only asks when pressed, or with Enter when that is how this profile searches.
import { h, call, toast } from './lib.js';
let x = null, state = { ready: false, free: false }, known = false;
// x: { me(), phone, modal, setting(sel) }
export function setup(o) { x = o; }
const usable = () => !!x && !x.phone && !!x.me() && !x.me().kid;
const paint = b => { b.hidden = !usable() || !state.ready && !state.free; const on = askFirst(); b.classList.toggle('on', on); b.title = on ? 'Search with Gemini (Enter does this too)' : 'Search with Gemini, in your own words'; };
export const refresh = () => usable() ? call('reviewState', '').then(s => { state = s; known = true; document.querySelectorAll('.ask-g').forEach(paint); }).catch(() => { }) : Promise.resolve();
// Does Enter go to Gemini here?
export const askFirst = () => usable() && state.ready && !!x.me().ask;
function explain() {
  const close = x.modal(h('h2', {}, 'Search in your own words'), h('p', {}, 'Type things like “a cozy mystery set in a small town” or “that movie where the same day repeats”, and Google’s Gemini finds the titles.'), h('p', { class: 'note' }, 'It needs a free Gemini key from your own Google account. That takes a minute and no card. Google gets the words you search for, and may use them to improve its products. You have to be 18 or older.'),
    h('div', { class: 'actions' }, h('button', { class: 'btn main', 'data-first': '', onclick: () => { close(); x.setting('#ai-settings'); } }, 'Set it up'), h('button', { class: 'btn', onclick: () => close() }, 'Not now')));
}
export function askButton(input, run) {
  const b = h('button', { class: 'ask-g', type: 'button', 'aria-label': 'Search with Gemini', onclick: () => { const q = input.value.trim(); if (!state.ready) return explain(); if (!q) { toast('Type what you feel like, then press G'); return input.focus(); } run(q); } }, 'G'); paint(b); if (!known) refresh(); return b; // never left out because the answer came too late
}
// What stands above the answers
export const answerLine = (say, plain) => h('div', { class: 'ask-line' }, h('p', {}, say), h('small', {}, 'Found with Gemini, which can be wrong or miss new titles. ', plain && h('button', { class: 'ask-plain', type: 'button', onclick: plain }, 'Search the normal way')));
