'use strict';
// How fast a copy starts: links are followed once, and the next copy is opened only when it is needed
const test = require('node:test'), a = require('node:assert/strict'), createWays = require('../src/core/ways'), sooner = require('../src/core/sooner'), player = require('../src/core/player'), sleep = ms => new Promise(ok => setTimeout(ok, ms));
test('a link is followed once, however many ask at the same time, and again when the answer is old', async () => {
  let asked = 0, t = 1000, down = false; const w = createWays(async u => { asked++; await sleep(5); if (down) throw new Error('429'); return `https://cdn.example/${asked}`; }, { fresh: 100, old: 1000, now: () => t });
  a.deepEqual(await Promise.all([1, 2, 3].map(() => w.lead('https://a.example/x'))), Array(3).fill('https://cdn.example/1')); a.equal(asked, 1); t += 150; a.equal(await w.lead('https://a.example/x'), 'https://cdn.example/2');
  down = true; t += 150; a.equal(await w.lead('https://a.example/x'), 'https://cdn.example/2', 'refused: the last way still serves'); w.forget('https://a.example/x'); await a.rejects(w.lead('https://a.example/x')); down = false; a.match(await w.lead('https://a.example/x'), /cdn/);
});
test('the link on this PC leads to the file, and a made-up one leads nowhere', async () => {
  const w = createWays(async () => 'https://cdn.example/f.mkv'), k = w.here('https://a.example/x'), ask = async key => { let out; const r = { writeHead(s, h) { out = { s, to: h?.location }; return this; }, end() { } }; await w.serve({}, r, key); return out; };
  a.match(k, /^[0-9a-f]{32}$/); a.equal(w.here('https://a.example/x'), k); a.deepEqual(await ask(k), { s: 302, to: 'https://cdn.example/f.mkv' }); a.equal((await ask('0'.repeat(32))).s, 404);
});
const copy = (ms, fail, log, answers = 1) => async heard => { log?.push(1); if (answers) setTimeout(heard, answers); await sleep(ms); if (fail) throw new Error(fail); return { ms }; }, fast = { quiet: 60, slow: 200, grace: 20 };
test('one copy is opened, and no other, when it answers', async () => { const log = []; a.equal((await sooner([copy(90, null, log), copy(5, null, log), copy(5, null, log)], fast)).n, 0); await sleep(250); a.equal(log.length, 1); });
test('one more copy is asked when the first says nothing, fails, or takes very long', async () => {
  let log = [], why = []; const also = (n, w) => why.push(w); a.equal((await sooner([copy(900, null, log, 0), copy(5, null, log), copy(5, null, log)], { ...fast, also })).n, 1); a.equal(log.length, 2); a.deepEqual(why, ['silent']);
  log = []; why = []; a.equal((await sooner([copy(5, 'gone', log), copy(5, 'gone', log), copy(5, null, log)], { ...fast, also })).n, 2); a.equal(log.length, 3); a.deepEqual(why, ['failed', 'failed']);
  why = []; a.equal((await sooner([copy(900, null), copy(5, null)], { ...fast, also })).n, 1); a.deepEqual(why, ['slow']); a.equal((await sooner([copy(75, null, null, 0), copy(10, null)], fast)).n, 0, 'the first one answers just after all');
  await a.rejects(sooner([copy(5, 'the first'), copy(10, 'other')], fast), /the first/); a.equal((await sooner([copy(5)], fast)).n, 0);
});
test('the converter gets the way that was already asked, and the link itself when that one does not open', async t => {
  const real = globalThis.fetch, looked = []; t.after(() => { globalThis.fetch = real; }); const probe = { format: { name: 'matroska,webm' }, streams: [{ track: 'video', codec: 'hevc' }, { track: 'audio', codec: 'truehd', channels: 8 }] }; let broken = false;
  globalThis.fetch = async u => { if (!/probe/.test(u)) return Response.json({}); const m = new URL(u).searchParams.get('mediaURL'); looked.push(m); return broken && /127/.test(m) ? new Response('', { status: 500 }) : Response.json(probe); };
  const s = { kind: 'direct', url: 'https://a.example/x.mkv', headers: null }, go = () => player.prepare(s, { caps: { video: ['hevc'], audio: ['aac'], channels: 2 }, setHeaders() { }, link: async () => 'http://127.0.0.1:47815/way/abc' });
  let o = await go(); a.equal(o.converting, true); a.match(decodeURIComponent(o.url), /mediaURL=http:\/\/127\.0\.0\.1:47815\/way\/abc/); a.equal(o.media.url, s.url); a.match(o.inside, /hevc, truehd 8/); broken = true; looked.length = 0; o = await go(); a.deepEqual(looked, ['http://127.0.0.1:47815/way/abc', s.url]); a.match(decodeURIComponent(o.url), /mediaURL=https:\/\/a\.example/);
  await a.rejects(player.prepare(s, { caps: { video: [], audio: [], channels: 2 }, setHeaders() { }, link: async () => { throw new Error('This copy leads to a device in a home network'); } }), /home network/);
});
test('an address that stops working is noticed, and the service is asked for a new one', async () => {
  let n = 0, t = 0; const dead = new Set(), tried = []; const w = createWays(async () => `https://cdn.example/${++n}`, { now: () => t, proof: 100, alive: async u => { tried.push(u); await sleep(5); return !dead.has(u); } }), url = 'https://a.example/x';
  const ask = async () => { let to; await w.serve({}, { writeHead: (_s, h) => { to = h?.location; return { end() { } }; } }, w.here(url)); return to; };
  a.equal(await ask(), 'https://cdn.example/1'); a.equal(await ask(), 'https://cdn.example/1'); a.equal(tried.length, 0, 'it just worked, so it is not tried again');
  t += 150; a.equal(await ask(), 'https://cdn.example/1'); a.equal(tried.length, 1); a.equal(n, 1, 'still good: nobody is asked');
  dead.add('https://cdn.example/1'); t += 150; a.deepEqual(await Promise.all([ask(), ask(), ask()]), Array(3).fill('https://cdn.example/2')); a.equal(n, 2, 'three at once ask once'); a.equal(tried.length, 2);
});
test('when nothing new comes for a dead address, the link itself is used', async () => {
  let t = 0, down = false; const w = createWays(async () => { if (down) throw new Error('429'); return 'https://cdn.example/1'; }, { now: () => t, proof: 100, alive: async () => false }), url = 'https://a.example/x'; await w.lead(url); down = true; t += 150;
  let to; await w.serve({}, { writeHead: (_s, h) => { to = h?.location; return { end() { } }; } }, w.here(url)); a.equal(to, url);
});

