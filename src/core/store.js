'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { open, expire, tidyRows, writeWhole, LATEST } = require('./migrations');
const vault = require('./vault'), COLORS = ['#ffb52e', '#ff6f91', '#4fd1c5', '#7aa2ff', '#c792ff', '#9be15d'];

const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const weekKey = d => { const s = new Date(d); s.setDate(s.getDate() - s.getDay()); return dayKey(s); };
// A small square photo, already cut to size by the profile screen
const goodPic = x => typeof x === 'string' && x.length < 200e3 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(x);
class Store {
  // numbered: the data is upgraded step by step and older files are kept as a way back (see migrations.js)
  constructor(file, { numbered = false, now = Date.now() } = {}) {
    this.file = file; this.data = { version: numbered ? LATEST : 1, addons: [], authKey: null, profiles: [] };
    if (!numbered) { // the phone app, as before
      try { Object.assign(this.data, JSON.parse(fs.readFileSync(file, 'utf8'))); tidyRows(this.data); }
      catch (e) { if (e.code !== 'ENOENT') try { fs.copyFileSync(file, file + '.damaged'); } catch { } if (e.code !== 'ENOENT' || fs.existsSync(file + '.bak')) try { Object.assign(this.data, JSON.parse(fs.readFileSync(file + '.bak', 'utf8'))); this.restored = true; tidyRows(this.data); } catch { } }
      return;
    }
    const o = open(file, { now }); this.file = o.file; if (o.data) Object.assign(this.data, o.data); this.restored = o.restored; this.upgraded = !!o.upgraded;
    // Written at once, so the upgrade is done only when it is safely on the disk. If that fails, the old file still has everything and the next start tries again
    if (o.upgraded || o.joined) try { this.save(); } catch { this.soon(); }
    try { if (expire(file, this.data, { now })) this.save(); } catch { /* the next start */ }
  }
  save() {
    clearTimeout(this.t); this.t = null;
    // Once a day the file as it was is set aside, if it is whole
    if (Date.now() - (this.backed || 0) > 864e5) { this.backed = Date.now(); try { const b = this.file + '.bak', old = fs.statSync(b, { throwIfNoEntry: false }); if (!old || Date.now() - old.mtimeMs > 864e5) { const t = fs.readFileSync(this.file, 'utf8'); if (JSON.parse(t).profiles?.length) writeWhole(b, t); } } catch { } }
    writeWhole(this.file, vault.text(this.data)); // on the disk for certain before it takes the old one's place, so a power failure never leaves half a file
  }
  // A full disk or a busy file: what is there stays whole, and saving is tried again
  soon(after = 1500) { this.t ||= setTimeout(() => { try { this.save(); } catch { this.soon(20000); } }, after); }
  flush() { if (this.t) try { this.save(); } catch { /* the file on the disk stays as it was */ } }

