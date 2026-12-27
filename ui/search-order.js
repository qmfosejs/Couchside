// Decides the order of search results. Everything the add-ons found is always shown somewhere; a clever guess may only add to it.
export const plain = x => String(x || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/^(the|a|an) (?=\S)/, '').replace(/[^\p{L}\p{N}]+/gu, '');
// idea: undefined while still being worked out, null when there is none, or { label, items }
export function order(q, titles, idea) {
  const want = plain(q), near = i => { const n = plain(i.name); return !!want && (n.startsWith(want) || want.length > 4 && n.includes(want)); }, story = 'Matches in the story or cast';
  const close = titles.filter(near), other = titles.filter(i => !near(i)), rows = [], used = new Set(), take = (label, l) => { const items = l.filter(i => !used.has(i.ref) && used.add(i.ref)); if (items.length) rows.push({ label, items }); };
  if (!idea || idea.label === story) { take('Shows and movies', [...close, ...other]); if (idea) take(idea.label, idea.items); return rows; }
  take('Shows and movies', close); take(idea.label, idea.items); take('More matches by name', other); return rows;
}
