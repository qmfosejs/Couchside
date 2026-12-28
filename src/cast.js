'use strict';
const { only } = require('./core/sounds');
// Plays shows and movies on a TV with Google Cast. Finds TVs on the home network, talks to them directly,
// and hands them the video through a small server that only runs while casting.
const tls = require('tls'), http = require('http'), crypto = require('crypto'), path = require('path');
const { Readable } = require('stream');
const APP = 'CC1AD845'; // Google's own media receiver
const NS = { conn: 'urn:x-cast:com.google.cast.tp.connection', beat: 'urn:x-cast:com.google.cast.tp.heartbeat', recv: 'urn:x-cast:com.google.cast.receiver', media: 'urn:x-cast:com.google.cast.media' };

// ---- finding TVs ----
// Three ways, because home networks differ: asking on every network connection this PC has (Windows often
// picks the wrong one by itself), asking so the answer comes straight back past the firewall, and, if
// nothing answers, knocking on each address on the home network the way a Cast TV expects.
const dgram = require('dgram'), os = require('os'), net = require('net');
const devices = new Map(), records = new Map(); let socks = null, shared = null, idle = null, started = 0, swept = 0;
const TYPE = '_googlecast._tcp.local';
const networks = () => Object.entries(os.networkInterfaces()).flatMap(([name, l]) => l.map(i => ({ ...i, name }))).filter(i => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'));
function heard(r, from) {
  for (const a of [...(r.answers || []), ...(r.additionals || [])]) if (['SRV', 'TXT', 'A', 'PTR'].includes(a.type)) records.set(`${a.type} ${a.name}`.toLowerCase(), a);
  const names = new Set([...(r.answers || []), ...(r.additionals || [])].flatMap(a => a.type === 'PTR' && a.name.toLowerCase() === TYPE ? [a.data] : a.type === 'SRV' && a.name.toLowerCase().endsWith(TYPE) ? [a.name] : [])), ask = [];
  for (const name of names) {
    const srv = records.get(`srv ${name}`.toLowerCase()), t = records.get(`txt ${name}`.toLowerCase()); if (!srv || !t) { ask.push({ name, type: 'SRV' }, { name, type: 'TXT' }); continue; }
    const txt = Object.fromEntries([].concat(t.data || []).map(b => { const [k, ...v] = b.toString().split('='); return [k, v.join('=')]; })), ip = records.get(`a ${srv.data.target}`.toLowerCase())?.data || from;
    if (!ip || txt.ca && !(Number(txt.ca) & 1)) continue; // the first bit says it has a screen
    devices.set(txt.id || name, { id: txt.id || name, name: txt.fn || 'TV', model: txt.md || '', host: ip, port: srv.data.port, seen: Date.now() });
  }
  if (ask.length) send(ask);
}
function send(questions) {
  const { packet } = require(path.join(__dirname, '../vendor/mdns.js')), msg = packet.encode({ type: 'query', questions });
  for (const s of socks || []) try { s.send(msg, 5353, '224.0.0.251', () => { }); } catch { /* that connection went away */ }
  try { shared?.query({ questions }); } catch { /* no network */ }
}
function scan() {
  clearTimeout(idle); idle = setTimeout(() => { for (const s of socks || []) try { s.close(); } catch { /* closed */ } socks = null; shared?.destroy(); shared = null; }, 30e3);
  if (!socks) {
    started = Date.now(); const mdns = require(path.join(__dirname, '../vendor/mdns.js')); socks = [];
    for (const n of networks()) { const s = dgram.createSocket({ type: 'udp4', reuseAddr: true }); s.on('error', () => { }); s.on('message', (m, from) => { try { heard(mdns.packet.decode(m), from.address); } catch { /* not for us */ } }); s.bind(0, n.address, () => { try { s.setMulticastInterface(n.address); s.setMulticastTTL(255); socks?.push(s); send([{ name: TYPE, type: 'PTR' }]); } catch { /* no multicast here */ } }); }
    try { shared = mdns(); shared.on('error', () => { }); shared.on('warning', () => { }); shared.on('response', (r, from) => heard(r, from?.address)); } catch { shared = null; }
  }
  send([{ name: TYPE, type: 'PTR' }]);
  if (!list().length && Date.now() - started > 3500 && Date.now() - swept > 60e3) { swept = Date.now(); sweep().catch(() => { }); }
  return list();
}
const knock = (host, port, ms) => new Promise(ok => { const s = net.connect({ host, port }), end = v => { s.destroy(); ok(v); }; s.setTimeout(ms, () => end(false)); s.on('connect', () => end(true)); s.on('error', () => end(false)); });
async function identify(host, port = 8009) {
  let info = {}; try { info = await (await fetch(`http://${host}:8008/setup/eureka_info?params=name,device_info`, { signal: AbortSignal.timeout(2500) })).json(); } catch { /* newer TVs keep this private */ }
  const id = info.device_info?.ssdp_udn?.replace(/-/g, '') || info.ssdp_udn?.replace(/-/g, '') || `at-${host}`; if (info.device_info?.capabilities?.display_supported === false) return null;
  if (![...devices.values()].some(d => d.host === host)) devices.set(id, { id, name: info.name || `TV at ${host}`, model: info.device_info?.model_name || info.model_name || '', host, port, seen: Date.now() }); return id;
}
async function sweep() {
  const hosts = networks().filter(n => /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(n.address) && !/vethernet|virtual|vmware|docker|wsl|tailscale|zerotier|vpn|tun|tap/i.test(n.name)).slice(0, 2).flatMap(n => { const b = n.address.split('.').slice(0, 3).join('.'); return Array.from({ length: 254 }, (_, i) => `${b}.${i + 1}`).filter(h => h !== n.address); });
  await Promise.all(Array.from({ length: 48 }, async () => { for (let h; (h = hosts.shift());) if (await knock(h, 8009, 900)) await identify(h); }));
}
// Someone typed the TV's address
async function byAddress(text) {
  const m = /^\s*(\d{1,3}(?:\.\d{1,3}){3})(?::(\d+))?\s*$/.exec(text || ''); if (!m || m[1].split('.').some(x => x > 255)) throw new Error('Type the address as four numbers, like 192.168.1.25.');
  if (!await knock(m[1], Number(m[2]) || 8009, 5000)) throw new Error('Nothing at that address answers to Google Cast. Check the number, and that the TV is on.'); await identify(m[1], Number(m[2]) || 8009); return [...devices.values()].find(d => d.host === m[1])?.id || null;
}
const list = () => [...devices.values()].filter(d => Date.now() - d.seen < 10 * 60e3).sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name, model }) => ({ id, name, model }));
const sharp = d => /ultra|google tv|streamer|shield|bravia|4k|uhd|android/i.test(d.model); // can show 4K and newer formats

