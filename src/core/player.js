'use strict';
// Turns a chosen stream into something the built-in player can open.
// Stremio's own local service does the torrent and format-conversion work when it is running.
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const SERVER = 'http://127.0.0.1:11470', { clipOf } = require('./checkup');

const json = async (url, opts = {}, timeout = 20000) => {
  const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
};
const serverUp = () => json(SERVER + '/settings', {}, 1500).then(() => true, () => false);

// Stremio's streaming part is its own small program. Running just that plays everything without opening Stremio's window.
let quiet = null, starting = null;
const folders = () => { const local = process.env.LOCALAPPDATA, pf = process.env.ProgramFiles; return [[local, 'Programs/Stremio'], [local, 'Programs/LNV/Stremio-4'], [local, 'Programs/StremioService'], [pf, 'StremioService'], [pf, 'Stremio']].filter(([b]) => b).map(([b, d]) => path.join(b, d)); };
const installed = () => !!folders().find(d => ['stremio-runtime.exe', 'server.js'].every(f => fs.existsSync(path.join(d, f)))) || !!process.env.COUCHSIDE_DATA && !!process.env.COUCHSIDE_FAKE_NET; // the tests have a made-up one
async function startQuietly() {
  if (await serverUp()) return true;
  return starting ||= (async () => {
    const dir = folders().find(d => ['stremio-runtime.exe', 'server.js'].every(f => fs.existsSync(path.join(d, f)))); if (!dir) return false;
    let ended = false; const c = quiet = spawn(path.join(dir, 'stremio-runtime.exe'), [path.join(dir, 'server.js')], { cwd: dir, windowsHide: true, stdio: 'ignore' });
    c.on('error', () => { ended = true; }); c.on('exit', () => { ended = true; if (quiet === c) quiet = null; });
    for (let i = 0; i < 40 && !ended; i++) { await new Promise(r => setTimeout(r, 500)); if (await serverUp()) return true; }
    if (!ended) c.kill(); return false;
  })().finally(() => { starting = null; });
}
const stopQuiet = () => { quiet?.kill(); quiet = null; };

async function torrentUrl(s, episode) {
  const trackers = s.trackers.map(x => /^(tracker|dht):/.test(x) ? x : 'tracker:' + x);
  let idx = s.fileIdx;
  const body = { torrent: { infoHash: s.infoHash }, guessFileIdx: idx === null ? { ...(episode || {}) } : false };
  if (trackers.length) body.peerSearch = { sources: [...new Set(['dht:' + s.infoHash, ...trackers])], min: 40, max: 200 };
  const made = await json(`${SERVER}/${s.infoHash}/create`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, 40000);
  if (idx === null) idx = made.guessedFileIdx;
  if (!Number.isInteger(idx) || idx < 0) throw new Error('No matching file');
  const q = body.peerSearch ? '?' + new URLSearchParams(body.peerSearch.sources.map(x => ['tr', x])) : '';
  return `${SERVER}/${s.infoHash}/${idx}${q}`;
}

async function torrentStats(hash) { // two looks, because the first after a pause can read zero
  let best = null; for (let i = 0; i < 4; i++) { const s = await json(`${SERVER}/${hash}/stats.json`, {}, 4000).catch(() => null); if (s) { const now = { peers: s.unchoked || s.peers || 0, mbps: (s.downloadSpeed || 0) * 8 / 1e6 }; if (!best || now.mbps > best.mbps) best = { ...now, peers: Math.max(now.peers, best?.peers || 0) }; } await new Promise(r => setTimeout(r, 900)); } return best;
}
// One quick look, for while a video loads
const torrentNow = hash => json(`${SERVER}/${hash}/stats.json`, {}, 3000).then(s => s ? { peers: s.peers || s.unchoked || 0, sending: s.unchoked || 0, mbps: (s.downloadSpeed || 0) * 8 / 1e6 } : null, () => null);
// Starts a copy without playing it: opens it, reads what kind of file it is, and fetches the first part so it is already here later
async function warm(s, { episode, bytes, signal, held = () => false }) {
  if (s.kind === 'direct') { const r = await fetch(s.url, { headers: { ...s.headers, range: 'bytes=0-1' }, signal }); r.body?.cancel().catch(() => { }); return { ok: r.ok }; }
  if (s.kind !== 'torrent' || !await startQuietly()) return { ok: false }; const url = await Promise.race([torrentUrl(s, episode), new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('stopped')), { once: true }))]);
  json(`${SERVER}/hlsv2/probe?${new URLSearchParams({ mediaURL: url })}`, {}, 40000).catch(() => { }); // also brings in the end of the file, where the index often is
  const r = await fetch(url, { headers: { range: `bytes=0-${Math.round(bytes) - 1}` }, signal }); if (!r.ok || !r.body) return { ok: false }; const rd = r.body.getReader(); let got = 0;
  while (got < bytes) { while (held() && !signal.aborted) await new Promise(ok => setTimeout(ok, 500)); const { value, done } = await rd.read(); if (done) break; got += value.length; } rd.cancel().catch(() => { }); return { ok: true, got };
}
function proxied(url, headers) {
  const u = new URL(url), q = new URLSearchParams({ d: u.origin });
  for (const [k, v] of Object.entries(headers)) q.append('h', `${k}:${v}`);
  return `${SERVER}/proxy/${q}${u.pathname}${u.search}`;
}

