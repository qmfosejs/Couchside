// Subtitles in their own look, as anime has them: colors, fonts, signs in their place, karaoke. Drawn over the video by libass (see vendor/ass)
const two = (n, w = 2) => String(n).padStart(w, '0'), at = t => { const c = Math.max(0, Math.round(t * 100)); return `${Math.floor(c / 360000)}:${two(Math.floor(c / 6000) % 60)}:${two(Math.floor(c / 100) % 60)}.${two(c % 100)}`; };
const FORMAT = 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text';
// The part before the lines. Files leave out the last heading now and then
export function front(head) { const cut = head.replace(/\r/g, '').replace(/\0+$/, '').split('\n').filter(l => !/^(Dialogue|Comment):/.test(l)), i = cut.findIndex(l => /^\[Events\]/i.test(l)); const styles = i < 0 ? cut : cut.slice(0, i); return styles.join('\n').trim() + '\n\n[Events]\n' + FORMAT + '\n'; }
// A line as it is kept in the video file: number, layer, style, name, margins, effect, text
export function line(x) { const i = x.raw.indexOf(','), j = x.raw.indexOf(',', i + 1); return i < 0 || j < 0 ? null : `Dialogue: ${x.raw.slice(i + 1, j)},${at(x.start)},${at(x.end)},${x.raw.slice(j + 1)}`; }
// A whole file at another speed (25 pictures a second instead of 24, for example)
export const atSpeed = (text, k) => k === 1 ? text : text.replace(/^(Dialogue:[^,\n]*,)\s*([\d:.]+),\s*([\d:.]+),/gm, (_, a, b, c) => { const f = t => at(t.split(':').reduce((s, x) => s * 60 + Number(x), 0) * k); return `${a}${f(b)},${f(c)},`; });
const file = n => new URL('vendor/ass/' + n, location.href).href;
export async function styled(video, { head = null, text = null, shift = 0, failed }) {
  const { default: JASSUB } = await import('./vendor/ass/jassub.js'), top = head !== null ? front(head) : null, all = new Map(); let gone = false, ready = false, redo = 0;
  const box = new JASSUB({ video, subContent: text ?? top, workerUrl: file('jassub-worker.js'), wasmUrl: file('jassub-worker.wasm'), modernWasmUrl: file('jassub-worker-modern.wasm'), availableFonts: { 'liberation sans': file('default.woff2') }, fallbackFont: 'liberation sans', timeOffset: -shift, maxRenderHeight: 1440, prescaleHeightLimit: 1440, libassMemoryLimit: 96, offscreenRender: false });
  let shown = false; const draw = box._render.bind(box); box._render = m => { if (m.images?.length) shown = true; return draw(m); }; // seen on the screen at least once
  const slow = setTimeout(() => { if (!ready && !gone) failed?.('slow'); }, 15000); box.addEventListener('ready', () => { ready = true; clearTimeout(slow); }); box.addEventListener('error', e => { e.preventDefault?.(); if (!gone) failed?.(String(e.message || e.error?.message || 'error')); });
  const put = () => { redo = 0; if (!gone) box.setTrack(top + [...all.values()].sort((a, b) => a.n - b.n).map(x => x.l).join('\n') + '\n'); };
  return {
    get ready() { return ready; }, get shown() { return shown; }, count: () => all.size, due: t => [...all.values()].some(x => t > x.a + .4 && t < x.b - .4),
    // More lines. Those already here stay as they are
    add(list) { let news = 0; for (const x of list) { const l = line(x); if (!l || all.has(l)) continue; all.set(l, { l, a: x.start, b: x.end, n: Number(x.raw.slice(0, x.raw.indexOf(','))) || 0 }); news++; } if (news) redo ||= setTimeout(put, 30); },
    fonts(list) { if (gone) return; for (const f of list) box.addFont(f); if (list.length) setTimeout(() => { if (!gone) top !== null ? put() : box.setTrack(text); }, 400); },
    shift(v) { if (!gone) { box.timeOffset = -v; if (video.paused) box.resize?.(); } },
    stop() { if (gone) return; gone = true; clearTimeout(slow); clearTimeout(redo); try { box.destroy(); } catch { /* it never started */ } }
  };
}
