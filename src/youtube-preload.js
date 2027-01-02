'use strict';
// Controller support and skipping while a YouTube video is on screen. Runs isolated from the page.
const { ipcRenderer } = require('electron');
// What Controller Companion and the like make of a press that Couchside already hears itself: left out. The pointer they move stays, because the page has things that only a pointer reaches
let padAt = -1e4; // when a button was last down
{ const pads = () => { for (const p of navigator.getGamepads()) if (p && p.buttons.some(b => b.pressed)) { padAt = performance.now(); break; } return performance.now() - padAt < 150; }; setInterval(pads, 30);
  for (const t of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'keydown', 'keyup', 'keypress']) addEventListener(t, e => { if (e.isTrusted && pads()) { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); } }, true); }
if (window === window.top) {
  const video = () => document.querySelector('video');
  const seek = d => { const v = video(); if (v) v.currentTime += d; };

  // ---- skipping ----
  let segs = [], mode = 'auto', offer = null, box = null, boxTimer;
  const done = new Set();
  function show(label, action, ms) {
    hide(); box = document.createElement('div');
    box.style.cssText = 'position:fixed;right:28px;bottom:92px;z-index:2147483647;display:flex;gap:14px;align-items:center;background:#241b31;color:#f6f1fa;font:600 16px "Segoe UI",sans-serif;padding:10px 12px 10px 18px;border-radius:8px;box-shadow:0 10px 30px #0008';
    if (label) box.append(label);
    const b = document.createElement('button'); b.textContent = action.text;
    b.style.cssText = 'font:inherit;border:0;border-radius:6px;padding:8px 16px;cursor:pointer;background:#ffb52e;color:#1b1206';
    b.addEventListener('click', e => { e.stopPropagation(); hide(); action.run(); }); box.append(b);
    (document.fullscreenElement || document.documentElement).append(box);
    if (ms) boxTimer = setTimeout(hide, ms);
  }
  function hide() { clearTimeout(boxTimer); box?.remove(); box = null; offer = null; }
  const jump = s => { const v = video(); if (!v) return; done.add(s); v.currentTime = v.duration ? Math.min(s.end, v.duration - 0.2) : s.end; };
  function checkSkips() {
    const v = video(); if (!segs.length || mode === 'off' || !v || v.seeking || v.paused || !v.duration) return;
    const t = v.currentTime, s = segs.find(x => !done.has(x) && t >= x.start && t < x.end - 1 && !(x.length && Math.abs(x.length - v.duration) > 3));
    if (!s) { if (offer) hide(); return; }
    if (mode === 'ask') { if (offer !== s) { show('', { text: `Skip ${s.kind}`, run: () => jump(s) }); offer = s; } return; }
    jump(s); show(`Skipped ${s.kind}`, { text: 'Undo', run: () => { v.currentTime = s.start; } }, 6000);
  }
  ipcRenderer.on('skips', (_e, list, m) => { segs = list; mode = m; done.clear(); hide(); });

  // Chapters: small gaps on YouTube's timeline where each part begins, unless YouTube draws them itself
  let marks = []; ipcRenderer.on('chapters', (_e, l) => { marks = l; document.querySelector('.cs-chapters')?.remove(); drawMarks(); }); ipcRenderer.on('seek', (_e, t) => { const v = video(); if (v) { v.currentTime = t; v.play().catch(() => { }); } });
  function drawMarks() {
    const line = document.querySelector('.ytp-progress-bar'), v = video(), was = document.querySelector('.cs-chapters'); if (!line || !v?.duration || marks.length < 2 || line.querySelectorAll('.ytp-chapter-hover-container').length > 1) return was?.remove(); if (was?.parentElement === line) return; was?.remove();
    const el = document.createElement('div'); el.className = 'cs-chapters'; el.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:60'; for (const t of marks) if (t > 0 && t < v.duration) { const i = document.createElement('i'); i.style.cssText = `position:absolute;top:0;bottom:0;width:3px;margin-left:-1px;background:#111;left:${t / v.duration * 100}%`; el.append(i); } line.append(el);
  }
  setInterval(drawMarks, 1500);

  // What friends in a watch party do
  let said = null, saidTimer; ipcRenderer.on('say', (_e, t) => { said?.remove(); clearTimeout(saidTimer); said = document.createElement('div'); said.textContent = String(t).slice(0, 160); said.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:24px;z-index:2147483647;background:#241b31;color:#f6f1fa;font:600 16px "Segoe UI",sans-serif;padding:12px 18px;border-radius:8px;box-shadow:0 10px 30px #0008;pointer-events:none;max-width:80vw'; (document.fullscreenElement || document.documentElement).append(said); saidTimer = setTimeout(() => said?.remove(), 4000); });

  // ---- controller ----
  const act = {
    0: () => { if (offer) { const s = offer; hide(); jump(s); return; } const v = video(); if (v) v.paused ? v.play() : v.pause(); },
    1: () => ipcRenderer.send('yt-control', 'back'),
    14: () => seek(-10), 15: () => seek(10),
    12: () => ipcRenderer.send('yt-volume', .1), 13: () => ipcRenderer.send('yt-volume', -.1),
  };
  // The buttons that can be changed in Settings, Controls. The usual ones until the app has told which
  const does = { back10: () => seek(-10), ahead10: () => seek(10), back60: () => seek(-60), ahead60: () => seek(60), panel: () => ipcRenderer.send('yt-control', 'panel'), full: () => ipcRenderer.send('yt-control', 'immersive'), mute: () => { const v = video(); if (v) v.muted = !v.muted; } }, AT = { 4: 'lb', 5: 'rb', 6: 'lt', 7: 'rt', 2: 'x', 3: 'y', 8: 'view', 9: 'menu', 11: 'r3' };
  let buttons = { lb: 'back10', rb: 'ahead10', lt: 'back60', rt: 'ahead60', x: 'panel', y: 'full' }; ipcRenderer.on('buttons', (_e, b) => { buttons = b; }); const press = i => AT[i] ? does[buttons[AT[i]]]?.() : act[i]?.();
  ipcRenderer.on('act', (_e, i) => press(i));
  // The mouse pointer hides when it has not moved for a while, unless the video is paused
  let still = null; const css = document.createElement('style'); css.textContent = 'html.cs-still,html.cs-still *{cursor:none!important}'; const showMouse = () => document.documentElement?.classList.remove('cs-still');
  // A trembling pointer, or one that drifts with a stick, does not count as moved: the same rule as ui/still.js
  let from = null, last = null; const real = e => { const t = performance.now(), hidden = document.documentElement?.classList.contains('cs-still'), jump = !!last && Math.hypot(e.screenX - last[0], e.screenY - last[1]) >= 40; last = [e.screenX, e.screenY]; if (jump || !from || t - from.t > 500) { from = { x: e.screenX, y: e.screenY, t }; return jump; } if (Math.hypot(e.screenX - from.x, e.screenY - from.y) < (t - padAt < 6e5 ? 40 : hidden ? 16 : 4)) return false; from = { x: e.screenX, y: e.screenY, t }; return true; };
  const moved = e => { if (e && e.type === 'mousemove' && !real(e)) return; if (!css.isConnected) document.documentElement?.append(css); showMouse(); clearTimeout(still); still = setTimeout(() => { const v = video(); if (v && !v.paused) document.documentElement.classList.add('cs-still'); else moved(); }, 2500); };
  for (const t of ['mousemove', 'mousedown', 'wheel']) addEventListener(t, moved, { capture: true, passive: true }); addEventListener('DOMContentLoaded', () => moved());
  // ---- what the buttons do, over the video. It rests when nobody moves ----
  const WORDS = { back10: 'Back 10 sec', ahead10: 'Ahead 10 sec', back60: 'Back 1 min', ahead60: 'Ahead 1 min', panel: 'Comments', full: 'Full screen', mute: 'Sound off or on' }, NAMES = { lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', x: 'X', y: 'Y', view: 'View', menu: 'Menu', r3: 'Press right stick' }; let row = null, rowTimer;
  const hideRow = () => { clearTimeout(rowTimer); if (row) row.style.opacity = '0'; };
  const showRow = () => {
    const l = []; for (const [b, n] of Object.entries(NAMES)) { const t = buttons[b] === 'panel' && buttons.kid ? null : WORDS[buttons[b]]; if (t) l.push([n, t]); } const two = (a, b, x, y, t) => { const i = l.findIndex(r => r[0] === a && r[1] === x), j = l.findIndex(r => r[0] === b && r[1] === y); if (i >= 0 && j >= 0) { l[i] = [`${a} ${b}`, t]; l.splice(j, 1); } };
    two('LB', 'RB', WORDS.back10, WORDS.ahead10, '10 seconds'); two('LT', 'RT', WORDS.back60, WORDS.ahead60, '1 minute'); l.unshift(['A', offer ? 'Skip' : 'Pause or play']); l.push(['▲ ▼', 'Volume'], ['B', 'Back']);
    if (!row) { row = document.createElement('div'); row.id = 'cs-row'; row.setAttribute('aria-hidden', 'true'); row.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:20px;z-index:2147483646;display:flex;flex-wrap:wrap;justify-content:center;gap:8px 18px;width:max-content;max-width:94vw;box-sizing:border-box;padding:9px 18px;border-radius:24px;background:#0e0b14f2;color:#f6f1fa;font:600 15px "Segoe UI",sans-serif;box-shadow:0 8px 26px #0009;pointer-events:none;opacity:0;transition:opacity .25s'; }
    row.replaceChildren(...l.map(([k, t]) => { const s = document.createElement('span'), b = document.createElement('b'); s.style.cssText = 'display:flex;align-items:center;gap:7px;white-space:nowrap'; b.style.cssText = `min-width:25px;height:25px;box-sizing:border-box;padding:0 7px;border-radius:13px;display:grid;place-items:center;background:#3a3247;font-size:13px;color:${{ A: '#7ed45a', X: '#64aef5', B: '#ff7b6e', Y: '#f5c84c' }[k] || '#f6f1fa'}`; b.textContent = k; s.append(b, t); return s; }));
    const home = document.fullscreenElement || document.documentElement; if (!home) return; if (row.parentNode !== home) { home.append(row); row.getBoundingClientRect(); } row.style.opacity = '1'; clearTimeout(rowTimer); rowTimer = setTimeout(hideRow, 5000);
  };
  const stick = new Map(), moving = p => { let on = false; for (let i = 0; i < 4; i++) { const k = p.index + ':' + i, v = p.axes[i] || 0, was = stick.get(k) ?? v; if (Math.abs(v) > .3 && Math.abs(v - was) > .08) on = true; stick.set(k, v); } return on; };
  const held = new Set(); let first = true, active = true, away = false, since = 0; // since: when the controller was handed over to this page. The press that did it is still down then, and is not meant for here too
  const mine = () => active && !away, change = f => { const was = mine(); f(); if (!was && mine()) since = performance.now(); };
  ipcRenderer.on('away', (_e, on) => change(() => { away = on; }));
  ipcRenderer.on('pad', (_e, on) => { change(() => { active = on; }); if (!on) hideRow(); else if (performance.now() - padAt < 2000 || [...navigator.getGamepads()].some(p => p?.buttons.some(b => b.pressed))) showRow(); });
  setInterval(() => {
    checkSkips();
    for (const p of navigator.getGamepads()) if (p && moving(p) && !first && mine()) showRow();
    for (const p of navigator.getGamepads()) if (p) p.buttons.forEach((b, i) => {
      const k = p.index + ':' + i;
      if (b.pressed && !held.has(k)) { held.add(k); if (!first && mine() && performance.now() - since > 150) { ipcRenderer.send('pad-used', i); press(i); if (i !== 1 && active) showRow(); } } else if (!b.pressed) held.delete(k);
    });
    first = false;
  }, 40);
}
// The side buttons of a mouse
addEventListener('mouseup', e => { if (!e.isTrusted || e.button !== 3 && e.button !== 4) return; e.preventDefault(); e.stopImmediatePropagation(); ipcRenderer.send('side-button', e.button === 3 ? -1 : 1); }, true);
