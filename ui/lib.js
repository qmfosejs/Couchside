export const call = (...a) => window.couchside.call(...a);
// Adds an add-on. One that runs in the person's own home is only added after a yes. asks.home is set by app.js: () => true or false
export const asks = { home: async () => false };
export async function addAddon(link) { try { return await call('addAddon', link); } catch (e) { if (e.message !== 'HOME_ADDON') throw e; if (!await asks.home()) throw new Error('It was not added.'); return call('addAddon', link, true); } }
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false));
  return el;
}
const P = {
  'sky-sun': '<circle cx="12" cy="12" r="4.200"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400"/>', 'sky-moon': '<path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10z"/>', 'sky-cloud': '<path d="M7 17.500h9.500a3.700 3.700 0 0 0 .4-7.380 5.200 5.200 0 0 0-10-.9A4.200 4.200 0 0 0 7 17.500z"/>',
  'sky-suncloud': '<path d="M9 5.500a3.600 3.600 0 0 0-4.900 4.200M8 2v1M2.500 5l.8.600M13 3.800l-.6.700"/><path d="M8.500 19h8.300a3.300 3.300 0 0 0 .3-6.580 4.600 4.600 0 0 0-8.900-.7A3.700 3.700 0 0 0 8.500 19z"/>', 'sky-rain': '<path d="M7 14h9.500a3.700 3.700 0 0 0 .4-7.380 5.200 5.200 0 0 0-10-.9A4.200 4.200 0 0 0 7 14z"/><path d="m8.500 17-1 3M12.500 17l-1 3M16.500 17l-1 3"/>', 'sky-snow': '<path d="M7 14h9.500a3.700 3.700 0 0 0 .4-7.380 5.200 5.200 0 0 0-10-.9A4.200 4.200 0 0 0 7 14z"/><path d="M8 17.500h.01M12 17.500h.01M16 17.500h.01M10 20.500h.01M14 20.500h.01" stroke-width="2.200"/>', 'sky-fog': '<path d="M4 8h12M7 12h13M4 16h10M17 16h3"/>', 'sky-storm': '<path d="M7 14h9.500a3.700 3.700 0 0 0 .4-7.380 5.200 5.200 0 0 0-10-.9A4.200 4.200 0 0 0 7 14z"/><path d="m12.500 14.500-2.500 3.500h3.500L11 21.500"/>',
  smile: '<circle cx="12" cy="12" r="8.500"/><path d="M8.300 14.200c.9 1.400 2.200 2.100 3.700 2.100s2.800-.7 3.700-2.100M9 9.600h.01M15 9.600h.01"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', friends: '<circle cx="9" cy="8.500" r="3.500"/><path d="M2.500 20a6.500 6.500 0 0 1 13 0M15.500 5.300a3.500 3.500 0 0 1 0 6.400M18 14.500a6.500 6.500 0 0 1 3.500 5.500"/>', rows: '<rect x="4" y="4.500" width="16" height="6" rx="1.500"/><rect x="4" y="13.500" width="16" height="6" rx="1.500"/>', bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.500 2.500h-15zM10 21.500h4"/>', calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8.500 3v4M15.500 3v4"/>', fresh: '<path d="M12 4v11M7.500 10.500 12 15l4.500-4.500M5 20h14"/>',
  page: '<rect x="3.500" y="5" width="17" height="14" rx="2"/><path d="M3.500 9.500h17M7 7.300h.01"/>', chat: '<path d="M4 5.500A1.500 1.500 0 0 1 5.500 4h13A1.500 1.500 0 0 1 20 5.500v9a1.500 1.500 0 0 1-1.500 1.500H11l-5 4v-4h-.5A1.500 1.500 0 0 1 4 14.500z"/><path d="M8 8.500h8M8 11.800h5"/>', min: '<path d="M10 4v6H4M14 20v-6h6M10 10 4 4M14 14l6 6"/>',
  shuffle: '<path d="M3 7h3.500c5.500 0 5.500 10 11 10H21M3 17h3.500c2 0 3.300-1.300 4.300-3M14 9c.900-1.200 2-2 3.500-2H21M18 4l3 3-3 3M18 14l3 3-3 3"/>', search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', gear: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  desk: '<path d="M4 5h16v11H4zM9 20h6M12 16v4"/>', heart: '<path d="M12 20C5 15.200 3 11.800 3 8.600A4.600 4.600 0 0 1 12 7a4.600 4.600 0 0 1 9 1.600c0 3.200-2 6.600-9 11.400Z"/>', out: '<path d="M13 4h7v7M20 4l-9 9M10 6H5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5"/>',
  mark: '<path d="M6 20V4h11l-2.500 4.500L17 13H6"/>', back: '<path d="m14 5-7 7 7 7"/>', right: '<path d="m10 5 7 7-7 7"/>', up: '<path d="M7 11v9H4v-9zM7 11l4-8a2.5 2.5 0 0 1 2.5 2.5V9H19a1.5 1.5 0 0 1 1.5 1.8l-1.4 7.5A2 2 0 0 1 17 20H7"/>', down: '<path d="M7 13V4H4v9zM7 13l4 8a2.5 2.5 0 0 0 2.5-2.5V15H19a1.5 1.5 0 0 0 1.5-1.8l-1.4-7.5A2 2 0 0 0 17 4H7"/>', timer: '<path d="M6 3h12M6 21h12M7.500 3v3.500L12 12l4.500-5.500V3M7.500 21v-3.500L12 12l4.500 5.500V21"/>', cast: '<path d="M3 8V6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-6"/><path d="M3 12a7 7 0 0 1 7 7M3 16a3 3 0 0 1 3 3"/>', remote: '<rect x="7" y="2.5" width="10" height="19" rx="3"/><circle cx="12" cy="8" r="2"/><path d="M10.500 14h3M10.500 17.500h3"/>', next: '<path d="M5 5l10 7-10 7zM19 5v14"/>', up2: '<path d="m5 14 7-7 7 7"/>', down2: '<path d="m5 10 7 7 7-7"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="m5 12 5 5L20 7"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
  rew: '<path d="M4 4v6h6"/><path d="M5 10a8 8 0 1 1-1 5"/>', fwd: '<path d="M20 4v6h-6"/><path d="M19 10a8 8 0 1 0 1 5"/>',
  home: '<path d="m4 11 8-7 8 7v8a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"/>',
  pip: '<path d="M21 11V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h6"/><rect x="13" y="14" width="8" height="6" rx="1"/>',
  half: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>', save: '<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/>', disk: '<path d="M12 4 3 19h18z"/><path d="M12 10v4M12 16.500v.5"/>', trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5"/>',
  tune: '<path d="M9 18V5l11-2v13"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="17.500" cy="16" r="2.500"/>', watch: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>',
  queue: '<path d="M4 6h16M4 12h9M4 18h9M18 11v8M14 15h8"/>', words: '<path d="M4 6h16M4 11h10M4 16h13M4 21h7"/>', prev: '<path d="m18 5-9 7 9 7zM6 5v14"/>', full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', vol: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9a4 4 0 0 1 0 6"/>', next: '<path d="m6 5 9 7-9 7zM18 5v14"/>',
};
const S = { play: '<path d="M7 4.5v15l12-7.5z"/>', pause: '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>' };
export function icon(name) { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"${S[name] ? ' class="solid"' : ''}>${S[name] || P[name]}</svg>`; return t.content.firstChild; }
export function toast(msg, undo, label = 'Undo', ms = 5000) { const d = h('div', {}, msg, undo && h('button', { class: 'undo', onclick: () => { d.remove(); undo(); } }, label)); document.querySelector('#toasts').append(d); setTimeout(() => d.remove(), ms); }
export const clock = s => { s = Math.max(0, Math.floor(s || 0)); const m = Math.floor(s / 60) % 60, x = Math.floor(s / 3600); return (x ? x + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
// Where else a title's picture may be found when the first one does not load
const imdbOf = i => /^tt\d+$/.test(i?.imdb || '') ? i.imdb : i?.ids?.map(x => /^tt\d+/.exec(x.id || '')?.[0]).find(Boolean) || /\btt\d{5,}/.exec(i?.ref || '')?.[0] || null;
export const covers = i => { const id = imdbOf(i); return [i.poster, ...i.posters || [], id && `https://images.metahub.space/poster/small/${id}/img`]; };
export const stills = (i, thumb) => { const id = imdbOf(i); return [thumb, i.background, id && `https://images.metahub.space/background/medium/${id}/img`, ...covers(i)]; };
// Shows the first picture that loads. When none does it looks once more a little later, since most of these are short stumbles
const good = new Map(); // which one worked, so the next page starts with it
export function tryPictures(img, list) {
  const l = [...new Set(list.filter(Boolean))], key = l[0]; let n = 0, again = false; const start = good.get(key); if (start && l.includes(start)) { l.splice(l.indexOf(start), 1); l.unshift(start); }
  const next = () => { if (++n < l.length) { img.src = l[n]; return; } if (again || !l.length) return img.remove(); again = true; n = 0; img.style.visibility = 'hidden'; setTimeout(() => { if (img.isConnected) { img.removeAttribute('src'); img.src = l[0]; } }, tryPictures.pause); };
  img.addEventListener('error', next); img.addEventListener('load', () => { if (img.naturalWidth < 20) return next(); img.style.visibility = ''; if (good.size > 2000) good.clear(); good.set(key, l[n]); }); if (l.length) img.src = l[0]; return img;
}
tryPictures.pause = 6000;
export function art(src, alt) {
  const l = [].concat(src || []).filter(Boolean), box = h('div', { class: 'art' }, h('span', { class: 'noart' }, alt));
  if (l.length) box.append(tryPictures(h('img', { alt: '', loading: 'lazy' }), l));
  return box;
}
