'use strict';
// Sending an add-on to a friend. Many add-on links hold the owner's settings, even keys to paid accounts, right in the address.
// Only an address known to be the plain public one is ever sent. When there is none, nothing is sent.
const net = require('net'), END = '/manifest.json', PLAIN = /^(stremio|addons?|api|v\d{1,2})$/i; // folder names that say nothing about a person
const str = (v, n) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '';
// A public https address with no sign-in, port or anything after it
function open(url) {
  let u; try { u = new URL(String(url)); } catch { return null; } const host = u.hostname.toLowerCase();
  return u.protocol === 'https:' && !u.username && !u.password && !u.search && !u.hash && !u.port && u.href.length < 400 && u.pathname.endsWith(END) && !host.startsWith('[') && !net.isIP(host) && host.includes('.') && !/\.(local|lan|home|internal|localhost|arpa)$/.test(host) ? u.href : null;
}
// Addresses worth asking for the plain version: the site itself, then through its everyday folder names
function plainer(url) { const u = new URL(url), out = [u.origin + END]; let at = u.origin; for (const f of u.pathname.slice(0, -END.length).split('/').filter(Boolean)) { if (!PLAIN.test(f)) break; at += '/' + f; out.push(at + END); } return out; }
const needs = (m, own) => !!(m?.behaviorHints?.configurationRequired || own && m?.behaviorHints?.configurable);
// a: { url, manifest }, list: Stremio's public list [{ url, id }], load: url => manifest
async function share(a, { list = [], load }) {
  const id = a.manifest.id, name = str(a.manifest.name, 60) || 'Add-on', card = (u, m, own) => ({ u, n: str(m.name, 60) || name, ...(str(m.description, 200) && { d: str(m.description, 200) }), ...(needs(m, own) && { s: 1 }) });
  if (open(a.url) && (list.some(x => x.url === a.url) || new URL(a.url).pathname === END)) return card(a.url, a.manifest, false);
  const known = list.find(x => x.id === id && open(x.url)); if (known) return card(known.url, known.manifest || { ...a.manifest, name }, true);
  let tries = []; try { tries = plainer(a.url).filter(open); } catch { /* not an address */ }
  for (const u of tries) { const m = await load(u).catch(() => null); if (m?.id === id) return card(u, m, u !== a.url); }
  throw new Error(`The link for ${name} has your own settings in it, maybe even account keys, so Couchside will not send it. Tell your friend its name instead, so they can set up their own.`);
}
// What a friend sent, checked again on this side
function read(x) { const u = x && open(x.u), n = str(x?.n, 60); return u && n ? { u, n, ...(str(x.d, 200) && { d: str(x.d, 200) }), ...(x.s && { s: 1 }) } : null; }
// Everything a friend may see of what is used here: names, and links only where nothing private is in them. m: an id to tell if they have it already
async function wares(list, { list: known = [], load }) {
  const out = await Promise.all(list.filter(a => a.enabled !== false && !a.manifest?.behaviorHints?.adult).slice(0, 40).map(async a => { const card = await share(a, { list: known, load }).catch(() => null), n = str(a.manifest?.name, 60); return n && { n, ...(str(a.manifest.description, 120) && { d: str(a.manifest.description, 120) }), ...(card && { u: card.u, ...(card.s && { s: 1 }) }), m: str(a.manifest.id, 80) }; }));
  const l = out.filter(Boolean); while (l.length && Buffer.byteLength(JSON.stringify(l)) > 2600) { const long = l.findLast(x => x.d); if (long) delete long.d; else l.pop(); } return l; // one letter holds about this much
}
const ware = x => { const n = str(x?.n, 60), u = x?.u ? open(x.u) : null; return n ? { n, ...(str(x.d, 200) && { d: str(x.d, 200) }), ...(u && { u, ...(x.s && { s: 1 }) }), ...(str(x.m, 80) && { m: str(x.m, 80) }) } : null; };
const readWares = l => (Array.isArray(l) ? l : []).slice(0, 40).map(ware).filter(Boolean);
module.exports = { share, read, wares, ware, readWares };
