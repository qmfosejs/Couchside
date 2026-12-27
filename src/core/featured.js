'use strict';
// The titles in the big spot on Home: five a day, from friends, from what is new, and from what this profile likes.
const DAY = 24 * 3600e3, MANY = 5;
// from: { friends: [{ id, item, by }], fresh: [{ item, why }], picks: [{ item, why }], page: [{ item, why }] }
// not(ref) says whether a title is out: disliked, watched, or already on the list
function choose(old, from, { now = Date.now(), not = () => false, rnd = Math.random } = {}) {
  const stale = !old || now - old.at > DAY || now < old.at, seen = old?.seen || [], used = new Set(), items = [], ok = r => r && !used.has(r) && !not(r); let turn = [];
  const take = (l, most, tag) => { for (const x of l) { if (items.length >= MANY || most <= 0) break; if (!ok(x.item?.ref)) continue; used.add(x.item.ref); items.push({ item: x.item, why: x.why || null, by: x.by || null, tag }); most--; } }, mixed = l => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }, unseen = l => l.filter(x => !seen.includes(x.item?.ref));
  // What friends send comes first, also in the middle of the day, and stays up for a few days
  take(from.friends, 2, 'friend'); if (!stale) take(old.items.filter(x => x.tag !== 'friend'), MANY);
  if (items.length < MANY) { take(unseen(from.fresh), 2, 'fresh'); const rows = new Map(); for (const x of mixed(unseen(from.picks))) (rows.get(x.why) || rows.set(x.why, []).get(x.why)).push(x); for (let i = 0; i < MANY; i++) for (const l of rows.values()) if (l[i]) turn.push(l[i]); take(turn, MANY, 'pick'); take(mixed(unseen(from.page)), MANY, 'page'); take(mixed([...from.picks, ...from.page]), MANY, 'page'); }
  const list = stale ? items.filter(x => x.tag === 'friend').concat(mixed(items.filter(x => x.tag !== 'friend'))) : items;
  return { at: stale ? now : old.at, items: list, seen: [...new Set([...list.map(x => x.item.ref), ...seen])].slice(0, 300) };
}
module.exports = { choose, DAY, MANY };
