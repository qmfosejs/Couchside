'use strict';
const { mixOf } = require('./music');
// Reads YouTube's own pages with the profile's signed-in session. Shorts are dropped everywhere.

const text = t => !t ? '' : typeof t === 'string' ? t : t.content || t.simpleText || (t.runs || []).map(r => r.text).join('');

function find(node, key, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 24) return undefined;
  if (!Array.isArray(node) && node[key] !== undefined) return node[key];
  for (const v of Object.values(node)) { const r = find(v, key, depth + 1); if (r !== undefined) return r; }
  return undefined;
}
const seconds = s => /^\d+(:\d{1,2}){1,3}$/.test(s) ? s.split(':').reduce((a, b) => a * 60 + Number(b), 0) : 0;
const thumb = id => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

function fromRenderer(r) {
  if (!r.videoId) return null;
  const overlays = JSON.stringify(r.thumbnailOverlays || []);
  if (/"style":"SHORTS"/.test(overlays) || find(r.navigationEndpoint, 'reelWatchEndpoint') || /"url":"\/shorts\//.test(JSON.stringify(r.navigationEndpoint || {}))) return null;
  if (r.upcomingEventData || /"style":"UPCOMING"/.test(overlays)) return null;
  const owner = r.ownerText || r.longBylineText || r.shortBylineText;
  const pct = /"percentDurationWatched":(\d+)/.exec(overlays);
  const length = text(r.lengthText) || text(find(r.thumbnailOverlays, 'thumbnailOverlayTimeStatusRenderer')?.text);
  return {
    id: r.videoId, title: text(r.title), channel: text(owner), channelId: find(owner, 'browseId') || null,
    published: text(r.publishedTimeText), views: text(r.viewCountText) || text(r.shortViewCountText),
    length: /\d:\d/.test(length) ? length : '', duration: seconds(length), live: /"style":"LIVE"/.test(overlays), ...(length && { music: /"iconType":"MUSIC"/.test(overlays) }), // YouTube's own note on songs
    watched: pct ? Number(pct[1]) : 0, thumb: thumb(r.videoId),
  };
}

function fromLockup(l) {
  if (l.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO' || !l.contentId) return null;
  const raw = JSON.stringify(l);
  if (/"reelWatchEndpoint"|"url":"\/shorts\//.test(raw)) return null;
  const image = JSON.stringify(l.contentImage || {});
  const badges = [...image.matchAll(/"text":"([^"]+)"/g)].map(m => m[1]);
  if (badges.some(b => /^(shorts|upcoming)$/i.test(b))) return null;
  const meta = l.metadata?.lockupMetadataViewModel || {};
  const parts = (find(meta, 'metadataRows') || []).flatMap(r => (r.metadataParts || []).map(p => text(p.text))).filter(Boolean);
  const length = badges.find(b => /^\d+(:\d{2})+$/.test(b)) || '';
  const pct = /"startPercent":(\d+)/.exec(image);
  const isWhen = p => /\bago$|^streamed|^premiered/i.test(p), isViews = p => /^(no|[\d.,]+\s?[KMB]?)( views?| watching)?$/i.test(p);
  return {
    id: l.contentId, title: text(meta.title), channel: parts.find(p => !isWhen(p) && !isViews(p)) || '',
    channelId: /"browseId":"(UC[\w-]{22})"/.exec(raw)?.[1] || null,
    published: parts.find(isWhen) || '', views: parts.find(isViews) || '', length, duration: seconds(length),
    live: badges.some(b => /^live$/i.test(b)), ...(length && { music: /"imageName":"MUSIC/.test(image) }), watched: pct ? Number(pct[1]) : 0, thumb: thumb(l.contentId),
  };
}

function extractVideos(data) {
  const out = [], seen = new Set();
  const push = v => { if (v && v.title && !seen.has(v.id) && !/#shorts?\b/i.test(v.title)) { seen.add(v.id); out.push(v); } };
  (function walk(n, d) {
    if (!n || typeof n !== 'object' || d > 40) return;
    if (Array.isArray(n)) { for (const x of n) walk(x, d + 1); return; }
    for (const [k, v] of Object.entries(n)) {
      if (/^(reel|shorts)/i.test(k) || k === 'adSlotRenderer' || k === 'promotedVideoRenderer') continue;
      if (k === 'richShelfRenderer' && v.isShorts) continue;
      if (k === 'videoRenderer' || k === 'playlistVideoRenderer' || k === 'gridVideoRenderer' || k === 'compactVideoRenderer') push(fromRenderer(v));
      else if (k === 'lockupViewModel') push(fromLockup(v));
      else walk(v, d + 1);
    }
  })(data, 0);
  return out;
}

// Everything under one kind of key, in page order
function every(data, key) { const out = []; (function walk(n, d) { if (!n || typeof n !== 'object' || d > 40) return; if (Array.isArray(n)) { for (const x of n) walk(x, d + 1); return; } for (const [k, v] of Object.entries(n)) { if (k === key) out.push(v); else walk(v, d + 1); } })(data, 0); return out; }
const big = l => [...(l || [])].sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url || null, web = u => u ? u.replace(/^\/\//, 'https://') : null;
function extractPlaylists(data) {
  const out = every(data, 'lockupViewModel').filter(l => /PLAYLIST|PODCAST/.test(l.contentType || '') && l.contentId).map(l => ({ id: l.contentId, title: text(l.metadata?.lockupMetadataViewModel?.title), thumb: web(big(find(l.contentImage, 'sources'))), count: /"text":"([\d,.]+ (?:videos?|episodes?))"/i.exec(JSON.stringify(l.contentImage || {}))?.[1] || '' }));
  for (const k of ['gridPlaylistRenderer', 'playlistRenderer']) for (const r of every(data, k)) if (r.playlistId) out.push({ id: r.playlistId, title: text(r.title), thumb: web(big(find(r.thumbnail || r.thumbnails, 'thumbnails') || r.thumbnail?.thumbnails)), count: text(r.videoCountText) || text(r.videoCountShortText) });
  const seen = new Set(); return out.filter(p => p.title && !/\bshorts\b/i.test(p.title) && !seen.has(p.id) && seen.add(p.id));
}
function channelHead(data) {
  const m = data.metadata?.channelMetadataRenderer || {}, head = data.header || {}, rows = (find(head, 'metadataRows') || []).flatMap(r => (r.metadataParts || []).map(p => text(p.text))).filter(Boolean);
  const tabs = (data.contents?.twoColumnBrowseResultsRenderer?.tabs || []).map(t => t.tabRenderer?.title).filter(Boolean);
  return { id: m.externalId || null, name: m.title || '', about: (m.description || '').slice(0, 600), avatar: web(big(m.avatar?.thumbnails)), banner: web(big(head.pageHeaderRenderer?.content?.pageHeaderViewModel?.banner?.imageBannerViewModel?.image?.sources)), fans: rows.find(r => /subscriber/i.test(r)) || text(find(head, 'subscriberCountText')) || '', tabs };
}
// The parts a video is cut into: the ones YouTube lists, or else the times written in its description
const stamp = /^\W{0,3}((?:\d{1,2}:)?\d{1,2}:\d{2})\W{0,4}\s*(.+)$/, stampEnd = /^(.+?)\s*\W{0,4}((?:\d{1,2}:)?\d{1,2}:\d{2})\W{0,3}$/;
function chaptersOf(data) {
  const put = l => { const by = new Map(); for (const c of l) if (c.title && Number.isFinite(c.start) && !by.has(c.start)) by.set(c.start, c); return [...by.values()].sort((a, b) => a.start - b.start).slice(0, 200); };
  const said = put(every(data, 'macroMarkersListItemRenderer').map(r => ({ title: text(r.title), start: Number(find(r.onTap, 'startTimeSeconds') ?? seconds(text(r.timeDescription))), thumb: web(big(r.thumbnail?.thumbnails)) }))); if (said.length > 1) return said;
  const about = text(find(data, 'attributedDescription')) || text(find(data, 'videoSecondaryInfoRenderer')?.description); const l = put(about.split('\n').map(x => { const t = x.trim(), a = stamp.exec(t); if (a) return { title: a[2].slice(0, 120), start: seconds(a[1]) }; const b = stampEnd.exec(t); return b ? { title: b[1].slice(0, 120), start: seconds(b[2]) } : {}; }).map(c => ({ ...c, thumb: null })));
  return l.length > 2 && l[0].start === 0 ? l : [];
}
const pages = new Map(); // watch pages read a moment ago, since comments, chapters and what is next all come from the same one
function pageData(html) {
  const at = html.search(/(?:var ytInitialData|window\["ytInitialData"\])\s*=\s*/);
  if (at < 0) throw new Error('YouTube sent a page this app could not read. Try again in a minute.');
  const start = html.indexOf('{', at);
  let depth = 0, inStr = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inStr) { if (c === '\\') i++; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return JSON.parse(html.slice(start, i + 1));
  }
  throw new Error('YouTube sent an incomplete page. Try again.');
}

class YouTube {
  // fetchPage(url) must use the profile's own cookies
  constructor(fetchPage) { this.fetchPage = fetchPage; }
  async _page(path) { return this.fetchPage(`https://www.youtube.com${path}${path.includes('?') ? '&' : '?'}hl=en`); }
  async search(q) { return extractVideos(pageData(await this._page(`/results?search_query=${encodeURIComponent(q)}&sp=EgIQAQ%253D%253D`))).slice(0, 40); }
  _watch(id) { const was = pages.get(id); if (was && Date.now() - was.at < 6e5) return was.data; const data = this._page(`/watch?v=${encodeURIComponent(id)}`).then(pageData); pages.set(id, { at: Date.now(), data }); data.catch(() => pages.delete(id)); if (pages.size > 6) pages.delete(pages.keys().next().value); return data; }
  async chapters(id) { return chaptersOf(await this._watch(id)); }
  async channel(id, tab = 'videos', q = '') {
    if (!/^(UC[\w-]{22}|@[\w.%-]{2,90}|(c|user)\/[\w.%-]{1,90})$/.test(id)) throw new Error('This channel could not be found.'); const path = tab === 'search' ? `/search?query=${encodeURIComponent(q.slice(0, 100))}` : `/${{ live: 'streams', playlists: 'playlists' }[tab] || 'videos'}`, data = pageData(await this._page(`/${/^UC/.test(id) ? 'channel/' : ''}${id}${path}`)), head = channelHead(data); head.id ||= /^UC/.test(id) ? id : null;
    return { ...head, ...(tab === 'playlists' ? { playlists: extractPlaylists(data.contents) } : { videos: extractVideos(data.contents).map(v => ({ ...v, channel: head.name || v.channel, channelId: head.id })) }) };
  }
  async playlist(id) { if (!/^[\w-]{10,60}$/.test(id)) throw new Error('This playlist could not be found.'); return extractVideos(pageData(await this._page(`/playlist?list=${encodeURIComponent(id)}`)).contents).slice(0, 100); }
  // YouTube's own mix around one song
  async mix(id) { return mixOf(pageData(await this._page(`/watch?v=${encodeURIComponent(id)}&list=RD${encodeURIComponent(id)}`))); }
  async related(id) { return extractVideos((await this._watch(id)).contents || {}).filter(v => v.id !== id).slice(0, 30); }
  async channelUploads(channel) {
    const xml = await this.fetchPage(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channel.id)}`).catch(() => ''); if (/<feed|<entry>/.test(xml)) return parseFeed(xml, channel);
    // The feed does not answer: the channel's own page has the same videos
    return extractVideos(pageData(await this._page(`/channel/${encodeURIComponent(channel.id)}/videos`))).slice(0, 15).map(v => ({ ...v, channel: channel.name, channelId: channel.id, date: agoTime(v.published) }));
  }
}

// “3 days ago”, as a moment
const agoTime = (t, now = Date.now()) => { const m = /(\d+)\s*(second|minute|hour|day|week|month|year)/i.exec(t || ''); return m ? now - m[1] * { second: 1e3, minute: 6e4, hour: 36e5, day: 864e5, week: 6048e5, month: 26298e5, year: 315576e5 }[m[2].toLowerCase()] : /live|watching/i.test(t || '') ? now : now - 30 * 864e5; };
const unxml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
function parseFeed(xml, channel) {
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => {
    const g = re => unxml(re.exec(e)?.[1] || '');
    if (/href="[^"]*\/shorts\//.test(e)) return null;
    const id = g(/<yt:videoId>([^<]+)/), date = new Date(g(/<published>([^<]+)/));
    const title = g(/<title>([^<]*)/);
    if (!id || /#shorts?\b/i.test(title)) return null;
    return { id, title, channel: channel.name, channelId: channel.id, date: date.getTime(), published: ago(date), views: '', length: '', duration: 0, live: false, watched: 0, thumb: thumb(id) };
  }).filter(Boolean);
}
function ago(d) {
  const h = (Date.now() - d) / 36e5;
  const f = (n, u) => `${Math.floor(n)} ${u}${Math.floor(n) === 1 ? '' : 's'} ago`;
  return h < 1 ? 'Just now' : h < 24 ? f(h, 'hour') : h < 24 * 7 ? f(h / 24, 'day') : h < 24 * 30 ? f(h / 168, 'week') : h < 24 * 365 ? f(h / 730, 'month') : f(h / 8760, 'year');
}

// Newest videos across many channels, a few requests at a time, remembering each channel for ten minutes.
const feeds = new Map();
async function newest(yt, channels, limit = 60) {
  const queue = [...channels], all = []; let failed = 0;
  await Promise.all(Array.from({ length: 10 }, async () => {
    for (let c; (c = queue.shift());) {
      const hit = feeds.get(c.id);
      if (hit && hit.until > Date.now()) { all.push(...hit.videos); continue; }
      try { const videos = await yt.channelUploads(c); feeds.set(c.id, { videos, until: Date.now() + 10 * 60e3 }); all.push(...videos); } catch { failed++; if (hit) all.push(...hit.videos); }
    }
  }));
  return { videos: all.sort((a, b) => b.date - a.date).slice(0, limit), failed };
}

module.exports = { ago, newest, YouTube, extractVideos, pageData, parseFeed, agoTime };
