'use strict';
const { app, BrowserWindow, WebContentsView, ipcMain, net, session, shell, dialog, safeStorage, powerSaveBlocker, Menu, clipboard, Tray, screen } = require('electron');
const http = require('http'), fs = require('fs'), path = require('path');
globalThis.fetch = (url, opts) => net.fetch(url, { credentials: 'omit', ...opts });
// Where a link leads, without opening what is there. Links from Torrentio and Comet ask TorBox for the file every time they are used
const follow = async (url, headers) => {
  for (let i = 0; i < 6; i++) { const next = await new Promise((ok, no) => { const q = net.request({ url, redirect: 'manual', credentials: 'omit' }), t = setTimeout(() => { q.abort(); no(new Error('slow')); }, 12000), end = x => { clearTimeout(t); try { q.abort(); } catch { } ok(x); }; for (const [k, v] of Object.entries(headers || {})) q.setHeader(k, v); q.setHeader('range', 'bytes=0-0'); q.on('redirect', (_s, _m, to) => end(to)); q.on('response', () => end(null)); q.on('error', e => { clearTimeout(t); no(e); }); q.end(); }); if (!next) return url; url = new URL(next, url).href; if (!/^https?:/.test(url)) return null; headers = null; }
  return url;
}; // follows Windows proxy and certificate settings
// Whether a file's own address still gives the file: its first byte, within a few seconds
const alive = url => new Promise(ok => { const q = net.request({ url, credentials: 'omit' }), end = x => { clearTimeout(t); try { q.abort(); } catch { } ok(x); }, t = setTimeout(end, 4000, false); q.setHeader('range', 'bytes=0-0'); q.on('response', r => { if (r.statusCode !== 206 && r.statusCode !== 200) return end(false); r.on('data', () => end(true)); r.on('end', () => end(true)); r.on('error', () => end(false)); }); q.on('error', () => end(false)); q.end(); });
// The same answer serves the player, the converter, the TV and the subtitles. A way that leads into a home network needs the same yes as a link does
const ways = require('./core/ways')(async url => { const to = await follow(url); if (to && to !== url && home && !await home.may(to)) throw new Error('This copy leads to a device in a home network, so it was not played.'); return to; }, { alive });
const link = async url => { const to = await ways.lead(url); return !to || to === url || !origin ? url : `${origin}/way/${ways.here(url)}`; };
require('./core/inside').File.way = Object.assign((url, headers) => headers ? follow(url, headers) : ways.lead(url), { forget: ways.forget });
const vault = require('./core/vault'), { tell, plain } = require('./core/clean'); for (const k of ['error', 'warn', 'log']) { const say = console[k].bind(console); console[k] = (...a) => say(...a.map(plain)); } // nothing private in what Couchside prints either
const createShared = require('./core/shared');
const { Entry } = require('./core/entry'), { Owner } = require('./entry-owner');
const updates = require('./updates'), firefox = require('./firefox'), cast = require('./cast'), sounds = require('./core/sounds'), { Remote } = require('./remote'), sync = require('./core/sync');
const google = require('./core/google'), { Store } = require('./core/store'), player = require('./core/player'), skips = require('./core/skips');
const { YouTubeView, partition } = require('./youtube-view'), { protect } = require('./ublock'), { Mini } = require('./mini'), { Frame } = require('./frame'), { TubeCast } = require('./tube-cast'), createParties = require('./party-app'), createPost = require('./post'), createDiscord = require('./discord'), createReports = require('./reports'), { MusicView } = require('./music-view'), { TwitchView, partition: twitchPart } = require('./twitch-view'), { bug } = require('./core/problems');

if (process.env.COUCHSIDE_DATA) app.setPath('userData', process.env.COUCHSIDE_DATA);
if (!app.requestSingleInstanceLock()) app.quit();
const graphics = require('./graphics'); graphics.choose(app);
require('./harden')();
// Something unexpected is written down, and Couchside carries on instead of showing a Windows error box
let song = null, tw = null, reports = null; const early = [], problem = x => reports ? reports.add(x) : early.length < 10 && early.push(x);
process.on('uncaughtException', e => { console.error(e); problem({ where: 'main', error: e }); }); process.on('unhandledRejection', e => { if (bug(e)) { console.error(e); problem({ where: 'main', error: e }); } });
Menu.setApplicationMenu(null);

let win, frame, ui, stage = null, stageParams = null, mini, origin, store, yt, shared, api, remote, blocker = null;
const emit = (name, data) => { for (const v of [ui, stage]) if (v && !v.webContents.isDestroyed()) v.webContents.send('event', name, data); };
let tvVideo = null; // the YouTube video a TV is playing
const caster = new cast.Caster(s => { if (!tvVideo && s.state === 'PLAYING') for (const p of shared?.plays.values() || []) if (p.tvNow?.file) { const all = store.data.tvCopy ||= {}; delete all[p.tvNow.known]; all[p.tvNow.known] = p.tvNow.file; for (const k of Object.keys(all).slice(0, -200)) delete all[k]; p.tvNow = null; store.soon(); }
  if (!tvVideo) { const now = s.gone ? 'gone' : `${s.state} ${s.why || ''}`; if (now !== caster.was) { caster.was = now; cast.diary.note('TV is', now); } if (s.gone) shared?.api.tvSubsStop(); return emit('cast-status', s); } // while a YouTube video plays there, what this PC knows about it counts
  if (s.gone) lostTube('', true); else if (s.state === 'IDLE' && s.why === 'ERROR') lostTube('The TV could not play the video.'); else tube?.tvSays(s); }); let tube = null;
// The TV or the video is gone. The page that is the remote says so, and offers to go on here
function lostTube(why, gone) { if (!tvVideo) return; tvVideo = null; tube?.stop(); yt?.close(); if (!gone) caster.stop().catch(() => { }); emit('cast-status', { gone: true }); if (why) emit('app-note', why); }
// Continue watching knows how far the TV is, as if the video played here
async function stopTvVideo() { if (!tvVideo) return; tvVideo = null; tube?.stop(); yt?.close(); await caster.stop().catch(() => { }); emit('cast-status', { gone: true, asked: true }); } let stageHidden = false, handover = false; // the player page keeps running out of sight while a TV plays
const headerRules = new Map();
let streamHeaders = null; // some streams load their pieces from other addresses, which expect the same headers
// The part both apps have in common lives in core/shared.js
const profile = () => shared.profile(), seal = v => shared.seal(v), unseal = v => shared.unseal(v), syncAccount = k => shared.syncAccount(k);

// ---- local page server: gives the interface a real web address, which YouTube's player needs ----
const UI = path.join(__dirname, '..', 'ui');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.wasm': 'application/wasm' };
const { Ears } = require('./core/ears'), { Downloader } = require('./downloader'), saving = require('./core/downloads'), { Backups } = require('./backup'), keep = require('./keep'); const keepCopy = () => { try { store.flush(); keep.take(app.getPath('userData'), store.data, app.getVersion()); } catch (e) { console.error('copy before the update', e.message); } }; let downloads = null, backups = null;
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' https: http: data: blob:; media-src * blob:; connect-src *; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function serve() {
  const server = http.createServer((req, res) => {
    // Only this app's own pages, by this exact name. Another website that points its name here gets nothing
    if (!['GET', 'HEAD'].includes(req.method) || req.headers.host !== `127.0.0.1:${server.address().port}`) { res.writeHead(403).end(); return; }
    const at = req.url.split('?')[0]; if (at.startsWith('/saved/')) { if (downloads) downloads.serve(req, res, at); else res.writeHead(404).end(); return; }
    if (at.startsWith('/way/')) { ways.serve(req, res, at.slice(5)); return; }
    let file; try { file = path.join(UI, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/[\\/]$/, '') || 'index.html'); } catch { res.writeHead(400).end(); return; }
    if (file === UI || file === UI + path.sep) file = path.join(UI, 'index.html');
    if (!file.startsWith(UI + path.sep)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (err, body) => {
      if (err) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'content-security-policy': CSP, 'referrer-policy': 'strict-origin-when-cross-origin', 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache' }).end(body);
    });
  });
  return new Promise(resolve => {
    server.once('error', () => server.listen(0, '127.0.0.1'));
    server.on('listening', () => resolve(`http://127.0.0.1:${server.address().port}`));
    server.listen(47815, '127.0.0.1');
  });
}

