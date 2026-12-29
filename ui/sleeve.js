// Presses a picture onto a record sleeve: matte ink on uncoated card, the way old sleeves were printed. Video pictures are glossy and bright, so on the painted desk they looked pasted on.
const S = 640, RIM = 22; let paper = null;
// Card: fibres and specks, drawn once
function card() {
  if (paper) return paper; paper = document.createElement('canvas'); paper.width = paper.height = S; const g = paper.getContext('2d'), d = g.createImageData(S, S); let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, v = 128 + (r() - .5) * 74 + Math.sin(y * 1.9 + Math.sin(x * .021) * 5) * 5; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.putImageData(d, 0, 0);
  g.globalCompositeOperation = 'source-over'; g.lineWidth = .8; for (let i = 0; i < 520; i++) { const x = r() * S, y = r() * S, a = r() * 6.3, l = 4 + r() * 13; g.strokeStyle = r() < .5 ? '#ffffff30' : '#00000026'; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * .5 + 2, y + Math.sin(a) * l * .5, x + Math.cos(a + .4) * l, y + Math.sin(a + .4) * l); g.stroke(); }
  return paper;
}
export function press(img) {
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), w = img.naturalWidth, h = img.naturalHeight, box = S - RIM * 2, on = (op, fill, a = 1) => { g.globalCompositeOperation = op; g.globalAlpha = a; g.fillStyle = fill; g.fillRect(RIM, RIM, box, box); };
  g.fillStyle = '#efe2c8'; g.fillRect(0, 0, S, S);
  // The middle of the picture. A 4:3 video picture has black bars above and below, which stay off the sleeve
  const tall = Math.abs(w / h - 4 / 3) < .02 ? h * .74 : h, side = Math.min(w, tall); g.filter = 'saturate(.62) contrast(.86) brightness(1.04) blur(.7px)'; g.imageSmoothingQuality = 'high'; g.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, RIM, RIM, box, box); g.filter = 'none';
  on('color', '#a9713f', .2); // one warm ink runs through everything, so it belongs to the lamplight
  on('lighten', '#3a2d25'); // black ink on card is never quite black
  on('multiply', '#f3e4c9'); // and the lightest it gets is the card itself
  g.globalCompositeOperation = 'soft-light'; g.globalAlpha = .62; g.drawImage(card(), 0, 0); g.globalCompositeOperation = 'multiply'; g.globalAlpha = .13; g.drawImage(card(), 0, 0);
  // Edges and corners rubbed pale by years on a shelf
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; let s = 3; const r = () => (s = s * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 420; i++) { const e = r() * 4 | 0, t = Math.pow(r(), .5) * (r() < .5 ? 1 : -1) * S / 2 + S / 2, o = Math.pow(r(), 3) * 15, x = [t, S - o, t, o][e], y = [o, t, S - o, t][e]; g.fillStyle = `rgba(250,240,220,${.1 + r() * .32})`; g.beginPath(); g.ellipse(x, y, 1 + r() * 5, .6 + r() * 1.6, e % 2 ? 1.57 : 0, 0, 7); g.fill(); }
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; return c;
}
// Two colours for the label in the middle of the record, out of its picture: the one that is seen most among the lively ones, muted like ink on paper
export async function labelInk(url) {
  const r = await fetch(url, { credentials: 'omit' }); if (!r.ok) throw new Error('no picture'); const at = URL.createObjectURL(await r.blob()), b = new Image(); b.src = at; try { await b.decode(); } finally { URL.revokeObjectURL(at); } const c = new OffscreenCanvas(32, 32), g = c.getContext('2d', { willReadFrequently: true }), W = b.naturalWidth, H = b.naturalHeight, t = Math.abs(W / H - 4 / 3) < .02 ? H * .13 : 0; g.drawImage(b, 0, t, W, H - t * 2, 0, 0, 32, 32);
  const d = g.getImageData(0, 0, 32, 32).data, bins = Array.from({ length: 18 }, () => [0, 0, 0, 0]); let light = 0;
  for (let i = 0; i < d.length; i += 4) { const [R, G, B] = [d[i] / 255, d[i + 1] / 255, d[i + 2] / 255], hi = Math.max(R, G, B), lo = Math.min(R, G, B), k = hi - lo, l = (hi + lo) / 2; light += l; if (k < .09 || l < .1 || l > .94) continue; const hue = 60 * (hi === R ? ((G - B) / k + 6) % 6 : hi === G ? (B - R) / k + 2 : (R - G) / k + 4), w = k * (1 - Math.abs(l - .5)), x = bins[Math.floor(hue / 20) % 18]; x[0] += w; x[1] += w * hue; x[2] += w * k / (1 - Math.abs(2 * l - 1) || 1); x[3] += w * l; }
  const top = bins.reduce((a, x) => x[0] > a[0] ? x : a), clamp = (v, a, z) => Math.min(z, Math.max(a, v)); if (top[0] < 3) { const l = Math.round(clamp(light / 1024, .3, .78) * 100); return { paper: `hsl(34 14% ${l}%)`, ink: l > 52 ? '#2a1a10' : '#f6e9d2' }; } // black and white pictures get a plain card
  const l = Math.round(clamp(top[3] / top[0], .4, .66) * 100), hue = Math.round(top[1] / top[0]), sat = Math.round(clamp(top[2] / top[0] * .72, .24, .58) * 100); return { paper: `hsl(${hue} ${sat}% ${l}%)`, ink: l > 50 || hue > 40 && hue < 190 && l > 44 ? '#26140c' : '#f8ecd6' };
}
