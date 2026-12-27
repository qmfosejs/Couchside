// The drawn posters. Travel: the real place and time of a story. Vintage: a print in the look of another age, a different one for each kind of story.
// The picture is an image. The lettering lies on top as text, so it can use the app's own fonts and stays sharp.
import { h, call } from './lib.js';
import { P, B, C, E, L, G, many, mix, dim, hash, dice, hill, fir, THINGS } from './ink.js';
import { SKIES, LANDS } from './places.js';
import { spec } from './facts.js';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// ---------- lettering ----------
const FACES = { bebas: ['Bebas Neue', 400, .8, 1], anton: ['Anton', 400, .98, 1], abril: ['Abril Fatface', 400, 1, 0], lime: ['Limelight', 400, 1.02, 0], josefin: ['Josefin Sans', 700, .95, 0], bangers: ['Bangers', 400, .9, 1], inter: ['Inter', 800, .98, 0], text: ['Inter', 500, 1.2, 0], rye: ['Rye', 400, 1.05, 0], play: ['Playfair Display', 700, 1.02, 0], oswald: ['Oswald', 600, 1.08, 1], brush: ['Kaushan Script', 400, 1.05, 0] };
let pen = null, ready = false, waiting = null; const css = (f, s = 100) => `${FACES[f][1]} ${s}px "Print ${FACES[f][0]}", sans-serif`;
const fonts = () => waiting ||= Promise.all(Object.keys(FACES).map(f => document.fonts.load(css(f)).catch(() => { }))).then(() => { ready = true; });
const wide = (t, f, track = 0) => { pen ||= document.createElement('canvas').getContext('2d'); pen.font = css(f); return pen.measureText(t).width / 100 + track * t.length; };
const say = (f, t) => FACES[f][3] ? t.toUpperCase() : t;
const T = (x, y, s, t, c, f, m = '') => `<text x="${x}" y="${y.toFixed(1)}" font-size="${s.toFixed(1)}" fill="${c}" font-family="Print ${FACES[f][0]}" font-weight="${FACES[f][1]}" ${m}>${esc(t)}</text>`, MID = 'text-anchor="middle"';
// A line that never runs past w
const line = (x, y, s, t, c, f, w, m = MID, track = 0) => t ? T(x, y, Math.min(s, w / wide(t, f, track)), t, c, f, `${m}${track ? ` letter-spacing="${track}em"` : ''}`) : '';
// The title in one to four lines, at the largest size that fits a box. How the words are split is tried every way
function block(name, f, w, tall, most, max = 4) {
  const t = say(f, name), words = t.split(' '), n = words.length, lead = FACES[f][2]; let best = null;
  const split = (from, k) => { if (k === 1) { const s = words.slice(from).join(' '); return [[s], wide(s, f)]; } let b = null; for (let e = from + 1; e <= n - k + 1; e++) { const a = words.slice(from, e).join(' '), [rest, rw] = split(e, k - 1), m = Math.max(wide(a, f), rw); if (!b || m < b[1]) b = [[a, ...rest], m]; } return b; };
  for (let k = 1; k <= Math.min(max, n, n > 9 ? 3 : 4); k++) { const [lines, m] = split(0, k), s = Math.min(most, w / m, tall / (k * lead)); if (!best || s > best.s * 1.04) best = { s, lines }; }
  return { ...best, lead: best.s * lead, high: best.lines.length * best.s * lead };
}
// Sets a title block with its last line resting on y
const set = (b, x, y, c, f, m = MID) => b.lines.map((t, i) => T(x, y - (b.lines.length - 1 - i) * b.lead, b.s, t, c, f, m)).join('');
const sky = (list, r) => list.map((c, i) => B(0, i * 163 - 1, 600, 166, c)).join('');
const small = s => [s.place, s.time].filter(Boolean).join(', ') || [s.genre, s.made && parseInt(s.made)].filter(Boolean).join(', ');
const kit = (a, b, c, d) => ({ a, b, c, d });

