// Star ratings under posters and videos. Each one loads only when its card comes into view.
import { h, call } from './lib.js';
const jobs = new WeakMap();
const seen = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) { seen.unobserve(e.target); jobs.get(e.target)?.(); } }, { rootMargin: '150px' });
const later = (slot, job) => { jobs.set(slot, job); seen.observe(slot); return slot; };
const fill = (slot, pct, text, tip) => { slot.title = tip; slot.replaceChildren(h('i', { class: 'stars', role: 'img', 'aria-label': tip, style: { '--p': `${pct}%` } }), h('em', { 'aria-hidden': 'true' }, text)); };

export function titleStars(item) {
  const slot = h('span', { class: 'rate' }), put = r => { r = Number(r); if (r > 0 && r <= 10) fill(slot, r * 10, r.toFixed(1), `IMDb rating ${r.toFixed(1)} out of 10`); };
  if (Number(item.rating) > 0) { put(item.rating); return slot; }
  return later(slot, () => call('titleRating', item).then(put).catch(() => { }));
}
export function videoStars(id) {
  const slot = h('span', { class: 'rate votes' });
  return later(slot, () => call('youtubeVotes', id).then(p => { if (p !== null) fill(slot, p, `${p}% liked`, `About ${p}% of votes are likes, estimated by Return YouTube Dislike`); }).catch(() => { }));
}
