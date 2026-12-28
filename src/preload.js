'use strict';
const { contextBridge, ipcRenderer } = require('electron');
if (window === window.top) contextBridge.exposeInMainWorld('couchside', {
  call: async (method, ...args) => { const r = await ipcRenderer.invoke('api', method, args); if (r.error) throw new Error(r.error); return r.value; },
  on: fn => ipcRenderer.on('event', (_e, name, data) => fn(name, data)),
});
// The side buttons of a mouse
addEventListener('mouseup', e => { if (!/\/play\.html$/.test(location.pathname) || !e.isTrusted || e.button !== 3 && e.button !== 4) return; e.preventDefault(); e.stopImmediatePropagation(); ipcRenderer.send('side-button', e.button === 3 ? -1 : 1); }, true);
