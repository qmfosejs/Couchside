// The desk on the Music page: a painted scene (ui/assets/themes/lofi-desk, in evening light and in daylight), with a window that follows your weather, a record that really turns, the sleeve, the mug and an old TV.
const W = 1600, H = 900, SKY = 410, STILL = matchMedia('(prefers-reduced-motion:reduce)');
// Corners on the picture, from top left around
import { press, labelInk } from './sleeve.js';
import { factAt } from './oddities.js';
export const PLACES = { sleeve: [[56, 706], [380, 629], [577, 769], [208, 881]], disc: [[634.5, 546], [981.5, 546], [1009.6, 692], [606.4, 692]], tv: [[1128, 278], [1393, 301], [1391, 505], [1127, 479]], note: [[1163, 628], [1335, 610], [1487, 722], [1293, 760]], mug: [487, 528] };
// The tonearm: its own picture in three parts that turn around one point. The angles are degrees on the turntable, seen from above
const ARM = { size: .14, from: [1890, 450], at: [958, 527], needle: [595, 1370], flat: .39, rest: -5, first: 6, last: 26, parts: { weight: [1870, 170, 330, 290], block: [1710, 295, 314, 302], tube: [540, 420, 1340, 970] } };
const armAt = deg => { const [px, py] = ARM.from, nx = (ARM.needle[0] - px) * ARM.size, ny = (ARM.needle[1] - py) * ARM.size, long = Math.hypot(nx, ny / ARM.flat), a = deg * Math.PI / 180, x = -long * Math.sin(a), y = long * Math.cos(a) * ARM.flat; return `translate(${ARM.at[0]}px,${ARM.at[1]}px) rotate(${Math.atan2(y, x)}rad) scale(${Math.hypot(x, y) / Math.hypot(nx, ny)},1) rotate(${-Math.atan2(ny, nx)}rad) scale(${ARM.size}) translate(${-px}px,${-py}px)`; };
// Windows that light up in the town at night
const LIT = [[268, 321], [309, 336], [322, 324], [434, 368], [492, 372], [560, 362], [597, 356], [612, 368], [724, 361], [747, 366], [871, 345], [889, 352], [984, 327], [1003, 340], [1029, 326], [1083, 330]];
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; }, canvas = (cls, w, h) => Object.assign(el('canvas', cls), { width: w, height: h });
// The matrix that lays a flat w by h picture on four corners of the painting
export function onto(w, h, q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, d = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / d, k = (dx1 * sy - sx * dy1) / d;
  return `matrix3d(${[(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1].map(n => +n.toFixed(8)).join()})`;
}
const mix = (a, b, f) => a.map((x, i) => x + (b[i] - x) * f), rgb = c => `rgb(${c.map(Math.round).join()})`, soft = (x, a, b) => { const f = Math.min(1, Math.max(0, (x - a) / (b - a))); return f * f * (3 - 2 * f); };
// By the height of the sun: sky from top to bottom, the light that comes in, how much of it, the lamp, and how lit the town is
const HOURS = [
  { alt: -13, sky: [[8, 13, 34], [18, 28, 62], [38, 49, 88]], light: [92, 122, 205], in: .42, lamp: 1, town: 1 },
  { alt: -5, sky: [[30, 36, 82], [104, 72, 124], [206, 116, 82]], light: [172, 138, 205], in: .55, lamp: .98, town: .85 },
  { alt: 2, sky: [[88, 106, 152], [240, 176, 104], [232, 126, 62]], light: [255, 176, 96], in: .82, lamp: .86, town: .3 },
  { alt: 14, sky: [[122, 172, 208], [198, 218, 224], [160, 178, 170]], light: [226, 236, 246], in: 1, lamp: .62, town: 0 }];