// ---------- travel ----------
const TITLE = { scifi: 'bebas', horror: 'oswald', western: 'rye', fantasy: 'abril', crime: 'lime', war: 'oswald', family: 'brush', comedy: 'brush', romance: 'abril', documentary: 'josefin', history: 'play', action: 'anton', drama: 'abril' };
function travel(s) {
  const { r } = s, [skies, land] = LANDS[s.land], tone = s.kind === 'horror' && skies.find(x => /blood|dusk|teal|night/.test(x)) || r.pick(skies), band = SKIES[tone], dark = /night|teal|blood|dusk/.test(tone), flies = ['plane', 'dragon', 'rocket'].includes(s.thing), low = dim(band[0], .82), left = r.yes(.5), x = left ? r.in(170, 250) : r.in(350, 430);
  let o = sky(band) + (s.land === 'space' ? '' : C(left ? 420 : 190, r.in(150, 300), r.in(52, 92), dark ? '#f7e7bd' : '#fff4d6')) + land(r, { sky: tone, era: s.year });
  const k = kit('#f6ead0', '#c9b48c', r.pick(['#d5452c', '#e0912f', '#2f7f8c', '#b8392f']), '#1c1722');
  o += flies ? G(x, r.in(230, 300), 1.3, THINGS[s.thing](k), s.thing === 'rocket' ? 'rotate(28)' : '') : E(x, 716, 116, 24, '#ffe3a6', 'opacity=".32"') + E(x + 14, 717, 78, 9, '#120d16', 'opacity=".4"') + G(x, 716, 1.6, THINGS[s.thing](k));
  o += `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${low}" stop-opacity="0"/><stop offset=".42" stop-color="${low}" stop-opacity=".93"/><stop offset="1" stop-color="${low}"/></linearGradient></defs>` + B(0, 640, 600, 262, 'url(#g)');
  const f = s.year && s.year < 1940 && ['crime', 'drama', 'romance'].includes(s.kind) ? 'lime' : TITLE[s.kind];
  return { art: o, text: () => { const b = block(s.name, f, 520, 106, 88, 3); return set(b, 300, 806, '#fff3d6', f) + line(300, 852, 26, small(s), mix(band[3], '#ffffff', .35), 'josefin', 500, MID, .04); }, edge: '#fff3d6' };
}

