'use strict';
// Picks what to play. Nobody sees this list: the app takes the first entry
// and quietly moves down it if one does not start.

const { hints: languageHints, fit } = require('./language');

function resolutionOf(text) {
  const p = [...text.matchAll(/(?<!\d)(4320|2160|1440|1080|720|576|540|480|360|240)[pi]\b/gi)].map(m => Number(m[1]));
  if (p.length) return Math.max(...p);
  if (/\b(4k|uhd)\b/i.test(text)) return 2160;
  if (/\b(2k|qhd)\b/i.test(text)) return 1440;
  if (/\b(fhd|full ?hd)\b/i.test(text)) return 1080;
  if (/\bhd\b/i.test(text)) return 720;
  if (/\bsd\b/i.test(text)) return 480;
  return 0;
}

// 'hdr': HDR10, HDR10+ or HLG, alone or under Dolby Vision. 'dv': Dolby Vision alone, which this player shows in wrong colors
function hdrOf(text) {
  const dv = /\b(dv|dovi|dolby[ ._-]?vision)\b/i.test(text), hdr = /\b(hdr(10)?(\+|plus)?|hlg|pq10)(?![a-z0-9])/i.test(text);
  return hdr || dv && /\b(remux|blu-?ray|bdrip|bdremux)\b/i.test(text) ? 'hdr' : dv ? 'dv' : null;
}

function describe(stream, addonName) {
  if (!stream || typeof stream !== 'object') return null;
  const hints = stream.behaviorHints || {};
  const text = [stream.name, stream.title, stream.description, hints.filename].filter(Boolean).join('\n');
  let kind = null;
  if (stream.ytId) kind = /^[\w-]{11}$/.test(stream.ytId) ? 'youtube' : null;
  else if (/^https?:/i.test(stream.url || '')) kind = 'direct';
  else if (/^([a-f0-9]{40}|[a-z2-7]{32})$/i.test(stream.infoHash || '')) kind = 'torrent'; // it becomes part of an address, so nothing else will do
  else if (/^magnet:/i.test(stream.url || '')) {
    const m = /btih:([a-f0-9]{40})/i.exec(stream.url);
    if (m) { kind = 'torrent'; stream = { ...stream, infoHash: m[1], url: undefined }; }
  } else if (/^https?:/i.test(stream.externalUrl || '')) return { kind: 'elsewhere' }; // only a link to another service, which Couchside never opens
  if (!kind) return null;
  const seeds = /(?:👤|👥|🌱|seed(?:er)?s?\s*:?)\s*(\d+)/iu.exec(text);
  const size = /(\d+(?:\.\d+)?)\s*(GB|GiB|MB|MiB)\b/i.exec(text);
  return {
    kind, addon: addonName,
    url: stream.url, ytId: stream.ytId,
    infoHash: stream.infoHash?.toLowerCase(), fileIdx: Number.isInteger(stream.fileIdx) ? stream.fileIdx : null,
    trackers: [].concat(stream.sources || stream.announce || []),
    headers: hints.proxyHeaders?.request || null,
    subtitles: stream.subtitles || [],
    resolution: resolutionOf(text), hdr: hdrOf(text), atmos: /\batmos\b/i.test(text), speech: languageHints(text),
    seeds: seeds ? Number(seeds[1]) : null,
    size: hints.videoSize || (size ? Number(size[1]) * (/^g/i.test(size[2]) ? 1e9 : 1e6) : 0),
    poor: /\b(cam|camrip|hdcam|telesync|hdts|telecine|hdtc|screener|dvdscr)\b/i.test(text) || /[\s.\[]TS[\s.\]]/.test(text) || /\b(3d|h-?sbs|half-?ou)\b/i.test(text),
    waiting: /⏳|\buncached\b|\[\w{2,3} download\]/i.test(text),
    ready: /⚡|\[\w{2,3}\+\]|(?<!un)\bcached\b/i.test(text),
  };
}

function rank(streams, maxResolution = 0, mode = 'english', original = null, hdrScreen = false) {
  const seen = new Set(), list = [];
  for (const s of streams) {
    if (s.kind === 'elsewhere') continue;
    const id = s.url || (s.infoHash && `${s.infoHash}:${s.fileIdx}`) || s.ytId;
    if (seen.has(id)) continue;
    seen.add(id); list.push(s);
  }
  // Bad copies and dead torrents come last.
  const tier = s => s.poor || s.waiting || s.hdr === 'dv' ? 2 : s.kind === 'torrent' && s.seeds !== null && s.seeds < 2 ? 1 : 0;
  // A sharper picture only wins when enough people share it. The bigger the file, the more it takes
  const [steps, crowd] = [r => r >= 2160 ? 4 : r >= 1440 ? 3.5 : r >= 1080 ? 3 : r >= 720 ? 2 : 1, r => r >= 2160 ? 80 : r >= 1440 ? 50 : r >= 1080 ? 25 : r >= 720 ? 12 : 8];
  const light = s => s.hdr === 'hdr' ? hdrScreen ? .35 : 0 : hdrScreen ? 0 : .15; // HDR on a screen that shows it, plain colors on one that does not; never at the price of a sharper picture
  const worth = s => steps(s.resolution) + light(s) + (s.kind === 'torrent' && s.seeds !== null ? Math.min(0, Math.max(-3, Math.log2((s.seeds + 1) / crowd(s.resolution)))) : 0);
  const over = s => maxResolution && s.resolution > maxResolution ? 1 : 0;
  for (const s of list) s.fit = s.speech ? fit(s.speech, mode, original) : 1;
  return list.sort((a, b) =>
    tier(a) - tier(b)
    || b.fit - a.fit
    || over(a) - over(b)
    || (over(a) ? a.resolution - b.resolution : Math.abs(worth(b) - worth(a)) > 0.01 ? worth(b) - worth(a) : b.resolution - a.resolution)
    || (b.kind === 'direct') - (a.kind === 'direct')
    || b.ready - a.ready
    || Math.min(b.seeds ?? 0, 200) - Math.min(a.seeds ?? 0, 200)
    || b.size - a.size);
}

module.exports = { hdrOf, describe, rank, resolutionOf };
