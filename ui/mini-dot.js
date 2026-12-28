// The small round button that stays while only the sound plays. Press it for the video, drag it to move it
const dot = document.getElementById('dot'); let from = null, moved = false;
dot.onpointerdown = e => { if (e.button) return; dot.setPointerCapture(e.pointerId); from = [e.screenX, e.screenY]; moved = false; mini.send('drag'); };
dot.onpointermove = e => { if (from && Math.hypot(e.screenX - from[0], e.screenY - from[1]) > 4) moved = true; };
dot.onpointerup = dot.onpointercancel = dot.onlostpointercapture = () => { if (from) mini.send('drop'); from = null; };
dot.onclick = () => { if (!moved) mini.send('back'); moved = false; };
mini.on(s => dot.classList.toggle('on', !s.paused));
