// The time and the weather at the top of Home. A click opens the forecast right there
import { h, icon, call } from './lib.js';
import { words, onLive, degrees } from './live.js';
import { watchOutside } from './outside.js';
import { onAction } from './input.js';
const time = at => { const n = Number(at.slice(11, 13)); return `${n % 12 || 12} ${n < 12 ? 'AM' : 'PM'}`; };
const wet = n => h('span', { class: 'wet', title: 'Chance of rain or snow', 'aria-label': n === null ? '' : `${n}% chance of rain or snow` }, n ? `${n}%` : '');
export function weatherBox(settings) {
  let stop = null, gone = false, open = false, hourly = false, data = null, asked = 0, failed = '', pads = null;
  const now = h('button', { class: 'live-now', 'aria-expanded': 'false', onclick: () => words() || open ? toggle() : settings() }), more = h('div', { class: 'ahead', hidden: true }), box = h('div', { class: 'live-chip' }, now, more);
  const draw = () => {
    if (!box.isConnected && box.dataset.on) { if (!gone) { gone = true; off(); clearInterval(timer); stop?.(); shut(); } return; } box.dataset.on = '1'; const w = words();
    now.title = w ? 'See the forecast' : 'Set your town'; now.replaceChildren(h('b', { class: 'hour' }, new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })), h('span', { class: 'sky-line' }, ...w ? [h('b', {}, w.temp), h('span', {}, w.text), h('small', {}, w.town)] : [h('span', {}, 'Set your town')]));
    if (open && Date.now() - asked > 30 * 60e3) load();
  };
  async function load() { asked = Date.now(); try { data = await call('weatherAhead'); failed = data ? '' : 'Set your town to see the forecast.'; } catch { failed = data ? '' : 'The forecast could not load. Check your internet connection.'; asked = 0; } if (open) list(); }
  function days() {
    const low = Math.min(...data.days.map(d => d.low)), span = Math.max(1, Math.max(...data.days.map(d => d.high)) - low);
    return h('div', { class: 'days' }, data.days.map((d, i) => h('div', { class: 'day' }, h('span', { class: 'name' }, i ? new Date(d.day + 'T12:00Z').toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }) : 'Today'), h('span', { class: 'sky', title: d.text }, icon('sky-' + d.sky)), h('span', { class: 'say' }, d.text), wet(d.wet), h('span', { class: 'low' }, degrees(d.low)), h('i', { class: 'span', 'aria-hidden': 'true' }, h('i', { style: { left: `${(d.low - low) / span * 100}%`, right: `${100 - (d.high - low) / span * 100}%` } })), h('span', { class: 'high' }, degrees(d.high)))));
  }
  const hours = () => h('div', { class: 'hours' }, data.hours.map(x => h('div', { class: 'hr' }, h('span', { class: 'name' }, time(x.at)), h('span', { class: 'sky' }, icon('sky-' + x.sky)), h('span', { class: 'say' }, x.text), wet(x.wet), h('span', { class: 'high' }, degrees(x.temp)))));
  function list() {
    const had = more.contains(document.activeElement);
    more.replaceChildren(data ? hourly ? hours() : days() : failed ? h('p', { class: 'note' }, failed) : h('div', { class: 'spin small' }), h('div', { class: 'ahead-acts' }, data ? h('button', { class: 'btn small', onclick: () => { hourly = !hourly; list(); } }, hourly ? 'Next 5 days' : 'Next 12 hours') : failed && h('button', { class: 'btn small', onclick: () => { failed = ''; list(); load(); } }, 'Try again'), h('button', { class: 'btn quiet small', onclick: settings }, 'Change town')));
    if (had) more.querySelector('button')?.focus({ preventScroll: true });
  }
  const outside = e => { if (!box.contains(e.target)) shut(); }, key = e => { if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); shut(true); } };
  function shut(back) { if (!open) return; open = false; more.hidden = true; box.classList.remove('open'); now.setAttribute('aria-expanded', 'false'); removeEventListener('pointerdown', outside, true); removeEventListener('keydown', key, true); pads?.(); pads = null; if (back) now.focus({ preventScroll: true }); }
  function toggle() {
    if (open) return shut(true); open = true; hourly = false; more.hidden = false; box.classList.add('open'); now.setAttribute('aria-expanded', 'true'); list(); if (!data || Date.now() - asked > 30 * 60e3) load();
    addEventListener('pointerdown', outside, true); addEventListener('keydown', key, true); pads = onAction(a => { if (a !== 'back') return false; shut(true); return true; });
  }
  const off = onLive(draw), timer = setInterval(draw, 5000); watchOutside(draw).then(f => { gone ? f() : stop = f; }); queueMicrotask(draw); return box;
}
