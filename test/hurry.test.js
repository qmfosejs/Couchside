'use strict';
// A copy that stays silent makes room for the next one, and is waited for when it is the only one
const test = require('node:test'), a = require('node:assert/strict'), player = require('../src/core/player');
test('a silent copy is given up in time when there are others', async t => {
  const real = globalThis.fetch; let silent = true; t.after(() => { globalThis.fetch = real; });
  const probe = { format: { name: 'matroska,webm' }, streams: [{ track: 'video', codec: 'h264' }, { track: 'audio', codec: 'aac', channels: 2 }] };
  globalThis.fetch = async u => /probe/.test(u) ? silent ? new Promise(() => { }) : Response.json(probe) : Response.json({});
  const copy = { kind: 'direct', url: 'https://x.example/a.mkv', headers: null }, caps = { video: ['h264'], audio: ['aac'], channels: 2 }, go = hurry => player.prepare(copy, { caps, setHeaders() { }, hurry }), hold = setInterval(() => { }, 1000); t.after(() => clearInterval(hold));
  await a.rejects(go(300), /in time/); a.equal(await Promise.race([go(0), new Promise(ok => setTimeout(ok, 700, 'still waiting'))]), 'still waiting'); silent = false; a.equal((await go(300)).mode, 'file'); a.equal((await go(0)).mode, 'file');
});