// ---- what a connected phone can ask for ----
const PAD = { accept: 0, back: 1, x: 2, search: 3, lb: 4, rb: 5, lt: 6, rt: 7, up: 12, down: 13, left: 14, right: 15 };
const ytFront = () => yt.view && mini.view !== yt.view, inPage = (v, code) => v.webContents.executeJavaScript(code, true).catch(() => null);
const VIDEO = `(document.querySelector('video.html5-main-video')||document.querySelector('video'))`;
let doors = null; // hands videos to the phone, the same way TVs get them
// Downloads for a few seconds to see how fast an address really sends
async function speed(url, headers) {
  const at = Date.now(), stop = new AbortController(), limit = setTimeout(() => stop.abort(), 25000); let got = 0, first = 0, res = null;
  try {
    res = await net.fetch(url, { headers: { ...headers, range: 'bytes=0-24999999' }, signal: stop.signal, cache: 'no-store' }); const ms = Date.now() - at; if (!res.ok) return { ok: false, status: res.status, ms, url: res.url, mbps: 0 };
    const rd = res.body.getReader(); first = Date.now(); for (;;) { const { value, done } = await rd.read(); if (done) break; got += value.length; if (Date.now() - first > 5000) break; } const secs = Math.max(0.02, (Date.now() - first) / 1000); return { ok: true, status: res.status, ms, url: res.url, mbps: got * 8 / secs / 1e6 };
  } catch { return { ok: !!got, status: res?.status || 0, ms: Date.now() - at, url: res?.url || url, mbps: first ? got * 8 / Math.max(1, (Date.now() - first) / 1000) / 1e6 : 0 }; } finally { clearTimeout(limit); stop.abort(); }
}
// How many videos came in and when, never which ones or whose
const historyLog = { ...cast.diary, file: null };
// The Firefox add-on may ask who there is and hand over YouTube history. Nothing else
function fromBrowser(m) {
  if (m?.do === 'profiles') return store.data.profiles.filter(p => !p.kid).map(p => ({ id: p.id, name: p.name }));
  if (m?.do === 'youtube') { if (!store.profile(m.profile)) throw new Error('That profile is no longer in Couchside. Choose the account again.'); const n = shared.takeHistory(m.profile, m.list); historyLog.note('history came in', { profile: store.data.profiles.findIndex(p => p.id === m.profile) + 1, videos: Array.isArray(m.list) ? m.list.length : 0, changed: n }); if (n && shared.current === m.profile) emit('yt-account', n); return n; }
  throw new Error('This add-on cannot do that.');
}
const fromPhone = {
  async status() {
    const p = store.profile(shared.current); let now = null;
    if (yt.view) { const v = await inPage(yt.view, `(()=>{const v=${VIDEO};return v?{time:v.currentTime,duration:isFinite(v.duration)?v.duration:0,paused:v.paused,volume:v.muted?0:v.volume}:null})()`); if (v && yt.video) now = { ...v, title: yt.video.title, line: yt.video.channel || 'YouTube', art: yt.video.thumb, youtube: yt.video.id }; }
    else if (stage) now = await inPage(stage, 'window.couchsideNow?window.couchsideNow():null');
    return { profile: p ? { id: p.id, name: p.name } : null, now, full: win.isFullScreen(), version: app.getVersion() };
  },
  async video({ op, v }) {
    if (yt.view) { if (op === 'stop') { yt.close(); emit('yt-gone'); ui.webContents.focus(); return; } const n = Number(v) || 0; if (op === 'volume') return void await inPage(yt.view, require('./one-volume').setCode(n)); return void await inPage(yt.view, `(()=>{const v=${VIDEO};if(!v)return;${{ toggle: 'v.paused?v.play():v.pause()', skip: `v.currentTime+=${n}`, seek: `v.currentTime=${n}`, volume: `v.muted=false;v.volume=${Math.min(1, Math.max(0, n))}` }[op] || ''}})()`); }
    if (stage && ['toggle', 'skip', 'seek', 'volume', 'next', 'stop'].includes(op)) await inPage(stage, `window.couchsideDo&&window.couchsideDo(${JSON.stringify(op)},${Number(v) || 0});0`);
  },
  act({ name }) {
    if (!Object.hasOwn(PAD, name)) return; if (win.isMinimized()) win.restore(); if (!win.isVisible()) win.show();
    if (ytFront()) yt.view.webContents.send('act', PAD[name]); else (stage && !stageHidden && mini.view !== stage ? stage : ui).webContents.send('event', 'remote-act', name);
  },
  text({ text }) { ui.webContents.send('event', 'remote-text', String(text || '').slice(0, 200)); },
  page({ page }) { ui.webContents.send('event', 'remote-page', String(page)); },
  full: () => win.setFullScreen(!win.isFullScreen()),
  open(m) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); ui.webContents.send('event', 'remote-open', { item: m.item || null, video: m.video || null, youtube: m.youtube || null, at: Number(m.at) || 0, profile: String(m.profile || '') }); },
  rev: () => shared.rev(),
  sync({ base, mine }) { const out = sync.merge(base || null, shared.snap(), mine); shared.applySnap(out); return shared.snap(); },
  // Lets the phone watch things only this PC can open or convert
  async stream({ s, episode, caps }) {
    if (!s || !['direct', 'torrent'].includes(s.kind)) throw new Error('This one cannot be sent to a phone.'); const clean = { kind: s.kind, url: s.url, infoHash: s.infoHash, fileIdx: s.fileIdx ?? null, trackers: s.trackers || [], headers: s.headers || null };
    const out = await player.prepare(clean, { episode, caps: { ...caps, cast: true }, link, way: require('./core/inside').File.way, setHeaders: () => { } }); if (!['file', 'hls'].includes(out.mode)) throw new Error(out.mode === 'needs-stremio' ? 'Stremio is missing on the PC, and this one needs it.' : 'This one cannot be sent to a phone.');
    doors?.close(); doors = await new cast.Door().open('0.0.0.0', remote.address()); doors.headers = clean.headers || {}; return { mode: out.mode, url: doors.link(out.url) };
  },
};
// ---- new versions: looked for every few minutes, and told once ----
let toldOf = null, bubble = null;
async function watchUpdates() {
  const u = await updates.check().catch(() => null); if (!u || u.version === toldOf) return; toldOf = u.version; const show = { version: u.version, notes: u.notes, size: u.size }; emit('update-found', show); if (win.isFocused() || process.platform !== 'win32') return;
  // Behind other windows or minimized: a Windows notification. Pressing it opens the update
  bubble?.destroy(); bubble = new Tray(path.join(UI, 'icon.png')); bubble.setToolTip(`Couchside ${u.version} is ready`); const open = () => { bubble?.destroy(); bubble = null; if (win.isMinimized()) win.restore(); win.show(); win.focus(); emit('update-open', show); };
  bubble.on('click', open); bubble.on('balloon-click', open); bubble.displayBalloon({ title: `Couchside ${u.version} is ready`, content: 'Press here to see what is new and update.', iconType: 'custom', icon: path.join(UI, 'icon.png') }); win.flashFrame(true);
}
// ---- invites: the list is looked at once a day, and never during a watch party. Nothing waits for it ----
let entry = null, owner = null, entryNext = 0;
async function watchEntry() { if (!entry?.on || parties?.party.on || Date.now() < entryNext) return; entryNext = Date.now() + 36e5; if (await entry.check() === 'good') entryNext = Date.now() + 864e5; }
function startEntry(dir) {
  const E = require('../package.json').entry || {}, test = process.env.COUCHSIDE_ENTRY ? JSON.parse(process.env.COUCHSIDE_ENTRY) : null, keys = test?.keys || E.keys || [], urls = test?.lists || E.lists || [], seal = v => shared.seal(v), unseal = v => shared.unseal(v);
  // People who used Couchside before invites existed are marked as friends, once. Damaged data still means somebody was here
  const existing = () => store.data.profiles.length > 0 || fs.readdirSync(dir).some(f => /^couchside.*\.damaged/.test(f));
  entry = new Entry({ file: path.join(dir, 'entry.json'), keys, urls, existing, seal, unseal, note: text => problem({ where: 'main', name: 'Invites', message: text, stack: '' }) });
  owner = new Owner({ dir: process.env.COUCHSIDE_DATA ? path.join(dir, 'owner') : path.join(app.getPath('appData'), 'Couchside Owner'), keys, urls, seal, unseal, link: `https://github.com/${updates.REPO}/releases/latest` });
}
// ---- stop timer ----
let stopAt = 0, stopTick = null;
// ---- watching with friends ----
let meet = null; const meeting = () => meet ||= new (require('./relay').Pool)(process.env.COUCHSIDE_MEET?.split(',')); // where Couchsides find each other
let parties, post = null, discord = null, openedWith = null; const linkIn = args => args.find(a => /^couchside:\/\//i.test(a)) || null;
async function nowForParty() {
  if (yt.view) { const v = await inPage(yt.view, `(()=>{const v=${VIDEO};return v?{time:v.currentTime,duration:isFinite(v.duration)?v.duration:0,paused:v.paused,ended:v.ended,loading:!v.paused&&!v.ended&&(v.seeking||v.readyState<3)||v.readyState<1}:{loading:true,time:0}})()`); return yt.video && !yt.video.trailer ? { ...(v || { loading: true, time: 0 }), content: { kind: 'youtube', video: yt.video }, art: yt.video.thumb } : null; }
  if (!stage || !stageParams?.item) return null; const n = await inPage(stage, 'window.couchsideNow?window.couchsideNow():null'); if (!n) return null; return { ...n, loading: n.loading || n.busy, content: n.live ? null : { kind: 'title', item: stageParams.item, video: n.video || null } };
}
function controlForParty(x) {
  if (yt.view) return void inPage(yt.view, `(()=>{const v=${VIDEO};if(!v)return;${x.rate ? `v.playbackRate=${Number(x.rate)};` : ''}${x.seek !== undefined ? `if(Math.abs(v.currentTime-${Number(x.seek)})>0.3)v.currentTime=${Number(x.seek)};` : ''}${x.pause ? 'v.pause();' : x.play ? 'v.play().catch(()=>{});' : ''}})()`);
  if (stage) inPage(stage, `window.couchsideDo&&window.couchsideDo('party',${JSON.stringify(x)});0`);
}
function setStop(minutes) {
  clearInterval(stopTick); stopAt = minutes > 0 ? Date.now() + minutes * 60e3 : 0; emit('timer', stopAt);
  if (stopAt) stopTick = setInterval(() => { if (Date.now() >= stopAt) { clearInterval(stopTick); stopAt = 0; stopEverything(); } }, 1000);
}
async function stopEverything(kid) {
  if (!kid) emit('timer', 0); if (win.isMinimized()) win.restore(); win.show(); win.focus();
  song.close(); emit('music-gone'); tw.close(); emit('twitch-gone'); await closeStage(); await stopTvVideo(); yt.close(); emit('yt-gone'); api.keepAwake(false); ui.webContents.focus(); emit(kid ? 'kid-time-up' : 'time-up');
}
// → false when the person cancels
async function saveFile(title, file, text) {
  choosing = true; const r = await dialog.showSaveDialog(win, { title, defaultPath: path.join(app.getPath('downloads'), file) }).finally(() => { choosing = false; });
  if (r.canceled || !r.filePath) return false; fs.writeFileSync(r.filePath, text); return true;
}
async function pickFile(title, name, ext, most = 5e6) {
  choosing = true; const r = await dialog.showOpenDialog(win, { title, defaultPath: app.getPath('downloads'), properties: ['openFile'], filters: [{ name, extensions: [].concat(ext) }] }).finally(() => { choosing = false; });
  if (r.canceled) return null;
  if (fs.statSync(r.filePaths[0]).size > most) throw new Error('That file is too big to be the right one.');
  return fs.readFileSync(r.filePaths[0], 'utf8');
}

// Subtitles for a TV, with every time moved by so many seconds
// ---- picture in picture ----
const { WHO } = require('./embed'); let spotify = null; // Spotify playlists, each profile with an account of its own
const { MediaKeys } = require('./media-keys'); let mediaKeys = null; // play and next that a controller program sends along
const { PadFull } = require('./pad-full'); let padFull = null; // full screen with the controller
let choosing = false; // a file picker is open, which also takes focus
function popOutIfAway() {
  setTimeout(() => {
    if (win.isDestroyed() || choosing || store.profile(shared.current)?.pip === false) return;
    const f = BrowserWindow.getFocusedWindow(); if (!win.isMinimized() && f && f !== mini.box && f !== mini.dot) return;
    mini.open(false);
  }, 200);
}
// A controller used in a game must not also steer Couchside in the background
let padsWere = ''; const padsNow = () => `${win.isFocused() ? 'here' : 'away'} ${frontView() === ui ? 'menus' : frontView() === stage ? 'player' : 'youtube'}`;
// Windows does not always say that Couchside is in front again, and a click on the top bar or a song that starts can keep the focus. Looked after here, so the controller and its highlight never stay lost
function tend(pressed) {
  if (!win || win.isDestroyed() || !mini) return; const now = padsNow(); if (now !== padsWere) { mini.log('pads were wrong', padsWere, 'now', now); updatePads(); }
  if (!win.isFocused() || mini.controls?.webContents.isFocused()) return; const has = v => !!v && !v.webContents.isDestroyed() && v.webContents.isFocused(), f = frontView(); if ([ui, stage, yt?.view, tw?.view].some(has)) return;
  if (pressed || !has(song?.view) && !win.webContents.isFocused()) { mini.log('focus was lost, back to', now.split(' ')[1]); f.webContents.focus(); }
}
function updatePads() {
  const gone = !win.isFocused(), front = v => v && mini.view !== v && !(v === stage && stageHidden); padsWere = padsNow();
  ui.webContents.send('event', 'away', gone || !!front(stage)); stage?.webContents.send('event', 'away', gone || !front(stage)); yt.view?.webContents.send('away', gone || !front(yt.view));
}
function layoutUi() { const b = frame.area(); ui.setBounds(b); if (stage && mini.view !== stage) stage.setBounds(b); }
const frontView = () => [yt.view, stage].find(v => v && mini.view !== v && !(v === stage && stageHidden)) || ui;
function appView(preferences) {
  const v = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required', ...preferences } }), wc = v.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' })); wc.on('will-navigate', e => { if (!e.url.startsWith(origin + '/')) e.preventDefault(); });
  wc.on('before-input-event', (_e, i) => { if (i.type === 'keyDown' && i.key === 'F11') win.setFullScreen(!win.isFullScreen()); });
  return v;
}
function dropStage(v) {
  if (!v) return; if (!mini.forget(v)) win.contentView.removeChildView(v);
  if (stage === v) { shared.preloadStop(); stage = null; stageHidden = false; api.keepAwake(false); } v.webContents.close(); updatePads(); emit('stage-closed'); if (win.isFocused()) frontView().webContents.focus();
}
// Saves the exact spot before the player goes away
async function closeStage() { const v = stage; if (!v) return; await Promise.race([v.webContents.executeJavaScript('window.couchsideStop&&window.couchsideStop();0').catch(() => { }), new Promise(r => setTimeout(r, 800))]); if (stage === v) dropStage(v); }


