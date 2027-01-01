// Pressing in the left stick goes to whatever is playing: the small window, the controls of what plays on the TV, or the music player at the bottom. Again, and it goes back to where you were
import { onAction, focusFirst } from './input.js';
import { call } from './lib.js';
let off = null, came = null, tv = () => false; const TELL = { accept: ['toggle'], left: ['skip', -10], right: ['skip', 10], search: ['expand'], x: ['close'] };
const set = on => call('miniPad', on).catch(() => false);
export const leaveSmall = () => { if (!off) return; off(); off = null; document.body.classList.remove('in-small'); set(false); };
function toMusic() {
  const deck = document.querySelector('.deck'), now = document.activeElement; if (!deck || deck.hidden || document.querySelector('.osk,.modal,.menu') || getComputedStyle(deck).visibility === 'hidden') return;
  if (!deck.contains(now)) { came = now; deck.querySelector('.knob.big')?.focus({ preventScroll: true }); return; }
  if (came?.isConnected && came !== document.body && came.offsetParent) came.focus({ preventScroll: true }); else focusFirst(); came = null;
}
async function hop() {
  if (document.querySelector('.time-up') || off) return; if (!await set(true)) return tv() || toMusic(); if (off) return; document.body.classList.add('in-small');
  off = onAction((a, again) => {
    const t = TELL[a]; if (t && (!again || t[0] === 'skip')) call('miniDo', ...t).catch(() => { });
    if (!again && (['back', 'l3', 'search', 'x'].includes(a))) leaveSmall(); return true;
  });
}
export const watchSmall = showTv => { tv = showTv; return onAction((a, again) => { if (a !== 'l3') return false; if (!again) hop(); return true; }); };
