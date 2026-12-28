'use strict';
// Connects a profile to its own YouTube account the way Google allows for desktop apps:
// the person approves access in their normal browser and Google hands the app a read-only key.
const http = require('http'), crypto = require('crypto');
const { ago } = require('./youtube');
const SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';
const COMMENTS = 'https://www.googleapis.com/auth/youtube.force-ssl'; // the only permission Google offers for comments
const TOKEN = 'https://oauth2.googleapis.com/token', API = 'https://www.googleapis.com/youtube/v3/';
const b64 = b => b.toString('base64url');

function readClient(text) {
  let j; try { j = JSON.parse(text); } catch { throw new Error('That is not the file from Google. It should be named client_secret and end in .json.'); }
  if (j.web) throw new Error('That file is for a web app. In Google, create the client again and keep "Desktop app" selected.');
  const c = j.installed;
  if (!/\.apps\.googleusercontent\.com$/.test(c?.client_id || '')) throw new Error('That is not the file from Google. It should be named client_secret and end in .json.');
  return { id: c.client_id, secret: c.client_secret || '', project: c.project_id || '' };
}

const LATER = 'Couchside Watch Later';
class GoogleError extends Error { constructor(message, code) { super(message); this.code = code; } }

// A short hiccup on the way to Google is tried once more before anyone is told
async function reach(url, options) { for (let n = 0; ; n++) { try { const r = await fetch(url, { ...options(), signal: AbortSignal.timeout(20000) }); if (r.status < 500 || n) return r; } catch { if (n) throw new GoogleError('Couchside could not reach Google. Check your internet connection and try again.', 'net'); } await new Promise(r => setTimeout(r, 900)); } }
async function token(params) {
  const r = await reach(TOKEN, () => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString() }));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new GoogleError(j.error === 'invalid_grant' ? 'Google signed Couchside out of your YouTube. Connect again to fix it.' : `Google refused the connection (${j.error || r.status}).`, j.error === 'invalid_grant' ? 'expired' : 'refused');
  return j;
}

const PAGE = (head, body) => `<!doctype html><meta charset="utf-8"><title>Couchside</title><body style="margin:0;height:100vh;display:grid;place-content:center;text-align:center;background:#15101d;color:#f6f1fa;font:18px 'Segoe UI',sans-serif"><h1>${head}</h1><p>${body}</p>`;
let cancelCurrent = null;
// Opens the browser and resolves with a refresh token, or null when cancelled or left for ten minutes.
function connect(client, openBrowser, comments = false) {
  cancelCurrent?.();
  const verifier = b64(crypto.randomBytes(48)), state = b64(crypto.randomBytes(24));
  return new Promise((resolve, reject) => {
    let timer; const server = http.createServer(async (req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      const say = (h, b) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close' }).end(PAGE(h, b));
      if (u.pathname !== '/' || u.searchParams.get('state') !== state) { res.writeHead(404).end(); return; }
      if (!u.searchParams.get('code')) { say('Not connected', 'You can close this tab and go back to Couchside.'); return finish(null); }
      try {
        const t = await token({ client_id: client.id, client_secret: client.secret, code: u.searchParams.get('code'), code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirect });
        if (!t.refresh_token) throw new GoogleError('Google did not finish the connection. Try again.', 'refused');
        if (t.scope && !t.scope.split(' ').includes(SCOPE)) throw new GoogleError('Couchside needs permission to view your YouTube account. Connect again and allow it.', 'refused');
        say('Connected', 'You can close this tab and go back to Couchside.'); finish({ refresh: t.refresh_token, comments: comments && (!t.scope || t.scope.split(' ').includes(COMMENTS)) });
      } catch (e) { say('Not connected', 'Go back to Couchside to see what happened.'); finish(null, e); }
    });
    let redirect, done = false;
    const finish = (value, err) => { if (done) return; done = true; clearTimeout(timer); cancelCurrent = null; server.close(); err ? reject(err) : resolve(value); };
    cancelCurrent = () => finish(null);
    timer = setTimeout(() => finish(null), 10 * 60e3);
    server.once('error', e => finish(null, e));
    server.listen(0, '127.0.0.1', () => {
      redirect = `http://127.0.0.1:${server.address().port}`;
      openBrowser('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: client.id, redirect_uri: redirect, response_type: 'code', scope: comments ? `${SCOPE} ${COMMENTS}` : SCOPE, state, code_challenge: b64(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent' }));
    });
  });
}
const cancel = () => cancelCurrent?.();
const revoke = refresh => fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', signal: AbortSignal.timeout(8000), headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: refresh }).toString() }).catch(() => { });

