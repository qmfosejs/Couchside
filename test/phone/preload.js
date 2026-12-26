const { ipcRenderer } = require('electron'), fs = require('fs'), D = process.env.PHONE_DATA + '/files/'; fs.mkdirSync(D, { recursive: true });
const go = m => (...a) => ipcRenderer.send('native', m, a);
window.Native = {
  fetch(id, method, url, headers, body) { const x = new XMLHttpRequest(); x.open('POST', 'https://app.couchside/__native'); x.onloadend = () => window.eval(`window.__n(${JSON.stringify(id)},${x.status === 200 ? x.responseText : '0,"","",""'})`); x.send(JSON.stringify({ method, url, headers, body })); },
  read: n => { try { return fs.readFileSync(D + n, 'utf8'); } catch { return null; } }, write: (n, t) => { fs.writeFileSync(D + n, t); return true; },
  encrypt: t => 'ks:' + Buffer.from(t).toString('base64'), decrypt: t => Buffer.from(t.slice(3), 'base64').toString(), about: () => 'Test Phone', version: () => '1.14.0', country: () => 'US',
  ...Object.fromEntries(['openUrl', 'awake', 'full', 'find', 'youtube', 'youtubeAt', 'youtubeRun', 'autoSmall', 'small'].map(m => [m, go(m)])),
};
