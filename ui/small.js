// The small window with the controller: pressing in the left stick hops to it, and again, or B, back to the menus
import { onAction } from './input.js';
import { call } from './lib.js';
let off = null; const TELL = { accept: ['toggle'], left: ['skip', -10], right: ['skip', 10], search: ['expand'], x: ['close'] };
const set = on => call('miniPad', on).catch(() => false);
export const leaveSmall = () => { if (!off) return; off(); off = null; document.body.classList.remove('in-small'); set(false); };
async function hop() {
  if (document.querySelector('.time-up') || !await set(true) || off) return; document.body.classList.add('in-small');
  off = onAction((a, again) => {
    const t = TELL[a]; if (t && (!again || t[0] === 'skip')) call('miniDo', ...t).catch(() => { });
    if (!again && (['back', 'l3', 'search', 'x'].includes(a))) leaveSmall(); return true;
  });
}
export const watchSmall = () => onAction((a, again) => { if (a !== 'l3') return false; if (!again) hop(); return true; });
