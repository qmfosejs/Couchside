'use strict';
const test = require('node:test'), a = require('node:assert/strict'), { MediaKeys } = require('../src/media-keys');
test('play and next stop at Couchside while the controller is used, and are free again in another window', () => {
  const l = new Map(), did = []; let t = 1e6, front = true; const m = new MediaKeys({ register: (k, f) => l.set(k, f), unregister: k => l.delete(k) }, () => front, w => did.push(w), { now: () => t, keep: 6e5 });
  m.front(); a.equal(l.size, 0, 'no controller, nothing is held'); m.used(); a.deepEqual([...l.keys()], ['MediaPlayPause', 'MediaNextTrack', 'MediaPreviousTrack']); t += 200; l.get('MediaPlayPause')(); a.deepEqual(did, [], 'the same press as the button');
  t += 5000; l.get('MediaPlayPause')(); l.get('MediaNextTrack')(); a.deepEqual(did, ['toggle', 'next'], 'a real key'); front = false; m.free(); a.equal(l.size, 0); m.used(); a.equal(l.size, 0, 'not while another window is in front'); front = true; m.front(); a.equal(l.size, 3); m.free(); t += 7e5; m.front(); a.equal(l.size, 0, 'long ago'); m.free();
});
