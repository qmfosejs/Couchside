// Runs Couchside's shared code on the phone, and gives the interface the same calls it has on a PC.
if (!window.structuredClone) window.structuredClone = v => v === undefined ? v : JSON.parse(JSON.stringify(v)); // for phones with an older web engine
if (!Object.hasOwn) Object.hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
if (![].at) for (const C of [Array, String]) C.prototype.at = function (i) { return this[i < 0 ? this.length + i : i]; };
const N = window.Native, waiting = new Map(); let n = 0;
window.__n = (id, status, url, type, b64) => { const w = waiting.get(id); waiting.delete(id); w?.({ status, url, type, b64 }); }; window.__y = (id, v) => { const w = waiting.get(id); waiting.delete(id); w?.(v); };
const bytes = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
const nativeFetch = (url, { method = 'GET', headers = {}, body, signal } = {}) => new Promise((ok, no) => {
  const id = 'f' + ++n, gone = () => { waiting.delete(id); const e = new Error('That took too long to answer. Try again.'); e.name = 'TimeoutError'; no(e); }; if (signal?.aborted) return gone(); signal?.addEventListener('abort', gone, { once: true });
  waiting.set(id, r => { signal?.removeEventListener('abort', gone); if (!r.status) return no(new Error('Could not connect. Check your internet connection and try again.')); let text; const read = () => text ??= new TextDecoder().decode(bytes(r.b64)); ok({ ok: r.status >= 200 && r.status < 300, status: r.status, url: r.url, size: Math.floor(r.b64.length * 0.75), headers: { get: k => k.toLowerCase() === 'content-type' ? r.type : null }, text: async () => read(), json: async () => JSON.parse(read()) }); });
  const h = headers instanceof Headers ? Object.fromEntries(headers) : { ...headers }; if (body instanceof URLSearchParams) { h['content-type'] ||= 'application/x-www-form-urlencoded'; body = body.toString(); } N.fetch(id, method, String(url), JSON.stringify(h), body == null ? null : String(body));
});
globalThis.__fetch = nativeFetch;
if (!AbortSignal.timeout) AbortSignal.timeout = ms => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };

