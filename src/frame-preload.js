'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('frame', { send: what => ipcRenderer.send('frame', String(what)), on: fn => ipcRenderer.on('frame', (_e, s) => fn(s)) });
