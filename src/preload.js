'use strict';
const { contextBridge, ipcRenderer } = require('electron');
if (window === window.top) contextBridge.exposeInMainWorld('couchside', {
  call: async (method, ...args) => { const r = await ipcRenderer.invoke('api', method, args); if (r.error) throw new Error(r.error); return r.value; },
  on: fn => ipcRenderer.on('event', (_e, name, data) => fn(name, data)),
});
