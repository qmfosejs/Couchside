'use strict';
// Spotify, read only: the playlists a person chose, and which YouTube video each song is. Spotify never plays anything here.
// Everyone uses a Client ID of their own, which is not a secret. The sign-in goes through their own web browser, so Couchside never sees a password.
const http = require('http'), crypto = require('crypto'), { json } = require('./safe'), M = require('./music');
const ACCOUNTS = 'https://accounts.spotify.com', API = 'https://api.spotify.com/v1/', SCOPE = 'playlist-read-private playlist-read-collaborative user-library-read', PORT = 8000, BACK = '/callback', REDIRECT = `http://127.0.0.1:${PORT}${BACK}`;
// Liked Songs is no playlist to Spotify: it has an address and a permission of its own. Here it gets a name like the others
const LIKED = 'likedsongs', ID = /^[0-9a-f]{32}$/, LIST = /^[A-Za-z0-9]{10,40}$/, b64 = b => b.toString('base64url'), str = (s, n) => String(s || '').slice(0, n), nap = ms => new Promise(r => setTimeout(r, ms));
class SpotifyError extends Error { constructor(message, code, wait) { super(message); this.code = code; if (wait) this.wait = wait; } }
const AWAY = 'Couchside could not reach Spotify. Check your internet connection and try again.', OUT = 'Spotify signed Couchside out. Connect again to get your playlists back.';
const later = s => s < 90 ? 'in a minute' : s < 5400 ? `in about ${Math.round(s / 60)} minutes` : `in about ${Math.round(s / 3600)} hours`;
async function reach(get, url, options) { for (let n = 0; ; n++) { try { const r = await get(url, { ...options, signal: AbortSignal.timeout(20000) }); if (r.status < 500 || n) return r; } catch { if (n) throw new SpotifyError(AWAY, 'net'); } await nap(900); } }
async function token(get, params) {
  const r = await reach(get, `${ACCOUNTS}/api/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString() }), j = await json(r, 1e5).catch(() => ({}));
  if (r.ok && j.access_token) return j; if (j.error === 'invalid_grant') throw new SpotifyError(OUT, 'expired'); if (j.error === 'invalid_client') throw new SpotifyError('Spotify does not know this Client ID. Copy it again from your Spotify app page.', 'client'); throw new SpotifyError('Spotify refused the connection. Try again in a minute.', 'refused');
}
const PAGE = (head, body) => `<!doctype html><meta charset="utf-8"><title>Couchside</title><body style="margin:0;height:100vh;display:grid;place-content:center;text-align:center;background:#15101d;color:#f6f1fa;font:18px 'Segoe UI',sans-serif"><h1>${head}</h1><p>${body}</p>`;
let cancelCurrent = null;
// Opens the browser. → { refresh, access, until }, or null when it was cancelled or left for ten minutes
function connect(client, openBrowser, { fetch: get = fetch, port = PORT } = {}) {
  if (!ID.test(client || '')) return Promise.reject(new SpotifyError('That is not a Client ID. It has 32 letters and numbers.', 'client'));
  cancelCurrent?.(); const verifier = b64(crypto.randomBytes(48)), state = b64(crypto.randomBytes(24));
  return new Promise((resolve, reject) => {
    let redirect, done = false, busy = false, timer; const server = http.createServer(async (req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1'), say = (h, b) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }).end(PAGE(h, b));
      if (req.method !== 'GET' || u.pathname !== BACK || u.searchParams.get('state') !== state || busy) { res.writeHead(404).end(); return; } busy = true;
      if (!u.searchParams.get('code')) { say('Not connected', 'You can close this tab and go back to Couchside.'); return finish(null); }
      try { const t = await token(get, { client_id: client, grant_type: 'authorization_code', code: u.searchParams.get('code'), redirect_uri: redirect, code_verifier: verifier }); if (!t.refresh_token) throw new SpotifyError('Spotify did not finish the connection. Try again.', 'refused'); say('Connected', 'You can close this tab and go back to Couchside.'); finish({ liked: !t.scope || String(t.scope).split(' ').includes('user-library-read'), refresh: t.refresh_token, access: t.access_token, until: Date.now() + ((t.expires_in || 3600) - 90) * 1000 }); }
      catch (e) { say('Not connected', 'Go back to Couchside to see what happened.'); finish(null, e); }
    });
    const finish = (v, err) => { if (done) return; done = true; clearTimeout(timer); if (cancelCurrent === stop) cancelCurrent = null; server.close(); err ? reject(err) : resolve(v); }, stop = () => finish(null); cancelCurrent = stop; timer = setTimeout(stop, 10 * 60e3);
    // The address given to Spotify has port 8000 in it. Spotify takes any other port for this PC as well, so a taken port is no problem
    let second = false; server.on('error', e => { if (second) return finish(null, e); second = true; server.listen(0, '127.0.0.1'); });
    server.on('listening', () => { redirect = `http://127.0.0.1:${server.address().port}${BACK}`; openBrowser(`${ACCOUNTS}/authorize?${new URLSearchParams({ client_id: client, response_type: 'code', redirect_uri: redirect, scope: SCOPE, state, code_challenge_method: 'S256', code_challenge: b64(crypto.createHash('sha256').update(verifier).digest()) })}`); }); server.listen(port, '127.0.0.1');
  });
}
const cancel = () => cancelCurrent?.();

