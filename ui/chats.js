// Messages with friends: the button at the top, the panel it opens, and the bubble the panel shrinks into.
import { h, icon, call, toast } from './lib.js';
import { onAction } from './input.js';
import { emoji, only } from './emoji.js';
export const chatsBtn = h('button', { class: 'icon chats-btn', 'aria-label': 'Messages', title: 'Messages' }, icon('chat'), h('span', { class: 'count' }));
let x = null, mail = null, dock = null, bubble = null, key = null, log = null, was = '', off = null, before = null, faces = null, place = null; // key: the friend whose chat is open, or null for the list
try { place = JSON.parse(localStorage.getItem('bubble')); } catch { /* starts in the corner */ }
// ctx: { me, modal, body(message, name, shut) → what a message shows, invite(key), goFriends }
export function setup(ctx) { x = ctx; chatsBtn.onclick = () => dock ? minimize() : open(null);
  // A press beside the messages closes them. Over a video a chat becomes its bubble, so it is still there while watching
  addEventListener('pointerdown', e => { if (!dock || dock.contains(e.target) || chatsBtn.contains(e.target) || e.target.closest?.('.modal,.osk,#toasts,.chat-bubble')) return; key && document.querySelector('body:not(.docked) .player,.ytbar') ? minimize() : closeAll(); }, true); }
