// Hears when somebody talks, to put late subtitles in time. Nothing is recorded: one number for every tenth of a second, for how much voice there was
import { sound } from './ear.js';
export const PART = .1, LONGEST = 6000; // ten minutes
export function voices() {
  let from = 0, list = []; const HZ = 8000, hp = Math.exp(-2 * Math.PI * 250 / HZ), lp = 1 - Math.exp(-2 * Math.PI * 3200 / HZ); let a = 0, b = 0, c = 0; const sum = new Map();
  return {
    // samples end at this moment of the video
    hear(x, end) { const begin = end - x.length / HZ; for (let i = 0; i < x.length; i++) { a = hp * (a + x[i] - b); b = x[i]; c += lp * (a - c); const k = Math.floor((begin + i / HZ) / PART), s = sum.get(k); if (s) { s[0] += c * c; s[1]++; } else sum.set(k, [c * c, 1]); } if (sum.size > LONGEST + 200) for (const k of [...sum.keys()].sort((p, q) => p - q).slice(0, sum.size - LONGEST)) sum.delete(k); },
    // Everything heard so far: a start, and the loudness of every part in decibels above the quietest, or -1
    read() { const ks = [...sum.keys()].filter(k => k >= 0 && sum.get(k)[1] > 300); if (!ks.length) return null; const hi = Math.max(...ks), lo = Math.max(Math.min(...ks), hi - 11900); from = lo * PART; list = new Array(hi - lo + 1).fill(-1); let heard = 0; for (const k of ks) if (k >= lo) { const [e, n] = sum.get(k); list[k - lo] = Math.round(10 * Math.max(0, 10 * Math.log10(e / n + 1e-9) + 90)) / 10; heard++; } return { from, list, heard: heard * PART }; },
    forget() { sum.clear(); }
  };
}
export const listenVoices = (el, each) => sound(el, each, { size: 400, voice: true });