// Pictures as Spotify gives them, and only from Spotify
const pic = (l, want) => { const a = (Array.isArray(l) ? l : []).filter(i => { try { const u = new URL(i.url); return u.protocol === 'https:' && /(^|\.)(scdn\.co|spotifycdn\.com)$/.test(u.hostname); } catch { return false; } }); return (a.filter(i => (i.width || 640) >= want).sort((x, y) => (x.width || 640) - (y.width || 640))[0] || a[0])?.url || null; };
const listOf = p => p && LIST.test(p.id || '') ? { id: p.id, name: str(p.name, 120) || 'Playlist', by: str(p.owner?.display_name, 80), count: Number((p.items || p.tracks)?.total) || 0, art: pic(p.images, 300), snap: str(p.snapshot_id, 200) } : null;
// One line of a playlist. Files from somebody's own computer and podcasts have no song behind them
function trackOf(e) { const t = e && (e.item ?? e.track); if (!t || !t.name || t.type && t.type !== 'track') return null; const artists = (t.artists || []).map(a => str(a?.name, 100)).filter(Boolean).slice(0, 6); if (!artists.length) return null; return { id: LIST.test(t.id || '') && !e.is_local && !t.is_local ? t.id : `own:${crypto.createHash('sha1').update(`${artists[0]}|${t.name}`).digest('hex').slice(0, 20)}`, title: str(t.name, 200), artists, duration: Math.round((Number(t.duration_ms) || 0) / 1000), album: str(t.album?.name, 140), art: pic(t.album?.images, 200) }; }

class Account {
  constructor({ client, refresh, save, fetch: get = fetch, now = Date.now }) { Object.assign(this, { client, refresh, save, get, now }); this.rest = 0; }
  // Spotify hands out a new key now and then. The old one stops working, so the new one is kept right away
  async pass() {
    if (this.access && this.until > this.now()) return this.access;
    this.pending ||= token(this.get, { client_id: this.client, grant_type: 'refresh_token', refresh_token: this.refresh }).then(t => { this.access = t.access_token; this.until = this.now() + ((t.expires_in || 3600) - 90) * 1000; if (t.refresh_token && t.refresh_token !== this.refresh) { this.refresh = t.refresh_token; this.save?.(t.refresh_token); } }).finally(() => { this.pending = null; });
    await this.pending; return this.access;
  }
  async ask(path, params) {
    if (this.rest > this.now()) throw new SpotifyError(`Spotify asked Couchside to wait. Try again ${later((this.rest - this.now()) / 1000)}.`, 'wait', this.rest);
    for (let n = 0, again = false; ;) {
      const r = await reach(this.get, `${API}${path}${params ? `?${new URLSearchParams(params)}` : ''}`, { headers: { authorization: `Bearer ${await this.pass()}` } }); if (r.ok) return json(r, 2e7);
      const j = await json(r, 1e5).catch(() => ({}));
      if (r.status === 401) { if (again) throw new SpotifyError(OUT, 'expired'); again = true; this.access = null; continue; }
      if (r.status === 429) { const s = Math.max(1, Number(r.headers.get('retry-after')) || 1), used = /QUOTA_EXCEEDED/.test(JSON.stringify(j)); if (!used && s <= 10 && n++ < 2) { await nap(s * 1000); continue; } this.rest = this.now() + s * 1000; throw new SpotifyError(`Spotify asked Couchside to wait. Try again ${later(s)}.`, 'wait', this.rest); }
      if (r.status === 403) { if (/premium/i.test(JSON.stringify(j))) throw new SpotifyError('Spotify only allows this with Premium on the account that made the Client ID.', 'premium'); throw new SpotifyError(path.startsWith('playlists/') ? 'Spotify does not let other apps read this playlist. Copy its songs into a playlist of your own, and that one works.' : 'Spotify does not let this account in. In your Spotify app page, open User Management and add your own email.', path.startsWith('playlists/') ? 'closed' : 'user'); }
      if (r.status === 404) throw new SpotifyError('This playlist cannot be read. Playlists made by Spotify itself are closed to other apps.', 'closed');
      throw new SpotifyError('Spotify did not answer as expected. Try again in a minute.', 'other');
    }
  }
  async me() { return str((await this.ask('me')).display_name, 80) || 'your account'; }
  async playlists() { const out = [], had = new Set(); for (let offset = 0; offset < 1000; offset += 50) { const j = await this.ask('me/playlists', { limit: '50', offset: String(offset) }); for (const p of j.items || []) { const l = listOf(p); if (l && !had.has(l.id)) { had.add(l.id); out.push(l); } } if (!j.next || !j.items?.length) break; } return out; }
  // Newest first. A change shows in how many there are or in which one is on top
  async liked() { try { const j = await this.ask('me/tracks', { limit: '30', offset: '0' }), n = Number(j.total) || 0, top = j.items?.[0], arts = [...new Set((j.items || []).map(e => pic(e?.track?.album?.images, 300)).filter(Boolean))].slice(0, 12); return { id: LIKED, name: 'Liked Songs', by: '', count: n, art: arts[0] || null, arts, snap: `${n}|${top?.added_at || ''}|${top?.track?.id || ''}` }; } catch (e) { if (e.code !== 'user') throw e; return { id: LIKED, name: 'Liked Songs', by: '', count: 0, art: null, snap: 'closed', closed: 'Spotify does not open your Liked Songs to other apps right now.' }; } }
  // old: the songs known already, and had: how many Spotify counted then, also those it cannot play or that are in there twice. When only new ones were added on top, only those are read
  async likedTracks(old, before = old?.length || 0) {
    const out = [], had = new Set(), first = old?.[0]?.id; let at = 0; for (let offset = 0; offset < 5000; offset += 50) { const j = await this.ask('me/tracks', { limit: '50', offset: String(offset) }); for (const e of j.items || []) { const t = trackOf(e), n = at++; if (!t || had.has(t.id)) continue; if (t.id === first && n + before === Number(j.total)) return [...out, ...old.filter(x => !had.has(x.id))]; had.add(t.id); out.push(t); } if (!j.next || !j.items?.length) break; } return out;
  }
  async tracks(id) { if (!LIST.test(id)) throw new SpotifyError('This playlist was not found.', 'closed'); const out = [], had = new Set(); for (let offset = 0; offset < 3000; offset += 50) { const j = await this.ask(`playlists/${id}/items`, { limit: '50', offset: String(offset) }); for (const e of j.items || []) { const t = trackOf(e); if (t && !had.has(t.id)) { had.add(t.id); out.push(t); } } if (!j.next || !j.items?.length) break; } return out; }
}