const count = () => (mail?.friends || []).reduce((n, f) => n + f.unread, 0), few = n => n > 9 ? '9+' : n || '', now = () => document.hasFocus() && !document.hidden;
export const isOpen = k => !!dock && key === k && now();
// New state from the app: who has unread messages
export function update(m) { mail = m; const n = count(); chatsBtn.querySelector('.count').textContent = few(n); chatsBtn.classList.toggle('on', n > 0); chatsBtn.setAttribute('aria-label', n ? `Messages, ${n} new` : 'Messages'); if (!mail) return closeAll(); if (bubble) paintBubble(); if (dock) key ? draw() : list(); }
export function closeAll() { shut(); bubble?.remove(); bubble = null; key = null; }
function shut() { off?.(); off = null; const had = dock?.contains(document.activeElement); dock?.remove(); dock = log = null; was = ''; if (had && before?.isConnected) before.focus(); }
export function open(k) {
  if (!mail) return; const had = !!dock; key = k; was = ''; bubble?.remove(); bubble = null;
  if (!had) { before = document.activeElement; dock = h('section', { class: 'dock', role: 'dialog', 'aria-label': 'Messages' }); document.body.append(dock); off = onAction(a => { if (a !== 'back' || !dock?.contains(document.activeElement)) return false; if (key && faces?.shut(true)) return true; key ? minimize() : shut(); return true; }); }
  k ? chat() : list(); dock.querySelector('[data-first]')?.focus({ preventScroll: true });
}
const bar = (...kids) => h('header', {}, ...kids, key && h('button', { class: 'icon', 'aria-label': 'Shrink to a bubble', title: 'Shrink to a bubble', onclick: minimize }, icon('min')), h('button', { class: 'icon', 'aria-label': 'Close messages', title: 'Close', onclick: () => closeAll() }, icon('x')));
const face = n => h('span', { class: 'initial' }, n.slice(0, 1).toUpperCase()), ago = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
function list() {
  const l = [...mail.friends].sort((a, b) => (b.last?.at || 0) - (a.last?.at || 0)), at = document.activeElement?.closest?.('.dock [data-key]')?.dataset.key;
  dock.replaceChildren(bar(h('h2', {}, 'Messages')), l.length ? h('ul', { class: 'talks' }, l.map((f, i) => h('li', {}, h('button', { 'data-key': f.key, ...(i === 0 && { 'data-first': '' }), class: f.unread ? 'fresh' : '', onclick: () => open(f.key) }, face(f.name), h('span', { class: 'who-line' }, h('b', {}, f.name), h('small', {}, f.last ? `${f.last.me ? 'You: ' : ''}${f.last.text}` : 'Say hello')), h('span', { class: 'side-line' }, f.last && h('small', {}, ago(f.last.at)), f.unread > 0 && h('i', { class: 'count' }, few(f.unread))))))) : h('div', { class: 'talks none' }, h('p', { class: 'note' }, 'Your chats with friends show up here. Swap codes with a friend to start.')),
    h('footer', {}, h('button', { class: 'btn', ...(!l.length && { 'data-first': '' }), onclick: () => { closeAll(); x.goFriends(); } }, icon('friends'), l.length ? 'All friends' : 'Open Friends')));
  if (at) dock.querySelector(`[data-key="${CSS.escape(at)}"]`)?.focus({ preventScroll: true });
}
const clock = t => { const d = new Date(t), s = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? s : `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${s}`; };
// Like texting: what happened to the message you sent, and when
const receipt = m => !m.me ? clock(m.at) : m.state === 'read' ? `Read ${clock(m.read)}` : m.state === 'got' ? `Received ${clock(m.gotAt || m.at)}` : m.state === 'sent' ? `Sent ${clock(m.at)}` : 'Sending…';
function chat() {
  const k = key, name = mail.friends.find(f => f.key === k)?.name || 'Messages', err = h('p', { class: 'err' }), field = h('input', { class: 'field', placeholder: 'Type a message', maxlength: '1000', 'aria-label': 'Message', 'data-first': '', autocomplete: 'off' }); log = h('div', { class: 'chat-log', role: 'log', 'aria-label': `Messages with ${name}` });
  faces = emoji(field, x.me().id); const form = h('form', { onsubmit: async e => { e.preventDefault(); if (!field.value.trim()) return; faces.shut(true); const t = field.value; field.value = ''; err.textContent = ''; try { await call('postSend', k, { text: t }); await draw(); } catch (y) { field.value = t; err.textContent = y.message; } } }, h('button', { class: 'icon', type: 'button', 'aria-label': `Invite ${name} to a watch party`, title: 'Invite to a watch party', onclick: async e => { const b = e.currentTarget; b.disabled = true; try { await x.invite(k); await draw(); toast('Invite sent'); } catch (y) { err.textContent = y.message; } b.disabled = false; } }, icon('friends')), faces.btn, field, h('button', { class: 'btn main small' }, 'Send'));
  dock.replaceChildren(bar(h('button', { class: 'icon', 'aria-label': 'All messages', title: 'All messages', onclick: () => open(null) }, icon('back')), face(name), h('h2', {}, name)), h('p', { class: 'note hint' }), log, err, faces.place, form); draw();
}
async function draw() {
  const k = key, el = log; if (!k || !el) return; const c = await call('postChat', k, now()).catch(() => null); if (!c || log !== el) return; dock.querySelector('.hint').textContent = c.back ? '' : `${c.name} has not added you back yet. They see your messages once they do.`; const j = JSON.stringify(c.messages.map(({ new: n, ...m }) => m)); if (j === was) return; const first = !was, low = el.scrollHeight - el.scrollTop - el.clientHeight < 60; was = j;
  el.replaceChildren(...c.messages.length ? c.messages.map(m => h('div', { class: `msg-line${m.me ? ' mine' : ''}` }, h('div', { class: `msg${m.me ? ' mine' : ''}${only(m.text) ? ' big' : ''}` }, x.body(m, c.name, minimize)), h('small', { class: m.state === 'read' ? 'read' : '' }, receipt(m)))) : [h('p', { class: 'note' }, 'No messages yet. Say hello.')]); if (first || low || c.messages.at(-1)?.me) el.scrollTop = el.scrollHeight;
}
addEventListener('focus', () => { if (dock && key) draw(); });
// ---- the bubble ----
function minimize() { const k = key; shut(); key = k; if (!k) return; showBubble(); }
function showBubble() {
  bubble?.remove(); const main = h('button', { class: 'bubble-main' }), close = h('button', { class: 'bubble-x', 'aria-label': 'Close the chat bubble', title: 'Close', onclick: () => closeAll() }, icon('x')); bubble = h('div', { class: 'chat-bubble' }, main, close); document.body.append(bubble); paintBubble(); put(place?.x ?? innerWidth - 92, place?.y ?? innerHeight - 110);
  let from = null, moved = false; main.onpointerdown = e => { if (e.button) return; const b = bubble.getBoundingClientRect(); from = [e.clientX - b.x, e.clientY - b.y, e.clientX, e.clientY]; moved = false; main.setPointerCapture(e.pointerId); };
  main.onpointermove = e => { if (!from || !moved && Math.hypot(e.clientX - from[2], e.clientY - from[3]) < 6) return; moved = true; put(e.clientX - from[0], e.clientY - from[1]); }; main.onpointerup = main.onpointercancel = () => { if (moved) { try { localStorage.setItem('bubble', JSON.stringify(place)); } catch { /* only for this time */ } } from = null; };
  main.onclick = () => { if (moved) { moved = false; return; } const here = mail?.friends.find(f => f.key === key); open(!here?.unread && count() ? null : key); };
}
function put(a, b) { if (!bubble) return; place = { x: Math.max(8, Math.min(a, innerWidth - 72)), y: Math.max(76, Math.min(b, innerHeight - 72)) }; bubble.style.left = place.x + 'px'; bubble.style.top = place.y + 'px'; }
addEventListener('resize', () => bubble && put(place.x, place.y));
function paintBubble() { const f = mail?.friends.find(f => f.key === key); if (!f) return closeAll(); const n = count(), b = bubble.querySelector('.bubble-main'); b.replaceChildren(f.name.slice(0, 1).toUpperCase(), n > 0 ? h('i', { class: 'count' }, few(n)) : ''); b.title = `Chat with ${f.name}`; b.setAttribute('aria-label', n ? `Chat with ${f.name}, ${n} new` : `Chat with ${f.name}`); }
// ---- the chime: two soft notes ----
let sound = null, rang = 0;
export function chime() { if (Date.now() - rang < 3000) return; rang = Date.now(); try { sound ||= new AudioContext(); sound.resume?.(); const t = sound.currentTime + .02; for (const [f, at] of [[659.25, 0], [987.77, .13]]) for (const [m, v] of [[1, .09], [2, .018]]) { const o = sound.createOscillator(), g = sound.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, t + at); g.gain.linearRampToValueAtTime(v, t + at + .012); g.gain.exponentialRampToValueAtTime(.0001, t + at + .75); o.connect(g).connect(sound.destination); o.start(t + at); o.stop(t + at + .8); } window.__chimes = (window.__chimes || 0) + 1; } catch { /* no sound on this PC */ } }
