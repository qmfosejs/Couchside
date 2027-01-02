// The row at the bottom that says what the buttons of the controller do on this very screen. It rests when nobody moves, and comes back at the first touch of a button or a stick.
import { h } from './lib.js';
import { card, find } from './pad.js';
import { padTouched, padElsewhere } from './input.js';
import { padFor } from './keys.js';
const REST = 5000, WORDS = { back10: 'Back 10 sec', ahead10: 'Ahead 10 sec', back60: 'Back 1 min', ahead60: 'Ahead 1 min', subs: 'Sound and subtitles', full: 'Full screen', next: 'Next episode', episodes: 'Episodes', versions: 'Other versions', mute: 'Sound off or on', skip: 'Skip intro', pip: 'Small window' };
const KEYS = [['LB', 'lb'], ['RB', 'rb'], ['LT', 'lt'], ['RT', 'rt'], ['X', 'x'], ['Y', 'search'], ['View', 'view'], ['Menu', 'start'], ['Press right stick', 'r3']], $ = s => document.querySelector(s), on = b => b?.classList.contains('on');
// Two buttons that do the same thing both ways share one place
const pair = (l, a, b, x, y, text) => { const i = l.findIndex(r => r[0] === a && r[1] === x), j = l.findIndex(r => r[0] === b && r[1] === y); if (i >= 0 && j >= 0) { l[i] = [`${a} ${b}`, text]; l.splice(j, 1); } };
function watching() {
  const l = []; for (const [k, a] of KEYS) { const t = WORDS[padFor('show', a)]; if (t) l.push([k, t]); }
  pair(l, 'LB', 'RB', WORDS.back10, WORDS.ahead10, '10 seconds'); pair(l, 'LT', 'RT', WORDS.back60, WORDS.ahead60, '1 minute'); return l;
}
const says = f => f?.matches?.('.c-act') ? f.textContent.trim() : f?.matches?.('input:not([type=range]),textarea') ? 'Type' : f?.matches?.('.poster,.art,.ep,[data-tab]') ? 'Open' : 'Choose';
function cards() {
  const c = card(), f = find(c); if (!f) return null;
  return [['A', 'Play'], f.x && ['X', on(f.x) ? 'Take off My list' : 'My list'], f.rt && ['RT', on(f.rt) ? 'Liked' : 'Like'], f.lt && ['LT', on(f.lt) ? 'Disliked' : c.hideIt ? 'Dislike. Hold: whole channel' : 'Dislike'], f.view && ['View', f.view.textContent === 'All episodes' ? 'All episodes' : /^Following/.test(f.view.textContent) ? 'Unfollow' : 'Follow'], f.r3 && ['Press right stick', 'Remove']];
}
// → [where, what the buttons do there], or null where nothing should lie on top
function now() {
  const b = document.body, f = document.activeElement; if ($('.osk,.time-up')) return null; // the keyboard has a line of its own
  if (b.classList.contains('in-small')) return ['', [['A', 'Pause or play'], ['◀ ▶', '10 seconds'], ['Y', 'Make it large'], ['X', 'Close the video'], ['B', 'Back to the page']]];
  if ($('.modal')) return ['', [['A', says(f)], ['B', 'Close']]];
  const player = $('.player'); if (player && !b.classList.contains('docked')) {
    if (player.classList.contains('idle')) return null; if ($('.player .subs,.eplist:not([hidden])')) return ['high', [['A', 'Choose'], ['B', 'Close']]];
    return ['high', [['A', f?.closest?.('.controls,.skips') && !f.matches('.play,[data-first]') ? 'Choose' : 'Pause or play'], ...watching(), ['B', 'Back']]];
  }
  const yt = $('.ytbar'); if (yt) {
    const side = yt.querySelector('.side'); if (side?.contains(f)) return ['side', [['A', says(f)], ['LB RB', 'Other tab'], ['Right stick', 'Scroll'], ['X', 'Hide'], ['B', 'To the video']]];
    const tv = yt.querySelector('.yt-tv'); return tv && !tv.hidden ? ['', [['A', 'Choose'], ['X', 'Pause or play'], ['LB RB', '10 seconds'], ['B', 'Back']]] : null; // over a video the video's own page shows them
  }
  if ($('.room')) return ['', [['A', 'Choose'], ['LB RB', 'Song before or next'], ['B', 'Close']]];
  if ($('.dock')?.contains(f)) return ['', [['A', says(f)], ['B', 'Close']]];
  if ($('.who')) return ['', [['A', 'Choose']]]; if (!$('.top')) return ['', [['A', 'Choose'], ['B', 'Back']]];
  if ($('.deck')?.contains(f)) return ['', [['A', 'Choose'], ['Press left stick', 'Back to the page']]];
  const sheet = $('.sheet'), c = cards(); return ['', c ? [...c, ['B', 'Back']] : [['A', says(f)], ['B', 'Back'], ['Y', 'Search'], ...sheet ? [] : [['LB RB', 'Tabs'], ['Menu', 'Settings']]]];
}
let bar = null; const real = () => [...navigator.getGamepads()].some(Boolean);
export function hints() {
  const quiet = performance.now() - padTouched() > REST, got = !quiet && !padElsewhere() && document.body.classList.contains('pad') && real() ? now() : null;
  if (!got) { if (bar && !bar.classList.contains('rest')) bar.classList.add('rest'); document.body.classList.remove('has-hints'); return; }
  const [where, all] = got, l = all.filter(Boolean); bar ||= document.body.appendChild(h('div', { class: 'pad-hints rest', 'aria-hidden': 'true' })); if (!bar.isConnected) document.body.append(bar);
  const k = where + '|' + l.join(); if (bar.dataset.k !== k) { bar.dataset.k = k; bar.replaceChildren(...l.map(([k, t]) => h('span', {}, h('b', { class: k.length === 1 ? `k${k}` : '' }, k), t))); }
  // In the player at the top, clear of the subtitles; inside the sidebar; or at the bottom of the page, above the music player
  let x = innerWidth / 2, up = 16, top = null, wide = innerWidth * .94; if (where === 'side') { const r = $('.ytbar .side').getBoundingClientRect(); x = (r.left + r.right) / 2; wide = r.width - 20; } else if (where === 'high') top = Math.max(20, $('.player header')?.getBoundingClientRect().bottom || 0) + 6; else { const low = $('.deck:not([hidden])'), r = low?.getBoundingClientRect(); if (r?.height && getComputedStyle(low).visibility !== 'hidden' && r.top > innerHeight / 2) up = innerHeight - r.top + 10; }
  bar.style.left = x + 'px'; bar.style.bottom = top === null ? up + 'px' : 'auto'; bar.style.top = top === null ? 'auto' : top + 'px'; bar.style.maxWidth = wide + 'px'; bar.classList.toggle('in-side', where === 'side'); bar.classList.remove('rest'); document.body.classList.add('has-hints');
}
document.addEventListener('focusin', () => hints()); setInterval(hints, 150);
