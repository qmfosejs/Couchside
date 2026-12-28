'use strict';
const test = require('node:test'), assert = require('node:assert'), http = require('http'), dgram = require('dgram'), net = require('net');
const { Party } = require('../src/party'), invite = require('../src/core/invite'), { Door } = require('../src/upnp');
const wait = ms => new Promise(r => setTimeout(r, ms)); const until = async (f, ms = 9000) => { for (let t = 0; t < ms; t += 50) { if (await f()) return; await wait(50); } throw new Error('never happened: ' + f); };
const film = { kind: 'title', item: { type: 'movie', name: 'Tide', year: 2020, ids: [{ type: 'movie', id: 'tt0000001' }], imdb: 'tt0000001' }, video: null }, keyOf = c => c.kind === 'youtube' ? c.video.id : c.item.imdb;
// A pretend player that really runs
function player() { const p = { t: 0, at: Date.now(), paused: true, rate: 1, content: null, loading: false, now() { return p.paused || p.loading ? p.t : p.t + (Date.now() - p.at) / 1000 * p.rate; }, set(o) { p.t = p.now(); p.at = Date.now(); Object.assign(p, o); if (o.seek !== undefined) p.t = o.seek; } }; return p; }
function person(name, router, relay) {
  const p = player(), said = [], met = []; const x = new Party({ emit() { }, me: () => ({ fid: name.padEnd(10, '0'), name }), local: () => relay ? null : '127.0.0.1', relay, router: router || { ms: 50, port: 1, group: '127.0.0.1' }, port: () => 20000 + Math.floor(Math.random() * 20000), met: f => met.push(f.name), say: t => said.push(t),
    read: async () => p.content ? { key: keyOf(p.content), content: p.content, paused: p.paused, time: p.now(), loading: p.loading } : null, apply: d => p.set({ ...(d.seek !== undefined && { seek: d.seek }), ...(d.pause && { paused: true }), ...(d.play && { paused: false }), ...(d.rate && { rate: d.rate }) }), openContent: (c, at) => p.set({ content: c, seek: at, paused: false }) }); return { p, x, said, met };
}
test('a party keeps everyone together, whoever acts', { timeout: 60000 }, async () => {
  const a = person('Brandon'), b = person('Kim'), c = person('Lee'); a.p.set({ content: film, seek: 100, paused: false }); await a.x.host({}); await until(() => a.x.lead.s.key && a.x.reach === 'home');
  const link = invite.read(a.x.link()); assert.equal(link.host, 'Brandon'); await b.x.join(link); await c.x.join(link); const near = () => Math.abs(b.p.now() - a.p.now()) < 0.6 && Math.abs(c.p.now() - a.p.now()) < 0.6; await until(near); assert.equal(a.x.state().members.length, 3); assert.deepEqual(a.met, ['Kim', 'Lee']); assert.deepEqual(b.met, ['Brandon']);
  await wait(1600); b.p.set({ paused: true }); await until(() => a.p.paused && c.p.paused); assert.ok(near(), 'same spot when paused'); assert.ok(c.said.includes('Kim paused'), c.said.join());
  await wait(1600); c.p.set({ paused: false }); await until(() => !a.p.paused && !b.p.paused); await wait(1600); a.p.set({ seek: 900 }); await until(() => b.p.now() > 895 && c.p.now() > 895 && near());
  // Skips pressed quickly after each other all count
  await wait(1600); for (let i = 0; i < 5; i++) { b.p.set({ seek: b.p.now() + 10 }); await wait(250); } const aim = b.p.now(); await until(near); assert.ok(b.p.now() > 940 && Math.abs(b.p.now() - aim) < 4, `${b.p.now()}`);
  await wait(1600); for (let i = 0; i < 4; i++) { a.p.set({ seek: a.p.now() + 10 }); await wait(350); } await until(near); assert.ok(c.p.now() > 980, `${c.p.now()}`);
  await wait(1600); c.p.set({ loading: true }); await until(() => a.p.paused && b.p.paused); assert.deepEqual(a.x.lead.s.hold, ['Lee']); c.p.set({ loading: false }); await until(() => !a.p.paused && !b.p.paused && near());
  await wait(1600); b.p.set({ seek: b.p.now() + 1.2 }); await until(near, 25000); // small drift is evened out gently
  a.x.control(true); await until(() => b.x.onlyHost); await wait(1500); b.p.set({ paused: true }); await until(() => !b.p.paused); assert.ok(!a.p.paused);
  a.p.set({ content: { kind: 'youtube', video: { id: 'abcdefghijk', title: 'Clip' } }, seek: 5, paused: false }); await until(() => b.p.content.kind === 'youtube' && c.p.content.kind === 'youtube');
  await c.x.leave(); await until(() => a.x.state().members.length === 2); await a.x.end(); await until(() => !b.x.on); assert.ok(!b.p.paused, 'keeps playing'); assert.ok(b.said.at(-1).includes('keeps playing'));
  await assert.rejects(b.x.join(link), /Could not reach Brandon/); assert.equal(b.x.on, false);
});
test('nobody gets in, or reads anything, without the key', async () => {
  const a = person('Brandon'), b = person('Eve'); a.p.set({ content: film, paused: false }); await a.x.host({}); await until(() => a.x.lead.s.key); const l = invite.read(a.x.link());
  await assert.rejects(b.x.join({ ...l, key: Buffer.alloc(32, 7).toString('base64') }), /Could not reach/); assert.equal(a.x.guests.size, 0);
  const s = net.connect(l.port, '127.0.0.1'); let got = ''; s.on('error', () => { }); s.on('data', d => { got += d; }); s.write('{"act":"pause","time":1}\nGET / HTTP/1.1\r\n\r\n'); await new Promise(r => s.on('close', r)); assert.match(got, /^\{"couchside":1,"n":"[0-9a-f]{32}"\}\n$/); assert.ok(!a.p.paused); await a.x.end();
});
test('invites carry only what they should, and bad ones are refused', () => {
  const l = invite.share('Brandon', { ...film, item: { ...film.item, sources: ['http://127.0.0.1/secret'], description: 'x' } }), r = invite.read(l); assert.equal(r.kind, 'share'); assert.equal(r.content.item.name, 'Tide'); assert.ok(!Buffer.from(l.split('#')[1], 'base64').toString().includes('secret'));
  assert.equal(invite.read(l.replace(invite.SITE, 'couchside://open')).content.item.name, 'Tide');
  for (const bad of ['', 'hello', 'https://example.com', invite.SITE + '#' + Buffer.from('{"v":1,"t":"p","a":["evil.com"],"o":80}').toString('base64url'), invite.SITE + '#' + Buffer.from('{"v":1,"t":"s","c":{"kind":"youtube","video":{"id":"../x"}}}').toString('base64url')]) assert.throws(() => invite.read(bad), /link|damaged/);
});
test('the router is asked to open one port, and to close it again', async () => {
  const calls = [], h = http.createServer((q, s) => { if (q.url === '/d.xml') return s.end('<root><service><serviceType>urn:schemas-upnp-org:service:WANIPConnection:1</serviceType><controlURL>/c</controlURL></service></root>'); let t = ''; q.on('data', d => t += d).on('end', () => { calls.push(/#(\w+)/.exec(q.headers.soapaction)[1]); if (/AddPort/.test(t) && /<NewLeaseDuration>7200/.test(t)) { s.statusCode = 500; return s.end('<errorCode>725</errorCode>'); } s.end(`<NewExternalIPAddress>${h.ext}</NewExternalIPAddress>`); }); }); h.ext = '203.0.113.9'; await new Promise(r => h.listen(0, '127.0.0.1', r));
  const u = dgram.createSocket('udp4'); u.on('message', (m, f) => u.send(`HTTP/1.1 200 OK\r\nLOCATION: http://127.0.0.1:${h.address().port}/d.xml\r\n\r\n`, f.port, f.address)); await new Promise(r => u.bind(0, '127.0.0.1', r)); const how = { ms: 200, port: u.address().port, group: '127.0.0.1' };
  const d = new Door(); assert.deepEqual(await d.open(47820, '127.0.0.1', how), { address: '203.0.113.9' }); await d.close(); assert.deepEqual(calls, ['AddPortMapping', 'AddPortMapping', 'GetExternalIPAddress', 'DeletePortMapping']);
  h.ext = '100.70.1.2'; await assert.rejects(new Door().open(47820, '127.0.0.1', how), /provider-blocks/); assert.equal(calls.at(-1), 'DeletePortMapping'); u.close(); h.close();
});

require('node:test')('a TV in the party: pausing on it pauses everyone, and it is left alone when only a little behind', () => {
  const a = require('node:assert/strict'), { Follow, Lead } = require('../src/core/party-sync'), f = new Follow(), l = new Lead(); let now = 1e6; const s = l.load('k', 0, now), at = (time, paused = false) => ({ key: 'k', time, paused, tv: true }); f.take(s, now);
  for (let i = 0; i < 30; i++) { now += 300; a.deepEqual(f.step(at((now - 1e6) / 1000 - 1.8), s, now), {}); } // a steady 1.8 seconds behind
  const t = (now - 1e6) / 1000; now += 300; f.step(at(t, true), s, now); now += 300; const r = f.step(at(t, true), s, now); a.equal(r.say.act, 'pause'); l.act(r.say, now); a.equal(l.s.paused, true); f.answered(r.say.n);
  // someone else presses play: the TV is told, once
  l.act({ act: 'play', time: t }, now += 3000); a.equal(f.take(l.s, now).play, true); for (let i = 0; i < 6; i++) a.deepEqual(f.step(at(t, true), l.s, now += 300), {}); a.deepEqual(f.step(at(t + 1.8), l.s, now += 300), {});
  // far behind: moved, but not again and again
  now += 20e3; f.step(at(t + 3), l.s, now); now += 6000; const m = [0, 1, 2, 3].map(i => f.step(at(t + 9 + i * .3), l.s, now += 300)).filter(x => x.do); a.ok(m.length <= 1);
});

test('homes nobody can connect to: a party through the meeting points, even when one of them dies', { timeout: 60000 }, async () => {
  const meet = require('./meet'), { Pool } = require('../src/relay'), one = meet({ delay: 60 }), two = meet({ lossy: .25, delay: 200 }), three = meet({ delay: 20 }), urls = [await one.start(), await two.start(), await three.start()], pools = [0, 1, 2].map(() => new Pool(urls));
  const a = person('Brandon', null, pools[0]), b = person('Kim', null, pools[1]), c = person('Lee', null, pools[2]); a.p.set({ content: film, seek: 100, paused: false }); await a.x.host({}); await until(() => a.x.lead.s.key && a.x.reach === 'open'); assert.equal(a.x.address, undefined, 'the router was never asked');
  const l = invite.read(a.x.link()); assert.deepEqual(l.addresses, []); assert.equal(l.meet, true); await b.x.join(l); await c.x.join(l); const near = () => Math.abs(b.p.now() - a.p.now()) < 0.7 && Math.abs(c.p.now() - a.p.now()) < 0.7; await until(near); assert.equal(a.x.state().members.length, 3); assert.deepEqual(a.met, ['Kim', 'Lee']);
  await wait(1600); b.p.set({ paused: true }); await until(() => a.p.paused && c.p.paused); three.stop(); await wait(1600); c.p.set({ paused: false }); await until(() => !a.p.paused && !b.p.paused); await wait(1600); a.p.set({ seek: 900 }); await until(() => b.p.now() > 895 && near()); assert.ok(!b.said.some(t => /lost/.test(t)), b.said.join());
  // strangers on the same server: junk, changed and repeated pieces do nothing, and nothing readable passes through
  const seen = [...one.log]; for (const [t, x] of seen.slice(0, 40)) { one.say(t, x); one.say(t, x.replace(/.$/, 'A')); one.say(t, 'x999.' + 'a'.repeat(22) + '.'); } await wait(1500); assert.equal(a.x.state().members.length, 3); const chars = seen.reduce((n, [, x]) => n + x.length, 0), open = seen.flatMap(([, x]) => [x, ...x.split('.').map(p => Buffer.from(p, 'base64').toString('latin1'))]).find(x => /The Tide|Brandon|"Kim"|"paused"|tt0000001/.test(x)); assert.equal(open, undefined, `nothing readable in ${chars} characters`); // short names alone turn up in scrambled text by chance
  await assert.rejects(person('Eve', null, new Pool(urls)).x.join({ ...l, key: Buffer.alloc(32, 7).toString('base64') }), /Could not reach/);
  await a.x.end(); await until(() => !b.x.on && !c.x.on); assert.ok(b.said.at(-1).includes('keeps playing')); one.stop(); two.stop(); for (const p of pools) p.close();
});

test('a skip counts while everyone waits for somebody, and right after a new episode opens', () => {
  const a = require('node:assert/strict'), { Follow, Lead } = require('../src/core/party-sync'), f = new Follow(), l = new Lead(); let now = 1e6; l.load('k', 10, now); f.prev = { time: 10, now, paused: false }; const at = (time, paused = false) => ({ key: 'k', time, paused });
  now += 300; let r = f.step(at(50.3), l.s, now); a.equal(r.say.act, 'seek'); l.act(r.say, now); f.answered(r.say.n); a.equal(l.s.time, 50.3);
  l.hold('kim', 'Kim', true, now); f.take(l.s, now); now += 1500; f.step(at(50.3, true), l.s, now); now += 300; f.step(at(50.3, true), l.s, now); now += 300; r = f.step(at(90, true), l.s, now); a.equal(r.say?.act, 'seek'); l.act(r.say, now); f.answered(r.say.n); a.deepEqual(l.s.hold, ['Kim']); a.equal(l.s.time, 90); l.hold('kim', 'Kim', false, now + 500); a.equal(l.s.time, 90);
  // to a part that has to load first: told at once, kept after the loading
  const g = new Follow(), m = new Lead(); now = 2e6; m.load('k', 10, now); g.prev = { time: 10, now, paused: false }; now += 300; g.step(at(10.3), m.s, now); now += 300; r = g.step({ ...at(50), loading: true }, m.s, now); a.equal(r.say?.act, 'seek'); m.act(r.say, now); g.answered(r.say.n); for (let i = 0; i < 8; i++) { now += 300; r = g.step({ ...at(50), loading: true }, m.s, now); if (r.say) { a.deepEqual(r.say, { wait: true }); m.hold('a', 'A', true, now); } } now += 300; r = g.step(at(50), m.s, now); a.deepEqual(r.say, { wait: false }); a.ok(r.do.seek >= 50 && r.do.seek < 52, String(r.do.seek));
});