test('a clip with a few words on it is not the movie: known by its name, or by lasting a minute', async t => {
  const real = globalThis.fetch; t.after(() => { globalThis.fetch = real; }); let duration = 20; globalThis.fetch = async u => ({ ok: true, headers: new Headers({ 'content-type': 'video/mp4' }), json: async () => String(u).includes('probe') ? { format: { name: 'mp4', duration }, streams: [{ track: 'video', codec: 'h264' }, { track: 'audio', codec: 'aac', channels: 2 }] } : {} });
  let to = 'https://tio.example/videos/downloading_v3.mp4'; const gone = [], way = Object.assign(async () => to, { forget: u => gone.push(u) }), go = (o = {}) => player.prepare({ kind: 'direct', url: 'https://tio.example/go/x.mp4', size: 5e9, ...o }, { caps: { video: ['h264'], audio: ['aac'], channels: 2 }, way, link: async u => u, setHeaders() { } });
  await a.rejects(go(), e => e.clip === 'fetching'); a.equal(gone.length, 1, 'asked anew the next time'); to = 'https://tio.example/videos/limits_exceeded_v2.mp4'; await a.rejects(go(), e => e.clip === 'limit');
  to = 'https://cdn.example/real.mkv'; await a.rejects(go(), e => e.clip === 'fetching', 'five gigabytes that last 20 seconds'); duration = 7200; a.equal((await go()).mode, 'file'); duration = 60; a.equal((await go({ size: 20e6 })).mode, 'file', 'a real short film');
});
