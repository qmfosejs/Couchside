'use strict';
// What each show's intro sounds like, and intros marked by hand. In a file of its own, for everyone on this PC.
const fs = require('fs');
const SHOW = /^[\w:|.-]{3,120}$/, B64 = /^[A-Za-z0-9+/=]{16,40000}$/, num = x => Number.isFinite(x) && x >= 0 && x < 40000;
class Ears {
  constructor(file) { this.file = file; this.all = {}; try { this.all = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { /* nothing learned yet */ } }
  get(ref) { return this.all[ref] || { heard: [], songs: [], marks: {} }; }
  // What one episode sounded like. With another one of the same show it gives away the intro
  async heard(ref, x) {
    if (!SHOW.test(ref || '') || !B64.test(x?.f)) return; const E = await import('../../ui/ear.js'), here = E.unpack(x.f), others = this.get(ref).heard.filter(o => o.id !== x.id).reverse(); let song = null;
    for (const o of others) { const s = await E.shared(here, E.unpack(o.f), { rest: () => new Promise(r => setTimeout(r, 6)) }); if (s) { song = here.slice(s.a, s.a + s.n); break; } }
    const d = this.get(ref); if (d.songs.length) return; this.set(ref, song ? { ...d, heard: [], songs: [{ f: E.pack(song) }] } : { ...d, heard: [...d.heard.filter(o => o.id !== x.id), x] });
  }
  set(ref, d) {
    if (!SHOW.test(ref || '')) return; const id = x => String(x).slice(0, 120);
    const v = { at: Date.now(), heard: (d.heard || []).filter(x => B64.test(x.f) && num(x.from)).slice(-2).map(x => ({ id: id(x.id), from: x.from, f: x.f })), songs: (d.songs || []).filter(x => B64.test(x.f)).slice(-6).map(x => ({ f: x.f, ask: !!x.ask })),
      marks: Object.fromEntries(Object.entries(d.marks || {}).filter(([, m]) => num(m?.start) && num(m?.end) && m.end - m.start >= 3 && m.end - m.start < 400).slice(-300).map(([k, m]) => [id(k), { start: m.start, end: m.end, season: Number(m.season) || 0 }])) };
    this.all[ref] = v; const keys = Object.keys(this.all); if (keys.length > 150) for (const k of keys.sort((a, b) => this.all[a].at - this.all[b].at).slice(0, keys.length - 150)) delete this.all[k];
    fs.writeFile(this.file + '.tmp', JSON.stringify(this.all), e => { if (!e) fs.rename(this.file + '.tmp', this.file, () => { }); });
  }
}
module.exports = { Ears };