const isoSeconds = s => { const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(s || ''); return m ? (m[1] || 0) * 86400 + (m[2] || 0) * 3600 + (m[3] || 0) * 60 + Number(m[4] || 0) : 0; };
const clock = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };

class Account {
  constructor(client, refresh, later, onLater) { this.later = later || null; this.onLater = onLater; this.client = client; this.refresh = refresh; this.cache = new Map(); }
  async _access() {
    if (this.access && this.until > Date.now()) return this.access;
    this.pending ||= token({ client_id: this.client.id, client_secret: this.client.secret, refresh_token: this.refresh, grant_type: 'refresh_token' })
      .then(t => { this.access = t.access_token; this.until = Date.now() + (t.expires_in - 90) * 1000; }).finally(() => { this.pending = null; });
    await this.pending; return this.access;
  }
  async _get(path, params, body, method, again = false) {
    const bearer = await this._access(), url = `${API}${path}?${new URLSearchParams(params)}`, how = () => ({ headers: { authorization: `Bearer ${bearer}`, ...(body && { 'content-type': 'application/json' }) }, ...(body && { method: 'POST', body: JSON.stringify(body) }), ...(method && { method }) });
    const r = body || method ? await fetch(url, { ...how(), signal: AbortSignal.timeout(20000) }) : await reach(url, how); if (r.status === 401 && !again) { this.access = null; return this._get(path, params, body, method, true); } // the pass ran out early: get a new one
    if (r.status === 204) return null;
    if (r.ok) return r.json();
    const j = await r.json().catch(() => ({})), e = j.error || {}, why = JSON.stringify(e);
    if (/accessNotConfigured|SERVICE_DISABLED/.test(why)) throw new GoogleError('One step is left: turn on YouTube access in Google.', 'api-off');
    if (/quotaExceeded/.test(why)) throw new GoogleError('Google’s daily limit for this connection is used up. It resets at midnight Pacific time.', 'quota');
    if (/commentsDisabled/.test(why)) throw new GoogleError('Comments are turned off for this video.', 'comments-off');
    if (/insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT/.test(why)) throw new GoogleError('Google did not give permission for that. Approve it again from the comments sidebar.', 'scope');
    if (/channelNotFound|ineligibleAccount|channelClosed/.test(why)) throw new GoogleError('This account needs a YouTube channel before it can comment. Create one on youtube.com, then try again.', 'no-channel');
    if (/commentTextTooLong/.test(why)) throw new GoogleError('That comment is too long for YouTube. Shorten it and try again.', 'long');
    if (/^playlist/.test(path)) { if (r.status === 404) throw new GoogleError('That list is no longer on YouTube.', 'gone'); if (r.status === 400 || r.status === 403 || r.status === 409) throw new GoogleError('YouTube could not save that video. Try again in a minute.', 'refused'); }
    if (body && (r.status === 400 || r.status === 403)) throw new GoogleError('YouTube did not accept that comment. The channel may limit who can comment.', 'refused');
    if (r.status === 401) { this.access = null; throw new GoogleError('Google signed Couchside out of your YouTube. Connect again to fix it.', 'expired'); }
    throw new GoogleError(`YouTube answered with error ${r.status}. Try again in a minute.`, 'other');
  }
  async _cached(key, ms, fn) { const c = this.cache.get(key); if (c && c.until > Date.now()) return c.value; const value = await fn(); this.cache.set(key, { value, until: Date.now() + ms }); return value; }
  subscriptions() {
    return this._cached('subs', 30 * 60e3, async () => {
      const out = []; let pageToken;
      do {
        const j = await this._get('subscriptions', { part: 'snippet', mine: 'true', maxResults: '50', order: 'alphabetical', ...(pageToken && { pageToken }) });
        for (const i of j.items || []) out.push({ id: i.snippet.resourceId.channelId, name: i.snippet.title, sid: i.id });
        pageToken = j.nextPageToken;
      } while (pageToken && out.length < 1000);
      return out;
    });
  }
  // A real subscription on the YouTube account
  async subscribe(channel, name, on) {
    const l = await this.subscriptions(), had = l.find(c => c.id === channel); if (on && !had) { let sid = null; try { sid = (await this._get('subscriptions', { part: 'snippet' }, { snippet: { resourceId: { kind: 'youtube#channel', channelId: channel } } })).id; } catch (e) { if (!/subscriptionDuplicate|already exists/i.test(`${e.code} ${e.message} ${e.why || ''}`)) throw e; this.cache.delete('subs'); } l.push({ id: channel, name, sid }); }
    if (!on && had) { if (!had.sid) { this.cache.delete('subs'); had.sid = (await this.subscriptions()).find(c => c.id === channel)?.sid; } if (had.sid) await this._get('subscriptions', { id: had.sid }, null, 'DELETE'); const n = l.findIndex(c => c.id === channel); if (n >= 0) l.splice(n, 1); } return !!on;
  }
  _video(v) {
    const s = isoSeconds(v.contentDetails?.duration), live = v.snippet.liveBroadcastContent;
    return { id: v.id, title: v.snippet.title, channel: v.snippet.channelTitle, channelId: v.snippet.channelId, published: '', views: '', length: s ? clock(s) : '', duration: s, live: live === 'live', upcoming: live === 'upcoming', watched: 0, thumb: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg` };
  }
  async byIds(ids) { return ids.length ? ((await this._get('videos', { part: 'snippet,contentDetails', id: ids.slice(0, 50).join(','), maxResults: '50' })).items || []).map(v => this._video(v)) : []; }
  me() { return this._cached('me', 6 * 3600e3, async () => (await this._get('channels', { part: 'snippet', mine: 'true' })).items?.[0]?.snippet?.title || null); }
  _comment(c, replies = 0, canReply = true) { const s = c.snippet; return { id: c.id, author: s.authorDisplayName || 'Someone', channelId: s.authorChannelId?.value || null, avatar: s.authorProfileImageUrl || null, text: s.textOriginal || s.textDisplay || '', likes: s.likeCount || 0, when: ago(new Date(s.publishedAt)), replies, canReply }; }
  async comments(videoId, order, pageToken) {
    const j = await this._get('commentThreads', { part: 'snippet', videoId, order: order === 'time' ? 'time' : 'relevance', textFormat: 'plainText', maxResults: '30', ...(pageToken && { pageToken }) });
    return { items: (j.items || []).map(t => this._comment(t.snippet.topLevelComment, t.snippet.totalReplyCount, t.snippet.canReply)), next: j.nextPageToken || null };
  }
  async replies(parentId, pageToken) {
    const j = await this._get('comments', { part: 'snippet', parentId, textFormat: 'plainText', maxResults: '30', ...(pageToken && { pageToken }) });
    return { items: (j.items || []).map(c => this._comment(c)), next: j.nextPageToken || null };
  }
  async post(videoId, textOriginal) { return this._comment((await this._get('commentThreads', { part: 'snippet' }, { snippet: { videoId, topLevelComment: { snippet: { textOriginal } } } })).snippet.topLevelComment); }
  async reply(parentId, textOriginal) { return this._comment(await this._get('comments', { part: 'snippet' }, { snippet: { parentId, textOriginal } })); }
  // Google does not mark Shorts in these lists, so anything up to three minutes, the longest a Short can be, is left out.
  _long(vs) { return vs.filter(v => (v.duration > 180 || v.live) && !v.upcoming && !/#shorts?\b/i.test(v.title)); }
  trending(region) {
    return this._cached('trend' + region, 30 * 60e3, async () => {
      const get = pageToken => this._get('videos', { part: 'snippet,contentDetails,statistics', chart: 'mostPopular', regionCode: region, maxResults: '50', ...(pageToken && { pageToken }) });
      const one = await get(), two = one.nextPageToken ? await get(one.nextPageToken).catch(() => null) : null;
      return this._long([...(one.items || []), ...(two?.items || [])].map(v => ({ ...this._video(v), views: v.statistics?.viewCount ? `${new Intl.NumberFormat('en-US', { notation: 'compact' }).format(v.statistics.viewCount)} views` : '' }))).slice(0, 40);
    });
  }
  // Google keeps apps out of the built-in Watch Later list, so this is a private playlist in the person's own account.
  async _laterList(create) {
    if (this.later) return this.later;
    let pageToken, id = null;
    do { const j = await this._get('playlists', { part: 'snippet', mine: 'true', maxResults: '50', ...(pageToken && { pageToken }) }); id = (j.items || []).find(p => p.snippet.title === LATER)?.id; pageToken = j.nextPageToken; } while (!id && pageToken);
    if (!id && create) id = (await this._get('playlists', { part: 'snippet,status' }, { snippet: { title: LATER, description: 'Videos saved from Couchside' }, status: { privacyStatus: 'private' } })).id;
    if (id) { this.later = id; this.onLater?.(id); } return id;
  }
  _laterItems() {
    return this._cached('later', 5 * 60e3, async () => {
      const id = await this._laterList(false), out = []; if (!id) return out;
      let pageToken; try { do { const j = await this._get('playlistItems', { part: 'contentDetails', playlistId: id, maxResults: '50', ...(pageToken && { pageToken }) }); for (const i of j.items || []) out.push({ item: i.id, video: i.contentDetails.videoId }); pageToken = j.nextPageToken; } while (pageToken && out.length < 200); }
      catch (e) { if (e.code !== 'gone') throw e; this.later = null; this.onLater?.(null); } // deleted on YouTube
      return out;
    });
  }
  async laterIds() { return (await this._laterItems()).map(i => i.video); }
  async laterVideos() {
    const ids = [...(await this.laterIds())].reverse(), all = []; for (let i = 0; i < ids.length; i += 50) all.push(...await this.byIds(ids.slice(i, i + 50)));
    const by = new Map(all.map(v => [v.id, v])); return ids.map(i => by.get(i)).filter(Boolean);
  }
  async setLater(video, on) {
    const items = await this._laterItems(), have = items.filter(i => i.video === video);
    if (!on) { for (const i of have) await this._get('playlistItems', { id: i.item }, null, 'DELETE'); this.cache.delete('later'); return false; }
    if (!have.length) {
      const add = async () => this._get('playlistItems', { part: 'snippet' }, { snippet: { playlistId: await this._laterList(true), resourceId: { kind: 'youtube#video', videoId: video } } });
      let made; try { made = await add(); } catch (e) { if (e.code !== 'gone') throw e; this.later = null; made = await add(); }
      items.push({ item: made.id, video }); // YouTube can take a moment to list it, so remember it here
    }
    return true;
  }
  // Songs from this person's own account: what they liked and the playlists that are mostly music. YouTube marks music itself (category 10)
  music() {
    return this._cached('music', 60 * 60e3, async () => {
      const get = q => this._get('videos', { part: 'snippet,contentDetails', maxResults: '50', ...q }), tune = v => v.snippet?.categoryId === '10', to = v => this._video(v), ok = v => tune(v) && isoSeconds(v.contentDetails?.duration) >= 90 && !/#shorts?\b/i.test(v.snippet.title); let liked = [], pageToken;
      for (let i = 0; i < 6 && liked.length < 200; i++) { const j = await get({ myRating: 'like', ...(pageToken && { pageToken }) }); liked.push(...(j.items || []).filter(ok).map(to)); pageToken = j.nextPageToken; if (!pageToken) break; }
      const mine = (await this._get('playlists', { part: 'snippet', mine: 'true', maxResults: '25' }).catch(() => null))?.items || [], lists = await Promise.all(mine.filter(p => p.id !== this.later && p.snippet.title !== LATER).slice(0, 20).map(async p => {
        try { const ids = ((await this._get('playlistItems', { part: 'contentDetails', playlistId: p.id, maxResults: '50' })).items || []).map(i => i.contentDetails.videoId); if (!ids.length) return null; const vs = (await get({ id: ids.join(',') })).items || [], by = new Map(vs.map(v => [v.id, v])); if (vs.filter(tune).length < vs.length * .6 || !vs.length) return null; return { id: p.id, name: p.snippet.title.slice(0, 80), videos: ids.map(i => by.get(i)).filter(v => v && ok(v)).map(to) }; } catch { return null; }
      })); return { liked, lists: lists.filter(l => l?.videos.length) };
    });
  }
  library() {
    const long = vs => this._long(vs);
    return this._cached('library', 15 * 60e3, async () => {
      const liked = this._get('videos', { part: 'snippet,contentDetails', myRating: 'like', maxResults: '50' }).then(j => ({ label: 'Liked videos', videos: long((j.items || []).map(v => this._video(v))) }));
      const lists = this._get('playlists', { part: 'snippet', mine: 'true', maxResults: '8' }).then(j => Promise.all((j.items || []).filter(p => p.id !== this.later && p.snippet.title !== LATER).map(async p => {
        const items = (await this._get('playlistItems', { part: 'contentDetails', playlistId: p.id, maxResults: '50' })).items || [], ids = items.map(i => i.contentDetails.videoId);
        const by = new Map((await this.byIds(ids)).map(v => [v.id, v]));
        return { label: p.snippet.title, videos: long(ids.map(i => by.get(i)).filter(Boolean)) };
      })));
      return [await liked, ...await lists].filter(r => r.videos.length);
    });
  }
}

// Google Takeout's subscriptions.csv, in any language: channel id, link, name
function parseTakeout(text) {
  const out = [];
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) { const m = /^"?(UC[\w-]{22})"?,[^,]*,(.*)$/.exec(line); if (m) out.push({ id: m[1], name: m[2].replace(/^"|"$/g, '').replace(/""/g, '"') || 'Channel' }); }
  if (!out.length) throw new Error('No channels found in that file. Choose subscriptions.csv from your Google Takeout download.');
  return out;
}
module.exports = { readClient, connect, cancel, revoke, Account, parseTakeout, isoSeconds, GoogleError };
