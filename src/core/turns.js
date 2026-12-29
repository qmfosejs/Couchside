'use strict';
// The daily mix: a title that stood at the front of a recommended row on three days, and was never opened, makes room for the next good match.
// It may come back two weeks after it was last there. Opening a title starts its count again.
const FRONT = 12, DAYS = 3, REST = 14, day = t => { const d = new Date(t); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
// Only days before today count, so nothing moves while somebody is looking
function tired(p, ref, now = Date.now()) { const x = p.turns?.[ref], d = day(now); if (!x || d - x.d >= REST || d < x.d) return false; return x.n - (x.d === d ? 1 : 0) >= DAYS; }
function shown(p, refs, now = Date.now()) {
  const all = p.turns ||= {}, d = day(now); let new_ = false;
  for (const [r, x] of Object.entries(all)) if (d - x.d >= REST || d < x.d) { delete all[r]; new_ = true; }
  for (const r of refs.slice(0, FRONT)) { const x = all[r]; if (x?.d === d) continue; all[r] = { n: (x?.n || 0) + 1, d }; new_ = true; } return new_;
}
const opened = (p, ref) => { if (!p.turns?.[ref]) return false; delete p.turns[ref]; return true; };
module.exports = { tired, shown, opened, FRONT, DAYS, REST };