const hourOf = alt => { let i = 0; while (i < 2 && alt > HOURS[i + 1].alt) i++; const a = HOURS[i], b = HOURS[i + 1], f = soft(alt, a.alt, b.alt), n = k => a[k] + (b[k] - a[k]) * f; return { sky: a.sky.map((c, j) => mix(c, b.sky[j], f)), light: mix(a.light, b.light, f), in: n('in'), lamp: n('lamp'), town: n('town') }; };
export function createDesk({ src = n => `assets/themes/lofi-desk/${n}.webp`, picture = null } = {}) {
  const sky = canvas('dk-sky', 640, 164), glass = canvas('dk-glass', 800, 205), art = canvas('dk-art', 1600, 900), arm = el('div', 'dk-arm'), town = el('div', 'dk-town'), roofs = el('div', 'dk-roofs'), steam = canvas('dk-steam', 150, 180), tube = canvas('dk-tube', 136, 103);
  const label = el('div', 'dk-label', el('b'), el('i')), disc = el('div', 'dk-disc', el('div', 'dk-scuff'), label), plate = el('div', 'dk-plate', disc), over = el('div', 'dk-over', plate), cover = el('div', 'dk-cover'), note = el('div', 'dk-note', el('small'), el('b'), el('span')), tv = el('div', 'dk-tv', tube), glow = el('div', 'dk-glow'), shine = el('div', 'dk-tvlight');
  const scene = el('div', 'dk-scene', sky, art, roofs, town, glass, over, arm, cover, note, tv, shine, steam, glow, el('div', 'dk-edge')), root = el('div', 'desk', scene); root.setAttribute('aria-hidden', 'true');
  const q = n => PLACES[n];
  // The paper has a funny fact, another one every hour
  const jot = () => { const t = factAt(); if (note.children[1].textContent === t) return; note.children[1].textContent = t; note.classList.toggle('long', t.length > 24); note.classList.toggle('longer', t.length > 44); }, hourly = setInterval(jot, 20e3); jot();
  const part = Object.fromEntries(Object.entries(ARM.parts).map(([n, [x, y, w, h]]) => { const i = new Image(); i.alt = ''; i.src = src('arm-' + n); Object.assign(i.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); const g = el('div', 'dk-part', i); arm.append(g); return [n, g]; }));
  part.block.style.transform = `translate(${ARM.at[0]}px,${ARM.at[1]}px) scale(${ARM.size}) translate(${-ARM.from[0]}px,${-ARM.from[1]}px)`; for (const [i, [x, y]] of LIT.entries()) { const s = el('i'); Object.assign(s.style, { left: x + 'px', top: y + 'px', opacity: String(.6 + i * 37 % 40 / 100) }); town.append(s); } roofs.style.maskImage = `url("${src('roofs')}")`; glass.style.maskImage = `url("${src('panes')}")`;
  const near = (n, m) => { const p = q(n), c = p.reduce((a, x) => [a[0] + x[0] / 4, a[1] + x[1] / 4], [0, 0]); return p.map(x => [c[0] + (x[0] - c[0]) * m, c[1] + (x[1] - c[1]) * m]); };
  const dq = q('disc'), ox = Math.floor(Math.min(...dq.map(p => p[0]))), oy = Math.floor(Math.min(...dq.map(p => p[1]))), ow = Math.ceil(Math.max(...dq.map(p => p[0]))) - ox, oh = Math.ceil(Math.max(...dq.map(p => p[1]))) - oy; Object.assign(over.style, { left: ox + 'px', top: oy + 'px', width: ow + 'px', height: oh + 'px' });
  plate.style.transform = onto(320, 320, dq.map(([x, y]) => [x - ox, y - oy])); cover.style.transform = onto(300, 300, near('sleeve', .985)); note.style.transform = onto(330, 330, q('note')); tv.style.transform = onto(272, 206, q('tv')); const [mx, my] = PLACES.mug; Object.assign(steam.style, { left: mx - 78 + 'px', top: my - 172 + 'px' });
  const turn = disc.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(1turn)' }], { duration: 1800, iterations: Infinity }); turn.pause(); let speed = 0, on = false, at = 0, spot = ARM.rest, goal = ARM.rest, shown = null;
  // ---- the painting, lit by the lamp and by whatever the window lets in ----
  let pics = null, lit = null, sun = 20, air = { cloud: .2, rain: 0, snow: 0, fog: 0 }, state = null, dead = false, resting = false;
  const load = n => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src(n); }), ready = Promise.all(['evening', 'day', 'arm-tube'].map(load)).then(l => { if (dead) return; pics = l; light(); root.classList.add('ready'); });
  // Both pictures are the same desk to the pixel, so the light can go from one to the other at any speed
  function paint(s) {
    const g = art.getContext('2d'), w = art.width, h = art.height; g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, w, h); g.drawImage(pics[0], 0, 0, w, h); if (s.day > 0) { g.globalAlpha = s.day; g.drawImage(pics[1], 0, 0, w, h); g.globalAlpha = 1; }
    g.globalCompositeOperation = 'multiply'; g.fillStyle = rgb(s.tint); g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-in'; g.drawImage(pics[0], 0, 0, w, h); g.globalCompositeOperation = 'source-over';
    arm.style.filter = over.style.filter = `sepia(${(.34 * (1 - s.day)).toFixed(3)}) brightness(${((.8 + .2 * s.day) * s.tint[1] / 255).toFixed(3)})`;
  }
  function light() {
    const h = hourOf(sun), gray = Math.min(1, Math.max(0, (air.cloud || 0) - .35) / .5) || 0, dull = Math.max(gray, air.rain ? .8 : 0, air.snow ? .7 : 0, air.fog || 0), even = c => { const m = (c[0] * .3 + c[1] * .5 + c[2] * .2) * .9; return mix(c, [m * .93, m, m * 1.1], dull * .72); };
    state = { sky: h.sky.map(even), light: even(h.light), in: h.in * (1 - dull * .32), lamp: h.lamp + (1 - h.lamp) * dull * .3, town: h.town, clear: 1 - dull, day: soft(sun, -5, 11) * (1 - .3 * dull) }; { const night = 1 - soft(sun, -13, -3), low = soft(sun, -5, 1) * (1 - soft(sun, 6, 16)) * (1 - dull); state.tint = mix(mix([255, 255, 255], [214, 216, 240], night), [255, 226, 196], low * .8); } const key = JSON.stringify([state.tint.map(x => Math.round(x / 3)), Math.round(state.day * 40), art.width]); glow.style.opacity = String(.75 * (1 - state.day)); town.style.opacity = String(state.town); roofs.style.opacity = String(.72 * (1 - soft(sun, -9, 6))); glow.style.setProperty('--g', state.town > .5 ? '1' : '.6');
    if (pics && key !== lit) { lit = key; paint(state); shown = null; drawArm(); } drawSky(performance.now());
  }
  function drawArm() { if (shown !== null && Math.abs(spot - shown) < .01) return; shown = spot; part.tube.style.transform = part.weight.style.transform = armAt(spot); }
  // ---- the window ----
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, stars = Array.from({ length: 90 }, () => ({ x: rnd() * 160, y: rnd() * 30, r: .12 + rnd() * .22, p: rnd() * 6 }));
  function drawSky(t) { if (!state) return; const g = sky.getContext('2d'), w = 160, h = 41, s = state; g.setTransform(4, 0, 0, 4, 0, 0); const l = g.createLinearGradient(0, 0, 0, h); s.sky.forEach((c, i) => l.addColorStop([0, .66, 1][i], rgb(c))); g.globalAlpha = 1; g.fillStyle = l; g.fillRect(0, 0, w, h);
    const low = soft(sun, -6, 1) * (1 - soft(sun, 7, 13)) * s.clear; if (low > .02) { const r = g.createRadialGradient(68, 34, 0, 68, 34, 46); r.addColorStop(0, `rgba(255,240,188,${low})`); r.addColorStop(.25, `rgba(255,196,100,${low * .6})`); r.addColorStop(1, 'rgba(255,150,60,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }
    const dark = (1 - soft(sun, -12, -3)) * s.clear; if (dark > .03) { g.fillStyle = '#f4f1ff'; for (const b of stars) { g.globalAlpha = dark * (.55 + .4 * Math.sin(t / 1300 + b.p)); g.beginPath(); g.arc(b.x, b.y, b.r, 0, 7); g.fill(); } } g.globalAlpha = 1; }
  let drops = [], kind = '', wet = false; const GW = 800, GH = 205, g2 = glass.getContext('2d');
  function drawGlass(t) {
    const now = air.snow ? 'snow' : air.rain ? 'rain' : '', fog = air.fog > .15; if (now !== kind) { kind = now; drops = []; } if (!now && !fog) { if (wet) { g2.clearRect(0, 0, GW, GH); wet = false; } return; } wet = true; g2.clearRect(0, 0, GW, GH); const many = Math.min(1, .45 + (air.rain || air.snow || 0) * .7);
    if (now === 'rain') { while (drops.length < 130 * many) drops.push({ x: Math.random() * GW, y: Math.random() * GH, r: .6 + Math.random() * 1.7, v: Math.random() < .22 ? .8 + Math.random() * 1.9 : 0, l: 0, s: Math.random() }); g2.strokeStyle = 'rgba(210,225,240,.17)'; g2.lineWidth = .8; g2.beginPath(); for (let i = 0; i < 44 * many; i++) { const x = (i * 97 + t * .05) % (GW + 40) - 20, y = (i * 61 + t * .4) % (GH + 40) - 30; g2.moveTo(x, y); g2.lineTo(x - 3, y + 18); } g2.stroke();
      for (const d of drops) { if (d.v) { d.y += d.v * (.5 + .5 * Math.sin(t / 300 + d.s * 9)); d.x += Math.sin(t / 400 + d.s * 20) * .1; d.l = Math.min(30, d.l + d.v); if (d.y > GH + 32) { d.y = -4; d.x = Math.random() * GW; d.l = 0; } g2.strokeStyle = 'rgba(219,233,245,.2)'; g2.lineWidth = d.r; g2.beginPath(); g2.moveTo(d.x, d.y - d.l); g2.lineTo(d.x, d.y); g2.stroke(); } g2.fillStyle = 'rgba(13,20,34,.45)'; g2.beginPath(); g2.arc(d.x, d.y + .5, d.r + .35, 0, 7); g2.fill(); g2.fillStyle = 'rgba(230,240,249,.6)'; g2.beginPath(); g2.arc(d.x - .3, d.y - .35, d.r * .7, 0, 7); g2.fill(); } }
    if (now === 'snow') { while (drops.length < 120 * many) drops.push({ x: Math.random() * GW, y: Math.random() * GH, r: .7 + Math.random() * 2.1, s: Math.random() * 9 }); g2.fillStyle = '#f6f8ff'; for (const d of drops) { d.y += .14 + d.r * .16; if (d.y > GH + 4) d.y = -4; g2.globalAlpha = .3 + d.r * .22; g2.beginPath(); g2.arc(d.x + Math.sin(t / 1700 + d.s) * 9, d.y, d.r, 0, 7); g2.fill(); } g2.globalAlpha = 1; }
    if (fog) { const c = rgb(mix(state.sky[1], [225, 228, 230], .45)).slice(4, -1); for (let i = 0; i < 4; i++) { const x = (i * 220 + t * .007 * (1 + i * .25)) % (GW + 460) - 230, y = 60 + i * 26, r = g2.createRadialGradient(x, y, 0, x, y, 200); r.addColorStop(0, `rgba(${c},.36)`); r.addColorStop(1, `rgba(${c},0)`); g2.fillStyle = r; g2.fillRect(0, 0, GW, GH); } }
  }
  // ---- steam, in curling strands ----
  const sg = steam.getContext('2d'); sg.lineCap = 'round';
  function drawSteam(t) { sg.clearRect(0, 0, 150, 180); for (let s = 0; s < 3; s++) { const life = (t / 7200 + s / 3) % 1, strong = Math.sin(Math.PI * life); let px, py; for (let i = 0; i <= 26; i++) { const a = i / 26, y = 172 - a * (70 + life * 92), x = 72 + (s - 1) * 15 + Math.sin(a * 4.6 + s * 2.1 - t / 1500) * (2 + a * 17) + Math.sin(a * 9 - t / 900 + s) * a * 5 + a * 9; if (i) { sg.strokeStyle = `rgba(255,238,212,${.085 * strong * Math.sin(Math.PI * Math.min(1, a * .96 + .04))})`; for (const k of [15, 8, 3]) { sg.lineWidth = k * (.55 + a); sg.beginPath(); sg.moveTo(px, py); sg.lineTo(x, y); sg.stroke(); } } px = x; py = y; } } }
  // ---- the old TV, when no video is on it: static, or whatever the page draws ----
  const tg = tube.getContext('2d'), hiss = tg.createImageData(136, 103); let tuned = 0, screen = 'off';
  function drawTube(t) { if (screen === 'off' || screen === 'video') { if (tuned !== 'off') { tg.clearRect(0, 0, 136, 103); tuned = 'off'; } return; } tuned = t; tg.globalAlpha = 1; if (screen === 'picture' && picture) { picture(tg, 136, 103, t, on); } else { const d = hiss.data; for (let i = 0; i < d.length; i += 4) { const n = 26 + Math.random() * 168; d[i] = n; d[i + 1] = n * .98; d[i + 2] = n * 1.05; d[i + 3] = 255; } tg.putImageData(hiss, 0, 0); } const y = t / 26 % 150 - 30; tg.fillStyle = 'rgba(255,255,255,.09)'; tg.fillRect(0, y, 136, 16); }
  // ---- everything that moves, drawn 30 times a second at most and only while someone can see it ----
  let raf = 0, prev = 0, skyAt = 0, seen = false;
  const awake = () => seen && !dead && !resting && !document.hidden && !document.documentElement.classList.contains('asleep');
  function frame(t) {
    raf = 0; if (!awake()) return; if (t - prev >= 32) { const calm = STILL.matches, dt = Math.min(300, t - prev || 32); prev = t; const to = on && !calm ? 1 : 0; speed += (to - speed) * Math.min(1, dt / (to ? 380 : 760)); if (Math.abs(to - speed) < .03) speed = to; if (speed === 0) { if (turn.playState === 'running') turn.pause(); } else { turn.playbackRate = speed; if (turn.playState !== 'running') turn.play(); }
      goal = on ? ARM.first + Math.min(1, at) * (ARM.last - ARM.first) : ARM.rest; const gap = goal - spot; spot = calm ? goal : Math.abs(gap) < .01 ? goal : spot + Math.sign(gap) * Math.min(Math.abs(gap), dt / 90); drawArm(); if (calm) { if (frame.done !== state) { frame.done = state; drawSky(0); drawGlass(4000); drawSteam(2600); } if (screen === 'picture') drawTube(1000); else { screen !== 'static' ? drawTube(0) : (tg.fillStyle = '#4b4a4c', tg.fillRect(0, 0, 136, 103)); } } else { if (t - skyAt > 260) { skyAt = t; drawSky(t); } drawGlass(t); drawSteam(t); drawTube(t); } }
    raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (awake() && !raf) raf = requestAnimationFrame(frame); else if (!awake() && turn.playState === 'running') { turn.pause(); } };
  const eye = new IntersectionObserver(l => { seen = l.at(-1).isIntersecting; wake(); }); eye.observe(root); document.addEventListener('visibilitychange', wake); const nap = new MutationObserver(wake); nap.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  const fit = () => { const w = root.clientWidth, h = root.clientHeight; if (!w || !h) return; const s = Math.min(Math.max(w / W, h / H), Math.min(w / W, h / H) * (root.closest('.worded.full') ? 9 : root.closest('.shop') ? 1.24 : 1.14)); root.classList.toggle('narrow', W * s < w - 2); scene.style.transform = `translate(${(w - W * s) * (W * s <= w ? .5 : root.closest('.worded.full') ? .9 : root.closest('.shop') ? .72 : .5)}px,${(h - H * s) * (h > H * s ? 1 : .62)}px) scale(${s})`; const need = W * s * (devicePixelRatio || 1), wide = need > 2560 ? 3840 : need > 1600 ? 2560 : 1600; if (art.width !== wide) { art.width = wide; art.height = wide * 9 / 16; lit = null; if (state) light(); } }, size = new ResizeObserver(fit); size.observe(root);
  return {
    el: root, ready, wake, rest(v) { resting = !!v; wake(); },
    // What the room looks like: the sun's height in degrees, and { cloud, rain, snow, fog }
    outside(alt, w) { sun = alt; air = { ...air, ...w }; light(); },
    play(p) { on = !!p; root.classList.toggle('playing', on); wake(); }, progress(f) { at = Number(f) || 0; },
    song(s) { label.children[0].textContent = s?.title || ''; label.children[1].textContent = s?.artist || ''; jot(); },
    // The sleeve slides over the one before it. Pictures: addresses, best first
    cover(...urls) { const l = urls.filter(Boolean), mine = cover.want = Symbol(), old = [...cover.children]; if (!l.length) return old.forEach(e => e.remove()); const i = new Image(); i.alt = ''; let n = 0; i.onerror = () => { if (++n < l.length) i.src = l[n]; }; i.onload = () => { if (cover.want !== mine) return; const p = press(i); p.className = 'in'; cover.append(p); p.offsetWidth; p.classList.remove('in'); labelInk(i.src).then(x => { if (cover.want !== mine) return; label.style.setProperty('--card', x.paper); label.style.setProperty('--ink-on', x.ink); label.classList.add('tinted'); }, () => label.classList.remove('tinted')); for (const e of old) { e.classList.add('out'); setTimeout(() => e.remove(), 1000); } }; i.src = l[0]; },
    // 'off', 'static', 'picture', or 'video' when the app lays a video over it
    screen(s) { screen = s; root.classList.toggle('tv-on', s !== 'off'); wake(); },
    // Where the glass of the TV is on the page: a box around it, and its four corners inside that box
    glass() { const r = root.getBoundingClientRect(), m = new DOMMatrix(getComputedStyle(scene).transform), p = q('tv').map(([x, y]) => [r.x + m.e + x * m.a, r.y + m.f + y * m.d]), x = Math.floor(Math.min(...p.map(a => a[0]))), y = Math.floor(Math.min(...p.map(a => a[1]))); return { x, y, width: Math.ceil(Math.max(...p.map(a => a[0]))) - x, height: Math.ceil(Math.max(...p.map(a => a[1]))) - y, corners: p.map(a => [a[0] - x, a[1] - y]) }; },
    stop() { dead = true; clearInterval(hourly); cancelAnimationFrame(raf); eye.disconnect(); nap.disconnect(); size.disconnect(); document.removeEventListener('visibilitychange', wake); turn.cancel(); },
  };
}
