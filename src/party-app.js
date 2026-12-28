'use strict';
// Connects watch parties to the rest of the app: the players, each profile's friends, plans, and where the group left off.
const crypto = require('crypto'), os = require('os'); const invite = require('./core/invite'), { Party, PORT } = require('./party'), { Door } = require('./upnp'), { ware } = require('./core/addon-share');
const plain = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ''), keyOf = c => !c ? null : c.kind === 'youtube' ? 'yt:' + c.video.id : `${c.item.imdb || plain(c.item.name) + (c.item.type === 'movie' ? c.item.year || '' : '')}${c.video ? `:${c.video.season ?? c.video.id}:${c.video.episode ?? ''}` : ''}`, groupKey = c => c.kind === 'youtube' ? keyOf(c) : keyOf({ ...c, video: null });
function lan() { const all = Object.entries(os.networkInterfaces()).flatMap(([n, l]) => l.filter(a => a.family === 'IPv4' && !a.internal).map(a => ({ n, a: a.address }))); const home = all.filter(x => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(x.a)), real = home.filter(x => !/vethernet|virtual|vmware|vbox|docker|wsl|tailscale|zerotier|vpn|tun|tap/i.test(x.n)); return (real[0] || home[0] || all[0])?.a || '127.0.0.1'; }
// d: { store, profile() or null, emit, now() → what plays, control(ops), overVideo(text), copy(text), local?, router?, port? }
module.exports = function createParties(d) {
  const { store } = d, who = () => { const p = d.profile(); if (!p) throw new Error('Choose a profile first.'); if (p.kid) throw new Error('Watching with friends is for grown-ups’ profiles.'); if (!p.fid) { p.fid = crypto.randomUUID(); store.save(); } p.friends ||= []; p.plans ||= []; p.inbox ||= []; p.together ||= []; return p; };
  let mine = null, waiting = null, plan = null, last = 0; // the profile the party belongs to; a link that was opened; the plan being hosted
  const me = () => { const p = store.profile(mine) || who(); return { fid: p.fid, name: p.name }; };
  const party = new Party({
    me, local: d.local || lan, router: d.router, port: d.port, relay: d.relay, emit: () => changed(), say: t => { d.emit('party-say', t); d.overVideo(t); }, openContent: async (c, at) => { const l = await read(); if (l?.key === keyOf(c) && !l.loading) { if (party.s) d.control(party.me.take(party.s, party.now())); return; } d.emit('party-open', { content: c, at }); }, apply: x => d.control(x),
    ware: () => d.ware?.(),
    met: f => { const p = store.profile(mine); if (!p || f.fid === p.fid) return; const l = p.friends, old = l.find(x => x.fid === f.fid) || l.find(x => !x.fid && plain(x.name) === plain(f.name)); if (old) Object.assign(old, f, { at: Date.now() }); else l.unshift({ ...f, at: Date.now() }); p.friends = l.slice(0, 60); store.soon(); }, read });
  async function read() {
    const n = await d.now(); if (!n?.content) return null; const c = invite.content(n.content); if (!c) return null; const s = party.state();
    // Every profile already saves its own place. This remembers the group's, with who was there
    if (s && Date.now() - last > 4000 && !n.loading && n.time > 5) { const p = store.profile(mine), others = s.members.map(m => m.name).filter(x => x !== p?.name); if (p && others.length) { last = Date.now(); const k = groupKey(c), was = p.together.find(x => x.key === k); p.together = [{ key: k, content: { ...c, art: n.art || null }, time: n.time, duration: n.duration || 0, with: [...new Set([...others, ...(was && Date.now() - was.at < 12 * 3600e3 ? was.with : [])])].slice(0, 9), at: Date.now() }, ...p.together.filter(x => x.key !== k)].slice(0, 20); store.soon(); } }
    return { key: keyOf(c), content: c, paused: !!n.paused, time: n.time || 0, loading: !!n.loading, ended: !!n.ended, tv: !!n.tv };
  }
  const state = () => { const s = party.state(); if (!s) return null; const stale = s.role === 'host' && plan && s.reach === 'open' && party.address && !plan.meet && !plan.addresses.includes(party.address); return { ...s, away: !!party.away, started: !!(party.role === 'host' ? party.lead.s.key : party.s?.key), stale }; };
  function changed() { d.emit('party', state()); }
  const clean = p => { p.plans = p.plans.filter(x => x.when > Date.now() - 12 * 3600e3); return p.plans; };
  const lists = () => { const p = who(); return { party: state(), name: p.name, friends: p.friends, plans: clean(p).map(({ key, ...x }) => x).sort((a, b) => a.when - b.when), inbox: p.inbox, together: p.together }; };
  const end = async () => { plan = null; await party.end(); mine = null; changed(); };
  async function host(content, from) { const p = who(); if (party.role === 'guest') party.leave(); mine = p.id; plan = from || null; const s = await party.host({ ...(from && { id: from.id, key: from.key, port: from.port }), content: content ? { ...invite.content(content) } : null }); return state() || s; }
  async function join(l) { const p = who(); if (party.role === 'host') await end(); mine = p.id; plan = null; await party.join(l); return state(); }
  const asInvite = x => ({ kind: 'party', host: x.host, fid: x.fid, id: x.id, key: x.key, addresses: x.addresses, meet: !!x.meet, port: x.port, when: x.when, content: x.content });
  // The router's answer is needed before the link can be sent, so it is asked for the address and let go again
  async function outside(port) { const door = new Door(); try { const r = await door.open(port, (d.local || lan)(), d.router); await door.close(); return { address: r.address }; } catch (e) { return { problem: party.why(e.message) }; } }
  const api = {
    partyState: () => { const p = d.profile(); return !p || p.kid ? null : lists(); },
    partyHost: c => host(c), partyEnd: end, partyControl: only => { party.control(only); return state(); }, partyRejoin: () => party.rejoin(),
    // In someone else's party and this title does not play here: which add-on the host uses for it. Null when it is not that
    async partyNeeds() { if (party.role !== 'guest') return null; const g = await party.askWare(), a = g && ware(g); if (!a) return null; return { ...a, host: party.hostName, have: (d.have?.() || []).some(x => x === a.m || x === a.u) }; },
    partyCopy: () => { const l = party.on && party.role === 'host' && party.link(plan?.when || 0); if (!l) throw new Error('Only the host can send invites.'); d.copy(l); return l; },
    // A link from a friend: what it is, before anything happens. Without text: the one that opened Couchside
    linkRead(text) { who(); if (text) waiting = invite.read(text); if (!waiting) return null; const { key, addresses, port, id, ...safe } = waiting; return { ...safe, title: invite.nameOf(waiting.content), mine: waiting.kind === 'party' && waiting.fid === who().fid }; },
    linkDrop: () => { waiting = null; },
    async linkAccept() {
      const p = who(), l = waiting; if (!l) throw new Error('That link is no longer here. Open it again.'); if (l.kind === 'share') { waiting = null; p.inbox = [{ id: crypto.randomUUID(), from: l.from, content: l.content, at: Date.now() }, ...p.inbox.filter(x => keyOf(x.content) !== keyOf(l.content))].slice(0, 40); store.save(); return { kind: 'share', content: l.content }; }
      if (l.fid === p.fid) throw new Error('That is your own invite. Send it to a friend.');
      if (l.when > Date.now() + 10 * 60e3) { waiting = null; p.plans = [...clean(p).filter(x => x.id !== l.id), { ...l, mine: false }]; if (l.fid && !p.friends.some(f => f.fid === l.fid)) p.friends.unshift({ fid: l.fid, name: l.host, at: Date.now() }); store.save(); changed(); return { kind: 'plan', when: l.when }; }
      const s = await join(l); waiting = null; return { kind: 'party', party: s };
    },
    shareCopy: c => { const l = invite.share(who().name, c); d.copy(l); return l; },
    inboxRemove: id => { const p = who(); p.inbox = p.inbox.filter(x => x.id !== id); store.save(); return lists(); },
    togetherRemove: key => { const p = who(); p.together = p.together.filter(x => x.key !== key); store.save(); return lists(); },
    friendAdd: name => { const p = who(), n = invite.str(name, 24); if (!n) throw new Error('Type a name first.'); if (p.friends.some(f => plain(f.name) === plain(n))) throw new Error(`${n} is already on your list.`); p.friends.unshift({ fid: null, name: n, at: 0 }); p.friends = p.friends.slice(0, 60); store.save(); return lists(); },
    friendRemove: i => { const p = who(); p.friends = p.friends.filter((f, n) => i.fid ? f.fid !== i.fid : f.name !== i.name); store.save(); return lists(); },
    async planMake(c, when) {
      const p = who(); when = Number(when); if (!(when > Date.now() + 60e3)) throw new Error('Pick a time that is still to come.'); if (when > Date.now() + 366 * 864e5) throw new Error('Pick a time within the next year.'); const port = d.port?.() || PORT, o = party.role === 'host' ? { address: party.address, problem: party.problem } : d.relay ? {} : await outside(port);
      const x = { id: crypto.randomUUID(), key: crypto.randomBytes(32).toString('base64'), host: p.name, fid: p.fid, port, meet: !!d.relay, addresses: [...new Set([o.address, (d.local || lan)()].filter(Boolean))], when, content: c ? invite.content(c) : null, mine: true }; clean(p).push(x); store.save(); d.copy(invite.party(x)); changed(); return { when, problem: o.problem || null };
    },
    planCopy: id => { const x = who().plans.find(x => x.id === id && x.mine); if (!x) throw new Error('That plan is gone.'); d.copy(invite.party({ ...x, host: who().name })); },
    planRemove: id => { const p = who(); p.plans = p.plans.filter(x => x.id !== id); store.save(); changed(); return lists(); },
    async planStart(id) { const x = who().plans.find(x => x.id === id); if (!x) throw new Error('That plan is gone.'); return x.mine ? host(x.content, x) : join(asInvite(x)); },
  };
  // “Starts now” for the plans of whoever is watching
  const told = new Set(), timer = setInterval(() => { const p = d.profile(); if (!p || p.kid) return; for (const x of p.plans || []) for (const [k, at] of [['soon', x.when - 10 * 60e3], ['now', x.when]]) { const id = x.id + k; if (Date.now() >= at && Date.now() < at + (k === 'soon' ? 9 : 30) * 60e3 && !told.has(id)) { told.add(id); const { key, ...safe } = x; d.emit('party-due', { ...safe, now: k === 'now', title: invite.nameOf(x.content) }); } } }, 5000); timer.unref?.();
  return { api, party, state, end, opened(text) { try { waiting = invite.read(text); d.emit('party-link'); } catch (e) { d.emit('party-say', e.message); } }, profileChanged: id => { if (party.on && id !== mine) end().catch(() => { }); } };
};
