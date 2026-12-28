// Paints or prints the landscape away from the page, so nothing stutters while it does.
import { sky, land, clouds, page } from './land.js';
import { paintingOf, paintSky, paintClouds, paintLand } from './painted.js';
let newest = 0;
onmessage = async ({ data: { id, W, H, env } }) => {
  newest = id; const sheet = (w = W) => new OffscreenCanvas(w, H), a = sheet(), b = sheet(W * 2), c = sheet(), name = paintingOf(env.place, env.park); let L = null;
  if (name) try { L = paintSky(a.getContext('2d'), W, H, env); paintClouds(b.getContext('2d'), W, H, env); await paintLand(c.getContext('2d'), W, H, name, env); if (id !== newest) return; } catch { L = null; for (const x of [a, b, c]) x.getContext('2d').clearRect(0, 0, x.width, H); }
  if (!L) { L = sky(a.getContext('2d'), W, H, env); clouds(b.getContext('2d'), W, H, env); land(c.getContext('2d'), W, H, env, a); }
  const out = [a, b, c].map(x => x.transferToImageBitmap()); postMessage({ id, out, look: page(L) }, out);
};