// What the downloads need from the rest: who may do it, what this PC can play, and a last try in the app's own page before a file counts as finished
const mayBackup = () => { if (shared.kids.isKid(shared.current) || !shared.current && store.data.profiles.length) throw new Error('Ask a grown-up to do this from their own profile.'); if (store.data.profiles.some(p => p.kid)) shared.kids.mayChange(null, { kid: true }); };
const needGrown = () => { if (!downloads) throw new Error('Downloads are not available on this PC.'); if (!shared.current || shared.kids.isKid(shared.current)) throw new Error('Ask a grown-up to do this from their own profile.'); }, own = id => { needGrown(); if (!downloads.list.of(shared.current).some(e => e.id === id)) throw new Error('That download is not on your list.'); return true; };
let canPlay = { video: ['h264', 'vp8', 'vp9'], audio: ['aac', 'mp3', 'opus', 'vorbis', 'flac'] }; const testing = new Map(), takeCaps = c => { const l = x => (Array.isArray(x) ? x : []).filter(y => typeof y === 'string' && y.length < 12).slice(0, 20); if (c?.video && c.audio) canPlay = { video: l(c.video), audio: l(c.audio) }; };
function tryFile(address) { const id = Math.random().toString(36).slice(2); return new Promise(ok => { const end = x => { clearTimeout(t); testing.delete(id); ok(x); }, t = setTimeout(() => end(false), 30000); testing.set(id, end); ui.webContents.send('event', 'download-test', { id, url: address }); }); }
// The same for a file that needs the converter: it has to know the file and give a first list of pieces
async function tryHelped(url) { const out = await player.prepare({ kind: 'direct', url, headers: null }, { caps: { ...canPlay, channels: 2 }, setHeaders: () => { } }); if (!out.converter) return false; if (out.mode !== 'hls') return true; const r = await fetch(out.url, { signal: AbortSignal.timeout(40000) }); return r.ok && /#EXTM3U/.test(await r.text()); }
function savedCopy(ref, videoId) {
  if (!downloads || !shared.current) return null; const kid = shared.kids.isKid(shared.current), e = kid ? downloads.list.all().map(x => x.e).find(e => e.item.ref === ref && (e.video?.id || null) === videoId && e.state === 'ready') : downloads.list.has(shared.current, ref, videoId), b = e && downloads.ready(e); if (!b) return null;
  return { saved: true, help: !!b.help, kind: 'direct', addon: 'your downloads', url: origin + downloads.url(b), headers: null, trackers: [], subtitles: b.subs.map((s, n) => ({ lang: s.lang, url: origin + downloads.url(b, n + 1) })), file: null, hash: null, bytes: b.size, size: b.size, resolution: e.resolution || 0, hdr: null, atmos: false, speech: null, seeds: null, fit: 1, original: e.original || null, poor: false, waiting: false, ready: true };
}
let napping = null; const holdSleep = on => { if (on && napping === null) napping = powerSaveBlocker.start('prevent-app-suspension'); else if (!on && napping !== null) { powerSaveBlocker.stop(napping); napping = null; } };
// Watched to the end: the copy goes, for people who chose that
function tidySaved() { const who = shared.current; if (!who || !downloads?.list.prefs(who).tidy) return; const seen = store.profile(who)?.progress || {}; for (const e of [...downloads.list.of(who)]) { const p = e.state === 'ready' && seen[`mark:${e.item.ref}:${e.video?.id || 'movie'}`]; if (p?.duration && p.time / p.duration > .93 && p.at > e.at) downloads.remove(e.id); } }
const buildApi = () => ({
  ...shared.api, ...reports.api,
  problem: x => { reports.add({ where: ['page', 'player'].includes(x?.where) ? x.where : 'page', name: x?.name, message: String(x?.message || ''), stack: String(x?.stack || '') }); },
  startStremio: () => player.startQuietly(),
  openExternal: url => { if (/^https?:\/\//i.test(url)) return shell.openExternal(url); },
  keepAwake(on) { if (on && blocker === null) blocker = powerSaveBlocker.start('prevent-display-sleep'); else if (!on && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; } },
  setStopTimer(m) { m = Number(m); if (!(m >= 0 && m <= 720)) throw new Error('Pick a time up to 12 hours.'); setStop(m); return stopAt; },
  stopTimer: () => stopAt,
  ...parties.api, ...post.api, ...spotify.api,
  // An invite to the party that is on now, straight to one friend
  async postParty(key) { if (!parties.state()) await parties.api.partyHost(null); for (let i = 0; i < 24 && parties.state()?.reach === 'checking'; i++) await new Promise(r => setTimeout(r, 250)); if (parties.state()?.role !== 'host') throw new Error('Only the host can send invites.'); return post.api.postSend(key, { link: parties.party.link(0) }); },
  discordReady: () => !!discord?.has(),
  // Ties this profile to the Discord account signed in on this PC. One account belongs to one profile
  async discordLink() {
    const p = store.profile(shared.current); if (!p || p.kid) throw new Error('Choose a profile first.'); const u = await discord.whoIs(), taken = store.data.profiles.find(x => x.id !== p.id && x.discordUser?.id === u.id);
    if (taken) throw new Error(`Discord on this PC is signed in as ${u.name}, and that account belongs to ${taken.name}’s profile. Sign in to your own Discord first, then try again.`); p.discordUser = u; if (!p.discord) p.discord = 'title'; store.save(); return shared.publicProfile(p);
  },
  discordUnlink() { const p = store.profile(shared.current); if (!p) return null; delete p.discordUser; p.discord = null; store.save(); return shared.publicProfile(p); },
  postAddon: async (key, url, text) => post.api.postSend(key, { addon: await shared.api.addonShare(url), text }),
  postCopy: () => { const c = post.api.postCode(); clipboard.writeText(c); return c; },
  partyMenu() {
    const s = parties.state(), safe = f => () => Promise.resolve().then(f).catch(e => { emit('party-say', e.message); yt.view?.webContents.send('say', e.message); }), tell = t => { emit('party-say', t); yt.view?.webContents.send('say', t); }, items = [];
    if (!s) items.push({ label: 'Start a watch party and copy the invite', click: safe(async () => { await parties.api.partyHost(null); for (let i = 0; i < 24 && parties.state()?.reach === 'checking'; i++) await new Promise(r => setTimeout(r, 250)); parties.api.partyCopy(); tell(parties.state()?.problem || 'Party started. The invite is copied, so paste it to your friends.'); }) });
    else {
      items.push(...s.members.map(m => ({ label: m.name + (m.host ? ' (host)' : m.away ? ' (not watching this)' : ''), enabled: false })), { type: 'separator' });
      if (s.role === 'host') items.push({ label: 'Copy the invite', click: safe(() => { parties.api.partyCopy(); tell('Invite copied'); }) }, { label: 'Only I can pause and skip', type: 'checkbox', checked: s.onlyHost, click: safe(() => parties.api.partyControl(!s.onlyHost)) }); else if (s.away) items.push({ label: 'Go back to what the party is watching', click: safe(() => parties.api.partyRejoin()) });
      items.push({ label: s.role === 'host' ? 'End the party' : 'Leave the party', click: safe(() => parties.end()) });
    }
    items.push({ type: 'separator' }, { label: 'Copy a link to share this', click: safe(async () => { const n = await nowForParty(); parties.api.shareCopy(n?.content); tell('Link copied. Paste it in a message to your friend.'); }) });
    Menu.buildFromTemplate(items).popup({ window: win });
  },
  // The player and YouTube cover the interface, so there the choices come as a normal Windows menu
  stopTimerMenu() {
    const items = [15, 30, 45, 60, 90, 120].map(n => ({ label: `Stop in ${n < 60 ? `${n} minutes` : n === 60 ? '1 hour' : `${n / 60} hours`}`, click: () => setStop(n) }));
    if (stopAt) items.unshift({ label: `Stops in ${Math.ceil((stopAt - Date.now()) / 60e3)} min`, enabled: false }, { label: 'Turn off timer', click: () => setStop(0) }, { type: 'separator' });
    Menu.buildFromTemplate(items).popup({ window: win });
  },
  googlePage(which) {
    const project = unseal(profile().google)?.client.project;
    if (which === 'audience') return shell.openExternal('https://console.cloud.google.com/auth/audience' + (project ? '?project=' + encodeURIComponent(project) : ''));
    return shell.openExternal(which === 'client' ? 'https://console.cloud.google.com/auth/overview/personal' : 'https://console.cloud.google.com/apis/library/youtube.googleapis.com' + (project ? '?project=' + encodeURIComponent(project) : ''));
  },
  stremioReady: () => player.serverUp(),
  findClientFile(since) {
    const dir = app.getPath('downloads'); let list; try { list = fs.readdirSync(dir).filter(f => /^client_secret.*\.json$/i.test(f)); } catch { return false; }
    const files = list.map(f => { const file = path.join(dir, f), s = fs.statSync(file); return { file, at: s.mtimeMs, size: s.size }; }).filter(f => f.at > since && f.size < 1e5).sort((a, b) => b.at - a.at);
    for (const f of files) { let client; try { client = google.readClient(fs.readFileSync(f.file, 'utf8')); } catch { continue; } const p = profile(), saved = seal({ client }); if (!saved) return false; p.google = saved; shared.accounts.delete(p.id); store.save(); return true; }
    return false;
  },
  entryState: () => ({ ...entry.state(), owner: owner.here() }),
  entryUse: text => entry.use(text),
  ownerState: () => owner.state(),
  ownerAdd: name => owner.add(name),
  ownerCopy(id) { clipboard.writeText(owner.message(id)); },
  ownerCopyKeys() { const s = owner.state(); clipboard.writeText([s.pub, s.spare].filter(Boolean).join('\n')); },
  ownerTurn: (id, off) => owner.turn(id, off),
  // Backups. For grown-ups: from their own page, or on a PC where nobody has a profile yet
  backupState: () => { if (shared.kids.isKid(shared.current)) return null; return backups.state(); },
  backupMake(pw, weekly) { mayBackup(); return backups.make(pw, !!weekly, async name => { choosing = true; const r = await dialog.showSaveDialog(win, { title: 'Save your Couchside backup', defaultPath: path.join(process.env.OneDrive && fs.existsSync(process.env.OneDrive) ? process.env.OneDrive : app.getPath('documents'), name), filters: [{ name: 'Couchside backup', extensions: ['couchside'] }] }).finally(() => { choosing = false; }); return r.canceled || !r.filePath ? null : r.filePath; }); },
  backupStop() { mayBackup(); return backups.stopWeekly(); },
  async backupLook(pw) { mayBackup(); const text = await pickFile('Choose your Couchside backup', 'Couchside backup', 'couchside', 100e6); return text === null ? null : backups.look(text, pw); },
  backupBring(o) { mayBackup(); return backups.bring(o); },
  backupUndo() { mayBackup(); return backups.undo(); },
  ownerBackup: pw => owner.backup(pw, t => saveFile('Save the backup of your signing key', 'Couchside invite backup.json', t)),
  async ownerRestore(pw, spare) { const t = await pickFile('Choose your invite backup', 'Couchside invite backup', 'json'); return t ? owner.restore(t, pw, spare === true) : owner.state(); },
  ownerList: sure => owner.list(t => saveFile('Save the list for GitHub', 'invites.json', t), sure === true),
  ownerUpload() { shell.openExternal(`https://github.com/${updates.REPO}/upload/main/docs`); },
  devState() { const dir = app.getPath('userData'); let came = null; try { came = JSON.parse(fs.readFileSync(path.join(dir, 'joined.json'), 'utf8')); } catch { } return { version: app.getVersion(), first: store.data.profiles[0]?.id === shared.current, came, files: fs.readdirSync(dir).filter(x => /^couchside.*json/.test(x)).map(x => ({ name: x, size: fs.statSync(path.join(dir, x)).size })) }; },
  devFolder() { if (store.data.profiles[0]?.id === shared.current) shell.openPath(app.getPath('userData')); },
  updateCheck: async () => { const u = await updates.check(); return u && { version: u.version, notes: u.notes, size: u.size }; },
  // Going back one version. 1.49 and older read the file of saved data from before 1.50, so without that file they would start empty
  async versionBefore() { const u = await updates.older(); if (!u) return null; const f = path.join(app.getPath('userData'), 'couchside.json'), { parse, readText } = require('./core/migrations'); if (updates.newer('1.50', u.version) && !parse(readText(f) || '')?.profiles.length) return { version: u.version, empty: true }; return { version: u.version, size: u.size, old: updates.newer('1.50', u.version) }; },
  // A copy of everything first. If the disk has no room for it, the update still goes on: the data itself is not touched
  async versionBack() { const u = await api.versionBefore(); if (!u || u.empty) throw new Error('There is no earlier version to go back to on this computer.'); store.save(); await updates.install(p => emit('update-progress', p), true); keepCopy(); setTimeout(() => app.quit(), 400); },
  async updateInstall() { await updates.install(p => emit('update-progress', p)); keepCopy(); setTimeout(() => app.quit(), 400); },
  async youtubeClientFile() {
    const p = profile(), text = await pickFile('Choose the file you downloaded from Google', 'Google client file', 'json'); if (!text) return false;
    const saved = seal({ client: google.readClient(text) }); if (!saved) throw new Error('Windows could not protect this file, so it was not saved. Restart your PC and try again.');
    p.google = saved; shared.accounts.delete(p.id); store.save(); return true;
  },
  async youtubeConnect(comments) {
    const p = profile(), old = unseal(p.google), client = old?.client; if (!client) throw new Error('Choose the file from Google first.');
    const wanted = comments === true || !!old.comments, got = await google.connect(client, u => shell.openExternal(u), wanted); win.show(); win.focus();
    if (!got) return false;
    p.google = seal({ client, ...got }); shared.accounts.delete(p.id); store.save();
    if (wanted && !got.comments) throw new Error('Google connected your account but without comments. To use them, tick every box on Google’s page.');
    return true;
  },
  youtubeCancelConnect: () => google.cancel(),
  async youtubeImportHistory() { const text = await pickFile('Choose watch-history from Google Takeout', 'YouTube history', ['json', 'html']); return text ? shared.api.youtubeAddHistory(text) : null; },
  async youtubeImport() {
    const p = profile(), text = await pickFile('Choose subscriptions.csv from Google Takeout', 'Subscriptions', 'csv'); if (!text) return null;
    const fresh = google.parseTakeout(text).filter(c => !p.follows.some(f => f.id === c.id)); p.follows.push(...fresh.slice(0, 1000)); store.save(); return fresh.length;
  },
  controlsSet(x) { const r = shared.api.controlsSet(x); yt.buttons(); return r; },
  updateProfile(id, patch) { const r = shared.api.updateProfile(id, patch); if (typeof patch?.even === 'boolean' && id === shared.current) { yt.even(); tw.even(); song.even(); } return r; },
  youtubeSide: on => { yt.setSide(!!on); store.updateProfile(profile().id, { sidebar: !!on }); },
  youtubeSideWidth(px, keep) { if (!Number.isFinite(px)) return; yt.setWidth(px); if (keep) store.updateProfile(profile().id, { sideWidth: px }); },
  youtubeSeek(t) { if (Number.isFinite(t) && t >= 0) yt.view?.webContents.send('seek', t); },
  youtubeSideOnce: on => yt.setSide(!!on),
  youtubeFocus: video => yt.focus(!!video),

  // the page that plays shows and movies
  async openStage(params) {
    if (tw.view) { tw.close(); emit('twitch-gone'); }
    await stopTvVideo(); const tv = caster.device; handover = !!tv; await closeStage(); yt.close(); emit('yt-gone'); // the next thing chosen goes to the same TV
    stageParams = { ...params, castTo: tv && { id: tv.id, name: tv.name } }; stage = appView({ enableBlinkFeatures: 'AudioVideoTracks' }); stage.setBackgroundColor('#000000'); const now = stage; now.webContents.on('render-process-gone', (_e, d) => { if (d.reason === 'clean-exit') return; problem({ where: 'process', name: 'Stopped', message: `player ${d.reason} ${d.exitCode}`, stack: '' }); dropStage(now); emit('app-note', 'The player stopped. Press play to carry on where you were.'); }); win.contentView.addChildView(stage); layoutUi(); updatePads();
    await stage.webContents.loadURL(origin + '/play.html'); handover = false; if (stage && mini.view !== stage && win.isFocused()) stage.webContents.focus();
  },
  stageParams: () => stageParams,
  askLiked: item => { if (item?.ref && item.name) ui.webContents.send('event', 'ask-liked', item); }, // the page of the menus asks, when the player is gone
  stageClosed: () => { dropStage(stage); setTimeout(tidySaved, 2500); },
  stageYouTube(v) { dropStage(stage); emit('play-youtube', v); },
  // Going back to the menus: whatever is playing keeps going in the small window. Returns false when nothing is playing, or the profile turned this off.
  // casting to a TV
  phones: () => remote.list(),
  phonePairing: () => remote.openPairing(),
  browsers: () => remote.list('browser'), browserPairing: () => remote.openPairing('browser'), browserForget: id => { remote.forget(id); return remote.list('browser'); },
  firefoxState: () => ({ installed: !!firefox.where(), signed: firefox.signed(), connected: remote.list('browser').length > 0, history: !!store.profile(shared.current)?.ytSeen, came: store.profile(shared.current)?.ytAt || null, listening: !!remote.server?.listening, start: !!store.data.startFirefox }),
  firefoxStart: on => { store.data.startFirefox = !!on; store.save(); return !!on; },
  firefoxOpen: what => firefox.open(String(what)),
  firefoxFile: () => { const f = firefox.copyTo(app.getPath('downloads')); shell.showItemInFolder(f); return path.basename(f); },
  phonePairingStop: () => remote.closePairing(),
  phoneAnswer: yes => remote.answer(!!yes),
  phoneForget: id => remote.forget(id),
  graphicsCard: () => graphics.about(app),
  castDevices: () => cast.scan(),
  castSearch: again => cast.search(again === true),
  castAddress: text => cast.byAddress(String(text)),
  castConnect: id => caster.connect(id),
  // info: { ref, title, line, poster, time, lang, live, subs, pick: subtitles chosen by hand, sound: a track chosen by hand }
  async castLoad(token, i, info) {
    const p = shared.plays.get(token); if (!p?.list[i] || !caster.device) throw new Error('Nothing to send.'); let plain = !!info.plain; const want = info.lang || null, tried = new Set(); p.ref = info.ref || ''; const { diary } = cast; diary.start(); diary.note('---- cast', { app: app.getVersion(), model: caster.device.model, modern: cast.sharp(caster.device), version: i, of: p.list.length, plain, playedHere: !!info.proved, byHand: !!info.byHand, sound: info.sound, subs: info.subs, lang: want, mode: p.mode }); let first = null, use = null;
    // The copy that was just playing here is known to work, so the TV gets that very one. Otherwise one that suits the TV. A copy that did not open for a TV is not offered again
    const dead = p.tvDead ||= new Set(), alike = (s, more) => p.list.find(x => x.fit === s.fit && (x.ep > 0 || x.ep === undefined || x.ep === s.ep) && !x.poor && !x.waiting && !dead.has(x) && more(x));
    const ready = async n => {
      let s = p.list[n]; if (dead.has(s)) return null; const as = info.proved && n === i;
      if (!as && s.resolution > 1080 && (plain || !cast.sharp(caster.device))) s = alike(s, x => x.resolution > 0 && x.resolution <= 1080) || s; // this TV cannot show 4K
      if (!as && !plain && !info.byHand && !info.live && cast.rare(s)) { const q = s; s = alike(q, x => x.resolution === q.resolution && !cast.rare(x)) || q; } // as sharp, in a kind more TVs know
      // Put back here only because this PC cannot play it by itself. A TV that shows 4K can
      if (!as && !plain && !info.byHand && !info.live && s.resolution <= 1080 && cast.sharp(caster.device)) s = alike(s, x => x.heavy && !(x.kind === 'torrent' && x.seeds !== null && x.seeds < 20)) || s;
      n = p.list.indexOf(s); if (tried.has(n)) return null; tried.add(n); const t = Date.now(), out = await player.prepare(s, { episode: p.episode, caps: caster.caps(plain), setHeaders: () => { }, way: require('./core/inside').File.way, link }).catch(e => { if (!/needs-stremio/.test(e.message)) dead.add(s); throw e; }); if (!['file', 'hls'].includes(out.mode)) throw new Error('This version cannot play on a TV.');
      diary.note('made ready', { version: n, kind: s.kind, res: s.resolution, how: out.mode, converting: !!out.converting, ms: Date.now() - t, wants: /videoCodecs=(?!h264|vp8)/.test(out.url || '') ? 'as it is' : 'plain' });
      if (!out.media || p.now?.media.url !== out.media.url) shared.api.tvSubsStop(); if (!out.media) p.now = null; else if (p.now?.i !== n || p.now.media.url !== out.media.url) p.now = { i: n, media: out.media, file: null, inside: null, hash: null }; else p.now.media = out.media;
      if (!info.live && !await caster.opens(out, s.headers).catch(() => false)) { dead.add(s); throw new Error('The picture of this copy did not open.'); }
      const x = { n, s, out, sounds: out.mode === 'hls' ? sounds.offered(await caster.peek(out, s.headers)) : [] };
      if (!info.live && (!x.sounds.length || x.sounds.some(t => !t.lang))) { const own = await Promise.race([api.fileSounds(token).catch(() => []), new Promise(ok => setTimeout(ok, 5000, []))]); if (!x.sounds.length) x.sounds = own.map((t, k) => ({ ...t, on: !k, fixed: true })); else if (own.length === x.sounds.length) x.sounds.forEach((t, k) => { t.lang ||= own[k].lang; }); }
      x.sound = x.sounds[info.sound] || sounds.choose(x.sounds, want, p.original); return x;
    };
    // The copy of this title that played on a TV the last time comes first
    const known = `${p.ref}|${p.episode ? p.episode.season + ':' + p.episode.episode : ''}`, good = !info.byHand && !info.live && !info.plain && info.sound === undefined ? p.list.findIndex(x => x.file && x.file === store.data.tvCopy?.[known] && !dead.has(x)) : -1;
    const better = good >= 0 && good !== i && p.list[good].resolution === p.list[i].resolution && !require('./core/streams').alikeCopy(p.list[good], p.list[i]); // a clearly better one is tried first now
    if (good >= 0 && !better) try { use = await ready(good); diary.note('the one from the last time', { version: good }); } catch (e) { diary.note('not ready', { version: good, why: e.message }); }
    // A version that only speaks a language nobody asked for is passed over while there are others
    for (let n = i; !use && n < p.list.length && n < i + 8; n++) { if (n > i && p.list[n].ep === -1) continue; let x = null; try { x = await ready(n); } catch (e) { diary.note('not ready', { version: n, why: e.message }); if (n === i && (info.byHand || info.live)) throw e; continue; } if (!x) continue; first ||= x; if (info.sound !== undefined || info.live || !sounds.stray(x.sound?.lang, want, p.original)) { use = x; break; } }
    if (!use && better) use = await ready(good).catch(() => null);
    if (!use && first) { tried.clear(); use = await ready(first.n); } if (!use) throw new Error('This version cannot play on a TV.');
    shared.wasOpened(use.s); const heard = use.sound?.lang || null, foreign = heard ? heard !== 'en' : p.original && p.original !== 'en' && (p.mode === 'original' || use.s.fit < 2), lang = use.s.burned && (use.n !== i || info.subs === undefined) ? null : info.subs !== undefined ? info.subs : foreign ? 'en' : null; // subtitles in the picture itself: no second set on top
    // The movie never waits long for them: what is not here by then follows later
    let words = lang && !info.live ? await Promise.race([api.tvSubs(token, use.n, lang, { pick: info.pick, from: info.time || 0, ms: 5000 }).catch(() => null), new Promise(ok => setTimeout(ok, 8500, null))]) : null;
    if (lang && !words && !info.live && use.out.mode === 'hls' && !use.out.converting) { const vtt = await cast.ownWords(await caster.peek(use.out, use.s.headers), use.out.url, lang, use.s.headers).catch(() => null); if (vtt) words = { vtt, from: 'video' }; } // the ones the stream itself has
    diary.note('subtitles', { asked: lang, got: words?.from || null, size: words?.vtt?.length || 0, until: words?.until ?? null }); diary.note('sound', use.sounds.map(t => [t.lang, t === use.sound]));
    const send = () => caster.play(use.out, use.s.headers, { ...info, vtt: words?.vtt || null, sound: use.sound && !use.sound.fixed && use.sounds.length > 1 ? use.sound : null }); let played;
    try { played = await send(); diary.note('playing'); } catch (e) { diary.note('did not play', { why: e.message, asked: diary.seen }); // a TV that cannot play the video as it is gets it converted
      const d = caster.device; if (!d || plain || info.live || !cast.sharp(d) || !/LOAD_FAILED|stopped answering/.test(e.message)) throw e; plain = true; tried.clear(); const same = use.s, next = await ready(use.n); if (!next) throw e; use = next; try { played = await send(); diary.note('playing, converted'); } catch (x) { diary.note('did not play converted either', { why: x.message, asked: diary.seen }); throw x; } if (use.s === same) cast.refused(d);
    }
    if (info.plain && caster.device) cast.refused(caster.device);
    p.tvNow = { known, file: use.s.file || null }; return { ...played, subs: !!words, asked: !!lang, from: words?.from || null, until: words?.until ?? null, since: info.time || 0, i: use.n, heard, stray: sounds.stray(heard, want, p.original), sounds: use.sounds.map(t => ({ lang: t.lang, label: t.name, on: t === use.sound, fixed: !!t.fixed })) };
  },
  castCommand: (what, v) => tvVideo && tube ? tube.command(what, v) : caster.command(what, v),
  castStop: () => handover ? null : (shared.api.tvSubsStop(), tvVideo) ? stopTvVideo() : caster.stop(),
  castShow() { if (!stage) { if (tvVideo) emit('yt-tv-show'); return; } stageHidden = false; stage.setVisible(true); layoutUi(); updatePads(); stage.webContents.focus(); },
  async browseWhilePlaying(where) {
    if (stage && caster.session) { stageHidden = true; stage.setVisible(false); updatePads(); ui.webContents.focus(); if (where) emit('goto', where); emit('cast-away', caster.session.device?.name || 'the TV'); return true; }
    if (profile().pip === false || !await mini.open(true, true)) { if (where) emit('goto', where); return false; }
    ui.webContents.focus(); if (where) emit('goto', where); return true;
  },
  // A YouTube video on a TV. It keeps playing here until the TV has it
  async castYouTube(id, video, time) {
    const p = profile(); if (p.kid) throw new Error('Ask a grown-up to do this from their own profile.'); if (!/^[\w-]{11}$/.test(video?.id || '')) throw new Error('This video can’t play on a TV.');
    if (parties?.api.partyState()?.party) throw new Error('A watch party can’t move to a TV yet for YouTube videos. End the party first.');
    const x = {}; for (const k of ['id', 'title', 'channel', 'channelId', 'thumb', 'length', 'duration']) if (video[k] !== undefined) x[k] = video[k]; await closeStage(); const mine = tvVideo = { ...x, profile: p.id };
    try {
      await caster.connect(String(id)); if (!yt.view || yt.video?.id !== x.id) { const r = await yt.open(p.id, x, Number(time) || 0, WHO, false); if (!r.guarded) throw new Error('Ad blocking did not start, so this was not sent to the TV. Restart Couchside and try again.'); } // never with ads
      tube ||= new TubeCast({ yt, caster, origin: () => origin, emit: s => { if (tvVideo) emit('cast-status', s); }, lost: why => lostTube(why), usual: () => profile()?.tvQuality, note: t => emit('app-note', t) }); await tube.start(x);
    } catch (e) { if (tvVideo === mine) { tvVideo = null; tube?.stop(); yt.close(); await caster.stop().catch(() => { }); emit('cast-status', { gone: true, asked: true }); } throw e.message === 'stopped' ? new Error('Another video was chosen.') : /LOAD_FAILED/.test(e.message) ? new Error(`${caster.device?.name || 'The TV'} could not play this. Try again, or watch it here.`) : e; }
    ui.webContents.focus(); return { id: caster.device?.id, name: caster.device?.name };
  },
  openYouTube: async (video, start) => { await stopTvVideo(); if (tw.view) { tw.close(); emit('twitch-gone'); } await closeStage(); return yt.open(profile().id, video, start, WHO, !!profile().kid); },
  openTwitch: async (what, side) => { const p = profile(); if (p.kid) throw new Error('Twitch is not on for this profile.'); await closeStage(); yt.close(); emit('yt-gone'); tw.wide = p.twitchWide || 360; tw.bubbles = p.twitchBubbles !== false; return tw.open(p.id, what || {}, side); },
  closeTwitch: () => { tw.close(); ui.webContents.focus(); }, twitchSide: on => { tw.setSide(on); api.twitchPrefs({ side: on }); }, twitchWidth: px => { tw.setWidth(px); api.twitchPrefs({ wide: tw.wide }); }, twitchFull: on => tw.setFull(on), twitchBubbles: on => { tw.bubbles = !!on; api.twitchPrefs({ bubbles: on }); },
  musicPlay: async (id, at) => { if (profile().kid) throw new Error('Music is not on for this profile.'); return song.open(profile().id, String(id), WHO, Number(at) || 0); },
  musicPlace: r => { song.place(r); },
  musicStill(on) { song.still(!!on); const c = screen.getCursorScreenPoint(), b = win.getContentBounds(), a = frame.area(), x = c.x - b.x, y = c.y - b.y - a.y; if (on && win.isFocused() && x >= 0 && y >= 0 && x < a.width && y < a.height) ui.webContents.sendInputEvent({ type: 'mouseMove', x, y }); }, musicStop: () => { song.close(); },
  musicControl: (op, v) => { if (op === 'volume') { const m = profile().music; if (m) { m.volume = Math.min(1, Math.max(0, Number(v) || 0)); store.soon(); } } return song.control(String(op), v); },
  // ---- saved episodes and movies ----
  async deleteProfile(id) { const r = await shared.api.deleteProfile(id); if (downloads) for (const e of [...downloads.list.of(id)]) downloads.remove(e.id); return r; },
  downloads: () => { const kid = shared.kids.isKid(shared.current), l = kid ? [...new Map(downloads.list.all().map(x => [`${x.e.item.ref}|${x.e.video?.id || ''}`, x.e])).values()] : downloads.list.of(shared.current); return { list: downloads.view(l), used: downloads.used(), prefs: downloads.list.prefs(shared.current) }; },
  downloadAdd: (item, videos, caps) => { needGrown(); if (!item?.ref || !['movie', 'series', 'anime'].includes(item.type)) throw new Error('This one can’t be downloaded.'); takeCaps(caps); return downloads.add(shared.current, item, Array.isArray(videos) ? videos : null); },
  // What one title would take, and whether it can be saved at all. For a season: the first episode, times the number of them
  async downloadLook(item, video) { needGrown(); const { list } = await shared.copies(shared.current, item, video || null), most = downloads.list.prefs(shared.current).quality, l = saving.choose(list, most), s = l[0]; return { ok: !!s, why: s ? null : saving.NO, size: s?.bytes || s?.size || 0, resolution: s?.resolution || 0, free: await downloads.free().catch(() => 0) }; },
  downloadPause: id => own(id) && downloads.pause(id), downloadResume: (id, caps) => { if (own(id)) { takeCaps(caps); downloads.resume(id); } }, downloadDelete: id => own(id) && downloads.remove(id),
  downloadPrefs: p => { needGrown(); return downloads.list.setPrefs(shared.current, p); }, downloadTested: (id, ok) => { testing.get(id)?.(!!ok); },
  // A song's plain video in the small window, or back in its place
  musicPop: () => { if (mini.music && mini.view) { mini.close(); return false; } return song.view ? mini.open(true, true, true) : false; },
  closeYouTube: async () => { yt.close(); await stopTvVideo(); ui.webContents.focus(); },
  youtubeFullPage: () => yt.fullPage(true),
  youtubeImmersive: on => yt.setImmersive(on),
  async stremioWebLogin() {
    const key = await new Promise(resolve => {
      const w = new BrowserWindow({ parent: win, width: 1000, height: 760, title: 'Sign in to Stremio', autoHideMenuBar: true, webPreferences: { partition: 'persist:stremio-login', sandbox: true, contextIsolation: true } });
      let found = null;
      w.webContents.on('will-navigate', e => { if (!/^https:/i.test(e.url)) e.preventDefault(); }); w.webContents.setWindowOpenHandler(({ url }) => /^(https:|about:blank)/i.test(url) ? { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { partition: 'persist:stremio-login', sandbox: true, contextIsolation: true } } } : { action: 'deny' });
      const t = setInterval(async () => { const k = await w.webContents.executeJavaScript(`location.hostname.endsWith('stremio.com')?(()=>{try{return JSON.parse(localStorage.getItem('profile')).auth.key}catch{return null}})():null`).catch(() => null); if (typeof k === 'string' && k) { found = k; w.close(); } }, 1500);
      w.on('closed', () => { clearInterval(t); resolve(found); });
      w.loadURL('https://web.stremio.com/#/intro').catch(() => { });
    });
    return key ? syncAccount(key) : null;
  },

  look(c) { const hex = x => /^#[0-9a-f]{6}$/i.test(x || ''); if (![c?.bar, c?.bg, c?.text].every(hex)) return; frame.look = { bar: c.bar, text: c.text }; ui.setBackgroundColor(c.bg); win.setBackgroundColor(c.bg); frame.update(); },
  popOut: () => mini.open(true), miniPad: on => mini.byPad(on === true), miniDo: (cmd, arg) => { if (mini.padOn && ['toggle', 'skip', 'expand', 'close'].includes(cmd)) mini.command(cmd, arg); },
  version: () => app.getVersion(),
  popOutIfAway: () => { if (!win.isFocused()) popOutIfAway(); },
  padUsed: () => { mini.padAt = Date.now(); mediaKeys.used(); tend(true); return padFull.used(); }, padAsk: () => { updatePads(); tend(true); }, toDesktop: () => win.minimize(), padFullNow: () => padFull.hold,
  fullscreen: on => on === false ? padFull.leave() : on === 'menu' ? win.isFullScreen() && frontView() === ui && win.setFullScreen(false) : win.setFullScreen(on ?? !win.isFullScreen()),
  quit: () => app.quit(),
});

ipcMain.handle('api', async (e, method, args) => {
  if (e.senderFrame?.origin !== origin || (e.sender !== ui?.webContents && e.sender !== stage?.webContents) || !api || !Object.hasOwn(api, method)) return { error: 'Not allowed' };
  try { return { value: await shared.kids.guard(method, args, () => api[method](...args)) }; }
  catch (err) { if (bug(err)) problem({ where: 'request', error: err, action: method }); return { error: err.name === 'TimeoutError' ? 'That took too long to answer. Try again.' : /ERR_(INTERNET|NAME|NETWORK|CONNECTION)|fetch failed/.test(err.message) ? 'Could not connect. Check your internet connection and try again.' : tell(err.message) }; }
});
ipcMain.on('twitch-control', (e, what) => { if (!tw?.owns(e.sender)) return; if (what === 'back') tw.full ? tw.setFull(false) : emit('twitch-back'); if (what === 'chat') emit('twitch-chat'); if (what === 'full') tw.setFull(!tw.full); });
let padA = 0; ipcMain.on('pad-used', (e, i) => { if (i === 0 && yt?.owns(e.sender)) padA = Date.now(); if (yt?.owns(e.sender) || tw?.view?.webContents === e.sender) { mini.padAt = Date.now(); mediaKeys.used(); padFull.used(); } });
ipcMain.on('yt-volume', (e, d) => { if (yt?.owns(e.sender)) yt.nudge(d > 0 ? .1 : -.1); });
ipcMain.on('yt-control', (e, what) => { if (!yt?.owns(e.sender)) return; if (what === 'back' && !mini.view) emit('yt-back'); if (what === 'panel') emit('yt-panel'); if (what === 'immersive') { const on = !yt.immersive; yt.setImmersive(on); on ? win.setFullScreen(true) : padFull.leave(); } });

app.on('second-instance', (_e, args) => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } const l = linkIn(args); if (l) parties ? parties.opened(l) : openedWith = l; });
app.on('window-all-closed', () => app.quit());
let bye = false; app.on('before-quit', e => { if (parties?.party.on && !bye) { bye = true; e.preventDefault(); Promise.race([parties.end(), new Promise(r => setTimeout(r, 1500))]).finally(() => app.quit()); return; } post?.stop(); reports?.stop(); discord?.stop(); store?.flush(); player.stopQuiet(); caster.stop(); remote?.stop(); doors?.close(); });

const seals = { encrypt: t => safeStorage.isEncryptionAvailable() ? 'enc:' + safeStorage.encryptString(t).toString('base64') : null, decrypt: t => t.startsWith('enc:') ? safeStorage.decryptString(Buffer.from(t.slice(4), 'base64')) : null };
// Links from the internet never reach a device at home. Every request of the pages and of Couchside itself passes here
let home = null;
function startHome() {
  const { Home } = require('./core/inside-home'), ses = session.defaultSession, fake = process.env.COUCHSIDE_DATA ? JSON.parse(process.env.COUCHSIDE_HOMES || '{}') : null /* tests: everything is on this PC, so the addresses are made up */, proxy = new Map();
  store.data.addonHomes ||= {}; store.data.homeAllowed ||= [];
  home = new Home({ own: () => origin, addons: () => store.data.addons, kept: { get homes() { return store.data.addonHomes; }, get allowed() { return store.data.homeAllowed; } }, save: () => store.soon(), note: () => problem({ where: 'main', name: 'Home check', message: 'A link from the internet led to a device at home and was stopped', stack: '' }),
    look: async h => fake ? fake[h] || ['203.0.113.7'] : (await ses.resolveHost(h)).endpoints.map(e => e.address),
    async proxied(url) { if (fake) return false; const o = new URL(url).origin, had = proxy.get(o); if (had && had.until > Date.now()) return had.on; if (proxy.size > 500) proxy.clear(); const on = !/^\s*DIRECT/.test(await ses.resolveProxy(url).catch(() => 'DIRECT')); proxy.set(o, { on, until: Date.now() + 60e3 }); return on; } });
  require('./core/addons').onAnswer((url, v) => home.heard(url, v)); if (fake && !process.env.COUCHSIDE_HOMES) home.trusted.add('127.0.0.1'); if (fake) { const came = home.came.bind(home); home.came = async (u, ip, id) => !(fake.turn || []).includes(new URL(u).hostname) || came(u, ip, id); }
  ses.webRequest.onBeforeRequest((d, cb) => home.may(d.url, d.id).then(ok => cb({ cancel: !ok }), () => cb({})));
  ses.webRequest.onCompleted(d => home.done(d.id)); ses.webRequest.onErrorOccurred(d => home.done(d.id)); home.learn().catch(() => { });
}
// Developer build: the first start brings the normal Couchside's data along
function devJoin() {
  const dir = app.getPath('userData'), from = process.env.COUCHSIDE_DATA ? process.env.COUCHSIDE_JOIN : path.join(app.getPath('appData'), 'Couchside'); if (!from) return null;
  const say = (message, detail, buttons) => dialog.showMessageBoxSync({ type: 'info', title: 'Couchside Dev', message, detail, buttons, defaultId: 0, cancelId: buttons.length - 1, noLink: true });
  const running = () => { if (process.platform !== 'win32') return false; try { return /couchside\.exe/i.test(require('child_process').execFileSync('tasklist', ['/FI', 'IMAGENAME eq Couchside.exe', '/NH'], { windowsHide: true, encoding: 'utf8' })); } catch { return false; } };
  try { const k = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Couchside', 'resources', 'app', 'src', 'keys.json'), own = path.join(dir, 'keys.json'); if (!process.env.COUCHSIDE_DATA && fs.existsSync(k) && !fs.existsSync(own)) fs.copyFileSync(k, own); } catch { /* only the ratings lookup needs it */ }
  try { return require('./dev-join').join({ dir, from, running, ask: () => say('Please close your normal Couchside first', 'Couchside Dev brings its profiles, history and sign-ins over, and they have to stand still for that. Nothing in the normal Couchside is changed.', ['It is closed', 'Not now']) === 0 }); }
  catch (e) { console.error('bringing the data over', e); say('Couchside Dev could not bring your data over', `${e.message} Nothing is lost: both sets of data are still there. Restart the PC and open Couchside Dev again, or tell Claude.`, ['Close']); return { stop: true }; }
}
app.whenReady().then(async () => {
  const came = devJoin(); if (came?.stop) return app.exit(0);
  vault.use(seals);
  // Data that cannot be opened is never taken for empty data
  for (;;) try { store = new Store(path.join(app.getPath('userData'), 'couchside.json'), { numbered: true }); break; } catch (e) { if (e.code !== 'LOCKED') throw e; if (dialog.showMessageBoxSync({ type: 'info', title: 'Couchside', message: 'Couchside cannot open its saved data right now', detail: 'Another program is using it, such as a virus scanner or a backup. Nothing is lost. Wait a moment, then try again.', buttons: ['Try again', 'Close'], defaultId: 0, cancelId: 1, noLink: true }) === 1) return app.exit(0); }
  let putBack = 0; try { const r = keep.check(app.getPath('userData'), store.data, app.getVersion()); if (r) { store.data = r.data; store.save(); putBack = r.kept.back; } } catch (e) { console.error('compare after the update', e.message); }
  const kept = n => path.join(app.getPath('userData'), n);
  startHome();
  cast.diary.file = kept('casting.log'); const playing = { ...cast.diary, file: kept('playing.log') }; shared = createShared({ home, graphics: () => graphics.about(app), tvState: () => caster.session?.media?.playerState || null, playNote: (what, x) => { if (what.startsWith('----')) playing.start(); playing.note(what, x); }, factsFile: kept('places.json'), marksFile: kept('marks.json'), printsDir: kept('prints'), addonPostersDir: kept('addon-posters'), ...(process.env.COUCHSIDE_DATA && { marksPause: 60 }), ears: new Ears(path.join(app.getPath('userData'), 'intros.json')),
    store, emit, here: 'pc', speed, playerUp: () => player.startQuietly(), torrentStats: player.torrentStats, torrentNow: player.torrentNow, warm: player.warm, country: app.getLocaleCountryCode() || 'US', ratingsKey: () => { for (const f of ['./keys.json', path.join(app.getPath('userData'), 'keys.json')]) try { return require(f).tmdb || null; } catch { /* the next place */ } return null; }, toVtt: player.toVtt,
    ...seals,
    async youtubePage(id, url) {
      const ses = partition(id); await protect(ses); const r = await ses.fetch(url, { credentials: 'include', signal: AbortSignal.timeout(20000), headers: { 'accept-language': 'en-US,en;q=0.9' } });
      if (!r.ok) throw new Error(`YouTube answered with error ${r.status}. Try again in a minute.`); return r.text();
    },
    saved: (ref, videoId) => savedCopy(ref, videoId),
    async prepare(s, o) { streamHeaders = null; if (s.kind === 'direct' && !s.saved && !await home.may(s.url)) throw new Error('This copy leads to a device in a home network, so it was not played.'); if (s.saved && s.help) { const out = await player.prepare(s, { ...o, setHeaders: () => { } }); return out.converter === false ? { mode: 'needs-stremio' } : out; } if (s.saved) return { mode: 'file', url: s.url, converter: false, media: { url: s.url, headers: null } }; const out = await player.prepare(s, { ...o, link, way: require('./core/inside').File.way, setHeaders: (u, h, all) => { headerRules.set(new URL(u).origin, h); if (all) streamHeaders = h; } }); if (s.kind === 'torrent') win.focus(); return out; },
    onProfile(id) { stopTvVideo(); song?.close(); emit('music-gone'); if (tw?.view) { tw.close(); emit('twitch-gone'); } parties?.profileChanged(id); setTimeout(() => post?.start(), 0); if (store.profile(id)?.kid) partition(id).cookies.set({ url: 'https://www.youtube.com', domain: '.youtube.com', name: 'PREF', value: 'f2=8000000', path: '/', secure: true, sameSite: 'no_restriction', expirationDate: Date.now() / 1000 + 3e7 }).catch(() => { }); yt.close(); emit('yt-gone'); closeStage(); protect(partition(id)); }, twitchClient: process.env.COUCHSIDE_TWITCH || require('../package.json').twitch || null, clearTwitch: id => twitchPart(id).clearStorageData(), forgetProfile: id => Promise.all([spotify?.forget(id), partition(id).clearStorageData(), twitchPart(id).clearStorageData()]), clearLogin: () => session.fromPartition('persist:stremio-login').clearStorageData(),
  });
  historyLog.file = kept('history.log'); historyLog.note('---- Couchside started', { connected: (store.data.phones || []).filter(p => p.kind === 'browser').length });
  remote = new Remote({ store, emit, note: (what, x) => historyLog.note(what, x), seal: k => shared.seal(k), unseal: k => shared.unseal(k), handle: (m, f) => { if (f.kind !== 'browser' && shared.kids.isKid(shared.current)) throw new Error('A kid profile is open on the PC.'); if (f.kind === 'browser') return fromBrowser(m); if (!Object.hasOwn(fromPhone, m?.do)) throw new Error('This PC needs a newer Couchside for that.'); return fromPhone[m.do](m); } }); if (process.env.COUCHSIDE_DATA) remote.port = Number(process.env.COUCHSIDE_REMOTE) || 0;
  const test = process.env.COUCHSIDE_DATA && process.env.COUCHSIDE_PARTY; parties = createParties({ store, emit, ware: () => shared.api.addonPlaying(), have: () => shared.api.addonHave(), profile: () => store.profile(shared.current), now: nowForParty, control: controlForParty, overVideo: t => yt?.view?.webContents.send('say', t), copy: t => clipboard.writeText(t), ...(!test || process.env.COUCHSIDE_MEET ? { relay: meeting() } : {}), ...(test && { local: () => process.env.COUCHSIDE_MEET ? null : '127.0.0.1', router: { ms: 200, port: 1, group: '127.0.0.1' }, port: () => Number(test) }) });
  post = createPost({ store, wares: () => shared.api.addonWares(), meet: process.env.COUCHSIDE_DATA && !process.env.COUCHSIDE_MEET ? null : meeting(), emit: (n, x) => n !== 'post-new' ? emit(n, x) : nowForParty().catch(() => null).then(v => { const quiet = !!v && !v.paused && !v.ended; emit(n, { ...x, quiet }); if (quiet && x.kind !== 'ask') yt?.view?.webContents.send('say', x.title ? `${x.name} sent you ${x.title}` : x.kind === 'party' ? `${x.name} invited you to a watch party` : `${x.name}: ${x.text}`); }), profile: () => store.profile(shared.current), seal: k => shared.seal(k), unseal: k => shared.unseal(k) });
  discord = createDiscord({ profile: () => store.profile(shared.current), now: nowForParty });
  openedWith ||= linkIn(process.argv); if (app.isPackaged && process.platform === 'win32' && !process.env.COUCHSIDE_DATA) app.setAsDefaultProtocolClient('couchside');
  reports = createReports({ store, emit, about: { app: app.getVersion(), system: process.platform === 'win32' ? `Windows ${Number(require('os').release().split('.')[2]) >= 22000 ? 11 : 10} (${require('os').release()})` : process.platform }, seal: k => shared.seal(k), unseal: k => shared.unseal(k), to: process.env.COUCHSIDE_REPORTS || require('../package.json').reports || null, relay: process.env.COUCHSIDE_RELAY, ...(process.env.COUCHSIDE_DATA && { wait: 200 }), folder: () => process.env.COUCHSIDE_DATA || path.join(app.getPath('downloads'), 'Claude Progress') });
  for (const x of early.splice(0)) reports.add(x); if (!process.env.COUCHSIDE_DATA || process.env.COUCHSIDE_RELAY) reports.start(); app.on('child-process-gone', (_e, d) => { if (!['clean-exit', 'killed'].includes(d.reason)) problem({ where: 'process', name: 'Stopped', message: `${d.type} ${d.name || ''} ${d.reason} ${d.exitCode}`, stack: '' }); });
  spotify = require('./spotify-app')({ dir: app.getPath('userData'), encrypt: seals.encrypt, decrypt: seals.decrypt, person: () => store.profile(shared.current), search: q => shared.api.songSearch(q), openBrowser: u => shell.openExternal(u), copy: t => clipboard.writeText(t), hasApp: () => !!app.getApplicationNameForProtocol('spotify:'), front: () => { win.show(); win.focus(); }, ...(process.env.COUCHSIDE_DATA && { port: 0 }) }); app.on('will-quit', () => spotify.flush());
  startEntry(app.getPath('userData')); api = buildApi(); origin = await serve();
  const fake = process.env.COUCHSIDE_DATA && process.env.COUCHSIDE_FAKE_NET ? require(process.env.COUCHSIDE_FAKE_NET) : {}; // tests only: a made-up internet
  try { downloads = new Downloader({ dir: path.join(app.getPath('userData'), 'downloads'), find: (who, item, video) => shared.copies(who, item, video), subs: (item, video, about) => shared.englishFor(item, video, about), test: (u, b) => b.help ? tryHelped(origin + u) : tryFile(origin + u), help: () => player.installed(), caps: () => canPlay, emit: () => emit('downloads'), awake: holdSleep, ...fake }); setTimeout(() => downloads.next(), 8000); app.on('will-quit', () => downloads.close()); } catch { downloads = null; }
  const shut = store.data.addonsHeld?.length; if (shut) setTimeout(() => emit('app-note', `Windows could not open the link of ${shut === 1 ? store.data.addonsHeld[0].manifest?.name || 'one add-on' : `${shut} add-ons`}. Add ${shut === 1 ? 'it' : 'them'} again under Settings, Add-ons. Nothing else is missing.`), 9000);
  if (came) setTimeout(() => emit('app-note', `Everything from your normal Couchside is here now${came.episodes ? `, and ${came.episodes} episodes that were only in this one` : ''}.`), 9000);
  if (putBack) setTimeout(() => emit('app-note', 'Something was missing after the update. Couchside put it back.'), 9000);
  backups = new Backups({ store, dir: app.getPath('userData'), entry: path.join(app.getPath('userData'), 'entry.json'), saved: () => downloads?.list || null, encrypt: seals.encrypt, decrypt: seals.decrypt, app: app.getVersion(), tell: what => emit('backup', what),
    // Everything starts again with the new data. Nothing of the old may be written on the way out
    restart() { store.flush(); store.save = store.soon = store.flush = () => { }; if (downloads) downloads.list.save = () => { }; setTimeout(() => { if (!process.env.COUCHSIDE_DATA) app.relaunch(); app.exit(0); }, 900); } }); backups.start();
  const own = session.defaultSession;
    // Asked for with crossorigin, so the sound of an episode can be compared with the one before. The address it goes to sees the same request as ever
  const plain = (d, h) => { if (d.resourceType === 'media') for (const k of Object.keys(h)) if (/^origin$/i.test(k)) delete h[k]; return h; };
  own.webRequest.onBeforeSendHeaders((d, cb) => { const h = headerRules.size && headerRules.get(new URL(d.url).origin) || streamHeaders && stage && d.webContentsId === stage.webContents.id && !d.url.startsWith(origin) && !/^http:\/\/127\.0\.0\.1:11470\//.test(d.url) && streamHeaders; cb({ requestHeaders: plain(d, h ? { ...d.requestHeaders, ...h } : d.requestHeaders) }); });
  own.webRequest.onHeadersReceived(async (d, cb) => {
    if (d.ip && !d.fromCache && !await home.came(d.url, d.ip, d.id).catch(() => true)) return cb({ cancel: true });
    if (!['xhr', 'media'].includes(d.resourceType) || d.url.startsWith(origin)) return cb({});
    const headers = Object.fromEntries(Object.entries(d.responseHeaders || {}).filter(([k]) => !/^access-control-allow-origin$/i.test(k)));
    cb({ responseHeaders: { ...headers, 'Access-Control-Allow-Origin': ['*'] } });
  });
  win = new BrowserWindow({ width: 1360, height: 820, minWidth: 900, minHeight: 600, show: false, backgroundColor: '#15101d', title: 'Couchside Dev', titleBarStyle: 'hidden', icon: path.join(UI, 'icon.png'), webPreferences: { preload: path.join(__dirname, 'frame-preload.js'), sandbox: true, contextIsolation: true } });
  frame = new Frame(win, () => { if (yt && mini) { layoutUi(); yt.layout(); } }, () => !!yt && !!mini && frontView() !== ui); padFull = new PadFull(win, () => !!profile()?.padFull, on => emit('pad-full', on)); frame.held = () => padFull.hold;
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', e => e.preventDefault());
  // A part of Couchside that stopped comes back by itself instead of leaving an empty window
  let fell = []; ui = appView(); ui.webContents.on('render-process-gone', (_e, d) => { if (d.reason === 'clean-exit') return; problem({ where: 'process', name: 'Stopped', message: `menus ${d.reason} ${d.exitCode}`, stack: '' }); fell = fell.filter(t => Date.now() - t < 60e3); if (fell.push(Date.now()) <= 3) setTimeout(() => { if (!ui.webContents.isDestroyed()) ui.webContents.loadURL(origin + '/').catch(() => { }); }, 400); });
  ui.setBackgroundColor('#15101d'); win.contentView.addChildView(ui);
  yt = new YouTubeView(win, (name, data) => { if (name === 'yt-progress' && shared.current) shared.countWatching('y', data.video.id, data.time); if (name === 'yt-progress' && shared.current) store.setProgress(shared.current, { key: `yt:${data.video.id}`, kind: 'youtube', video: data.video, time: data.time, duration: data.duration }); emit(name, data); }, async id => { const mode = store.profile(shared.current)?.skip || 'auto'; return { mode, list: mode === 'off' ? [] : await skips.youtubeSkips(id) }; }, id => shared.api.youtubeChapters(id));
  mini = new Mini({ win, origin, store, emit, getStage: () => stage, getYouTube: () => yt.casting ? null : yt.view, getMusic: () => song?.view });
  mini.pressed = () => Date.now() - padA < 700; mini.onReturn = () => { layoutUi(); yt.layout(); frontView().webContents.focus(); }; mini.onMove = updatePads;
  mini.onEnd = youtube => { if (youtube) { yt.close(); emit('yt-gone'); } else closeStage(); };
  yt.onGone = d => problem({ where: 'process', name: 'Stopped', message: `YouTube ${d.reason} ${d.exitCode}`, stack: '' }); yt.area = () => frame.area(); yt.leaveFull = () => padFull.leave();
  song = new MusicView(win, emit); song.area = () => frame.area(); song.focusUi = () => ui.webContents.focus(); song.onGone = d => problem({ where: 'process', name: 'Stopped', message: `Music ${d.reason} ${d.exitCode}`, stack: '' }); song.forget = v => mini.forget(v); song.isAway = () => !!mini.view && mini.view === song.view; mini.onMusic = v => song.float(!!v); setInterval(() => { const c = !!stage || !!yt.view || !!tw.view; if (c && mini.music) mini.close(); song.cover(c); }, 300);
  tw = new TwitchView(win, emit); yt.buttonsNow = () => ({ ...require('./core/controls').read(profile()?.controls).pad.youtube, kid: !!profile()?.kid }); yt.evened = tw.evened = song.evened = () => profile()?.even !== false; yt.volume = { get: () => profile()?.music?.volume ?? null, set: n => { shared.api.musicHome(); profile().music.volume = n; store.soon(); song.volume = n; emit('one-volume', n); } }; tw.area = () => frame.area(); tw.onGone = song.onGone;
  yt.focusUi = () => ui.webContents.focus();
  yt.onClose = v => mini.forget(v); yt.isAway = () => mini.view === yt.view;
  layoutUi(); win.on('resize', layoutUi); setInterval(() => tend(false), 1000).unref?.();
  // Coming back to Couchside leaves the little video floating, over menus that can be used. Only its own button, a double-click on it, or opening a minimized Couchside makes it big again
  let small = false; const settle = () => { const was = small; small = false; if (!mini.view || mini.stay) return; if (was) return mini.close(); mini.stay = true; emit('mini', { on: true, youtube: mini.isYouTube, stay: true }); updatePads(); };
  mediaKeys = new MediaKeys(require('electron').globalShortcut, () => win.isFocused(), what => { // a real media key: for what plays here
    if (song.view) return emit('media-key', what); const v = [yt.view, stage].find(x => x && !(x === stage && stageHidden)); if (v && what === 'toggle') for (const type of ['keyDown', 'keyUp']) v.webContents.sendInputEvent({ type, keyCode: v === stage ? 'Space' : 'k' });
  });
  win.on('blur', () => { mediaKeys.free(); mini.log('blur'); updatePads(); popOutIfAway(); }); win.on('minimize', () => { small = true; mini.log('minimize'); popOutIfAway(); });
  win.on('focus', () => { mediaKeys.front(); shared.autoSync(10e3); mini.log('focus'); updatePads(); settle(); setTimeout(() => { if (win.isFocused() && ![ui, stage, yt.view].some(v => v?.webContents.isFocused())) frontView().webContents.focus(); }, 60); });
  win.on('restore', () => { if (small && !mini.stay) mini.close(); small = false; });
  // The back and forward buttons of a mouse, wherever the pointer is
  const travel = step => { if (frontView() === ui) emit('travel', step); else if (step < 0) { if (Date.now() - (travel.at || 0) < 250) return; travel.at = Date.now(); if (ytFront()) emit('yt-back'); else stage?.webContents.send('event', 'remote-act', 'back'); } };
  win.on('app-command', (e, cmd) => { if (cmd !== 'browser-backward' && cmd !== 'browser-forward') return; e.preventDefault(); travel(cmd === 'browser-backward' ? -1 : 1); }); ipcMain.on('side-button', (e, step) => { if ((step === 1 || step === -1) && (e.sender === stage?.webContents || yt?.owns(e.sender) || tw?.owns(e.sender))) travel(step); });
  win.on('close', () => mini.quit());
  win.on('enter-full-screen', () => emit('fullscreen', true)); win.on('leave-full-screen', () => emit('fullscreen', false));
  if (!store.data.addons.length) await Promise.race([shared.addDefault(), new Promise(r => setTimeout(r, 5000))]);
  win.on('page-title-updated', e => e.preventDefault());
  win.loadURL(origin + '/titlebar.html').catch(() => { });
  await ui.webContents.loadURL(origin + '/'); win.show(); ui.webContents.focus(); if (openedWith) parties.opened(openedWith);
  if (remote.phones.length) remote.keepOn();
  if (store.data.startFirefox) firefox.quietly();
  if (!process.env.COUCHSIDE_DATA) { setTimeout(watchUpdates, 20e3); setInterval(watchUpdates, 5 * 60e3); setTimeout(watchEntry, 30e3); setInterval(watchEntry, 5 * 60e3); }
  shared.autoSync(0); setInterval(() => shared.autoSync(60e3), 10 * 60e3);
  // A kid profile's TV time, by the clock or for the day
  let upFor = null; setInterval(() => { const id = shared.current, p = store.profile(id); if (!p?.kid) { upFor = null; return; } if (shared.kids.isUp(p)) { if (upFor !== id) { upFor = id; stopEverything(true); } } else upFor = null; }, 2000);
});
