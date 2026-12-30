'use strict';
// One place that decides whether a link may reach a device at home. The name in a link can say anything, so what counts is the address
// behind it: looked up before the request, looked at again when the answer arrives, and the same for every step of a redirect.
// Add-ons that run at home may use the home. Everything that starts on the internet may not, unless the person allows that address.
const crypto = require('crypto'), { inside, hostOf } = require('./safe');
const KEEP = 60e3, NOWHERE = /^(0\.0\.0\.0|::)$/, bare = h => String(h || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, ''), idOf = url => crypto.createHash('sha256').update(String(url)).digest('hex').slice(0, 24);

// What Couchside itself asks for at home: Stremio's player part on this PC, and what kind of TV answers
const OURS = u => u.origin === 'http://127.0.0.1:11470' || u.protocol === 'http:' && u.port === '8008' && u.pathname + u.search === '/setup/eureka_info?params=name,device_info';

class Home {
  // look(host) → addresses, proxied(url) → goes through a proxy, own() → Couchside's own page, addons() → the list, kept → { homes, allowed } saved on this PC only
  constructor({ look, proxied = async () => false, own = () => '', addons, kept, save = () => { }, note = () => { }, now = Date.now }) { Object.assign(this, { look, proxied, own, addons, kept, save, note, now }); this.seen = new Map(); this.trusted = new Set(); this.from = new Map(); this.stops = new Map(); this.told = false; }
  // 'home', 'out', or null when nobody knows right now
  async at(host) {
    const h = bare(host); if (inside(h)) return 'home'; const had = this.seen.get(h); if (had && had.until > this.now()) return had.at; if (this.seen.size > 2000) this.seen.clear();
    const at = this.look(h).then(l => l.length ? l.some(a => inside(a) && !NOWHERE.test(a)) ? 'home' : 'out' : null, () => null); this.seen.set(h, { at, until: this.now() + KEEP }); const v = await at; if (v === null) this.seen.delete(h); return v;
  }
  // Was this add-on at home when it was added? Decided once. An innocent address that later points into the home stays an internet one
  async isHome(url) { const id = idOf(url), k = this.kept.homes[id]; if (k !== undefined) return !!k; const at = await this.at(hostOf(url)); if (at === null) return false; this.kept.homes[id] ??= at === 'home' ? 1 : 0; this.save(); return !!this.kept.homes[id]; }
  mark(url, on) { this.kept.homes[idOf(url)] = on ? 1 : 0; this.save(); }
  unmark(url) { delete this.kept.homes[idOf(url)]; this.save(); }
  learn() { return Promise.all(this.addons().map(a => this.isHome(a.url))); }
  // Everything an add-on at home names in its answers may be used too: its videos can be on another device
  async heard(url, value) { if (!this.addons().some(a => hostOf(a.url) === hostOf(url)) || !await this.homely(bare(hostOf(url)))) return; for (const [, h] of JSON.stringify(value).matchAll(/https?:\/\/(\[[0-9a-f:]+\]|[^\s"'\\/:?#@]+)/gi)) if (this.trusted.size < 500) this.trusted.add(bare(h)); }
  async homely(h) { for (const a of this.addons()) if (bare(hostOf(a.url)) === h && await this.isHome(a.url)) return true; return false; }
  async allowed(h) { return this.kept.allowed.includes(h) || this.trusted.has(h) || this.homely(h); }
  stop(h) { this.stops.set(h, { host: h, at: this.now() }); if (!this.told) { this.told = true; this.note(); } return false; }
  // id: the same for all steps of one request
  async may(url, id = null) {
    let u; try { u = new URL(url); } catch { return true; } if (!/^(https?|wss?):$/.test(u.protocol) || u.origin === this.own() || OURS(u)) return true;
    const h = bare(u.hostname), first = id !== null ? this.from.get(id) : undefined;
    if (!inside(h) && await this.proxied(u.href)) return true; // the proxy looks the name up, not this PC
    const home = await this.at(h) === 'home', ok = !home || (first === 'out' ? this.kept.allowed.includes(h) : await this.allowed(h));
    if (id !== null && first === undefined) { if (this.from.size > 3000) this.from.clear(); this.from.set(id, home ? 'home' : 'out'); } return ok || this.stop(h);
  }
  // The address the answer really came from. A name can change between the look and the connection
  async came(url, ip, id = null) { if (!ip || !inside(ip) || NOWHERE.test(ip)) return true; let u; try { u = new URL(url); } catch { return true; } if (u.origin === this.own() || OURS(u)) return true; const h = bare(u.hostname); if (!inside(h) && await this.proxied(u.href)) return true; if (this.kept.allowed.includes(h) || this.from.get(id) !== 'out' && await this.allowed(h)) return true; return this.stop(h); }
  done(id) { this.from.delete(id); }
  list() { return [...this.stops.values()].filter(x => !this.kept.allowed.includes(x.host)); }
  allow(h) { h = bare(h); if (this.stops.has(h) && !this.kept.allowed.includes(h)) { this.kept.allowed.push(h); this.save(); } this.stops.delete(h); }
}
module.exports = { Home, idOf };
