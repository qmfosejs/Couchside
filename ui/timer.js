// The stop timer: when it runs out, everything stops and Couchside sends you outside.
import { h, icon, call, toast } from './lib.js';
let until = 0;
const left = () => Math.max(0, Math.ceil((until - Date.now()) / 60e3)), short = m => m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`;
export const long = m => m < 60 ? `${m} minutes` : `${m / 60} ${m === 60 ? 'hour' : 'hours'}`;
export const button = h('button', { class: 'icon stop-timer', 'aria-label': 'Stop timer', title: 'Stop timer' });
const draw = () => { const on = until > Date.now(); button.classList.toggle('on', on); button.replaceChildren(icon('timer'), ...on ? [h('span', {}, short(left()))] : []); button.title = on ? `Stops in ${short(left())}` : 'Stop timer'; };
export function setUntil(t) { until = t || 0; draw(); }
setInterval(draw, 5000); draw();
export function openTimer(modal) {
  const set = async m => { try { await call('setStopTimer', m); close(); toast(m ? `Couchside will stop in ${long(m)}` : 'Stop timer is off'); } catch (e) { err.textContent = e.message; } };
  const own = h('input', { class: 'field', type: 'text', inputmode: 'numeric', placeholder: 'Minutes', 'aria-label': 'Minutes', maxlength: '3' }), err = h('p', { class: 'err' });
  const close = modal(h('h2', {}, 'Stop timer'), h('p', { class: 'note' }, until > Date.now() ? `Everything stops in ${short(left())}. Pick a new time or turn it off.` : 'When time is up, whatever is playing stops and your place is saved.'),
    h('div', { class: 'choices times' }, [15, 30, 45, 60, 90, 120].map((m, i) => h('button', { ...(i === 1 && { 'data-first': '' }), onclick: () => set(m) }, m < 60 ? `${m} min` : m === 90 ? '1.5 hours' : long(m)))),
    h('form', { class: 'own', onsubmit: e => { e.preventDefault(); const m = Number(own.value); if (!(m >= 1 && m <= 720)) err.textContent = 'Type a number of minutes from 1 to 720.'; else set(m); } }, own, h('button', { class: 'btn' }, 'Start')), err,
    h('div', { class: 'actions' }, until > Date.now() && h('button', { class: 'btn main', onclick: () => set(0) }, 'Turn off timer'), h('button', { class: 'btn', onclick: () => close() }, 'Cancel')));
}
export function touchGrass(modal) {
  let n = 11; const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const blades = Array.from({ length: 110 }, (_, i) => { const x = i * 14 - 20 + rnd() * 10, t = 70 + rnd() * 130, b = rnd() * 50 - 25; return `<path class="g${i % 3}" style="--d:${(-rnd() * 4).toFixed(2)}s" d="M${x.toFixed(0)} 240Q${(x + 3).toFixed(0)} ${(240 - t * 0.6).toFixed(0)} ${(x + b).toFixed(0)} ${(240 - t).toFixed(0)}Q${(x + 13).toFixed(0)} ${(240 - t * 0.5).toFixed(0)} ${(x + 13).toFixed(0)} 240z"/>`; }).join('');
  const art = h('div', { class: 'lawn', 'aria-hidden': 'true' }); art.innerHTML = `<svg viewBox="0 0 1500 240" preserveAspectRatio="xMidYMax slice">${blades}</svg>`;
  const close = modal(h('h1', {}, 'Go touch grass'), h('p', {}, 'Your timer is up. Your place is saved for later.'), h('div', { class: 'actions' }, h('button', { class: 'btn main', 'data-first': '', onclick: () => close() }, 'Okay')));
  const box = [...document.querySelectorAll('.modal')].at(-1); box.classList.add('grass'); box.append(art);
}
