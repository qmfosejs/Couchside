const $ = id => document.getElementById(id), body = document.body; let hide, paused = false;
const wake = (ms = 2200) => { body.classList.add('show'); clearTimeout(hide); hide = setTimeout(() => { if (!paused && !body.classList.contains('by-pad')) body.classList.remove('show'); }, ms); };
const clock = s => { s = Math.floor(s || 0); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
const act = { play: () => mini.send('toggle'), back: () => mini.send('skip', -10), fwd: () => mini.send('skip', 10), expand: () => mini.send('expand'), small: () => mini.send('small'), close: () => mini.send('close') };
for (const id in act) $(id).onclick = () => { wake(); act[id](); };
$('line').onclick = e => { const r = $('line').getBoundingClientRect(); mini.send('seek', (e.clientX - r.left) / r.width); };
const pad = document.querySelector('.pad'); let from = null, moved = 0;
pad.onpointerdown = e => { if (e.button) return; pad.setPointerCapture(e.pointerId); from = [e.screenX, e.screenY]; mini.send('drag'); };
pad.onpointermove = e => { if (from && Math.hypot(e.screenX - from[0], e.screenY - from[1]) > 4) moved = Date.now(); };
pad.onpointerup = pad.onpointercancel = pad.onlostpointercapture = () => { from = null; mini.send('drop'); };
pad.ondblclick = () => { if (Date.now() - moved > 700) act.expand(); }; // moving it twice quickly is not a double-click
addEventListener('mousemove', () => wake()); document.addEventListener('mouseleave', () => wake(300));
addEventListener('keydown', e => { const f = { ' ': act.play, ArrowLeft: act.back, ArrowRight: act.fwd, Escape: act.close, Enter: null }[e.key]; if (f && !(e.key === ' ' && e.target.matches('button'))) { e.preventDefault(); wake(); f(); } });
const icon = $('play').querySelector('path');
mini.on(s => {
  if (s.pad !== undefined) { body.classList.toggle('by-pad', s.pad); body.classList.remove('tipped'); return wake(s.pad ? 2200 : 900); }
  if (s.fresh) { body.classList.toggle('tipped', !!s.tip); setTimeout(() => body.classList.remove('tipped'), 6000); return wake(s.tip ? 6000 : 3500); }
  if (paused !== s.paused) { paused = s.paused; wake(); }
  icon.setAttribute('d', s.paused ? 'M7 4.5v15l12-7.5z' : 'M6 5h4v14H6zM14 5h4v14h-4z'); $('play').title = s.paused ? 'Play' : 'Pause'; $('play').setAttribute('aria-label', $('play').title); $('k-play').textContent = $('play').title;
  $('time').textContent = s.duration ? `${clock(s.time)} / ${clock(s.duration)}` : clock(s.time); document.querySelector('#line i').style.width = s.duration ? s.time / s.duration * 100 + '%' : 0;
});
