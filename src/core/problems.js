'use strict';
// Turns something that went wrong inside Couchside into a short note without anything personal in it.
// What is kept: which part of Couchside, the kind of error, its wording with everything private taken out, and the lines of Couchside's own code.
const { createHash } = require('crypto');
const { clean } = require('./clean');
// Only lines from Couchside's own files, as file and line, never where they are on the disk
const lines = stack => { const out = []; for (const l of String(stack || '').slice(0, 20000).split('\n')) { const f = /at (?:async )?(?:new )?([\w$.<>]{1,60}) \(/.exec(l)?.[1], m = /(?:[\\/]|:\d+\/)((?:src|ui|core|app)[\\/][\w./\\-]{1,60}\.js|[\w-]{1,40}\.js)(?:\?[^:]*)?:(\d+):(\d+)\)?\s*$/.exec(l); if (m && !/node:|electron\/js2c|vendor/.test(l)) out.push(`${m[1].replace(/\\/g, '/').replace(/^.*\/(?=(core|ui|src)\/)/, '')}:${m[2]}:${m[3]}${f ? ' ' + f : ''}`.slice(0, 120)); if (out.length >= 8) break; } return out; };
const PLACES = ['main', 'page', 'player', 'video', 'process', 'request'], KIND = /^[A-Za-z][\w-]{0,40}$/;
function make({ where, error, name, message, stack, action }, about) {
  const kind = String(name || error?.name || 'Error'), p = { v: 1, where: PLACES.includes(where) ? where : 'main', kind: KIND.test(kind) ? kind : 'Error', text: clean(message ?? error?.message ?? error), at: lines(stack ?? error?.stack), ...(KIND.test(action || '') && { action }), app: about.app, system: about.system };
  p.id = createHash('sha256').update([p.app, p.where, p.kind, p.at[0] || p.text, p.action || ''].join('|')).digest('hex').slice(0, 16); return p;
}
// What arrives from someone else's Couchside is checked and cleaned all over again
function read(x) {
  if (!x || x.v !== 1 || !PLACES.includes(x.where) || !KIND.test(x.kind || '') || !/^[0-9a-f]{16}$/.test(x.id || '')) return null; const ver = s => String(s || '').replace(/[^\w. ()-]/g, '').slice(0, 40), n = Number(x.n);
  return { id: x.id, where: x.where, kind: x.kind, text: clean(x.text), at: (Array.isArray(x.at) ? x.at : []).slice(0, 8).map(l => String(l).replace(/[^\w./:$<> -]/g, '').slice(0, 120)), ...(KIND.test(x.action || '') && { action: x.action }), app: ver(x.app), system: ver(x.system), n: Number.isInteger(n) && n > 0 && n < 1e5 ? n : 1 };
}
// Things that happen to anyone with a bad connection, or that Couchside says on purpose, are not problems with Couchside
const ordinary = e => { const t = `${e?.name || ''} ${e?.code || ''} ${e?.message || e}`; return /ERR_(INTERNET|NAME|NETWORK|CONNECTION|ABORTED|TIMED|CERT|SSL|PROXY|HTTP2|QUIC|EMPTY|ADDRESS|TUNNEL)|fetch failed|AbortError|TimeoutError|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EPIPE|EHOSTUNREACH|ENETUNREACH|ResizeObserver loop|play\(\) request|Script error|NotAllowedError|object has been destroyed/i.test(t); };
const bug = e => /^(TypeError|ReferenceError|RangeError|SyntaxError|AssertionError|URIError)$/.test(e?.name || '') && !ordinary(e);
module.exports = { make, read, clean, lines, ordinary, bug };
