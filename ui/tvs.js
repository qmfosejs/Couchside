// The list of TVs on the home network, the same for movies, shows and YouTube videos
import { h, call } from './lib.js';
// What is most likely in the way, instead of everything that could be
function noTv(r) {
  if (!r.me) return ['This PC is not connected to your home network. Connect it to the same Wi-Fi as the TV.'];
  const out = []; if (r.vpn) out.push(`A VPN may be in the way (${r.vpn}). Turn it off, then look again.`);
  if (r.others.length) out.push(`Found ${r.others.slice(0, 3).join(' and ')}, but it does not answer to Google Cast. If it has Google Cast, turn that on in the TV’s settings. If not, it needs a Chromecast or Google TV stick.`);
  else out.push(`No TV with Google Cast answered. Turn the TV on, and check that it is on the same Wi-Fi as this PC and not on a guest network.`, `This PC is at ${r.me}, so the TV’s address should start with ${r.start || r.me.split('.').slice(0, 3).join('.')}.`); return out;
}
// on: the id of the TV that is playing now. pick(tv) starts there, here() comes back to this PC
export function tvList({ on = null, pick, here, same }) {
  const ip = h('input', { class: 'field', placeholder: 'TV address, like 192.168.1.25', 'aria-label': 'TV address' }), ipErr = h('p', { class: 'err' });
  const typed = h('form', { class: 'tv-address', hidden: true, onsubmit: async e => { e.preventDefault(); ipErr.textContent = ''; try { const id = await call('castAddress', ip.value), d = (await call('castDevices')).find(x => x.id === id); if (d) pick(d); } catch (x) { ipErr.textContent = x.message; } } }, h('span', { class: 'note' }, 'Or type the TV’s address. It is in the TV’s network settings.'), h('div', {}, ip, h('button', { class: 'btn' }, 'Connect')), ipErr);
  const out = h('div', {}), box = h('div', { class: 'subs', 'data-tv': '1' }, h('span', { class: 'sub-head' }, 'Play on a TV'), on && h('button', { onclick: here }, 'This PC'), out, typed); let seen = null, again = false, wait = 0;
  const retry = () => h('button', { onclick: () => { again = true; wait = Date.now() + 2500; seen = null; out.replaceChildren(h('span', { class: 'note' }, 'Looking for TVs')); } }, 'Look again');
  const look = async () => { if (!box.isConnected) return; const r = await call('castSearch', again).catch(() => ({ tvs: [], done: false, others: [] })), l = r.tvs, done = r.done && Date.now() > wait, k = JSON.stringify([l, done, l.length ? 0 : r]); again = false;
    if (k !== seen) { seen = k; const had = box.contains(document.activeElement); out.replaceChildren(...l.length ? l.map(d => h('button', { 'aria-pressed': String(on === d.id), onclick: () => on === d.id ? same() : pick(d) }, d.name)) : done ? [...noTv(r).map(t => h('span', { class: 'note' }, t)), retry()] : [h('span', { class: 'note' }, 'Looking for TVs')]); if (!l.length && done) typed.hidden = false; if (!had && !box.contains(document.activeElement)) box.querySelector('button')?.focus(); }
    setTimeout(look, 1200); };
  return { box, look };
}