// Live channels often hide a playlist behind an address with no file ending
async function isPlaylist(url, headers) {
  try {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000), r = await fetch(url, { headers: headers || {}, signal: stop.signal });
    try { if (!r.ok) return false; if (/mpegurl/i.test(r.headers.get('content-type') || '')) return true; if (/^(video|audio)\//i.test(r.headers.get('content-type') || '')) return false; const { value } = await r.body.getReader().read(); return Buffer.from(value || []).subarray(0, 32).toString().trimStart().startsWith('#EXTM3U'); }
    finally { clearTimeout(t); stop.abort(); }
  } catch { return false; }
}
// caps: { video: [...codecs], audio: [...codecs], channels }
async function prepare(s, { episode, caps, setHeaders, way = null, link = null, hurry = 0, heard = () => { } }) {
  const began = Date.now(), spent = { link: 0, look: 0 }, hold = hurry && s.kind === 'direct' && !caps.cast ? hurry : 0, SILENT = 'This copy did not answer in time.';
  if (s.kind === 'youtube') return { mode: 'youtube', id: s.ytId };
  const up = await startQuietly(); // never opens the Stremio app itself
  if (s.kind === 'torrent' && !up) return { mode: 'needs-stremio' };
  if (s.kind === 'direct' && !/\.(mp4|mkv|webm|avi|mov|m4v)(\?|$)/i.test(s.url) && (/\.m3u8(\?|$)/i.test(s.url) || await isPlaylist(s.url, s.headers))) {
    if (s.headers) setHeaders(s.url, s.headers, true);
    return { mode: 'hls', url: s.url, converter: up };
  }
  let url = s.kind === 'torrent' ? await torrentUrl(s, episode) : s.url;
  // Links that only point the way are followed once, here. Everything after this opens the file itself
  if (link && s.kind === 'direct' && !s.headers && /^https?:/.test(url)) { const found = await Promise.race([Promise.resolve(link(url)).catch(e => /home network/.test(e?.message) ? Promise.reject(e) : url), ...hold ? [new Promise(ok => setTimeout(ok, hold, null))] : []]); if (!found) throw new Error(SILENT); url = found; spent.link = Date.now() - began; heard(); }
  // Instead of the movie, an add-on can send a short clip with a few words on it. That is never played as if it were the movie
  const notice = kind => { way?.forget?.(s.url); return Object.assign(new Error('Only a notice came instead of the video.'), { clip: kind }); };
  if (way && link && s.kind === 'direct' && !s.headers) { const to = await Promise.race([Promise.resolve(way(s.url)).catch(() => null), new Promise(ok => setTimeout(ok, 1000, null))]), kind = to && clipOf(to); if (kind) throw notice(kind); }
  if (s.headers) { if (up) url = proxied(url, s.headers); else setHeaders(url, s.headers); }
  if (/\.m3u8(\?|$)/i.test(url)) return { mode: 'hls', url, converter: up };
  const media = { url: s.kind === 'torrent' ? url : s.url, headers: s.headers || null }; // the file itself, for its subtitles
  if (!up) return { mode: 'file', url, converter: false, media };

  const look = u => json(`${SERVER}/hlsv2/probe?${new URLSearchParams({ mediaURL: u })}`, {}, 40000).catch(() => null); let late = false, probe = await (hold ? Promise.race([look(url), new Promise(ok => setTimeout(() => { late = true; ok(null); }, Math.max(1000, hold - (Date.now() - began))))]) : look(url));
  if (!probe && !late && !caps.cast && s.kind === 'direct' && !s.headers && url !== s.url) { url = s.url; probe = await (hold ? Promise.race([look(url), new Promise(ok => setTimeout(() => { late = true; ok(null); }, Math.max(1000, hold - (Date.now() - began))))]) : look(url)); }
  spent.look = Date.now() - began - spent.link; if (!probe && late) throw new Error(SILENT); // there are others, so nobody waits longer for a silent one
  if (!probe && caps.cast) { // a TV would only get an error. The file itself instead of the link that leads to it, once; and if that does not open either, this copy is of no use
    if (link) way?.forget?.(s.url); const to = s.kind === 'direct' && !s.headers && way ? await way(s.url).catch(() => null) : null; if (to && to !== url) { url = to; probe = await look(url); } if (!probe) throw new Error('This copy did not open.');
  }
  // Without a name that gives it away: a file of hundreds of megabytes that turns out to last a minute
  if (s.kind === 'direct' && !s.live && (s.bytes || s.size) > 150e6 && probe?.format?.duration > 0 && probe.format.duration < 150) throw notice('fetching');
  // A TV plays fewer kinds of file than this PC, and cannot pick between languages inside one
  const forTv = !caps.cast || !/matroska/.test(probe?.format?.name || '') && probe?.streams?.filter(t => t.track === 'audio').length < 2;
  const inside = (probe?.streams || []).filter(t => ['video', 'audio'].includes(t.track)).map(t => `${t.codec}${t.track === 'audio' ? ' ' + (t.channels || 2) : ''}`).slice(0, 6).join(', ');
  const ok = forTv && probe?.streams && /mp4|matroska|webm/.test(probe.format?.name || '') && probe.streams.every(t =>
    t.track === 'video' ? caps.video.includes(t.codec) : t.track === 'audio' ? caps.audio.includes(t.codec) && (t.channels || 2) <= caps.channels : true);
  if (ok) return { mode: 'file', url, converter: true, media, spent, inside };
  const q = new URLSearchParams({ mediaURL: url });
  for (const c of caps.video) q.append('videoCodecs', c);
  for (const c of caps.audio) q.append('audioCodecs', c);
  q.set('maxAudioChannels', caps.channels);
  return { mode: 'hls', converting: true, url: `${SERVER}/hlsv2/${crypto.randomUUID().replace(/-/g, '')}/master.m3u8?${q}`, converter: true, media, spent, inside };
}

function toVtt(text) {
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (text.startsWith('WEBVTT')) return text;
  if (/^\[(Script Info|V4\+? Styles|Events)\]/im.test(text.slice(0, 4000))) { // the ASS kind, as anime has it
    const { assText } = require('./inside'), at = t => { const [h, m, s] = t.trim().split(':').map(Number); return h * 3600 + m * 60 + s; }, p = (n, w) => String(n).padStart(w, '0'), show = t => `${p(Math.floor(t / 3600), 2)}:${p(Math.floor(t / 60) % 60, 2)}:${p((t % 60).toFixed(3), 6)}`, out = [];
    for (const l of text.split('\n')) { const m = /^Dialogue:\s*([^,]*),([^,]*),([^,]*),(.*)$/.exec(l), x = m && assText(`0,${m[1]},${m[4]}`), a = m && at(m[2]), b = m && at(m[3]); if (x && b > a) out.push([a, `${show(a)} --> ${show(b)}\n${x.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n+/g, '\n')}\n`]); } return 'WEBVTT\n\n' + out.sort((x, y) => x[0] - y[0]).map(x => x[1]).join('\n');
  }
  return 'WEBVTT\n\n' + text.replace(/(\d+:\d{2}:\d{2}),(\d{3})/g, '$1.$2').replace(/\{\\[^}]*\}/g, '');
}

module.exports = { installed, warm, torrentStats, torrentNow, startQuietly, stopQuiet, prepare, serverUp, toVtt, SERVER };
