'use strict';
// Everything Couchside does that is the same on a PC and on a phone. Each app passes in its own way of
// saving secrets, reaching YouTube and playing video.
const watched = require('./watched'), turns = require('./turns'), addons = require('./addons'), { TitleIndex, group, normTitle } = require('./merge'), { rank, alikeCopy } = require('./streams'), alerts = require('./alerts'), language = require('./language'), { votes } = require('./votes');
const { YouTube, newest } = require('./youtube'), google = require('./google'), { COLORS } = require('./store'), smart = require('./smart'), skips = require('./skips'), gemini = require('./gemini'), filler = require('./filler'), episode = require('./episode'), { Marks } = require('./marks'), { Facts } = require('./facts'), sync = require('./sync'), link = require('./link');

// d: { store, emit, encrypt(text), decrypt(text), youtubePage(profileId, url), prepare(stream, options), toVtt, country, onProfile(id), forgetProfile(id), clearLogin(), here }
const checkup = require('./checkup'), health = require('./health'), weather = require('./weather'), parks = require('./parks'), marvel = require('./marvel'), featured = require('./featured'), createAhead = require('./ahead'), sooner = require('./sooner'), M = require('./music'), W = require('./twitch'), services = require('./services'), history = require('./history'), calendar = require('./calendar'), when = require('./when'), createKidApi = require('./kid-api');
module.exports = function createShared(d) {
const { store, emit, ears = { get: () => ({ heard: [], songs: [], marks: {} }), set() { } } } = d; let index = new TitleIndex(), current = null, hdrScreen = false, pcPlays = null, reading = false, aheadDay = { day: '', n: 0 }; const plays = new Map(), writing = new Map();
const KEPT = 25 * 864e5, wasOpened = s => { const t = s?.kind === 'direct' && torrentOf(s); if (!t) return; const all = store.data.opened ||= {}; delete all[t]; all[t] = Date.now(); for (const k of Object.keys(all).slice(0, -600)) delete all[k]; store.soon?.(); };
const oursFirst = l => {
  const a = l[0], all = store.data.opened; if (!all || a?.kind !== 'direct' || a.live || a.saved) return l; const ours = x => x.kind === 'direct' && Date.now() - (all[torrentOf(x)] || 0) < KEPT; if (ours(a)) return l;
  const k = l.findIndex(x => ours(x) && x.resolution === a.resolution && x.fit === a.fit && x.ep === a.ep && !x.waiting && !x.poor === !a.poor && !x.heavy === !a.heavy && !x.disc && !x.burned === !a.burned && !x.upscaled === !a.upscaled && alikeCopy(x, a) && !(a.size > 0 && x.size > 0 && x.size < a.size * .75)); return k > 0 ? [l[k], ...l.filter((_, n) => n !== k)] : l;
};
// ---- shaping data for the interface ----
const refOf = e => `${group(e.type)}|${e.imdb || e.ids[0].id}`;
const view = e => ({ ref: refOf(e), type: e.type, name: e.name, live: addons.isLive(e.type), year: e.year, imdb: e.imdb, ids: e.ids, sources: e.sources, poster: e.poster, ...(e.posters?.length && { posters: e.posters }), background: e.background, logo: e.logo, description: e.description, genres: e.genres, rating: e.rating });
function entry(item) { // an item from the interface, or saved earlier, back to its merged entry
  const found = index.get(item.ref); if (found) return found;
  let e; for (const i of item.ids) e = index.add({ ...item, id: i.id, type: i.type, imdb_id: item.imdb }, null);
  for (const s of item.sources || []) if (!e.sources.includes(s)) e.sources.push(s);
  return e;
}
const factCache = new Map();
async function facts(item) { // genres, cast and story for one title
  if (factCache.has(item.ref)) return factCache.get(item.ref);
  const e = entry(item), m = e.genres.length && e.cast.length && e.description ? null : await addons.fetchMeta(store.data.addons, e).catch(() => null);
  const f = { genres: e.genres.length ? e.genres : [].concat(m?.genres || m?.genre || []), cast: e.cast.length ? e.cast : [].concat(m?.cast || []).slice(0, 6), director: e.director.length ? e.director : [].concat(m?.director || []), description: e.description || m?.description || item.description || '' };
  if (f.genres.length) factCache.set(item.ref, f); return f;
}
const profile = () => { const p = store.profile(current); if (!p) throw new Error('Choose a profile first.'); return p; };
// What this profile disliked on YouTube: single videos, and whole channels. No row offers them again
const unwanted = p => { const all = Object.values(p.ratings || {}).filter(r => r.value < 0), l = all.filter(r => r.kind === 'channel').map(r => r.channel), ids = new Set(all.filter(r => r.kind === 'youtube').map(r => r.video.id)), from = new Set(l.map(c => c.id)), names = new Set(l.map(c => String(c.name || '').toLowerCase()).filter(Boolean)); return { video: v => ids.has(v.id), channel: v => v.channelId ? from.has(v.channelId) : names.has(String(v.channel || '').toLowerCase()) }; };
const welcome = (p, list) => { const no = unwanted(p); return (list || []).filter(v => !no.video(v) && !no.channel(v)); }, notHidden = (p, list) => { const no = unwanted(p); return (list || []).filter(v => !no.channel(v)); };
const kids = createKidApi({ store, emit, current: () => current, entry: i => entry(i), view: e => view(e), index: () => index, meta: e => addons.fetchMeta(store.data.addons, e), search: q => addons.searchTitles(store.data.addons, q, index), youtube: id => youtube(id), key: () => d.ratingsKey?.() || unseal(store.data.tmdb) || null });
// What this title is watched with: its own choice, then the one for anime, then the one for everything
const isAnime = (m, item, e) => item?.metaType === 'anime' || e.type === 'anime' || !!m && filler.isAnime(m) || (e.ids || []).some(i => /^(kitsu|mal|anilist|anidb):/.test(i.id)), modeFor = (p, e, anime) => p.langs?.[refOf(e)] || anime && p.langAnime || p.lang || 'english';
// "2h 38min", "158 min" or "2:38:00" in minutes
const lengthOf = t => { t = String(t || ''); const c = /^(\d+):(\d\d)(?::\d\d)?$/.exec(t), h = /(\d+)\s*h/i.exec(t), m = /(\d+)\s*m/i.exec(t), n = c ? c[1] * 60 + +c[2] : (h ? h[1] * 60 : 0) + (m ? +m[1] : 0) || (/^\d+$/.test(t) ? +t : 0); return n > 3 && n < 600 ? n : 0; };
const aimFor = mbps => mbps >= 150 ? 'best' : mbps >= 40 ? 'balanced' : 'fast';
// What was opened lies in the person's TorBox, or another service, for about a month. It is used again before one more is added there: the same
// movie for someone else at home, or the next episode out of a whole season. Only the number of the torrent is kept, and only on this PC
const torrentOf = s => s?.infoHash || (s?.kind === 'direct' && !s.saved && !s.headers && /(?:^|[/=:])([a-f0-9]{40})(?=[/?&:.]|$)/i.exec(decode(s.url))?.[1].toLowerCase()) || null, decode = u => { try { return decodeURIComponent(u || ''); } catch { return u || ''; } };
// HDR first? When this screen shows it, unless the profile says otherwise
const wantsHdr = (p, screen) => p?.hdr === 'always' || p?.hdr !== 'never' && screen;
const publicProfile = p => ({ padFull: !!p.padFull, even: p.even !== false, tvQuality: p.tvQuality || 'auto', discord: p.discordUser && p.discord || 'off', discordName: p.discordUser?.name || null, receipts: p.receipts !== false, hello: p.hello || 'on', chime: p.chime !== false, shopHour: p.shopHour || 'auto', tone: p.tone || 'theme', sideWidth: p.sideWidth || 400, shopWeather: p.shopWeather !== false, id: p.id, name: p.name, color: p.color, maxResolution: p.maxResolution, hdr: p.hdr || 'auto', aim: p.aim || 'balanced', skip: p.skip || 'auto', noFiller: !!p.noFiller, hero: p.hero || null, sidebar: p.sidebar !== false && !p.kid, pip: p.pip !== false && !p.kid, votes: p.votes !== false && !p.kid, ask: !!p.ask && !p.kid, hidden: p.hidden || [], rows: p.rows || {}, rowsOld: p.rowsOld || null, theme: p.theme || 'classic', kid: p.kid ? kids.pub(p) : null, lock: kids.lockOf(p), hasPassword: !!p.lock, up: !!p.kid && kids.isUp(p), posters: p.posters || 'theme', services: p.services || services.DEFAULTS, fresh: !!p.fresh, lang: p.lang || 'english', langAnime: p.langAnime || null, pic: p.pic || null });
const customCache = new Map();
// Counts time that really passed while the video moved forward: pauses and jumps add nothing
let lastSeen = null;
function countWatching(kind, key, time, what) {
  const now = Date.now(), l = lastSeen; lastSeen = { key, time, now, who: current };
  if (!(l && l.key === key && l.who === current && now - l.now < 45e3)) return; const secs = Math.min((now - l.now) / 1000, Math.max(0, time - l.time));
  if (kind === 't') return store.addWatch(current, kind, secs, new Date(), what); store.addWatch(current, kind, secs); if (secs > 0) youtubeKind(current, key).then(k => store.addWhat(l.who, `yt:${k}`, secs));
}
// What sort of video it is, such as Music or Howto & Style, read from its YouTube page once
const kindsAsked = new Map();
function youtubeKind(who, id) {
  const had = store.profile(who)?.seen?.[id]?.cat; if (had) return Promise.resolve(had); if (kindsAsked.size > 300) kindsAsked.clear();
  if (!kindsAsked.has(id)) kindsAsked.set(id, youtube(who)._page(`/watch?v=${encodeURIComponent(id)}`).then(t => { const m = /"category":"((?:[^"\\]|\\.)*)"/.exec(t), k = m ? JSON.parse(`"${m[1]}"`).replace(/^Howto/, 'How-to').slice(0, 40) : 'Other'; const r = store.profile(who)?.seen?.[id]; if (r) r.cat = k; return k; }).catch(() => 'Other'));
  return kindsAsked.get(id);
}
// What an add-on does, since many never get a row of their own
const gives = m => {
  const has = n => (m.resources || []).some(r => (r.name || r) === n), rows = (m.catalogs || []).some(c => !(c.extra || []).some(e => e.isRequired) && !c.extraRequired?.length);
  return [rows && 'Adds rows to browse', has('stream') && 'Finds videos when you press Play', has('subtitles') && 'Adds subtitles', !rows && !has('stream') && !has('subtitles') && has('meta') && 'Adds details about titles'].filter(Boolean).join('. ');
};
const publicAddons = () => store.data.addons.map(a => ({ url: a.url, name: a.manifest.name, description: a.manifest.description || '', logo: a.manifest.logo || null, gives: gives(a.manifest), enabled: a.enabled !== false, fromAccount: !!a.fromAccount, ...(d.home && store.data.addonHomes?.[require('./inside-home').idOf(a.url)] && { home: true }) }));
const youtube = id => new YouTube(url => d.youtubePage(id, url));
// ---- each profile's own YouTube account ----
const seal = v => d.encrypt(JSON.stringify(v));
const unseal = v => { try { return v ? JSON.parse(d.decrypt(v)) : null; } catch { return null; } };
const mineOf = new Map(), twitches = new Map(); function twitch(p) { if (!d.twitchClient) return null; if (!twitches.has(p.id)) twitches.set(p.id, new W.Twitch({ client: d.twitchClient, tokens: unseal(p.twitch), save: t => { p.twitch = t ? seal(t) : null; store.save(); }, fetch: d.twitchFetch || fetch })); return twitches.get(p.id); }
const accounts = new Map(), music = new M.Music(d.music || {});
const tunes = () => { const p = profile(); return p.music ||= { stations: [], taste: {}, recent: [] }; }, song = s => { if (!s || !/^[\w-]{11}$/.test(s.id || '')) throw new Error('This song could not be found.'); const t = (x, n) => String(x || '').slice(0, n); return { id: s.id, title: t(s.title, 140), artist: t(s.artist, 100), duration: Number(s.duration) || 0, thumb: `https://i.ytimg.com/vi/${s.id}/hqdefault.jpg`, channelId: /^UC[\w-]{22}$/.test(s.channelId || '') ? s.channelId : null, ...(/^https:\/\/is\d-ssl\.mzstatic\.com\//.test(s.art || '') && { art: t(s.art, 400) }) }; };
function account(p) {
  if (!accounts.has(p.id)) { const s = unseal(p.google); accounts.set(p.id, s?.refresh ? new google.Account(s.client, s.refresh, p.laterList, id => { p.laterList = id; store.soon(); }) : null); }
  return accounts.get(p.id);
}
const dropGoogle = (p, keepClient) => { mineOf.delete(p.id); const s = unseal(p.google); p.google = keepClient && s ? seal({ client: s.client }) : null; accounts.delete(p.id); store.save(); };
const needAccount = () => { const a = account(profile()); if (!a) throw new Error('Connect this profile’s YouTube account in Settings first.'); return a; };
function resetTitles() { index = new TitleIndex(); kids?.resetPools(); }
function saveKey(key) { store.data.authKey = key ? d.encrypt(key) : null; sessionKey = key; email = null; }
let sessionKey = null;
let wares = null; const asked = new Map(), askModels = new Map(); let askRest = 0; // answers of the last hour, and until when Gemini is left alone
// Titles that Gemini named, found for real. One that no add-on knows is left out, so nothing made up is ever shown
async function titlesNamed(list) {
  const main = store.data.addons.filter(a => a.enabled !== false && /(^|\.)cinemeta\.strem\.io$|^v\d-cinemeta\./.test((() => { try { return new URL(a.url).hostname; } catch { return ''; } })())), out = new Array(list.length); let spare = 6;
  const fit = (l, t) => l.filter(e => !addons.isLive(e.type) && (e.type === 'movie') === (t.type === 'movie') && normTitle(e.name) === normTitle(t.name)).map(e => ({ e, off: t.year && parseInt(e.year) ? Math.abs(parseInt(e.year) - t.year) : 1 })).filter(x => x.off <= 2).sort((a, b) => a.off - b.off)[0]?.e;
  const jobs = list.map((t, i) => [t, i]); await Promise.all(Array.from({ length: 8 }, async () => { for (let j; (j = jobs.shift());) { const [t, i] = j; let e = main.length ? fit(await addons.searchTitles(main, t.name, index).catch(() => []), t) : null; if (!e && (!main.length || spare-- > 0)) e = fit(await addons.searchTitles(store.data.addons, t.name, index).catch(() => []), t); out[i] = e; } }));
  const had = new Set(); return out.filter(e => e && !had.has(refOf(e)) && had.add(refOf(e)));
}
const sureOf = l => l.filter(s => s.ep !== -1 && !s.waiting).length; // the ones that may start by themselves. Never one that the service has to download first: each try would start a download there, and a few of those fill it up
function versionsOf(ref) { const all = profile().versions ||= {}, m = all[ref] || {}; delete all[ref]; all[ref] = m; m.good ||= {}; m.bad ||= {}; m.packs ||= []; for (const k of Object.keys(all).slice(0, -300)) delete all[k]; return m; }
const tries = []; let tryNo = 0; // the last versions played, kept only in memory because their addresses can hold account keys
function noteTry(p, s, i) { if (s.kind === 'youtube') return null; const t = { id: ++tryNo, token: p.token, i, at: Date.now(), title: p.title, addon: s.addon, kind: s.kind, from: s.kind === 'torrent' ? 'the torrent' : checkup.serviceOf(s.url) || checkup.host(s.url), resolution: s.resolution, size: s.size, seeds: s.seeds, state: 'starting', stalls: 0, took: 0, duration: 0, s }; tries.unshift(t); tries.length = Math.min(tries.length, 20); return t; }
// Is it this PC, rather than the video? Two unrelated places are asked
const online = () => Promise.any(['https://speed.cloudflare.com/__down?bytes=0', 'https://www.gstatic.com/generate_204'].map(u => fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(5000) }).then(r => { if (!r.ok) throw new Error(); return true; }))).catch(() => false);
// What this PC plays by itself, told by the page. The first time it is known, it goes into the log with the graphics card
let told = '';
function takePc(caps) {
  const l = (Array.isArray(caps?.video) ? caps.video : []).filter(x => typeof x === 'string' && x.length < 12).slice(0, 20); if (!l.length) return; pcPlays = l;
  if (told !== String(l)) { told = String(l); Promise.resolve(d.graphics?.()).catch(() => null).then(g => d.playNote?.('this PC', { plays: l.filter(x => x !== 'h265'), ...g })); }
}
// Add-ons go by a title's IMDb number. One that came without it is looked up by its name, and only taken when name, kind and year all fit and nothing else does
async function numberFor(e) {
  if (e.imdb || addons.isLive(e.type) || addons.isFile(e) || !e.name) return null;
  const like = (await addons.searchTitles(store.data.addons, e.name, index).catch(() => [])).filter(x => x.imdb && x.type === e.type && normTitle(x.name) === normTitle(e.name)), y = parseInt(e.year), fit = y ? like.filter(x => Math.abs(parseInt(x.year) - y) <= 1) : like, ids = [...new Set(fit.map(x => x.imdb))]; return ids.length === 1 ? ids[0] : null;
}
async function findPlay(item, video, who = null) {
  const e = entry(item), targets = [];
  const add = (type, id) => { if (id && !targets.some(t => t.type === type && t.id === id)) targets.push({ type, id }); };
  if (video) {
    add(item.metaType || e.type, video.id);
    if (e.imdb && video.season) add('series', `${e.imdb}:${video.season}:${video.episode}`);
  } else {
    if (e.imdb) add(e.type, e.imdb);
    e.ids.forEach(i => add(i.type, i.id)); add(e.type, item.defaultVideoId);
  }
  const me = who ? store.profile(who) : profile(); if (!me) throw new Error('This profile is gone.');
  // A copy saved on this PC plays without asking anyone
  const saved = !who && d.saved?.(refOf(e), video?.id || null); if (saved) return { title: e.name + (video ? `, season ${video.season} episode ${video.episode}` : ''), asked: 1, said: [], live: false, streams: [saved], original: saved.original || null, mode: modeFor(profile(), e, saved.anime || saved.original === 'ja' && item.metaType === 'anime'), list: [saved], target: targets.find(t => /^tt/.test(t.id)) || targets[0], episode: video ? { season: video.season, episode: video.episode } : null };
  let [got, meta] = await Promise.all([addons.fetchStreams(store.data.addons, targets), addons.fetchMeta(store.data.addons, e).catch(() => null)]);
  if (!got.asked && !addons.ownStreams(meta, video?.id).length) { const n = await numberFor(e); if (n && (!video || video.season > 0)) { targets.push(video ? { type: 'series', id: `${n}:${video.season}:${video.episode}` } : { type: e.type, id: n }); got = await addons.fetchStreams(store.data.addons, targets); } }
  const own = video ? addons.ownStreams(meta, video.id) : [], { streams } = got, asked = got.asked + (own.length ? 1 : 0), said = own.length ? [...got.said, { name: meta.by.manifest.name, state: 'answered' }] : got.said;
  if (!addons.isLive(e.type)) marks.learn(markKey(e), streams);
  const want = video?.season > 0 ? { show: e.name, season: video.season, episode: video.episode, videos: episodesOf(meta), anime: item.metaType === 'anime' || e.type === 'anime' || filler.isAnime(meta) || (e.ids || []).some(i => /^(kitsu|mal|anilist|anidb):/.test(i.id)) } : null; if (want) episode.mark(streams, want, me.versions?.[refOf(e)]); streams.push(...own); // the very file that was picked, so nothing to guess
  const mode = modeFor(me, e, isAnime(meta, item, e)), original = language.original(meta, item.metaType === 'anime' ? 'anime' : e.type);
  const minutes = lengthOf(meta?.runtime || e.runtime) || (video ? isAnime(meta, item, e) ? 24 : 45 : 0);
  return { minutes, title: e.name + (video ? `, season ${video.season} episode ${video.episode}` : ''), asked, said, live: addons.isLive(e.type), ref: refOf(e), want, streams, original, mode, list: rank(streams, me.maxResolution, mode, original, wantsHdr(me, hdrScreen), pcPlays, { aim: me.aim, minutes }), target: targets.find(t => /^tt/.test(t.id)) || targets[0], episode: video ? { season: video.season, episode: video.episode } : null };
}
const reason = async p => checkup.why({ online: p.streams.some(s => s.kind === 'elsewhere' || s.kind === 'notice') || p.said?.some(x => x.state === 'answered' || x.state > 0) || await online(), connected: !!readKey(), able: addons.active(store.data.addons).filter(x => (x.manifest.resources || []).some(r => (r.name || r) === 'stream') && !/^(WatchHub|Local Files|Public Domain)/i.test(x.manifest.name)).map(x => x.manifest.name), asked: p.asked, said: p.said, live: p.live, notices: p.streams.filter(s => s.kind === 'notice'), elsewhere: [...new Set(p.streams.filter(s => s.kind === 'elsewhere').map(s => s.addon))].filter(Boolean) });
const markKey = e => e.imdb || refOf(e);
const marks = new Marks({ file: d.marksFile, busy: () => Date.now() - watching < 45000 || !current, pause: d.marksPause ?? 7000, tell: x => emit('marks', x), find: async t => { const r = await addons.fetchStreams(store.data.addons, [t]); if (!r.asked) throw new Error('No add-on to ask'); return r.streams; } });
const prints = new (require('./prints').Prints)(d.printsDir || require('path').join(require('os').tmpdir(), 'couchside-prints'), d.printHosts ? { hosts: d.printHosts } : {}); const mine2 = new (require('./addonposters').AddonPosters)({ dir: d.addonPostersDir || require('path').join(require('os').tmpdir(), 'couchside-addon-posters'), tell: x => { if (x.who === current) emit('addon-posters', x); } });
const inside = require('./inside'), within = (job, ms) => Promise.race([job, new Promise(ok => setTimeout(ok, ms, null).unref?.())]);
// Whoever watches comes first: the lines for a TV are read slowly while it plays, not at all while it loads, and no longer than somebody needs them
const readers = new Set(), readersStop = but => { for (const w of readers) if (w.now !== but) { w.stop(); readers.delete(w); } }, pace = () => { const s = d.tvState?.(); return s === 'BUFFERING' ? 0 : s === 'PLAYING' ? 2 : 4; };
const playingFile = p => p?.now ? p.now.file ||= new inside.File(p.now.media.url, p.now.media.headers) : null;
const playingInside = p => { const f = playingFile(p); return f ? p.now.inside ||= inside.open(f).catch(() => null) : null; };
const playingHash = (p, i) => { const f = p.now?.i === i ? playingFile(p) : null; return f ? within(p.now.hash ||= inside.hashOf(f).catch(() => null), 9000) : null; };
const sounds = require('./sounds'), stamp = t => { const s = Math.max(0, t); return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${(Math.floor(s % 60 * 1000) / 1000).toFixed(3).padStart(6, '0')}`; };
const oneFile = (l, by) => 'WEBVTT\n\n' + l.map(x => `${stamp(x.start + by)} --> ${stamp(Math.max(.05, x.end + by))}${x.top ? ' line:8%' : ''}\n${x.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/-->/g, '→').replace(/\n+/g, '\n')}\n`).join('\n');
const shifted = (vtt, by, speed = 1) => !by && speed === 1 || !vtt ? vtt : vtt.replace(/^((?:\d+:)?\d+:\d+\.\d+)( --> )((?:\d+:)?\d+:\d+\.\d+)/gm, (_, a, m, b) => { const f = t => stamp(t.split(':').reduce((n, x) => n * 60 + Number(x), 0) * speed + by); return f(a) + m + f(b); });
// The subtitles inside the file that fit this language, or the ones chosen by hand
async function tvTrack(p, lang, pick) { const m = await within(Promise.resolve(playingInside(p)), 9000), full = (m?.list || []).filter(t => pick?.inside === t.n || !t.partial && t.at.length), is = t => sounds.langOf(t.lang === 'eng' && /[а-яё]{3,}/i.test(t.name) ? '' : t.lang, t.name) === lang; return full.find(t => t.n === pick?.inside) || full.filter(is).sort((a, b) => !!b.main - !!a.main)[0] || null; }
async function tvWhole(p, t, from) { const now = p.now, m = await playingInside(p); if (p.now !== now) throw new Error('Another version'); readersStop(now); const all = p.now.whole ||= new Map(), had = all.get(t.n); if (had && had.state !== 'failed') return had; const w = inside.whole(p.now.file, m, t, Math.max(0, Number(from) || 0), 4, pace); w.now = now; readers.add(w); all.set(t.n, w); return w; }
const minute = (p, m, t, k, raw) => { const all = p.now.minutes ||= new Map(), id = `${t.n}|${k}|${raw}`; if (!all.has(id)) { if (all.size > 12) all.delete(all.keys().next().value); all.set(id, inside.lines(p.now.file, m, t, k * inside.STEP, (k + 1) * inside.STEP, raw, 700, 6).catch(e => { all.delete(id); throw e; })); } return all.get(id); };
const subsync = require('./subsync'), sha = t => require('crypto').createHash('sha1').update(t).digest('hex').slice(0, 20);
// Which file is playing, and which subtitles: only a short fingerprint is kept, never an address
const playing = p => p?.now?.file?.size > 1e6 ? String(p.now.file.size) : null, subKey = (key, s) => sha(`${key}|${s.url.split('?')[0]}`);
const subText = (p, n) => { const s = p.subs[n]; return s.text ||= fetch(s.url, { signal: AbortSignal.timeout(15000) }).then(async r => { if (!r.ok) throw new Error('Those subtitles could not be loaded. Pick another language.'); return r.text(); }).catch(e => { s.text = null; throw e; }); };
const placeFacts = new Facts(d.factsFile || null); let watching = 0;
const ahead = createAhead({ find: async (item, video) => { const p = await findPlay(item, video); if (!p.live) p.list = oursFirst(p.list); return p; }, warm: d.warm || (async () => ({ ok: false })), now: h => d.torrentNow ? d.torrentNow(h) : null, health });
// Summaries once came from a paid service as well. A key saved for it is deleted, with what it wrote
{ const s = store.data.ai && unseal(store.data.ai), old = store.data.summaries || {}, keep = Object.fromEntries(Object.entries(old).filter(([, x]) => x.none || x.by === 'Gemini')); if (s && s.kind !== 'gemini') store.data.ai = null; if (s && s.kind !== 'gemini' || Object.keys(keep).length !== Object.keys(old).length) { store.data.summaries = keep; store.soon(); } }
function readKey() { if (sessionKey) return sessionKey; const k = store.data.authKey; try { return k ? d.decrypt(k) : null; } catch { return null; } }
// Picks up add-ons added or removed in Stremio: at start, when coming back to Couchside, and now and then in between
let syncedAt = 0, triedAt = 0, syncProblem = null, syncing = false, skipped = [], email = null;
async function autoSync(gap) {
  const key = readKey(); if (!key || syncing || Date.now() - triedAt < gap) return; syncing = true; triedAt = Date.now();
  try {
    const fresh = await addons.accountAddons(key); if (readKey() !== key) return; // signed out meanwhile
    syncProblem = null; syncedAt = Date.now(); skipped = fresh.skipped; if (!fresh.length) return; // never empty the app over a hiccup
    const sign = l => JSON.stringify(l.map(a => [a.url, a.manifest])), old = store.data.addons.filter(a => a.fromAccount); if (sign(fresh) === sign(old)) return;
    const names = (x, y) => x.filter(a => !y.some(b => b.url === a.url)).map(a => a.manifest.name), added = names(fresh, store.data.addons), removed = names(old, fresh);
    applyAccount(key, fresh); emit('addons-changed', { added, removed });
  } catch (e) { if (/session/i.test(e.message)) { const first = !syncProblem; syncProblem = 'Stremio signed this PC out, so new add-ons are not coming in. Disconnect, then sign in again.'; if (first) emit('addons-changed', { problem: true }); } }
  finally { syncing = false; }
}
async function syncAccount(key) {
  const fresh = await addons.accountAddons(key); syncedAt = triedAt = Date.now(); syncProblem = null; skipped = fresh.skipped; return applyAccount(key, fresh);
}
function applyAccount(key, fresh) {
  const old = store.data.addons;
  for (const a of fresh) { const o = old.find(x => x.url === a.url); if (o) a.enabled = o.enabled; }
  // Add-ons pasted in by hand stay; ones removed from the Stremio account go.
  store.data.addons = [...fresh, ...old.filter(o => !o.fromAccount && !fresh.some(a => a.url === o.url))];
  saveKey(key); store.save(); resetTitles();
  return publicAddons();
}
// The next thing coming from one title: { day, at, text, on } once a date is known, { about } for only a month or a year, and which place said so
const nextUp = new Map();
async function comesOut(item) {
  const kept = nextUp.get(item.ref); if (kept?.until > Date.now()) return kept.value; const today = calendar.localDay(Date.now()), film = item.type === 'movie', e = entry(item), imdb = e.imdb || item.imdb, m = await addons.fetchMeta(store.data.addons, e).catch(() => null), ahead = { from: today, to: calendar.localDay(Date.now() + 900 * 864e5) }; let out = null, over = false, sure = true;
  if (film) {
    const day = calendar.dayOf(m?.released)?.day; const l = imdb ? await calendar.films(d.country, calendar.range(), [imdb]).catch(() => { sure = false; return []; }) : [], f = l.find(x => x.imdb === imdb); out = f && f.day >= today ? { day: f.day, at: null, text: f.text } : day && day >= today && !/-01-01$/.test(day) ? { day, at: null, text: 'Movie release' } : null;
    over = !out && !!(day && day < today || f && f.day < today || (e.year || item.year) < Number(today.slice(0, 4)));
  } else {
    const l = calendar.episodes(episodesOf(m), ahead).filter(x => !calendar.isOut(x)); out = l[0] || null; over = /ended|cancel/i.test(m?.status || '');
    if (!out && imdb) { const t = await when.tvmaze(imdb).catch(() => { sure = false; return null; }); if (t?.day) out = t; if (t?.over) over = true; }
  }
  if (!out && !over) out = await when.wikipedia(e.name, { film, year: e.year || item.year, aired: Math.max(0, ...episodesOf(m).filter(v => v.season > 0 && v.released && new Date(v.released) < new Date()).map(v => v.season)) }).catch(() => { sure = false; return null; });
  const value = out ? { day: out.day || null, at: out.at || null, text: out.text, about: out.about || null, on: out.on || null, from: out.from || null } : { over }; if (nextUp.size > 600) nextUp.clear(); nextUp.set(item.ref, { value, until: Date.now() + (sure ? 12 * 3600e3 : 10 * 60e3) }); return value;
}
const pool = async (list, n, fn) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) await fn(list[i++]); })); };
const comingUp = async (item, span) => calendar.episodes(episodesOf(await addons.fetchMeta(store.data.addons, entry(item)).catch(() => null)), span);
const fillerOf = e => { const p = profile(), ref = refOf(e), ids = new Set(store.data.filler?.[ref]?.ids || []); return { ids, hide: !!(p.filler?.[ref] ?? p.noFiller) }; };
const episodesOf = m => (m?.videos || []).filter(v => v.id).map(v => ({ id: v.id, season: v.season ?? 1, episode: v.episode ?? v.number ?? 0, name: v.name || v.title || '', overview: v.overview || v.description || '', thumb: v.thumbnail || null, released: v.released || null }))
  .sort((a, b) => (a.season || 999) - (b.season || 999) || a.episode - b.episode);


async function addDefault() { try { store.data.addons.push(await addons.loadManifest(addons.CINEMETA)); store.save(); } catch (e) { console.error('Default catalog unavailable:', e.message); } }
const api = {
  // profiles
  profiles: () => ({ profiles: store.data.profiles.map(publicProfile), colors: COLORS }),
  createProfile: p => { kids.mayChange(null, null); return publicProfile(store.createProfile(p)); },
  // Keys and buttons, for this profile
  controls: () => require('./controls').read(profile()?.controls),
  controlsSet(x) { const p = profile(), r = require('./controls').change(p.controls, x); if (r.own) p.controls = r.own; else delete p.controls; store.save(); return { now: require('./controls').read(p.controls), lost: r.lost }; },
  updateProfile: (id, patch) => { kids.mayChange(id, patch); if (patch && ['hdr', 'aim', 'maxResolution'].some(k => k in patch)) ahead.forget(); return publicProfile(store.updateProfile(id, patch)); },
  async deleteProfile(id) { kids.mayChange(id, null); const s = unseal(store.profile(id)?.google); if (s?.refresh) google.revoke(s.refresh); accounts.delete(id); store.removeProfile(id); mine2.forget(id); if (current === id) current = null; await d.forgetProfile(id); },
  leaveProfile() { if (kids.isKid(current)) { d.onProfile(current); current = null; } },
  selectProfile(id, code) { if (!store.profile(id)) throw new Error('That profile no longer exists.'); kids.open(id, code); d.onProfile(id); current = id; return publicProfile(store.profile(id)); },

  // browsing. Rows arrive as events, in order, with every title shown once per page.
  async browse(token, type, group, only) { // only: the names of the rows this page shows, so a hidden row never takes titles away from one that is seen
    const mine = index, rows = addons.catalogRows(store.data.addons, type, group).filter(r => !only || only.includes(r.label)), shown = new Set();
    const jobs = rows.map(r => addons.fetchRow(r, mine).catch(() => null));
    let failed = 0;
    for (let i = 0; i < rows.length; i++) {
      const list = await jobs[i];
      if (list === null) { failed++; continue; }
      const items = [...new Set(list.map(e => mine.get(refOf(e)) || e))].filter(e => !shown.has(e));
      items.forEach(e => shown.add(e));
      if (items.length) emit('row', { token, id: `r${i}`, label: rows[i].label, items: items.slice(0, 40).map(view) });
    }
    return { rows: rows.length, failed };
  },
  async sports() { const r = await addons.sports(store.data.addons, index); return { ...r, rows: r.rows.map(x => ({ label: x.sport, items: x.items.map(view) })) }; },
  // The few rows every page starts with
  rowLabels: type => [...new Set(addons.catalogRows(store.data.addons, type).map(r => r.label))],
  async topRow(what, type) { // 'trending' or 'fresh', for shows or movies
    const p = profile(), put = l => l.map(x => ({ ...view(x.entry), on: x.on })); try { const l = put(await services.wide(what, type, index, p.services || services.DEFAULTS)); if (l.length) return l; } catch { /* the add-ons stand in */ }
    const r = addons.catalogRows(store.data.addons, type).find(r => what === 'fresh' ? /new|latest|recent/i.test(r.label) : /popular|trending|top/i.test(r.label)); return r ? (await addons.fetchRow(r, index).catch(() => [])).slice(0, 30).map(view) : [];
  },
  // One row of suggestions: what friends sent first, then what fits this profile
  // quiet: only to pick from, not for somebody to look at
  async pageRecs(type, quiet) {
    const p = profile(), fits = i => i && !i.live && (type === 'movie' ? i.type === 'movie' : ['series', 'anime'].includes(i.type)), used = new Set(), out = [], put = (i, by) => { if (fits(i) && !used.has(i.ref) && !(p.ratings?.[i.ref]?.value < 0)) { used.add(i.ref); out.push(by ? { ...i, by } : i); } };
    for (const x of (p.inbox || []).filter(x => x.content?.kind === 'title' && Date.now() - x.at < 45 * 864e5).slice(0, 8)) put(view(entry(x.content.item)), x.from); const rows = (await api.recommend().catch(() => [])).map(r => r.items); for (let i = 0; i < 30; i++) for (const r of rows) put(r[i]); if (!quiet && turns.shown(p, out.slice(0, turns.FRONT).filter(i => !i.by).map(i => i.ref))) store.soon(); return out.slice(0, 30);
  },
  // Anime from the Anime Kitsu add-on, when this person has it
  async animeRow(type) {
    const rows = addons.catalogRows(store.data.addons.filter(a => /kitsu/i.test(`${a.manifest?.id} ${a.manifest?.name}`))).filter(r => r.catalog.type === 'anime'); if (!rows.length) return [];
    const got = await Promise.all(rows.slice(0, 4).map(r => addons.fetchRow(r, index).catch(() => []))), seen = new Set(), out = []; for (let i = 0; i < 60; i++) for (const l of got) { const e = l[i], v = e && view(e); if (v && !seen.has(v.ref) && (v.type === 'movie') === (type === 'movie')) { seen.add(v.ref); out.push(v); } } return out.slice(0, 30);
  },
  // Home: a bit of everything from every page
  async homeRecs() {
    const [s, m, y] = await Promise.all([api.pageRecs('series', true), api.pageRecs('movie', true), api.youtubePicks().catch(() => [])]), out = []; const all = [...s, ...m].filter(i => i.by), ss = s.filter(i => !i.by), mm = m.filter(i => !i.by); out.push(...all.map(item => ({ item })));
    for (let i = 0; i < 12; i++) out.push(...[ss[i] && { item: ss[i] }, mm[i] && { item: mm[i] }, y[i] && { video: y[i] }].filter(Boolean)); const p = profile(); if (turns.shown(p, out.slice(0, turns.FRONT).filter(x => x.item && !x.item.by).map(x => x.item.ref))) store.soon(); return out.slice(0, 34);
  },
  async homeFresh() {
    const [s, m, u] = await Promise.all([api.topRow('fresh', 'series').catch(() => []), api.topRow('fresh', 'movie').catch(() => []), api.youtubeUploads().catch(() => null)]), y = u?.videos || [], out = []; for (let i = 0; i < 12; i++) out.push(...[s[i] && { item: s[i] }, m[i] && { item: m[i] }, y[i] && { video: y[i] }].filter(Boolean)); return out;
  },
  services: () => services.SERVICES.map(({ is, jw, ...s }) => s),
  serviceCountries: () => services.COUNTRIES,
  // Marvel's own order, for the Disney+ page
  marvelOrder: () => marvel.list(profile(), index, view),
  marvelSeen(id, on) { const p = profile(); if (!/^tt\d+$/.test(id || '')) return; (p.marvel ||= {})[id] = on ? 1 : 0; store.save(); return api.marvelOrder(); },
  async serviceTitles(id) { const r = await services.catalog(id, index); return { partial: r.partial, whole: r.whole, totals: r.totals || null, rows: r.rows.map(x => ({ label: x.label, items: x.items.map(view) })) }; },
  async serviceMore(id, type, offset) { const r = await services.more(id, type, Number(offset) || 0, index); return { ...r, items: r.items.map(view) }; },
  serviceSearch: async (id, q) => (await services.search(id, q, index)).map(view),
  sportTitles: async () => (await smart.aboutSport(store.data.addons, index)).map(view),
  liveGroups: () => ({ groups: addons.liveGroups(store.data.addons), any: addons.liveCatalogs(store.data.addons).length > 0 }),
  search: async q => (await addons.searchTitles(store.data.addons, q, index)).map(view),
  searchAll: async q => (await addons.searchTitles(store.data.addons, q, index, 0)).map(view), // waits for every add-on
  async smartSearch(q) {
    const r = await smart.smartSearch(store.data.addons, q, index, async name => { const e = (await addons.searchTitles(store.data.addons, name, index))[0]; return e && { ...await facts(view(e)), name: e.name, ref: refOf(e) }; });
    return r && r.items.length ? { label: r.label, items: r.items.map(view) } : null;
  },
  // Rows picked from what this profile watched. Nothing leaves the PC except ordinary catalog requests.
  async recommend() {
    const p = profile(), tired = r => turns.tired(p, r), watched = Object.values(p.progress).filter(r => r.kind === 'title').sort((a, b) => b.at - a.at).slice(0, 40);
    const titles = p.list.filter(x => x.kind !== 'youtube' && !x.live);
    const rated = Object.values(p.ratings || {}).filter(r => r.kind === 'title').sort((a, b) => b.at - a.at).slice(0, 60), scored = new Set(rated.map(r => r.key));
    const seen = new Set([...scored, ...watched.map(r => r.item.ref), ...titles.map(x => x.ref)]);
    // A thumb says more than having watched something, so it replaces that title's watch or list weight
    const seeds = [...rated.map(r => ({ item: r.item, weight: r.value > 0 ? 1.5 : -1.2, liked: r.value > 0 })), ...watched.filter(r => !scored.has(r.item.ref)).map(r => ({ item: r.item, weight: smart.watchWeight(r) })), ...titles.filter(x => !scored.has(x.ref)).slice(0, 20).map(item => ({ item, weight: 0.4 }))];
    if (!seeds.some(s => s.weight > 0)) return [];
    await Promise.all(seeds.map(async s => { s.facts = await facts(s.item); }));
    const rows = [], used = new Set(seen), take = (label, list, n) => { const items = list.map(view).filter(i => !used.has(i.ref)).slice(0, n); if (items.length >= 1) { items.forEach(i => used.add(i.ref)); rows.push({ label, items }); } };
    take(`Recommended for ${p.name}`, await smart.similar(store.data.addons, index, seeds, seen, tired), 30);
    for (const s of seeds.filter(x => x.liked).slice(0, 2)) take(`Because you liked ${s.item.name}`, await smart.similar(store.data.addons, index, [{ facts: s.facts, weight: 1 }], seen, tired), 20);
    for (const s of seeds.filter(x => !x.liked && x.weight > 0.3 && watched.some(r => r.item === x.item)).slice(0, 2)) take(`Because you watched ${s.item.name}`, await smart.similar(store.data.addons, index, [{ facts: s.facts, weight: 1 }], seen, tired), 20);
    return rows;
  },
  // YouTube has no way to ask for its own home page picks, so these come from what it relates to videos this profile watched or liked.
  async youtubePicks() {
    const p = profile(), y = youtube(p.id), acc = account(p), watched = Object.values(p.progress).filter(r => r.kind === 'youtube' && r.time > 20).sort((a, b) => b.at - a.at).map(r => r.video.id);
    const thumbs = Object.values(p.ratings || {}).filter(r => r.kind === 'youtube').sort((a, b) => b.at - a.at), good = thumbs.filter(r => r.value > 0), bad = thumbs.filter(r => r.value < 0), chan = v => v.channelId || v.channel, feel = new Map();
    for (const r of thumbs) feel.set(chan(r.video), (feel.get(chan(r.video)) || 0) + r.value);
    const disliked = new Set(bad.map(r => r.video.id)), seeds = [...new Set([...good.slice(0, 4).map(r => r.video.id), ...watched])].filter(id => !disliked.has(id)).slice(0, 6);
    if (acc && seeds.length < 5) seeds.push(...(await acc.library().catch(() => [])).flatMap(r => r.videos.slice(0, 3)).map(v => v.id).slice(0, 5 - seeds.length));
    if (!seeds.length) { const subs = [...(acc ? await acc.subscriptions().catch(() => []) : []), ...p.follows]; if (subs.length) seeds.push(...(await newest(y, subs, 40)).videos.filter((v, i, l) => l.findIndex(x => x.channel === v.channel) === i).slice(0, 5).map(v => v.id)); }
    const near = ids => Promise.all([...new Set(ids)].map(id => y.related(id).then(l => notHidden(p, l), () => [])));
    const [lists, off] = await Promise.all([near(seeds), near(bad.slice(0, 3).map(r => r.video.id))]), unlike = new Set(off.flatMap(l => l.slice(0, 12)).map(v => v.id)), last = [];
    const skip = new Set([...watched, ...seeds, ...thumbs.map(r => r.video.id)]), per = new Map(), out = [];
    for (let i = 0; i < 30; i++) for (const l of lists) { const v = l[i]; if (!v || skip.has(v.id)) continue; const f = feel.get(v.channelId) || feel.get(v.channel) || 0;
      if (f <= -2 || (per.get(v.channel) || 0) >= (f > 0 ? 4 : 2)) continue; // two dislikes hide a channel, a like allows more of it
      skip.add(v.id); per.set(v.channel, (per.get(v.channel) || 0) + 1); (f < 0 || unlike.has(v.id) ? last : out).push(v); }
    return [...out, ...last].slice(0, 40);
  },
  async youtubeTrending() { const p = profile(), a = account(p); return a ? welcome(p, await a.trending(d.country)) : []; },
  // For the drawn posters: where and when these titles take place, and the Japanese cover of an anime
  posterFacts: ids => placeFacts.many(ids),
  async animeCover(item) { const e = entry(item); return filler.cover({ name: e.name, year: e.year, key: refOf(e) }, store); },
  // Posters from this profile's add-ons, for My list and Continue watching. Only when asked
  addonPosters: () => mine2.state(profile().id, store.data.addons), addonPosterMap: () => mine2.map(profile().id), addonPosterFile: ref => mine2.file(profile().id, String(ref)),
  addonPosterSet(key, o) { const id = profile().id; mine2.setAddon(id, store.data.addons, String(key), { use: o?.use, asIs: o?.asIs }); return mine2.state(id, store.data.addons); }, addonPosterMove(key, by) { const id = profile().id; mine2.move(id, store.data.addons, String(key), Number(by) || 0); return mine2.state(id, store.data.addons); },
  async addonPosterPull(o) { const p = profile(), now = await api.continueWatching(), l = [...p.list.filter(x => x.kind !== 'youtube'), ...now.filter(r => r.kind === 'title').map(r => r.item)].filter(x => x?.ref && !addons.isLive(x.type) && x.type !== 'channel').map(x => view(entry(x))); if (!l.length) throw new Error('Add something to My list or start watching first. Those are the titles this looks up.'); return mine2.pull(p.id, store.data.addons, l, { again: !!o?.again }); },
  addonPosterOne(ref) { const p = profile(), g = mine2.of(p.id).got[String(ref)]; if (!g) return null; return mine2.pull(p.id, store.data.addons, [view(entry(g.item))], { only: true }); },
  addonPosterStop: () => mine2.halt(profile().id), addonPosterLock: (ref, on) => mine2.lock(profile().id, String(ref), !!on), addonPosterDrop: ref => mine2.drop(profile().id, String(ref)),
  printLoad: key => prints.load(key), printSave: (key, inks, file) => prints.save(key, inks, file), printArt: url => prints.art(String(url || '')),
  // 4K, HDR and Dolby Atmos, for the titles on the page
  marks(items) { return marks.look((Array.isArray(items) ? items : []).slice(0, 150).filter(i => i && typeof i.ref === 'string' && !addons.isLive(i.type)).map(i => { const imdb = /^tt\d+$/.test(i.imdb || '') ? i.imdb : null; return { key: imdb || i.ref, target: !imdb ? null : i.type === 'movie' ? { type: 'movie', id: imdb } : { type: 'series', id: `${imdb}:1:1` } }; })); },
  // Looks up which episodes of an anime are filler. The answer is kept for two weeks
  async filler(item) {
    const e = entry(item), key = refOf(e), was = store.data.filler?.[key]; if (was && Date.now() - was.at < 14 * 864e5) return was.ids.length;
    const m = await addons.fetchMeta(store.data.addons, e), vids = episodesOf(m); if (vids.length < 2) return 0; const got = await filler.find({ name: m.name || e.name, year: m.releaseInfo || e.year, videos: vids });
    const all = store.data.filler ||= {}; all[key] = { at: Date.now(), ids: got.ids }; const keys = Object.keys(all); if (keys.length > 200) for (const k of keys.sort((a, b) => all[a].at - all[b].at).slice(0, 50)) delete all[k]; store.soon(); return got.ids.length;
  },
  fillerHide(ref, on) { const p = profile(); if (!/^[\w:|.-]{3,120}$/.test(ref || '')) return; (p.filler ||= {})[ref] = !!on; p.filler = Object.fromEntries(Object.entries(p.filler).slice(-300)); store.soon(); },
  // opened: somebody looks at the title's own page
  async details(item, opened) {
    const e = entry(item), m = await addons.fetchMeta(store.data.addons, e), p = profile();
    if (m) for (const f of ['background', 'logo', 'description', 'poster']) e[f] ||= m[f] || null;
    if (opened && turns.opened(p, refOf(e))) store.soon();
    const vids = episodesOf(m);
    const f = fillerOf(e), hidden = f.hide ? vids.filter(v => f.ids.has(v.id)) : [];
    if (watched.count(p, refOf(e), vids, { genres: m?.genres, anime: m ? filler.isAnime(m) || !!e.ids?.some(i => /^(kitsu|mal|anilist):/.test(i.id)) : undefined })) store.soon();
    const trailer = m?.trailerStreams?.[0]?.ytId || m?.trailers?.[0]?.source || null;
    return {
      ...view(e), metaType: m?.type || e.type, videos: m?.type === 'movie' ? [] : hidden.length ? vids.filter(v => !f.ids.has(v.id)) : f.ids.size ? vids.map(v => f.ids.has(v.id) ? { ...v, filler: true } : v) : vids, trailer, anime: filler.isAnime(m) || !!m && e.ids?.some(i => /^(kitsu|mal|anilist):/.test(i.id)), filler: f.ids.size ? { hide: f.hide, count: f.ids.size } : null,
      description: m?.description || e.description, runtime: m?.runtime || null, cast: (m?.cast || []).slice(0, 5),
      about: { directors: [].concat(m?.director || []).slice(0, 3), writers: [].concat(m?.writer || []).slice(0, 4), awards: m?.awards || null, country: m?.country || null, released: m?.released || null, status: m?.status || null }, year: m?.releaseInfo || e.year,
      rating: m?.imdbRating || e.rating, spoken: (() => { const o = language.original(m, item.metaType === 'anime' ? 'anime' : e.type) || (isAnime(m, item, e) ? 'ja' : null); return o && o !== 'en' && !addons.isLive(e.type) ? { original: o, mode: modeFor(p, e, isAnime(m, item, e)) } : null; })(), genres: (m?.genres || m?.genre || e.genres || []).slice(0, 4), defaultVideoId: m?.behaviorHints?.defaultVideoId || null,
      inList: p.list.some(x => x.ref === refOf(e)), progress: Object.fromEntries(Object.values(p.progress).filter(r => r.kind === 'mark' && r.ref === refOf(e)).map(r => [r.videoId || 'movie', { time: r.time, duration: r.duration, at: r.at }])),
      last: p.progress[`title:${refOf(e)}`] || null, watched: api.watchedOne(refOf(e)),
    };
  },

  // playback
  async play(item, video) {
    const began = Date.now(), had = ahead.take(item, video), p = had || await findPlay(item, video), token = Math.random().toString(36).slice(2); plays.clear(); readersStop(); const known = p.live ? null : `${item?.ref}|${video?.id || ''}|${p.mode || ''}`, was = known && store.data.pcCopy?.[known], k = was ? p.list.findIndex(x => x.file === was) : -1;
    if (k > 0 && !had && p.list[k].resolution === p.list[0].resolution && p.list[k].fit === p.list[0].fit && p.list[k].ep !== -1 && alikeCopy(p.list[k], p.list[0])) p.list = [p.list[k], ...p.list.filter((_, n) => n !== k)]; // it is known to work, and looks just as good
    else if (!had) p.list = oursFirst(p.list);
    plays.set(token, { ...p, token, known }); d.playNote?.('---- play', { copies: p.list.length, askedAddons: p.asked, ms: Date.now() - began, readyBefore: !!had, slowest: (p.said || []).filter(x => x.ms).sort((a, b) => b.ms - a.ms).slice(0, 3).map(x => x.ms) });
    return { token, count: p.list.length, sure: sureOf(p.list), asked: p.asked, why: p.list.length ? null : await reason(p), kid: !!profile().kid, mode: p.mode, original: p.original };
  },
  // After every version failed: only when an add-on said what is wrong
  playWhy(token) { const p = plays.get(token); return p?.streams.some(s => s.kind === 'notice') ? reason(p) : null; },
  // Every version of what plays, for choosing one by hand. Never an address
  versions(token) { const p = plays.get(token); return p ? p.list.slice(0, 400).map((s, i) => ({ i, file: s.kind === 'youtube' ? null : episode.nameOf(s), resolution: s.resolution, size: s.bytes || s.size || 0, seeds: s.kind === 'torrent' ? s.seeds : null, addon: s.addon, from: s.kind === 'torrent' ? null : checkup.serviceOf(s.url), hdr: s.hdr === 'hdr', bluray: !!s.bluray, slow: !!(s.poor || s.waiting || s.disc), later: !!s.waiting, fit: p.episode ? s.ep ?? 1 : null })) : []; },
  // Chosen by hand: this copy comes first for this episode from now on, and its torrent for the rest of the show
  versionPick(token, i) { const p = plays.get(token), s = p?.list[i]; if (!s || !p.episode || !p.ref) return; const m = versionsOf(p.ref), at = `${p.episode.season}:${p.episode.episode}`, k = episode.keyOf(s), pack = episode.packOf(s); if (!k) return; m.good[at] = k; if (m.bad[at]) m.bad[at] = m.bad[at].filter(x => x !== k); if (pack) { m.pack = pack; m.packs = m.packs.filter(x => x !== `${p.episode.season}:${pack}`); } s.ep = 4; store.save(); },
  // It turned out to be another episode: never first again, and the rest of that torrent is trusted less for this season
  versionWrong(token, i) {
    const p = plays.get(token), s = p?.list[i]; if (!s || !p.episode) return null; const at = `${p.episode.season}:${p.episode.episode}`, k = episode.keyOf(s), pack = episode.packOf(s);
    if (p.ref && k) { const m = versionsOf(p.ref); m.bad[at] = [...new Set([...m.bad[at] || [], k])].slice(-40); if (m.good[at] === k) delete m.good[at]; if (pack) { if (m.pack === pack) m.pack = null; m.packs = [...new Set([...m.packs, `${p.episode.season}:${pack}`])].slice(-40); } store.save(); episode.mark(p.streams, p.want, m); }
    s.ep = -1; const me = profile(); p.list = rank(p.streams, me.maxResolution, p.mode, p.original, wantsHdr(me, hdrScreen), pcPlays, { aim: me.aim, minutes: p.minutes }); p.warmed = null; p.dead = null; return { count: p.list.length, sure: sureOf(p.list) };
  },
  // The next episode, loaded while this one still plays. Held back whenever this one needs the connection
  preloadNext: ({ item, video }) => ahead.load(item, video), preloadHold: on => ahead.hold(on), preloadStop: () => ahead.stop(),
  // While one copy is slow to open, the one after it gets a head start
  warmOther(token, i) { const p = plays.get(token), s = p?.list[i]; if (!d.warm || s?.kind !== 'torrent' || p.dead?.has(s.infoHash) || p.warmed?.has(i)) return; (p.warmed ||= new Set()).add(i); d.warm(s, { episode: p.episode, bytes: 12e6, signal: AbortSignal.timeout(45000) }).catch(() => { }); },
  // Remembers how someone likes one title, then sorts its copies again to match
  chooseLanguage(token, ref, mode) {
    if (!['english', 'original'].includes(mode)) return 0; const p = profile(), all = p.langs ||= {}; delete all[ref]; all[ref] = mode;
    for (const k of Object.keys(all).slice(0, -500)) delete all[k]; store.save(); if (!token) ahead.forget(); // chosen on the title's own page: what was got ready was for the other choice
    const x = plays.get(token); if (!x) return 0; x.mode = mode; x.list = rank(x.streams, p.maxResolution, mode, x.original, wantsHdr(p, hdrScreen), pcPlays, { aim: p.aim, minutes: x.minutes }); x.subs = null; return { count: x.list.length, sure: sureOf(x.list) };
  },
  episodeProgress: ref => Object.fromEntries(Object.values(profile().progress).filter(r => r.kind === 'mark' && r.ref === ref && r.videoId).map(r => [r.videoId, { time: r.time, duration: r.duration }])),
  async attempt(token, i, caps, byHand = false) { takePc(caps);
    const p = plays.get(token); let s = p?.list[i]; if (!s) return null; if (i === 0) p.dead = null; if (s.kind === 'torrent' && p.dead?.has(s.infoHash)) return null; let t = noteTry(p, s, i);
    const t0 = Date.now(), about = s => ({ copy: i, kind: s.kind, from: checkup.serviceOf(s.url) || (s.kind === 'torrent' ? 'the torrent' : null), res: s.resolution, gb: +((s.bytes || s.size || 0) / 1e9).toFixed(1), seeds: s.seeds, hdr: s.hdr || undefined }), hurry = i < 4 && !p.live && p.list.length > i + 1 && p.list[i + 1].ep !== -1 ? 15000 : 0;
    // What was opened alongside an earlier copy is still good a little later
    const got = p.got ||= new Map(), open = (x, heard) => { const old = got.get(x); if (old && !byHand && Date.now() - old.at < 5 * 60e3) return old.job; const job = Promise.resolve(d.prepare(x, { episode: p.episode, caps, hurry, heard })); got.set(x, { at: Date.now(), job }); job.catch(() => { if (got.get(x)?.job === job) got.delete(x); }); return job; };
    const plain = x => x?.kind === 'direct' && !x.headers && !x.saved && !x.live, near = byHand || p.live || !plain(s) ? [] : p.list.slice(i + 1, i + 8).filter(x => plain(x) && x.ep !== -1 && x.resolution === s.resolution && x.hdr === s.hdr && x.fit === s.fit && !x.poor === !s.poor && !x.waiting && !x.burned === !s.burned && !(s.size > 0 && x.size > 0 && x.size < s.size * .6)).slice(0, 2);
    let out; try {
      const best = await sooner([s, ...near].map(x => heard => open(x, heard)), { also: (n, why) => d.playNote?.('asked one more copy', { n, why, ms: Date.now() - t0 }) }); out = best.out;
      if (best.n) { const x = near[best.n - 1]; d.playNote?.('another copy took over', { ...about(s), ms: Date.now() - t0 }); if (t) { t.state = 'failed'; t.took = Date.now() - t.at; t.why = 'it did not answer, so another one took over'; } p.list.splice(p.list.indexOf(x), 1); p.list.splice(i, 0, x); s = x; t = noteTry(p, s, i); } wasOpened(s);
      d.playNote?.('opened', { ...about(s), how: out.mode, converting: !!out.converting, ms: Date.now() - t0, ...(out.spent && { link: out.spent.link, look: out.spent.look }), inside: out.inside });
    } catch (e) { if (e.clip) { d.playNote?.('only a notice came', { ...about(s), says: e.clip, ms: Date.now() - t0 }); if (t) { t.state = 'failed'; t.took = Date.now() - t.at; t.why = { fetching: 'it has to be downloaded there first', limit: 'the limit there is reached', account: 'the key or the plan was turned down' }[e.clip] || 'it could not be fetched there'; } p.clips = (p.clips || 0) + 1; return { mode: 'notice', says: e.clip, count: p.clips, from: checkup.serviceOf(s.url) || (/\bTB\b|torbox/i.test(`${s.addon} ${s.url}`) ? 'TorBox' : null) }; } d.playNote?.('did not open', { ...about(s), why: e.message, ms: Date.now() - t0 }); if (t) { t.state = 'failed'; t.took = Date.now() - t.at; t.why = s.kind === 'torrent' ? 'the torrent did not open' : 'it did not answer'; } throw e; }
    if (t) { t.converting = !!out.converting; if (/^needs-/.test(out.mode)) { t.state = 'failed'; t.why = out.mode === 'needs-pc' ? 'it needs your PC' : 'Stremio’s part was not running'; } }
    const { media, spent, inside, ...rest } = out; p.now = media ? { i, media, file: null, inside: null, hash: null } : null;
    return { ...rest, from: t?.from, resolution: s.resolution, hdr: s.hdr === 'hdr' && hdrScreen && (out.mode === 'file' || (caps?.video || []).includes(String(inside || '').split(/[ ,]/)[0])), torrent: s.kind === 'torrent', burned: !!s.burned, fit: s.fit, nextFit: p.list[i + 1]?.ep === -1 ? -1 : p.list[i + 1]?.fit ?? -1 };
  },
  // ---- the big spot: five titles a day. page: what the page itself found, to fill up with ----
  async featured(kind, page = []) {
    const p = profile(), key = ['series', 'movie'].includes(kind) ? kind : 'home', all = p.featured ||= {}, old = all[key], fits = i => i && !i.live && (key === 'home' ? ['movie', 'series', 'anime'].includes(i.type) : key === 'movie' ? i.type === 'movie' : ['series', 'anime'].includes(i.type));
    const done = new Set([...Object.values(p.ratings || {}).filter(r => r.kind === 'title' && r.value < 0).map(r => r.key), ...Object.values(p.progress).filter(r => r.kind === 'title' && smart.watchWeight(r) > 0).map(r => r.item.ref)]), listed = new Set(p.list.map(x => x.ref)), stale = !old || Date.now() - old.at > featured.DAY || old.items.filter(x => !done.has(x.item.ref)).length < featured.MANY;
    const friends = (p.inbox || []).filter(x => x.content?.kind === 'title' && Date.now() - x.at < 10 * featured.DAY).map(x => ({ id: x.id, by: x.from, item: view(entry(x.content.item)) })).filter(x => fits(x.item)); let fresh = [], picks = [];
    if (stale) { const year = new Date().getFullYear(), [a, rec] = await Promise.all([api.alerts().catch(() => []), api.recommend().catch(() => [])]); fresh = a.map(x => ({ item: x.item, why: x.text || 'New for you' })); picks = rec.flatMap(r => r.items.map(item => ({ item, why: r.label.startsWith('Recommended for') ? 'Picked for you' : r.label }))); fresh.push(...picks.filter(x => Number(x.item.year) >= year).map(x => ({ item: x.item, why: 'New, and like what you watch' }))); }
    const news = new Set(friends.map(x => x.item.ref)), clean = l => l.filter(x => fits(x.item)); if (p !== store.profile(p.id)) return []; const next = featured.choose(old, { friends, fresh: clean(fresh), picks: clean(picks), page: (Array.isArray(page) ? page : []).slice(0, 200).filter(i => i?.ref && i.name).map(item => ({ item, why: null })).filter(x => fits(x.item)) }, { not: ref => done.has(ref) || listed.has(ref) && !news.has(ref) });
    if (next.items.length) { next.items = next.items.map(x => ({ ...x, item: { ref: x.item.ref, type: x.item.type, metaType: x.item.metaType, name: x.item.name, year: x.item.year, imdb: x.item.imdb, ids: x.item.ids, sources: x.item.sources, poster: x.item.poster, background: x.item.background, genres: x.item.genres } })); all[key] = next; store.soon(); } return next.items;
  },
  // Counts as a dislike, so it also steers the recommendations, and makes room for another title
  async notInterested(kind, item, page) { store.rate(profile().id, { key: item.ref, kind: 'title', item }, -1); return api.featured(kind, page); },
  // ---- the live weather theme: the place is kept on this PC, for everyone who uses it ----
  placeFind: name => weather.find(name),
  // auto: the landscape of that part of the world. near: the park that goes with the town. park: the one to show, unless a landscape was chosen
  placeGet() { const p = store.data.place; if (!p) return null; const near = parks.parkFor(p), own = /^park:/.test(p.scene || '') ? parks.parkById(p.scene.slice(5)) : null; return { ...p, auto: p.lat == null ? 'woods' : weather.sceneFor(p), near, park: own || (p.scene ? null : near) }; },
  parkList: () => [...parks.PARKS, ...parks.STATES, ...parks.WORLD].map(p => ({ id: p.id, name: p.name, country: p.country || 'US' })).sort((a, b) => a.name.localeCompare(b.name)),
  placeSet(p) { if (!p) { delete store.data.place; } else { const lat = Number(p.lat), lon = Number(p.lon); if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) throw new Error('That place could not be used. Pick another one.'); const t = (x, n) => String(x || '').slice(0, n); store.data.place = { name: t(p.name, 60), region: t(p.region, 60), land: t(p.land, 60), country: t(p.country, 2), lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100, scene: store.data.place?.scene || null }; } store.save(); emit('place'); return api.placeGet(); },
  placeScene(id) { if (!store.data.place) store.data.place = { name: '', region: '', land: '', country: '', lat: null, lon: null }; store.data.place.scene = ['pnw', 'hills', 'desert', 'rockies', 'plains', 'woods', 'coast', 'tropics'].includes(id) || /^park:/.test(id || '') && parks.parkById(id.slice(5)) ? id : null; store.save(); emit('place'); return api.placeGet(); },
  weatherAhead: () => store.data.place?.lat != null ? weather.ahead(store.data.place) : null,
  weatherNow: () => store.data.place?.lat != null ? weather.now(store.data.place) : null,
  // ---- finding out what is slow ----
  // While a video loads or stalls: what is going on, and how long this copy still gets
  async streamHealth(token, i, phase) {
    const t = tries.find(x => x.token === token && x.i === i); if (!t || t.state === 'failed') return null; const st = t.kind === 'torrent' && d.torrentNow ? await d.torrentNow(t.s.infoHash) : null;
    const h = health.look(t, phase === 'stall' ? 'stall' : 'start', st); if (h.left === 0) { const net = await online(); if (!net) return { state: 'offline', text: 'This PC has no internet right now. It carries on as soon as that is back', left: null }; h.why = health.WHY[h.state]; } return h;
  },
  // The rest of a torrent nobody shares is just as dead, so its other files are passed over
  streamDead(token, i) { const p = plays.get(token), s = p?.list[i]; if (s?.kind === 'torrent') (p.dead ||= new Set()).add(s.infoHash); },
  attemptState(token, i, state, more) { const t = tries.find(x => x.token === token && x.i === i); if (!t) return; if (state === 'stall') t.stalls++; else { t.state = state; t.took = Date.now() - t.at; } const k = plays.get(token)?.known, f = t.s.file; if (k && f && state !== 'stall') { const all = store.data.pcCopy ||= {}; if (state === 'playing') { delete all[k]; all[k] = f; for (const x of Object.keys(all).slice(0, -300)) delete all[x]; store.soon(); } else if (all[k] === f) { delete all[k]; store.soon(); } } d.playNote?.(state === 'stall' ? 'stopped to load' : state, { copy: i, ms: Date.now() - t.at, why: more?.why }); if (more?.duration > 0) t.duration = more.duration; if (more?.why) t.why = more.why; },
  recentTries: () => tries.slice(0, 8).map(({ id, at, title, addon, kind, from, resolution, state, took, why, stalls, seeds }) => ({ id, at, title, addon, kind, from, resolution, state, took, why, stalls, seeds })),
  // For a recommendation. Several downloads at once, because one alone never fills a fast line. A Blu-ray copy takes up to 100 Mbps, a good 4K one about 25, and there has to be room to spare
  async connectionTest() { const l = (await Promise.all([1, 2, 3, 4].map(n => d.speed(`https://speed.cloudflare.com/__down?bytes=25000000&n=${n}`, null).catch(() => null)))).filter(r => r?.ok), mbps = l.reduce((n, r) => n + r.mbps, 0); return l.length ? { ok: true, mbps, aim: aimFor(mbps) } : { ok: false }; },
  async checkInternet() { const r = await d.speed('https://speed.cloudflare.com/__down?bytes=8000000', null); return { ok: r.ok, mbps: r.mbps, ms: r.ms }; },
  checkAddons: () => store.data.addons.filter(a => a.enabled !== false).map(a => ({ url: a.url, name: a.manifest.name, host: checkup.host(a.url) })),
  async checkAddon(url) { const a = store.data.addons.find(x => x.url === url), at = Date.now(); if (!a) return null; try { const r = await fetch(a.url, { signal: AbortSignal.timeout(12000), headers: { accept: 'application/json' }, cache: 'no-store' }); return { ok: r.ok, status: r.status, ms: Date.now() - at }; } catch { return { ok: false, status: 0, ms: Date.now() - at }; } },
  homeStops: () => d.home ? d.home.list() : [], homeAllow(host) { d.home?.allow(String(host)); return api.homeStops(); },
  checkPlayer: () => d.playerUp ? d.playerUp() : null,
  async checkTry(id) {
    const t = tries.find(x => x.id === id); if (!t) return null;
    if (t.kind === 'torrent') return { torrent: d.torrentStats ? await d.torrentStats(t.s.infoHash) : null };
    const r = await d.speed(t.s.url, t.s.headers), from = checkup.serviceOf(t.s.url, r.url) || checkup.host(r.url || t.s.url); if (from) t.from = from; return { from: t.from, file: { ok: r.ok, status: r.status, ms: r.ms, mbps: r.mbps, clip: checkup.clipOf(r.url) } };
  },
  judge: ({ id, net, file, torrent, player }) => checkup.judge({ t: tries.find(x => x.id === id) || null, net, file, torrent, player }),
  showPage: page => emit('goto', page),
  async subtitles(token, i) {
    const p = plays.get(token); if (!p) return [];
    const s = p.list[i], h = s?.hash && s.bytes ? { hash: s.hash, size: s.bytes } : await playingHash(p, i), name = s?.file || (() => { try { const n = decodeURIComponent(new URL(p.now?.i === i ? p.now.media.url : s.url).pathname.split('/').pop()); return /\.(mkv|mp4|avi|webm|m4v|mov|ts)$/i.test(n) ? n.slice(0, 300) : null; } catch { return null; } })(), extra = { ...(h && { videoHash: h.hash, videoSize: h.size }), ...(name && { filename: name }) };
    // Up to four in each language, because the first is not always made for this version
    const all = [...(s?.subtitles || []), ...await addons.fetchSubtitles(store.data.addons, p.target, Object.keys(extra).length ? extra : null)], many = new Map(), seen = new Set();
    p.subs = all.filter(x => /^https?:/.test(x.url || '') && x.lang && !seen.has(x.url) && seen.add(x.url) && (many.get(x.lang) || 0) < 4 && many.set(x.lang, (many.get(x.lang) || 0) + 1)).slice(0, 160);
    return p.subs.map((s, n) => ({ n, lang: s.lang }));
  },
  // The subtitles inside the file that is playing, a minute at a time
  async insideSubs(token) { const m = await playingInside(plays.get(token)); return (m?.list || []).map(t => ({ n: t.n, lang: t.lang, name: t.name.slice(0, 80), partial: t.partial, main: t.main, head: t.head && t.head.length < 1e6 ? t.head : null })); },
  // The same lines with their colors, places and movements, and the fonts that came with the file
  async insideRaw(token, n, step) { const p = plays.get(token), m = await playingInside(p), t = m?.list.find(x => x.n === n && x.ass), k = Math.floor(Number(step)); if (!t || !(k >= 0 && k < 1000)) return null; return minute(p, m, t, k, true); },
  async insideFonts(token) { const p = plays.get(token), m = await playingInside(p); return m ? p.now.fonts ||= inside.fonts(p.now.file, m).catch(() => []) : []; },
  // Subtitles from an add-on, compared with the times inside the file. Best first; null when the file has nothing to compare with
  async subSync(token, only) {
    const p = plays.get(token), m = await within(Promise.resolve(playingInside(p)), 9000); if (!p?.subs) return null; const key = playing(p), known = key && store.data.subSync || {}, clock = m && (p.now.clock ||= inside.clock(m)), list = p.subs.map((s, n) => ({ s, n })).filter(x => only === undefined ? /^en/i.test(x.s.lang) : x.n === only).slice(0, 5), out = [];
    await Promise.all(list.map(async ({ s, n }) => { try { const mine = p.heardFits?.get(`${p.now.i}|${s.url}`); if (mine) { out.push({ n, sure: true, ...mine, by: 'known' }); return; } const old = known[subKey(key, s)]; if (old && !clock) { out.push({ n, sure: true, shift: old[0], speed: old[1] || 1, by: 'known' }); return; } if (!clock) return; const t = subsync.times(await subText(p, n)); p.fits ||= new Map(); const at = `${p.now.i}|${s.url}`; if (!p.fits.has(at)) p.fits.set(at, subsync.fit(clock.list, t, { dots: clock.dots })); const r = await p.fits.get(at); if (r) out.push({ n, sure: r.sure, shift: r.shift || 0, speed: r.speed || 1, score: r.score, by: 'file' }); } catch { /* this one cannot be read */ } }));
    return clock || out.length ? out.sort((a, b) => b.sure - a.sure || (b.score || 0) - (a.score || 0) || a.n - b.n) : null;
  },
  // What listening found for this very file, kept for the moment a TV takes over
  subFitted(token, n, shift, speed) { const p = plays.get(token), s = p?.subs?.[n]; if (s && p.now && Number.isFinite(shift) && Number.isFinite(speed) && speed > .9 && speed < 1.1) (p.heardFits ||= new Map()).set(`${p.now.i}|${s.url}`, { shift, speed }); },
  // Or with the voices heard while it plays: loud is how much voice there was, in every tenth of a second from a moment on
  async subHeard(token, n, from, loud, keep) {
    const p = plays.get(token), s = p?.subs?.[n]; if (!s || !Array.isArray(loud) || loud.length > 12000 || !(from >= 0)) return null; const r = await subsync.hear(from, loud.map(x => Number.isFinite(x) ? x : -1), subsync.times(await subText(p, n)));
    if (r?.sure && keep) { const key = playing(p); if (key) { const d = store.data.subSync ||= {}; d[subKey(key, s)] = [r.shift, 1]; store.data.subSync = Object.fromEntries(Object.entries(d).slice(-400)); store.soon(); } } return r;
  },
  // Whether anime subtitles keep their own look, for this profile
  subStyle(v) { const p = profile(); if (v !== undefined) { p.subStyle = !!v; store.soon(); } return p.subStyle !== false; },
  async insideText(token, n, step) { const p = plays.get(token), m = await playingInside(p), t = m?.list.find(x => x.n === n), k = Math.floor(Number(step)); if (!t || !(k >= 0 && k < 1000)) return null; return minute(p, m, t, k, false); },
  // While the video itself still loads: the English lines of its first minute, so they are here when the picture is
  async insideAhead(token, from) {
    const p = plays.get(token); if (!p?.now || p.live) return; const now = p.now, m = await playingInside(p); if (!m || p.now !== now) return; const k = Math.floor(Math.max(0, Number(from) || 0) / inside.STEP), t = m.list.filter(t => !t.partial && sounds.langOf(t.lang, t.name) === 'en').sort((a, b) => !!b.main - !!a.main)[0]; if (!t || !t.at.length) return; const raw = !!t.head && profile().subStyle !== false; await minute(p, m, t, k, raw).catch(() => { }); if (from % inside.STEP > 25) minute(p, m, t, k + 1, raw).catch(() => { });
  },
  // English subtitles for a TV, as one piece: the ones inside the video first, because they were made for it. Others are put in time as on the PC
  // from: the spot being watched. A long movie is not read in time, so then the lines from there on come first: until says how far they go
  // The TV is not in use anymore, or another version is on its way there
  tvSubsStop: () => readersStop(),
  async tvSubs(token, i, lang, { pick = null, ms = 9000, from = 0 } = {}) {
    const p = plays.get(token); if (!p) return null; const ref = p.ref || '', key = pick && Number.isInteger(pick.n) ? p.subs?.[pick.n]?.url : null, by = k => ref ? api.subShift(`${ref}|${k}`) : 0, tv = by('tv');
    if (!key) {
      const t = await tvTrack(p, lang, pick), wait = n => new Promise(r => setTimeout(r, n));
      if (t && !t.at.length) { const l = await within(inside.lines(p.now.file, await playingInside(p), t, 0, 1e6, false, 6000, 8).catch(() => null), ms); if (l?.length) return { vtt: oneFile(l, by('in') + tv), from: 'video' }; }
      else if (t) {
        const now = p.now, w = await tvWhole(p, t, from), ends = Date.now() + ms, late = ends + 3000, enough = () => w.state !== 'reading' || Date.now() >= (w.share > .6 ? late : ends) && (w.reach(from) > from + 180 || Date.now() >= late); while (!enough() && p.now === now) await Promise.race([w.done, wait(250)]);
        const l = w.lines(), until = w.state === 'done' ? null : w.reach(from); if (l.length && (until === null || until > from + 20)) return { vtt: oneFile(l, by('in') + tv), from: 'video', ...(until !== null && Number.isFinite(until) && { until }) };
      }
    }
    await api.subtitles(token, i); const re = lang === 'en' ? /^en/i : new RegExp(`^${lang}`, 'i'), all = p.subs.map((s, n) => ({ s, n })).filter(x => re.test(x.s.lang)), fits = lang === 'en' ? await within(api.subSync(token).catch(() => null), 12000) : null, fit = n => fits?.find(f => f.n === n && f.sure), order = [...all.filter(x => x.s.url === key), ...(fits || []).filter(f => f.sure).map(f => all.find(x => x.n === f.n)), ...all].filter(Boolean);
    for (const { n } of [...new Set(order)].slice(0, 6)) try { const f = fit(n) || (key && (await within(api.subSync(token, n).catch(() => null), 9000))?.[0]), text = await api.subtitleText(token, n); return { vtt: shifted(text, (f?.sure ? f.shift + by('sync') : by('v2')) + tv, f?.sure ? f.speed : 1), from: 'addon', synced: !!f?.sure }; } catch { /* the next one */ } return null;
  },
  // While somebody still chooses a TV: a head start
  async tvSubsAhead(token, from) { const p = plays.get(token); if (!p?.now || p.live) return; const t = await tvTrack(p, 'en', null); if (t?.at.length) await tvWhole(p, t, from); },
  // How far the lines go by now, for a TV that began with only a part of them. null: all of them are here
  tvSubsUntil(token, at) { const l = [...plays.get(token)?.now?.whole?.values() || []].filter(w => w.state !== 'failed'); if (!l.length) return -1; const r = Math.min(...l.map(w => w.state === 'done' ? Infinity : w.reach(Number(at) || 0))); return Number.isFinite(r) ? r : null; },
  // The sound tracks of the file that is playing, as the file itself names them
  async fileSounds(token) { const m = await within(Promise.resolve(playingInside(plays.get(token))), 9000); return (m?.sound || []).map(t => ({ ...t, lang: sounds.langOf(t.tag, t.name) })); },
  // How much later (or earlier, below zero) the subtitles of a title should come, for this profile
  subShift(ref, v) { const p = profile(), l = p.subShift || {}; if (v === undefined) return l[ref] || 0; const n = Math.max(-60, Math.min(60, Number(v) || 0)); delete l[ref]; if (n && /^[\w:|.-]{3,120}$/.test(ref)) l[ref] = n; p.subShift = Object.fromEntries(Object.entries(l).slice(-300)); store.soon(); return n; },
  // Whether [door slams] and the like are left out, for this profile
  subTidy(v) { const p = profile(); if (v !== undefined) { p.subTidy = !!v; store.soon(); } return p.subTidy !== false; },
  async subtitleText(token, n) { const p = plays.get(token); if (!p?.subs?.[n]) return null; return d.toVtt(await subText(p, n)); },
  async subtitleStyled(token, n) { const p = plays.get(token); if (!p?.subs?.[n]) return null; const t = await subText(p, n); return /^\[V4\+? Styles\]/im.test(t) && /^Dialogue:/m.test(t) && t.length < 12e6 ? t : null; },

  // progress and lists
  saveProgress: rec => { watching = Date.now(); if (rec?.kind === 'mark') countWatching('t', rec.key, rec.time, rec.ref || null); else if (rec?.item) store.remember(profile().id, rec.item); store.setProgress(profile().id, rec); watched.note(profile(), rec); },
  // ---- everything watched, title by title ----
  watched: o => watched.view(profile(), o || {}), watchedOne: ref => { const p = profile(), t = watched.book(p)[ref]; return t ? { ...watched.line(p, ref, t), eps: t.eps } : null; },
  watchedMark(item, ids, on) { if (!item?.ref) return null; const p = profile(); watched.mark(p, item, Array.isArray(ids) ? ids.map(String) : null, !!on); store.save(); return api.watchedOne(item.ref); }, watchedForget(ref) { watched.forget(profile(), String(ref)); store.save(); },
  // How many episodes a few of them have. Asked once in a while, and only for titles that are on the screen
  async watchedCount(refs) { const p = profile(), all = watched.book(p), old = Date.now() - 3 * 864e5, l = (Array.isArray(refs) ? refs : []).slice(0, 12).filter(r => all[r]?.i && !((all[r].asked || 0) > old)); await Promise.all(l.map(async ref => { try { const e = entry(all[ref].i), m = await addons.fetchMeta(store.data.addons, e); if (m) watched.count(p, ref, episodesOf(m), { genres: m.genres || (m.genre ? [].concat(m.genre) : null), anime: filler.isAnime(m) || !!e.ids?.some(i => /^(kitsu|mal|anilist):/.test(i.id)) }); else all[ref].asked = Date.now(); } catch { /* the next time */ } })); if (l.length) store.soon(); return Object.fromEntries(refs.filter(r => all[r]).map(r => [r, watched.line(p, r, all[r])])); },
  forgetProgress: key => store.forgetProgress(profile().id, key),
  // A show is done only after its last released episode. This also brings a show back when a new one comes out.
  async continueCheck() {
    const p = profile(); let changed = false;
    await Promise.all(store.finishedShows(p.id).map(async r => {
      const list = episodesOf(await addons.fetchMeta(store.data.addons, entry(r.item)).catch(() => null)), i = list.findIndex(v => v.id === r.video.id || (v.season === r.video.season && v.episode === r.video.episode)), n = i < 0 ? null : list[i + 1];
      if (n && n.season > 0 && !(n.released && new Date(n.released) > new Date())) { store.queueNext(p.id, r.key, n); changed = true; }
    }));
    return changed;
  },
  youtubeHistory: (q, n, from) => history.find(profile(), q, Math.min(200, Number(n) || 60), Number(from) || 0),
  youtubeForget(id) { const p = profile(); delete p.seen?.[id]; delete p.progress[`yt:${id}`]; store.save(); },
  youtubeClearHistory() { const p = profile(); p.seen = {}; for (const k of Object.keys(p.progress)) if (k.startsWith('yt:')) delete p.progress[k]; store.save(); },
  // text: a history file from Google Takeout. With an account connected, Google is asked how long each video is, so Shorts can be left out
  async youtubeAddHistory(text) {
    const p = profile(), a = account(p); let list = history.parse(text), checked = false;
    if (a) try { const by = new Map(); for (let i = 0; i < list.length; i += 50) for (const v of a._long(await a.byIds(list.slice(i, i + 50).map(r => r.video.id)))) by.set(v.id, v); list = list.filter(r => by.has(r.video.id)).map(r => ({ at: r.at, video: { ...r.video, length: by.get(r.video.id).length, duration: by.get(r.video.id).duration } })); checked = true; } catch { /* kept as they are */ }
    p.seen ||= {}; let n = 0; for (const r of list) if (!p.seen[r.video.id]) { p.seen[r.video.id] = { at: r.at, time: 0, duration: 0, video: r.video }; n++; } history.trim(p); store.save(); return { added: n, checked };
  },
  continueWatching: () => { const p = profile(), no = unwanted(p); return store.continueWatching(p.id).filter(r => r.kind !== 'youtube' || !no.video(r.video) && !no.channel(r.video)); },
  watchStats: () => store.watchStats(profile().id),
  // New seasons and sequels to what this profile watched or liked, never for something it disliked
  async alerts() {
    const p = profile(), rated = Object.values(p.ratings || {}).filter(r => r.kind === 'title'), no = new Set(rated.filter(r => r.value < 0).map(r => r.key)), gone = new Set(p.dismissed || []);
    const recs = Object.values(p.progress), from = new Map();
    for (const r of recs.filter(r => r.kind === 'title').sort((a, b) => b.at - a.at)) if (smart.watchWeight(r) > 0) from.set(r.item.ref, { item: r.item, last: r.at, upTo: r.next ? Math.max(0, r.video.season - 1) : r.video?.season || 0, enough: r.duration > 0 && r.time / r.duration > 0.5 });
    for (const r of rated) if (r.value > 0) { const f = from.get(r.key); f ? f.enough = true : from.set(r.key, { item: r.item, last: 0, upTo: 0, enough: true }); }
    const all = [...from.values()].filter(f => !no.has(f.item.ref)), out = [], meta = item => addons.fetchMeta(store.data.addons, entry(item)).catch(() => null);
    await Promise.all(all.filter(f => f.item.type !== 'movie').slice(0, 40).map(async f => {
      const seen = new Set(recs.filter(r => r.kind === 'mark' && r.ref === f.item.ref && r.time > 20).map(r => r.videoId)), a = alerts.season(episodesOf(await meta(f.item)), { ...f, seen });
      if (a) out.push({ ...a, key: `${f.item.ref}:${a.id}`, item: view(entry(f.item)) });
    }));
    const films = all.filter(f => f.item.type === 'movie' && f.enough && f.item.imdb).slice(0, 40), next = await alerts.sequels(films.map(f => f.item.imdb)), used = new Set();
    await Promise.all(films.flatMap(f => (next.get(f.item.imdb) || []).map(async n => {
      const a = alerts.sequel({ date: n.date, from: f.item.name }, f.last), ref = `movie|${n.id}`; if (!a || used.has(ref) || no.has(ref) || p.progress[`title:${ref}`]) return; used.add(ref);
      const item = { ref, type: 'movie', name: n.name, imdb: n.id, ids: [{ type: 'movie', id: n.id }], sources: [] }, m = await meta(item), e = entry({ ...item, name: m?.name || n.name });
      for (const k of ['poster', 'background', 'description']) e[k] ||= m?.[k] || null; e.year ||= parseInt(m?.releaseInfo) || new Date(a.at).getFullYear();
      out.push({ ...a, key: `${ref}:sequel`, item: view(e) });
    })));
    return out.filter(a => !gone.has(a.key)).sort((a, b) => b.out - a.out || (a.out ? b.at - a.at : a.at - b.at)).slice(0, 30);
  },
  // Everything coming out, day by day: this profile's shows and reminders, plus premieres and movies most people know
  // deep: also look further for your own titles that the lists have no date for, which takes longer
  async calendar(deep) {
    const p = profile(), span = calendar.range(), no = new Set(Object.values(p.ratings || {}).filter(r => r.kind === 'title' && r.value < 0).map(r => r.key)), mine = new Map(), put = i => { if (i?.ref && !i.live && !no.has(i.ref) && !mine.has(i.ref)) mine.set(i.ref, i); };
    for (const r of Object.values(p.reminders || {})) put(r.item); for (const r of Object.values(p.progress).filter(r => r.kind === 'title').sort((a, b) => b.at - a.at)) if (r.item.type !== 'movie' && smart.watchWeight(r) > 0) put(r.item);
    for (const x of p.list) if (x.kind !== 'youtube') put(x); for (const r of Object.values(p.ratings || {})) if (r.kind === 'title' && r.value > 0) put(r.item);
    const all = [...mine.values()].slice(0, 120), events = [], had = new Set(), push = (e, item, yours) => { const id = `${item.ref}|${e.day}`; if (had.has(id)) return; had.add(id); events.push({ id, day: e.day, at: e.at || null, text: e.text, on: e.on || null, start: !!e.start, yours, weight: e.weight || 0, item }); };
    const later = [...all.filter(i => i.type === 'movie' && i.imdb && !(i.year && i.year < new Date().getFullYear() - 1)).map(i => i.imdb)], [, tv, film] = await Promise.all([
      pool(all.filter(i => i.type !== 'movie'), 8, async i => { const l = await comingUp(i, span); if (l.length) { const v = view(entry(i)); for (const e of l) push(e, v, true); } }),
      calendar.shows(d.country, span).catch(() => null), calendar.films(d.country, span, later).catch(() => null)]);
    // Your own titles that none of those lists had: look further, and keep the ones with only a rough date apart
    const waiting = []; await pool(all.filter(i => !events.some(e => e.item.ref === i.ref) && !(i.type === 'movie' && ((film || []).some(f => f.imdb === i.imdb) || i.year && i.year < new Date().getFullYear()))).slice(0, 40), 3, async i => { const n = deep ? await comesOut(i).catch(() => null) : nextUp.get(i.ref)?.value; if (!n || n.over) return; const v = view(entry(i)); if (n.day) { if (n.day <= span.to) push({ ...n, start: true }, v, true); else waiting.push({ item: v, text: n.text, day: n.day, about: null, from: n.from }); } else if (n.about || p.reminders?.[i.ref]) waiting.push({ item: v, text: n.text || null, day: null, about: n.about || null, from: n.from || null }); });
    const busy = new Set(events.map(e => e.item.ref));
    for (const e of tv || []) { const ref = `series|${e.imdb}`; if (busy.has(ref) || no.has(ref)) continue; const x = index.add({ id: e.imdb, imdb_id: e.imdb, type: 'series', name: e.name, year: e.year, genres: e.genres, poster: e.poster }, null); if (x && !busy.has(refOf(x)) && !no.has(refOf(x))) push(e, view(x), mine.has(refOf(x))); }
    await pool(film || [], 8, async e => { const ref = `movie|${e.imdb}`; if (no.has(ref)) return; const bare = { ref, type: 'movie', name: e.name || mine.get(ref)?.name || 'Movie', imdb: e.imdb, ids: [{ type: 'movie', id: e.imdb }], sources: [], year: parseInt(e.day) }, m = index.get(ref)?.poster ? null : await addons.fetchMeta(store.data.addons, bare).catch(() => null), x = entry({ ...bare, name: m?.name || bare.name, genres: m?.genres || [] });
      for (const k of ['poster', 'background', 'description']) x[k] ||= m?.[k] || null; if (!x.genres?.length) x.genres = m?.genres || []; push(e, view(x), mine.has(ref)); });
    for (const r of Object.values(p.reminders || {})) { const l = events.filter(e => e.item.ref === r.ref).map(({ day, at, text }) => ({ day, at, text })); if (l.length && JSON.stringify(l) !== JSON.stringify(r.events)) { r.events = l; store.soon(); } }
    return { today: calendar.localDay(Date.now()), from: span.from, to: span.to, missing: [!tv && 'shows', !film && 'movies'].filter(Boolean), waiting, events: events.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : b.yours - a.yours || b.weight - a.weight) };
  },
  comesOut: item => comesOut(item),
  // Finds shows and movies by name, and when each comes out next. Ones that are finished or already out are left off
  async upcoming(q) {
    q = String(q || '').trim().slice(0, 80); if (!q) return []; const want = normTitle(q), rank = e => { const n = normTitle(e.name); return n === want ? 0 : n.startsWith(want) ? 1 : n.includes(want) ? 2 : 3; }, year = new Date().getFullYear();
    const own = (await addons.searchTitles(store.data.addons, q, index).catch(() => [])).filter(e => !addons.isLive(e.type) && rank(e) < 3 && !(e.type === 'movie' && e.year && e.year < year));
    for (const x of await calendar.shows(d.country, calendar.range()).catch(() => [])) if (normTitle(x.name).includes(want)) { const e = index.add({ id: x.imdb, imdb_id: x.imdb, type: 'series', name: x.name, year: x.year, genres: x.genres, poster: x.poster }, null); if (e) own.push(e); }
    for (const x of await calendar.films(d.country, calendar.range()).catch(() => [])) if (normTitle(x.name).includes(want)) { const ref = `movie|${x.imdb}`, e = entry({ ref, type: 'movie', name: x.name, imdb: x.imdb, ids: [{ type: 'movie', id: x.imdb }], sources: [], year: parseInt(x.day) }); if (e) own.push(e); }
    const list = [...new Set(own)].sort((a, b) => rank(a) - rank(b)).slice(0, 14), out = []; await pool(list, 4, async e => { const v = view(e), n = await comesOut(v).catch(() => null); if (n && !n.over) out.push({ item: view(e), ...n, order: list.indexOf(e) }); });
    return out.sort((a, b) => rank(a.item) - rank(b.item) || !!b.day - !!a.day || !!b.about - !!a.about || a.order - b.order);
  },
  async remind(item, on, events) {
    let l = Array.isArray(events) ? events.filter(e => /^\d{4}-\d\d-\d\d$/.test(e?.day)).map(e => ({ day: e.day, at: Number(e.at) || null, text: String(e.text || '').slice(0, 80) })) : null;
    if (on && !l?.length) l = item.type === 'movie' ? item.imdb ? (await calendar.films(d.country, calendar.range(), [item.imdb]).catch(() => [])).filter(f => f.imdb === item.imdb).map(({ day, at, text }) => ({ day, at, text })) : [] : await comingUp(item, calendar.range());
    if (on && !l.length) { const n = await comesOut(item).catch(() => null); if (n?.day) l = [{ day: n.day, at: n.at, text: n.text }]; }
    return store.remind(profile().id, item, !!on, l || []);
  },
  reminders: () => Object.keys(profile().reminders || {}),
  // What the bell shows for this profile
  notices() {
    const p = profile(), gone = new Set(p.dismissed || []), all = Object.values(p.reminders || {});
    return { out: all.map(r => calendar.due(r)).filter(n => n && !gone.has(n.key)).map(n => ({ ...n, read: gone.has('read:' + n.key) })).sort((a, b) => a.day < b.day ? 1 : -1), soon: all.map(r => ({ item: r.item, next: calendar.next(r) })).sort((a, b) => (a.next?.day || '9') < (b.next?.day || '9') ? -1 : 1), videos: (p.bellNews || []).filter(n => !gone.has(n.key) && Date.now() - n.at < 21 * 864e5).map(n => ({ ...n, read: gone.has('read:' + n.key) })), gone: [...gone].filter(k => /^(read:)?(update|setup|party|shared):/.test(k)), history: !!p.ytSeen };
  },
  noticesRead: keys => { for (const k of (Array.isArray(keys) ? keys : []).slice(0, 60)) if (!(profile().dismissed || []).includes('read:' + k)) store.dismissAlert(profile().id, 'read:' + String(k).slice(0, 200)); },
  dismissAlert: key => store.dismissAlert(profile().id, String(key)),
  youtubeVotes: id => profile().votes === false ? null : votes(id),
  async titleRating(item) { const m = await addons.fetchMeta(store.data.addons, entry(item)); return Number(m?.imdbRating) || null; },
  watchDetails: span => store.watchDetails(profile().id, String(span)),
  customRows: () => (profile().customRows || []).map(r => ({ kind: 'youtube', page: 'youtube', ...r })),
  async customRowTitles(id) {
    const r = (profile().customRows || []).find(x => x.id === id); if (!r) return []; const fits = e => r.page === 'movie' ? group(e.type) === 'movie' : r.page === 'series' ? group(e.type) === 'series' : true;
    if (r.kind === 'service') { const got = await services.catalog(r.words, index), [a, b] = ['Trending shows', 'Trending movies'].map(l => (got.rows.find(x => x.label === l)?.items || []).filter(fits)), out = []; for (let i = 0; i < 40; i++) out.push(...[a[i], b[i]].filter(Boolean)); return out.slice(0, 40).map(view); }
    const got = await api.smartSearch(r.words).catch(() => null), l = (got?.items || await api.search(r.words)).filter(i => !i.live && fits(i)); return l.slice(0, 40);
  },
  saveCustomRow: row => store.saveCustomRow(profile().id, row || {}),
  removeCustomRow: id => store.removeCustomRow(profile().id, id),
  // Each comma-separated topic is searched by itself, then widened with what YouTube suggests beside the best matches
  async customRowVideos(id) {
    const p = profile(), r = (p.customRows || []).find(x => x.id === id); if (!r) return [];
    const key = `${p.id}|${r.words}`; let hit = customCache.get(key);
    if (!hit || hit.until < Date.now()) {
      const y = youtube(p.id), topics = [...new Set(r.words.split(/[,;\n]/).map(t => t.trim()).filter(Boolean))].slice(0, 6);
      const got = await Promise.allSettled(topics.map(t => y.search(t))); if (got.every(g => g.status === 'rejected')) throw got[0].reason;
      const found = got.map(g => g.value || []), about = topics.map(t => smart.words(t));
      const more = await Promise.all(found.slice(0, 3).map((l, i) => l[0] ? y.related(l[0].id).then(vs => vs.filter(v => { const w = new Set(smart.words(`${v.title} ${v.channel}`)); return about[i].length && about[i].every(x => w.has(x)); })).catch(() => []) : []));
      hit = { until: Date.now() + 30 * 60e3, lists: found.map((l, i) => [...l, ...(more[i] || [])]) }; if (customCache.size > 60) customCache.clear(); customCache.set(key, hit);
    }
    const thumbs = Object.values(p.ratings || {}).filter(x => x.kind === 'youtube'), feel = new Map(), chan = v => v.channelId || v.channel; for (const t of thumbs) feel.set(chan(t.video), (feel.get(chan(t.video)) || 0) + t.value);
    const skip = new Set([...thumbs.filter(t => t.value < 0).map(t => t.video.id), ...Object.values(p.progress).filter(x => x.kind === 'youtube' && x.duration && x.time / x.duration > 0.9).map(x => x.video.id)]), per = new Map(), liked = [], out = [], low = [];
    const lists = hit.lists.map(l => notHidden(p, l)); for (let i = 0; i < 70; i++) for (const l of lists) { const v = l[i]; if (!v || skip.has(v.id)) continue; const f = feel.get(chan(v)) || 0, n = per.get(chan(v)) || 0; if (f <= -2 || n >= (f > 0 ? 5 : 3)) continue; skip.add(v.id); per.set(chan(v), n + 1); (f > 0 ? liked : f < 0 ? low : out).push(v); }
    return [...liked, ...out, ...low].slice(0, 40);
  },
  rate: (what, value) => store.rate(profile().id, what, value),
  ratings: () => Object.fromEntries(Object.values(profile().ratings || {}).map(r => [r.key, r.value])),
  toggleList: item => store.toggleList(profile().id, item),
  myList: () => profile().list,

  // YouTube
  async youtubeState() {
    const p = profile(), a = account(p); let subscribed = [], problem = null;
    if (a) try { subscribed = (await a.subscriptions()).map(c => c.id); } catch (e) { problem = { code: e.code || 'other', message: e.message }; }
    const later = a && !problem ? await a.laterIds().catch(() => []) : [];
    return { signedIn: !!a, later, canEdit: !!unseal(p.google)?.comments, hasClient: !!unseal(p.google)?.client, subscribed, problem, follows: p.follows };
  },
  // First-time setup helpers. The second one only reads files Google names client_secret, newly saved in Downloads.
  setupDone() { delete profile().fresh; store.save(); },
  async youtubeSignOut() { const p = profile(), s = unseal(p.google); if (s?.refresh) await google.revoke(s.refresh); dropGoogle(p, true); },
  youtubeForgetClient() { dropGoogle(profile(), false); },
  youtubeRecheck() { mineOf.delete(profile().id); accounts.delete(profile().id); },
  unfollowAll() { profile().follows = []; store.save(); },
  // What YouTube itself offers while typing. Only the letters typed are sent, with no account
  async youtubeSuggest(q) { q = String(q || '').trim().slice(0, 100); if (q.length < 2) return []; const r = await addons.getJson(`https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=en&q=${encodeURIComponent(q)}`, { timeout: 5000, ttl: 6e5 }); return (Array.isArray(r?.[1]) ? r[1] : []).filter(x => typeof x === 'string' && x && !/#?shorts\b/i.test(x)).slice(0, 8); },
  async youtubeSubscribe(id, name, on) { const p = profile(), a = needAccount(); if (!/^UC[\w-]{22}$/.test(id)) throw new Error('This channel could not be found.'); if (!unseal(p.google)?.comments) throw new Error('Google has to approve this once for your profile.'); const now = await a.subscribe(id, String(name || '').slice(0, 100), !!on); if (!now) api.bell(id, name, false); return now; },
  // Couchside's own bell for a channel: a notice when it uploads. YouTube's bell cannot be reached by apps
  bell(id, name, on) { const p = profile(); if (!/^UC[\w-]{22}$/.test(id)) return false; const l = p.bells ||= {}; if (on) l[id] ||= { name: String(name || '').slice(0, 100), since: Date.now() }; else { delete l[id]; p.bellNews = (p.bellNews || []).filter(n => n.video.channelId !== id); } if (Object.keys(l).length > 100) delete l[Object.keys(l)[0]]; store.save(); return !!on; },
  bells: () => Object.keys(profile().bells || {}),
  async bellCheck() {
    const p = profile(), l = Object.entries(p.bells || {}); if (!l.length) return 0; const y = youtube(p.id); let fresh = 0;
    for (const [id, c] of l) { try { const vs = (await y.channelUploads({ id, name: c.name })).filter(v => v.date > c.since).sort((a, b) => a.date - b.date); for (const v of vs.slice(-5)) if (!(p.bellNews ||= []).some(n => n.video.id === v.id)) { p.bellNews.push({ key: 'up:' + v.id, at: v.date, video: { id: v.id, title: v.title, channel: c.name, channelId: id, thumb: v.thumb } }); fresh++; } if (vs.length) c.since = vs.at(-1).date; } catch { /* next time */ } }
    if (fresh) { p.bellNews = p.bellNews.sort((a, b) => b.at - a.at).slice(0, 40); store.save(); } return fresh;
  },
  async youtubeSearch(q) { const p = profile(); return notHidden(p, await youtube(p.id).search(q)); }, songSearch: q => youtube(profile().id).search(q),
  // A whole channel this profile does not want to see. Kept as a dislike, so it goes along to the phone and into backups
  hideChannel(c, on) { const p = profile(), id = String(c?.id || ''); if (!/^UC[\w-]{22}$/.test(id)) throw new Error('This channel could not be found.'); const name = String(c.name || '').slice(0, 100), old = p.ratings?.['channel|' + id]?.channel;
    if (on) { const i = p.follows.findIndex(x => x.id === id), followed = i >= 0 || !!old?.followed, bell = !!p.bells?.[id] || !!old?.bell; if (i >= 0) p.follows.splice(i, 1); api.bell(id, name, false); store.rate(p.id, { key: 'channel|' + id, kind: 'channel', channel: { id, name, ...(followed && { followed }), ...(bell && { bell }) } }, -1); }
    else { store.rate(p.id, { key: 'channel|' + id, kind: 'channel', channel: { id, name } }, 0); if (old?.followed && !p.follows.some(x => x.id === id)) p.follows.push({ id, name: old.name || name }); if (old?.bell) api.bell(id, old.name || name, true); } // shown again: followed as before, with its bell
    store.save(); return api.hiddenChannels(); },
  hiddenChannels: () => Object.values(profile().ratings || {}).filter(r => r.kind === 'channel').sort((a, b) => b.at - a.at).map(r => r.channel),

  // This profile's own music: likes and playlists of the YouTube account connected to it, songs it played, and its thumbs. Nobody else's
  async musicYours(fresh) {
    const p = profile(), a = account(p), k = mineOf.get(p.id); if (!fresh && k && k.a === a && Date.now() - k.at < 10 * 60e3) return k.v; let got = { liked: [], lists: [] }, problem = null; if (a) try { got = await a.music(); } catch (e) { problem = e.message; }
    const m = tunes(), no = new Set([...Object.values(p.ratings || {}).filter(r => r.kind === 'youtube' && r.value < 0).map(r => r.video.id), ...Object.values(m.taste).filter(t => t.value < 0).map(t => t.id)]), asSong = t => ({ id: t.id, title: `${t.artist} - ${t.title}`, channel: t.artist, channelId: t.channelId, duration: t.duration });
    const seen = Object.values(p.seen || {}).filter(r => r.cat === 'Music' || / - Topic$|VEVO$/i.test(r.video.channel || '') || /\bofficial (music )?(video|audio)\b|\blyric video\b/i.test(r.video.title)).sort((x, y) => y.at - x.at).slice(0, 300).map(r => r.video), rated = [...Object.values(m.taste).filter(t => t.value > 0).sort((x, y) => y.at - x.at).map(asSong), ...Object.values(p.ratings || {}).filter(r => r.kind === 'youtube' && r.value > 0 && seen.some(v => v.id === r.video.id)).map(r => r.video)];
    const y = M.yours({ ...got, played: seen, rated }, no), v = { connected: !!a, problem, ...y }; if (!problem) mineOf.set(p.id, { a, at: Date.now(), v }); return v;
  },
  async musicMine() { const y = await api.musicYours(); return { connected: y.connected, problem: y.problem, total: y.all.length, liked: y.liked.slice(0, 100), played: y.played.slice(0, 30), lists: y.lists.map(l => ({ id: l.id, name: l.name, count: l.songs.length })), artists: y.artists.slice(0, 18).map(x => ({ ...x.seed })) }; },
  async musicList(id) { return (await api.musicYours()).lists.find(l => l.id === id)?.songs || []; },
  // Everything of theirs, shuffled, with nothing played lately at the front
  async musicMix() { const y = await api.musicYours(), late = new Set(tunes().recent.slice(-40)), l = M.shuffle(y.all); return M.arrange([[...l.filter(s => !late.has(s.id)), ...l.filter(s => late.has(s.id))].slice(0, 300)], tunes().taste).slice(0, 60); },

  // ---- Twitch. Each profile signs in by itself, on Twitch's own page ----
  twitchHome() { const p = profile(), t = twitch(p); return { ready: !!d.twitchClient, user: t?.signedIn ? { login: t.t.login, name: t.t.name } : null, saved: p.twitchSaved || [], side: p.twitchSide !== false, wide: p.twitchWide || 360, bubbles: p.twitchBubbles !== false }; },
  async twitchBegin() { const t = twitch(profile()); if (!t) throw new Error('Signing in to Twitch is not set up in this version yet.'); return t.begin(); },
  twitchFinish: device => twitch(profile()).finish(String(device)),
  async twitchOut() { const p = profile(); await twitch(p)?.signOut(); await d.clearTwitch?.(p.id); },
  async twitchLive() { const p = profile(), t = twitch(p), f = await t.followed(), had = new Set(f.map(x => x.login)), rest = (p.twitchSaved || []).map(x => x.login).filter(l => !had.has(l)); return [...f, ...rest.length ? await t.live(rest).catch(() => []) : []].sort((a, b) => b.viewers - a.viewers); },
  twitchTop: game => twitch(profile()).top(/^\d{1,20}$/.test(game || '') ? game : undefined), twitchGames: () => twitch(profile()).games(),
  twitchSearch(q) { return twitch(profile()).search(String(q || '').trim().slice(0, 80)); }, twitchChannel: login => { if (!W.NAME.test(login)) throw new Error('That channel was not found on Twitch.'); return twitch(profile()).channel(login.toLowerCase()); }, twitchName: t => W.channelOf(t),
  twitchSave(c) { const p = profile(), login = W.channelOf(c?.login); if (!login) throw new Error('That channel was not found on Twitch.'); const l = p.twitchSaved ||= [], i = l.findIndex(x => x.login === login); if (i >= 0) l.splice(i, 1); else l.unshift({ login, name: String(c.name || login).slice(0, 40), face: /^https:\/\/static-cdn\.jtvnw\.net\//.test(c.face || '') ? String(c.face).slice(0, 300) : null }); l.splice(80); store.save(); return i < 0; },
  twitchPrefs(o) { const p = profile(); if ('side' in o) p.twitchSide = !!o.side; if ('wide' in o) p.twitchWide = Math.min(700, Math.max(280, Math.round(Number(o.wide)) || 360)); if ('bubbles' in o) p.twitchBubbles = !!o.bubbles; store.soon(); },

  // ---- Music. Every profile has its own stations and its own taste ----
  musicHome() { const m = tunes(); return { stations: m.stations, liked: Object.values(m.taste).filter(t => t.value > 0).sort((a, b) => b.at - a.at).slice(0, 60), crates: M.CRATES.map(([id, name]) => ({ id, name })), volume: m.volume ?? 1, how: m.how || 'both' }; },
  // What a station plays: 'artist' only that artist, 'both' mixed with artists like them, 'scene' only the others
  musicHow(how) { if (!['artist', 'both', 'scene'].includes(how)) throw new Error('This choice does not exist.'); tunes().how = how; store.soon(); return how; },
  async musicSearch(q) { q = String(q || '').trim().slice(0, 120); if (!q) return []; const y = youtube(profile().id), mine = api.musicYours().catch(() => ({ all: [], artists: [] })), found = await y.search(q); let l = M.found(found, q); if (l.length < 6) l = M.found([...found, ...await y.search(`${q} music`).catch(() => [])], q); const w = M.flat(q).split(' '), own = (await mine).all.filter(s => { const t = M.flat(`${s.artist} ${s.title}`); return w.every(x => t.includes(x)); }).slice(0, 12), had = new Set(own.map(M.same)); return [...own.map(s => ({ ...s, own: true })), ...l.filter(s => !had.has(M.same(s)))]; },
  async musicCrate(id) { const c = M.CRATES.find(x => x[0] === id); if (!c) return []; const [l, y] = await Promise.all([youtube(profile().id).search(c[2]).then(v => M.songs(v)), api.musicYours().catch(() => ({ artists: [] }))]); return M.arrange([M.familiar(l, y.artists)], tunes().taste); },
  // The next songs of a station: YouTube's own mix around its first song and around songs liked on it, with this profile's taste applied
  async musicNext(seed, had, how) {
    seed = song(seed); const m = tunes(), y = youtube(profile().id), st = m.stations.find(s => s.id === seed.id), recent = [...new Set([seed.id, ...(had || []).map(String).slice(-200), ...m.recent.slice(-60)])], up = Object.values(m.taste).filter(t => t.value > 0 && t.station === seed.id).sort((a, b) => b.at - a.at).slice(0, 2), last = (had || []).at(-1), from = [...new Set([seed.id, ...up.map(t => t.id), ...(recent.length > 20 && /^[\w-]{11}$/.test(last || '') ? [last] : [])])];
    // After a long mix come more long mixes like it
    if (M.isLong(seed)) { const none = () => [], [a, b] = await Promise.all([y.mix(seed.id).then(M.longs, none), y.related(seed.id).then(M.longs, none)]); let l = M.arrange([a, b], m.taste, recent); if (l.length < 5) l = M.arrange([l, await y.search(seed.title.slice(0, 80)).then(M.longs, none)], m.taste, recent); if (!l.length) l = M.arrange([a, b], m.taste, [seed.id, ...(had || []).slice(-8)]); if (st) st.at = Date.now(); if (l.length) return l.slice(0, 25); }
    if (!['artist', 'both', 'scene'].includes(how)) how = m.how || 'both';
    { const none = () => [], A = seed.artist, down = new Set(Object.values(m.taste).filter(t => t.value < 0).flatMap(t => [t.id, M.same(t)])), fresh = l => { const seen = new Set(recent); return l.filter(s => { const k = M.same(s); if (seen.has(s.id) || seen.has(k) || down.has(s.id) || down.has(k)) return false; seen.add(s.id); seen.add(k); return true; }); };
      const theirs = async () => { const l = (await Promise.all([y.mix(seed.id), y.search(`${A} songs`), y.search(`${A} official audio`)].map(p => p.then(M.songs, none)))).flat(), all = M.shuffle(M.only(l, A)); return fresh(all).length ? fresh(all) : all.filter(s => s.id !== last && !down.has(s.id)); };
      // Six artists of the scene at a time, the ones behind liked songs first, two songs of each
      const others = async () => { const liked = up.map(t => t.artist).filter(a => !M.only([{ artist: a }], A).length), off = new Set(Object.values(m.taste).reduce((o, t) => o.set(M.flat(t.artist), (o.get(M.flat(t.artist)) || 0) + t.value), new Map()).entries().filter(([, v]) => v <= -2).map(([a]) => a)), names = [...new Set([...M.shuffle(liked).slice(0, 1), ...M.shuffle(await music.scene(A).catch(none))])].filter(n => !off.has(M.flat(n))).slice(0, 6); return M.arrange((await Promise.all(names.map(n => y.search(`${n} official audio`).then(v => M.shuffle(fresh(M.only(M.songs(v), n)).slice(0, 8)).slice(0, 2), none)))).filter(l => l.length), m.taste, recent); };
      const [a, b] = await Promise.all([how === 'scene' ? [] : theirs(), how === 'artist' ? [] : others()]), out = how === 'artist' ? a : how === 'scene' ? b : b.length ? M.weave(b, a.slice(0, Math.ceil(b.length / 2))) : []; if (out.length) { if (st) st.at = Date.now(); return out.slice(0, 25); } } // nobody known like them: YouTube's own mix, as below
    const own = await api.musicYours().catch(() => ({ artists: [], all: [] })), lists = (await Promise.all(from.map(id => y.mix(id).then(l => M.familiar(M.songs(l), own.artists), () => [])))).filter(l => l.length); let out = M.arrange(lists, m.taste, recent);
    if (out.length < 5) { const more = await Promise.all([y.related(seed.id).then(l => M.songs(l.filter(v => v.duration)), () => []), y.search(`${seed.artist} songs`).then(l => M.songs(l), () => [])]); out = M.arrange([out, ...more.map(l => M.familiar(l, own.artists))], m.taste, recent); } // no mix for this one
    // YouTube's mix of a known artist is often nothing but that artist. Then others come from what people play beside it, two for each of theirs
    if (how !== 'artist') {
      const none = () => [], mine = l => M.only(l, seed.artist), rest = l => { const own = new Set(mine(l).map(s => s.id)); return l.filter(s => !own.has(s.id)); }; let b = rest(out);
      if (b.length < 6) b = M.arrange([b, ...(await Promise.all([y.related(seed.id), y.search(`songs like ${seed.title} ${seed.artist}`), y.search(`artists similar to ${seed.artist} songs`)].map(p => p.then(l => rest(M.songs(l.filter(v => v.duration))), none))))], m.taste, recent);
      if (b.length) out = how === 'scene' ? b : M.weave(b, mine(out).slice(0, Math.ceil(b.length / 2)));
    }
    if (!out.length) out = M.arrange(lists, m.taste, [seed.id, ...(had || []).slice(-8)]); if (st) st.at = Date.now(); return out.slice(0, 25);
  },
  musicStart(seed) { seed = song(seed); const m = tunes(), was = m.stations.find(s => s.id === seed.id); m.stations = [{ ...was, ...seed, at: Date.now() }, ...m.stations.filter(s => s.id !== seed.id)].slice(0, 24); store.save(); return m.stations; },
  musicForget(id) { const m = tunes(); m.stations = m.stations.filter(s => s.id !== id); store.save(); return m.stations; },
  musicPlayed(id) { const m = tunes(); if (/^[\w-]{11}$/.test(id)) { m.recent = [...m.recent.filter(x => x !== id), id].slice(-120); store.soon(); } },
  // The last 30 songs somebody really listened to, newest first, each of them once
  musicHeard(s) { s = song(s); const m = tunes(); m.heard = [{ ...s, at: Date.now() }, ...(m.heard || []).filter(x => x.id !== s.id)].slice(0, 30); store.soon(); }, musicPast: () => tunes().heard || [], musicPastClear() { tunes().heard = []; store.save(); return []; },
  musicRate(s, value, station) { s = song(s); const m = tunes(), was = m.taste[s.id]; if (!value || was?.value === value && value > 0) delete m.taste[s.id]; else m.taste[s.id] = { ...s, value: value > 0 ? 1 : -1, station: /^[\w-]{11}$/.test(station || '') ? station : null, at: Date.now() }; const l = Object.values(m.taste); if (l.length > 1500) delete m.taste[l.sort((a, b) => a.at - b.at)[0].id]; mineOf.delete(profile().id); store.save(); return m.taste[s.id]?.value || 0; },
  musicTaste: id => tunes().taste[id]?.value || 0,
  async musicCover(s) { s = song(s); const c = await music.cover(s, d.country || 'US').catch(() => null), m = tunes(), st = m.stations.find(x => x.id === s.id); if (c && st && st.art !== c.art) { st.art = c.art; store.soon(); } return c; },
  musicWords: s => music.words(song(s)).catch(() => ({ none: 'away' })),
  async youtubeUploads() {
    const p = profile(), a = account(p); let subs = [], problem = null;
    // The channels are remembered, so a sign-in that stopped working never takes the row away
    if (a) try { subs = await a.subscriptions(); const kept = subs.map(c => ({ id: c.id, name: c.name })); if (JSON.stringify(kept) !== JSON.stringify(p.subsKept)) { p.subsKept = kept; store.soon(); } } catch (e) { problem = { code: e.code || 'other', message: e.message }; subs = p.subsKept || []; }
    else if (p.google) { problem = { code: 'sealed', message: 'Windows could not open your saved YouTube connection. Connect again in Settings.' }; subs = p.subsKept || []; }
    const channels = [...new Map([...subs, ...p.follows].map(c => [c.id, c])).values()];
    if (!channels.length) return { videos: [], state: problem ? 'problem' : a ? 'ok' : 'none', problem };
    const { videos, failed } = await newest(youtube(p.id), channels);
    if (!videos.length && failed) throw new Error('YouTube is not answering right now. Check your internet connection, or try again in a few minutes.');
    if (a && !problem) try { // lengths, and leave out premieres that have not started
      const info = new Map((await a.byIds(videos.slice(0, 50).map(v => v.id))).map(v => [v.id, v]));
      for (const v of videos) { const i = info.get(v.id); if (i) Object.assign(v, { length: i.length, duration: i.duration, live: i.live, upcoming: i.upcoming }); }
    } catch { /* the row still works without lengths */ }
    return { videos: welcome(p, videos.filter(v => !v.upcoming)), state: 'ok', problem };
  },
  async youtubeLater() { const a = account(profile()); return a ? a.laterVideos() : []; },
  setYouTubeLater: (id, on) => needAccount().setLater(id, !!on),
  async youtubeLibrary() { const p = profile(), a = account(p); return a ? (await a.library()).map(r => ({ ...r, videos: welcome(p, r.videos) })).filter(r => r.videos.length) : []; },
  follow: ch => store.toggleFollow(profile().id, ch),
  // Search in your own words. Asked only when someone presses G or Enter, never while typing
  async ask(words, kind = 'all') {
    words = String(words || '').replace(/\s+/g, ' ').trim().slice(0, 300); if (!words) throw new Error('Type what you feel like first.'); if (!['all', 'youtube', 'music', 'twitch'].includes(kind)) kind = 'all';
    const ai = unseal(store.data.ai); if (ai?.kind !== 'gemini') throw new Error('Add a free Gemini key in Settings first.');
    const id = `${kind} ${words.toLowerCase()}`, old = asked.get(id); let got = old && Date.now() - old.at < 36e5 ? old.got : null;
    if (!got) {
      const left = askRest - Date.now(); if (left > 0) throw new Error(`The free Gemini limit is used up for now. Try again in ${left < 90e3 ? 'a minute' : left < 55 * 60e3 ? `${Math.ceil(left / 60e3)} minutes` : left < 90 * 60e3 ? 'an hour' : `${Math.round(left / 36e5)} hours`}.`);
      try { got = await gemini.find(ai, words, kind, undefined, new Date(), askModels); } catch (e) { if (e.rest) askRest = Date.now() + e.rest; throw e; } asked.set(id, { at: Date.now(), got }); if (asked.size > 40) asked.delete(asked.keys().next().value);
    }
    const none = () => [], mixed = (ls, key) => { const out = [], had = new Set(); for (let i = 0; ls.some(l => i < l.length); i++) for (const l of ls) { const x = l[i]; if (x && !had.has(key(x))) { had.add(key(x)); out.push(x); } } return out; };
    if (kind === 'music') return { say: got.say, songs: mixed(await Promise.all(got.searches.map(q => api.musicSearch(q).then(l => l.filter(x => !x.own).slice(0, 10), none))), x => x.id).slice(0, 40) };
    if (kind === 'twitch') { const errs = [], ls = await Promise.all(got.searches.map(q => api.twitchSearch(q).catch(e => { errs.push(e); return []; }))); if (errs.length && errs.length === ls.length) throw errs[0]; return { say: got.say, channels: mixed(ls.map(l => l.slice(0, 8)), x => x.login).slice(0, 24) }; }
    const y = youtube(profile().id), [titles, videos, more] = await Promise.all([titlesNamed(got.titles), Promise.all(got.searches.map(q => y.search(q).then(l => notHidden(profile(), l), none))).then(ls => mixed(ls, v => v.id).slice(0, 24)), kind === 'all' ? api.smartSearch(got.plain || words).then(r => r?.items || [], none) : []]);
    // What came out at another time than asked for goes, by its real year and not by the one Gemini gave
    const inTime = i => !got.from && !got.to || !parseInt(i.year) || parseInt(i.year) >= (got.from || 0) && parseInt(i.year) <= (got.to || 9999), shown = titles.map(view).filter(inTime), had = new Set(shown.map(i => i.ref));
    return { say: got.say, titles: shown, more: more.filter(i => !i.live && !had.has(i.ref) && inTime(i)).slice(0, 30), videos };
  },
  // Review summaries, free with a Gemini key: made as a title opens or a little ahead of that, then kept for a month
  reviewState(ref) { const k = store.data.summaries?.[ref]; const ai = unseal(store.data.ai); return { ready: ai?.kind === 'gemini', free: gemini.allowed(d.country), saved: k && !k.none && Date.now() - k.at < 30 * 864e5 ? k : null, none: !!k?.none && k.v === 2 && Date.now() - k.at < 14 * 864e5 }; },
  reviewSummary(title, patient = true) { const on = writing.get(title.ref); if (on) return on; const p = api.writeReview(title, patient).finally(() => writing.delete(title.ref)); writing.set(title.ref, p); return p; },
  // Titles someone is likely to open next, one after another and never more than forty a day
  async reviewsAhead(list) {
    if (reading || unseal(store.data.ai)?.kind !== 'gemini') return; reading = true; const day = new Date().toDateString(); if (aheadDay.day !== day) aheadDay = { day, n: 0 };
    try { for (const t of (list || []).slice(0, 12)) { const s = t?.ref && api.reviewState(t.ref); if (!s || s.saved || s.none || writing.has(t.ref)) continue; if (aheadDay.n++ >= 25) break; try { await api.reviewSummary({ ref: t.ref, name: t.name, type: t.type, year: parseInt(t.year) || null, imdb: t.imdb }, false); } catch (e) { if (!e.none) break; } await new Promise(r => setTimeout(r, d.aheadPause ?? 15000)); } } finally { reading = false; }
  },
  async writeReview(title, patient) {
    const ai = unseal(store.data.ai); if (ai?.kind !== 'gemini') throw new Error('Add a free Gemini key in Settings first.');
    let got; try { got = await gemini.summarize(ai, title, undefined, patient !== false); } catch (e) { if (!e.none) throw e; got = { none: true, v: 2 }; }
    const made = { ...got, at: Date.now() }, all = { ...store.data.summaries, [title.ref]: made };
    store.data.summaries = Object.fromEntries(Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 400)); store.save(); if (made.none) throw Object.assign(new Error('No reviews were found for this title yet.'), { none: true }); return made;
  },
  async saveAiKey(key) { if (!gemini.allowed(d.country)) throw new Error('Google does not offer free Gemini keys in your country.'); const s = seal(await gemini.checkKey(key)); if (!s) throw new Error('The key could not be protected, so it was not saved. Restart and try again.'); store.data.ai = s; store.save(); return true; },
  removeAiKey() { store.data.ai = null; store.save(); },

  // comments: posted only from these two calls, which the Comment and Reply buttons make
  async commentState() { const p = profile(), a = account(p), allowed = !!unseal(p.google)?.comments; return { connected: !!a, allowed, name: a && allowed ? await a.me().catch(() => null) : null }; },
  comments: (id, order, page) => needAccount().comments(id, order, page),
  commentReplies: (id, page) => needAccount().replies(id, page),
  postComment: (id, text) => needAccount().post(id, String(text)),
  postReply: (id, text) => needAccount().reply(id, String(text)),
  youtubeChannel: (id, tab, q) => youtube(profile().id).channel(String(id), tab, String(q || '')),
  youtubePlaylist: id => youtube(profile().id).playlist(String(id)),
  youtubeChapters: id => youtube(profile().id).chapters(String(id)),
  async youtubeRelated(id) { const p = profile(); return welcome(p, await youtube(p.id).related(id)); },
  screenHdr(on) { hdrScreen = !!on; },
  pcCan(caps) { takePc(caps); },
  earGet: ref => ears.get(ref), earHeard: (ref, x) => { ears.heard?.(ref, x).catch(() => { }); }, earSet: (ref, d) => { ears.set(ref, d || {}); },
  async episodeSkips(q) { const mode = profile().skip || 'auto'; return { mode, list: mode === 'off' ? [] : await skips.episodeSkips(q) }; },

  // add-ons and Stremio account
  addons: () => ({ addons: publicAddons(), connected: !!store.data.authKey || !!sessionKey, syncedAt, syncProblem, skipped }),
  async stremioEmail() { const k = readKey(); return k ? email ||= await addons.accountEmail(k).catch(() => null) : null; },
  async stremioLogin(email, password) { return syncAccount(await addons.login(email, password)); },
  async stremioSync() { const k = readKey(); if (!k) throw new Error('Sign in to Stremio again to refresh your add-ons.'); return syncAccount(k); },
  async stremioLogout() { saveKey(null); store.data.addons = store.data.addons.filter(a => !a.fromAccount); if (!store.data.addons.length) await addDefault(); store.save(); resetTitles(); await d.clearLogin(); return publicAddons(); },
  // sure: the person said yes to an add-on that runs in their own home
  async addAddon(link, sure = false) {
    const at = d.home ? addons.normaliseUrl(link) : null, home = !!at && await d.home.at(new URL(at).hostname) === 'home'; if (home && store.data.addons.some(x => x.url === at)) throw new Error('This add-on is already added.'); if (home && sure !== true) throw new Error('HOME_ADDON');
    const both = home ? [at, at.replace(/^https:/, 'http:')] : []; for (const u of both) d.home.mark(u, true); if (home) d.home.trusted.add(new URL(at).hostname);
    const a = await addons.loadManifest(link).catch(e => { for (const u of both) d.home.unmark(u); throw /BLOCKED_BY_CLIENT/.test(e.message) ? new Error('This link leads to a device in a home network, so it was not added.') : e; }), twin = u => u.replace(/^https?:/, '');
    if (d.home && !home) d.home.mark(a.url, false);
    if (store.data.addons.some(x => twin(x.url) === twin(a.url))) throw new Error(`${a.manifest.name} is already added.`);
    store.data.addons.push(a); store.save(); resetTitles(); return publicAddons();
  },
  // Stremio's own public list, the one its app shows
  async addonDirectory() {
    const get = kind => addons.getJson(`https://v3-cinemeta.strem.io/addon_catalog/all/${kind}.json`, { timeout: 20000, ttl: 6 * 3600e3 }).then(r => (r.addons || []).map(a => ({ ...a, kind })));
    const [official, community] = await Promise.allSettled([get('official'), get('community')]);
    if (official.status === 'rejected' && community.status === 'rejected') throw official.reason;
    const have = new Set(store.data.addons.map(a => a.manifest.id)), seen = new Set(), out = [];
    for (const a of [...(official.value || []), ...(community.value || [])]) {
      const m = a.manifest, h = m?.behaviorHints || {}; if (!m?.id || !m.name || h.adult || seen.has(m.id) || !/^https?:\/\/.+\/manifest\.json(\?|$)/.test(a.transportUrl || '')) continue;
      seen.add(m.id); const base = a.transportUrl.replace(/\/manifest\.json.*$/, '');
      out.push({ url: a.transportUrl, id: m.id, manifest: { name: m.name, description: m.description, behaviorHints: h }, name: m.name, description: m.description || '', logo: m.logo || null, official: a.kind === 'official', added: have.has(m.id), p2p: !!h.p2p, setup: h.configurationRequired ? (/^https?:/.test(m.configurationUrl || '') ? m.configurationUrl : base + '/configure') : null });
    }
    return out;
  },
  // The version of an add-on that is safe to give away
  async addonShare(url) { const a = store.data.addons.find(x => x.url === url); if (!a) throw new Error('That add-on is no longer here.'); const list = await api.addonDirectory().catch(() => []); return require('./addon-share').share(a, { list, load: u => addons.getJson(u, { timeout: 10000 }) }); },
  // What friends may see, looked up at most once an hour
  async addonWares() { const now = store.data.addons, key = JSON.stringify(now.map(a => [a.url, a.enabled])); if (wares?.key === key && Date.now() - wares.at < 3600e3) return wares.l; const list = await api.addonDirectory().catch(() => []), l = await require('./addon-share').wares(now, { list, load: u => addons.getJson(u, { timeout: 8000 }) }); wares = { key, at: Date.now(), l }; return l; },
  // The add-on that what plays now came from, for a friend in the party who does not have it
  async addonPlaying() { const n = tries[0]?.addon, a = n && store.data.addons.find(x => x.manifest?.name === n); if (!a) return null; return (await require('./addon-share').wares([a], { list: await api.addonDirectory().catch(() => []), load: u => addons.getJson(u, { timeout: 8000 }) }))[0] || null; },
  addonHave: () => store.data.addons.flatMap(a => [a.manifest?.id, a.url]).filter(Boolean),
  removeAddon(url) { store.data.addons = store.data.addons.filter(a => a.url !== url); store.save(); resetTitles(); return publicAddons(); },
  enableAddon(url, on) { const a = store.data.addons.find(x => x.url === url); if (a) a.enabled = !!on; store.save(); resetTitles(); return publicAddons(); },
};
// ---- keeping a phone and a PC the same ----
const snap = () => sync.snapshot(store.data, unseal, readKey);
function applySnap(s) {
  const before = JSON.stringify(store.data.addons); sync.apply(store.data, s, seal, d.encrypt); store.save(); sessionKey = s.stremio || null; email = null; accounts.clear();
  if (JSON.stringify(store.data.addons) !== before) resetTitles(); if (current && !store.profile(current)) current = null; emit('synced', { profile: current ? publicProfile(store.profile(current)) : null });
}
const rev = async s => link.b64(await link.hash(JSON.stringify(s || snap())));
Object.assign(api, kids.api, { ratingsKeySet: () => !!(d.ratingsKey?.() || store.data.tmdb), ratingsKeySave(k) { k = String(k || '').trim(); if (kids.isKid(current)) return; if (!k) { delete store.data.tmdb; } else { if (!/^[\w.-]{20,400}$/.test(k)) throw new Error('That does not look like a key from The Movie Database.'); store.data.tmdb = seal(k); } store.save(); return !!store.data.tmdb; } });
// For saving: the copies of one title as this profile would get them, and the texts of its English subtitles
const copies = async (who, item, video) => { const p = await findPlay(item, video, who); return { list: p.list.filter(s => s.ep !== -1), original: p.original, offline: !p.list.length && !p.said.some(x => x.state === 'answered' || x.state > 0) }; };
async function englishFor(item, video, about) {
  const e = entry(item), target = video ? e.imdb && video.season ? { type: 'series', id: `${e.imdb}:${video.season}:${video.episode}` } : { type: item.metaType || e.type, id: video.id } : { type: e.type, id: e.imdb || e.ids[0]?.id }, extra = { ...(about.hash && { videoHash: about.hash, videoSize: about.size }), ...(about.file && { filename: about.file }) }, l = (await addons.fetchSubtitles(store.data.addons, target, Object.keys(extra).length ? extra : null)).filter(s => /^en/i.test(s.lang || '') && /^https:/.test(s.url || '')).slice(0, 5), out = [];
  for (const s of l) { if (out.length === 3) break; const t = await fetch(s.url, { signal: AbortSignal.timeout(15000) }).then(r => r.ok ? r.text() : null, () => null); if (t && t.length < 5e6 && /-->|^Dialogue:/m.test(t)) out.push(t); } return out;
}
return { copies, englishFor, kids, preloadStop: () => ahead.stop(), takeHistory(id, list) { if (kids.isKid(id)) throw new Error('Kid profiles do not take in YouTube history.'); const p = store.profile(id), n = history.fromAccount(p, list); if (Array.isArray(list) && list.length) p.ytAt = Date.now(); store.save(); return n; }, wasOpened, api, plays, snap, applySnap, rev, publicAddons, publicProfile, seal, unseal, accounts, profile, syncAccount, autoSync, countWatching, addDefault, resetTitles, get current() { return current; }, set current(v) { current = v; } };
};
