// Light or dark, chosen apart from the theme: as the theme does it, always light, always dark, or whatever Windows is set to.
export const TONES = [['theme', 'Theme default'], ['light', 'Light'], ['dark', 'Dark'], ['system', 'Match Windows']];
const pc = matchMedia('(prefers-color-scheme: dark)'); let mine = 'theme'; const heard = new Set();
export const setTone = t => { mine = t || 'theme'; }, onTone = f => { heard.add(f); };
// 'day', 'night', or null when the theme decides
export const tone = () => mine === 'light' ? 'day' : mine === 'dark' ? 'night' : mine === 'system' ? pc.matches ? 'night' : 'day' : null;
pc.addEventListener('change', () => { if (mine === 'system') heard.forEach(f => f()); });
// The sun and moon as they would stand at that time, unless they already do
export function lit(m) { const t = tone(); if (t === 'day' && m.alt < 14) return { ...m, alt: 34, sunX: .36, morning: false }; if (t === 'night' && m.alt > -9) return { ...m, alt: -18, moon: m.moon.alt > 6 ? m.moon : { ...m.moon, alt: 34, x: .72 } }; return m; }
// A color darkened until it can be read on a light page
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), lum = c => { const [r, g, b] = rgb(c).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
export function deepen(c, on = '#f7f3ee') { if (!/^#[0-9a-f]{6}$/i.test(c)) return c; for (let k = 0; k < 20 && (lum(on) + .05) / (lum(c) + .05) < 4.6; k++) c = '#' + rgb(c).map(v => Math.round(v * .92).toString(16).padStart(2, '0')).join(''); return c; }
