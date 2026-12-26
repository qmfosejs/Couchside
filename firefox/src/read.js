'use strict';
// Understands YouTube's own pages: whose account a page belongs to, and what its history lists.
const { extractVideos, pageData } = require('../../src/core/youtube');
const str = (t, key) => { const m = new RegExp(`"${key}":"((?:[^"\\\\]|\\\\.)*)"`).exec(t); try { return m ? JSON.parse(`"${m[1]}"`) : null; } catch { return null; } };
// The account a page was made for. null when nobody is signed in on it
function owner(html) { const id = str(html, 'DATASYNC_ID'); return /"LOGGED_IN":\s*true/.test(html) && id && id !== '||' ? id : null; }
const text = t => !t ? '' : t.simpleText || t.content || (t.runs || []).map(r => r.text).join('');
// The signed-in person's name and picture, from YouTube's account switcher
function face(raw) {
  let j; try { j = JSON.parse(String(raw).replace(/^\)\]\}'\s*/, '')); } catch { return null; } let hit = null;
  (function walk(n, d) { if (hit || !n || typeof n !== 'object' || d > 30) return; for (const [k, v] of Object.entries(n)) { if (k === 'accountItem' && v?.isSelected) { hit = v; return; } walk(v, d + 1); } })(j, 0);
  return hit ? { name: text(hit.accountName), about: text(hit.channelHandle) || text(hit.accountByline), pic: hit.accountPhoto?.thumbnails?.at(-1)?.url || null } : null;
}
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
// "Today", "Yesterday", "Tuesday" or "Dec 20" as the number of days ago
function daysAgo(label, now = new Date()) {
  const l = String(label || '').trim().toLowerCase(), noon = d => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12); if (l === 'today') return 0; if (l === 'yesterday') return 1; const w = DAYS.indexOf(l); if (w >= 0) return (now.getDay() - w + 7) % 7 || 7;
  if (!/^[a-z]{3,9}\.? \d{1,2}(, \d{4})?$/.test(l)) return null; const d = new Date(/\d{4}/.test(l) ? l : `${l}, ${now.getFullYear()}`); if (isNaN(d)) return null; if (noon(d) > noon(now)) d.setFullYear(d.getFullYear() - 1); return Math.round((noon(now) - noon(d)) / 864e5);
}
// Videos on the history page, newest first: { id, title, channel, channelId, length, duration, pct, days }
function history(html, now) {
  const data = pageData(html), out = [], seen = new Set(), take = (list, days) => { for (const v of list) if (!seen.has(v.id) && !v.live) { seen.add(v.id); out.push({ id: v.id, title: v.title, channel: v.channel, channelId: v.channelId, length: v.length, duration: v.duration, pct: v.watched, days }); } };
  (function walk(n, d) { if (!n || typeof n !== 'object' || d > 30) return; for (const [k, v] of Object.entries(n)) { if (k === 'itemSectionRenderer') { const h = v.header && Object.values(v.header)[0]; take(extractVideos(v.contents), daysAgo(text(h?.title), now)); } else walk(v, d + 1); } })(data, 0);
  return out.slice(0, 200);
}
module.exports = { owner, face, history, daysAgo };
