'use strict';
// Programs such as Controller Companion also turn some buttons into play, next and previous for whatever music player runs, so Spotify could start while somebody only wanted to search.
// While the controller is in use here, those keys stop at Couchside. A real media key still works then, for what Couchside itself plays. Nothing is held when another window is in front.
const KEYS = { MediaPlayPause: 'toggle', MediaNextTrack: 'next', MediaPreviousTrack: 'back' }, KEEP = 10 * 60e3, SAME = 1500;
class MediaKeys {
  // keys: Electron's globalShortcut. focused(): is this window in front. on(what): somebody pressed a real one
  constructor(keys, focused, on, { now = () => Date.now(), keep = KEEP } = {}) { Object.assign(this, { keys, focused, on, now, keep, padAt: -1e9, held: false, timer: null }); }
  used() { this.padAt = this.now(); this.hold(); }
  // Back in front: held from the start when the controller was used a little while ago
  front() { if (this.now() - this.padAt < this.keep) this.hold(); }
  hold() {
    if (!this.focused()) return this.free(); clearTimeout(this.timer); this.timer = setTimeout(() => this.free(), this.keep); this.timer.unref?.(); if (this.held) return; this.held = true;
    for (const [k, what] of Object.entries(KEYS)) try { this.keys.register(k, () => { if (this.now() - this.padAt > SAME) this.on(what); }); } catch { /* another program has it */ }
  }
  free() { clearTimeout(this.timer); if (!this.held) return; this.held = false; for (const k of Object.keys(KEYS)) try { this.keys.unregister(k); } catch { } }
}
module.exports = { MediaKeys };