// ---- the Cast message format: six small protobuf fields ----
const varint = n => { const o = []; do { o.push(n > 127 ? n & 127 | 128 : n); n >>>= 7; } while (n); return Buffer.from(o); };
function pack(src, dst, ns, data) {
  const str = (f, s) => { const b = Buffer.from(s); return Buffer.concat([Buffer.from([f << 3 | 2]), varint(b.length), b]); };
  const body = Buffer.concat([Buffer.from([8, 0]), str(2, src), str(3, dst), str(4, ns), Buffer.from([40, 0]), str(6, JSON.stringify(data))]), len = Buffer.alloc(4); len.writeUInt32BE(body.length); return Buffer.concat([len, body]);
}
function unpack(b) {
  const out = {}; let i = 0; const num = () => { let n = 0, s = 0, c; do { c = b[i++]; n |= (c & 127) << s; s += 7; } while (c & 128 && i < b.length); return n >>> 0; };
  while (i < b.length) { const key = num(), f = key >> 3; if ((key & 7) === 0) out[f] = num(); else if ((key & 7) === 2) { const n = num(); out[f] = b.subarray(i, i + n).toString(); i += n; } else break; }
  return { from: out[2], ns: out[4], data: (() => { try { return JSON.parse(out[6]); } catch { return {}; } })() };
}

