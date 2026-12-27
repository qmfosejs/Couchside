'use strict';
// Keeps everyone in a watch party at the same moment. The host's word counts; each player follows it and reports what its own person does.
// state: { key, paused, time, at, hold } where `at` is the host's clock and hold is a list of names being waited for
const where = (s, now) => s.paused || s.hold?.length ? s.time : s.time + (now - s.at) / 1000;
class Follow {
  constructor() { this.quiet = 0; this.prev = null; this.off = 0; this.slow = 0; this.waiting = false; this.rate = 1; this.guess = null; this.n = 0; this.tv = false; this.fixed = 0; }
  // Something new came from the host: do it, then leave the player a moment to settle
  take(s, now) { this.guess = null; this.quiet = now + (this.tv ? 5000 : 1200); this.off = 0; this.prev = null; this.rate = 1; const paused = s.paused || !!s.hold?.length; return { rate: 1, seek: where(s, now), pause: paused, play: !paused }; }
  // What this person just did, taken as true until the host answers, so pressing skip five times is not undone after the first
  own(act, local, s, now) { const paused = act === 'seek' ? s.paused : act === 'pause'; this.guess = { key: s.key, paused, time: local.time, at: now, hold: s.hold, until: now + 2500, n: ++this.n }; return { say: { act, time: local.time, n: this.n } }; }
  // The host's answer to something this person did. True when there is nothing left to do here
  answered(n) { if (this.guess && n === this.guess.n) this.guess = null; }
  // local: { key, paused, time, loading, ended }. Returns what to do to this player (do), and what to tell the host (say)
  step(local, s, now, mayControl = true) {
    // A TV answers over the network and reports its place roughly, so it gets more room: no nudging, and it is only moved when it is well out
    const tv = this.tv = !!local?.tv; if (this.guess && (now > this.guess.until || this.guess.key !== s.key)) this.guess = null; if (this.guess) s = this.guess;
    const p = this.prev, out = {}; if (!local || local.key !== s.key) { this.prev = null; this.off = 0; return { away: true }; }
    this.prev = { time: local.time, now, paused: local.paused };
    // A skip to a part that still has to load: the skip is told first, or it would be undone once it has loaded
    if (local.loading && p && !this.guess && mayControl && s.key) { const jump = local.time - p.time - (p.paused ? 0 : (now - p.now) / 1000 * this.rate); if (Math.abs(jump) > (tv ? 4 : 1.6) && Math.abs(local.time - where(s, now)) > (tv ? 4 : 1.6) && Math.abs(p.time - where(s, p.now)) < 1.6) { this.slow ||= now; return this.own('seek', local, s, now); } }
    if (local.loading) { this.slow ||= now; if (!this.waiting && now - this.slow > 900) { this.waiting = true; out.say = { wait: true }; } return out; }
    this.slow = 0; if (this.waiting) { this.waiting = false; this.quiet = now + 1200; this.prev = null; const paused = s.paused; return { say: { wait: false }, do: { seek: where(s, now), pause: paused || !!s.hold?.length, play: !(paused || s.hold?.length) } }; }
    const want = where(s, now), held = !!s.hold?.length, paused = s.paused || held; if (local.ended) return out;
    if (now < this.quiet) { if (local.paused !== paused || Math.abs(local.time - want) > (tv ? 3 : 0.8)) return out; this.quiet = 0; return out; } // arrived
   
    if (local.paused !== paused) { if (++this.off < 2) return out; this.off = 0; if (held || !mayControl) return { do: this.take(s, now), refused: !held }; return this.own(local.paused ? 'pause' : 'play', local, s, now); }
    this.off = 0; const moved = p ? local.time - p.time - (paused ? 0 : (now - p.now) / 1000 * this.rate) : 0, far = local.time - want;
    if (p && Math.abs(moved) > (tv ? 4 : 1.6) && Math.abs(far) > (tv ? 4 : 1.6)) { if (!mayControl) return { do: this.take(s, now), refused: true }; return this.own('seek', local, s, now); }
    if (paused) return out; if (Math.abs(far) > (tv ? 5 : 2.5)) { if (tv && now < this.fixed) return out; this.fixed = now + 20e3; return { do: this.take(s, now) }; } if (tv) return out;
    const rate = Math.abs(far) < (this.rate === 1 ? 0.35 : 0.08) ? 1 : 1 - Math.sign(far) * Math.min(0.08, 0.03 + Math.abs(far) * 0.03); if (Math.abs(rate - this.rate) > 0.004) { this.rate = rate; out.do = { rate }; } return out;
  }
}
// The host's side: who is waiting, and what happens when someone acts
class Lead {
  constructor() { this.s = { key: null, paused: true, time: 0, at: 0, hold: [] }; this.wait = new Map(); this.skip = new Map(); }
  load(key, time, now, paused = false) { this.wait.clear(); this.skip.clear(); this.s = { key, paused, time, at: now, hold: [] }; return this.s; }
  act({ act, time }, now) { const s = this.s; if (!Number.isFinite(time) || time < 0) return null; if (act === 'pause') Object.assign(s, { paused: true, time, at: now }); else if (act === 'play') Object.assign(s, { paused: false, time, at: now }); else if (act === 'seek') Object.assign(s, { time, at: now }); else return null; return s; }
  // Everyone stops while somebody's video loads, but never for longer than 25 seconds
  hold(id, name, on, now) { if (on) { if (this.skip.get(id) > now || this.wait.has(id)) return false; this.wait.set(id, { name, at: now }); } else if (!this.wait.delete(id)) return false; return this.names(now); }
  names(now) { const s = this.s, was = s.hold.length, list = [...this.wait.values()].map(w => w.name); if (!!was !== !!list.length) { s.time = where(s, now); s.at = now; } s.hold = list; return true; }
  tick(now) { let hit = false; for (const [id, w] of this.wait) if (now - w.at > 25e3) { this.wait.delete(id); this.skip.set(id, now + 60e3); hit = true; } return hit && this.names(now); }
  gone(id, now) { return this.wait.delete(id) && this.names(now); }
}
module.exports = { Follow, Lead, where };
