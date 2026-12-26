// Profile pictures: choose a photo, drag it into place, zoom, and keep a small square copy on this PC.
import { h } from './lib.js';
const SIZE = 264;
export const face = p => p.pic ? h('img', { src: p.pic, alt: '' }) : p.name[0].toUpperCase();

export function pictureField(p, name, fail) {
  let pic = p?.pic || null, img = null, zoom = 1, x = 0, y = 0, changed = false, canvas = null;
  const el = h('div', { class: 'photo', style: p ? { '--c': p.color } : {} }), file = h('input', { type: 'file', accept: 'image/*', tabindex: '-1', 'aria-hidden': 'true' });
  file.onchange = async () => {
    const f = file.files[0]; file.value = ''; if (!f) return; fail('');
    try { img = await createImageBitmap(f); } catch { return fail('That picture could not be opened. Use a JPG or PNG. iPhone photos may need to be saved as JPG first.'); }
    zoom = 1; x = y = 0; changed = true; draw();
  };
  const paint = () => { // x and y move the picture away from its middle, never past its edges
    const s = SIZE / Math.min(img.width, img.height) * zoom, w = img.width * s, t = img.height * s, mx = (w - SIZE) / 2, my = (t - SIZE) / 2; x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y));
    const c = canvas.getContext('2d'); c.fillStyle = '#241b31'; c.fillRect(0, 0, SIZE, SIZE); c.imageSmoothingQuality = 'high'; c.drawImage(img, (SIZE - w) / 2 + x, (SIZE - t) / 2 + y, w, t);
  };
  function draw() {
    const choose = h('button', { class: 'btn', type: 'button', onclick: () => file.click() }, img || pic ? 'Choose another' : 'Add a picture');
    const drop = (img || pic) && h('button', { class: 'btn quiet', type: 'button', onclick: () => { img = pic = null; changed = true; draw(); } }, 'Remove picture'); let shown;
    if (img) {
      canvas = shown = h('canvas', { width: SIZE, height: SIZE, 'aria-label': 'Your picture. Drag to move it.' }); let from = null;
      canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); from = [e.clientX, e.clientY, x, y]; }; canvas.onpointerup = canvas.onpointercancel = () => { from = null; };
      canvas.onpointermove = e => { if (!from) return; const k = SIZE / canvas.clientWidth; x = from[2] + (e.clientX - from[0]) * k; y = from[3] + (e.clientY - from[1]) * k; paint(); };
      paint();
    } else shown = h('div', { class: 'none disc' }, pic ? h('img', { src: pic, alt: '' }) : name()?.trim()[0]?.toUpperCase() || '?');
    const range = img && h('input', { type: 'range', min: '100', max: '400', value: String(zoom * 100), 'aria-label': 'Zoom', oninput: e => { const z = e.target.value / 100; x *= z / zoom; y *= z / zoom; zoom = z; paint(); } });
    el.replaceChildren(shown, h('div', { class: 'side-tools' }, img && h('span', { class: 'note' }, 'Drag the picture to move it. Use the slider to zoom.'), range, choose, drop), file);
  }
  draw();
  return { el, letter: () => { if (!img && !pic) el.querySelector('.none').textContent = name().trim()[0]?.toUpperCase() || '?'; }, value: () => !changed ? {} : { pic: img ? canvas.toDataURL('image/jpeg', 0.86) : null } };
}
