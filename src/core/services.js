'use strict';
// Streaming services: what each one is showing, from the free "Streaming Catalogs" Stremio add-on (its lists come from JustWatch, in trending order).
const { getJson } = require('./addons');
const BASE = 'https://7a82163c306e-stremio-netflix-catalog-addon.baby-beamup.club';
// `from` is the country whose lineup the add-on lists, when that is not the United States
const SERVICES = [
  { id: 'nfx', name: 'Netflix', color: '#a80f16', from: 'UK' },
  { id: 'hbm', name: 'HBO Max', color: '#4a2fa8', from: 'Dutch', also: ['hbo', 'max', 'hbo go', 'hbo now'] },
  { id: 'dnp', name: 'Disney+', color: '#12408f', from: 'UK' },
  { id: 'amp', name: 'Prime Video', color: '#0a6c94', also: ['amazon', 'amazon prime', 'prime', 'amazon prime video', 'amazon video'] },
  { id: 'atp', name: 'Apple TV', color: '#4d4d57', from: 'UK', also: ['apple', 'apple tv plus'] },
  { id: 'hlu', name: 'Hulu', color: '#0b7346' },
  { id: 'pmp', name: 'Paramount+', color: '#0b52c4', also: ['cbs all access'] },
  { id: 'pcp', name: 'Peacock', color: '#7a5a06', also: ['peacock premium', 'nbc peacock'] },
  { id: 'cru', name: 'Crunchyroll', color: '#b04a08' },
  { id: 'stz', name: 'Starz', color: '#12616b' },
  { id: 'shd', name: 'Shudder', color: '#8f1d3f' },
  { id: 'bbo', name: 'BritBox', color: '#2a4a7a' },
  { id: 'act', name: 'Acorn TV', color: '#3f6b1f', also: ['acorn'] },
  { id: 'mbi', name: 'MUBI', color: '#5a4a3a', only: 'movie' },
];
const DEFAULTS = ['nfx', 'hbm', 'dnp', 'amp', 'atp', 'hlu', 'pmp', 'pcp'];
const IDS = SERVICES.map(s => s.id);
const DAY = 864e5;

// Sorts one service's lists into rows. Every row is complete; the page removes repeats when it shows them together.
function arrange(shows, movies, now = Date.now()) {
  const year = new Date(now).getFullYear(), all = [];
  for (let i = 0; i < Math.max(shows.length, movies.length); i++) all.push(...[shows[i], movies[i]].filter(Boolean));
  const out = x => { const t = Date.parse(x.released || ''); return Number.isFinite(t) ? t : null; };
  const soon = x => out(x) ? out(x) > now : x.entry.year > year;
  const ready = all.filter(x => !soon(x)), rows = [], add = (label, l) => { const items = [...new Set(l.map(x => x.entry))]; if (items.length) rows.push({ label, items }); };
  add('Trending shows', ready.filter(x => x.show)); add('Trending movies', ready.filter(x => !x.show));
  add('New releases', ready.filter(x => out(x) && now - out(x) < 365 * DAY).sort((a, b) => out(b) - out(a)));
  add('Top rated', ready.filter(x => Number(x.entry.rating) >= 7.8).sort((a, b) => b.entry.rating - a.entry.rating));
  const by = new Map(); for (const x of ready) for (const g of x.entry.genres || []) by.set(g, [...(by.get(g) || []), x]);
  for (const [g, l] of [...by].filter(([, l]) => l.length >= 6).sort((a, b) => b[1].length - a[1].length).slice(0, 8)) add(g, l);
  add('Coming soon', all.filter(soon).sort((a, b) => (out(a) || Infinity) - (out(b) || Infinity)));
  return rows;
}
async function catalog(id, index) {
  const s = SERVICES.find(x => x.id === id); if (!s) throw new Error('That streaming service is not available.');
  const get = async type => { const { metas } = await getJson(`${BASE}/catalog/${type}/${id}.json`, { ttl: 3600e3, timeout: 20000 }); return (metas || []).map(m => ({ entry: index.add({ ...m, type }, null), released: m.released, show: type === 'series' })).filter(x => x.entry); };
  const [shows, movies] = await Promise.allSettled([s.only === 'movie' ? [] : get('series'), get('movie')]);
  if (movies.status === 'rejected' && (shows.status === 'rejected' || s.only)) throw new Error('The list of what is on each service is not answering right now. Try again in a minute.');
  return { rows: arrange(shows.value || [], movies.value || []), partial: shows.status !== movies.status };
}
module.exports = { SERVICES, DEFAULTS, IDS, arrange, catalog };
