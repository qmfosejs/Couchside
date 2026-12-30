'use strict';
// Rules every page inside Couchside lives by, whichever part of the app opened it. Set before the first page exists.
const { app } = require('electron');
const ALLOWED = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock']);
// The one exception: the picture for a TV (tube-cast.js). Couchside itself says right before which of its own videos it is about to copy, and that is good for one time and a few seconds.
// No page can get this by asking, and a camera or a microphone is never part of it
let next = null; const mayCopy = (w, p) => { if (p !== 'display-capture' || !next || Date.now() > next.until || !next.pages.includes(w)) return false; next = null; return true; };
module.exports = function harden() {
  app.on('session-created', s => {
    // No camera, microphone, location, notifications, USB and so on. The person is never asked, because nothing here needs them
    s.setPermissionRequestHandler((w, p, cb) => cb(ALLOWED.has(p) || mayCopy(w, p))); s.setPermissionCheckHandler((_w, p) => ALLOWED.has(p)); s.setDevicePermissionHandler?.(() => false);
    s.on('will-download', e => e.preventDefault()); // updates come through updates.js, which checks them
  });
  app.on('web-contents-created', (_e, wc) => {
    wc.on('will-attach-webview', e => e.preventDefault());
    // Only web pages and the add-ons that came with Couchside, never a file or another program
    wc.on('will-navigate', e => { if (!/^(https?|chrome-extension|devtools|about):/i.test(e.url)) e.preventDefault(); });
  });
};
module.exports.copyOnce = (...pages) => { next = { pages, until: Date.now() + 8000 }; };
