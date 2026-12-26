'use strict';
const path = require('path');
const { webContents } = require('electron');
const DIR = path.join(__dirname, '..', 'vendor', 'ublock');
const ready = new WeakMap();

// Loads the bundled uBlock Origin into a session and waits until its filters are active.
function protect(ses) {
  if (!ready.has(ses)) ready.set(ses, (async () => {
    await ses.extensions.loadExtension(DIR);
    for (let i = 0; i < 120; i++) {
      const bg = webContents.getAllWebContents().find(w => w.getType() === 'backgroundPage' && w.session === ses);
      if (bg && await bg.executeJavaScript('Boolean(self.µBlock && self.µBlock.readyToFilter)').catch(() => false)) return true;
      await new Promise(r => setTimeout(r, 250));
    }
    return false;
  })().catch(e => { console.error('uBlock Origin did not load:', e.message); return false; }));
  return ready.get(ses);
}
module.exports = { protect };
