'use strict';
const test = require('node:test'), a = require('node:assert/strict'), fs = require('node:fs');
test('a trembling or drifting pointer stays hidden, a real move brings it back', async () => {
  const { createMoved } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(__dirname + '/../ui/still.js', 'utf8'))); let t = 1000; const at = (x, y = 0) => ({ screenX: x, screenY: y }), run = (o, step, n, ms) => { const m = createMoved(() => t); let hit = 0; for (let i = 0; i < n; i++) { if (m(at(i * step), o)) hit++; t += ms; } return hit; };
  const m = createMoved(() => t); for (let i = 0; i < 60; i++) { a.equal(m(at(500 + i % 2), {}), false); t += 30; }
  t += 9000; a.equal(m(at(900), {}), true, 'a jump'); a.equal(run({ hidden: true }, .4, 200, 16), 0, 'a slow drift'); a.equal(run({ hidden: true, pad: true }, 1, 200, 16), 0, 'a stick off the middle'); a.ok(run({ hidden: true }, 6, 20, 16) > 0, 'a hand on the mouse'); a.ok(run({ hidden: true, pad: true }, 9, 20, 16) > 0); a.ok(run({}, 1, 40, 16) > 0, 'slow aiming keeps the controls');
});
