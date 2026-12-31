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

const C = require('../src/cast'), net = require('node:net'), T = '_googlecast._tcp.local';
const says = (id, ips) => ({ answers: [{ type: 'PTR', name: T, data: `${id}.${T}` }], additionals: [{ type: 'SRV', name: `${id}.${T}`, data: { target: `${id}.local`, port: 8009 } }, { type: 'TXT', name: `${id}.${T}`, data: [Buffer.from('id=' + id), Buffer.from('fn=Den'), Buffer.from('ca=5')] }, ...ips.map(data => ({ type: 'A', name: `${id}.local`, data }))] });
test('a TV with a network of its own: the address it spoke from comes first, and none is forgotten', () => {
  C.heard(says('two', ['192.168.1.20', '192.168.49.1']), '192.168.1.20'); const d = C.devices.get('two'); a.equal(d.host, '192.168.1.20'); a.deepEqual([...d.hosts].sort(), ['192.168.1.20', '192.168.49.1']);
  C.heard(says('moved', ['192.168.1.30']), '192.168.1.30'); C.heard(says('moved', ['192.168.1.31']), '192.168.1.31'); a.equal(C.devices.get('moved').host, '192.168.1.31', 'the newest address first');
  C.heard(says('relayed', ['192.168.1.40']), '192.168.1.1'); a.equal(C.devices.get('relayed').host, '192.168.1.40', 'a router that passes the answer on is not the TV'); for (const k of ['two', 'moved', 'relayed']) C.devices.delete(k);
});
test('every address is also tried over the connection that shares its network', () => {
  const all = [{ name: 'NordLynx', address: '10.5.0.2', netmask: '255.255.0.0' }, { name: 'Wi-Fi', address: '192.168.1.5', netmask: '255.255.255.0' }];
  a.deepEqual(C.ways({ host: '192.168.1.20', hosts: ['192.168.1.20', '192.168.49.1'] }, all), [{ host: '192.168.1.20' }, { host: '192.168.1.20', localAddress: '192.168.1.5' }, { host: '192.168.49.1' }]); a.match(C.lost('Den', all), /VPN may be in the way \(NordLynx\)/); a.doesNotMatch(C.lost('Den', [all[1]]), /VPN/);
});
test('an address that does not work is passed over, a TV that wakes up late is still found, and one that is off is not', async () => {
  const s = net.createServer(c => c.destroy()); await new Promise(ok => s.listen(0, '127.0.0.1', ok)); const port = s.address().port, o = { ms: 400, rest: 150, all: [] };
  a.equal((await C.reach('x', { host: '127.0.0.9', hosts: ['127.0.0.9', '127.0.0.1'], port }, o)).host, '127.0.0.1'); await new Promise(ok => s.close(ok));
  const late = net.createServer(c => c.destroy()); setTimeout(() => late.listen(port, '127.0.0.1'), 100); a.equal((await C.reach('x', { host: '127.0.0.1', port }, o))?.host, '127.0.0.1'); await new Promise(ok => late.close(ok)); a.equal(await C.reach('x', { host: '127.0.0.1', port }, { ...o, rounds: 2 }), null);
});
test.after(() => setTimeout(() => process.exit(), 300).unref());
