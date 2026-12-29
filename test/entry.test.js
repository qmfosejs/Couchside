'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const E = require('../src/core/entry'), { Owner, fresh, load } = require('../src/entry-owner'), P = require('../src/core/problems');
const DAY = 864e5, NOW = Date.UTC(2027, 0, 10), A = fresh(), B = fresh(), key = load(A.key), dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'entry-')), id = n => Buffer.alloc(8, n);
const seal = v => 'S' + Buffer.from(JSON.stringify(v)).toString('base64'), unseal = v => { try { return JSON.parse(Buffer.from(v.slice(1), 'base64')); } catch { return null; } };
const reply = (body, status = 200, at = NOW) => new Response(body, { status, headers: { date: new Date(at).toUTCString() } }), down = () => { throw new TypeError('fetch failed'); };
const list = (counter, off = [], k = key, issued = NOW) => E.makeList(k, { counter, off: off.map(E.hashOf), issued });
function pc(o = {}) { const d = o.dir || dir(), c = { t: NOW, get: down }, notes = [], e = new E.Entry({ file: path.join(d, 'entry.json'), keys: [A.pub, B.pub], urls: ['a', 'b'], seal, unseal, now: () => c.t, fetch: async u => c.get(u), note: t => notes.push(t), ...o }); return { e, c, d, notes }; }

