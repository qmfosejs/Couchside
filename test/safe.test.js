const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const S = require('../src/core/safe'), P = require('../src/core/problems'), L = require('../src/core/letters'), { describe } = require('../src/core/streams'), { Store } = require('../src/core/store'), createReports = require('../src/reports'), { Remote } = require('../src/remote'), createPost = require('../src/post');
const sleep = ms => new Promise(r => setTimeout(r, ms)), until = async f => { for (let i = 0; i < 100; i++) { if (f()) return; await sleep(20); } throw new Error('never happened: ' + f); };
test('addresses at home are told apart from the internet', () => {
  for (const h of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.16.0.1', '172.31.9.9', '169.254.169.254', '100.64.0.1', '0.0.0.0', 'localhost', 'router', 'nas.local', '[::1]', '[fe80::1]', '[fd00::5]', '::ffff:192.168.1.4', new URL('http://[::ffff:10.0.0.1]/').hostname, new URL('http://2130706433/').hostname, new URL('http://0x7f.1/').hostname, '']) assert.ok(S.inside(h), h);
  for (const h of ['8.8.8.8', '172.32.0.1', '100.128.0.1', 'example.com', '[2606:4700::1111]', '193.168.1.1']) assert.ok(!S.inside(h), h);
  assert.ok(!S.mayPoint('https://addon.example.com/manifest.json', 'http://192.168.1.1/reboot')); assert.ok(S.mayPoint('http://127.0.0.1:11470/x/manifest.json', 'http://127.0.0.1:11470/file')); assert.ok(S.mayPoint('https://addon.example.com/manifest.json', 'https://cdn.example.net/a.mp4'));
});
test('streams with made-up ids are left out', () => {
  assert.equal(describe({ infoHash: '../../settings?x=' }, 'a'), null); assert.equal(describe({ infoHash: 'A'.repeat(40) }, 'a').kind, 'torrent'); assert.equal(describe({ ytId: '"><script>' }, 'a'), null); assert.equal(describe(null, 'a'), null); assert.equal(describe({ url: 'file:///c:/x' }, 'a'), null);
});
test('an answer that never ends is cut off', async () => { const big = new Response(new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(1e6).fill(32)); } })); await assert.rejects(S.json(big, 3e6), /too large/); assert.deepEqual(await S.json(new Response('{"a":1}')), { a: 1 }); });
test('a report keeps the error and drops everything private', () => {
  const e = new TypeError('Failed for https://torrentio.strem.fun/realdebrid=SECRETKEY123/manifest.json and jessi@example.com at C:\\Users\\jessi\\AppData\\x.json 192.168.1.20 tt0903747 token abcdefghijklmnopqrstuvwxyz0123 "Breaking Bad"'); e.stack = 'TypeError: x\n    at Object.foo (C:\\Users\\jessi\\AppData\\Local\\Programs\\Couchside\\resources\\app\\src\\core\\shared.js:12:34)\n    at http://127.0.0.1:47815/app.js:9:1\n    at node:internal/x:1:1';
  const p = P.make({ where: 'request', error: e, action: 'details' }, { app: '1.31.0', system: 'Windows 11' }), t = JSON.stringify(p); assert.ok(!/jessi|SECRET|torrentio|192\.168|tt0903747|Breaking|abcdefghij|Users/i.test(t), t); assert.deepEqual(p.at, ['core/shared.js:12:34 Object.foo', 'app.js:9:1']); assert.equal(p.kind, 'TypeError');
  assert.ok(P.ordinary(new Error('net::ERR_NAME_NOT_RESOLVED'))); assert.ok(!P.bug(new Error('Give the profile a name.'))); assert.ok(P.bug(new TypeError('x is undefined')));
  assert.equal(P.read({ v: 1, where: 'evil', kind: 'x', id: 'y' }), null); const r = P.read({ ...p, text: 'see https://evil.example/x', at: ['<img onerror=1>', ...Array(30).fill('a.js:1:1')], n: 1e9 }); assert.ok(!/evil/.test(r.text)); assert.equal(r.at.length, 8); assert.ok(!/[="]/.test(r.at[0])); assert.equal(r.n, 1);
});
// A small relay that keeps what is posted and hands it out like the real one
const relay = () => { const box = {}; return { box, fetch: async (url, o = {}) => { const u = new URL(url), b = u.pathname.split('/')[1]; if (o.method === 'POST') { (box[b] ||= []).push({ event: 'message', time: Math.floor(Date.now() / 1000), message: o.body }); return new Response('{}'); } const text = (box[b] || []).map(m => JSON.stringify(m)).join('\n') + '\n'; if (u.searchParams.get('poll')) return new Response(text); return new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(text)); } })); } }; };
const pc = o => { const store = { data: {}, save() { }, soon() { } }; return { store, ...createReports({ store, emit() { }, about: { app: '1.31.0', system: 'Windows 11' }, seal: JSON.stringify, unseal: JSON.parse, wait: 5, ...o }) }; };
test('reports: nothing leaves without a yes, and the maker gets them once, by PC', async () => {
  const r = relay(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rep-')), owner = pc({ fetch: r.fetch, folder: () => dir }); const code = owner.api.reportsOwn(true).code; assert.match(code, /^[\w-]{43}$/); owner.stop();
  const a = pc({ fetch: r.fetch, to: code }), oops = () => new TypeError('Cannot read properties of undefined'); a.add({ where: 'main', error: oops() }); await sleep(60); assert.deepEqual(Object.keys(r.box), []); a.api.reportsOn(false); await a.send(); assert.deepEqual(Object.keys(r.box), []);
  a.api.reportsOn(true); await until(() => r.box[L.box(code)]?.length === 1); assert.ok(!/TypeError|undefined/.test(r.box[L.box(code)][0].message)); await a.send(); assert.equal(r.box[L.box(code)].length, 1); // not again so soon
  const own = JSON.parse(owner.store.data.reports.own); for (const m of r.box[L.box(code)]) { await owner.line(own, JSON.stringify(m)); await owner.line(own, JSON.stringify(m)); } await owner.line(own, JSON.stringify({ event: 'message', message: 'junk' })); await owner.line(own, JSON.stringify({ event: 'message', message: L.seal(L.make(), code, { hello: 1 }) }));
  const s = owner.api.reportsState(); assert.equal(s.got.length, 1); assert.equal(s.got[0].pcs, 1); assert.equal(s.got[0].n, 1); const f = JSON.parse(fs.readFileSync(path.join(dir, 'Couchside problems.json'), 'utf8')); assert.equal(f.problems.length, 1); assert.equal(f.code, code); assert.ok(!JSON.stringify(f).includes(own.d));
  await a.send(); assert.equal(a.api.reportsState().mine[0].state, 'done'); owner.api.reportsFixed(s.got[0].id, true); assert.equal(owner.api.reportsState().got[0].fixed, true); a.stop();
});
test('reports: a PC in trouble does not flood anyone', async () => { const r = relay(), k = L.make(), a = pc({ fetch: r.fetch, to: k.x }); a.api.reportsOn(true); for (let i = 0; i < 200; i++) a.add({ where: 'page', name: 'TypeError', message: 'broken ' + 'abcdefghij'[i % 10] + 'xyz'[i % 3], stack: '' }); await sleep(80); await a.send(); assert.ok((r.box[L.box(k.x)] || []).length <= 5); assert.ok(a.api.reportsState().mine.length <= 20); a.stop(); });
test('a damaged save file is replaced by the copy of the day before', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-')), f = path.join(dir, 'c.json'); let s = new Store(f); s.createProfile({ name: 'Brandon' }); s = new Store(f); s.createProfile({ name: 'Kim' }); assert.equal(JSON.parse(fs.readFileSync(f + '.bak')).profiles.length, 1); fs.writeFileSync(f, '{"profiles":[{"na'); s = new Store(f); assert.equal(s.data.profiles[0].name, 'Brandon'); assert.ok(fs.existsSync(f + '.damaged')); assert.ok(s.restored);
  fs.rmSync(dir, { recursive: true }); assert.equal(new Store(f).data.profiles.length, 0);
});
test('the phone link turns away big and hurried strangers', async () => {
  const r = new Remote({ store: { data: {}, save() { }, soon() { } }, emit() { }, seal: x => x, unseal: x => x }); r.port = 28777; r.announce = () => { }; await r.start(); const go = (p, body, h = { 'x-couchside': '1' }) => fetch('http://127.0.0.1:28777' + p, { method: 'POST', headers: h, body }).then(x => x.status, () => 'cut'); assert.equal(await go('/hello', '{}'), 200); assert.equal(await go('/hello', '{}', {}), 404); assert.equal(await go('/hello', 'x'.repeat(5e5)), 'cut'); const l = []; for (let i = 0; i < 24; i++) l.push(await go('/pair1', '{}')); assert.equal(l[0], 403); assert.equal(l.at(-1), 429); r.stop();
});
test('someone declined once is not asked about again', () => {
  const p = { id: 'a', name: 'Brandon' }, post = createPost({ store: { save() { }, soon() { } }, profile: () => p, emit() { }, seal: JSON.stringify, unseal: JSON.parse, fetch: async () => { throw new Error('away'); }, meet: { up: true, say: () => 1, listen(t, f) { this.f = f; return () => { }; } } }); assert.ok(post.api.postCode()); post.stop();
  const me = JSON.parse(p.post.key), x = L.make(), meet = { up: 1, say: () => 1, listen: (t, f) => { meet.f = f; return () => { }; } }, q = createPost({ store: { save() { }, soon() { } }, profile: () => p, emit() { }, seal: JSON.stringify, unseal: JSON.parse, fetch: async () => { throw new Error('away'); }, meet }); q.start(); const hi = id => meet.f(L.seal(x, me.x, { id, n: 'Pest', k: 'hello' })); hi('aaaaaaaa1'); assert.equal(q.api.postState().asks.length, 1); q.api.postDecline(x.x); hi('aaaaaaaa2'); assert.equal(q.api.postState().asks.length, 0); q.stop();
});

test('every picture that a theme names is really there', () => {
  const fs = require('fs'), path = require('path'), ui = path.join(__dirname, '..', 'ui'), all = fs.readdirSync(ui).filter(f => /\.(js|css)$/.test(f)).map(f => fs.readFileSync(path.join(ui, f), 'utf8')).join('\n'), names = [...all.matchAll(/(?:assets\/themes|art)\/[\w/-]+\.webp/g)].map(m => m[0]), T = 'assets/themes/';
  for (const h of ['dawn', 'day', 'dusk', 'night', 'cat-asleep', 'cat-yawn', 'cat-shadow', 'cat-tip', 'snow', 'pot1', 'pot2', 'pot3', 'pot4', 'bee', 'bee-wings']) names.push(`${T}cozy-bookshop/${h}.webp`); for (const v of ['city', 'corner']) for (const h of ['dusk', 'day', 'night', 'snow', 'sky']) names.push(`${T}rooftop/${v}-${h}.webp`); for (const n of [1, 2, 3, 4]) names.push(`${T}rooftop/house${n}.webp`); for (const h of ['learning', 'science', 'animals', 'math', 'stories', 'art', 'move', 'songs', 'cartoons']) names.push(`${T}kids/${h}.webp`);
  for (const h of ['day', 'dusk', 'dawn', 'night', 'autumn', 'winter']) names.push(`${T}national-park/rainier/${h}.webp`); for (const p of ['coast', 'desert', 'lake', 'mountains', 'plains', 'wetland']) for (const h of ['day', 'night']) names.push(`${T}national-park/${p}/${h}.webp`);
  for (const h of ['fir1', 'fir2', 'fir3', 'fir4', 'cone', 'flower', 'flower-head', 'butterfly', 'firefly']) names.push(`${T}national-park/couch-time/${h}.webp`);
  for (const n of new Set(names)) assert.ok(fs.statSync(path.join(ui, n)).size > 500, n);
});

// ---- finding TVs ----
const findTv = require('../src/cast');
test('TVs: the home network is searched first, never a VPN, and larger networks as well', () => {
  const n = (name, address, netmask = '255.255.255.0') => ({ name, address, netmask }), names = l => findTv.home(l).map(x => x.name);
  assert.deepEqual(names([n('Ethernet 3', '192.168.56.1'), n('VMware Network Adapter VMnet8', '192.168.80.1'), n('NordLynx', '10.5.0.2', '255.255.0.0'), n('Wi-Fi', '192.168.1.14')]), ['Wi-Fi', 'Ethernet 3', 'VMware Network Adapter VMnet8']);
  assert.deepEqual(names([n('vEthernet (WSL)', '172.20.0.1', '255.255.240.0'), n('vEthernet (External)', '192.168.1.9'), n('Local', '10.8.0.6', '255.255.255.255')]), ['vEthernet (External)']); // Hyper-V puts the real network behind a name like this
  const one = findTv.near(n('Wi-Fi', '192.168.1.14')); assert.equal(one.length, 1); assert.equal(one[0].length, 253); assert.ok(!one[0].includes('192.168.1.14'));
  const mesh = findTv.near(n('Wi-Fi', '192.168.4.20', '255.255.252.0')); assert.equal(mesh.length, 4); assert.equal(mesh[0][0], '192.168.4.1'); assert.ok(mesh.flat().includes('192.168.7.200')); assert.ok(!mesh.flat().some(x => x.startsWith('192.168.3.')));
});
test('TVs: another kind of TV is told apart, and strangers cannot speak for it', async () => {
  const http = require('http'), dgram = require('dgram'), net = require('net'), web = http.createServer((q, r) => r.end(q.url === '/roku' ? '<root><device><friendlyName>Den &amp; Bar</friendlyName><manufacturer>Roku</manufacturer></device></root>' : '<friendlyName>Printer</friendlyName>')); await new Promise(r => web.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${web.address().port}`;
  const s = dgram.createSocket('udp4'); await new Promise(r => s.bind(0, '127.0.0.1', r)); s.on('message', (_m, f) => { for (const u of [at + '/roku', at + '/other', 'http://192.168.1.5/x', 'nonsense']) s.send(`HTTP/1.1 200 OK\r\nLOCATION: ${u}\r\n\r\n`, f.port, f.address); });
  findTv.others.clear(); await findTv.neighbors('127.0.0.1', { port: s.address().port, group: '127.0.0.1', ms: 700 }); assert.deepEqual([...findTv.others.values()], [{ name: 'Den & Bar' }]);
  const tv = net.createServer(c => c.on('error', () => { })); await new Promise(r => tv.listen(8009, '127.0.0.1', r)); findTv.others.clear(); await findTv.neighbors('127.0.0.1', { port: s.address().port, group: '127.0.0.1', ms: 700 }); assert.equal(findTv.others.size, 0); assert.ok([...findTv.devices.values()].some(d => d.host === '127.0.0.1')); findTv.devices.clear(); tv.close(); s.close(); web.close(); web.closeAllConnections();
});
