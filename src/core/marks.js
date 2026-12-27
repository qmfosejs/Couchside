'use strict';
// The small print on a poster: 4K, HDR and Dolby Atmos, once a version with them was really found. Learned whenever a title's versions are looked up, and otherwise one title at a time, slowly.
const fs = require('fs'), DAY = 864e5, NAMES = ['4K', 'HDR', 'Dolby Atmos'];
// Recordings from a cinema and versions that still have to be fetched somewhere say anything about themselves, so they do not count
function marksOf(streams) { const l = streams.filter(s => !s.poor && !s.waiting && s.kind !== 'youtube'); return (l.some(s => s.resolution >= 2160) ? 1 : 0) | (l.some(s => s.hdr === 'hdr') ? 2 : 0) | (l.some(s => s.atmos) ? 4 : 0); }
const names = bits => NAMES.filter((_, i) => bits & 1 << i);
class Marks {
  constructor({ file, find, tell = () => { }, busy = () => false, pause = 7000, most = 200 }) { Object.assign(this, { file, find, tell, busy, pause, most, all: {}, line: [], day: '', n: 0, on: false }); try { if (file) this.all = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { /* nothing learned yet */ } }
  // A find with nothing at all is asked again soon: the title may not be out yet
  fresh(k) { const x = this.all[k]; return !!x && Date.now() - x[1] < (x[0] ? 45 : x[2] ? 14 : 3) * DAY; }
  learn(key, streams) { if (!key) return; const bits = marksOf(streams), was = this.all[key]; this.all[key] = [bits, Date.now(), streams.length ? 1 : 0]; if ((was?.[0] || 0) !== bits) this.tell({ [key]: names(bits) }); this.save(); }
  // What is known now. The rest waits its turn, what was asked for last coming first
  look(items) {
    const out = {}; for (const i of [...items].reverse()) { if (this.all[i.key]?.[0]) out[i.key] = names(this.all[i.key][0]); if (!this.fresh(i.key) && i.target) { this.line = this.line.filter(x => x.key !== i.key); this.line.unshift(i); } } this.line.length = Math.min(this.line.length, 120); this.run(); return out;
  }
  async run() {
    if (this.on) return; this.on = true;
    try { while (this.line.length) { await new Promise(r => { const t = setTimeout(r, this.pause); t.unref?.(); }); if (this.busy()) continue; const today = new Date().toDateString(); if (this.day !== today) { this.day = today; this.n = 0; } if (this.n >= this.most) { this.line = []; break; } const i = this.line.shift(); if (!i || this.fresh(i.key)) continue; this.n++; try { this.learn(i.key, await this.find(i.target)); } catch { /* another day */ } } } finally { this.on = false; }
  }
  save() { if (!this.file || this.timer) return; this.timer = setTimeout(() => { this.timer = null; const k = Object.keys(this.all); if (k.length > 5000) for (const x of k.sort((a, b) => this.all[a][1] - this.all[b][1]).slice(0, k.length - 4000)) delete this.all[x]; fs.writeFile(this.file + '.tmp', JSON.stringify(this.all), e => { if (!e) fs.rename(this.file + '.tmp', this.file, () => { }); }); }, 3000); this.timer.unref?.(); }
}
module.exports = { Marks, marksOf, names };
