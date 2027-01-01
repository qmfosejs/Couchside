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

// Add-ons report trouble as a video that is none: "[❌] TorBox", with the reason under it
const TROUBLE = /invalid|incorrect|expired|denied|unauthori[sz]ed|forbidden|obsolete|re-?configure|not (?:a )?(?:premium|subscribed|valid)|no (?:active )?(?:premium|subscription|plan)|(?:premium|subscription|plan) (?:required|needed|has )|too many|rate.?limit|quota|api.?key|token|bad (?:key|auth)|log ?in/i;
function noticeOf(stream) {
  if (stream.infoHash || stream.ytId) return null; const name = String(stream.name || ''), about = String(stream.description || stream.title || ''), all = `${name}\n${about}`, mark = /^\s*\[?\s*(?:❌|⚠|🚫|⛔|ERROR\b|WARN)/u.test(name) || /\berror\s*$/i.test(name);
  if (!mark && !(TROUBLE.test(all) && all.length < 400 && !stream.behaviorHints?.filename && !stream.behaviorHints?.videoSize && !/\d(?:\.\d+)?\s*[GM]i?B\b|\b\d{3,4}p\b|\b(?:4k|x26[45]|hevc|web-?dl|blu-?ray)\b/i.test(all))) return null;
  return { name: name.replace(/[^\p{L}\p{N} .|+-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60), text: (about || name).replace(/\b(?:https?|stremio):\/\/\S+/gi, '').replace(/[A-Za-z0-9_-]{24,}/g, '').replace(/[❌⚠️🚫⛔]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 200) }; // never an address or a key
}

function describe(stream, addonName) {
  if (!stream || typeof stream !== 'object') return null;
  const hints = stream.behaviorHints || {};
  const text = [stream.name, stream.title, stream.description, hints.filename].filter(Boolean).join('\n');
  const notice = noticeOf(stream); if (notice) return { kind: 'notice', addon: addonName, notice };
  let kind = null;
  if (stream.ytId) kind = /^[\w-]{11}$/.test(stream.ytId) ? 'youtube' : null;
  else if (/^https?:/i.test(stream.url || '')) kind = 'direct';
  else if (/^([a-f0-9]{40}|[a-z2-7]{32})$/i.test(stream.infoHash || '')) kind = 'torrent'; // it becomes part of an address, so nothing else will do
  else if (/^magnet:/i.test(stream.url || '')) {
    const m = /btih:([a-f0-9]{40})/i.exec(stream.url);
    if (m) { kind = 'torrent'; stream = { ...stream, infoHash: m[1], url: undefined }; }
  } else if (/^https?:/i.test(stream.externalUrl || '')) return { kind: 'elsewhere', addon: addonName }; // only a link to another service, which Couchside never opens
  if (!kind) return null;
  const seeds = /(?:👤|👥|🌱|seed(?:er)?s?\s*:?)\s*(\d+)/iu.exec(text);
  const size = /(\d+(?:\.\d+)?)\s*(GB|GiB|MB|MiB)\b/i.exec(text);
  return {
    kind, addon: addonName,
    url: stream.url, ytId: stream.ytId,
    infoHash: stream.infoHash?.toLowerCase(), fileIdx: Number.isInteger(stream.fileIdx) ? stream.fileIdx : null,
    trackers: [].concat(stream.sources || stream.announce || []),
    headers: hints.proxyHeaders?.request || null,
    subtitles: stream.subtitles || [], file: typeof hints.filename === 'string' ? hints.filename.slice(0, 300) : null, hash: /^[a-f0-9]{16}$/i.test(hints.videoHash || '') ? hints.videoHash.toLowerCase() : null, bytes: Number(hints.videoSize) || 0,
    about: [stream.title, stream.description].filter(x => typeof x === 'string').join('\n').slice(0, 800), resolution: resolutionOf(text), hdr: hdrOf(text), codec: codecOf(text), atmos: /\batmos\b/i.test(text), speech: languageHints(text),
    seeds: seeds ? Number(seeds[1]) : null,
    size: hints.videoSize || (size ? Number(size[1]) * (/^g/i.test(size[2]) ? 1e9 : 1e6) : 0),
    poor: /\b(cam|camrip|hdcam|telesync|hdts|telecine|hdtc|screener|dvdscr)\b/i.test(text) || /[\s.\[]TS[\s.\]]/.test(text) || /\b(3d|h-?sbs|half-?ou)\b/i.test(text),
    bluray: /\b(?:bd[\s._-]?)?remux\b/i.test(text), // picture and sound exactly as on the disc
    disc: !/\bremux\b/i.test(text) && (/\bbdmv\b|\.iso\b|\bbd(?:25|50|66|100)\b/i.test(text) || /\bcomplete[\s._-]+(?:uhd[\s._-]+)?blu-?ray\b/i.test(text)), // the whole disc with its menus, which does not stream
    upscaled: /\b(?:ai[\s._-]?)?(?:upscaled?|upres)\b|\bai[\s._-]?enhanced\b/i.test(text), // drawn larger by a computer, not really sharper
    burned: /(?:^|[\s._\[(-])(hc|korsubs?|hard[\s._-]?(?:coded|subs?|subbed))(?=[\s._\])-]|$)/i.test(text), // subtitles are part of the picture
    waiting: /⏳|\buncached\b|\bnot cached\b|\[[\w -]{2,20}(?: download\]|\s*⬇)/i.test(text),
    ready: /⚡|\[\w{2,3}\+\]|(?<!un)\bcached\b/i.test(text),
  };
}

// How the picture is packed, by what the add-on says. null: it does not say
const codecOf = text => /\b(?:x265|h[ ._]?265|hevc)\b/i.test(text) ? 'hevc' : /\bav1\b/i.test(text) ? 'av1' : /\b(?:x264|h[ ._]?264|avc)\b/i.test(text) ? 'h264' : null;
// pc: the kinds of picture this PC plays by itself. Anything else has to be converted while it plays, and in 4K that is more than many PCs can do
// aim: 'fast' starts soonest, 'best' is the finest copy there is, however big. minutes: how long it runs, because a good picture is about size for its length
const AIM = r => r >= 2160 ? 25 : r >= 1440 ? 16 : r >= 1080 ? 10 : r >= 720 ? 5 : 2.5; // megabits a second that look good
function rank(streams, maxResolution = 0, mode = 'english', original = null, hdrScreen = false, pc = null, { aim = 'balanced', minutes = 0 } = {}) {
  const best = aim === 'best', fast = aim === 'fast', limit = fast ? Math.min(maxResolution || 1080, 1080) : maxResolution, seen = new Set(), list = [];
  for (const s of streams) {
    if (s.kind === 'elsewhere' || s.kind === 'notice') continue;
    const id = s.url || (s.infoHash && `${s.infoHash}:${s.fileIdx}`) || s.ytId;
    if (seen.has(id)) continue;
    seen.add(id); list.push(s);
  }
  // Bad copies and dead torrents come last.
  const tier = s => s.poor || s.waiting || s.disc || s.hdr === 'dv' ? 2 : s.kind === 'torrent' && s.seeds !== null && s.seeds < 2 ? 1 : 0;
  // A sharper picture only wins when enough people share it. The bigger the file, the more it takes
  const [steps, crowd] = [r => r >= 2160 ? 4 : r >= 1440 ? 3.5 : r >= 1080 ? 3 : r >= 720 ? 2 : 1, r => r >= 2160 ? 80 : r >= 1440 ? 50 : r >= 1080 ? 25 : r >= 720 ? 12 : 8];
  const light = s => s.hdr === 'hdr' ? hdrScreen ? .35 : 0 : hdrScreen ? 0 : .15; // HDR on a screen that shows it, plain colors on one that does not; never at the price of a sharper picture
  const big = s => s.resolution >= 1440, own = c => !pc || pc.includes(c), toil = s => s.codec ? !own(s.codec) : big(s) && !own('hevc'); // 4K that does not say how it is packed is nearly always HEVC
  const worth = s => steps(s.resolution) + light(s) - (toil(s) ? big(s) ? 1.5 : .3 : 0) + (s.kind === 'torrent' && s.seeds !== null ? Math.min(0, Math.max(-3, Math.log2((s.seeds + 1) / crowd(s.resolution)))) : 0);
  // Among equally sharp copies: 0 is squeezed small, 1 looks as it should. Far beyond that it mostly takes longer to load, unless the best is asked for. A torrent needs people enough to carry the size
  const rich = s => { const mb = (s.bytes || s.size || 0) * 8 / 1e6 / ((minutes || 110) * 60), part = mb / AIM(s.resolution); if (!mb || s.kind === 'youtube' || mb > 200 || s.kind === 'torrent' && (s.seeds ?? 0) < crowd(s.resolution) * (part > 1 ? 2 : 1)) return 0; if (fast) return part > .9 ? .3 : Math.min(1, part / .45); return best ? (s.bluray ? .6 : 0) + Math.min(1, mb / 150) * .4 : part > 1.8 ? .7 : Math.min(1, part); };
  const score = s => Math.round((worth(s) - (s.upscaled ? 1.2 : 0) + rich(s) * .14) * 100);
  const over = s => limit && s.resolution > limit ? 1 : 0;
  for (const s of list) s.heavy = big(s) && toil(s) && !over(s) && s.kind !== 'youtube'; // kept for a TV, which may well play it by itself
  for (const s of list) s.fit = s.speech ? fit(s.speech, mode, original) : 1;
  // Another episode is never better than this one, however sharp it is. See episode.js
  const off = s => s.ep === -1 ? 2 : s.ep === 0 ? 1 : 0, proof = s => s.ep === 4 ? 4 : s.strict ? s.ep ?? 1 : 0;
  const clean = s => !s.fit ? 2 : s.burned ? 1 : 0; // subtitles in the picture: after every clean copy in the right language
  return list.sort((a, b) =>
    (off(a) === 2) - (off(b) === 2)
    || !!a.waiting - !!b.waiting // TorBox would have to download it first: after everything that plays right away
    || off(a) - off(b)
    || (tier(a) === 2) - (tier(b) === 2)
    || proof(b) - proof(a)
    || tier(a) - tier(b)
    || clean(a) - clean(b)
    || b.fit - a.fit
    || over(a) - over(b)
    || (over(a) ? a.resolution - b.resolution : score(b) - score(a) || b.resolution - a.resolution)
    || (b.kind === 'direct') - (a.kind === 'direct')
    || b.ready - a.ready
    || Math.min(b.seeds ?? 0, 200) - Math.min(a.seeds ?? 0, 200)
    || b.size - a.size);
}

// About the same picture: a copy from last time never holds back a clearly better one
const alikeCopy = (a, b) => { const x = a.bytes || a.size || 0, y = b.bytes || b.size || 0; return a.hdr === b.hdr && !a.bluray === !b.bluray && (!x || !y || x > y * .6 && x < y * 1.7); };

module.exports = { alikeCopy, hdrOf, describe, rank, resolutionOf };