class Session {
  constructor(device, onStatus, onGone) { Object.assign(this, { device, onStatus, onGone }); this.n = 0; this.waiting = new Map(); this.buf = Buffer.alloc(0); this.closed = false; }
  open() {
    return new Promise((ok, no) => {
      // A Cast device proves who it is with a certificate it made itself, so there is no public one to check
      const s = this.sock = tls.connect({ host: this.device.host, port: this.device.port, rejectUnauthorized: false }), t = setTimeout(() => { s.destroy(); no(new Error(`${this.device.name} did not answer. Make sure it is on and on the same Wi-Fi.`)); }, 8000);
      s.on('error', () => { clearTimeout(t); no(new Error(`${this.device.name} could not be reached. Make sure it is on and on the same Wi-Fi.`)); }); s.on('close', () => this.gone()); s.on('data', d => this.read(d));
      s.on('secureConnect', async () => {
        clearTimeout(t); this.lan = s.localAddress.replace(/^::ffff:/, ''); this.send('receiver-0', NS.conn, { type: 'CONNECT' }); this.beat = setInterval(() => { if (Date.now() - this.heard > 20e3) return s.destroy(); this.send('receiver-0', NS.beat, { type: 'PING' }); }, 5000); this.heard = Date.now();
        try { const r = await this.ask('receiver-0', NS.recv, { type: 'LAUNCH', appId: APP }, 20e3), app = r.status?.applications?.find(a => a.appId === APP); if (!app) throw new Error(`${this.device.name} would not start playing.`); this.app = app; this.volume = r.status.volume?.level; this.send(app.transportId, NS.conn, { type: 'CONNECT' }); ok(this); } catch (e) { this.close(); no(e); }
      });
    });
  }
  send(to, ns, data) { if (!this.closed && this.sock.writable) this.sock.write(pack('sender-couchside', to, ns, data)); }
  ask(to, ns, data, ms = 12e3) { const id = ++this.n; return new Promise((ok, no) => { const t = setTimeout(() => { this.waiting.delete(id); no(new Error('The TV stopped answering.')); }, ms); this.waiting.set(id, m => { clearTimeout(t); /FAILED|INVALID|CANCELLED|LAUNCH_ERROR/.test(m.type) ? no(new Error(m.type)) : ok(m); }); this.send(to, ns, { ...data, requestId: id }); }); }
  read(d) {
    this.heard = Date.now(); this.buf = Buffer.concat([this.buf, d]);
    while (this.buf.length >= 4) { const n = this.buf.readUInt32BE(0); if (n > 1 << 20) return this.sock.destroy(); if (this.buf.length < 4 + n) return; const m = unpack(this.buf.subarray(4, 4 + n)); this.buf = this.buf.subarray(4 + n); this.got(m); }
  }
  got({ from, ns, data }) {
    if (ns === NS.beat) { if (data.type === 'PING') this.send(from, NS.beat, { type: 'PONG' }); return; }
    if (ns === NS.conn && data.type === 'CLOSE' && this.app && from === this.app.transportId) return this.close();
    if (data.type === 'RECEIVER_STATUS') { this.volume = data.status?.volume?.level ?? this.volume; if (this.app && data.status && !data.status.applications?.some(a => a.sessionId === this.app.sessionId)) return this.close(); } // someone else is using the TV now
    if (data.type === 'MEDIA_STATUS' && data.status?.[0]) { const s = data.status[0]; this.media = { ...this.media, ...s, media: s.media || this.media?.media }; this.at = Date.now(); this.onStatus(this.state()); }
    const w = this.waiting.get(data.requestId); if (w && data.requestId) { this.waiting.delete(data.requestId); w(data); }
  }
  state() { const m = this.media || {}, going = m.playerState === 'PLAYING'; return { device: this.device.name, state: m.playerState || 'IDLE', why: m.idleReason || null, time: (m.currentTime || 0) + (going ? (Date.now() - this.at) / 1000 : 0), duration: Math.max(0, m.media?.duration || 0), volume: this.volume ?? 1 }; }
  async load(media, time, tracks) { this.media = null; const r = await this.ask(this.app.transportId, NS.media, { type: 'LOAD', sessionId: this.app.sessionId, media, autoplay: true, currentTime: time || 0, ...(tracks && { activeTrackIds: tracks }) }, 45e3); if (!r.status?.[0] || r.type !== 'MEDIA_STATUS') throw new Error('LOAD_FAILED'); return r.status[0]; }
  control(type, more) { if (!this.media?.mediaSessionId) return Promise.resolve(); return this.ask(this.app.transportId, NS.media, { type, mediaSessionId: this.media.mediaSessionId, ...more }).catch(() => { }); }
  refresh() { if (this.app) this.send(this.app.transportId, NS.media, { type: 'GET_STATUS', requestId: ++this.n }); }
  setVolume(level) { return this.ask('receiver-0', NS.recv, { type: 'SET_VOLUME', volume: { level } }).catch(() => { }); }
  async stop() { if (this.app && !this.closed) await this.ask('receiver-0', NS.recv, { type: 'STOP', sessionId: this.app.sessionId }, 2000).catch(() => { }); this.close(); }
  close() { this.gone(); this.sock?.destroy(); }
  gone() { if (this.closed) return; this.closed = true; clearInterval(this.beat); for (const w of this.waiting.values()) w({ type: 'INVALID' }); this.waiting.clear(); this.onGone(); }
}

