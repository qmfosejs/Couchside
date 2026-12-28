// “Welcome back”, once, when the app has just been opened. Never when someone only switches profiles.
import { h } from './lib.js';
import { liveNow, onLive } from './live.js';
import { playSound, forWeather } from './sounds.js';
let greeted = false; const rest = ms => new Promise(r => setTimeout(r, ms));
export const greeting = () => !greeted; // still to come
export const noGreeting = () => { greeted = true; };
// The weather is usually there within a moment. Without a town there is still day and night
function outside(ms) { return new Promise(r => { const got = () => { if (liveNow().weather) { off(); clearTimeout(t); r(); } }, off = onLive(got), t = setTimeout(() => { off(); r(); }, ms); got(); }); }
export async function hello(me) {
  if (greeted) return; greeted = true; if (me.kid || me.hello === 'off' || me.theme === 'clean' || document.hidden) return; const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const box = h('div', { class: 'hello', role: 'status' }, h('p', {}, me.fresh ? 'Welcome' : 'Welcome back'), h('strong', {}, me.name)); document.body.append(box); document.body.classList.add('welcoming'); let over = false, hush = null, skip; const cut = new Promise(r => { skip = r; }), quick = () => { hush?.(); skip(); }; for (const e of ['pointerdown', 'keydown']) addEventListener(e, quick, { once: true });
  const sound = async () => { if (me.hello === 'quiet') return; let kind = me.theme === 'bookshop' ? 'bell' : 'warm'; if (me.theme === 'live') { await outside(900); const n = liveNow(); kind = forWeather(n.weather || {}, n.alt > -3); } if (!over) { hush = playSound(kind); box.dataset.sound = kind; } }; sound();
  await Promise.race([rest(calm ? 1200 : 2600), cut]); over = true; for (const e of ['pointerdown', 'keydown']) removeEventListener(e, quick); box.classList.add('gone'); document.body.classList.remove('welcoming'); setTimeout(() => box.remove(), 900);
}
