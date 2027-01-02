// Arrow-key and Xbox controller navigation, plus an on-screen keyboard.
import { h } from './lib.js';
import { keyFor } from './keys.js';
import { createMoved } from './still.js';
const LAYERS = '.osk,.dock:focus-within,.modal,.menu,.eplist,.player,.ytbar,.room,.sheet,.shell,.who';
const layer = () => { let best = null, z = -1; for (const el of document.querySelectorAll(LAYERS)) { const n = Number(getComputedStyle(el).zIndex) || 0; if (n >= z) { z = n; best = el; } } return best || document.body; };
const usable = el => !el.disabled && el.tabIndex >= 0 && el.offsetParent !== null || (el.getClientRects().length && getComputedStyle(el).position === 'fixed');
// The small buttons on a card are not stops on the way: each has its own button on the controller, and its own key
const extra = el => { const c = el.closest('.clipcard'); return !!c && el !== c.querySelector('button') && el !== document.activeElement; };
// Of a list of thousands of songs only the rows on the screen and next to it count. Measuring all of them on every press takes too long
const ALL = 'button,input,textarea,select,a[href]', every = root => {
  const ol = root.querySelector?.('.sp-songs ol'); if (!ol || ol.children.length < 60) return [...root.querySelectorAll(ALL)]; const me = document.activeElement?.closest?.('.sp-songs li'), near = [...ol.children].filter(r => { const b = r.getBoundingClientRect(); return b.bottom > -200 && b.top < innerHeight + 200; });
  for (let a = me?.previousElementSibling, b = me?.nextElementSibling, k = 0; me && k < 3; k++, a = a?.previousElementSibling, b = b?.nextElementSibling) for (const x of [a, b]) if (x && !near.includes(x)) near.push(x);
  return [...[...root.querySelectorAll(ALL)].filter(x => !ol.contains(x)), ...near.flatMap(r => [...r.querySelectorAll(ALL)])];
}, targets = root => every(root).filter(usable).filter(el => !extra(el));

// What scrolls in the part that is in front: the page, or the box inside a window that holds its text
const scrolls = el => el.scrollHeight > el.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(el).overflowY);
function scroller(root = layer()) { if (root.matches('.shell')) return document.querySelector('main'); const side = root.querySelector?.('.side-body'); if (side) return side; return scrolls(root) ? root : [...root.querySelectorAll('*')].find(scrolls) || root; }
export function focusFirst(root = layer()) { (root.querySelector('[data-first]') || targets(root)[0])?.focus({ preventScroll: true }); }

// ---- the highlight goes along with what is being looked at ----
// The right stick or a wheel moves the page, not the highlight. Once it is out of sight, it comes to what is in the middle of the screen, so nothing ever jumps back up
const mid = b => [(b.left + b.right) / 2, (b.top + b.bottom) / 2], shown = (el, v) => { const b = el.getBoundingClientRect(), [x, y] = mid(b); return b.width > 0 && y > v.top && y < v.bottom && x > Math.max(0, v.left) && x < Math.min(innerWidth, v.right); };
const clear = el => { const [x, y] = mid(el.getBoundingClientRect()), top = document.elementFromPoint(x, y); return !!top && (el.contains(top) || top.contains(el) || !!el.closest('.clipcard')?.contains(top)); }; // not behind the bar on top or the music player
function lostSight(root = layer()) { const box = scroller(root), el = document.activeElement; return el && el !== box && box.contains(el) && scrolls(box) && !shown(el, box.getBoundingClientRect()) ? box : null; }
function catchUp(root = layer()) {
  const box = lostSight(root); if (!box) return false; const v = box.getBoundingClientRect(), was = mid(document.activeElement.getBoundingClientRect())[0], middle = (Math.max(0, v.top) + Math.min(innerHeight, v.bottom)) / 2;
  const far = el => { const [x, y] = mid(el.getBoundingClientRect()); return Math.abs(y - middle) + Math.abs(x - was) * .25; }, l = every(box).filter(el => shown(el, v)).filter(el => usable(el) && !extra(el)).sort((a, b) => far(a) - far(b)).slice(0, 12), el = l.find(clear); if (!el) return false;
  el.focus({ preventScroll: true }); return true;
}
let settle = null; const scrolled = () => { clearTimeout(settle); settle = setTimeout(() => { if (document.body.classList.contains('pad') && !suspended) catchUp(); }, 140); };

