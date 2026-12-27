'use strict';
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
    length: /\d:\d/.test(length) ? length : '', duration: seconds(length), live: /"style":"LIVE"/.test(overlays),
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
    live: badges.some(b => /^live$/i.test(b)), watched: pct ? Number(pct[1]) : 0, thumb: thumb(l.contentId),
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
      if (k === 'videoRenderer' || k === 'gridVideoRenderer' || k === 'compactVideoRenderer') push(fromRenderer(v));
      else if (k === 'lockupViewModel') push(fromLockup(v));
      else walk(v, d + 1);
    }
  })(data, 0);
  return out;
}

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
  async related(id) { return extractVideos(pageData(await this._page(`/watch?v=${encodeURIComponent(id)}`)).contents || {}).filter(v => v.id !== id).slice(0, 30); }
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