// ---- handing over the video ----
// The TV cannot see this PC's own addresses or send special headers, so everything goes through here.
// The address holds a long random key, and playlists are rewritten so their pieces come this way too.
class Door {
  constructor() { this.key = crypto.randomBytes(18).toString('base64url'); this.texts = new Map(); this.headers = {}; }
  open(host, shown = host) { return new Promise((ok, no) => { this.server = http.createServer((q, r) => this.serve(q, r).catch(() => { r.headersSent ? r.destroy() : r.writeHead(502).end(); })); this.server.on('error', no); this.server.listen(0, host, () => { this.base = `http://${shown}:${this.server.address().port}/${this.key}`; ok(this); }); }); }
  link(url) { return `${this.base}/u/${Buffer.from(url).toString('base64url')}${/\.(m3u8|mp4|webm|ts|m4s|aac|vtt)(\?|$)/i.exec(url)?.[0].replace(/\?$/, '') || ''}`; }
  text(body) { const id = crypto.randomBytes(6).toString('hex'); this.texts.set(id, body); return `${this.base}/t/${id}.vtt`; }
  async serve(q, r) {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': '*' }, [, key, kind, rest = ''] = q.url.split('/');
    if (key !== this.key) return r.writeHead(404).end(); if (q.method === 'OPTIONS') return r.writeHead(204, cors).end();
    if (kind === 't') { const b = this.texts.get(rest.split('.')[0]); return b ? r.writeHead(200, { ...cors, 'content-type': 'text/vtt; charset=utf-8' }).end(b) : r.writeHead(404).end(); }
    const url = Buffer.from(rest.split('.')[0], 'base64url').toString(); if (!/^https?:\/\//.test(url)) return r.writeHead(400).end();
    const stop = new AbortController(); r.on('close', () => stop.abort());
    const a = await fetch(url, { headers: { ...this.headers, ...(q.headers.range && { range: q.headers.range }) }, signal: stop.signal }), type = a.headers.get('content-type') || '';
    if (/mpegurl/i.test(type) || /\.m3u8(\?|$)/i.test(url)) { const body = this.rewrite(await a.text(), a.url || url); return r.writeHead(a.status, { ...cors, 'content-type': 'application/x-mpegurl', 'cache-control': 'no-store' }).end(body); }
    const h = { ...cors, 'content-type': type || 'video/mp4' }; for (const n of ['content-length', 'content-range', 'accept-ranges']) if (a.headers.get(n)) h[n] = a.headers.get(n);
    r.writeHead(a.status, h); if (q.method === 'HEAD' || !a.body) return r.end(); Readable.fromWeb(a.body).on('error', () => r.destroy()).pipe(r);
  }
  rewrite(text, from) { if (this.sound) text = only(text, this.sound); const go = u => { try { return this.link(new URL(u, from).href); } catch { return u; } }; return text.split(/\r?\n/).map(l => l.startsWith('#') ? l.replace(/URI="([^"]+)"/g, (_m, u) => /^data:/.test(u) ? _m : `URI="${go(u)}"`) : l.trim() ? go(l.trim()) : l).join('\n'); }
  close() { this.server?.close(); this.server?.closeAllConnections?.(); }
}
const two = l => ({ eng: 'en', jpn: 'ja', spa: 'es', fre: 'fr', fra: 'fr', ger: 'de', deu: 'de', kor: 'ko', ita: 'it', por: 'pt', chi: 'zh', zho: 'zh', hin: 'hi' }[String(l || '').toLowerCase()] || String(l || '').toLowerCase().slice(0, 2));

class Caster {
  constructor(emit) { this.emit = emit; this.session = null; this.door = null; }
  get device() { return this.session?.device || null; }
  async connect(id) {
    if (this.session?.device.id === id) return; await this.stop(); const d = devices.get(id); if (!d) throw new Error('That TV is no longer on the network.');
    let s; s = new Session(d, st => { if (this.session === s) this.emit(st); }, () => { if (this.session === s) { this.end(); this.emit({ gone: true }); } });
    await s.open(); this.session = s; this.door = await new Door().open(s.lan); this.poll = setInterval(() => s.refresh(), 5000);
  }
  caps() { const s = sharp(this.device); return { video: s ? ['h264', 'vp8', 'vp9', 'h265', 'hevc'] : ['h264', 'vp8'], audio: ['aac', 'mp3', 'opus', 'vorbis', 'flac'], channels: 2, cast: true }; }
  // The playlist as it is, to see which languages it offers
  async peek(out, headers) { try { const r = await fetch(out.url, { headers: headers || {}, signal: AbortSignal.timeout(30e3) }); return r.ok ? await r.text() : ''; } catch { return ''; } }
  // out: what the player module prepared; info: { title, line, poster, time, vtt, lang, live }
  async play(out, headers, info) {
    const { session: s, door } = this; door.headers = headers || {}; door.texts.clear(); door.sound = info.sound || null; const media = { contentId: door.link(out.url), streamType: info.live ? 'LIVE' : 'BUFFERED', contentType: 'video/mp4', metadata: { metadataType: 0, title: info.title, subtitle: info.line || undefined, images: /^https:/.test(info.poster || '') ? [{ url: info.poster }] : [] } };
    if (out.mode === 'hls') {
      media.contentType = 'application/x-mpegurl'; let text = await (await fetch(out.url, { headers: door.headers, signal: AbortSignal.timeout(30e3) })).text(), child = text.split(/\r?\n/).find(l => l.trim() && !l.startsWith('#'));
      if (child && /#EXT-X-STREAM-INF/.test(text)) text = await (await fetch(new URL(child.trim(), out.url), { headers: door.headers, signal: AbortSignal.timeout(30e3) })).text();
      if (/#EXT-X-MAP/.test(text)) { media.hlsSegmentFormat = 'fmp4'; media.hlsVideoSegmentFormat = 'fmp4'; }
    } else if (/\.webm(\?|$)/i.test(out.url)) media.contentType = 'video/webm';
    if (info.vtt) { media.tracks = [{ trackId: 9001, type: 'TEXT', subtype: 'SUBTITLES', name: 'English', language: 'en', trackContentId: door.text(info.vtt), trackContentType: 'text/vtt' }]; media.textTrackStyle = { backgroundColor: '#00000099', foregroundColor: '#FFFFFFFF', edgeType: 'NONE', fontScale: 1.05 }; }
    const st = await s.load(media, info.live ? undefined : info.time, info.vtt ? [9001] : null), all = st.media?.tracks || [], sound = all.filter(t => t.type === 'AUDIO'), want = info.lang && sound.length > 1 && sound.find(t => two(t.language) === info.lang);
    if (want) await s.control('EDIT_TRACKS_INFO', { activeTrackIds: [want.trackId, ...(info.vtt ? [9001] : [])] });
    return s.state();
  }
  command(what, v) { const s = this.session; if (!s) return; if (what === 'play') return s.control('PLAY'); if (what === 'pause') return s.control('PAUSE'); if (what === 'seek') return s.control('SEEK', { currentTime: Number(v) || 0 }); if (what === 'volume') return s.setVolume(Math.min(1, Math.max(0, Number(v)))); }
  end() { clearInterval(this.poll); this.door?.close(); this.door = null; this.session = null; }
  async stop() { const s = this.session; if (!s) return; this.end(); await s.stop(); }
}
module.exports = { scan, byAddress, sharp, Caster, pack, unpack, Door, devices };
