'use strict';
// A page nobody sees. It takes the picture and sound of one video that plays in Couchside and makes a stream of it for the TV.
const { ipcRenderer } = require('electron'); let rec = null, stream = null, turn = 0;
const end = () => { turn++; try { if (rec && rec.state !== 'inactive') rec.stop(); } catch { } stream?.getTracks().forEach(t => t.stop()); rec = stream = null; };
ipcRenderer.on('go', async (_e, { id, width, height, bits }) => {
  end(); const mine = turn; try {
    const from = { chromeMediaSource: 'tab', chromeMediaSourceId: id }, s = await navigator.mediaDevices.getUserMedia({ audio: { mandatory: from }, video: { mandatory: { ...from, minWidth: width, minHeight: height, maxWidth: width, maxHeight: height, maxFrameRate: 30 } } }); if (mine !== turn) return s.getTracks().forEach(t => t.stop()); stream = s;
    const r = rec = new MediaRecorder(s, { mimeType: 'video/webm;codecs=vp8,opus', videoBitsPerSecond: bits, audioBitsPerSecond: 192e3, videoKeyFrameIntervalDuration: 2000 }); let line = Promise.resolve();
    r.ondataavailable = e => { line = line.then(async () => { const b = new Uint8Array(await e.data.arrayBuffer()); if (mine === turn && b.length) ipcRenderer.send('tv-part', b); }); }; r.onerror = e => { if (mine === turn) ipcRenderer.send('tv-trouble', String(e.error?.name)); }; s.getVideoTracks()[0].onended = () => { if (mine === turn) ipcRenderer.send('tv-trouble', 'ended'); }; r.start(250);
  } catch (e) { if (mine === turn) ipcRenderer.send('tv-trouble', String(e.name)); }
});
ipcRenderer.on('pause', () => { if (rec?.state === 'recording') rec.pause(); }); ipcRenderer.on('resume', () => { if (rec?.state === 'paused') rec.resume(); }); ipcRenderer.on('end', end);