// ---- which video is this song ----
// “Song - Remastered 2011” and “Song (feat. Somebody)” are the same song. “Song - Live at …” is another one, and stays
const SAME = /\s+[-–]\s+(?:[^-–]*\b(?:remaster(?:ed)?|mono|stereo|single version|album version|original mix|radio edit|single edit|bonus track|deluxe)\b[^-–]*)$/i, plainName = t => M.flat(M.tidy(String(t).replace(SAME, '').replace(/\s*[([][^)\]]*\b(?:remaster(?:ed)?|feat|ft|featuring|with|from|bonus track|deluxe)\b[^)\]]*[)\]]/gi, '')));
const OTHER = ['live', 'cover', 'karaoke', 'remix', 'instrumental', 'acoustic', 'slowed', 'reverb', 'sped up', 'nightcore', '8d', 'demo', 'mashup', 'tribute', 'loop', '1 hour', 'reaction', 'tutorial', 'lesson', 'piano version', 'guitar', 'drum', 'bass boosted', 'parody'];
const has = (text, words) => ` ${text} `.includes(` ${words} `);
function score(v, t) {
  if (!v?.id || !/^[\w-]{11}$/.test(v.id) || v.live) return -1; const name = plainName(t.title), seen = M.flat(v.title), s = M.songOf(v), chan = M.flat(String(v.channel || '').replace(/\s*-\s*Topic$|\s*VEVO$/i, '')); if (!name) return -1;
  const own = M.flat(t.title), mine = plainName(s.title); if (mine !== name && !has(seen, name)) return -1; if (OTHER.some(w => has(seen, w) && !has(own, w)) || OTHER.slice(0, 6).some(w => has(own, w) && !has(seen, w) && !has(name, w))) return -1;
  const who = t.artists.map(M.flat).filter(Boolean), by = who.some(a => has(seen, a) || has(M.flat(s.artist), a) || chan === a || chan.replace(/ /g, '') === a.replace(/ /g, '')); if (!by) return -1;
  let n = mine === name ? 4 : 1; if (t.duration && v.duration) { const d = Math.abs(v.duration - t.duration); if (d > 60) return -1; n += d <= 3 ? 4 : d <= 8 ? 3 : d <= 20 ? 1 : -2; } if (/-\s*Topic$/i.test(v.channel || '')) n += 2; if (who.some(a => chan === a || chan.replace(/ /g, '') === a.replace(/ /g, ''))) n += 2; if (/official/i.test(v.title)) n += 1; if (/\blyrics?\b/i.test(v.title)) n -= 1; return n;
}
// YouTube's note on what is music only says something on a page where at least one video has it
const best = (videos, t) => { let top = null, most = 1; const noted = (videos || []).some(v => v?.music); for (const v of videos || []) { if (noted && v?.music === false) continue; const n = score(v, t); if (n > most) { most = n; top = v; } } return top && { v: top, sure: most >= 6 }; };
async function match(t, search) { const a = best(await search(`${t.artists[0]} ${t.title}`.slice(0, 150)), t); if (a?.sure) return a.v; const b = best(await search(`${t.artists[0]} ${plainName(t.title)} official audio`.slice(0, 150)), t); return b?.sure || !a ? b?.v || null : a.v; }
module.exports = { connect, cancel, Account, SpotifyError, match, best, score, trackOf, listOf, plainName, ID, LIST, LIKED, REDIRECT, SCOPE };
