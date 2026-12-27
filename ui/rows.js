// Rows on a page, in the order this profile wants them.
import { h, icon, call } from './lib.js';
import { onAction } from './input.js';
export function board(page, me) {
  const lay = me.rows?.[page] || {}, order = lay.order || [], on = new Set(lay.on || []), off = new Set(lay.off || []), known = new Map(), el = h('div', { class: 'board' }), all = localStorage.getItem('all-rows') === '1'; // all: for tests
  const rank = (id, def) => { const i = order.indexOf(id); return i < 0 ? 1000 + def : i; };
  return { el, known, off,
    // make() builds the row; it is not called for a row that is turned off. extra.opt: a row that starts turned off
    add(id, label, def, make, extra) { if (extra?.opt && !on.has(id) && !all) off.add(id);
      if (known.has(id)) return null; const r = rank(id, def); known.set(id, { id, label, rank: r, ...extra }); if (off.has(id)) return null;
      if (!make) return null; const x = make(); x.dataset.row = id; x.rowRank = r; el.insertBefore(x, [...el.children].find(c => c.rowRank > r) || null); el.classList.toggle('clear', !el.firstChild.matches('.couch,.hero-slot')); return x;
    } };
}
// The list where rows are moved, hidden and added
export function arrange({ page, name, b, me, modal, addRow, editRow, deleteRow, saved, done }) {
  let list = [...b.known.values()].sort((x, y) => x.rank - y.rank), off = new Set(b.off), changed = false; const box = h('div', { class: 'arrange', role: 'list' });
  const keep = async () => { changed = true; saved(await call('updateProfile', me.id, { rows: { page, order: list.map(x => x.id), off: list.filter(x => off.has(x.id) && !x.opt).map(x => x.id), on: list.filter(x => x.opt && !off.has(x.id)).map(x => x.id) } })); };
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; draw(list[j].id, d < 0 ? 'up' : 'down'); keep(); };
  // A row being dragged. Near the top or bottom of the list, or past it, the list scrolls by itself, faster the closer to the edge
  function carry(line, y) {
    let run = true, moved = false; const from = y, place = () => { const next = [...box.children].find(r => { const b = r.getBoundingClientRect(); return r !== line && b.top + b.height / 2 > y; }) || null; if (line.nextElementSibling !== next) box.insertBefore(line, next); };
    const over = e => { y = e.clientY; if (!moved && Math.abs(y - from) < 6) return; if (!moved) { moved = true; line.classList.add('held'); requestAnimationFrame(t => { was = t; step(t); }); } place(); }, EV = { pointermove: over, pointerup: () => end(), pointercancel: () => end(), blur: () => end() };
    const wheel = () => moved && place(), end = () => { if (!run) return; run = false; for (const [k, v] of Object.entries(EV)) removeEventListener(k, v); box.removeEventListener('scroll', wheel); line.classList.remove('held'); if (!moved || !box.isConnected) return; const at = [...box.children].map(r => r.dataset.id); list.sort((p, q) => at.indexOf(p.id) - at.indexOf(q.id)); draw(); keep(); };
    for (const [k, v] of Object.entries(EV)) addEventListener(k, v); box.addEventListener('scroll', wheel); let was = 0;
    const step = t => { if (!run || !box.isConnected) return end(); const b = box.getBoundingClientRect(), EDGE = Math.min(90, b.height / 4), up = b.top + EDGE - y, down = y - (b.bottom - EDGE), d = up > 0 ? -up : down > 0 ? down : 0, top = box.scrollTop; if (d) { box.scrollTop += Math.sign(d) * Math.ceil(Math.min(1.3, Math.abs(d) / EDGE) * 900 * Math.min(50, t - was) / 1000); if (box.scrollTop !== top) place(); } was = t; requestAnimationFrame(step); };
  }
  function draw(focus, what) {
    box.replaceChildren(...list.map((x, i) => {
      const on = !off.has(x.id), line = h('div', { class: `arrange-row${on ? '' : ' off'}`, role: 'listitem', 'data-id': x.id, onpointerdown: e => { if (e.button || e.target.closest('button')) return; e.preventDefault(); carry(e.currentTarget, e.clientY); } },
        h('span', { class: 'grip', 'aria-hidden': 'true' }), h('b', {}, x.label), x.custom && h('button', { class: 'btn quiet small', onclick: () => { close(true); editRow(x.custom); } }, 'Edit'), x.custom ? h('button', { class: 'btn quiet small', onclick: async () => { await deleteRow(x.custom); b.known.delete(x.id); list = list.filter(y => y !== x); changed = true; draw(); keep(); } }, 'Delete') : h('button', { class: 'btn quiet small', 'data-act': 'show', onclick: () => { on ? off.add(x.id) : off.delete(x.id); draw(x.id, 'show'); keep(); } }, on ? 'Hide' : 'Show'),
        h('button', { class: 'icon', 'data-act': 'up', 'aria-label': `Move ${x.label} up`, disabled: i === 0, onclick: () => move(i, -1) }, icon('up2')), h('button', { class: 'icon', 'data-act': 'down', 'aria-label': `Move ${x.label} down`, disabled: i === list.length - 1, onclick: () => move(i, 1) }, icon('down2')));
      return line;
    }));
    if (focus) { const r = box.querySelector(`[data-id="${CSS.escape(focus)}"]`), t = r?.querySelector(`[data-act=${what}]:not(:disabled)`) || r?.querySelector('button:not(:disabled)'); t?.focus(); r?.scrollIntoView({ block: 'nearest' }); }
  }
  draw();
  const shut = modal(h('h2', {}, `Rows on ${name}`), h('p', { class: 'note' }, 'Drag a row, or use the arrows. The rows from your add-ons start hidden. Press Show on any you want.'), box, h('div', { class: 'actions' }, h('button', { class: 'btn main', 'data-first': '', onclick: () => close() }, 'Done'), h('button', { class: 'btn', onclick: () => { close(true); addRow(); } }, icon('plus'), 'Add a row'), h('button', { class: 'btn quiet', onclick: async () => { saved(await call('updateProfile', me.id, { rows: { page, order: [], off: [], on: [] } })); changed = true; close(); } }, 'Start over'), me.rowsOld?.[page] && h('button', { class: 'btn quiet', onclick: async () => { const old = me.rowsOld[page], gone = new Set(old.off || []); saved(await call('updateProfile', me.id, { rows: { page, order: old.order || [], off: old.off || [], on: list.filter(x => x.opt && !gone.has(x.id)).map(x => x.id) } })); changed = true; close(); } }, 'Bring back my old rows')));
  const out = onAction(a => { if (a === 'back') { close(); return true; } return false; });
  function close(quiet) { out(); shut(); if (!quiet && changed) done(); }
}
