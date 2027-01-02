// Shows and movies play on a page of their own, so the menus stay usable while the video floats in the small window.
import { call, toast } from './lib.js';
import { openPlayer } from './player.js';
import { setAway, act } from './input.js';
import { learn } from './keys.js';
import './hints.js';
import { watch } from './reports.js'; watch('player');
window.couchside.on((name, data) => { if (name === 'away') setAway(data); if (name === 'party-say') toast(data); if (name === 'mini') document.body.classList.toggle('mini', data.on && !data.youtube); });
let onCast = null; window.couchside.on((name, data) => { if (name === 'cast-status') onCast?.(data); if (name === 'remote-act') { document.body.classList.add('pad'); act(data); } });
const [p] = await Promise.all([call('stageParams'), learn()]);
if (p) openPlayer({
  ...p, openYouTube: v => call('stageYouTube', v), onClose: () => call('stageClosed'),
  leave: where => call('browseWhilePlaying', where || null), register: (stop, status) => { window.couchsideStop = stop; onCast = status; },
});
