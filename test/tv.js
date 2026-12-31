// A pretend Google Cast TV: real protocol library, real network discovery, fake screen.
const { Server } = require('castv2'), fs = require('fs'), http = require('http');
const NS = 'urn:x-cast:com.google.cast.';
const get = (url, headers = {}) => new Promise((ok, no) => http.get(url, { headers }, r => { const b = []; r.on('data', d => b.push(d)); r.on('end', () => ok({ status: r.statusCode, headers: r.headers, body: Buffer.concat(b) })); }).on('error', no));
// The beginning of a stream that has no end
const piece = url => new Promise((ok, no) => { const q = http.get(url, r => { const b = []; let n = 0; r.on('data', d => { b.push(d); n += d.length; if (n > 60000) { ok({ status: r.statusCode, headers: r.headers, body: Buffer.concat(b) }); q.destroy(); } }); r.on('end', () => ok({ status: r.statusCode, headers: r.headers, body: Buffer.concat(b) })); }); q.on('error', no); });
exports.start = (name = 'Living Room', model = 'Chromecast', port = 18009) => {
  const tv = { log: [], loads: [], t: 0, at: 0, playing: false, app: null, media: null, volume: 0.5, refuse: 0 }, s = new Server({ key: fs.readFileSync('/tmp/e2e/k.pem'), cert: fs.readFileSync('/tmp/e2e/c.pem') }); let last = null;
  const now = () => tv.t + (tv.playing ? (Date.now() - tv.at) / 1000 : 0), send = (c, src, dst, ns, d) => s.send(c, src, dst, NS + ns, JSON.stringify(d));
  const recv = () => ({ applications: tv.app ? [{ appId: tv.app, sessionId: 'S1', transportId: 'T1' }] : [], volume: { level: tv.volume } });
  const status = (id, extra) => ({ type: 'MEDIA_STATUS', requestId: id || 0, status: [{ mediaSessionId: tv.loads.length + 1, playerState: tv.playing ? 'PLAYING' : 'PAUSED', currentTime: now(), media: { ...tv.media, duration: tv.media?.long || tv.long || (tv.media?.streamType === 'LIVE' ? -1 : 90) }, ...extra }] });
  s.on('message', async (c, src, dst, ns, raw) => {
    const m = JSON.parse(raw); if (m.type === 'PING') return send(c, dst, src, 'tp.heartbeat', { type: 'PONG' }); if (m.type !== 'GET_STATUS') tv.log.push(m.type); last = [c, src];
    if (m.type === 'LAUNCH') { tv.app = m.appId; tv.media = null; tv.playing = false; return send(c, 'receiver-0', src, 'receiver', { type: 'RECEIVER_STATUS', requestId: m.requestId, status: recv() }); }
    if (m.type === 'SET_VOLUME') { tv.volume = m.volume.level; return send(c, 'receiver-0', src, 'receiver', { type: 'RECEIVER_STATUS', requestId: m.requestId, status: recv() }); }
    if (m.type === 'STOP' && dst === 'receiver-0') { tv.app = null; tv.playing = false; return send(c, 'receiver-0', src, 'receiver', { type: 'RECEIVER_STATUS', requestId: m.requestId, status: recv() }); }
    if (m.type === 'getMdxSessionStatus') { if (tv.quiet) return; return s.send(c, 'T1', src, ns, JSON.stringify({ type: 'mdxSessionStatus', data: { screenId: 'SCREEN-1', deviceId: 'x' } })); }
    if (m.type === 'LOAD') {
      const live = /\/s\/[0-9a-f]+\.webm$/.test(m.media.contentId); const l = { ...m, got: null, sub: null }; let r = live ? await piece(m.media.contentId) : await get(m.media.contentId, { range: 'bytes=0-999' }).catch(() => ({ status: 0 }));
      if (r.status === 200 && /mpegurl/.test(m.media.contentType)) { for (let i = 0; i < 2 && /EXTM3U/.test(r.body); i++) { l.list = r.body.toString(); r = await get(l.list.split('\n').find(x => x.startsWith('http'))); } }
      l.got = r.status; l.head = r.body; l.cors = r.headers?.['access-control-allow-origin']; if (m.media.tracks) l.sub = (await get(m.media.tracks[0].trackContentId)).body.toString(); tv.loads.push(l);
      if (tv.refuse-- > 0 || ![200, 206].includes(r.status)) return send(c, 'T1', src, 'media', { type: 'LOAD_FAILED', requestId: m.requestId });
      Object.assign(tv, { media: m.media, t: m.currentTime || 0, at: Date.now(), playing: true }); return send(c, 'T1', src, 'media', status(m.requestId));
    }
    if (dst === 'T1' && ['PLAY', 'PAUSE', 'SEEK', 'GET_STATUS', 'EDIT_TRACKS_INFO'].includes(m.type)) { if (!tv.media) return; tv.t = m.type === 'SEEK' ? m.currentTime : now(); tv.at = Date.now(); if (m.type === 'PLAY') tv.playing = true; if (m.type === 'PAUSE') tv.playing = false; send(c, 'T1', src, 'media', status(m.requestId)); }
  });
  s.listen(port, '0.0.0.0');
  tv.tube = (id, t) => { tv.media = { contentId: id, streamType: 'BUFFERED', long: 860 }; tv.t = t; tv.at = Date.now(); tv.playing = true; tv.tubes = [...tv.tubes || [], [id, t]]; if (last) send(last[0], 'T1', '*', 'media', status(0)); };
  tv.wait = on => send(last[0], 'T1', '*', 'media', status(0, on ? { playerState: 'BUFFERING' } : {}));
  tv.fail = () => { tv.playing = false; send(last[0], 'T1', '*', 'media', status(0, { playerState: 'IDLE', idleReason: 'ERROR' })); };
  tv.now = now; tv.finish = () => { tv.playing = false; send(last[0], 'T1', '*', 'media', status(0, { playerState: 'IDLE', idleReason: 'FINISHED' })); };
  tv.off = () => { for (const c of Object.values(s.clients)) c.socket.destroy(); };
  const mdns = tv.mdns = require('multicast-dns')(), ip = Object.values(require('os').networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal)?.address || '127.0.0.1'; tv.ip = ip;
  mdns.on('error', () => { }); mdns.on('query', q => { if (q.questions.some(x => x.name === '_googlecast._tcp.local')) mdns.respond({ answers: [{ name: '_googlecast._tcp.local', type: 'PTR', data: `${name}._googlecast._tcp.local` }], additionals: [{ name: `${name}._googlecast._tcp.local`, type: 'SRV', data: { port, target: 'tv.local' } }, { name: `${name}._googlecast._tcp.local`, type: 'TXT', data: ['id=tv1', `fn=${name}`, `md=${tv.model || model}`, 'ca=201221'] }, { name: 'tv.local', type: 'A', data: ip }] }); });
  return tv;
};
