// On the phone: connecting to a PC, and being its remote.
import { h, icon, call, clock, toast } from './lib.js';
import { onAction } from './input.js';
export const remoteBtn = h('button', { class: 'icon', 'aria-label': 'Remote for the PC', title: 'Remote for the PC' }, icon('remote'));
const send = (msg, quiet) => call('pcAsk', msg).catch(e => { if (!quiet) toast(e.message); return null; });

export function connectPanel(listeners, done) { // choose a PC, compare the digits
  const list = h('div', { class: 'pcs' }), err = h('p', { class: 'err', role: 'alert' }), ip = h('input', { class: 'field', placeholder: '192.168.1.20', inputmode: 'decimal', 'aria-label': 'PC address' }), el = h('div', { class: 'connect' }); let busy = false;
  const pair = async at => {
    if (busy) return; busy = true; err.textContent = ''; const code = h('div', { class: 'digits' }, '· · ·');
    listeners['pair-code'] = c => { code.textContent = `${c.slice(0, 3)} ${c.slice(3)}`; };
    el.replaceChildren(h('p', { class: 'note' }, 'Your PC now shows a number. If it matches this one, press “Yes, they match” on the PC.'), code, h('button', { class: 'btn', onclick: () => call('pcPairStop') }, 'Cancel'));
    try { const r = await call('pcPair', at); call('pcFind', false); toast(`Connected to ${r.name}`); done(r); } catch (e) { busy = false; draw(); err.textContent = e.message; }
  };
  const draw = () => el.replaceChildren(h('ol', { class: 'steps' }, h('li', {}, h('p', {}, 'Put this phone on the same Wi-Fi as the PC.')), h('li', {}, h('p', {}, 'On the PC, open Couchside, go to Settings, then Phones, and press “Connect a phone”.')), h('li', {}, h('p', {}, 'Choose the PC here.'))), list, h('form', { class: 'typed', onsubmit: e => { e.preventDefault(); pair(ip.value); } }, h('span', { class: 'note' }, 'Not listed? Type the address the PC shows.'), h('div', {}, ip, h('button', { class: 'btn' }, 'Connect'))), err);
  const show = l => list.replaceChildren(...l.length ? l.map(p => h('button', { class: 'btn main', onclick: () => pair(p.at) }, p.name)) : [h('div', { class: 'line' }, h('div', { class: 'spin small' }), h('p', { class: 'note' }, 'Looking for your PC'))]);
  listeners.pcs = show; show([]); draw(); call('pcFind', true); return el;
}
export function openRemote(listeners) {
  let alive = true, timer = null, last = null, dragging = false, hold = 0;
  const body = h('div', { class: 'remote-body' }), name = h('b', {}, 'Remote'), page = h('div', { class: 'remote', role: 'dialog', 'aria-label': 'Remote' }, h('header', {}, h('button', { class: 'icon', 'aria-label': 'Close remote', onclick: () => close() }, icon('back')), name), body);
  const off = onAction(a => { if (a === 'back') { close(); return true; } return !['up', 'down', 'left', 'right', 'accept'].includes(a); });
  const close = () => { alive = false; clearTimeout(timer); off(); page.remove(); call('pcFind', false); }; document.body.append(page);
  const tap = (label, ic, fn, cls = '') => h('button', { class: `tap ${cls}`, 'aria-label': label, onclick: () => { navigator.vibrate?.(12); fn(); } }, ic ? icon(ic) : label);
  const act = n => () => send({ do: 'act', name: n }), video = (op, v) => { send({ do: 'video', op, v }).then(() => setTimeout(look, 250)); };
  function controls(pc) {
    name.textContent = pc.name;
    const art = h('div', { class: 'now-art' }), title = h('b', {}), line = h('span', {}), time = h('span', { class: 'clock' }), seek = h('input', { type: 'range', min: '0', max: '1000', value: '0', 'aria-label': 'Position', oninput: () => { dragging = true; seek.style.setProperty('--p', seek.value / 10 + '%'); if (last) time.textContent = `${clock(seek.value / 1000 * last.duration)} / ${clock(last.duration)}`; }, onchange: () => { dragging = false; hold = Date.now() + 1500; if (last?.duration) video('seek', seek.value / 1000 * last.duration); } });
    const vol = h('input', { type: 'range', min: '0', max: '100', value: '50', 'aria-label': 'Volume', oninput: () => { vol.style.setProperty('--p', vol.value + '%'); hold = Date.now() + 1500; clearTimeout(vol.t); vol.t = setTimeout(() => video('volume', vol.value / 100), 90); } });
    const play = tap('Play or pause', 'play', () => { if (last) { last.paused = !last.paused; paint(last); } video('toggle'); }, 'big'), next = tap('Next episode', 'next', () => video('next'));
    const now = h('section', { class: 'now' }, art, h('div', { class: 'now-text' }, title, line), h('div', { class: 'now-seek' }, seek, time), h('div', { class: 'now-keys' }, tap('Back 10 seconds', 'rew', () => video('skip', -10)), play, tap('Forward 10 seconds', 'fwd', () => video('skip', 10)), next), h('div', { class: 'now-vol' }, icon('vol'), vol, tap('Stop watching', 'x', () => video('stop'))));
    const nothing = h('p', { class: 'note idle-note' }, 'Nothing is playing on the PC. Use the arrows to choose something there, or press “Play on PC” on any title on this phone.');
    const text = h('input', { class: 'field', type: 'search', placeholder: 'Type to search on the PC', 'aria-label': 'Search on the PC', oninput: () => { clearTimeout(text.t); text.t = setTimeout(() => send({ do: 'text', text: text.value }), 350); } });
    const paint = s => { last = s; now.hidden = !s; nothing.hidden = !!s; if (!s) return; title.textContent = s.title; line.textContent = [s.line, s.tv && `Playing on ${s.tv}`].filter(Boolean).join(', '); art.style.backgroundImage = s.art ? `url("${String(s.art).replace(/["\\\n]/g, encodeURIComponent)}")` : ''; play.replaceChildren(icon(s.paused ? 'play' : 'pause')); next.style.visibility = s.next ? '' : 'hidden'; seek.parentElement.hidden = !s.duration; if (Date.now() < hold || dragging) return; const p = s.duration ? s.time / s.duration : 0; seek.value = p * 1000; seek.style.setProperty('--p', p * 100 + '%'); time.textContent = `${clock(s.time)} / ${clock(s.duration)}`; vol.value = s.volume * 100; vol.style.setProperty('--p', s.volume * 100 + '%'); };
    const lost = h('p', { class: 'lost', hidden: true }, `Looking for ${pc.name}. Make sure Couchside is open there and both are on the same Wi-Fi.`);
    body.replaceChildren(lost, now, nothing, h('section', { class: 'dpad', role: 'group', 'aria-label': 'Move around' }, tap('Up', 'up2', act('up'), 'u'), tap('Left', 'back', act('left'), 'l'), tap('OK', null, act('accept'), 'ok'), tap('Right', 'right', act('right'), 'r'), tap('Down', 'down2', act('down'), 'd')),
      h('section', { class: 'keys' }, tap('Back', null, act('back')), tap('Home', null, () => send({ do: 'page', page: 'home' })), tap('Full screen', null, () => send({ do: 'full' }))), h('section', { class: 'typing' }, text), h('button', { class: 'btn quiet', onclick: async () => { if (confirm(`Disconnect ${pc.name}? The remote and syncing stop. What is on this phone stays.`)) { await call('pcForget'); start(); } } }, 'Disconnect this PC'));
    const loop = async () => { if (!alive || !body.contains(lost)) return; await look(); timer = setTimeout(loop, 1000); }; look = async () => { const s = await send({ do: 'status' }, true); if (!alive) return; lost.hidden = !!s; if (s) paint(s.now); if (!s && !await call('pcState')) start(); }; paint(null); loop();
  }
  let look = async () => { };
  async function start() { clearTimeout(timer); const pc = await call('pcState'); if (pc) return controls(pc); name.textContent = 'Connect to your PC'; body.replaceChildren(h('p', { class: 'note' }, 'Use this phone as a remote for Couchside on your PC. Your profiles, lists, likes, progress and accounts come across too, and stay the same on both.'), connectPanel(listeners, start)); }
  start(); return close;
}
export const playOnPc = async (msg, me) => { if (await send({ do: 'open', profile: me?.id, ...msg }) === null) { const s = await call('pcState'); if (s?.here) toast(`Playing on ${s.name}`); } };
