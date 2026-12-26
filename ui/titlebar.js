for (const id of ['min', 'max', 'close']) document.getElementById(id).onclick = () => frame.send(id);
frame.on(s => { document.body.classList.toggle('show', s.shown); document.body.classList.toggle('max', s.maximized); if (s.look) { document.querySelector('.bar').style.background = s.look.bar; document.body.style.color = s.look.text; } });
