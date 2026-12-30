'use strict';
// Full screen as soon as somebody uses the controller in Couchside, for as long as they stay. Programs that turn a controller into a mouse
// step aside for a program in full screen, so a press never counts twice. A person who leaves full screen is left alone until they come back to Couchside.
class PadFull {
  // wanted(): the switch in Settings. told(on): shows or hides the button that leads to the desktop
  constructor(win, wanted, told = () => { }) {
    this.win = win; this.wanted = wanted; this.told = told; this.hold = false; this.paused = false;
    win.on('blur', () => { this.paused = false; }); win.on('leave-full-screen', () => { if (win.isFocused() && !win.isMinimized() && this.hold) this.paused = true; this.set(false); });
  }
  set(on) { if (this.hold === on) return; this.hold = on; this.told(on); }
  used() { if (this.paused || !this.wanted() || !this.win.isFocused()) return false; this.set(true); if (!this.win.isFullScreen()) this.win.setFullScreen(true); return true; }
  // A video that ends or a room that closes takes full screen along only when it brought it
  leave() { if (this.hold && this.wanted()) return; this.win.setFullScreen(false); }
}
module.exports = { PadFull };
