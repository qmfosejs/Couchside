'use strict';
// Rules every page inside Couchside lives by, whichever part of the app opened it. Set before the first page exists.
const { app } = require('electron');
const ALLOWED = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock']);
module.exports = function harden() {
  app.on('session-created', s => {
    // No camera, microphone, location, notifications, USB and so on. The person is never asked, because nothing here needs them
    s.setPermissionRequestHandler((_w, p, cb) => cb(ALLOWED.has(p))); s.setPermissionCheckHandler((_w, p) => ALLOWED.has(p)); s.setDevicePermissionHandler?.(() => false);
    s.on('will-download', e => e.preventDefault()); // updates come through updates.js, which checks them
  });
  app.on('web-contents-created', (_e, wc) => {
    wc.on('will-attach-webview', e => e.preventDefault());
    // Only web pages and the add-ons that came with Couchside, never a file or another program
    wc.on('will-navigate', e => { if (!/^(https?|chrome-extension|devtools|about):/i.test(e.url)) e.preventDefault(); });
  });
};
