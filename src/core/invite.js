'use strict';
// The links friends send each other. Everything sits after the #, which web browsers never send to the site.
const SITE = 'https://qmfosejs.github.io/Couchside/', b = s => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), u = s => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
const str = (x, n) => typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '', id = x => /^[\w:.\-]{1,80}$/.test(x || '') ? x : null, num = x => Number.isFinite(Number(x)) ? Number(x) : null;
// What is being watched, cut down to what another Couchside needs to find it with its own add-ons
function content(c) {
  if (c?.kind === 'youtube') return /^[\w-]{11}$/.test(c.video?.id || '') ? { kind: 'youtube', video: { id: c.video.id, title: str(c.video.title, 150) || 'YouTube video', channel: str(c.video.channel, 80) } } : null;
  const i = c?.item; if (!i || !['movie', 'series', 'anime'].includes(i.type)) return null; const ids = (Array.isArray(i.ids) ? i.ids : []).map(x => ({ type: ['movie', 'series', 'anime'].includes(x?.type) ? x.type : i.type, id: id(x?.id) })).filter(x => x.id).slice(0, 4), imdb = /^tt\d{5,10}$/.test(i.imdb || '') ? i.imdb : null; if (!ids.length && !imdb) return null; if (!ids.length) ids.push({ type: i.type, id: imdb });
  const v = c.video && id(c.video.id) ? { id: c.video.id, season: num(c.video.season), episode: num(c.video.episode), name: str(c.video.name, 100) } : null; return { kind: 'title', item: { type: i.type, name: str(i.name, 120) || 'Something to watch', year: num(i.year), imdb, ids, sources: [], ref: `${i.type === 'movie' ? 'movie' : 'series'}|${imdb || ids[0].id}` }, video: v };
}
const nameOf = c => c?.kind === 'youtube' ? c.video.title : c?.item ? c.item.name + (c.video?.season ? `, season ${c.video.season}, episode ${c.video.episode}` : '') : 'whatever the host picks';
function make(x) { return SITE + '#' + b(JSON.stringify(x)); }
const share = (from, c) => { const k = content(c); if (!k) throw new Error('This one cannot be shared.'); return make({ v: 1, t: 's', n: str(from, 24), c: k }); };
const party = p => make({ v: 1, t: 'p', n: str(p.host, 24), f: p.fid, i: p.id, k: p.key, a: p.addresses, o: p.port, ...(p.meet && { r: 1 }), w: p.when || 0, c: p.content || null });
const ip = a => /^(\d{1,3}\.){3}\d{1,3}$/.test(a) && a.split('.').every(n => n < 256);
// Reads a link someone was sent. Anything out of the ordinary is refused, since it comes from outside
function read(text) {
  const raw = /(?:#|couchside:\/\/(?:open\/?)?#?)([\w-]{20,6000})/.exec(String(text || '').trim())?.[1] || /^[\w-]{40,6000}$/.exec(String(text || '').trim())?.[0]; let j = null; try { j = JSON.parse(u(raw)); } catch { } if (!j || j.v !== 1) throw new Error('That does not look like a Couchside link. Copy the whole link and try again.');
  const c = j.c ? content(j.c) : null, n = str(j.n, 24) || 'A friend'; if (j.t === 's') { if (!c) throw new Error('That link is damaged. Ask for it again.'); return { kind: 'share', from: n, content: c }; }
  const a = (Array.isArray(j.a) ? j.a : []).filter(ip).slice(0, 5), o = num(j.o); if (j.t !== 'p' || !/^[\w-]{8,40}$/.test(j.i || '') || !/^[A-Za-z0-9+/]{43}=$/.test(j.k || '') || !a.length && j.r !== 1 || !(o > 1023 && o < 65536)) throw new Error('That invite is damaged. Ask for it again.');
  return { kind: 'party', host: n, fid: /^[\w-]{8,40}$/.test(j.f || '') ? j.f : null, id: j.i, key: j.k, addresses: a, meet: j.r === 1, port: Math.floor(o), when: num(j.w) || 0, content: c };
}
module.exports = { SITE, content, nameOf, share, party, read, str };
