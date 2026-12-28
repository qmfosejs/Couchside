const test = require('node:test'), assert = require('node:assert/strict'); const M = require('../src/core/music');
const v = (id, title, channel, duration = 200, o = {}) => ({ id: id.padEnd(11, '0'), title, channel, duration, ...o });
test('songs: artist and title out of what YouTube calls a video', () => {
  const s = (t, c) => { const x = M.songOf(v('a', t, c)); return [x.artist, x.title]; };
  assert.deepEqual(s('The Harbor Lamps - Low Tide Radio (Official Video) [HD]', 'HarborLampsVEVO'), ['The Harbor Lamps', 'Low Tide Radio']); assert.deepEqual(s('Low Tide Radio', 'The Harbor Lamps - Topic'), ['The Harbor Lamps', 'Low Tide Radio']); assert.deepEqual(s('Night Bus (Lyric Video)', 'PaperMoonVEVO'), ['Paper Moon', 'Night Bus']);
  assert.deepEqual(s('Diesel Hymns ft. Someone Else (Official Audio)', 'Cedar & Rain'), ['Cedar & Rain', 'Diesel Hymns']); assert.deepEqual(s('Porch Light - Cedar & Rain', 'Cedar & Rain'), ['Cedar & Rain', 'Porch Light']); assert.deepEqual(s('A - B (Live at the Dock) - Remastered', 'X'), ['A', 'B (Live at the Dock) - Remastered']);
});
test('songs: albums, mixes, reactions, live streams and Shorts are not songs, and one song counts once', () => {
  assert.ok(!M.isSong(v('a', 'X full album', 'c'))); assert.ok(!M.isSong(v('a', 'X', 'c', 4000))); assert.ok(!M.isSong(v('a', 'X', 'c', 30))); assert.ok(!M.isSong(v('a', 'X', 'c', 0, { live: true }))); assert.ok(M.isSong(v('a', 'X', 'c', 0))); assert.ok(!M.isSong({ id: '"><b>', title: 'x' }));
  assert.equal(M.songs([v('a', 'Lamps - Tide (Official Video)', 'z'), v('b', 'Tide', 'Lamps - Topic'), v('c', 'Lamps - Other', 'z')]).length, 2);
});
test('a station leaves out what was turned down and never repeats an artist in a row', () => {
  const l = ['a', 'a', 'a', 'a', 'a', 'b', 'b', 'c', 'd'].map((a, i) => ({ id: 'id' + i, artist: a, title: 't' + i })), r = M.arrange([l], { x: { id: 'zz', artist: 'c', title: 'q', value: -1 }, y: { id: 'id8', artist: 'd', title: 't8', value: -1 }, z: { id: 'yy', artist: 'c', title: 'r', value: -1 } }, ['id0']); assert.ok(!r.some(s => s.id === 'id8' || s.artist === 'c' || s.id === 'id0')); assert.equal(r.filter(s => s.artist === 'a').length, 4); assert.notEqual(r[0].artist, r[1].artist); assert.notEqual(r[1].artist, r[2].artist);
});
test('a cover is the right song by the right artist, in the largest size', () => {
  const u = 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/cover.jpg/100x100bb.jpg', c = M.pickCover([{ artistName: 'Tribute Band', trackName: 'Tide', artworkUrl100: u }, { artistName: 'Lamps', trackName: 'Tide', collectionName: 'Greatest Hits', releaseDate: '2009', artworkUrl100: u.replace('cover', 'hits') }, { artistName: 'Lamps', trackName: 'Tide', collectionName: 'Low', releaseDate: '1974-01-01', artworkUrl100: u }], { artist: 'Lamps', title: 'Tide' }); assert.equal(c.album, 'Low'); assert.equal(c.year, 1974); assert.match(c.large, /\/3000x3000bb\.jpg$/);
  assert.equal(M.pickCover([{ artistName: 'Lamps', trackName: 'Tide', artworkUrl100: 'https://evil.example/100x100bb.jpg' }], { artist: 'Lamps', title: 'Tide' }), null); assert.equal(M.pickCover([{ artistName: 'Other', trackName: 'Tide', artworkUrl100: u }], { artist: 'Lamps', title: 'Tide' }), null);
});
test('timed words are read in order', () => { assert.deepEqual(M.readLrc('[ar:x]\n[00:12.50]two\n[00:01.00][00:20.00]one\nno time'), [{ at: 1, words: 'one' }, { at: 12.5, words: 'two' }, { at: 20, words: 'one' }]); });
test('words: the closest recording, plain when its length differs, and no hammering when told to wait', async () => {
  const asked = [], s = { id: 'x', artist: 'Lamps', title: 'Tide', duration: 200 }, m = f => new M.Music({ pause: 0, fetch: async u => { asked.push(u); return f(u); } }), J = (x, o) => new Response(JSON.stringify(x), o), rec = (d, t) => ({ trackName: 'Tide', artistName: 'Lamps', duration: d, syncedLyrics: t });
  assert.equal((await m(() => J(rec(200, '[00:01.00]la'))).words(s)).lines.length, 1); assert.ok((await m(u => /\/get/.test(u) ? J({}, { status: 404 }) : J([rec(215, '[00:01.00]la'), rec(400, '[00:01.00]no')])).words(s)).plain); assert.deepEqual(await m(u => /\/get/.test(u) ? J({}, { status: 404 }) : J([])).words(s), { none: 'missing' });
  const b = m(() => J({}, { status: 429, headers: { 'retry-after': '30' } })); asked.length = 0; await assert.rejects(b.words(s)); await assert.rejects(b.words({ ...s, id: 'y' })); assert.equal(asked.length, 1);
});
test('taste from someone’s own account: artists by how often they turn up, dislikes left out, and known artists first with room for new ones', () => {
  const y = M.yours({ liked: [v('a', 'Lamps - Tide', 'z'), v('b', 'Mule - Hymn', 'z')], lists: [{ id: 'p', name: 'Garage', videos: [v('c', 'Lamps - Low', 'z'), v('x', 'Gone - Away', 'z')] }], played: [v('d', 'Owl - Night', 'z')] }, new Set([v('x').id])); assert.deepEqual(y.artists.map(a => a.name), ['Lamps', 'Mule', 'Owl']); assert.equal(y.all.length, 4); assert.equal(y.lists[0].songs.length, 1);
  const f = M.familiar(['New', 'New2', 'Lamps', 'Mule', 'New3'].map((artist, i) => ({ id: i, artist, title: 't' })), y.artists); assert.deepEqual(f.map(s => s.artist), ['Lamps', 'Mule', 'New', 'New2', 'New3']);
});
