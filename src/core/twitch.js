'use strict';
// Twitch: signing in with a short code on Twitch's own page, who is live, what is popular, past streams, and reading a chat.
// The app's public ID is not a secret. Each profile's sign-in is kept encrypted by the app.
const { json } = require('./safe');
const NAME = /^[a-z0-9_]{2,25}$/i, SCOPE = 'user:read:follows', wait = s => Object.assign(new Error(s), { code: 'twitch' });
// A name, or any address on twitch.tv that leads to a channel
const channelOf = t => { t = String(t || '').trim().replace(/^@/, ''); const m = /^(?:https?:\/\/)?(?:www\.|m\.)?twitch\.tv\/([a-z0-9_]{2,25})\/?(?:[?#].*)?$/i.exec(t); const n = (m ? m[1] : t).toLowerCase(); return NAME.test(n) && !['directory', 'videos', 'settings', 'subscriptions', 'inventory', 'drops', 'wallet', 'login', 'signup', 'search', 'downloads', 'jobs', 'store', 'turbo'].includes(n) ? n : null; };
const pic = (u, w, h) => /^https:\/\/([\w-]+\.)*(jtvnw\.net|twitch\.tv)\//.test(u || '') ? u.replace(/%?\{width\}/, w).replace(/%?\{height\}/, h) : null, s = (x, n) => String(x || '').slice(0, n);
const stream = x => ({ login: s(x.user_login, 25).toLowerCase(), name: s(x.user_name || x.user_login, 40), title: s(x.title, 160), game: s(x.game_name, 80), viewers: Number(x.viewer_count) || 0, since: Date.parse(x.started_at) || null, thumb: pic(x.thumbnail_url, 640, 360), live: true });
const video = x => ({ id: s(x.id, 20), title: s(x.title, 160), name: s(x.user_name, 40), login: s(x.user_login, 25), length: s(x.duration, 12), date: Date.parse(x.published_at || x.created_at) || null, views: Number(x.view_count) || 0, thumb: pic(x.thumbnail_url, 640, 360) });
class Twitch {
  // save(tokens or null) keeps the sign-in; tokens: { access, refresh, until, id, login, name }
  constructor({ client, tokens = null, save = () => { }, fetch: get = fetch, now = Date.now }) { Object.assign(this, { client, t: tokens, save, get, now }); }
  get signedIn() { return !!this.t?.refresh; }
  async _form(path, q) { let r; try { r = await this.get(`https://id.twitch.tv/oauth2/${path}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: this.client, ...q }).toString(), signal: AbortSignal.timeout(12000) }); } catch { throw wait('Twitch did not answer. Check your internet connection and try again.'); } return { ok: r.ok, status: r.status, b: await json(r, 1e5).catch(() => ({})) }; }
  async begin() { const { ok, b } = await this._form('device', { scopes: SCOPE }); if (!ok || !b.device_code || !/^https:\/\/([\w-]+\.)*twitch\.tv\//.test(b.verification_uri || '')) throw wait('Twitch could not start the sign-in. Try again in a few minutes.'); return { code: s(b.user_code, 20), url: b.verification_uri, device: b.device_code, every: Math.max(3, Number(b.interval) || 5), until: this.now() + (Number(b.expires_in) || 1800) * 1000 }; }
  // true once the person has said yes on Twitch's page
  async finish(device) { const { ok, b } = await this._form('token', { scopes: SCOPE, device_code: device, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }); if (!ok) { if (/pending|slow_down/i.test(b.message || b.error || '')) return false; throw wait('That code no longer works. Start again to get a new one.'); } this._keep(b); const me = (await this.api('users')).data?.[0]; if (!me) throw wait('Twitch did not say who signed in. Try again.'); Object.assign(this.t, { id: s(me.id, 20), login: s(me.login, 25), name: s(me.display_name, 40) }); this.save(this.t); return true; }
  _keep(b) { this.t = { ...this.t, access: b.access_token, refresh: b.refresh_token, until: this.now() + (Number(b.expires_in) || 14400) * 1000 }; this.save(this.t); }
  // Each renewal can be used once, so two requests at the same moment share one
  _renew() { return this.renewing ||= this._form('token', { grant_type: 'refresh_token', refresh_token: this.t.refresh }).then(({ ok, status, b }) => { if (!ok) { if (status === 400 || status === 401) { this.t = null; this.save(null); throw Object.assign(wait('Twitch asks you to sign in again.'), { again: true }); } throw wait('Twitch is not answering right now.'); } this._keep(b); }).finally(() => { this.renewing = null; }); }
  async api(path, q = {}, again = true) {
    if (!this.t?.access) throw wait('Sign in to Twitch first.'); if (this.now() > this.t.until - 60e3) await this._renew(); const p = new URLSearchParams(); for (const [k, v] of Object.entries(q)) for (const x of [].concat(v)) if (x !== null && x !== undefined) p.append(k, x);
    let r; try { r = await this.get(`https://api.twitch.tv/helix/${path}?${p}`, { headers: { 'client-id': this.client, authorization: `Bearer ${this.t.access}` }, signal: AbortSignal.timeout(12000) }); } catch { throw wait('Twitch did not answer. Check your internet connection and try again.'); }
    if (r.status === 401 && again) { await this._renew(); return this.api(path, q, false); } if (r.status === 429) throw wait('Twitch asks for a short break. Try again in a minute.'); if (!r.ok) throw wait('Twitch is not answering right now.'); return json(r, 4e6);
  }
  async signOut() { const t = this.t; this.t = null; this.save(null); if (t?.access) await this._form('revoke', { token: t.access }).catch(() => { }); }
  async followed() { return ((await this.api('streams/followed', { user_id: this.t.id, first: 60 })).data || []).map(stream); }
  async top(game, lang) { return ((await this.api('streams', { first: 40, game_id: game, language: lang })).data || []).map(stream); }
  async games() { return ((await this.api('games/top', { first: 40 })).data || []).map(g => ({ id: s(g.id, 20), name: s(g.name, 80), art: pic(g.box_art_url, 285, 380) })); }
  async search(q) { return ((await this.api('search/channels', { query: q, first: 30 })).data || []).map(c => ({ login: s(c.broadcaster_login, 25), name: s(c.display_name, 40), title: s(c.title, 160), game: s(c.game_name, 80), live: !!c.is_live, face: pic(c.thumbnail_url, 300, 300) })).sort((a, b) => b.live - a.live); }
  async live(logins) { const l = [...new Set(logins)].filter(n => NAME.test(n)).slice(0, 100); return l.length ? ((await this.api('streams', { first: 100, user_login: l })).data || []).map(stream) : []; }
  async channel(login) { const u = (await this.api('users', { login })).data?.[0]; if (!u) throw wait('That channel was not found on Twitch.'); const [l, v] = await Promise.all([this.live([login]), this.api('videos', { user_id: u.id, first: 24, type: 'archive' }).then(r => (r.data || []).map(video), () => [])]); return { login, name: s(u.display_name, 40), about: s(u.description, 400), face: pic(u.profile_image_url, 300, 300), live: l[0] || null, videos: v }; }
}
// ---- reading a chat, without an account ----
const unesc = v => v.replace(/\\(.)/g, (_m, c) => ({ s: ' ', ':': ';', r: '', n: ' ', '\\': '\\' }[c] ?? c));
function readChat(line) {
  const m = /^(?:@(\S+) )?:(\w+)!\S+ PRIVMSG #(\w+) :(.*)$/.exec(line); if (!m) return null; const tags = Object.fromEntries((m[1] || '').split(';').map(t => { const i = t.indexOf('='); return [t.slice(0, i), unesc(t.slice(i + 1))]; })); let text = m[4]; const me = /^\u0001ACTION (.*)\u0001$/.exec(text); if (me) text = me[1];
  const chars = [...text], at = (tags.emotes || '').split('/').flatMap(e => { const [id, r] = e.split(':'); return !r || !/^[\w]+$/.test(id) ? [] : r.split(',').map(x => { const [a, b] = x.split('-').map(Number); return { id, a, b }; }); }).filter(e => e.b >= e.a && e.b < chars.length).sort((x, y) => x.a - y.a), parts = []; let i = 0;
  for (const e of at) { if (e.a < i) continue; if (e.a > i) parts.push({ t: chars.slice(i, e.a).join('') }); parts.push({ e: `https://static-cdn.jtvnw.net/emoticons/v2/${e.id}/default/dark/2.0`, t: chars.slice(e.a, e.b + 1).join('') }); i = e.b + 1; } if (i < chars.length) parts.push({ t: chars.slice(i).join('').slice(0, 300) });
  return { name: s(tags['display-name'] || m[2], 40), color: /^#[0-9a-f]{6}$/i.test(tags.color || '') ? tags.color : null, parts: parts.slice(0, 40) };
}
class Chat {
  constructor(on, Socket = globalThis.WebSocket, url = 'wss://irc-ws.chat.twitch.tv:443') { Object.assign(this, { on, Socket, url }); }
  join(channel) {
    this.leave(); if (!NAME.test(channel)) return; const run = this.run = {}; let pause = 2000;
    const open = () => { if (this.run !== run) return; const w = this.w = new this.Socket(this.url); w.onopen = () => { pause = 2000; w.send('CAP REQ :twitch.tv/tags'); w.send(`NICK justinfan${10000 + Math.floor(Math.random() * 80000)}`); w.send(`JOIN #${channel.toLowerCase()}`); }; w.onmessage = e => { if (this.run !== run) return; for (const l of String(e.data).slice(0, 2e5).split('\r\n')) { if (l.startsWith('PING')) { w.send('PONG' + l.slice(4)); continue; } const m = readChat(l); if (m?.parts.length) this.on(m); } }; w.onerror = () => { }; w.onclose = () => { if (this.run === run) { this.timer = setTimeout(open, pause); this.timer.unref?.(); pause = Math.min(pause * 2, 60e3); } }; }; open();
  }
  leave() { this.run = null; clearTimeout(this.timer); try { this.w?.close(); } catch { /* already closed */ } this.w = null; }
}
module.exports = { Twitch, Chat, readChat, channelOf, NAME };
