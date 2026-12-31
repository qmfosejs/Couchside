'use strict';
// Couchside's own title bar. It lives on the window's base page, with everything else placed below it.
// Maximized or full screen, the content covers it; touching the top edge of the screen slides the content down to show it.
// Full screen that began with a video ends with it, so nobody is left in the menus without a way to minimize.
const { ipcMain, screen } = require('electron');
const HEIGHT = 32;
class Frame {
  constructor(win, relayout, video = () => false) {
    this.win = win; this.relayout = relayout; this.video = video; this.peek = false;
    ipcMain.on('frame', (e, what) => { if (e.sender !== win.webContents) return; if (what === 'min') win.minimize(); if (what === 'close') win.close(); if (what === 'max') win.isFullScreen() ? win.setFullScreen(false) : win.isMaximized() ? win.unmaximize() : win.maximize(); });
    for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'restore']) win.on(ev, () => { this.peek = false; this.update(); });
    win.on('enter-full-screen', () => { this.forVideo = !this.held?.() && !!this.video(); this.gone = 0; }); win.on('leave-full-screen', () => { this.forVideo = false; });
    win.webContents.on('did-finish-load', () => this.update());
    this.timer = setInterval(() => this.watch(), 100); win.on('closed', () => clearInterval(this.timer));
  }
  covered() { return this.win.isMaximized() || this.win.isFullScreen(); }
  // Where the app's content goes
  area() {
    const { width, height } = this.win.getContentBounds();
    if (!this.covered()) return { x: 0, y: HEIGHT, width, height: Math.max(0, height - HEIGHT) };
    return { x: 0, y: this.peek ? HEIGHT : 0, width, height }; // keeps its size while sliding, so video does not jump
  }
  watch() {
    if (this.held?.()) this.forVideo = false; if (this.forVideo && this.win.isFullScreen()) { this.gone = this.video() ? 0 : this.gone + 1; if (this.gone >= 8) { this.forVideo = false; this.win.setFullScreen(false); } } // the video has been gone for a moment, and no other one took its place
    if (!this.covered() || this.win.isMinimized() || !this.win.isFocused()) { if (this.peek) { this.peek = false; this.update(); } return; }
    const c = screen.getCursorScreenPoint(), b = this.win.getContentBounds(), inside = c.x >= b.x && c.x < b.x + b.width;
    const want = inside && c.y >= b.y - 10 && (this.peek ? c.y < b.y + HEIGHT + 10 : c.y <= b.y + 1);
    if (want === this.peek) { this.since = 0; return; }
    this.since = (this.since || 0) + 1; if (this.since < (want ? 2 : 4)) return; // ignore a quick brush past the edge
    this.since = 0; this.peek = want; this.update();
  }
  update() { if (this.win.isDestroyed()) return; this.win.webContents.send('frame', { shown: !this.covered() || this.peek, maximized: this.covered(), look: this.look || null }); this.relayout(); }
}
module.exports = { Frame };
