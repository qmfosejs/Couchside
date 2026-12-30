const test = require('node:test'), assert = require('node:assert/strict'), { mark, checker, numbersOf, keyOf, packOf } = require('../src/core/episode'), { describe, rank } = require('../src/core/streams');
// Naruto as Cinemeta splits it: 35 episodes, then 48
const T = { '2:14': "Lee's Hidden Strength: Forbidden Secret Jutsu!", '2:15': 'The Fifth Gate: A Splendid Ninja is Born', '2:16': 'A Shadow in the Darkness: Danger Approaches Sasuke', '2:17': "Ebisu Returns: Naruto's Toughest Training Yet!", '2:18': 'Long Time No See: Jiraiya Returns!', '2:8': 'Hinata vs. Neji!' , '1:17': 'White Past: Hidden Ambition' };
const videos = [...Array(35)].map((_, i) => ({ season: 1, episode: i + 1, name: T[`1:${i + 1}`] || `Episode ${i + 1}` })).concat([...Array(48)].map((_, i) => ({ season: 2, episode: i + 1, name: T[`2:${i + 1}`] || `Episode ${i + 1}` })), [{ season: 0, episode: 1, name: 'Find the Four-Leaf Red Clover' }]);
const want = { show: 'Naruto', season: 2, episode: 17, videos, anime: true }, ep = (file, w = want) => checker(w).check({ file }).ep, S = (file, o = {}) => describe({ name: 'Torrentio\n1080p', title: `${file}\n👤 ${o.seeds ?? 90}`, infoHash: (o.h || 'a').repeat(40), fileIdx: o.idx ?? 3, ...(o.hint !== false && { behaviorHints: { filename: file } }) }, 'T');
test('knows an episode by its title and by its number from the first one', () => {
  for (const f of ["Naruto - 052 - Ebisu Returns - Naruto's Toughest Training Yet!.mkv", 'Naruto S02E17 Ebisu Returns Narutos Toughest Training Yet 1080p.mkv', '[DB] Naruto - 052 [Dual Audio 10bit x265][1A2B3C4D].mkv', 'Naruto_Ep_052.avi', 'Naruto.E52.1080p.WEB-DL.AAC2.0.x264.mkv', 'Naruto S01E52 (2002) 480p.mkv', 'Naruto.S03E09.Ebisu.Returns.Narutos.Toughest.Training.Yet.mkv']) assert.equal(ep(f), 3, f);
});
test('another season is not taken for this episode', () => {
  for (const f of ['Naruto S02E17 A Shadow in the Darkness Danger Approaches Sasuke.mkv', 'Naruto - S02E17 - Long Time No See Jiraiya Returns.mkv']) assert.equal(ep(f), -1, f);
  for (const f of ['Naruto - 043 [480p].mkv', 'Naruto S03E17.mkv', 'Naruto S01E17 1080p.mkv']) assert.equal(ep(f), 0, f);
  for (const f of ['Naruto S02E17.mkv', 'Naruto 2x17.avi', 'Naruto S2 - 17.mkv', 'Naruto.S02E16-E17.720p.mkv']) assert.equal(ep(f), 2, f);
  for (const f of ['movie.mkv', 'Naruto Complete 1080p.mkv', 'Naruto - 17.mkv']) assert.equal(ep(f), 1, f);
});
test('ordinary shows keep the order they had', () => {
  const v = [...Array(10)].map((_, i) => ({ season: 1, episode: i + 1, name: `Chapter ${i + 1}` })).concat([...Array(10)].map((_, i) => ({ season: 2, episode: i + 1, name: ['Chapter Eleven', 'The Long Night Watch', 'Paper Boats'][i] || `Chapter ${i + 11}` }))), w = { show: 'Harbor 24', season: 2, episode: 2, videos: v };
  const mk = (f, r, h) => describe({ name: r, title: `${f}\n👤 100`, url: `https://x.example/${h}`, behaviorHints: { filename: f } }, 'T'), l = [mk('Harbor.24.S02E02.1080p.WEB.mkv', '1080p', 1), mk('Harbor.24.S02E02.The.Long.Night.Watch.720p.mkv', '720p', 2), mk('hrb.mkv', '2160p', 3)];
  const names = x => x.map(s => s.url), before = names(rank(l.map(s => ({ ...s })))); assert.deepEqual(names(rank(mark(l, w))), before); assert.equal(ep('Harbor 24 S02E02.mkv', w), 2); assert.equal(ep('Harbor.24.S02E03.Paper.Boats.mkv', w), -1);
});
test('where seasons are mixed up, the proven copy wins from a sharper one, and another episode comes last', () => {
  const l = mark([S('Naruto S02E17 A Shadow in the Darkness Danger Approaches Sasuke 2160p.mkv', { h: 'b' }), S('Naruto S02E17 1080p.mkv', { h: 'c' }), S("Naruto - 052 - Ebisu Returns 480p.mkv", { h: 'd', seeds: 9 })], want), r = rank(l); assert.deepEqual(r.map(s => s.infoHash[0]), ['d', 'c', 'b']); assert.equal(r.at(-1).ep, -1);
});
test('what someone said about a copy is kept, and its torrent counts for the next episodes', () => {
  const a = S('Naruto S02E17 1080p.mkv', { h: 'c' }), b = S('Naruto S02E17 720p.mkv', { h: 'e' }), next = { ...want, episode: 18 }, mine = { good: {}, bad: { '2:17': [keyOf(a)] }, packs: ['2:' + packOf(a)] };
  mark([a, b], want, mine); assert.deepEqual([a.ep, b.ep], [-1, 2]); const n = [S('Naruto S02E18 1080p.mkv', { h: 'c' }), S('Naruto S02E18 720p.mkv', { h: 'e' })]; mark(n, next, mine); assert.deepEqual(n.map(s => s.ep), [0, 2]);
  const m = [S('Naruto S02E18 2160p.mkv', { h: 'c' }), S('Naruto S02E18 720p.mkv', { h: 'e' })]; mark(m, next, { good: {}, bad: {}, packs: [], pack: 'e'.repeat(40) }); assert.equal(rank(m)[0].infoHash[0], 'e');
});
test('no address or key is kept', () => { const s = describe({ name: 'x', url: `https://t.example/resolve/torbox/SECRETKEY123/${'a'.repeat(40)}/null/3/x.mkv`, behaviorHints: { filename: 'x.mkv', videoSize: 5 } }, 'T'); assert.equal(keyOf(s), 'a'.repeat(40) + ':x.mkv'); assert.ok(!/SECRET|http/.test(keyOf(s))); });
test('numbers in names', () => { assert.deepEqual(numbersOf('86 - 11 [1080p].mkv', '86').lone, [11]); assert.deepEqual(numbersOf('Show.2003.S01E02.5.1.1080p.x264.mkv', 'Show').lone, []); assert.equal(numbersOf('Show S01E02-2003.mkv', 'Show').to, 2); });