test('codes: only whole ones from the right key, found inside any message', () => {
  const c = E.makeCode(key, id(1), NOW), keys = [A.pub]; assert.equal(c.length, 107); assert.equal(E.readCode(E.makeCode(key, id(1), +new Date(2027, 0, 10, 22)), keys).day, Date.UTC(2027, 0, 10)); // the day where it was made
  assert.equal(E.readCode(`Hi!\n> ${c.slice(0, 40)}\n> ${c.slice(40, 90)}\r\n${c.slice(90)}\n\nsee you, bye`, keys).code, c);
  assert.equal(E.readCode(`CS1-abcdefghijk INVITE-soon ${c}, ok?`, keys).code, c); // next to a friend code
  for (let i = 7; i < 107; i += 9) { const x = c.slice(0, i) + (c[i] === 'A' ? 'B' : 'A') + c.slice(i + 1); assert.equal(E.readCode(x, keys), null); }
  for (const x of ['', null, undefined, {}, c.slice(0, 80), 'INVITE-', 'x'.repeat(1e6), 'INVITE-'.repeat(2e4)]) assert.equal(E.readCode(x, keys), null);
  assert.equal(E.readCode(c, [B.pub]), null); assert.equal(E.readCode(c, []), null); assert.ok(E.readCode(E.makeCode(load(B.key), id(2), NOW), [A.pub, B.pub]));
});
test('a list never passes for a code, nor the other way around', () => {
  const l = JSON.parse(list(5)), c = Buffer.from(E.makeCode(key, id(1), NOW).slice(7), 'base64url');
  assert.equal(E.readCode('INVITE-' + Buffer.concat([Buffer.from(l.p, 'base64url').subarray(0, 11), Buffer.from(l.s, 'base64url')]).toString('base64url'), [A.pub]), null);
  assert.equal(E.readList(JSON.stringify({ p: c.subarray(0, 11).toString('base64url'), s: c.subarray(11).toString('base64url') }), [A.pub]), null);
  assert.equal(E.readList(list(5), [B.pub]), null); assert.equal(E.readList('x'.repeat(3e5), [A.pub]), null); assert.equal(E.readList('{', [A.pub]), null); assert.equal(E.readList(list(5, [id(1)]), [A.pub]).off.length, 1);
});
test('people from before are marked once, new ones never', () => {
  const old = pc({ existing: () => true }); assert.equal(old.e.state().friend, true); assert.equal(pc({ dir: old.d, existing: () => false }).e.state().friend, true);
  const n = pc({ existing: () => false }); assert.equal(n.e.state().friend, false); assert.equal(pc({ dir: n.d, existing: () => true }).e.state().friend, false); // profiles made later do not count
  const bad = dir(); fs.writeFileSync(path.join(bad, 'entry.json'), '{"v":1,'); assert.equal(pc({ dir: bad, existing: () => true }).e.state().friend, true);
});
test('the number of the list only goes up', async () => {
  const { e, c, notes } = pc(), go = t => { c.get = () => reply(t); return e.check(); };
  assert.equal(await go(list(10, [id(1)])), 'good'); assert.equal(await go(list(9)), 'paused'); assert.equal(e.list().counter, 10);
  assert.equal(await go(list(10, [id(1)])), 'good'); assert.equal(await go(list(10, [id(2)])), 'paused'); assert.equal(notes.length, 1); assert.deepEqual(e.list().off, [E.hashOf(id(1))]);
  assert.equal(await go(list(11, [], load(fresh().key))), 'paused'); c.get = u => u === 'a' ? reply(list(12)) : reply(list(14)); assert.equal(await e.check(), 'good'); assert.equal(e.list().counter, 14);
  c.get = u => u === 'a' ? down() : reply(list(15)); assert.equal(await e.check(), 'good'); c.get = () => reply('z'.repeat(5e5)); assert.equal(await e.check(), 'paused'); assert.equal(e.list().counter, 15);
});
test('fourteen days count only while nobody answers', async () => {
  const { e, c } = pc(); c.get = () => reply(list(1), 200, c.t); await e.check(); const step = async (days, get) => { c.t += days * DAY; c.get = get; await e.check(); return e.state().due; };
  assert.equal(await step(13, down), false); assert.equal(await step(1, down), true); assert.equal(e.state().allowed, true); assert.equal(await step(0, () => reply(list(1), 200, c.t)), false);
  assert.equal(await step(10, down), false); assert.equal(await step(60, () => reply('', 404)), false); assert.equal(await step(3, () => reply('', 503)), false); assert.equal(await step(5, down), true);
  await step(0, () => reply(list(1), 200, c.t)); await step(12, down); assert.equal(await step(-365, down), false); assert.equal(await step(365 + 2, down), true); // a clock set back wins nothing
  const real = c.t; c.t += 3650 * DAY; await e.check(); assert.equal(e.state().due, true); c.t = real; assert.equal(await step(0, () => reply(list(1), 200, real)), false); assert.equal(await step(1, down), false); // ten years ahead, then right again
});
test('using a code, switching it off, and errors that never lock anybody out', async () => {
  const { e, c, d } = pc(), code = E.makeCode(key, id(3), NOW); assert.throws(() => e.use('hello'), /no invite code/); assert.throws(() => e.use('CS1-abc'), /friend code/); assert.throws(() => e.use(code.slice(0, 60)), /not complete/);
  assert.equal(e.use(`x ${code}`).code, true); assert.ok(!fs.readFileSync(path.join(d, 'entry.json'), 'utf8').includes(code)); assert.equal(pc({ dir: d }).e.state().code, true);
  c.get = () => reply(list(2, [id(3)])); await e.check(); assert.equal(e.state().off, true); assert.equal(e.state().allowed, true); assert.throws(() => e.use(code), /switched off/);
  assert.throws(() => pc({ seal: () => null }).e.use(code), /was not saved/); assert.deepEqual(pc({ keys: [], existing: () => true }).e.state(), { on: false, allowed: true, friend: true }); assert.equal(await pc({ keys: [] }).e.check(), null);
  const odd = pc({ unseal: () => { throw new Error('x'); } }); odd.e.s.code = 'S?'; assert.equal(odd.e.state().allowed, true); const full = pc({ file: path.join(__filename, 'entry.json') }); assert.equal(full.e.state().allowed, true); assert.ok(full.notes.length);
  assert.ok(!P.clean(`Bad thing with ${code} here`).includes(code.slice(7, 40)));
});
const SAVE = o => async t => { o.text = t; return true; }, boss = (o = {}) => { const d = o.dir || dir(), c = { t: NOW, get: () => reply('', 404) }; return { d, c, w: new Owner({ dir: d, seal, unseal, urls: ['a', 'b'], keys: [], link: 'https://example.com', now: () => c.t, fetch: async u => c.get(u), ...o }) }; }, PW = 'a long password';
test('owner: key, backup, invites', async () => {
  const { w, d } = boss(), f = {}; await assert.rejects(w.make('short', SAVE(f)), /12 characters/); await w.make(PW, async () => false); assert.equal(w.here(), false); // cancelled: nothing is kept
  let s = await w.make(PW, SAVE(f)); assert.ok(E.goodKey(s.pub) && E.goodKey(s.spare) && s.pub !== s.spare); await assert.rejects(w.make(PW, SAVE(f)), /already/);
  s = w.add('  Sam  '); const m = w.message(s.made); assert.equal(m, w.message(s.made)); assert.ok(E.readCode(m, [s.pub])); assert.throws(() => w.add(' '), /who/);
  const raw = fs.readFileSync(path.join(d, 'owner.json'), 'utf8'); assert.ok(!/key":"MC4/.test(raw) && !raw.includes('spareKey')); assert.ok(!f.text.includes(s.pub)); assert.ok(!('key' in s));
  const n = boss(); await assert.rejects(n.w.restore(f.text, 'wrong password 1'), /does not fit/); await assert.rejects(n.w.restore('{}', PW), /not a Couchside/); assert.equal(n.w.here(), false);
  const spare = await n.w.restore(f.text, PW, true); assert.equal(spare.pub, s.spare); const later = {}; await w.backup(PW, SAVE(later)); await assert.rejects(boss().w.restore(later.text, PW, true), /spare/); assert.equal((await boss().w.restore(later.text, PW)).people[0].name, 'Sam');
  assert.throws(() => boss({ dir: d, unseal: () => null }).w.add('X'), /could not open/); assert.match(boss({ dir: d, unseal: () => null }).w.state().broken, /backup/);
});
test('owner: an old backup never lowers the number and never switches anybody on again', async () => {
  const a = boss(), first = {}, l1 = {}, l2 = {}; const s = await a.w.make(PW, SAVE(first)), keys = [s.pub]; const sam = a.w.add('Sam').made, old = {}; await a.w.backup(PW, SAVE(old));
  a.c.t += DAY; const kim = a.w.add('Kim').made; a.w.turn(sam, true); a.w.turn(kim, true); assert.equal(a.w.state().waiting, true); await a.w.list(async () => false); assert.equal(a.w.state().waiting, true);
  const r = await a.w.list(SAVE(l1)); assert.equal(r.saved, true); assert.equal(r.waiting, false); const one = E.readList(l1.text, keys); assert.equal(one.off.length, 2);
  a.c.get = () => reply(l1.text); await a.w.list(SAVE(l2)); assert.ok(E.readList(l2.text, keys).counter > one.counter); // twice in the same minute
  for (const back of [0, -900 * DAY]) { // the new PC may even have a wrong clock
    const b = boss(), out = {}; b.c.t = NOW + back; await b.w.restore(old.text, PW); b.c.get = down; await assert.rejects(b.w.list(SAVE(out)), /UNSEEN/); b.c.get = u => u === 'b' ? reply(l2.text) : down();
    await b.w.list(SAVE(out)); const l = E.readList(out.text, keys); assert.ok(l.counter > E.readList(l2.text, keys).counter); assert.equal(l.off.length, 2); assert.equal(b.w.state().people[0].off, true); // Kim is not in the old backup, and still off
    b.c.t = NOW + 5 * DAY; b.w.turn(sam, false); b.c.get = () => reply(out.text); await b.w.list(SAVE(out)); assert.equal(E.readList(out.text, keys).off.length, 1); // on purpose is fine
  }
});
test('this patch leaves the parts that friends rely on alone', () => {
  const src = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); for (const f of ['src/post.js', 'src/party.js', 'src/party-app.js', 'src/remote.js', 'src/relay.js', 'src/updates.js', 'src/core/letters.js', 'src/core/link.js', 'src/core/kid-api.js', 'src/core/addons.js', 'ui/player.js']) assert.ok(!/INVITE-|entry(Use|State)|owner(State|Add|Turn)/.test(src(f)), f);
  assert.ok(!/allowed/.test(src('src/main.js').split('\n').filter(l => /entry\./.test(l)).join())); // nothing asks whether somebody may come in
});