const { Store } = require('../../src/core/store'), createShared = require('../../src/core/shared'), sync = require('../../src/core/sync'), skips = require('../../src/core/skips'), { PcLink } = require('../../src/core/phone-link'), { newer } = require('./version');
const listeners = [], emit = (name, data) => Promise.resolve().then(() => { for (const f of listeners) f(name, data); }); // before the answer to the call that caused it
const store = new Store('couchside.json');
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const b64u = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), through = (url, h) => `${location.origin}/p/${b64u(url)}/${h && Object.keys(h).length ? b64u(JSON.stringify(h)) : '-'}`;
const shared = createShared({
  store, emit, here: 'phone', country: N.country(), encrypt: t => N.encrypt(t), decrypt: t => N.decrypt(t),
  toVtt: t => { t = t.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'); return t.startsWith('WEBVTT') ? t : 'WEBVTT\n\n' + t.replace(/(\d+:\d{2}:\d{2}),(\d{3})/g, '$1.$2').replace(/\{\\[^}]*\}/g, ''); },
  async youtubePage(_id, url) { const r = await nativeFetch(url, { headers: { 'user-agent': DESKTOP, 'accept-language': 'en-US,en;q=0.9', cookie: 'SOCS=CAI; PREF=hl=en' }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`YouTube answered with error ${r.status}. Try again in a minute.`); return r.text(); },
  async speed(url, headers) { const at = Date.now(); try { const r = await nativeFetch(url, { headers: { ...headers, range: 'bytes=0-5999999' }, signal: AbortSignal.timeout(30000) }), secs = Math.max(0.02, (Date.now() - at) / 1000); return { ok: r.ok, status: r.status, ms: r.ok ? 0 : Date.now() - at, url: r.url, mbps: r.ok ? r.size * 8 / secs / 1e6 : 0 }; } catch { return { ok: false, status: 0, ms: Date.now() - at, url, mbps: 0 }; } },
  prepare, onProfile() { stopYouTube(); }, forgetProfile() { }, clearLogin() { },
});

// ---- the PC ----
const pc = new PcLink(async (url, body, ms = 12e3) => { const r = await nativeFetch(url, { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-couchside': '1' }, signal: AbortSignal.timeout(ms) }); return { status: r.status, body: await r.json().catch(() => null) }; }, (() => { try { return JSON.parse(shared.unseal(N.read('pc.json')) || 'null'); } catch { return null; } })());
const keepPc = () => N.write('pc.json', pc.saved ? shared.seal(JSON.stringify(pc.saved)) : 'null'); let lastOk = 0, state = null, base = (() => { try { return JSON.parse(N.read('base.json')); } catch { return null; } })(), syncing = null, found = new Map();
const near = () => pc.saved && Date.now() - lastOk < 25e3;
async function ask(msg, ms) { try { const v = await pc.ask(msg, ms); if (!near()) emit('pc', { here: true, name: pc.saved.name }); lastOk = Date.now(); return v; } catch (e) { if (e.gone) { forgetPc(); emit('pc', { gone: true }); } throw /took too long|Could not connect|away/.test(e.message) ? new Error(`${pc.saved?.name || 'The PC'} is not answering. Make sure Couchside is open there and both are on the same Wi-Fi.`) : e; } }
function forgetPc() { pc.saved = null; base = null; N.write('base.json', 'null'); keepPc(); lastOk = 0; state = null; }
window.__pc = (name, at) => { if (pc.saved && at !== pc.saved.at) pc.hello(at).then(h => { if (h.id === pc.saved?.pc) { pc.saved.at = at; keepPc(); N.find(false); syncNow().catch(() => { }); } }).catch(() => { }); found.set(at, name.replace(/ \(\d+\)$/, '')); emit('pcs', [...found].map(([a, x]) => ({ at: a, name: x }))); };
// Both ways, and only when something changed
function syncNow() {
  if (!pc.saved) return Promise.resolve(false);
  return syncing ||= (async () => {
    const mine = shared.snap(); if (base && sync.same(mine, base) && await ask({ do: 'rev' }) === await shared.rev(base)) return false;
    const merged = await ask({ do: 'sync', base, mine }, 40e3), later = shared.snap(); // whatever changed here while the PC was thinking is kept and goes across next time
    const next = sync.same(later, mine) ? merged : sync.merge(mine, merged, later); if (!sync.same(next, later)) shared.applySnap(next); base = merged; N.write('base.json', JSON.stringify(base)); return true;
  })().finally(() => { syncing = null; });
}
let away = false; window.__away = on => { away = on; if (on) { if (closeStage && !window.couchsideNow?.()?.paused) window.couchsideDo?.('toggle'); store.flush(); } else if (pc.saved) { syncNow().catch(() => { N.find(true); setTimeout(() => N.find(false), 15e3); }); shared.autoSync(10e3); } };
setInterval(() => { if (!away && pc.saved) syncNow().catch(() => { }); }, 45e3);

// ---- playing on the phone ----
async function isPlaylist(url, headers) { try { const r = await nativeFetch(url, { headers: { ...headers, range: 'bytes=0-2047' }, signal: AbortSignal.timeout(8000) }); return /mpegurl/i.test(r.headers.get('content-type') || '') || !/^(video|audio)\//i.test(r.headers.get('content-type') || '') && (await r.text()).trimStart().startsWith('#EXTM3U'); } catch { return false; } }
async function viaPc(s, { episode, caps }) { const r = await ask({ do: 'stream', s: { kind: s.kind, url: s.url, infoHash: s.infoHash, fileIdx: s.fileIdx, trackers: s.trackers, headers: s.headers }, episode, caps }, 65e3); return { mode: r.mode, url: through(r.url), converter: true }; }
async function prepare(s, o) {
  if (s.kind === 'youtube') return { mode: 'youtube', id: s.ytId };
  if (pc.saved && !near()) await ask({ do: 'status' }, 3500).catch(() => { });
  if (s.kind === 'torrent') { if (near()) return viaPc(s, o); return { mode: 'needs-pc' }; }
  const file = /\.(mp4|mkv|webm|avi|mov|m4v)(\?|$)/i.exec(s.url)?.[1]?.toLowerCase(); if (!file && (/\.m3u8(\?|$)/i.test(s.url) || await isPlaylist(s.url, s.headers))) return { mode: 'hls', url: through(s.url, s.headers), converter: false };
  if (near() && !['mp4', 'webm', 'm4v'].includes(file)) try { return await viaPc(s, o); } catch { /* try it on the phone alone */ }
  return { mode: 'file', url: s.headers ? through(s.url, s.headers) : s.url, converter: false };
}
// ---- YouTube ----
let video = null, ytTimer = null, segs = [], skipMode = 'auto', used = new Set();
const run = code => new Promise(ok => { const id = 'y' + ++n; waiting.set(id, ok); N.youtubeRun(id, code); setTimeout(() => { if (waiting.delete(id)) ok(null); }, 4000); });
// Where YouTube's own view goes. It sits on top of the page, so it steps aside while a question is on the screen
const DOCK = () => { const w = Math.min(innerWidth * 0.62, 340), h = Math.round(w * 9 / 16); return { left: innerWidth - w - 12, top: innerHeight - (innerWidth > innerHeight ? 62 : 74) - 46 - h, w, h }; };
const place = () => { const d = devicePixelRatio; if (document.querySelector('.modal,.remote')) return [0, 0, 1, 1]; if (docked) { const k = DOCK(); return [k.left, k.top, k.w, k.h].map(x => Math.round(x * d)); } const wide = innerWidth > innerHeight, w = innerWidth, top = 56, h = wide ? innerHeight - top : Math.round(w * 9 / 16); return [0, Math.round(top * d), Math.round(w * d), Math.round(h * d)]; };
const replace = () => { if (docked) dockAt(); if (video && !small) N.youtubeAt(...place()); }; addEventListener('resize', replace);
new MutationObserver(replace).observe(document.documentElement, { childList: true, subtree: true, attributes: false });
// ---- going back to the menus while something plays: it carries on in a corner ----
let docked = false, dock = null, small = false;
const VID = "document.querySelector('video')", tapped = (what, v) => { if (video) return run(`(function(){var v=${VID};if(!v)return;${what === 'toggle' ? 'v.paused?v.play():v.pause()' : `v.currentTime+=${v}`}})()`); window.couchsideDo?.(what, v); };
const ICON = { rew: 'M4 4v6h6M5 10a8 8 0 1 1-1 5', fwd: 'M20 4v6h-6M19 10a8 8 0 1 0 1 5', big: 'M4 10V4h6M20 14v6h-6', x: 'M6 6l12 12M18 6L6 18' };
function dockAt() { const k = DOCK(), s = document.body.style; s.setProperty('--dock-l', k.left + 'px'); s.setProperty('--dock-t', k.top + 'px'); s.setProperty('--dock-w', k.w + 'px'); s.setProperty('--dock-h', k.h + 'px'); }
function setDock(on) {
  if (docked === on) return; docked = on; document.body.classList.toggle('docked', on); dock?.remove(); dock = null; if (!on) return replace(); dockAt();
  const b = (label, inner, go) => { const x = document.createElement('button'); x.setAttribute('aria-label', label); x.innerHTML = inner.startsWith('<') ? inner : `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${inner}"/></svg>`; x.onclick = go; return x; };
  dock = document.createElement('div'); dock.className = 'dock'; const face = b('Back to full size', '<span></span>', undock); face.className = 'dock-face';
  const play = b('Play or pause', '<svg viewBox="0 0 24 24" class="solid" aria-hidden="true"><path d="M7 5h3v14H7zM14 5h3v14h-3z"/></svg>', () => tapped('toggle')); play.className = 'dock-play';
  const bar = document.createElement('div'); bar.append(b('Back 10 seconds', ICON.rew, () => tapped('skip', -10)), play, b('Forward 10 seconds', ICON.fwd, () => tapped('skip', 10)), b('Full size', ICON.big, undock), b('Stop watching', ICON.x, () => { if (video) { stopYouTube(); emit('yt-gone'); store.flush(); syncNow().catch(() => { }); } else closeStage?.(); setDock(false); })); dock.append(face, bar); document.body.append(dock); replace();
}
function undock() { if (!docked) return; setDock(false); if (video) emit('mini', { on: false, youtube: true }); else { document.body.classList.add('watching'); N.full(true); } }
// Tells the phone whether leaving the app should shrink the video over other apps
let playingNow = false; setInterval(async () => { let on = false; if (video) on = playingNow; else if (closeStage) { const s = window.couchsideNow?.(); on = !!s && !s.loading && !s.paused; } const p = shared.current && shared.profile(); N.autoSmall(on && p?.pip !== false, !on); const g = dock?.querySelector('.dock-play path'); if (g) g.setAttribute('d', on ? 'M7 5h3v14H7zM14 5h3v14h-3z' : 'M7 4.5v15l12-7.5z'); }, 700);
window.__isSmall = on => { small = on; document.body.classList.toggle('mini', on); if (!on) setTimeout(replace, 120); }; window.__small = k => tapped(k === 'toggle' ? 'toggle' : 'skip', k === 'back' ? -10 : 10);
function stopYouTube() { clearInterval(ytTimer); video = null; playingNow = false; setDock(false); N.youtube('', 0, 0, 0, 0); }
function openYouTube(v, start) {
  stopYouTube(); video = v; segs = []; used = new Set(); const mode = shared.profile().skip || 'auto'; skipMode = mode; N.youtube(`https://www.youtube.com/embed/${encodeURIComponent(v.id)}?autoplay=1&playsinline=1&rel=0&start=${Math.floor(start || 0)}`, ...place());
  if (mode !== 'off') skips.youtubeSkips(v.id).then(l => { if (video === v) segs = l; }).catch(() => { });
  ytTimer = setInterval(async () => { if (away) return; const s = await run(`(function(){var v=document.querySelector('video');return v?{t:v.currentTime,d:isFinite(v.duration)?v.duration:0,p:v.paused}:null})()`); if (video !== v) return; playingNow = !!s && !s.p; if (!s || !(s.t > 0)) return; const k = segs.find(x => !used.has(x) && s.t >= x.start && s.t < x.end - 1 && !(x.length && Math.abs(x.length - s.d) > 3)); if (k && skipMode === 'auto' && !s.p) { used.add(k); run(`document.querySelector('video').currentTime=${Math.min(k.end, s.d - 0.2)}`); emit('note', `Skipped ${k.kind}`); } if (shared.current) { shared.countWatching('y', v.id, s.t); store.setProgress(shared.current, { key: `yt:${v.id}`, kind: 'youtube', video: v, time: s.t, duration: s.d }); } }, 2000);
  return { guarded: true };
}
// ---- everything the interface can call ----
let stopAt = 0, stopTick = null, closeStage = null; const PC_ONLY = 'Do this on your PC. It comes across to the phone by itself.';
const api = {
  ...shared.api, openExternal: url => { if (/^https?:\/\//i.test(url)) N.openUrl(url); }, keepAwake: on => N.awake(!!on), version: () => N.version(), quit() { }, fullscreen() { }, popOut: () => N.small(), popOutIfAway() { }, stopTimerMenu: () => emit('timer-menu'), stopTimer: () => stopAt,
  setStopTimer(m) { m = Number(m); if (!(m >= 0 && m <= 720)) throw new Error('Pick a time up to 12 hours.'); clearInterval(stopTick); stopAt = m > 0 ? Date.now() + m * 60e3 : 0; emit('timer', stopAt); if (stopAt) stopTick = setInterval(() => { if (Date.now() >= stopAt) { clearInterval(stopTick); stopAt = 0; emit('timer', 0); closeStage?.(); stopYouTube(); emit('yt-gone'); N.awake(false); emit('time-up'); } }, 1000); return stopAt; },
  async openStage(params) {
    closeStage?.(); setDock(false); stopYouTube(); emit('yt-gone'); const { openPlayer } = await import(location.origin + '/player.js'); N.full(true); document.body.classList.add('watching');
    openPlayer({ ...params, openYouTube: v => { api.stageClosed(); emit('play-youtube', v); }, onClose: () => api.stageClosed(), leave: async where => { if (shared.profile().pip !== false && !window.couchsideNow?.()?.loading) { document.body.classList.remove('watching'); N.full(false); setDock(true); emit('mini', { on: true, stay: true }); if (where) emit('goto', where); return true; } if (where) setTimeout(() => emit('goto', where), 50); return false; }, register: stop => { closeStage = stop; } });
  },
  stageClosed() { closeStage = null; setDock(false); document.querySelectorAll('.player').forEach(x => x.remove()); document.body.classList.remove('watching'); N.full(false); emit('stage-closed'); store.flush(); syncNow().catch(() => { }); }, browseWhilePlaying(where) { if (!video || shared.profile().pip === false) return false; setDock(true); emit('mini', { on: true, stay: true, youtube: true }); if (where) emit('goto', where); return true; },
  openYouTube, closeYouTube: () => { stopYouTube(); store.flush(); syncNow().catch(() => { }); }, youtubeFullPage() { }, youtubeImmersive() { }, youtubeFocus() { }, youtubeSideOnce() { }, youtubeSide() { },
  castDevices: () => [], castShow() { }, castCommand() { }, castStop() { }, stremioReady: () => true, startStremio() { },
  googlePage() { throw new Error(PC_ONLY); }, youtubeClientFile() { throw new Error(PC_ONLY); }, youtubeConnect() { throw new Error(PC_ONLY); }, youtubeCancelConnect() { }, findClientFile: () => false, youtubeImport() { throw new Error(PC_ONLY); }, stremioWebLogin() { throw new Error('Sign in with an email and password here, or connect your PC and it comes across by itself.'); },
  async updateCheck() { const r = await nativeFetch('https://api.github.com/repos/qmfosejs/couchside/releases/latest', { headers: { accept: 'application/vnd.github+json', 'user-agent': 'Couchside' }, signal: AbortSignal.timeout(15000) }); if (!r.ok) return null; const j = await r.json(), a = (j.assets || []).find(x => /^Couchside.*\.apk$/i.test(x.name)); return a && newer(j.tag_name, N.version()) && a.browser_download_url.startsWith('https://github.com/qmfosejs/couchside/') ? { version: j.tag_name.replace(/^v/, ''), notes: String(j.body || '').replace(/[*_`#>]/g, '').slice(0, 900), url: a.browser_download_url } : null; },
  async updateInstall() { const u = await api.updateCheck(); if (u) N.openUrl(u.url); },
  // the PC
  pcState: () => pc.saved ? { name: pc.saved.name, here: near() } : null, pcFind(on) { if (on) { found = new Map(); } N.find(!!on); }, pcAsk: (msg, ms) => ask(msg, ms), pcForget: () => forgetPc(),
  async pcPair(at) { at = String(at).trim(); if (!/^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/.test(at)) throw new Error('Type the address shown on the PC, like 192.168.1.20.'); if (!at.includes(':')) at += ':47816'; pairing = true; try { await pc.pair(at, N.about(), code => emit('pair-code', code), () => !pairing); } catch (e) { throw /Could not connect|took too long|away/.test(e.message) ? new Error('That PC did not answer. Check it is on the same Wi-Fi, and that Windows allowed Couchside through the firewall.') : e; } base = null; keepPc(); lastOk = Date.now(); await syncNow(); return { name: pc.saved.name }; },
  pcPairStop() { pairing = false; }, pcSync: () => syncNow(),
};
let pairing = false;
window.couchside = { phone: true, on: f => listeners.push(f), async call(method, ...args) { if (!Object.hasOwn(api, method)) throw new Error('That is only on the PC.'); return structuredClone(await api[method](...args)); } };
(async () => { if (!store.data.addons.length) await shared.addDefault(); shared.autoSync(0); syncNow().catch(() => { if (pc.saved) { N.find(true); setTimeout(() => N.find(false), 15e3); } }); })(); setInterval(() => { if (!away) shared.autoSync(60e3); }, 600e3);
