// A phone-sized window that stands in for MainActivity.java, so the Android app's pages can be driven on a PC.
const { app, BrowserWindow, WebContentsView, ipcMain } = require('electron'), path = require('path'), fs = require('fs'); app.setPath('userData', process.env.PHONE_DATA + '/chrome');
let win, yt = null; const log = global.nativeLog = [], clean = fs.readFileSync(path.join(process.env.PHONE_WWW, 'youtube-clean.js'), 'utf8'), js = c => win.webContents.executeJavaScript(c, true).catch(() => { });
const S = 1, box = (x, y, w, h) => ({ x: Math.round(x / S), y: Math.round(y / S), width: Math.round(w / S), height: Math.round(h / S) });
ipcMain.on('native', (e, m, a) => {
  log.push([m, ...a]);
  if (m === 'youtube') { if (yt) { win.contentView.removeChildView(yt); yt.webContents.close(); yt = null; } if (a[0]) { yt = new WebContentsView(); win.contentView.addChildView(yt); yt.setBounds(box(...a.slice(1))); yt.webContents.loadURL(a[0], { httpReferrer: 'https://app.couchside/' }).then(() => yt?.webContents.executeJavaScript(clean)).catch(() => { }); } }
  if (m === 'youtubeAt' && yt) yt.setBounds(box(...a));
  if (m === 'youtubeRun') { if (!yt) js(`window.__y(${JSON.stringify(a[0])},null)`); else yt.webContents.executeJavaScript(a[1], true).then(v => js(`window.__y(${JSON.stringify(a[0])},${JSON.stringify(v ?? null)})`), () => js(`window.__y(${JSON.stringify(a[0])},null)`)); }
  if (m === 'find' && a[0] && process.env.PHONE_PC) setTimeout(() => js(`window.__pc&&window.__pc('goodboy','${process.env.PHONE_PC}')`), 400);
  if (m === 'full') win.setContentSize(...a[0] ? [860, 400] : [400, 860]);
});
app.whenReady().then(() => { win = new BrowserWindow({ width: 400, height: 860, useContentSize: true, frame: false, backgroundColor: '#15101d', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: false, sandbox: false, backgroundThrottling: false } }); win.loadURL('https://app.couchside/index.html').catch(() => { }); }).catch(e => { global.startError = e.stack; });
