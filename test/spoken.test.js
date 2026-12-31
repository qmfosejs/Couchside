'use strict';
// The choice for one title comes first, then the one for anime, then the one for everything
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), { Store } = require('../src/core/store');
test('the anime choice is kept, can be cleared, and takes nothing else', () => {
  const s = new Store(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'spoken-')), 'data.json')), p = s.createProfile({ name: 'Kim' });
  s.updateProfile(p.id, { langAnime: 'original' }); assert.equal(s.profile(p.id).langAnime, 'original'); s.updateProfile(p.id, { name: 'Kim' }); assert.equal(s.profile(p.id).langAnime, 'original');
  s.updateProfile(p.id, { langAnime: 'french' }); assert.equal(s.profile(p.id).langAnime, null);
});
