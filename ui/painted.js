// The painted landscapes: a sky by the real sun, clouds that drift behind the mountains, and the land in the light and season of right now.
// The pictures in ui/assets/themes/national-park have their sky cut away, and every time of day lines up with the others.
import { light, page } from './land.js';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = (x, a, b) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), css = (c, a = 1) => `rgba(${c.map(v => Math.round(clamp(v, 0, 255))).join()},${a})`, rng = s => () => (s = s * 16807 % 2147483647) / 2147483647;
const FITS = { pnw: 'rainier', rockies: 'mountains', yosemite: 'mountains', denali: 'mountains', desert: 'desert', arches: 'desert', canyon: 'desert', zion: 'desert', hoodoos: 'desert', bigbend: 'desert', plains: 'plains', badlands: 'plains', woods: 'lake', smoky: 'lake', coast: 'coast', acadia: 'coast', glades: 'wetland' };
// Which painting shows a place. The one of Mount Rainier is only ever called Mount Rainier; places without a painting keep their print
export const paintingOf = (place, park) => place === 'rainier' ? !park || park === 'rainier' ? 'rainier' : null : park === 'olympic' ? 'coast' : park === 'sawtooth' ? 'sawtooth' : FITS[place] || null;
// ---- sky ---- [sun, top, upper, lower, horizon] in the evening, and what mornings look like instead
const EVE = [[-14, [9, 15, 38], [15, 26, 60], [26, 42, 82], [44, 64, 104]], [-6, [27, 38, 86], [68, 66, 120], [150, 98, 130], [226, 140, 108]], [1, [92, 128, 172], [150, 164, 184], [236, 190, 150], [250, 196, 136]], [9, [104, 160, 202], [152, 194, 214], [214, 220, 208], [244, 228, 196]], [22, [78, 146, 204], [122, 178, 220], [178, 210, 228], [218, 230, 230]]];
const MORN = { 1: [[27, 40, 88], [80, 80, 136], [170, 126, 156], [232, 164, 158]], 2: [[116, 138, 186], [168, 164, 196], [226, 184, 192], [246, 206, 188]] };
function hues(alt, morning, cloud) {
  const row = i => morning && MORN[i] || EVE[i].slice(1); let i = 0; while (i < EVE.length - 2 && alt > EVE[i + 1][0]) i++; const t = ease(alt, EVE[i][0], EVE[i + 1][0]), day = clamp((alt + 6) / 14), g = clamp((cloud - .3) / .7) * .86, l = row(i).map((c, k) => mix(c, row(i + 1)[k], t));
  return l.map((c, k) => { const m = (c[0] * .3 + c[1] * .5 + c[2] * .2) * (.86 + .1 * day) + 10 * k * day; return mix(c, [m * .95, m, m * 1.07], g); });
}
export function tones(env) { const L = light(env.alt, env.cloud), [top, upper, lower, rim] = hues(env.alt, env.morning, env.cloud); return { ...L, top, upper, lower, rim }; }
export function paintSky(g, W, H, env) {
  const L = tones(env), hor = H * .56, u = W / 1600, d = g.createLinearGradient(0, 0, 0, hor); [[0, L.top], [.38, L.upper], [.74, L.lower], [1, L.rim]].forEach(([p, c]) => d.addColorStop(p, css(c))); g.fillStyle = d; g.fillRect(0, 0, W, H);
  const r = rng(77), clear = 1 - env.cloud; if (L.night > 0 && clear > .1) for (let i = 0; i < 260; i++) { const y = r() ** 1.25 * hor, x = r() * W, z = (.5 + r() ** 6 * 1.5) * u, a = L.night * clear * (.25 + r() * .75) * (1 - y / hor * .75); g.fillStyle = css([255, 246, 224], a); g.beginPath(); g.arc(x, y, z, 0, 7); g.fill(); }
  const glow = (x, y, R, c, a) => { const q = g.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, css(c, a)); q.addColorStop(.25, css(c, a * .5)); q.addColorStop(1, css(c, 0)); g.fillStyle = q; g.fillRect(x - R, y - R, 2 * R, 2 * R); }, disc = (x, y, R, c, a) => { const q = g.createRadialGradient(x, y, R * .86, x, y, R * 1.08); q.addColorStop(0, css(c, a)); q.addColorStop(1, css(c, 0)); g.fillStyle = q; g.beginPath(); g.arc(x, y, R * 1.1, 0, 7); g.fill(); };
  const m = env.moon; if (m && m.alt > -2 && L.night > .05 && env.cloud < .95) {
    const x = m.x * W, y = H * (.5 - clamp(m.alt / 62) * .4), R = 25 * u, a = L.night * (1 - env.cloud * .85), ph = m.age * Math.PI / 180, c = new OffscreenCanvas(Math.ceil(R * 2.4), Math.ceil(R * 2.4)), q = c.getContext('2d'), o = R * 1.2, wax = m.age < 180; glow(x, y, R * 6, [214, 224, 246], a * .3 * (1 - Math.cos(ph)) / 2);
    q.fillStyle = css([248, 241, 218]); q.beginPath(); q.arc(o, o, R, wax ? -Math.PI / 2 : Math.PI / 2, wax ? Math.PI / 2 : Math.PI * 1.5); q.ellipse(o, o, Math.abs(Math.cos(ph)) * R, R, 0, wax ? Math.PI / 2 : -Math.PI / 2, wax ? -Math.PI / 2 : Math.PI / 2, (Math.cos(ph) > 0)); q.fill(); q.globalCompositeOperation = 'source-atop'; const k = rng(5); for (let i = 0; i < 9; i++) { q.fillStyle = css([190, 186, 176], .3); q.beginPath(); q.arc(o + (k() - .5) * R * 1.4, o + (k() - .5) * R * 1.4, R * (.08 + k() * .2), 0, 7); q.fill(); } g.globalAlpha = clamp(a); g.drawImage(c, x - o, y - o); g.globalAlpha = 1; }
  if (env.alt > -4) { const y = H * (.53 - clamp((env.alt + 1) / 62, -.1, 1) * .47), low = clamp(1 - env.alt / 16), x = env.sunX * W, a = 1 - env.cloud * .92, c = mix([255, 250, 232], [255, 190, 112], low); glow(x, y, (260 + 260 * low) * u, c, a * (.5 + .2 * low)); disc(x, y, (30 + low * 16) * u, mix([255, 253, 240], [255, 224, 164], low), a * .96); }
  return L;
}
// ---- clouds ---- built from many soft dabs: lit on top, shaded underneath
export function paintClouds(g, W, H, env, o = {}) {
  const L = o.tones || tones(env), r = rng(o.seed || 21), storm = env.storm ? .4 : 0, dim = clamp(.12 + L.day), lit = mix(mix(L.rim, [255, 253, 248], .72 * dim), [96, 104, 122], storm), shade = mix(mix(L.upper, L.lower, .5).map(v => v * (.94 - .1 * env.cloud)), [44, 50, 66], storm), n = Math.round(2 + env.cloud * 15);
  const c = new OffscreenCanvas(W * 2, Math.ceil(H * .62)), q = c.getContext('2d'); if (env.cloud > .55) { const d = q.createLinearGradient(0, 0, 0, H * .56); d.addColorStop(0, css(mix(shade, lit, .3), .72 * (env.cloud - .55) / .45)); d.addColorStop(1, css(lit, 0)); q.fillStyle = d; q.fillRect(0, 0, W * 2, H * .6); }
  for (let i = 0; i < n; i++) { const w = W * (.09 + r() * .13) * (1 + env.cloud * .7), h = w * (.16 + r() * .1), x = (i + .2 + r() * .6) / n * W * 2, y = H * (.1 + r() * (.24 + env.cloud * .08)), dabs = []; for (let k = 0; k < 54; k++) { const t = r() * 2 - 1, up = (1 - t * t) ** .8, v = r(); dabs.push([x + t * w * .5, y - up * h * (v * 1.1 - .12), h * (.2 + .32 * up * r() + .1), v]); }
    for (const dx of [-2 * W, 0, 2 * W]) { if (x + dx < -w || x + dx > 2 * W + w) continue; for (const [layer, off, a] of [[0, h * .13, .2], [1, 0, .26], [2, -h * .1, .24]]) for (const [X, Y, R, v] of dabs) { if (layer === 2 && v < .45) continue; const col = layer === 0 ? shade : layer === 1 ? mix(shade, lit, .45 + v * .4) : lit, z = q.createRadialGradient(X + dx, Y + off, 0, X + dx, Y + off, R); z.addColorStop(0, css(col, a * 1.9)); z.addColorStop(.8, css(col, a * 1.25)); z.addColorStop(1, css(col, 0)); q.fillStyle = z; q.fillRect(X + dx - R, Y + off - R, 2 * R, 2 * R); } } }
  g.globalAlpha = o.alpha ?? .55 + .4 * L.day; g.drawImage(c, 0, 0); g.globalAlpha = 1;
}
// ---- the land ----
const kept = new Map(); const picture = url => { let p = kept.get(url); kept.delete(url); p ||= fetch(new URL(url, import.meta.url)).then(r => { if (!r.ok) throw new Error('no picture'); return r.blob(); }).then(b => createImageBitmap(b)); kept.set(url, p); p.catch(() => kept.delete(url)); if (kept.size > 3) { const [k, old] = kept.entries().next().value; kept.delete(k); old.then(b => b.close(), () => { }); } return p; };
const FULL = new Set(['rainier', 'sawtooth']); // these have a picture for dawn, dusk, autumn and winter too
const TINT = { night: [104, 124, 178], dawn: [236, 196, 210], dusk: [255, 206, 164], day: [255, 255, 255] };
// Up to three pictures over each other, [name, how much of it, tint]
function recipe(name, env) {
  const night = 1 - ease(env.alt, -7.5, 1), low = (1 - ease(env.alt, 5, 14)) * (1 - night), side = env.morning ? 'dawn' : 'dusk', s = env.season, out = [];
  if (!FULL.has(name)) { out.push(['day', 1, mix(TINT.day, TINT[side], low)]); if (night > 0) out.push(['night', night, [205, 212, 232]]); return out; }
  const look = env.snow > .35 || s >= 3.55 || s < .62 ? 'winter' : s > 2.5 ? 'autumn' : null; if (look) { out.push([look, 1, mix(mix(TINT.day, TINT[side], low), TINT.night, night)]); return out; }
  out.push(['day', 1, TINT.day]); if (low > 0) out.push([side, low / (low + (1 - low - night) || 1), TINT.day]); if (night > 0) out.push(['night', night, [215, 220, 236]]); return out;
}
export async function paintLand(g, W, H, name, env) {
  let parts = recipe(name, env); const whole = parts.findLastIndex(p => p[1] > .995); if (whole > 0) parts = parts.slice(whole); // a picture that covers the others stands alone, so no light edges of them show around it
  const L = tones(env), pics = await Promise.all(parts.map(p => picture(`assets/themes/national-park/${name}/${p[0]}.webp`))), c = new OffscreenCanvas(W, H), q = c.getContext('2d'), iw = pics[0].width, ih = pics[0].height, k = Math.max(W / iw, H / ih), x = (W - iw * k) / 2, y = H - ih * k; q.imageSmoothingQuality = 'high';
  parts.forEach(([, a, tint], i) => { let pic = pics[i]; if (tint.some(v => v < 254)) { const t = new OffscreenCanvas(W, H), z = t.getContext('2d'); z.imageSmoothingQuality = 'high'; z.drawImage(pic, x, y, iw * k, ih * k); z.globalCompositeOperation = 'multiply'; z.fillStyle = css(tint); z.fillRect(0, 0, W, H); z.globalCompositeOperation = 'destination-in'; z.drawImage(pic, x, y, iw * k, ih * k); q.globalCompositeOperation = i ? 'source-atop' : 'source-over'; q.globalAlpha = a; q.drawImage(t, 0, 0); } else { q.globalCompositeOperation = i ? 'source-atop' : 'source-over'; q.globalAlpha = a; q.drawImage(pic, x, y, iw * k, ih * k); } });
  q.globalAlpha = 1; q.globalCompositeOperation = 'source-atop'; const dull = clamp((env.cloud - .35) / .65); if (dull) { q.globalCompositeOperation = 'saturation'; q.fillStyle = css([128, 128, 128], .42 * dull); q.fillRect(0, 0, W, H); q.globalCompositeOperation = 'destination-in'; q.drawImage(pics[0], x, y, iw * k, ih * k); q.globalCompositeOperation = 'source-atop'; q.fillStyle = css([40, 52, 72], (env.storm ? .34 : .16) * dull); q.fillRect(0, 0, W, H); }
  // Snow on the ground, for the places without a winter picture: it settles low down first
  if (env.snow && !(FULL.has(name) && parts[0][0] === 'winter')) { const s = q.createLinearGradient(0, H * .42, 0, H); s.addColorStop(0, css([236, 242, 250], .1 * env.snow)); s.addColorStop(1, css([240, 245, 252], .5 * env.snow)); q.globalCompositeOperation = 'source-atop'; q.fillStyle = s; q.fillRect(0, 0, W, H); }
  // Air: a little of the sky's color far away, and mist when there is any
  const far = q.createLinearGradient(0, H * .3, 0, H * .68); far.addColorStop(0, css(L.rim, .1 + env.fog * .62)); far.addColorStop(1, css(L.rim, env.fog * .3)); q.fillStyle = far; q.fillRect(0, 0, W, H); if (env.fog) for (let i = 0; i < 7; i++) { const Y = H * (.4 + i * .07), d = q.createLinearGradient(0, Y - H * .07, 0, Y + H * .07), a = env.fog * (.5 - i * .04); d.addColorStop(0, css(L.rim, 0)); d.addColorStop(.5, css(mix(L.rim, [235, 238, 242], .3 * L.day), a)); d.addColorStop(1, css(L.rim, 0)); q.fillStyle = d; q.fillRect(0, Y - H * .07, W, H * .14); }
  g.drawImage(c, 0, 0); return L;
}
export { page };
