// Decides the order of search results. Everything the add-ons found is always shown somewhere; a clever guess may only add to it.
export const plain = x => String(x || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/^(the|a|an) (?=\S)/, '').replace(/[^\p{L}\p{N}]+/gu, '');
const spaced = x => ` ${String(x || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
// The exact title, then titles with it as a word of their own, then the rest. What has no picture and no rating is hardly known by anybody, and gives way to what is
const place = (q, i) => { const n = plain(i.name), want = plain(q), known = i.poster || i.rating, whole = n === want ? 0 : spaced(i.name).includes(spaced(q)) ? 1 : 3; return known ? whole + (whole === 1 && !i.rating ? .5 : 0) : whole === 0 ? 2 : whole + 1; };
// idea: undefined while still being worked out, null when there is none, or { label, items }
export function order(q, titles, idea) {
  const want = plain(q), near = i => { const n = plain(i.name); return !!want && (n.startsWith(want) || want.length > 4 && n.includes(want) || want.length > 2 && spaced(i.name).includes(spaced(q))); }, story = 'Matches in the story or cast';
  const close = titles.filter(near), other = titles.filter(i => !near(i)), rows = [], used = new Set(), take = (label, l) => { const items = l.filter(i => !used.has(i.ref) && used.add(i.ref)); if (items.length) rows.push({ label, items }); };
  const best = l => l.map((i, k) => ({ i, k, p: place(q, i) })).sort((a, b) => a.p - b.p || a.k - b.k).map(x => x.i);
  if (!idea || idea.label === story) { take('Shows and movies', [...best([...close, ...(idea ? idea.items.filter(near) : [])]), ...other]); if (idea) take(idea.label, idea.items); return rows; }
  take('Shows and movies', best(close)); take(idea.label, idea.items); take('More matches by name', other); return rows;
}
