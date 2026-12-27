'use strict';
// Shows what is playing on your Discord profile, through the Discord app on this PC. Off until a profile turns it on, and never for kids.
// Each profile belongs to one Discord account. When someone else is signed in to Discord here, that profile shows nothing at all.
// The app’s number names Couchside to Discord. It is not a secret. Set it once from discord.com/developers
const net = require('net'), crypto = require('crypto'), path = require('path'), os = require('os');
const APP_ID = process.env.COUCHSIDE_DISCORD || (() => { try { return require('./discord-app.json').id; } catch { return null; } })();
const pipes = () => process.env.COUCHSIDE_DISCORD_PIPE ? [process.env.COUCHSIDE_DISCORD_PIPE] : Array.from({ length: 10 }, (_, i) => process.platform === 'win32' ? `\\\\?\\pipe\\discord-ipc-${i}` : path.join(process.env.XDG_RUNTIME_DIR || os.tmpdir(), `discord-ipc-${i}`));
const pack = (op, x) => { const b = Buffer.from(JSON.stringify(x)), h = Buffer.alloc(8); h.writeUInt32LE(op, 0); h.writeUInt32LE(b.length, 4); return Buffer.concat([h, b]); };
const cut = (t, n = 120) => { t = String(t || '').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t.length < 2 ? t + '  ' : t; }; // Discord wants 2 to 128 letters
// What to show. mode: 'title' or 'app'
function activity(now, mode, t = Date.now()) {
  if (!now?.content && !now?.live) return null; const a = { type: 3, assets: { large_image: 'logo', large_text: 'Couchside' }, instance: false }; if (mode !== 'title') return { ...a, details: 'Watching something' };
  const c = now.content; a.details = cut(c?.kind === 'youtube' ? c.video.title : c?.item?.name || now.title || 'Live TV'); const v = c?.video; if (c?.kind === 'youtube') a.state = cut(c.video.channel || 'YouTube'); else if (v?.season) a.state = cut(`Season ${v.season}, episode ${v.episode}`); else if (now.live) a.state = 'Live';
  if (now.paused) a.state = cut([a.state, 'paused'].filter(Boolean).join(', ')); else if (now.duration > 0 && !now.live) { const from = Math.round(t - now.time * 1000); a.timestamps = { start: from, end: from + Math.round(now.duration * 1000) }; }
  if (c?.item?.imdb) a.assets = { large_image: `https://images.metahub.space/poster/small/${c.item.imdb}/img`, large_text: cut(c.item.name), small_image: 'logo', small_text: 'Couchside' }; return a;
}
// d: { profile(), now(), id? }
module.exports = function createDiscord(d) {
  const id = () => d.id || APP_ID; let sock = null, user = null, ready = false, shown = '', opening = null, tryAfter = 0, busy = false, at = 0;
  const drop = () => { sock?.destroy(); sock = null; user = null; ready = false; shown = ''; };
  // want: the account to look for, or nothing to take whoever is signed in
  function connect(want) {
    if (opening) return opening; return opening = (async () => { for (const p of pipes()) { const ok = await new Promise(r => { const s = net.connect(p); let buf = Buffer.alloc(0); const slow = setTimeout(() => { s.destroy(); r(false); }, 3000); s.on('error', () => { clearTimeout(slow); r(false); }); s.on('connect', () => s.write(pack(0, { v: 1, client_id: id() }))); s.on('close', () => { if (sock === s) drop(); clearTimeout(slow); r(false); });
      s.on('data', b => { buf = Buffer.concat([buf, b]); while (buf.length >= 8 && buf.length >= 8 + buf.readUInt32LE(4)) { const op = buf.readUInt32LE(0), n = buf.readUInt32LE(4); let j = null; try { j = JSON.parse(buf.subarray(8, 8 + n)); } catch { } buf = buf.subarray(8 + n); if (op === 3) s.write(pack(4, j || {})); if (op === 2) return s.destroy(); if (op === 1 && j?.evt === 'READY') { clearTimeout(slow); const u = j.data?.user; if (!u?.id || want && u.id !== want) { s.destroy(); r(false); return; } sock = s; user = { id: String(u.id), name: String(u.global_name || u.username || 'your account').slice(0, 40) }; ready = true; r(true); } } }); }); if (ok) return true; } return false; })().finally(() => { opening = null; });
  }
  async function tick() {
    if (busy) return; busy = true; try {
      const p = d.profile(), mode = p && !p.kid && ['title', 'app'].includes(p.discord) && p.discordUser?.id ? p.discord : null; if (sock && user && mode && user.id !== p.discordUser.id) { say(null); const s = sock; sock = null; drop(); setTimeout(() => s.destroy(), 300).unref?.(); tryAfter = 0; } if (!mode || !id()) { if (sock) { say(null); setTimeout(drop, 300).unref?.(); } return; }
      const a = activity(await d.now().catch(() => null), mode); if (!a && !sock) return; if (!ready) { if (Date.now() < tryAfter) return; if (!await connect(p.discordUser.id)) { tryAfter = Date.now() + 60e3; return; } }
      // The clock runs by itself in Discord, so it is told again only when something really changed
      const key = JSON.stringify(a && { ...a, timestamps: a.timestamps && Math.round(a.timestamps.start / 8000) }); if (key === shown || Date.now() - at < 4000) return; shown = key; say(a);
    } finally { busy = false; }
  }
  function say(a) { at = Date.now(); if (sock && ready) sock.write(pack(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: a }, nonce: crypto.randomUUID() })); }
  const timer = setInterval(() => tick().catch(() => { }), 3000); timer.unref?.();
  // Asks the Discord app on this PC who is signed in
  async function whoIs() { while (busy) await new Promise(r => setTimeout(r, 50)); busy = true; try { if (sock) say(null); drop(); if (!await connect()) throw new Error('Open the Discord app on this PC and sign in, then try again.'); const u = user; drop(); tryAfter = 0; return u; } finally { busy = false; } }
  return { whoIs, tick, stop() { clearInterval(timer); if (sock) say(null); setTimeout(drop, 100); }, has: () => !!id(), up: () => ready };
};
Object.assign(module.exports, { activity, pack });
