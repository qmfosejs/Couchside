// Prints the landscape away from the page, so nothing stutters while it does.
import { sky, land, clouds, page } from './land.js';
onmessage = ({ data: { id, W, H, env } }) => { const sheet = (w = W) => new OffscreenCanvas(w, H), a = sheet(), b = sheet(W * 2), c = sheet(); const L = sky(a.getContext('2d'), W, H, env); clouds(b.getContext('2d'), W, H, env); land(c.getContext('2d'), W, H, env, a); const out = [a, b, c].map(x => x.transferToImageBitmap()); postMessage({ id, out, look: page(L) }, out); };
