'use strict';
// Messages, titles and party invites sent straight to one friend. They travel through ntfy.sh, a free public relay, as sealed letters it cannot read.
// The relay forgets a letter after some hours, so each one is sent again until the friend's Couchside says it arrived.
// When both Couchsides are open, letters go through the meeting points instead, which is instant. ntfy.sh is for friends who are away.
const crypto = require('crypto'), L = require('./core/letters'), invite = require('./core/invite'), gift = require('./core/addon-share'); const RELAY = process.env.COUCHSIDE_RELAY || 'https://ntfy.sh', HOUR = 3600e3, AGAIN = 5 * HOUR, GIVE_UP = 30 * 24 * HOUR;
// d: { store, profile() or null, emit, seal, unseal, fetch?, meet?: the meeting points }
module.exports = function createPost(d) {
  const { store } = d, ask = d.fetch || fetch; let run = null, last = 0, busy = Promise.resolve();
  const who = () => { const p = d.profile(); if (!p) throw new Error('Choose a profile first.'); if (p.kid) throw new Error('Messages are for grown-ups’ profiles.'); if (!p.fid) p.fid = crypto.randomUUID(); p.friends ||= []; p.inbox ||= []; return p; };
  const box = p => p.post ||= { key: null, chats: {}, out: [], asks: [], had: [], since: 0 }, keys = p => p.post?.key ? d.unseal(p.post.key) : null;
  function mine(p) { const b = box(p); let k = keys(p); if (!k) { k = L.make(); b.key = d.seal(k); if (!b.key) throw new Error('Windows could not protect your friend code. Restart your PC and try again.'); store.save(); start(); } return k; }
  const friend = (p, key) => p.friends.find(f => f.key === key), tell = () => d.emit('post', null);
  // ---- sending ----
  async function carry(p, x) { // x: one letter waiting in the outbox
    const k = keys(p); if (!k) return false; const text = body(p, x); if (Buffer.byteLength(text) > 4000) { x.big = true; return false; } // the relay turns longer ones into files
    try { const r = await ask(`${RELAY}/${L.box(x.to)}`, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'content-type': 'text/plain' }, body: text }); if (!r.ok) throw new Error(String(r.status)); x.tried = Date.now(); x.ok = true; return true; } catch { x.tried = Date.now() - AGAIN + 60e3 * Math.min(30, x.fails = (x.fails || 0) + 1); return false; }
  }
  const slowly = f => busy = busy.then(f, f).catch(() => { }); // one after another, as the relay asks
  // Straight to a friend who is there now. Nobody can tell from here if they are, so a letter to keep still goes the slow way when no answer comes
  const QUICK = 4500, topic = key => 'cl/' + L.box(key), body = (p, x) => L.seal(keys(p), x.to, { id: x.id, n: p.name, f: p.fid, v: 3, at: x.at, ...x.letter });
  const quick = (p, x) => { if (!d.meet?.up || !keys(p)) return false; const b = body(p, x); return Buffer.byteLength(b) < 20000 && d.meet.say(topic(x.to), b) > 0; };
  function put(p, to, letter, keep = true, live = false) { const x = { id: crypto.randomUUID(), to, at: Date.now(), letter, tried: 0 }; if (keep) { const b = box(p); b.out = [...b.out, x].slice(-200); store.save(); } const slow = () => slowly(async () => { const ok = await carry(p, x); store.soon(); if (keep) tell(); return ok; }); if (!quick(p, x)) slow(); else if (keep) { x.tried = Date.now(); const t = setTimeout(() => { if (box(p).out.includes(x)) slow(); }, d.quick || QUICK); t.unref?.(); } else if (!live) slow(); return x; }
  const told = new Map(), asked = new Map();
  const due = () => { const p = d.profile(); if (!p?.post?.key || p.kid) return; const b = p.post, now = Date.now(); b.out = b.out.filter(x => now - x.at < GIVE_UP && !x.big); for (const x of b.out) if (now - x.tried > AGAIN) { x.tried = now; slowly(() => carry(p, x)); } };
  // ---- receiving ----
  function take(p, body, live = false) {
    const k = keys(p), b = box(p); let got; try { got = L.unseal(k, body); } catch { return; } const { from, letter: m } = got; if (!m || typeof m !== 'object' || from === k.x || !/^[\w-]{8,40}$/.test(m.id || '')) return; const name = invite.str(m.n, 24) || 'A friend', f = friend(p, from);
    if (m.k === 'ack') { const x = b.out.find(x => x.id === m.of && x.to === from); if (x) { b.out = b.out.filter(y => y !== x); const c = (b.chats[from] || []).find(c => c.id === m.of); if (c && !c.got) { c.got = true; c.gotAt = Math.min(Date.now(), Number(m.at) || Date.now()); } store.soon(); tell(); } return; }
    if (b.had.includes(m.id)) { if (f) put(p, from, { k: 'ack', of: m.id }, false, live); return; } if (!f && m.k !== 'hello') return; // only friends can write
    b.had = [...b.had, m.id].slice(-600); const fid = /^[\w-]{8,40}$/.test(m.f || '') ? m.f : null; if (f) { if (fid) f.fid = fid; if (!f.named) f.name = name; if (m.v >= 2) f.v = Math.min(3, m.v); }
    if (m.k === 'hello') { if (f) { f.back = true; b.out = b.out.filter(x => !(x.to === from && x.letter.k === 'hello')); } else if (b.no?.includes(from)) return; else b.asks = [{ key: from, fid, name, at: Date.now() }, ...b.asks.filter(a => a.key !== from)].slice(0, 20); if (!f) d.emit('post-new', { kind: 'ask', name }); }
    // What add-ons a friend uses: asked for by hand, answered only when the owner of the list lets friends see it
    else if (m.k === 'wares?') { if (Date.now() - Number(m.at) > 15 * 60e3 || Date.now() - (told.get(from) || 0) < 15e3) return; told.set(from, Date.now()); if (p.shareAddons === false || !d.wares) put(p, from, { k: 'wares', off: 1 }, false, live); else d.wares().then(l => put(p, from, { k: 'wares', l }, false, live)).catch(() => { }); return; }
    else if (m.k === 'wares') { f.wares = m.off ? { at: Date.now(), off: true } : { at: Date.now(), l: gift.readWares(m.l) }; store.soon(); d.emit('post-wares', { key: from }); return; }
    // They have seen everything up to this message
    else if (m.k === 'read') { const l = b.chats[from] || [], i = l.findIndex(c => c.me && c.id === m.of), at = Math.min(Date.now(), Number(m.at) || Date.now()); f.back = true; for (const c of l.slice(0, i + 1)) if (c.me && !c.read) { c.read = at; if (!c.got) { c.got = true; c.gotAt = at; } } b.out = b.out.filter(x => !l.slice(0, i + 1).some(c => c.id === x.id)); }
    else {
      f.back = true; const c = m.c ? invite.content(m.c) : null, text = typeof m.t === 'string' ? m.t.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, 1000) : ''; let link = null; if (m.k === 'party' && typeof m.l === 'string') try { const l = invite.read(m.l); if (l.kind === 'party') link = m.l; } catch { /* a broken invite is only a message */ } const g = m.a ? gift.read(m.a) : null; if (!text && !c && !link && !g) return;
      const at = Math.min(Date.now(), Number(m.at) || Date.now()); b.chats[from] = [...(b.chats[from] || []), { id: m.id, text, content: c, link, ...(g && { addon: g }), at, new: true }].slice(-150); if (c && m.k !== 'party') p.inbox = [{ id: crypto.randomUUID(), from: f.name, content: c, note: text || null, at }, ...p.inbox.filter(x => JSON.stringify(x.content) !== JSON.stringify(c))].slice(0, 40); d.emit('post-new', { kind: link ? 'party' : g ? 'addon' : c ? 'title' : 'text', key: from, name: f.name, text: text.slice(0, 140), title: g ? g.n : c ? invite.nameOf(c) : null, link });
    }
    if (f) put(p, from, { k: 'ack', of: m.id }, false, live); store.save(); tell();
  }
  const line = (p, l) => { let j = null; try { j = JSON.parse(l); } catch { return; } if (j?.event !== 'message' || typeof j.message !== 'string') return; const b = box(p); if (Number(j.time) > b.since) b.since = Number(j.time); take(p, j.message); };
  // Keeps listening while the profile is open: first what waited, then whatever comes
  async function listen(me) {
    let wait = 2000; while (run === me) {
      const p = me.p, k = keys(p); if (!k) return; const since = p.post.since ? Math.max(p.post.since - 60, Math.floor(Date.now() / 1000) - 12 * 3600) : '12h'; me.stop = new AbortController(); let quiet = setTimeout(() => me.stop.abort(), 100e3);
      try { const r = await ask(`${RELAY}/${L.box(k.x)}/json?since=${since}`, { signal: me.stop.signal }); if (!r.ok) throw new Error(String(r.status)); let buf = ''; const dec = new TextDecoder(); for await (const chunk of r.body) { if (run !== me) return; clearTimeout(quiet); quiet = setTimeout(() => me.stop.abort(), 100e3); wait = 2000; buf += dec.decode(chunk, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { line(p, buf.slice(0, i)); buf = buf.slice(i + 1); } if (buf.length > 2e5) buf = ''; } } catch { /* tried again below */ } finally { clearTimeout(quiet); me.stop.abort(); }
      if (run !== me) return; await new Promise(r => { me.wake = r; setTimeout(r, wait).unref?.(); }); wait = Math.min(wait * 2, 5 * 60e3);
    }
  }
  function stop() { const r = run; run = null; r?.stop?.abort(); r?.wake?.(); r?.off?.(); }
  // Nobody is asked anything until this profile has a code
  function start() { const p = d.profile(); if (run && run.p === p) return; stop(); if (!p || p.kid || !p.post?.key || !keys(p)) return; run = { p }; run.off = d.meet?.listen(topic(keys(p).x), t => { if (run?.p === p) take(p, t, true); }); listen(run).catch(() => { }); due(); }
  const timer = setInterval(due, 60e3); timer.unref?.();
  const state = () => { const p = who(), b = box(p), waiting = new Set(b.out.filter(x => x.letter.k !== 'read').map(x => x.id)); return { code: p.post.key ? L.codeOf(keys(p)?.x || '') : null, asks: b.asks, friends: p.friends.filter(f => f.key).map(f => { const c = b.chats[f.key] || []; return { key: f.key, name: f.name, back: !!f.back, unread: c.filter(m => m.new).length, last: c.at(-1) ? { at: c.at(-1).at, me: !!c.at(-1).me, text: c.at(-1).text || (c.at(-1).addon ? `Add-on: ${c.at(-1).addon.n}` : c.at(-1).content ? invite.nameOf(c.at(-1).content) : 'Watch party') } : null }; }), waiting: waiting.size }; };
  function befriend(p, key, name, named) { const old = p.friends.find(f => f.key === key) || p.friends.find(f => !f.key && f.name.toLowerCase() === String(name || '').toLowerCase()); if (old) { old.key = key; if (named) old.named = true; } else p.friends.unshift({ fid: null, key, name: name || 'New friend', ...(named && { named: true }), at: Date.now() }); p.friends = p.friends.slice(0, 60); }
  const chat = (p, key) => { const b = box(p), out = new Set(b.out.filter(x => !x.ok).map(x => x.id)); return (b.chats[key] || []).map(({ new: n, ...m }) => ({ ...m, ...(m.me && { state: m.read && p.receipts !== false ? 'read' : m.got ? 'got' : out.has(m.id) ? 'waiting' : 'sent' }) })); };
  const api = {
    postState: () => { const p = d.profile(); return !p || p.kid ? null : state(); },
    postCode: () => { const p = who(); return L.codeOf(mine(p).x); },
    postAdd(code, name) { const p = who(), k = mine(p), key = L.readCode(code); if (key === k.x) throw new Error('That is your own code. Send it to a friend, and paste theirs here.'); const n = invite.str(name, 24), known = friend(p, key); if (known) throw new Error(`${known.name} is already on your list.`); box(p).no = (box(p).no || []).filter(k => k !== key); const a = box(p).asks.find(a => a.key === key); befriend(p, key, n || a?.name, !!n); if (a) { const f = friend(p, key); f.back = true; if (a.fid) f.fid = a.fid; } box(p).asks = box(p).asks.filter(a => a.key !== key); store.save(); put(p, key, { k: 'hello' }); return state(); },
    postAccept(key) { const p = who(), b = box(p), a = b.asks.find(a => a.key === key); if (!a) return state(); befriend(p, key, a.name); const f = friend(p, key); f.back = true; if (a.fid) f.fid = a.fid; b.asks = b.asks.filter(x => x.key !== key); store.save(); put(p, key, { k: 'hello' }); return state(); },
    // Asks every friend, or one, what add-ons they use. What they said before is there at once
    postWares(key) { const p = who(); if (p.post?.key) for (const f of p.friends) if (f.key && (!key || f.key === key) && Date.now() - (asked.get(f.key) || 0) > 20e3) { asked.set(f.key, Date.now()); put(p, f.key, { k: 'wares?' }, false); } return { on: p.shareAddons !== false, friends: p.friends.filter(f => f.key).map(f => ({ key: f.key, name: f.name, old: !!f.v && f.v < 3, ...(f.wares || {}) })) }; },
    postWaresOn: () => who().shareAddons !== false,
    postWaresShow(on) { const p = who(); p.shareAddons = !!on; store.save(); return p.shareAddons; },
    postDecline(key) { const p = who(), b = box(p); b.asks = b.asks.filter(a => a.key !== key); if (/^[\w-]{43}$/.test(key)) b.no = [key, ...(b.no || []).filter(k => k !== key)].slice(0, 200); store.save(); return state(); }, // and is not asked again
    postName(key, name) { const p = who(), f = friend(p, key), n = invite.str(name, 24); if (f && n) { f.name = n; f.named = true; store.save(); } return state(); },
    // seen: the conversation is really on screen. Only then does it count as read
    postChat(key, seen = true) { const p = who(), f = friend(p, key); if (!f) throw new Error('That friend is no longer on your list.'); const l = chat(p, key); const fresh = (box(p).chats[key] || []).filter(m => m.new); if (seen && fresh.length) { for (const m of fresh) delete m.new; if (p.receipts !== false && f.v >= 2) { const b = box(p); b.out = b.out.filter(x => !(x.to === key && x.letter.k === 'read')); put(p, key, { k: 'read', of: fresh.at(-1).id }); } store.soon(); tell(); } return { name: f.name, back: !!f.back, messages: l }; },
    postSend(key, { text, content, link, addon } = {}) {
      const p = who(), f = friend(p, key); if (!f) throw new Error('That friend is no longer on your list.'); const t = String(text || '').trim().slice(0, 1000), c = content ? invite.content(content) : null; if (content && !c) throw new Error('This one cannot be shared.'); const g = addon ? gift.read(addon) : null; if (addon && !g) throw new Error('This add-on cannot be sent.'); if (!t && !c && !link && !g) throw new Error('Type a message first.'); mine(p);
      const x = put(p, key, { k: link ? 'party' : g ? 'addon' : c ? 'title' : 'text', ...(t && { t }), ...(g && { a: g }), ...(c && !link && { c }), ...(link && { l: link }) }), b = box(p); b.chats[key] = [...(b.chats[key] || []), { id: x.id, me: true, text: t, content: c, ...(g && { addon: g }), party: !!link, at: x.at }].slice(-150); store.save(); return chat(p, key);
    },
    postForget(key) { const p = who(), b = box(p); p.friends = p.friends.filter(f => f.key !== key); delete b.chats[key]; b.out = b.out.filter(x => x.to !== key); store.save(); return state(); },
  };
  return { api, start, stop, take, flush: () => busy };
};
