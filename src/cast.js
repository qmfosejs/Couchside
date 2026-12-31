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
const devices = new Map(), records = new Map(), places = new Map(); let socks = null, shared = null, idle = null, started = 0, swept = 0, looking = null, on = '';
const TYPE = '_googlecast._tcp.local';
const networks = () => Object.entries(os.networkInterfaces()).flatMap(([name, l]) => l.map(i => ({ ...i, name }))).filter(i => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'));
// Which of the PC's connections lead into the home, the likely ones first. A VPN or a program's own little network does not
const VPN = /vpn|tun\b|tunnel|tap\b|tap-|wireguard|wintun|nordlynx|mullvad|proton|tailscale|zerotier|hamachi|warp|expressvpn|surfshark|anyconnect/i, INNER = /wsl|default switch|docker/i, GUEST = /vethernet|virtual|vmware|vbox|hyper-v|^192\.168\.56\./i;
const home = (all = networks()) => all.filter(n => /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(n.address) && n.netmask !== '255.255.255.255' && !VPN.test(n.name) && !INNER.test(n.name)).map(n => ({ n, r: (GUEST.test(n.name) || GUEST.test(n.address) ? 2 : 0) + (/wi-?fi|wlan|wireless|ethernet|^en|^eth|^wl/i.test(n.name) ? 0 : 1) })).sort((a, b) => a.r - b.r).map(x => x.n).slice(0, 4);
// The addresses near this PC: its own block first, then the blocks next to it when the home network is larger, as with some mesh Wi-Fi
function near(n) {
  const num = a => a.split('.').reduce((x, y) => x * 256 + Number(y), 0), ip = num(n.address), size = 2 ** 32 - num(n.netmask || '255.255.255.0'), low = Math.floor(ip / size) * size, own = Math.floor(ip / 256) * 256;
  const blocks = [0, 1, -1, 2, -2, 3, -3].map(d => own + d * 256).filter(b => b === own || b >= low && b < low + size).slice(0, 4), text = x => [x >>> 24, x >>> 16 & 255, x >>> 8 & 255, x & 255].join('.');
  return blocks.map(b => Array.from({ length: 254 }, (_, i) => text((b + i + 1) >>> 0)).filter(h => h !== n.address));
}
function heard(r, from) {
  for (const a of [...(r.answers || []), ...(r.additionals || [])]) if (['SRV', 'TXT', 'A', 'PTR'].includes(a.type)) records.set(`${a.type} ${a.name}`.toLowerCase(), a);
  // A TV can have more than one address: cable and Wi-Fi, or a little network of its own that this PC cannot get to. All of them are kept, and the one that answers is used
  for (const a of [...(r.answers || []), ...(r.additionals || [])]) if (a.type === 'A' && a.data) { const k = a.name.toLowerCase(); if (!places.has(k)) places.set(k, new Map()); places.get(k).set(a.data, Date.now()); }
  const names = new Set([...(r.answers || []), ...(r.additionals || [])].flatMap(a => a.type === 'PTR' && a.name.toLowerCase() === TYPE ? [a.data] : a.type === 'SRV' && a.name.toLowerCase().endsWith(TYPE) ? [a.name] : [])), ask = [];
  for (const name of names) {
    const srv = records.get(`srv ${name}`.toLowerCase()), t = records.get(`txt ${name}`.toLowerCase()); if (!srv || !t) { ask.push({ name, type: 'SRV' }, { name, type: 'TXT' }); continue; }
    const txt = Object.fromEntries([].concat(t.data || []).map(b => { const [k, ...v] = b.toString().split('='); return [k, v.join('=')]; })), known = [...places.get(String(srv.data.target).toLowerCase()) || []].filter(x => Date.now() - x[1] < 10 * 60e3).sort((x, y) => y[1] - x[1]).map(x => x[0]), hosts = [...new Set([...known.filter(x => x === from), ...known, from].filter(Boolean))], ip = hosts[0];
    if (!ip || txt.ca && !(Number(txt.ca) & 1)) continue; // the first bit says it has a screen
    devices.set(txt.id || name, { id: txt.id || name, name: txt.fn || 'TV', model: txt.md || '', host: ip, hosts, port: srv.data.port, seen: Date.now() });
  }
  if (ask.length) send(ask);
}
function send(questions) {
  const { packet } = require(path.join(__dirname, '../vendor/mdns.js')), msg = packet.encode({ type: 'query', questions });
  for (const s of socks || []) try { s.send(msg, 5353, '224.0.0.251', () => { }); } catch { /* that connection went away */ }
  try { shared?.query({ questions }); } catch { /* no network */ }
}
const quiet = () => { for (const s of socks || []) try { s.close(); } catch { /* closed */ } socks = null; shared?.destroy(); shared = null; };
function scan() {
  clearTimeout(idle); idle = setTimeout(quiet, 30e3);
  const now = networks().map(n => n.address).join(); if (socks && now !== on) { quiet(); swept = 0; } // Wi-Fi came back, or a VPN was turned off
  if (!socks) {
    on = now; started = Date.now(); const mdns = require(path.join(__dirname, '../vendor/mdns.js')); socks = [];
    for (const n of networks()) { const s = dgram.createSocket({ type: 'udp4', reuseAddr: true }); s.on('error', () => { }); s.on('message', (m, from) => { try { heard(mdns.packet.decode(m), from.address); } catch { /* not for us */ } }); s.bind(0, n.address, () => { try { s.setMulticastInterface(n.address); s.setMulticastTTL(255); socks?.push(s); send([{ name: TYPE, type: 'PTR' }]); } catch { /* no multicast here */ } }); }
    try { shared = mdns(); shared.on('error', () => { }); shared.on('warning', () => { }); shared.on('response', (r, from) => heard(r, from?.address)); } catch { shared = null; }
  }
  send([{ name: TYPE, type: 'PTR' }]);
  if (!list().length && Date.now() - started > 2000 && Date.now() - swept > 60e3) sweep();
  return list();
}
// What the TV window shows: the TVs, or once every way was tried, what is in the way
function search(again) {
  if (again && !looking) { swept = 0; started = Math.min(started, Date.now() - 2500); } const tvs = scan(), h = home()[0];
  return { tvs, done: !!swept && !looking, others: [...others.values()].map(o => o.name), vpn: networks().find(n => VPN.test(n.name))?.name || null, me: h?.address || null, start: h ? h.address.split('.').slice(0, h.netmask === '255.255.255.0' ? 3 : 2).join('.') : null };
}
const knock = (host, port, ms) => new Promise(ok => { const s = net.connect({ host, port }), end = v => { s.destroy(); ok(v); }; s.setTimeout(ms, () => end(false)); s.on('connect', () => end(true)); s.on('error', () => end(false)); });
// Every way there is to a TV, tried side by side: each of its addresses, over the connection Windows picks and over the one that shares its network, which a VPN can hide.
// A TV that is waking up gets more time, and is asked where it is once more. → { host, localAddress } or null
const num = a => a.split('.').reduce((x, y) => x * 256 + Number(y), 0), beside = (host, n) => { const size = 2 ** 32 - num(n.netmask || '255.255.255.0'); return Math.floor(num(host) / size) === Math.floor(num(n.address) / size); };
const ways = (d, all = networks()) => [...new Set([d.host, ...d.hosts || []].filter(Boolean))].flatMap(host => [{ host }, ...(net.isIPv4(host) ? all.filter(n => beside(host, n)) : []).map(n => ({ host, localAddress: n.address }))]);
const attempt = (way, port, ms) => new Promise((ok, no) => { const s = net.connect({ ...way, port }), end = good => { s.destroy(); good ? ok(way) : no(new Error('closed')); }; s.setTimeout(ms, () => end(false)); s.on('connect', () => end(true)); s.on('error', () => end(false)); });
async function reach(id, dev, { rounds = 3, ms = 3500, rest = 1200, all } = {}) {
  for (let i = 0; i < rounds; i++) {
    if (i) { try { scan(); } catch { /* no network */ } await new Promise(ok => setTimeout(ok, rest)); }
    const d = devices.get(id) || dev, l = ways(d, all), way = await Promise.any(l.map(w => attempt(w, d.port, ms))).catch(() => null);
    diary.note('looked for the way to the TV', { round: i + 1, ways: l.length, addresses: new Set(l.map(w => w.host)).size, found: !!way, bound: !!way?.localAddress }); if (way) return { ...way, port: d.port };
  }
  return null;
}
// Says what is most likely in the way
const lost = (name, all = networks()) => { const vpn = all.find(n => VPN.test(n.name)); return `Couchside found ${name}, but this PC could not connect to it. ${vpn ? `A VPN may be in the way (${vpn.name}). Turn it off, then try again.` : 'Make sure the TV is on, or restart it, and try again. If that does not help, a guest Wi-Fi or a security program may be keeping the two apart.'}`; };
async function identify(host, port = 8009) {
  let info = {}; try { info = await (await fetch(`http://${host}:8008/setup/eureka_info?params=name,device_info`, { signal: AbortSignal.timeout(2500) })).json(); } catch { /* newer TVs keep this private */ }
  const id = info.device_info?.ssdp_udn?.replace(/-/g, '') || info.ssdp_udn?.replace(/-/g, '') || `at-${host}`; if (info.device_info?.capabilities?.display_supported === false) return null;
  if (![...devices.values()].some(d => d.host === host)) devices.set(id, { id, name: info.name || `TV at ${host}`, model: info.device_info?.model_name || info.model_name || '', host, port, seen: Date.now() }); return id;
}
async function each(hosts, ms) { hosts = [...hosts]; await Promise.all(Array.from({ length: 64 }, async () => { for (let h; (h = hosts.shift());) if (await knock(h, 8009, ms)) await identify(h); })); }
function sweep() {
  swept = Date.now(); others.clear();
  return looking ||= (async () => {
    const blocks = home().map(near), first = blocks.flatMap(b => b[0]), more = blocks.flatMap(b => b.slice(1)).flat();
    await Promise.all([each(first, 900), ...home().map(n => neighbors(n.address))]); if (list().length) return;
    await each(blocks.slice(0, 2).flatMap(b => b[0]), 2800); if (list().length) return; // a TV that dozes, or weak Wi-Fi, misses the first knock
    await each(more, 900);
  })().catch(() => { }).finally(() => { looking = null; });
}
// Other TVs say who they are in another way. It finds Google Cast TVs whose first answer got lost, and tells a Roku or Samsung apart from nothing at all
const others = new Map(), BRANDS = /roku|samsung|\blg\b|lg electronics|webos|amazon|fire ?tv|vizio|hisense|panasonic|philips|sony|tcl|toshiba|sharp|apple tv/i;
const page = url => new Promise(ok => { const r = http.get(url, { timeout: 2500 }, s => { let t = ''; s.setEncoding('utf8'); s.on('data', d => { t += d; if (t.length > 1e5) r.destroy(); }); s.on('end', () => ok(t)); s.on('error', () => ok('')); }); r.on('error', () => ok('')); r.on('timeout', () => r.destroy()); });
function neighbors(local, { port = 1900, group = '239.255.255.250', ms = 3500 } = {}) {
  return new Promise(ok => {
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true }), seen = new Set(), jobs = [], end = () => { try { s.close(); } catch { /* closed */ } Promise.all(jobs).then(ok, ok); }, t = setTimeout(end, ms);
    s.on('error', () => { clearTimeout(t); end(); });
    s.on('message', (m, from) => { let u; try { u = new URL(/^location:\s*(http:\/\/\S+)/im.exec(m.toString())[1]); } catch { return; } if (u.hostname !== from.address || seen.has(u.href) || seen.size > 40) return; seen.add(u.href); jobs.push(meet(u.href, from.address)); }); // everyone speaks only for themselves
    const ask = () => { for (const st of ['urn:dial-multiscreen-org:service:dial:1', 'urn:schemas-upnp-org:device:MediaRenderer:1', 'roku:ecp']) try { s.send(`M-SEARCH * HTTP/1.1\r\nHOST: ${group}:${port}\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ${st}\r\n\r\n`, port, group, () => { }); } catch { /* closed */ } };
    s.bind(0, local, () => { try { s.setMulticastInterface(local); } catch { /* the usual one */ } ask(); setTimeout(ask, 900); });
  });
}
async function meet(url, host) {
  if (await knock(host, 8009, 2800)) return identify(host);
  const x = await page(url), get = k => (new RegExp(`<${k}>([^<]{1,80})<`, 'i').exec(x)?.[1] || '').replace(/&amp;/g, '&').replace(/&(quot|apos|lt|gt|#\d+);/g, '').trim(), name = get('friendlyName'), by = `${get('manufacturer')} ${get('modelName')} ${name}`;
  if (BRANDS.test(by)) others.set(host, { name: (name || get('manufacturer')).slice(0, 60) });
}
// Someone typed the TV's address
async function byAddress(text) {
  const m = /^\s*(\d{1,3}(?:\.\d{1,3}){3})(?::(\d+))?\s*$/.exec(text || ''); if (!m || m[1].split('.').some(x => x > 255)) throw new Error('Type the address as four numbers, like 192.168.1.25.');
  if (!await knock(m[1], Number(m[2]) || 8009, 5000)) throw new Error('Nothing at that address answers to Google Cast. Check the number, and that the TV is on.'); if (!await identify(m[1], Number(m[2]) || 8009)) throw new Error('That is a speaker or display without video. Try the address of the TV.'); const d = [...devices.values()].find(d => d.host === m[1]); if (!d) throw new Error('The TV answered, but did not say who it is. Try again.'); d.seen = Date.now(); return d.id;
}
const list = () => [...devices.values()].filter(d => Date.now() - d.seen < 10 * 60e3).sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name, model }) => ({ id, name, model }));
// Can show 4K and the newer formats, as they are. Only the older sticks, smart displays and speakers cannot, and a device that does not say what it is counts as one.
// Every TV with Google Cast inside it can, whatever its maker calls it. One that turns out not to gets the converted video instead (see castLoad)
const OLD = /^(google )?chromecast( hd| audio)?$|\b(hub|home|mini|speaker|soundbar|display|clock)\b/i, dull = new Map(), sharp = d => !!d?.model?.trim() && !OLD.test(d.model.trim()) && !(dull.get(d.id) > 1);
// Copies that are second choice for a TV: subtitles burned into the picture, and what many TVs cannot show: AV1, and Dolby Vision without ordinary HDR beside it. HEVC is what nearly every 4K TV plays
const rare = s => { const t = `${s.file || ''} ${s.about || ''}`.replace(/[._]/g, ' '); return !!s.burned || /\bav1\b/i.test(t) || /\b(dv|dovi|dolby ?vision)\b/i.test(t) && !/\bhdr(10)?(\+|p|plus)?\b/i.test(t); };
const refused = d => { dull.set(d.id, (dull.get(d.id) || 0) + 1); }; // the converted video played where the video as it is did not. Twice: not tried again until Couchside starts anew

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
  constructor(device, onStatus, onGone, appId = APP) { Object.assign(this, { device, onStatus, onGone, appId }); this.n = 0; this.waiting = new Map(); this.buf = Buffer.alloc(0); this.closed = false; }
  open() {
    return reach(this.device.id, this.device).then(way => new Promise((ok, no) => {
      if (!way) return no(new Error(lost(this.device.name)));
      // A Cast device proves who it is with a certificate it made itself, so there is no public one to check
      const s = this.sock = tls.connect({ ...way, rejectUnauthorized: false }), t = setTimeout(() => { s.destroy(); no(new Error(`${this.device.name} did not answer. Make sure it is on and on the same Wi-Fi.`)); }, 8000);
      s.on('error', () => { clearTimeout(t); no(new Error(`${this.device.name} could not be reached. Make sure it is on and on the same Wi-Fi.`)); }); s.on('close', () => this.gone()); s.on('data', d => this.read(d));
      s.on('secureConnect', async () => {
        clearTimeout(t); this.lan = s.localAddress.replace(/^::ffff:/, ''); this.send('receiver-0', NS.conn, { type: 'CONNECT' }); this.beat = setInterval(() => { if (Date.now() - this.heard > 20e3) return s.destroy(); this.send('receiver-0', NS.beat, { type: 'PING' }); }, 5000); this.heard = Date.now();
        try { const r = await this.ask('receiver-0', NS.recv, { type: 'LAUNCH', appId: this.appId }, 20e3), app = r.status?.applications?.find(a => a.appId === this.appId); if (!app) throw new Error(`${this.device.name} would not start playing.`); this.app = app; this.volume = r.status.volume?.level; this.send(app.transportId, NS.conn, { type: 'CONNECT' }); ok(this); } catch (e) { this.close(); no(e); }
      });
    }));
  }
  send(to, ns, data) { if (!this.closed && this.sock.writable) this.sock.write(pack('sender-couchside', to, ns, data)); }
  ask(to, ns, data, ms = 12e3) { const id = ++this.n; return new Promise((ok, no) => { const t = setTimeout(() => { this.waiting.delete(id); no(new Error('The TV stopped answering.')); }, ms); this.waiting.set(id, m => { clearTimeout(t); /FAILED|INVALID|CANCELLED|LAUNCH_ERROR/.test(m.type) ? (diary.note('the TV said no', { ...m, requestId: undefined, media: undefined }), no(new Error(m.type))) : ok(m); }); this.send(to, ns, { ...data, requestId: id }); }); }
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
  async load(media, time, tracks) { this.media = null; diary.note('sent to the TV', { kind: media.contentType, live: media.streamType === 'LIVE', pieces: media.hlsVideoSegmentFormat, from: time || 0, words: !!tracks }); const r = await this.ask(this.app.transportId, NS.media, { type: 'LOAD', sessionId: this.app.sessionId, media, autoplay: true, currentTime: time || 0, ...(tracks && { activeTrackIds: tracks }) }, 45e3); if (!r.status?.[0] || r.type !== 'MEDIA_STATUS') throw new Error('LOAD_FAILED'); return r.status[0]; }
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
// The subtitles a stream brings along itself, as one piece for the TV. text: its playlist. Only when they are not too many pieces
async function ownWords(text, url, lang, headers) {
  const get = async u => { const r = await fetch(u, { headers: headers || {}, signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(String(r.status)); return r.text(); }, at = (l, k) => new RegExp(`${k}="([^"]*)"`).exec(l)?.[1] || '';
  const all = text.split(/\r?\n/).filter(l => /^#EXT-X-MEDIA:.*TYPE=SUBTITLES/.test(l) && two(at(l, 'LANGUAGE').split('-')[0]) === lang && at(l, 'URI')), one = all.find(l => !/FORCED=YES/.test(l) && !/sign|song|forced/i.test(at(l, 'NAME'))) || all[0]; if (!one) return null;
  const list = new URL(at(one, 'URI'), url).href, body = await get(list), parts = /^\s*WEBVTT/.test(body) ? [body] : body.split(/\r?\n/).filter(l => l.trim() && !l.startsWith('#')).map(l => new URL(l.trim(), list).href); if (!parts.length || parts.length > 400) return null;
  const got = []; if (parts[0] === body) got.push(body); else { let i = 0; await Promise.all(Array.from({ length: 4 }, async () => { while (i < parts.length) { const n = i++; got[n] = await get(parts[n]); } })); }
  const seen = new Set(), out = []; for (const g of got) { if (/X-TIMESTAMP-MAP/.test(g) && got.length === 1 && !/MPEGTS:(0|900000)\b/.test(g)) return null; for (const b of g.replace(/\r/g, '').split(/\n{2,}/)) { const c = b.slice(Math.max(0, b.search(/^(?:\d+:)?\d+:\d+\.\d+ -->/m))); if (/-->/.test(c) && !seen.has(c)) { seen.add(c); out.push(c.trim()); } } } return out.length ? 'WEBVTT\n\n' + out.join('\n\n') + '\n' : null;
}
// What happens between this PC and a TV, for when something does not play: steps, times and the TV's own reason. Never an address, a link or a title
const diary = { file: null, t0: Date.now(), start() { this.t0 = Date.now(); this.seen = 0; }, seen: 0, note(what, x) { if (!this.file) return; try { const fs = require('fs'); try { if (fs.statSync(this.file).size > 200e3) fs.renameSync(this.file, this.file + '.old'); } catch { /* new */ } fs.appendFileSync(this.file, `${new Date().toISOString()} +${((Date.now() - this.t0) / 1000).toFixed(1)}s ${what}${x === undefined ? '' : ' ' + JSON.stringify(x).replace(/https?:[^"\\ ]+/g, '<link>').slice(0, 900)}\n`); } catch { /* without */ } } };
class Door {
  constructor() { this.key = crypto.randomBytes(18).toString('base64url'); this.texts = new Map(); this.headers = {}; }
  open(host, shown = host) { return new Promise((ok, no) => { this.server = http.createServer((q, r) => this.serve(q, r).catch(() => { r.headersSent ? r.destroy() : r.writeHead(502).end(); })); this.server.on('error', no); this.server.listen(0, host, () => { this.base = `http://${shown}:${this.server.address().port}/${this.key}`; ok(this); }); }); }
  link(url) { return `${this.base}/u/${Buffer.from(url).toString('base64url')}${/\.(m3u8|mp4|webm|ts|m4s|aac|vtt)(\?|$)/i.exec(url)?.[0].replace(/\?$/, '') || ''}`; }
  stream(live) { this.lives ||= new Map(); this.lives.clear(); const id = crypto.randomBytes(6).toString('hex'); this.lives.set(id, live); return `${this.base}/s/${id}.webm`; }
  text(body) { const id = crypto.randomBytes(6).toString('hex'); this.texts.set(id, body); return `${this.base}/t/${id}.vtt`; }
  async serve(q, r) {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': '*' }, [, key, kind, rest = ''] = q.url.split('/');
    if (key !== this.key) return r.writeHead(404).end(); const n = ++diary.seen, began = Date.now(); let out = 0; if (n <= 40) { const w = r.write; r.write = function (c, ...a) { out += c?.length || 0; return w.call(this, c, ...a); }; r.on('close', () => diary.note('the TV asked', { n, for: kind === 'u' ? /\.\w+$/.exec(rest)?.[0] || 'piece' : kind, how: q.method, part: q.headers.range, got: r.statusCode, bytes: out, ms: Date.now() - began, whole: r.writableFinished, type: r.getHeader?.('content-type') })); } if (q.method === 'OPTIONS') return r.writeHead(204, cors).end();
    if (kind === 's') { const l = this.lives?.get(rest.split('.')[0]); return l ? l.serve(q, r, cors) : r.writeHead(404).end(); }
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
    if (this.session?.device.id === id && this.session.appId === APP) return; await this.stop(); const d = devices.get(id); if (!d) throw new Error('That TV is no longer on the network.');
    let s; s = new Session(d, st => { if (this.session === s) this.emit(st); }, () => { if (this.session === s) { this.end(); this.emit({ gone: true }); } });
    await s.open(); this.session = s; this.door = await new Door().open(s.lan); this.poll = setInterval(() => s.refresh(), 5000);
  }
  // A stream that is made while it plays (tube-cast.js). The TV begins as soon as it has enough of it
  async live(live, info) {
    const { session: s, door } = this; if (!s || !door) throw new Error('The TV is no longer connected.'); door.headers = {}; door.texts.clear(); const media = { contentId: door.stream(live), streamType: 'LIVE', contentType: 'video/webm', metadata: { metadataType: 0, title: info.title, subtitle: info.line || undefined, images: /^https:/.test(info.poster || '') ? [{ url: info.poster }] : [] } };
    await s.load(media, undefined, null); return s.state();
  }
  get volume() { return this.session?.volume; }
  caps(plain) { const s = !plain && sharp(this.device); return { video: s ? ['h264', 'vp8', 'vp9', 'h265', 'hevc', ...(/chromecast|google|streamer/i.test(this.device.model) ? [] : ['av1'])] : ['h264', 'vp8'], audio: ['aac', 'mp3', 'opus', 'vorbis', 'flac'], channels: 2, cast: true }; }
  // The playlist as it is, to see which languages it offers
  async peek(out, headers) { try { const r = await fetch(out.url, { headers: headers || {}, signal: AbortSignal.timeout(30e3) }); return r.ok ? await r.text() : ''; } catch { return ''; } }
  // Whether the picture of a copy really opens. The service that prepares it says so right away, or after a while: a TV would only see that nothing comes
  async opens(out, headers, ms = 15000) {
    if (out.mode !== 'hls' || !out.converting) return true; const get = u => fetch(u, { headers: headers || {}, signal: AbortSignal.timeout(ms) }), r = await get(out.url); if (!r.ok) return false;
    const child = (await r.text()).split(/\r?\n/).find(l => l.trim() && !l.startsWith('#')); if (!child) return true; const c = await get(new URL(child.trim(), out.url)); await c.arrayBuffer().catch(() => { }); return c.ok;
  }
  // out: what the player module prepared; info: { title, line, poster, time, vtt, lang, live }
  async play(out, headers, info) {
    const { session: s, door } = this; if (!s || !door) throw new Error('The TV is no longer connected.'); door.headers = headers || {}; door.texts.clear(); door.sound = info.sound || null; const media = { contentId: door.link(out.url), streamType: info.live ? 'LIVE' : 'BUFFERED', contentType: 'video/mp4', metadata: { metadataType: 0, title: info.title, subtitle: info.line || undefined, images: /^https:/.test(info.poster || '') ? [{ url: info.poster }] : [] } };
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
module.exports = { heard, ways, reach, lost, scan, search, sweep, home, near, neighbors, others, byAddress, sharp, refused, rare, ownWords, diary, Caster, pack, unpack, Door, devices };
