'use strict';
// Which TVs get the video as it is, and which copies are left alone for one that more TVs can show
const test = require('node:test'), a = require('node:assert/strict'), { sharp, rare, refused } = require('../src/cast');
test('every TV with Cast inside is a modern one; old sticks, displays and speakers are not', () => {
  for (const m of ['QN65QN90FAFXZA', 'Samsung TV', 'OLED55C4', 'BRAVIA 4K', 'Chromecast Ultra', 'Google TV Streamer', 'SmartCast', 'Hisense 65U8']) a.equal(sharp({ id: m, model: m }), true, m);
  for (const m of ['Chromecast', 'Chromecast HD', 'Google Nest Hub Max', 'Google Home Mini', '']) a.equal(sharp({ id: m, model: m }), false, m); a.equal(sharp(null), false);
  const d = { id: 'x', model: 'Some TV' }; refused(d); a.equal(sharp(d), true); refused(d); a.equal(sharp(d), false);
});
test('AV1 and Dolby Vision alone are rare; HEVC with HDR is not', () => {
  const r = file => rare({ file }); a.equal(r('Movie.2025.2160p.DV.HDR10Plus.AV1.mkv'), true); a.equal(r('Movie.2160p.DV.HEVC.mkv'), true); a.equal(r('Movie.2160p.DV.HDR10.HEVC.mkv'), false); a.equal(r('Movie.2160p.DV.HDR10Plus.x265.mkv'), false); a.equal(r('Movie 2160p HEVC AAC.mkv'), false); a.equal(rare({ file: 'Movie.mkv', burned: true }), true);
});
