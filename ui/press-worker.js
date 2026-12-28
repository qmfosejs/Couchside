// Presses one picture at a time, away from the page, so nothing on screen waits for it
import { press } from './press.js';
onmessage = async ({ data: { id, bytes, pixels, w, h, look, seed } }) => {
  try {
    if (bytes) { const im = await createImageBitmap(new Blob([bytes])), s = Math.min(1, 1100 / Math.max(im.width, im.height)); if (im.width < 120 || im.height < 120) throw new Error('too small'); w = Math.round(im.width * s); h = Math.round(im.height * s); const cv = new OffscreenCanvas(w, h), g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, w, h); im.close(); pixels = g.getImageData(0, 0, w, h).data; }
    if (look === 'cover' || look === 'asis') { const im = new OffscreenCanvas(w, h); im.getContext('2d').putImageData(new ImageData(pixels, w, h), 0, 0); const out = new OffscreenCanvas(400, 600), g = out.getContext('2d'), s = Math.max(400 / w, 600 / h); g.imageSmoothingQuality = 'high'; if (look === 'cover') g.filter = 'sepia(.1) saturate(.94)'; g.drawImage(im, (400 - w * s) / 2, (600 - h * s) / 2, w * s, h * s); const file = await (await out.convertToBlob({ type: 'image/webp', quality: .92 })).arrayBuffer(); return postMessage({ id, file, inks: [], ms: 0 }, [file]); } // a real cover stays as it is, only cut to size
    const at = performance.now(), r = press(pixels, w, h, { look, seed }), out = new OffscreenCanvas(r.W, r.H); out.getContext('2d').putImageData(new ImageData(r.data, r.W, r.H), 0, 0); const file = await (await out.convertToBlob({ type: 'image/webp', quality: .9 })).arrayBuffer(), hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
    postMessage({ id, file, inks: r.inks.map(hex), ms: Math.round(performance.now() - at) }, [file]);
  } catch (e) { postMessage({ id, error: String(e.message || e) }); }
};
