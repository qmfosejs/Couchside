// The episode list inside the player: every season, what was watched, and where you are now.
import { h, icon, art } from './lib.js';
const bar = p => h('div', { class: 'bar' }, h('i', { style: { width: p + '%' } }));
export function episodePanel({ episodes, current, progress, onPick, onClose }) {
  const seasons = [...new Set(episodes.map(e => e.season))].sort((a, b) => (a || 999) - (b || 999)), list = h('div', { class: 'eplist-items' });
  const tabs = h('div', { class: 'seasons', role: 'group', 'aria-label': 'Seasons' }, seasons.map(s => h('button', { 'data-s': String(s), onclick: () => show(s) }, s ? `Season ${s}` : 'Specials')));
  const show = s => {
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.s === String(s)));
    list.replaceChildren(...episodes.filter(e => e.season === s).map(e => {
      const now = e.id === current, p = progress[e.id], part = p?.duration ? p.time / p.duration : 0, done = part > 0.9, soon = e.released && new Date(e.released) > new Date();
      const pic = art(e.thumb, String(e.episode)); if (part > 0.02) pic.append(bar(done ? 100 : part * 100));
      return h('button', { class: `eplist-item${now ? ' now' : ''}`, disabled: soon, 'aria-current': now ? 'true' : null, onclick: () => now ? onClose() : onPick(e, part > 0.02 && !done ? p.time : 0) }, pic,
        h('div', {}, h('b', {}, `${e.episode}. ${e.name || 'Episode ' + e.episode}`), h('span', { class: now ? 'here' : '' }, now ? 'Playing now' : soon ? `Out ${new Date(e.released).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : done ? [icon('check'), 'Watched'] : part > 0.02 ? 'Started' : 'Not watched')));
    }));
    (list.querySelector('.now') || list.firstChild)?.scrollIntoView({ block: 'center' });
  };
  const el = h('aside', { class: 'eplist', role: 'dialog', 'aria-label': 'Episodes' }, h('header', {}, h('h2', {}, 'Episodes'), h('button', { class: 'icon', 'aria-label': 'Close episodes', onclick: onClose }, icon('x'))), seasons.length > 1 && tabs, list);
  return { el, ready: () => { show(episodes.find(e => e.id === current)?.season ?? seasons[0]); (el.querySelector('.now') || el.querySelector('.eplist-item'))?.focus({ preventScroll: true }); } };
}
