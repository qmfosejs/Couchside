// The shop cat. It breathes, the tip of its tail flicks now and then, and sometimes it yawns.
import { h } from './lib.js';
export function cat() {
  const pic = (n, c) => h('img', { src: `assets/themes/cozy-bookshop/cat-${n}.webp`, alt: '', class: c, draggable: 'false' });
  const box = h('button', { class: 'cat', tabindex: '-1', 'aria-hidden': 'true', title: '' }, h('span', { class: 'cat-body' }, pic('asleep', 'calm'), pic('yawn', 'wide'), pic('tip', 'tip')));
  let t; const yawn = () => { clearTimeout(t); if (!box.isConnected && box.dataset.on) return; box.dataset.on = '1'; if (!document.hidden) { box.classList.add('yawning'); setTimeout(() => box.classList.remove('yawning'), 2600); } t = setTimeout(yawn, 16e3 + Math.random() * 22e3); };
  t = setTimeout(yawn, 5000 + Math.random() * 5000); box.onclick = yawn; return box;
}
