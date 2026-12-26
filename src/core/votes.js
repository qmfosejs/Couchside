'use strict';
// Like percentages for YouTube videos. YouTube hides dislike counts, so these are estimates from
// Return YouTube Dislike (returnyoutubedislike.com), which asks apps to stay under 100 requests a minute.
const { getJson } = require('./addons');
const known = new Map(), recent = [], PER_MINUTE = 80, KEEP = 12 * 3600e3;
let pausedUntil = 0;

function percent({ likes, dislikes } = {}) {
  const n = Number(likes) + Number(dislikes); if (!(n >= 10)) return null; // too few votes to mean anything
  return Math.min(100, Math.max(0, Math.round(Number(likes) / n * 100)));
}
async function votes(id) {
  if (!/^[\w-]{11}$/.test(id || '')) return null;
  const hit = known.get(id); if (hit && hit.until > Date.now()) return hit.value;
  const value = look(id); known.set(id, { value, until: Date.now() + KEEP }); if (known.size > 3000) known.delete(known.keys().next().value);
  return value;
}
async function look(id) {
  for (;;) { while (recent.length && recent[0] < Date.now() - 60e3) recent.shift(); if (recent.length < PER_MINUTE) break; await new Promise(r => setTimeout(r, 1000)); }
  if (Date.now() < pausedUntil) { known.delete(id); return null; }
  recent.push(Date.now());
  try { return percent(await getJson(`https://returnyoutubedislikeapi.com/votes?videoId=${id}`, { timeout: 8000 })); }
  catch (e) { if (/\b429\b/.test(e.message)) pausedUntil = Date.now() + 90e3; if (!/\b40[04]\b/.test(e.message)) known.delete(id); return null; }
}
module.exports = { votes, percent };
