'use strict';
// YouTube videos watched in Couchside, plus any brought in from a Google Takeout file. Google gives apps no access to the history on its own site.
const MAX = 2000, SHORT = /#shorts?\b/i, words = q => String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
const slim = ({ id, title, channel, channelId, length, duration }) => Object.fromEntries(Object.entries({ id, title, channel, channelId, length, duration }).filter(x => x[1]));
function trim(p) { const all = Object.values(p.seen); if (all.length > MAX) p.seen = Object.fromEntries(all.sort((a, b) => b.at - a.at).slice(0, MAX).map(r => [r.video.id, r])); }
function add(p, video, time, duration, at = Date.now()) { if (!video?.id || !video.title) return; p.seen ||= {}; const cat = p.seen[video.id]?.cat; p.seen[video.id] = { ...(cat && { cat }), at, time: Math.round(time) || 0, duration: Math.round(duration) || 0, video: slim(video) }; trim(p); }
const day = t => new Date(t).toDateString();
function when(at, now = Date.now()) { return day(at) === day(now) ? 'Watched today' : day(at) === day(now - 864e5) ? 'Watched yesterday' : `Watched ${new Date(at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(new Date(at).getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' }) })}`; }
// Newest first. Every word typed has to be in the title or the channel's name
function find(p, q, n = 60, from = 0) {
  const w = words(q), all = Object.values(p.seen || {}).filter(r => { const t = `${r.video.title} ${r.video.channel || ''}`.toLowerCase(); return w.every(x => t.includes(x)); }).sort((a, b) => b.at - a.at);
  return { total: all.length, videos: all.slice(from, from + n).map(r => { const pct = r.duration ? Math.min(100, r.time / r.duration * 100) : 0; return { ...r.video, thumb: `https://i.ytimg.com/vi/${r.video.id}/mqdefault.jpg`, published: when(r.at), watched: pct, resume: pct && pct < 93 ? r.time : 0 }; }) };
}
// History from the person's own YouTube account, newest first: [{ id, title, channel, channelId, length, duration, pct, days }]
// YouTube says how far along each video is but not when, so a video counts as just watched when its progress changed since last time.
function fromAccount(p, list, now = Date.now()) {
  const first = !p.ytSeen, was = p.ytSeen || {}, next = {}, ok = (Array.isArray(list) ? list : []).filter(v => v && /^[\w-]{11}$/.test(v.id) && typeof v.title === 'string' && v.title && !SHORT.test(v.title)).slice(0, 200); let n = 0;
  ok.forEach((v, i) => {
    const pct = Math.max(0, Math.min(100, Number(v.pct) || 0)), days = Number.isInteger(v.days) && v.days >= 0 ? v.days : first ? 30 : 0; next[v.id] = pct; if (!first && was[v.id] === pct) return;
    const at = first || !(v.id in was) ? (days ? now - days * 864e5 : now) - i * 1000 : now - i * 1000, duration = Math.max(0, Number(v.duration) || 0), time = duration * pct / 100, cut = x => String(x || '').slice(0, 200), video = { id: v.id, title: cut(v.title), channel: cut(v.channel), channelId: /^UC[\w-]{22}$/.test(v.channelId) ? v.channelId : null, length: /^[\d:]{3,9}$/.test(v.length) ? v.length : '', duration };
    if ((p.seen?.[v.id]?.at || 0) < at) { add(p, video, time, duration, at); n++; } const key = `yt:${v.id}`, had = p.progress[key];
    if (duration && pct > 0 && now - at < 21 * 864e5 && (!had || had.at < at)) p.progress[key] = { key, kind: 'youtube', video: { ...video, thumb: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg` }, time, duration, at };
  });
  if (ok.length) p.ytSeen = { ...Object.fromEntries(Object.entries(was).slice(-400)), ...next }; const all = Object.values(p.progress).sort((a, b) => b.at - a.at); if (all.length > 300) p.progress = Object.fromEntries(all.slice(0, 300).map(r => [r.key, r])); return n;
}
const plain = s => String(s).replace(/<[^>]+>/g, '').replace(/&nbsp;|[\u00a0\u202f]/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
// watch-history.json or watch-history.html from Google Takeout: [{ at, video }]
function parse(text) {
  const out = [], vid = u => /[?&]v=([\w-]{11})/.exec(u || '')?.[1], chan = u => /channel\/(UC[\w-]{22})/.exec(u || '')?.[1]; let list = null;
  if (/^\s*\[/.test(text)) { try { list = JSON.parse(text); } catch { } if (!list) throw new Error('That file is damaged. Download it from Google again.');
    for (const x of list) { const id = vid(x?.titleUrl), at = Date.parse(x?.time); if (!id || !at || (x.details || []).some(d => /Google Ads/i.test(d.name))) continue; out.push({ at, video: { id, title: plain(x.title || '').replace(/^Watched /, ''), channel: x.subtitles?.[0]?.name, channelId: chan(x.subtitles?.[0]?.url) } }); }
  } else for (const m of text.matchAll(/<a href="([^"]*watch\?v=[^"]+)">(.*?)<\/a>(?:<br>\s*<a href="([^"]+)">(.*?)<\/a>)?<br>([^<]{8,60})<([\s\S]{0,400}?)(?=outer-cell|$)/g)) { const at = Date.parse(plain(m[5]).replace(/ [A-Z]{2,5}$/, '')), id = vid(plain(m[1])); if (id && at && !/Google Ads/i.test(m[6])) out.push({ at, video: { id, title: plain(m[2]), channel: m[4] && plain(m[4]), channelId: chan(m[3]) } }); }
  if (!out.length) throw new Error('There is no YouTube history in that file. Choose the one called watch-history.');
  const once = new Map(); for (const r of out.sort((a, b) => b.at - a.at)) if (!once.has(r.video.id) && !SHORT.test(r.video.title) && !/^https?:/.test(r.video.title)) once.set(r.video.id, r); return [...once.values()].slice(0, MAX);
}
module.exports = { fromAccount, add, find, parse, trim, MAX };
