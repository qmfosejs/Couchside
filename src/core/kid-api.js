'use strict';
// Kid profiles at the core of the app: every request a kid profile makes comes through guard(), which refuses anything not listed here.
const { Ratings, ALL, MOVIE, TV } = require('./ratings'), kids = require('./kids'), locks = require('./locks'), services = require('./services');
const { getJson } = require('./addons'), { newest } = require('./youtube'), { normTitle } = require('./merge');
const DAY = 864e5, today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const LISTS = [['movie', 'Animation', 0], ['movie', 'Animation', 50], ['movie', 'Family', 0], ['movie', 'Family', 50], ['movie', 'Family', 100], ['series', 'Animation', 0], ['series', 'Animation', 50], ['series', 'Family', 0], ['series', 'Family', 50], ['series', 'Documentary', 0], ['movie', 'Documentary', 0]];

// s: { store, emit, current(), entry(item), view(entry), refOf(entry), index(), meta(entry), search(q), youtube(profileId), seal, unseal, key() }
const plain = x => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
module.exports = function createKidApi(s) {
  const { store, emit } = s, data = store.data; data.rated ||= {}; data.kidSafe ||= {}; const tries = new locks.Tries(data, () => store.save());
  const R = new Ratings({ all: data.rated, save: () => store.soon(), meta: i => s.meta(s.entry(i)), key: () => s.key() }), served = new Map(), pools = new Map(); let session = 0;
  const kidOf = id => store.profile(id)?.kid || null, now = () => kidOf(s.current()), anyKids = () => data.profiles.some(p => p.kid);

  // ---- the parent code ----
  const parentOk = () => Date.now() < session, needParent = () => { if (data.parent && !parentOk()) throw new Error('PARENT'); };
  function checkParent(code) { if (!data.parent) return true; tries.check('parent'); if (!locks.fits(data.parent, code)) { tries.wrong('parent'); throw new Error('That is not the parent code.'); } tries.right('parent'); session = Date.now() + 10 * 60e3; return true; }
  function setParent(code) { data.parent = locks.make(code); const back = locks.spare(); data.parentBack = locks.make(back); store.save(); session = Date.now() + 10 * 60e3; return back; }
  // Which question a profile asks before it opens: its own password, the parent code, or nothing
  const lockOf = p => p.lock ? 'own' : data.parent && anyKids() && !p.kid ? 'parent' : null;
  function open(id, code) {
    const p = store.profile(id); if (!p) return; const l = lockOf(p); if (l && id !== s.current()) { if (l === 'parent') { if (!parentOk()) { if (code === undefined) throw new Error('PARENT'); checkParent(code); } } else { if (code === undefined) throw new Error('LOCKED'); tries.check(id); const master = data.parent && p.kid && locks.fits(data.parent, code); if (!master && !locks.fits(p.lock, code)) { tries.wrong(id); throw new Error('That is not the right password.'); } tries.right(id); } }
    if (p.kid) session = 0; // the parent code has to be typed again from a kid profile
  }
  // Anyone may change their own profile. Everyone else's, and anything about kids, needs the parent code once there is one
  function mayChange(id, patch) { const p = store.profile(id); if (!anyKids() && !p?.kid && !patch?.kid) { if (p?.lock && id !== s.current()) throw new Error('This profile has a password. Open it first, then change it in its own Settings.'); return; } if (id && id === s.current() && !p?.kid && !patch?.kid) return; needParent(); }

  // ---- titles ----
  const allowed = (e, k) => { if (!e || e.type === 'tv' || e.type === 'channel') return false; const v = e.ref ? e : s.view(e), r = R.of(v); return !!r && k.ratings.includes(r.r) && !k.blocked.includes(v.ref) && !v.live; };
  const settle = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]);
  async function allow(item, k) { const v = s.view(s.entry(item)); if (!R.known(v)) await settle(R.many([v]), 12000); if (!allowed(v, k)) throw new Error(R.of(v) ? 'This one is not on your list. Ask a grown-up.' : 'This one has no age rating yet. Ask a grown-up.'); return v; }
  // Everything that could be shown, before ratings are looked at: { e, on: Set of services }
  async function pool(k) {
    const key = JSON.stringify([k.services, k.more]), kept = pools.get(key); if (kept?.until > Date.now()) return kept.value; const by = new Map(), put = (e, on) => { if (!e || e.type === 'tv') return; const x = by.get(e) || by.set(e, { e, on: new Set() }).get(e); if (on) x.on.add(on); };
    let failed = 0; const jobs = k.services.map(id => services.catalog(id, s.index()).then(r => r.rows.filter(x => x.label !== 'Coming soon').forEach(row => row.items.forEach(e => put(e, id))), () => { failed++; }));
    if (k.more || !k.services.length) jobs.push(...LISTS.map(([type, genre, skip]) => getJson(`https://v3-cinemeta.strem.io/catalog/${type}/top/genre=${genre}${skip ? `&skip=${skip}` : ''}.json`, { ttl: 6 * 3600e3, timeout: 20000 }).then(r => (r.metas || []).forEach(m => put(s.index().add({ ...m, type }, null))), () => { failed++; })));
    await Promise.all(jobs); const value = [...by.values()]; if (value.length) pools.set(key, { value, until: Date.now() + (failed ? 5 * 60e3 : 3 * 3600e3) }); return value;
  }
  let rating = null; // titles still being looked up, so a page can say so
  function rateAll(k, list) {
    const todo = list.map(x => s.view(x.e)).filter(v => !R.known(v)); if (!todo.length) return Promise.resolve(); if (rating) return rating.p; let last = 0; const tell = done => { if (done || Date.now() - last > 4000) { last = Date.now(); emit('kid-more', !!done); } };
    // The likeliest first: animation and family before the rest
    todo.sort((a, b) => /animation|family/i.test((b.genres || []).join()) - /animation|family/i.test((a.genres || []).join())); const me = rating = { left: todo.length }; me.p = R.many(todo, () => { me.left--; tell(); }).catch(() => { }).finally(() => { rating = null; tell(true); }); return me.p;
  }
  async function home(page, k = now()) {
    const all = await pool(k), type = e => e.type === 'movie' ? 'movie' : 'series'; await settle(rateAll(k, all), 6000);
    const good = all.filter(x => allowed(x.e, k) && (page === 'home' || type(x.e) === page)).map(x => ({ ...x, v: s.view(x.e) })).map(x => ({ ...x, r: R.of(x.v).r })).map(x => ({ ...x, fit: kids.suits(x.v, x.r, k) })).filter(x => x.fit > 0), used = new Set(), rows = [];
    const score = x => x.fit * 2 + (Number(x.v.rating) || 6) / 5, add = (label, l, least = 3, id) => { const items = l.filter(x => !used.has(x.v.ref)).sort((a, b) => score(b) - score(a)).slice(0, 24); if (items.length < least) return; items.forEach(x => used.add(x.v.ref)); rows.push({ label, id, items: items.map(x => ({ ...x.v, rated: x.r })) }); };
    add('Picked for you', good.filter(x => Number(x.v.rating) >= 7 || !x.v.rating).sort((a, b) => score(b) - score(a)).slice(0, 18), 1, 'top');
    for (const id of k.services) { const on = good.filter(x => x.on.has(id)); add(`On ${services.SERVICES.find(x => x.id === id).name}`, on, 2, `on:${id}`); }
    for (const t of kids.TOPICS) if (t.match) add(t.name, good.filter(x => t.match.test(`${x.v.name} ${x.v.description || ''}`)), 3, t.id);
    for (const g of ['Animation', 'Adventure', 'Comedy', 'Family', 'Fantasy']) add(g === 'Animation' ? 'Cartoons' : g, good.filter(x => (x.v.genres || []).includes(g)), 3, g.toLowerCase());
    add('More to watch', good, 1, 'more'); return { rows, checking: rating ? rating.left : 0 };
  }
  async function find(q, k = now()) {
    q = String(q || '').trim().slice(0, 80); if (!q) return []; let l = (await s.search(q)).filter(e => e.type !== 'tv').slice(0, 24); if (!k.more && k.services.length) { const own = new Set((await pool(k)).filter(x => x.on.size).map(x => x.e)); for (const g of await Promise.allSettled(k.services.map(id => services.search(id, q, s.index())))) if (g.status === 'fulfilled') g.value.forEach(e => own.add(e)); l = [...new Set([...l, ...own].filter(e => own.has(e) && plain(e.name).includes(plain(q)) || l.includes(e) && own.has(e)))].slice(0, 24); }
    await settle(R.many(l.map(s.view)), 9000); return l.filter(e => allowed(e, k)).map(e => ({ ...s.view(e), rated: R.of(s.view(e)).r }));
  }

  // ---- YouTube ----
  const give = (list, id = s.current()) => { const set = served.get(id) || served.set(id, new Set()).get(id); for (const v of list) set.add(v.id); return list; };
  async function judge(v, k, y) { // a video nobody picked the channel of
    if (!kids.looksSafe(v, k)) return false; const c = data.kidSafe[v.id]; if (c && Date.now() - c[1] < 30 * DAY) return !!c[0];
    const html = await y.fetchPage(`https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}&hl=en`).catch(() => null); if (!html) return false; const ok = kids.pageSafe(html); data.kidSafe[v.id] = [ok ? 1 : 0, Date.now()]; const all = Object.keys(data.kidSafe); if (all.length > 3000) for (const x of all.slice(0, 500)) delete data.kidSafe[x]; store.soon(); return ok;
  }
  async function videos(k = now(), id = s.current()) {
    if (!k.yt.on) return { rows: [] }; const y = s.youtube(id), rows = [], used = new Set(), uniq = l => l.filter(v => !used.has(v.id) && used.add(v.id)), feeds = async cs => (await newest(y, cs, 40)).videos.filter(v => kids.looksFine(v, k));
    const packs = kids.packChannels(k), [mine, ...sets] = await Promise.all([k.yt.channels.length ? feeds(k.yt.channels) : [], ...packs.map(t => feeds(t.channels))]);
    if (mine.length) rows.push({ id: 'mine', label: 'Your channels', items: uniq(mine) }); packs.forEach((t, i) => { const l = uniq(sets[i]); if (l.length) rows.push({ id: t.id, label: t.name, items: mix(l) }); });
    await Promise.all(k.yt.add.slice(0, 8).map(async w => { const l = (await y.search(`${w} for kids`).catch(() => [])).filter(v => kids.looksSafe(v, k)).slice(0, 16), ok = []; let n = 0; await Promise.all([0, 1, 2, 3].map(async () => { while (n < l.length) { const v = l[n++]; if (await judge(v, k, y)) ok.push(v); } })); const items = uniq(l.filter(v => ok.includes(v))); if (items.length) rows.push({ id: `add:${w}`, label: w[0].toUpperCase() + w.slice(1), items }); }));
    rows.forEach(r => give(r.items, id)); return { rows };
  }
  // Channels take turns, so one that uploads a lot does not fill the row
  function mix(l) { const by = new Map(); for (const v of l) (by.get(v.channelId) || by.set(v.channelId, []).get(v.channelId)).push(v); const out = [], q = [...by.values()]; for (let i = 0; out.length < l.length; i++) for (const c of q) if (c[i]) out.push(c[i]); return out; }
  async function allowVideo(v, k, id = s.current()) {
    if (!k.yt.on || !/^[\w-]{11}$/.test(v?.id || '')) throw new Error('This video is not on your list. Ask a grown-up.'); if (served.get(id)?.has(v.id) && kids.looksFine({ title: v.title || '', channel: v.channel }, k)) return;
    // Anything else, such as one from Continue watching, is looked up again rather than taken at its word
    const y = s.youtube(id), html = await y.fetchPage(`https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}&hl=en`), at = /"(?:externalChannelId|channelId)":"(UC[\w-]{22})"/.exec(html)?.[1], own = at && kids.approved(k).has(at); if (!(own && kids.looksFine({ title: v.title || '', channel: v.channel }, k)) && !(k.yt.add.length && await judge({ ...v, title: v.title || '' }, k, y))) throw new Error('This video is not on your list. Ask a grown-up.'); give([v], id);
  }

  // ---- TV time ----
  const usedToday = p => { const d = new Date(), w = p.watch?.[`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`]; return w ? w.t + w.y : 0; };
  const limit = k => k.daily ? k.daily * 60 + (k.extra?.day === today() ? k.extra.min * 60 : 0) : 0;
  function time(p = store.profile(s.current())) { const k = p?.kid; if (!k) return null; const l = limit(k), left = l ? Math.max(0, l - usedToday(p)) : null; return { up: isUp(p), until: k.until || 0, left, daily: k.daily }; }
  // Once time is up it stays up, through a restart too. A daily limit starts fresh the next day
  function isUp(p) { const k = p.kid; if (k.up && k.upDay !== today() && k.upWhy === 'day') k.up = false; if (!k.up) { const why = k.until && Date.now() >= k.until ? 'timer' : limit(k) && usedToday(p) >= limit(k) ? 'day' : null; if (why) { k.up = true; k.upWhy = why; k.upDay = today(); k.until = 0; store.save(); } } return !!k.up; }
  function more(minutes, code) { const p = store.profile(s.current()), k = p?.kid; if (!k) throw new Error('This is not a kid profile.'); checkParent(code); session = 0; k.up = false; k.until = minutes > 0 && minutes < 1000 ? Date.now() + minutes * 60e3 : 0; if (k.daily) k.extra = { day: today(), min: minutes > 0 && minutes < 1000 ? Math.ceil(usedToday(p) / 60) - k.daily + minutes : 1440 }; store.save(); return time(p); }

  // ---- what the app can ask for ----
  const pub = p => p.kid ? { ...p.kid, extra: undefined } : null;
  const api = {
    parentState: () => ({ set: !!data.parent, ok: parentOk() }),
    parentCheck: code => checkParent(code),
    parentSetup(code) { if (data.parent) needParent(); return setParent(code); },
    parentForgot(back, code) { tries.check('back'); if (!locks.fits(data.parentBack, String(back).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(.{4})/, '$1-'))) { tries.wrong('back'); throw new Error('That is not the spare code. It is the one you wrote down when you made the parent code.'); } tries.right('back'); return setParent(code); },
    parentDone: () => { session = 0; },
    setPassword(id, word, old) { const p = store.profile(id); if (!p) return; if (p.lock && !(parentOk() && p.kid)) { tries.check(id); if (!locks.fits(p.lock, old)) { tries.wrong(id); throw new Error('The old password is not right.'); } tries.right(id); } else if (!p.lock) mayChange(id); if (word) p.lock = locks.make(word); else delete p.lock; store.save(); return !!p.lock; },
    kidOptions: () => ({ presets: kids.PRESETS, movie: MOVIE.filter(r => r !== 'NC-17'), tv: TV, services: services.SERVICES.map(({ id, name, color }) => ({ id, name, color })), topics: kids.TOPICS.map(t => ({ id: t.id, name: t.name, channels: t.channels })) }),
    kidCreate(p, kid) { if (!data.parent) throw new Error('Make a parent code first.'); needParent(); const made = store.createProfile({ ...p, fresh: false }); made.kid = kids.tidy(kid); made.theme = 'kids'; made.pip = false; made.hidden = []; store.save(); home('home', made.kid).catch(() => { }); return made.id; },
    kidSave(id, kid) { needParent(); const p = store.profile(id); if (!p?.kid) throw new Error('This is not a kid profile.'); p.kid = { ...kids.tidy(kid, p.kid), up: p.kid.up, upWhy: p.kid.upWhy, upDay: p.kid.upDay }; served.delete(id); store.save(); return pub(p); },
    kidGet(id) { needParent(); const p = store.profile(id); return p?.kid ? { id: p.id, name: p.name, color: p.color, pic: p.pic || null, theme: p.theme, lock: !!p.lock, kid: pub(p) } : null; },
    kidTopics: () => { const k = now(); return kids.TOPICS.filter(t => !k || !k.yt.on || k.yt.topics.includes(t.id)).map(({ id, name }) => ({ id, name })); },
    kidList: () => data.profiles.filter(p => p.kid).map(p => ({ id: p.id, name: p.name, color: p.color, pic: p.pic || null, kid: pub(p), today: usedToday(p) })),
    async kidHeld(id) { needParent(); const p = store.profile(id); if (!p?.kid) return { titles: [], checking: 0 }; const all = await pool(p.kid); rateAll(p.kid, all); return { checking: rating ? rating.left : 0, titles: all.map(x => s.view(x.e)).filter(v => R.known(v) && !R.of(v)).slice(0, 200) }; },
    kidRate(item, r) { needParent(); R.set(s.view(s.entry(item)), r); return r; },
    kidBlock(id, ref, on) { needParent(); const k = kidOf(id); if (!k) return; k.blocked = on ? [...new Set([...k.blocked, String(ref)])].slice(-500) : k.blocked.filter(x => x !== ref); store.save(); },
    ratingOf: async item => { const v = s.view(s.entry(item)); if (!R.known(v)) await settle(R.many([v]), 9000); return R.of(v); },
    async kidChannels(q) { needParent(); const vs = await s.youtube(s.current() || data.profiles[0].id).search(q), by = new Map(); for (const v of vs) if (v.channelId && !by.has(v.channelId)) by.set(v.channelId, { id: v.channelId, name: v.channel, title: v.title, thumb: v.thumb }); return [...by.values()].slice(0, 8); },
    kidHome: page => home(['movie', 'series'].includes(page) ? page : 'home'), kidSearch: q => find(q), kidVideos: () => videos(), kidTime: () => time(), kidMore: more,
    kidTimer(minutes, code) { const k = now(); if (!k) return; checkParent(code); session = 0; k.until = minutes > 0 ? Date.now() + Math.min(720, minutes) * 60e3 : 0; store.save(); return time(); },
  };

  // ---- the gate ----
  const ASK = 'Ask a grown-up to do this from their own profile.';
  const FREE = new Set(['profiles', 'selectProfile', 'leaveProfile', 'parentState', 'parentCheck', 'parentForgot', 'kidHome', 'kidTopics', 'kidSearch', 'kidVideos', 'kidTime', 'kidMore', 'kidTimer', 'saveProgress', 'forgetProgress', 'continueCheck', 'watchStats', 'ratings', 'rate', 'look', 'keepAwake', 'stopTimer', 'stageParams', 'stageClosed', 'attempt', 'attemptState', 'placeGet', 'weatherNow', 'weatherAhead', 'streamHealth', 'streamDead', 'warmOther', 'preloadHold', 'preloadStop', 'subtitles', 'subShift', 'subtitleText', 'insideSubs', 'subTidy', 'subStyle', 'subSync', 'subFitted', 'insideAhead', 'tvSubsAhead', 'tvSubsUntil', 'subHeard', 'subtitleStyled', 'insideRaw', 'insideFonts', 'playWhy', 'versions', 'versionPick', 'versionWrong', 'insideText', 'chooseLanguage', 'controls', 'episodeProgress', 'episodeSkips', 'earGet', 'earSet', 'screenHdr', 'pcCan', 'filler', 'posterFacts', 'animeCover', 'printLoad', 'printSave', 'printArt', 'marks', 'earHeard', 'fullscreen', 'popOut', 'padUsed', 'padAsk', 'miniPad', 'miniDo', 'popOutIfAway', 'browseWhilePlaying', 'closeYouTube', 'youtubeFocus', 'youtubeImmersive', 'titleRating', 'version', 'quit', 'castDevices', 'castSearch', 'castAddress', 'castConnect', 'castLoad', 'castCommand', 'castStop', 'castShow', 'judge', 'setupDone', 'problem']);
  const EMPTY = { customRows: [], alerts: [], reminders: [], recommend: [], services: [], updateCheck: null, youtubeVotes: null, follow: false, notices: { out: [], soon: [], gone: [], history: true }, comesOut: { over: true }, partyState: null, postState: null, youtubeState: { signedIn: false, follows: [], later: [] }, firefoxState: { installed: true, signed: false, connected: false, history: true, start: false }, calendar: { events: [], waiting: [], missing: [], today: '', from: '', to: '' }, youtubeSide: null, youtubeSideOnce: null };
  const TITLE = { play: a => a[0], preloadNext: a => a[0]?.item, details: a => a[0], openStage: a => a[0]?.item };
  async function guard(method, args, run) {
    const p = store.profile(s.current()), k = p?.kid; if (!k) return run();
    if (isUp(p) && !['profiles', 'selectProfile', 'leaveProfile', 'parentState', 'parentCheck', 'parentForgot', 'kidTime', 'kidMore', 'stopTimer', 'look', 'version', 'quit', 'saveProgress', 'stageClosed', 'closeYouTube', 'keepAwake', 'fullscreen', 'kidTopics'].includes(method)) throw new Error('TV time is all up!');
    if (Object.hasOwn(EMPTY, method)) return EMPTY[method];
    if (Object.hasOwn(TITLE, method)) { await allow(TITLE[method](args), k); const out = await run(); return method === 'details' ? { ...out, trailer: null, rated: R.of(s.view(s.entry(args[0])))?.r } : out; }
    if (method === 'openYouTube') { await allowVideo(args[0], k); return run(); }
    if (method === 'toggleList') { const i = args[0]; if (i?.kind === 'youtube') await allowVideo(i.video, k); else await allow(i, k); return run(); }
    if (method === 'continueWatching') { const l = await run(), own = kids.approved(k); return l.filter(r => r.kind === 'youtube' ? k.yt.on && (own.has(r.video.channelId) || data.kidSafe[r.video.id]?.[0]) && kids.looksFine(r.video, k) : allowed(s.entry(r.item), k)); }
    if (method === 'downloads') { const x = await run(); return { ...x, list: x.list.filter(e => e.state === 'ready' && allowed(s.entry(e.item), k)), kid: true }; } // to watch, never to add or delete
    if (method === 'myList') return (await run()).filter(x => x.kind === 'youtube' ? k.yt.on && kids.looksFine(x.video, k) : allowed(s.entry(x), k));
    if (FREE.has(method)) return run(); throw new Error(ASK);
  }
  return { api, guard, open, mayChange, lockOf, isKid: id => !!kidOf(id), now, isUp, time, ratings: R, pub, resetPools: () => pools.clear() };
};
