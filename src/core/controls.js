'use strict';
// Which key and which button does what, for each profile. Only what differs from the usual is kept.
const KEYS = { // place → what → usual key. The same key may mean something else in another place
  watch: { pause: 'k', back10: 'j', ahead10: 'l', back60: 'Home', ahead60: 'End', louder: '=', quieter: '-', mute: 'm', full: 'f', subs: 'c', next: 'n', episodes: 'e', versions: 'v', skip: 's', pip: 'i' },
  card: { like: 'l', dislike: 'd', follow: 'f', list: 'm', remove: 'Delete' },
  menu: { search: '/' },
};
const PAD = { show: { lb: 'back10', rb: 'ahead10', lt: 'back60', rt: 'ahead60', x: 'none', y: 'subs', view: 'none', menu: 'full', r3: 'none' }, youtube: { lb: 'back10', rb: 'ahead10', lt: 'back60', rt: 'ahead60', x: 'panel', y: 'full', view: 'none', menu: 'none', r3: 'none' } };
const DOES = { show: ['back10', 'ahead10', 'back60', 'ahead60', 'subs', 'full', 'next', 'episodes', 'versions', 'mute', 'skip', 'none'], youtube: ['back10', 'ahead10', 'back60', 'ahead60', 'panel', 'full', 'mute', 'none'] };
const MOUSE = { wheel: true, click: true };
// Arrows, Enter, Esc and Tab always move around, and the space bar always pauses: nobody can lock themselves out
const NAMED = ['Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown', 'Backspace', ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`)], good = k => typeof k === 'string' && (NAMED.includes(k) || [...k].length === 1 && k !== ' ' && k === k.toLowerCase());
const has = (o, k) => Object.hasOwn(o, k);
// Everything as it is for this profile
function read(own = {}) {
  const keys = Object.fromEntries(Object.entries(KEYS).map(([place, l]) => [place, Object.fromEntries(Object.entries(l).map(([k, d]) => { const v = own?.keys?.[place]?.[k]; return [k, v === null ? null : good(v) ? v : d]; }))]));
  const pad = Object.fromEntries(Object.entries(PAD).map(([m, l]) => [m, Object.fromEntries(Object.entries(l).map(([b, d]) => { const v = own?.pad?.[m]?.[b]; return [b, DOES[m].includes(v) ? v : d]; }))]));
  return { keys, pad, mouse: { wheel: own?.mouse?.wheel ?? MOUSE.wheel, click: own?.mouse?.click ?? MOUSE.click }, does: DOES, changed: !!own && Object.keys(own).length > 0 };
}
// One change. → { own: what to keep, lost: what had this key before and has none now }
function change(own, x) {
  const o = structuredClone(own || {}); let lost = null; if (x?.reset) return { own: null, lost };
  if (x?.place && has(KEYS, x.place) && has(KEYS[x.place], x.what)) {
    if (x.key !== null && !good(x.key)) throw new Error('That key cannot be used. Pick another one.'); const now = read(o).keys, set = (place, what, k) => { const m = (o.keys ||= {})[place] ||= {}; if (k === KEYS[place][what]) delete m[what]; else m[what] = k; if (!Object.keys(m).length) delete o.keys[place]; if (!Object.keys(o.keys).length) delete o.keys; };
    if (x.key !== null) for (const place of x.place === 'menu' ? Object.keys(KEYS) : [x.place, 'menu']) for (const [w, k] of Object.entries(now[place])) if (k === x.key && !(place === x.place && w === x.what)) { lost = { place, what: w }; set(place, w, null); }
    set(x.place, x.what, x.key);
  } else if (x?.mode && has(PAD, x.mode) && has(PAD[x.mode], x.button) && DOES[x.mode].includes(x.does)) { const m = (o.pad ||= {})[x.mode] ||= {}; if (x.does === PAD[x.mode][x.button]) delete m[x.button]; else m[x.button] = x.does; if (!Object.keys(m).length) delete o.pad[x.mode]; if (!Object.keys(o.pad).length) delete o.pad; }
  else if (has(MOUSE, x?.mouse) && typeof x.on === 'boolean') { const m = o.mouse ||= {}; if (x.on === MOUSE[x.mouse]) delete m[x.mouse]; else m[x.mouse] = x.on; if (!Object.keys(m).length) delete o.mouse; }
  else throw new Error('That cannot be changed.');
  return { own: Object.keys(o).length ? o : null, lost };
}
module.exports = { read, change, KEYS, PAD, DOES };
