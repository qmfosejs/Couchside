for (const id of ['min', 'max', 'close']) document.getElementById(id).onclick = () => frame.send(id);
// The bar has the color of the theme, which can be anything between white at noon and black at night. What stands on it takes whichever of two inks reads better there
const light = c => { const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }, contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const DARK = '#14181c', LIGHT = '#f6f1fa';
function dress({ bar, text }) {
  const ink = contrast(DARK, bar) > contrast(LIGHT, bar) ? DARK : LIGHT, s = document.body.style; document.querySelector('.bar').style.background = bar;
  s.color = contrast(text, bar) >= 4.5 ? text : ink; s.setProperty('--ink', ink); s.setProperty('--rest', ink === DARK ? '#0000001c' : '#ffffff26'); s.setProperty('--over', ink === DARK ? '#0000003a' : '#ffffff47');
}
frame.on(s => { document.body.classList.toggle('show', s.shown); document.body.classList.toggle('max', s.maximized); if (s.look) dress(s.look); });