export function move(dir, again = false) {
  const root = layer(); if (!root.matches?.('.modal') && catchUp(root)) return; const from = document.activeElement, deck = root.matches?.('.shell,.sheet,.room') ? document.querySelector('.deck') : null; // the music player is within reach of every page
  if (!root.contains(from) && !deck?.contains(from) || from === document.body) return focusFirst(root);
  const a = from.getBoundingClientRect(), horiz = dir === 'left' || dir === 'right', sign = dir === 'right' || dir === 'down' ? 1 : -1;
  let best = null, score = Infinity;
  // The player bar lies over the page: from the page it comes after the last row, never in the middle of a list that is still scrolling. From the bar, up leads to what can be seen above it
  const onBar = !!deck?.contains(from), top = deck ? deck.getBoundingClientRect().top : 0, page = onBar && horiz ? [] : every(root).filter(el => !onBar || el.getBoundingClientRect().bottom <= top + 30), bar = deck && (onBar || dir === 'down') ? targets(deck) : [];
  for (const el of [...page, ...bar]) {
    if (el === from || from.contains(el) || best && !onBar && deck?.contains(el) && !deck.contains(best)) continue;
    const b = el.getBoundingClientRect();
    const ahead = horiz ? sign * ((b.left + b.right) - (a.left + a.right)) / 2 : sign * ((b.top + b.bottom) - (a.top + a.bottom)) / 2;
    if (ahead < 4) continue;
    const overlap = horiz ? Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) : Math.min(a.right, b.right) - Math.max(a.left, b.left);
    if (horiz && overlap <= 0) continue;
    const gap = Math.max(0, horiz ? (sign > 0 ? b.left - a.right : a.left - b.right) : (sign > 0 ? b.top - a.bottom : a.top - b.bottom));
    const side = overlap > 0 ? 0 : -overlap;
    // Vertically, the nearest row wins; sideways distance only decides within it.
    const s = horiz ? gap + side : gap * 6 + side + Math.abs((b.left + b.right) - (a.left + a.right)) / 40;
    if (s < score && (bar.includes(el) || b.width > 0 && usable(el) && !extra(el))) { score = s; best = el; } // whether it can be used is only asked of the ones that are nearest: a list can have thousands
  }
  // A long text in a window is read first: up and down scroll it, and the next button comes when its end is reached
  if (!horiz && root.matches?.('.modal')) { const box = scroller(root), left = sign > 0 ? box.scrollHeight - box.clientHeight - box.scrollTop : box.scrollTop, r = best?.getBoundingClientRect(), v = box.getBoundingClientRect(); if (scrolls(box) && left > 2 && (!best || getComputedStyle(best).position === 'sticky' || r.top < v.top || r.bottom > v.bottom)) { box.scrollBy({ top: sign * Math.min(left, 150) }); return; } }
  if (!best) return;
  best.focus({ preventScroll: true });
  if (!deck?.contains(best)) best.scrollIntoView({ behavior: again || matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth', block: horiz ? 'nearest' : 'center', inline: 'nearest' });
}

const handlers = [];
// A handler returns true when it dealt with the action.
export function onAction(fn) { handlers.push(fn); return () => { const i = handlers.indexOf(fn); if (i >= 0) handlers.splice(i, 1); }; }
export function act(name, again) {
  for (let i = handlers.length - 1; i >= 0; i--) if (handlers[i](name, again)) return;
  if (['up', 'down', 'left', 'right'].includes(name)) move(name, again);
  else if (name === 'accept') { const el = document.activeElement; if (el?.matches('input:not([type=range]),textarea')) keyboard(el); else el?.click(); }
}

// Programs such as Controller Companion turn a controller into a mouse and a keyboard. Couchside hears the controller itself, so what they make of the same press is left out:
// whatever arrives while a button or a stick is in use, or a moment after. A real mouse or keyboard works as always the moment the controller rests.
// A press is only left out while a button is down: a stick that never rests quite in the middle must not take the mouse away. The sticks count for the pointer and the wheel alone, once they are really pushed
let padAt = -1e4, stickAt = -1e4; const rests = new Map(); // where each stick rests: rarely quite in the middle, and it stays there
const pushed = p => { let on = false; for (let i = 0; i < 4; i++) { const v = p.axes[i] || 0, k = `${p.index}:${i}`, now = performance.now(), r = rests.get(k) || { at: 0, v, since: now }; if (Math.abs(v - r.v) > .04) { r.v = v; r.since = now; } else if (Math.abs(v) < .4 && now - r.since > 1500) r.at = r.v; rests.set(k, r); if (Math.abs(v - r.at) > .12 && Math.abs(v) > .12) on = true; /* back in the middle is no push */ } return on; };
const padInUse = pointer => { const now = performance.now(); for (const p of navigator.getGamepads()) if (p) { if (p.buttons.some(b => b.pressed)) padAt = now; if ((p.mapping || 'standard') === 'standard' && pushed(p)) stickAt = now; } return now - padAt < 150 || !!pointer && now - stickAt < 150; }, POINTER = new Set(['wheel', 'mousemove', 'pointermove', 'mouseover', 'pointerover']);
for (const t of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel', 'mousemove', 'pointermove', 'mouseover', 'pointerover', 'keydown', 'keyup', 'keypress'])
  addEventListener(t, e => { if (e.isTrusted && padInUse(POINTER.has(t))) { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); } }, { capture: true, passive: false });

const CARD = { like: 'rt', dislike: 'lt', follow: 'view', list: 'x', remove: 'r3' }, HOLD = ['back10', 'ahead10', 'louder', 'quieter']; // which key: keys.js
addEventListener('keydown', e => {
  const typing = e.target.matches?.('input:not([type=range])');
  if (e.target.matches?.('textarea') && e.key !== 'Escape') return; // arrows move the cursor while writing
  const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
  if (dir) { if (typing && (dir === 'left' || dir === 'right')) return; e.preventDefault(); document.body.classList.add('pad'); act(dir); }
  else if (e.key === 'Escape') { e.preventDefault(); act('back'); }
  else if (e.key === ' ' && document.querySelector('.player') && !typing && (!e.target.matches('button') || e.target.closest('.player .controls,.player header') && !document.body.classList.contains('docked'))) { e.preventDefault(); act('toggle'); }
  else if (!typing && !e.ctrlKey && !e.altKey && !e.metaKey && document.querySelector('.player') && !document.body.classList.contains('docked') && keyFor('watch', e)) { const k = keyFor('watch', e); e.preventDefault(); if (!e.repeat || HOLD.includes(k)) act('do:' + k, e.repeat); }
  else if (!typing && !e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat && keyFor('menu', e) === 'search') { e.preventDefault(); act('search'); }
  else if (!typing && !e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat && e.target.closest?.('.clipcard,.rated') && CARD[keyFor('card', e)]) act(CARD[keyFor('card', e)]);
});
const really = createMoved(); export const padLately = () => performance.now() - Math.max(padAt, stickAt) < 10 * 60e3;
addEventListener('mousemove', e => { if (really(e, { hidden: document.body.classList.contains('pad'), pad: padLately() })) document.body.classList.remove('pad'); });

const MAP = { 8: 'view', 10: 'l3', 11: 'r3', 0: 'accept', 1: 'back', 2: 'x', 3: 'search', 4: 'lb', 5: 'rb', 6: 'lt', 7: 'rt', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
let usedAt = -1e4, askedAt = -1e4; /* a press while Couchside is said to be behind another window: is that still so? */ const held = new Map(); let wanted = false, away = false, suspended = false, since = -1e4; // since: when the controller came back to this page. The press that brought it back is still down then, and is not meant for here too
const given = () => { const was = suspended; suspended = wanted || away; if (was && !suspended) since = performance.now(); };
// For the row that says what the buttons do: when the controller was touched last, and whether it works somewhere else now
export const padTouched = () => Math.max(padAt, stickAt), padElsewhere = () => suspended;
export const suspendPad = on => { wanted = on; given(); };
export const setAway = on => { away = on; given(); };
function poll() {
  const now = performance.now(), down = new Set(); padInUse();
  for (const p of navigator.getGamepads()) {
    if (!p) continue;
    p.buttons.forEach((b, i) => { if (b.pressed && MAP[i]) down.add(MAP[i]); });
    const [x = 0, y = 0, , ry = 0] = p.axes;
    if (Math.abs(x) > 0.55 && Math.abs(x) > Math.abs(y)) down.add(x > 0 ? 'right' : 'left'); else if (Math.abs(y) > 0.55) down.add(y > 0 ? 'down' : 'up');
    if (Math.abs(ry) > 0.2 && !suspended) { scroller()?.scrollBy(0, ry * 22); scrolled(); }
  }
  for (const a of down) {
    const t = held.get(a);
    if (t === undefined) { held.set(a, now + 380); if (away && now - askedAt > 1000) { askedAt = now; window.couchside?.call('padAsk').catch(() => { }); } if (!suspended && now - since > 100) { document.body.classList.add('pad'); if (now - usedAt > 700) { usedAt = now; window.couchside?.call('padUsed').catch(() => { }); } act(a); } }
    else if (now > t && ['up', 'down', 'left', 'right', 'lt', 'rt'].includes(a)) { held.set(a, now + 110); if (!suspended) act(a, true); }
  }
  for (const a of held.keys()) if (!down.has(a)) held.delete(a);
}
setInterval(poll, 16);
addEventListener('gamepadconnected', () => { document.body.classList.add('pad'); if (!layer().contains(document.activeElement)) focusFirst(); });

function keyboard(input) {
  document.querySelector('.osk')?.remove();
  let shift = false;
  const shown = h('div', { class: 'shown' });
  const secret = input.type === 'password';
  const show = () => { shown.textContent = (secret ? '•'.repeat(input.value.length) : input.value) + '|'; };
  const set = v => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); show(); };
  const key = (label, fn, props) => h('button', { type: 'button', onclick: fn, ...props }, label);
  const letters = [...'1234567890', ...'qwertyuiop', ...'asdfghjkl', ...'zxcvbnm'];
  const rows = [letters.slice(0, 10), letters.slice(10, 20), letters.slice(20, 29), letters.slice(29)].map(r => h('div', {}, r.map(c => key(c, () => set(input.value + (shift ? c.toUpperCase() : c)), c === 'g' ? { 'data-first': '' } : { 'data-c': c }))));
  const close = () => { off(); osk.remove(); input.focus(); };
  const done = () => { close(); if (input.matches('textarea')) return; input.form ? input.form.requestSubmit() : input.dispatchEvent(new CustomEvent('done')); };
  const flip = () => { shift = !shift; shiftKey.setAttribute('aria-pressed', String(shift)); for (const b of osk.querySelectorAll('button')) if (b.textContent.length === 1) b.textContent = shift ? b.textContent.toUpperCase() : b.textContent.toLowerCase(); }, shiftKey = key('Shift', flip, { 'aria-pressed': 'false' });
  // From key to key, and past an edge to the other side: right of P comes Q, and above the numbers the last row
  const step = dir => {
    const all = [...osk.children].map(d => [...d.querySelectorAll('button')]).filter(r => r.length), r = all.findIndex(x => x.includes(document.activeElement)); if (r < 0) return focusFirst(osk); const c = all[r].indexOf(document.activeElement);
    if (dir === 'left' || dir === 'right') return all[r][(c + (dir === 'right' ? 1 : -1) + all[r].length) % all[r].length].focus();
    const mid = b => { const x = b.getBoundingClientRect(); return (x.left + x.right) / 2; }, at = mid(all[r][c]); all[(r + (dir === 'down' ? 1 : -1) + all.length) % all.length].reduce((a, b) => Math.abs(mid(b) - at) < Math.abs(mid(a) - at) ? b : a).focus();
  };
  const osk = h('div', { class: document.querySelector('.ytbar') ? 'osk side-osk' : 'osk', role: 'dialog', 'aria-label': 'Keyboard' }, shown, rows,
    h('div', {}, shiftKey, ...['@', '.', '-', '_', '/', ':'].map(c => key(c, () => set(input.value + c))), key('Space', () => set(input.value + ' ')), key('Delete', () => set(input.value.slice(0, -1))), key('Done', done)),
    h('div', { class: 'hint' }, 'X: delete, Y: space, LB: Shift, Menu: done, B: close'));
  const off = onAction(a => {
    if (a === 'x') set(input.value.slice(0, -1)); else if (a === 'search') set(input.value + ' '); else if (a === 'back') close(); else if (a === 'start') done(); else if (a === 'lb') flip(); else if (['up', 'down', 'left', 'right'].includes(a)) step(a); else return ['rb', 'lt', 'rt'].includes(a);
    return true;
  });
  document.body.append(osk); show(); focusFirst(osk);
}