  profile(id) { return this.data.profiles.find(p => p.id === id); }
  createProfile({ name, color, fresh, pic }) {
    name = String(name || '').trim().slice(0, 24);
    if (!name) throw new Error('Give the profile a name.');
    if (this.data.profiles.length >= 6) throw new Error('Six profiles is the limit. Delete one to add another.');
    const used = this.data.profiles.map(p => p.color);
    const p = { id: crypto.randomUUID(), name, color: COLORS.includes(color) ? color : COLORS.find(c => !used.includes(c)) || COLORS[0], maxResolution: 0, progress: {}, list: [], follows: [] };
    if (goodPic(pic)) p.pic = pic;
    if (fresh) p.fresh = true; // not walked through setup yet
    this.data.profiles.push(p); this.save(); return p;
  }
  updateProfile(id, patch) {
    const p = this.profile(id);
    if (patch.name?.trim()) p.name = patch.name.trim().slice(0, 24);
    if (COLORS.includes(patch.color)) p.color = patch.color;
    if ([0, 720, 1080, 2160].includes(patch.maxResolution)) p.maxResolution = patch.maxResolution; if (['auto', 'always', 'never'].includes(patch.hdr)) p.hdr = patch.hdr; if (['fast', 'balanced', 'best'].includes(patch.aim)) p.aim = patch.aim;
    if (['auto', 'ask', 'off'].includes(patch.skip)) p.skip = patch.skip; if (typeof patch.noFiller === 'boolean') { p.noFiller = patch.noFiller; delete p.filler; } // the same for every anime again
    if (['large', 'medium', 'small'].includes(patch.hero)) p.hero = patch.hero;
    if (typeof patch.pip === 'boolean') p.pip = patch.pip;
    if (patch.pic === null) delete p.pic; else if (goodPic(patch.pic)) p.pic = patch.pic;
    if (['english', 'original'].includes(patch.lang)) p.lang = patch.lang; if ('langAnime' in patch) p.langAnime = ['english', 'original'].includes(patch.langAnime) ? patch.langAnime : null;
    if (['classic', 'live', 'bookshop', 'rooftop', 'clean', 'kids', 'kidspace'].includes(patch.theme)) p.theme = patch.theme;
    if (['theme', 'original', 'travel', 'vintage'].includes(patch.posters)) p.posters = patch.posters;
    if (['auto', 'dawn', 'day', 'dusk', 'night'].includes(patch.shopHour)) p.shopHour = patch.shopHour; if (['off', 'app', 'title'].includes(patch.discord)) p.discord = patch.discord === 'off' ? null : patch.discord; if (typeof patch.shopWeather === 'boolean') p.shopWeather = patch.shopWeather; if (['on', 'quiet', 'off'].includes(patch.hello)) p.hello = patch.hello; for (const k of ['receipts', 'chime']) if (typeof patch[k] === 'boolean') p[k] = patch[k];
    if (patch.rows && ['home', 'series', 'movie', 'youtube'].includes(patch.rows.page)) { const ids = l => [...new Set((Array.isArray(l) ? l : []).filter(x => typeof x === 'string' && x.length < 140))].slice(0, 150), v = { order: ids(patch.rows.order), off: ids(patch.rows.off), on: ids(patch.rows.on) }; p.rows = { ...p.rows, [patch.rows.page]: v }; if (!v.order.length && !v.off.length && !v.on.length) delete p.rows[patch.rows.page]; }
    if (Array.isArray(patch.hidden)) p.hidden = patch.hidden.filter(x => ['series', 'movie', 'live', 'sports', 'youtube', 'twitch', 'music', 'list'].includes(x));
    if (Array.isArray(patch.services)) { const { IDS } = require('./services'); p.services = IDS.filter(x => patch.services.includes(x)); }
    if (typeof patch.even === 'boolean') p.even = patch.even; if (typeof patch.padFull === 'boolean') p.padFull = patch.padFull; if (['auto', '1080', '720', '480'].includes(patch.tvQuality)) p.tvQuality = patch.tvQuality; if (typeof patch.votes === 'boolean') p.votes = patch.votes; if (typeof patch.ask === 'boolean') p.ask = patch.ask;
    if (['theme', 'light', 'dark', 'system'].includes(patch.tone)) p.tone = patch.tone; if (Number.isFinite(patch.sideWidth)) p.sideWidth = Math.min(900, Math.max(300, Math.round(patch.sideWidth)));
    if (typeof patch.sidebar === 'boolean') p.sidebar = patch.sidebar;
    this.save(); return p;
  }
  removeProfile(id) { this.data.profiles = this.data.profiles.filter(p => p.id !== id); this.save(); }