// ---------- vintage ----------
const sun = (x, y, n, w, c) => many(n, i => { const a = i * 2 * Math.PI / n, b = a + w * 2 * Math.PI / n; return P(`M${x} ${y}L${(x + Math.cos(a) * 1200).toFixed(0)} ${(y + Math.sin(a) * 1200).toFixed(0)}L${(x + Math.cos(b) * 1200).toFixed(0)} ${(y + Math.sin(b) * 1200).toFixed(0)}z`, c); });
const inside = (id, shape, inner) => `<clipPath id="${id}">${shape}</clipPath><g clip-path="url(#${id})">${inner}</g>`;
const view = (s, tone) => { const [skies, land] = LANDS[s.land], t = tone || s.r.pick(skies); return sky(SKIES[t]) + (s.land === 'space' ? '' : C(300, 270, 70, '#fff4d6')) + land(s.r, { sky: t, era: s.year }); };
const PRINTS = {
  airline(s) { // 1950s: a window on the place, and a lot of flat color
    const { r } = s, [ground, big, strip, word] = r.pick([['#f2e3c0', '#d5452c', '#f0b13c', '#1b2a3a'], ['#f4e6c6', '#1f6f78', '#e88a3a', '#7a2a1c'], ['#f6e9cd', '#2d5a8c', '#e4563a', '#1b2a3a'], ['#f3e2bd', '#e39a2d', '#2f7f8c', '#5a1f2a']]);
    return { foot: word, art: B(0, 0, 600, 900, ground) + P('M0 0H600V500L0 668z', big) + P('M0 668L600 500V536L0 704z', strip) + C(300, 330, 236, ground) + inside('w', C(300, 330, 222, '#000'), G(0, -96, 1, view(s))) + G(r.pick([190, 410]), 640, 2.1, THINGS[s.thing](kit('#fbf3dc', '#d9c596', big === '#d5452c' ? '#1f6f78' : '#d5452c', word))),
      text: () => { const b = block(s.name, 'brush', 520, 138, 98, 2); return set(b, 300, 796, word, 'brush') + line(300, 852, 27, small(s), mix(big, '#000000', .3), 'josefin', 500); } };
  },
  rays(s) { // 1950s science fiction and adventure
    const { r } = s, [a, b, orb, deep, low] = r.pick([['#f7c51e', '#f39a1c', '#c92a1d', '#a81d16', '#2a1033'], ['#ef5a2e', '#d9431f', '#f6c332', '#e09a1c', '#201338'], ['#3fb0a6', '#2f978f', '#f0632f', '#c94a1f', '#1a1236'], ['#f2a7a0', '#ec8d88', '#5a3f8f', '#442e72', '#1d1233']]);
    return { art: B(0, 0, 600, 900, a) + sun(300, 560, 18, .5, b) + C(300, 640, 262, orb) + many(5, () => { const x = r.in(130, 470), y = r.in(470, 700), q = r.in(16, 44); return C(x, y, q, deep) + C(x + 5, y + 5, q * .8, mix(orb, '#ffffff', .1)); }) + P('M0 905V780Q150 730 300 762T600 752V905z', low) + G(300, 776, 3, THINGS[s.thing](kit('#f6efe0', '#a9c7cf', '#d6321f', '#1b1030'))),
      text: () => { const t = block(s.name, 'bangers', 500, 240, 180, 3), one = (dx, c, m) => set(t, dx, dx, c, 'bangers', MID + m); return `<g transform="translate(300 ${(100 + t.high).toFixed(0)}) rotate(-5) skewX(-6)">${many(7, i => one(8 - i, low, ''))}${one(0, orb === '#c92a1d' ? '#d6321f' : '#fff3c4', ` stroke="${orb === '#c92a1d' ? '#fff3c4' : low}" stroke-width="4" paint-order="stroke"`)}</g>` + line(300, 852, 32, small(s).toUpperCase(), a, 'bebas', 500, MID, .05); } };
  },
  swiss(s) { // 1970s: one idea on a grid
    const { r } = s, [ground, ink, hot] = r.pick([['#ece6d6', '#1c1c1c', '#e4502a'], ['#f1ead8', '#16315c', '#e8a01f'], ['#e4502a', '#f4ecd8', '#1c1c1c'], ['#e9e4d4', '#1f4d43', '#d8432c'], ['#e8b02c', '#1c1c1c', '#d23a26']]), o = r.pick([
      () => many(9, i => { const off = i > 3 ? (i - 3) * 8 : 0; return C(300 + off, 470 - off * 1.6, 258 - i * 28, i % 2 ? ground : i ? ink : hot); }),
      () => many(9, i => many(8, j => C(65 + j * 67, 240 + i * 62, 6 + 24 * Math.abs(Math.sin((i * .7 + j * .45) + r.in(0, .1))), (i * 3 + j) % 13 === 5 ? hot : ink))),
      () => many(4, i => many(4, j => { const x = 40 + j * 130, y = 230 + i * 130, c = r.yes(.22) ? hot : ink, q = Math.floor(r() * 4); return `<path d="M0 0H130A130 130 0 0 1 0 130z" fill="${c}" transform="translate(${x + 65} ${y + 65}) rotate(${q * 90}) translate(-65 -65)"/>`; })),
      () => many(12, i => B(40, 232 + i * 43, 60 + 460 * Math.abs(Math.sin(i * .42 + .3)), 27, i === 7 ? hot : ink)),
      () => C(300, 480, 240, ink) + P('M300 480L640 120V330z', hot) + C(300, 480, 92, ground) + C(300, 480, 36, hot)])();
    return { foot: ink, art: B(0, 0, 600, 900, ground) + o,
      text: () => { const t = block(s.name, 'inter', 430, 160, 74, 3), L0 = ''; return set(t, 38, 50 + t.high, ink, 'inter', 'letter-spacing="-.045em"') + line(40, 816, 25, String(s.made || '').slice(0, 4), ink, 'inter', 100, L0) + line(40, 848, 25, s.genre, hot === ground ? ink : hot, 'inter', 200, L0) + line(260, 816, 25, s.place, ink, 'inter', 300, L0) + line(260, 848, 25, s.time, ink, 'text', 300, L0); } };
  },
  notice(s) { // a printed bill, pasted to a wall
    const { r } = s, I = '#231a17', X = r.pick(['#a3241c', '#1f4a5c', '#2f5a33']), paper = r.pick(['#ead9b4', '#e6d3a8', '#efe0c0']);
    const rule = y => B(60, y, 480, 5, I) + B(60, y + 9, 480, 1.5, I);
    return { foot: I, frame: true, art: B(0, 0, 600, 900, paper) + `<rect x="24" y="24" width="552" height="852" fill="none" stroke="${I}" stroke-width="7"/><rect x="38" y="38" width="524" height="824" fill="none" stroke="${I}" stroke-width="2"/>` + rule(118) + rule(520) + rule(776) + G(300, 742, 1.95, THINGS[s.thing](kit(paper, mix(paper, I, .35), X, I))) + L('M66 640H168M432 640H534M86 656H168M432 656H514', I, 3) + C(117, 618, 6, I) + C(483, 618, 6, I),
      text: () => { const w = say('rye', s.name).split(' '), t = block(s.name, 'rye', 478, 360, 150, 4), gap = Math.min((372 - t.high) / 2, 60); return line(300, 98, 34, (s.place || s.genre || 'Tonight').toUpperCase(), I, 'bebas', 460, MID, .08) + t.lines.map((l, i) => { const f = i % 2 ? 'anton' : 'rye', z = Math.min(468 / wide(l.toUpperCase(), f), t.s * 1.25, 360 / t.lines.length / 1.02); return T(300, 134 + (372 / t.lines.length) * (i + .5) + z * .37, z, l.toUpperCase(), i % 2 ? I : X, f, MID); }).join('') + line(300, 822, 32, [s.time && s.place ? s.time : s.place ? s.genre : null, s.made && parseInt(s.made)].filter(Boolean).join(', ') || s.genre || '', I, 'play', 440); } };
  },
  paper(s) { // shapes cut from colored paper
    const { r } = s, set5 = r.pick([['#e8562f', '#f6c445', '#f7ead0', '#2b6b6f', '#1f2a3a'], ['#2f7f8c', '#f0b13c', '#f7ead0', '#d5452c', '#1b2433'], ['#f0b13c', '#d5452c', '#fbf0d8', '#2f6f5c', '#2a1c2c'], ['#d98aa0', '#f6c445', '#fbf0d8', '#3a4f8a', '#25203a'], ['#7fae8c', '#f3d27a', '#fbf0d8', '#c9472f', '#1d2f2c']]), [g, a, b, c, d] = set5;
    const leaf = (x, y, z, q, col) => `<g transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) rotate(${q.toFixed(0)}) scale(${z.toFixed(2)})">${P('M0 0C40-30 44-90 0-140C-44-90-40-30 0 0z', col) + L('M0-6V-120', g, 3)}</g>`, blob = (x, y, z, col) => { let q = ''; const n = 7, pt = many(n, i => { const w = i * 2 * Math.PI / n, m = z * r.in(.78, 1.12); return `${(x + Math.cos(w) * m).toFixed(0)} ${(y + Math.sin(w) * m).toFixed(0)} `; }).trim().split(' ').map(Number); for (let i = 0; i < n; i++) { const p = pt.slice(i * 2, i * 2 + 2), e = (i + 1) % n, u = pt.slice(e * 2, e * 2 + 2), mx = (p[0] + u[0]) / 2, my = (p[1] + u[1]) / 2; q += i ? `Q${p[0]} ${p[1]} ${mx} ${my}` : `M${mx} ${my}`; } return P(q + `Q${pt[0]} ${pt[1]} ${(pt[0] + pt[2]) / 2} ${(pt[1] + pt[3]) / 2}z`, col); };
    return { art: B(0, 0, 600, 900, g) + blob(300, 410, 250, b) + blob(r.in(120, 220), r.in(230, 300), 88, a) + blob(r.in(400, 480), r.in(520, 580), 74, c) + many(6, i => leaf(i % 2 ? r.in(-6, 40) : r.in(560, 606), 170 + i * 92, r.in(.75, 1.25), (i % 2 ? 1 : -1) * r.in(30, 110), [a, c, d][i % 3])) + G(300, 590, 3.3, THINGS[s.thing](kit(a, mix(a, d, .3), c, d))) + P(`M0 905V690L90 672L210 698L340 676L470 700L600 680V905z`, d),
      text: () => { const t = block(s.name, 'josefin', 510, 128, 82, 3); return set(t, 300, 800 - (128 - t.high) / 3, b, 'josefin') + line(300, 850, 26, small(s), a, 'josefin', 500); } };
  },
  noir(s) { // one lamp, and light through the blinds
    const { r } = s, hot = r.pick(['#d8322a', '#e8b02c', '#d9622b']), left = r.yes(.5), x = left ? 210 : 390;
    return { art: B(0, 0, 600, 900, '#121118') + P(left ? 'M600 0L-60 700V905H420z' : 'M0 0L660 700V905H180z', '#2b2932') + P(left ? 'M600 0L40 720H330z' : 'M0 0L560 720H270z', '#e9dfc4', 'opacity=".9"') + many(13, i => `<path d="M0 ${60 + i * 52}L600 ${(left ? 10 : 110) + i * 52}V${(left ? 28 : 128) + i * 52}L0 ${78 + i * 52}z" fill="#121118"/>`) + E(x, 716, 190, 26, '#e9dfc4', 'opacity=".25"') + `<g transform="translate(${x} 712) scale(${left ? 1 : -1} 1)"><g transform="skewX(-58) scale(2.6 .9)" opacity=".75">${THINGS[s.thing](kit('#08070c', '#08070c', '#08070c', '#08070c'))}</g></g>` + G(x, 712, 3.2, THINGS[s.thing](kit('#f3e8cb', '#8f8877', hot, '#17151d'))) + B(0, 732, 600, 173, '#0c0b11') + B(40, 732, 520, 5, hot),
      text: () => { const f = r.pick(['abril', 'oswald']), t = block(s.name, f, 520, 84, 74, 2); return set(t, 300, 806, '#f6ecd0', f) + line(300, 850, 26, small(s), hot, 'josefin', 500); } };
  },
  creature(s) { // the late show
    const { r } = s, [a, b, moon, low, word] = r.pick([['#3a1450', '#6b1f5a', '#e9d25a', '#130818', '#9be04a'], ['#0f3a34', '#1f6a4e', '#f0e27a', '#061512', '#f0632f'], ['#4a0f14', '#8c1f1c', '#f3b04a', '#14060a', '#f6e27a'], ['#14234f', '#33458c', '#e9e2c0', '#080c1f', '#e8443a']]);
    const bat = (x, y, z) => G(x, y, z, P('M0 0Q-8-14-4-20L0-14L4-20Q8-14 0 0zM-3-6Q-26-34-60-22Q-46-14-46 2Q-34-8-26 6Q-16-6-3 2zM3-6Q26-34 60-22Q46-14 46 2Q34-8 26 6Q16-6 3 2z', low)), bare = (x, y, z, m) => `<g transform="translate(${x} ${y}) scale(${z * m} ${z})">${L('M0 0Q-8-120 6-240M0-90Q30-130 74-140M50-138Q66-160 70-186M2-150Q-26-176-34-220M6-200Q26-226 24-262M30-122Q52-108 80-112', low, 13)}</g>`;
    return { art: B(0, 0, 600, 900, a) + many(9, i => E(300, 480, 520 - i * 42, 520 - i * 42, mix(a, b, (i + 1) / 9))) + C(300, 450, 178, moon) + C(250, 400, 24, mix(moon, low, .14)) + C(360, 500, 34, mix(moon, low, .12)) + bat(140, 330, .9) + bat(462, 296, .66) + bat(420, 380, .42) + hill(r, 640, 34, 5, mix(low, b, .35)) + bare(46, 760, 1.6, 1) + bare(556, 760, 1.4, -1) + P('M0 905V734Q160 676 300 700T600 726V905z', low) + G(300, 712, 3.1, THINGS[s.thing](kit(mix(moon, '#ffffff', .4), mix(moon, low, .35), word, low))),
      text: () => { const t = block(s.name, 'anton', 520, 190, 140, 3); return set(t, 306, 92 + t.high * .93, low, 'anton') + set(t, 300, 86 + t.high * .93, word, 'anton', `${MID} stroke="${low}" stroke-width="5" paint-order="stroke"`) + line(300, 850, 32, small(s).toUpperCase(), moon, 'bebas', 500, MID, .06); } };
  },
  stripes(s) { // the seventies, going round the corner
    const { r } = s, [g, ...l] = r.pick([['#f4e3bf', '#7a2d1f', '#c9482b', '#e88a2f', '#f2bd4a'], ['#3a2320', '#f2bd4a', '#e88a2f', '#c9482b', '#2f7f8c'], ['#f1e4c8', '#1f4d55', '#2f8a86', '#e8a63a', '#d5562f'], ['#23304d', '#f3d27a', '#ee9b52', '#e0604a', '#9c3f5f']]), dark = parseInt(g.slice(1, 3), 16) < 100, ink = dark ? '#fbefd2' : '#2a1a1c', turn = r.yes(.5);
    const o = l.map((c, i) => { const w = 34, q = i * w; return `<path d="M${-20} ${640 - q}H${270 - q * .0}A${230 - q} ${230 - q} 0 0 0 ${500 - q} ${410}V-20" fill="none" stroke="${c}" stroke-width="${w + 1}"/>`; }).join('');
    return { foot: ink, art: B(0, 0, 600, 900, g) + `<g ${turn ? 'transform="translate(600 0) scale(-1 1)"' : ''}>${o}</g>` + G(turn ? 420 : 180, 494, 3, THINGS[s.thing](kit(ink, mix(ink, g, .45), l[1], dark ? '#17101a' : '#2a1a1c'))),
      text: () => { const t = block(s.name, 'josefin', 520, 142, 92, 3); return set(t, 300, 806 - (142 - t.high) / 3, ink, 'josefin', `${MID} letter-spacing="-.02em"`) + line(300, 852, 26, small(s), dark ? l[0] : mix(l[1], '#000000', .15), 'josefin', 500); } };
  },
  rising(s) { // a red sun, rays and waves
    const { r } = s, [g, ray, sunny, sea, ink] = r.pick([['#f3e4c4', '#e9a18a', '#cf2f27', '#1f3f5c', '#1a1a22'], ['#efe0c0', '#e7c07a', '#d8432c', '#24564f', '#1a1a22'], ['#dfe3d3', '#a9c3bd', '#cf2f27', '#1d3354', '#161a26']]);
    const wave = (y, c, w, off) => many(8, i => P(`M${i * w - off - w * .6} ${y + 60}Q${i * w - off - w * .3} ${y - 26} ${i * w - off + w * .1} ${y - 30}Q${i * w - off + w * .42} ${y - 26} ${i * w - off + w * .4} ${y + 6}Q${i * w - off + w * .3} ${y - 10} ${i * w - off + w * .14} ${y}Q${i * w - off + w * .06} ${y + 30} ${i * w - off + w * .5} ${y + 60}z`, c)) + B(0, y + 54, 600, 90, c);
    return { art: B(0, 0, 600, 900, g) + sun(300, 380, 16, .5, ray) + C(300, 380, 186, sunny) + P('M-10 640L150 520Q190 500 232 520L420 640z', mix(sea, g, .45)) + P('M150 520Q190 500 232 520L262 540L236 534L214 552L188 532L160 548L132 534z', '#fbf3e0') + wave(616, mix(sea, g, .3), 130, 30) + G(300, 640, 3.2, THINGS[s.thing](kit('#fbf3e0', mix(sea, g, .6), sunny === '#cf2f27' ? '#e8a63a' : '#cf2f27', ink))) + wave(676, sea, 160, 70) + B(0, 740, 600, 165, sea) + B(28, 28, 544, 4, ink) + B(28, 40, 544, 1.5, ink),
      text: () => { const f = r.pick(['anton', 'bebas']), t = block(s.name, f, 510, 100, 96, 2); return set(t, 300, 816, '#fbf3e0', f) + line(300, 854, 26, small(s), ray, 'josefin', 500); } };
  },
  deco(s) { // the twenties: gold lines on lacquer
    const { r } = s, [g, gold, soft] = r.pick([['#14233f', '#e2b65a', '#8c3a3a'], ['#1c1a1f', '#d9a94e', '#2f6f6a'], ['#123c3a', '#e8c478', '#b8503a'], ['#3a1526', '#e6b96a', '#2f5f78']]);
    return { foot: gold, frame: true, art: B(0, 0, 600, 900, g) + many(9, i => `<circle cx="300" cy="660" r="${470 - i * 44}" fill="${i % 2 ? g : mix(g, soft, .75)}" stroke="${gold}" stroke-width="3"/>`) + many(19, i => { const a = Math.PI + i * Math.PI / 18; return L(`M${(300 + Math.cos(a) * 118).toFixed(0)} ${(660 + Math.sin(a) * 118).toFixed(0)}L${(300 + Math.cos(a) * 470).toFixed(0)} ${(660 + Math.sin(a) * 470).toFixed(0)}`, gold, 1.6, 'opacity=".55"'); }) + G(300, 660, 3.1, THINGS[s.thing](kit('#fbf0d2', mix(gold, g, .25), gold, dim(g, .5)))) + B(0, 660, 600, 245, g) + B(40, 666, 520, 4, gold) + B(40, 676, 520, 1.5, gold) + many(3, i => `<rect x="${24 + i * 9}" y="${24 + i * 9}" width="${552 - i * 18}" height="${852 - i * 18}" fill="none" stroke="${gold}" stroke-width="${i ? 1.3 : 4}"/>`),
      text: () => { const t = block(s.name, 'lime', 470, 116, 74, 3); return set(t, 300, 790 - (116 - t.high) / 3, '#fbf0d2', 'lime') + line(300, 826, 26, small(s), gold, 'josefin', 440); } };
  },
};
const SUITS = { horror: ['creature', 'creature', 'noir'], scifi: ['rays', 'rays', 'swiss'], western: ['notice', 'notice', 'stripes'], fantasy: ['paper', 'deco', 'airline'], crime: ['noir', 'noir', 'swiss', 'stripes', 'airline'], war: ['swiss', 'notice', 'noir'], family: ['paper', 'paper', 'stripes', 'airline'], comedy: ['stripes', 'paper', 'airline'], romance: ['deco', 'paper', 'airline'], documentary: ['airline', 'swiss', 'swiss'], history: ['deco', 'notice', 'swiss'], action: ['rays', 'stripes', 'noir'], drama: ['swiss', 'paper', 'deco', 'stripes', 'airline'] };
function vintage(s, i) {
  let k = s.r.pick(SUITS[s.kind]); const y = s.year; if (isAnime(i) || /^(japan)$/.test(s.land)) k = 'rising'; else if (y && s.kind !== 'horror' && s.kind !== 'scifi' && s.r.yes(.7)) { if (y < 1920) k = 'notice'; else if (y < 1940) k = 'deco'; else if (y >= 1966 && y < 1990) k = 'stripes'; } return PRINTS[k](s, i);
}

