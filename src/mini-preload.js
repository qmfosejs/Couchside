'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mini', { send: (cmd, arg) => ipcRenderer.send('mini', String(cmd), arg), on: fn => ipcRenderer.on('state', (_e, s) => fn(s)) });