  // rec: {key, kind:'title'|'youtube', time, duration, ...what is needed to resume}
  setProgress(id, rec) {
    const p = this.profile(id); if (!p || !rec?.key) return;
    p.progress[rec.key] = { ...p.progress[rec.key], ...rec, at: Date.now() };
    if (rec.kind === 'youtube' && rec.time > 5) require('./history').add(p, rec.video, rec.time, rec.duration);
    const all = Object.values(p.progress).sort((a, b) => b.at - a.at);
    if (all.length > 300) p.progress = Object.fromEntries(all.slice(0, 300).map(r => [r.key, r]));
    this.soon();
  }
  forgetProgress(id, key) { delete this.profile(id).progress[key]; this.save(); }
  continueWatching(id) {
    const all = Object.values(this.profile(id).progress);
    // A show stays in the row between episodes: moving to the next one resets the time, not the interest.
    const started = new Set(all.filter(r => r.kind === 'mark' && r.time > 20).map(r => r.ref));
    return all.filter(r => r.kind !== 'mark')
      .filter(r => r.next || ((r.time > 20 || (r.kind === 'title' && started.has(r.item?.ref))) && (!r.duration || r.time / r.duration < 0.93)))
      .sort((a, b) => b.at - a.at).slice(0, 30);
  }
  // Shows whose latest watched episode is finished with nothing queued after it
  finishedShows(id) {
    return Object.values(this.profile(id).progress).filter(r => r.kind === 'title' && r.video && !r.next && r.duration && r.time / r.duration > 0.9).sort((a, b) => b.at - a.at).slice(0, 25);
  }
  queueNext(id, key, video) { const r = this.profile(id)?.progress[key]; if (!r) return; Object.assign(r, { video, next: true, time: 0, duration: 0 }); this.soon(); }
  // what: {key, kind:'title'|'youtube'|'channel', item|video|channel}; value 1 likes, -1 dislikes, 0 clears
  rate(id, what, value) {
    const p = this.profile(id), all = p.ratings ||= {}; delete all[what.key];
    if (value === 1 || value === -1) all[what.key] = { ...what, value, at: Date.now() };
    const old = Object.values(all).filter(r => r.kind !== 'channel').sort((a, b) => b.at - a.at).slice(1500); for (const r of old) delete all[r.key];
    this.save(); return all[what.key]?.value || 0;
  }
  // Real seconds spent watching, kept per day so the totals follow the calendar
  // kind: 't' for shows and movies, 'y' for YouTube. what: a title's ref, or 'yt:' and the kind of video; may come later than the seconds do
  addWatch(id, kind, secs, now = new Date(), what = null) {
    const p = this.profile(id); if (!p || !(secs > 0)) return; const r = n => Math.round(n * 10) / 10;
    const all = p.watch ||= {}, k = dayKey(now), d = all[k] ||= { t: 0, y: 0 }; d[kind] = r(d[kind] + secs); if (kind === 't' && what && !what.startsWith('movie|')) d.s = r((d.s || 0) + secs); if (what) this.addWhat(id, what, secs, k);
    const days = Object.keys(all); if (days.length > 800) delete all[days.sort()[0]]; this.soon();
  }
  addWhat(id, what, secs, day = dayKey(new Date())) { const d = this.profile(id)?.watch?.[day]; if (!d) return; d.k ||= {}; d.k[what] = Math.round(((d.k[what] || 0) + secs) * 10) / 10; this.soon(); }
  // Everything watched in 'today', 'week', 'month' or 'year', longest first
  watchDetails(id, span, now = new Date()) {
    const p = this.profile(id), today = dayKey(now), sunday = weekKey(now), keep = { today: k => k === today, week: k => k >= sunday && k <= today, month: k => k.slice(0, 7) === today.slice(0, 7), year: k => k.slice(0, 4) === today.slice(0, 4) }[span]; if (!keep) return null;
    const sum = {}; let total = 0; for (const [k, d] of Object.entries(p.watch || {})) if (keep(k)) { total += d.t + d.y; for (const [w, s] of Object.entries(d.k || {})) sum[w] = (sum[w] || 0) + s; }
    const items = Object.entries(sum).filter(x => x[1] >= 30).sort((a, b) => b[1] - a[1]).map(([key, secs]) => key.startsWith('yt:') ? { key, kind: 'youtube', name: key.slice(3), secs } : { key, kind: key.startsWith('movie|') ? 'movie' : 'show', name: p.known?.[key]?.name || 'Something you watched', secs, item: p.known?.[key] || null });
    return { total, items, before: Math.max(0, total - Object.values(sum).reduce((a, b) => a + b, 0)) };
  }
  remember(id, item) { const p = this.profile(id); if (!item?.ref || p.known?.[item.ref]) return; const { ref, type, name, imdb, ids, poster, background, genres, year, live } = item; p.known = { ...p.known, [ref]: { ref, type, name, imdb, ids, poster, background, genres, year, live } }; const all = Object.keys(p.known); if (all.length > 600) { const used = new Set(Object.values(p.watch || {}).flatMap(d => Object.keys(d.k || {}))); for (const k of all) if (!used.has(k) && k !== ref) delete p.known[k]; } }
  watchStats(id, now = new Date()) {
    const all = this.profile(id)?.watch || {}, sum = keep => Object.entries(all).filter(([k]) => keep(k)).reduce((a, [, d]) => ({ t: a.t + d.t, y: a.y + d.y, s: a.s + (d.s || 0) }), { t: 0, y: 0, s: 0 });
    const today = dayKey(now), sunday = weekKey(now), best = by => { const m = new Map(); for (const [k, d] of Object.entries(all)) m.set(by(k), (m.get(by(k)) || 0) + d.t + d.y); return Math.max(0, ...m.values()); };
    // A tub is full at a normal amount, or at this profile's own record once that is higher
    const make = (keep, hours, by) => ({ ...sum(keep), full: Math.max(hours * 3600, best(by)) });
    return { today: make(k => k === today, 4, k => k), week: make(k => k >= sunday && k <= today, 20, k => weekKey(new Date(k + 'T12:00'))), month: make(k => k.slice(0, 7) === today.slice(0, 7), 60, k => k.slice(0, 7)), year: make(k => k.slice(0, 4) === today.slice(0, 4), 500, k => k.slice(0, 4)) };
  }
  // item: a title to tell this profile about when it comes out. events: what is known to be coming
  remind(id, item, on, events = [], now = Date.now()) {
    const p = this.profile(id), all = p.reminders ||= {}; if (!on) { delete all[item.ref]; this.save(); return false; }
    const { ref, type, name, imdb, ids, poster, background, genres, year } = item; if (!all[ref] && Object.keys(all).length >= 200) throw new Error('You can have up to 200 reminders. Turn one off first.');
    all[ref] = { ref, item: { ref, type, name, imdb, ids, poster, background, genres, year }, at: now, events: events.slice(0, 60) }; p.dismissed = (p.dismissed || []).filter(k => !k.includes(`drop:${ref}|`)); this.save(); return true;
  }
  dismissAlert(id, key) { const p = this.profile(id); p.dismissed = [key, ...(p.dismissed || []).filter(k => k !== key)].slice(0, 300); this.save(); }
  // kind: 'youtube' (keywords), 'titles' (an idea such as funny 90s movies) or 'service' (words is the service's id). page: where it shows
  saveCustomRow(id, { id: rowId, name, words, kind = 'youtube', page = 'youtube' }) {
    const p = this.profile(id), rows = p.customRows ||= []; words = String(words || '').replace(/\s+/g, ' ').trim().slice(0, 200); name = String(name || '').trim().slice(0, 40);
    if (!['youtube', 'titles', 'service'].includes(kind) || !['home', 'series', 'movie', 'youtube'].includes(page) || page === 'youtube' && kind !== 'youtube') throw new Error('That row cannot go there.');
    if (kind === 'service') { const S = require('./services'), [sid, c] = words.split('@'), s = S.SERVICES.find(x => x.id === sid); if (!s) throw new Error('Choose a streaming service.'); words = c && c !== 'US' && S.COUNTRIES.includes(c) ? `${sid}@${c}` : sid; name ||= words === sid ? `Trending on ${s.name}` : `${s.name}, ${new Intl.DisplayNames(['en'], { type: 'region' }).of(c)}`; }
    if (!/[\p{L}\p{N}]/u.test(words)) throw new Error('Type at least one keyword.');
    name ||= words[0].toUpperCase() + words.slice(1, 60);
    let row = rows.find(r => r.id === rowId); if (row) Object.assign(row, { name, words, kind, page });
    else { if (rows.length >= 24) throw new Error('You can have up to 24 custom rows. Delete one first.'); rows.push(row = { id: crypto.randomUUID(), name, words, kind, page }); }
    this.save(); return row;
  }
  removeCustomRow(id, rowId) { const p = this.profile(id); p.customRows = (p.customRows || []).filter(r => r.id !== rowId); this.save(); }
  toggleList(id, item) {
    const p = this.profile(id), i = p.list.findIndex(x => x.ref === item.ref);
    if (i >= 0) p.list.splice(i, 1); else p.list.unshift(item);
    this.save(); return i < 0;
  }
  toggleFollow(id, ch) {
    const p = this.profile(id), i = p.follows.findIndex(x => x.id === ch.id);
    if (i >= 0) p.follows.splice(i, 1); else p.follows.push({ id: ch.id, name: ch.name });
    this.save(); return i < 0;
  }
}
module.exports = { Store, COLORS };