// ---------- putting it on the page ----------
const drawn = new Map(), known = new Map(), asked = new Set(), shown = new Map(); let queue = null;
const imdbOf = i => /^tt\d+$/.test(i.imdb || '') ? i.imdb : i.ids?.map(x => /^tt\d+/.exec(x.id || '')?.[0]).find(Boolean) || /\btt\d{5,}/.exec(i.ref || '')?.[0] || null;
function print(i, kind) {
  const id = imdbOf(i), facts = id ? known.get(id) || null : null, key = `${kind}|${i.ref || i.name}|${facts ? 1 : 0}|${(i.description || '').length}`; let d = drawn.get(key);
  if (!d) { const s = spec({ ...i, anime: isAnime(i) }, facts), p = kind === 'travel' ? travel(s) : vintage(s, i); d = { src: 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900">${p.art}</svg>`), text: p.text, words: null, foot: p.foot || '#fff3d6', frame: !!p.frame }; if (drawn.size > 600) drawn.clear(); drawn.set(key, d); } return d;
}
function lay(el, i, kind) {
  const d = print(i, kind), over = h('span', { class: 'print-text' }), put = () => { d.words ||= `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900" aria-hidden="true">${d.text()}</svg>`; over.innerHTML = d.words; };
  el.style.setProperty('--foot', d.foot); el.classList.toggle('framed', d.frame); if (ready) put(); else fonts().then(put); el.querySelector('img')?.remove(); el.querySelector('.print-text')?.remove(); el.prepend(h('img', { src: d.src, alt: '', loading: 'lazy' }), over);
}
// What is not known yet about the titles on the page is asked for all at once, and their pictures are changed when the answer comes
function ask(id, el, i, kind) {
  if (!shown.has(id)) shown.set(id, new Set()); shown.get(id).add([new WeakRef(el), i, kind]); if (asked.has(id)) return; asked.add(id);
  queue ||= setTimeout(async () => { queue = null; const ids = [...shown.keys()].filter(x => !known.has(x)).slice(0, 200), got = await call('posterFacts', ids).catch(() => null); if (!got) { for (const x of ids) { asked.delete(x); shown.delete(x); } return; }
    for (const x of ids) { known.set(x, got[x] || null); const l = shown.get(x); shown.delete(x); if (got[x]) for (const [w, item, k] of l || []) { const e = w.deref(); if (e) lay(e, item, k); } } }, 250);
}
export function printed(i, kind) {
  const el = h('div', { class: `art printed ${kind}`, role: 'img', 'aria-label': i.name }), id = imdbOf(i); lay(el, i, kind); if (id && !known.has(id) && !i.sample) ask(id, el, i, kind); if (isAnime(i) && !i.sample) dress(el, i); return el;
}
const isAnime = i => i.type === 'anime' || (i.genres || []).includes('Anime') || i.ids?.some(x => /^(kitsu|mal|anilist):/.test(x.id || ''));

// ---------- Japanese covers for anime ----------
const covers = new Map();
function dress(el, i) {
  const key = i.ref || i.name, put = url => { if (!url) return; const img = h('img', { class: 'jp-cover', alt: '', src: url, onload: () => { if (img.naturalWidth > 100) { el.querySelectorAll('img:not(.jp-cover),.print-text').forEach(x => x.remove()); el.classList.add('has-cover'); } else img.remove(); }, onerror: () => img.remove() }); el.append(img); };
  if (covers.has(key)) return covers.get(key).then(put); const p = call('animeCover', { ref: i.ref, type: i.type, name: i.name, year: i.year, imdb: i.imdb, ids: i.ids }).catch(() => null); covers.set(key, p); p.then(put);
}
// ---------- small print: 4K, HDR and Dolby Atmos, where a version with them was really found ----------
const marks = new Map(), wants = new Map(); let soon = null; const markKey = i => /^tt\d+$/.test(i.imdb || '') ? i.imdb : i.ref;
const stamp = (el, l) => { el.querySelector('.marks')?.remove(); if (l?.length) el.append(h('span', { class: 'marks', 'aria-label': `Available in ${l.join(', ')}` }, l.map(x => h('i', {}, x)))); };
export function gotMarks(all) { for (const [k, l] of Object.entries(all || {})) { marks.set(k, l); for (const el of document.querySelectorAll(`.art[data-mark="${CSS.escape(k)}"]`)) stamp(el, l); } }
export function marked(el, i) {
  if (i.live || i.sample || !i.ref || i.type === 'channel') return el; const k = markKey(i); el.dataset.mark = k; if (marks.has(k)) { stamp(el, marks.get(k)); return el; }
  wants.set(k, { ref: i.ref, type: i.type, imdb: i.imdb }); soon ||= setTimeout(async () => { soon = null; const l = [...wants.values()]; wants.clear(); gotMarks(await call('marks', l).catch(() => null)); }, 400); return el;
}
