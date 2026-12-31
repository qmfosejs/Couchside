'use strict';
// Copies with subtitles in the picture itself come after the clean ones, and only then
const test = require('node:test'), a = require('node:assert/strict'), { describe: parse, rank } = require('../src/core/streams');
test('burned-in subtitles are recognized, and a clean copy of the same kind comes first', () => {
  const one = (file, url) => parse({ name: 'X 4K', title: file, url: 'https://x.example/' + url + '.mkv', behaviorHints: { filename: file } }, 'X');
  const hc = one('Movie (2025) 2160p Japanese HC x265 TrueHD.mkv', 'a'), clean = one('Movie.2025.2160p.x265.mkv', 'b'), small = one('Movie.2025.1080p.x265.mkv', 'c'); a.equal(hc.burned, true); a.equal(clean.burned, false); a.equal(one('Movie.KORSUB.1080p.mkv', 'd').burned, true); a.equal(one('Movie.HCX.Hardcore.Henry.1080p.mkv', 'e').burned, false);
  a.deepEqual(rank([hc, small, clean], null, 'original', 'ja', false).map(s => s.burned), [false, false, true]);
});
