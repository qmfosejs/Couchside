'use strict';
// Where intros, recaps, credits and sponsor reads are, as marked by viewers in open databases.
// Shows: SkipDB (skipdb.tv) and IntroDB (introdb.app). YouTube: SponsorBlock (sponsor.ajay.app).
const crypto = require('crypto');
const { getJson } = require('./addons');
const DAY = 24 * 3600e3;
const sane = (s, duration) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.start >= 0 && s.end - s.start >= 3 && (!duration || s.start < duration - 1);

// sure: timing is trustworthy enough to skip without asking
// Most shows roll their credits for the same time every week. When this episode is not listed, its neighbours tell
async function guessOutro({ imdb, season, episode, duration }) {
  const near = [episode - 1, episode + 1, episode - 2, episode + 2].filter(e => e > 0), one = async e => { const x = (await getJson(`https://api.introdb.app/segments?${new URLSearchParams({ imdb_id: imdb, season, episode: e })}`, { timeout: 8000, ttl: DAY }).catch(() => null))?.outro; const l = x && (x.confidence ?? 0) >= 0.7 && x.end_sec ? x.end_sec - x.start_sec : 0; return l >= 15 && l <= 240 ? l : null; };
  const l = (await Promise.all(near.map(one))).filter(Boolean).sort((a, b) => a - b); if (l.length < 2) return null; const mid = l[Math.floor((l.length - 1) / 2)]; if (l.filter(x => Math.abs(x - mid) <= 6).length < 2) return null; return { kind: 'outro', start: duration - mid, end: duration, sure: l.filter(x => Math.abs(x - mid) <= 6).length >= 3 };
}
async function episodeSkips({ imdb, season, episode, duration }) {
  if (!/^tt\d+$/.test(imdb || '') || !Number.isInteger(season) || !Number.isInteger(episode)) return [];
  const q = new URLSearchParams({ imdb_id: imdb, season, episode });
  const [a, b] = await Promise.all([
    getJson(`https://api.skipdb.tv/api/segments?${q}${duration ? '&duration=' + Math.round(duration) : ''}`, { timeout: 8000, ttl: DAY }).catch(() => null),
    getJson(`https://api.introdb.app/segments?${q}`, { timeout: 8000, ttl: DAY }).catch(() => null),
  ]);
  const out = [];
  for (const kind of ['recap', 'intro', 'outro']) {
    const x = a?.segments?.[kind], y = b?.[kind]; let s = null;
    if (x && x.match !== 'out-of-range') s = { kind, start: x.start_ms / 1000, end: (x.end_ms ?? (duration || 0) * 1000) / 1000, sure: (x.confidence ?? 0) >= 0.5 && x.match !== 'agnostic' };
    else if (y && !b[`no_${kind}`]) s = { kind, start: y.start_sec, end: y.end_sec ?? duration, sure: (y.confidence ?? 0) >= 0.7 };
    if (s && sane(s, duration) && !(kind !== 'outro' && s.end - s.start > 360)) out.push(s);
  }
  if (duration > 600 && !out.some(s => s.kind === 'outro') && !b?.no_outro) { const g = await guessOutro({ imdb, season, episode, duration }); if (g) out.push(g); }
  return out;
}

const YT = { intro: 'intro', outro: 'end screen', sponsor: 'sponsor', selfpromo: 'promotion' };
async function youtubeSkips(id) {
  // Only the first characters of a scrambled id are sent, so the service cannot tell which video this is.
  const prefix = crypto.createHash('sha256').update(id).digest('hex').slice(0, 4);
  const list = await getJson(`https://sponsor.ajay.app/api/skipSegments/${prefix}?categories=${encodeURIComponent(JSON.stringify(Object.keys(YT)))}`, { timeout: 8000, ttl: DAY / 4 }).catch(() => []);
  const hit = Array.isArray(list) ? list.find(v => v.videoID === id) : null;
  return (hit?.segments || []).filter(s => (s.actionType || 'skip') === 'skip' && YT[s.category]).map(s => ({ kind: YT[s.category], start: s.segment[0], end: s.segment[1], length: s.videoDuration || 0 }))
    .filter(s => s.end - s.start >= 2).sort((x, y) => x.start - y.start);
}
module.exports = { episodeSkips, youtubeSkips };
