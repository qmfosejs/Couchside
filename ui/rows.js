// Rows on a page, in the order this profile wants them.
import { h, icon, call } from './lib.js';
import { onAction } from './input.js';
export function board(page, me) {
  const lay = me.rows?.[page] || {}, order = lay.order || [], off = new Set(lay.off || []), known = new Map(), el = h('div', { class: 'board' });
  const rank = (id, def) => { const i = order.indexOf(id); return i < 0 ? 1000 + def : i; };
  return { el, known, off,
    // make() builds the row; it is not called for a row that is turned off
    add(id, label, def, make, extra) {
      if (known.has(id)) return null; const r = rank(id, def); known.set(id, { id, label, rank: r, ...extra }); if (off.has(id)) return null;
      const x = make(); x.dataset.row = id; x.rowRank = r; el.insertBefore(x, [...el.children].find(c => c.rowRank > r) || null); el.classList.toggle('clear', !el.firstChild.matches('.couch,.hero-slot')); return x;
    } };
}
// The list where rows are moved, hidden and added
export function arrange({ page, name, b, me, modal, addRow, editRow, deleteRow, saved, done }) {
  let list = [...b.known.values()].sort((x, y) => x.rank - y.rank), off = new Set(b.off), changed = false; const box = h('div', { class: 'arrange', role: 'list' });
  const keep = async () => { changed = true; saved(await call('updateProfile', me.id, { rows: { page, order: list.map(x => x.id), off: [...off] } })); };
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; draw(list[j].id, d < 0 ? 'up' : 'down'); keep(); };
  let held = null;
  function draw(focus, what) {
    box.replaceChildren(...list.map((x, i) => {
      const on = !off.has(x.id), line = h('div', { class: `arrange-row${on ? '' : ' off'}`, role: 'listitem', draggable: 'true', 'data-id': x.id, ondragstart: e => { held = x.id; e.dataTransfer.effectAllowed = 'move'; }, ondragover: e => { e.preventDefault(); if (!held || held === x.id) return; const a = list.findIndex(y => y.id === held), [it] = list.splice(a, 1); list.splice(i, 0, it); draw(); }, ondragend: () => { held = null; keep(); } },
        h('span', { class: 'grip', 'aria-hidden': 'true' }), h('b', {}, x.label), x.custom && h('button', { class: 'btn quiet small', onclick: () => { close(true); editRow(x.custom); } }, 'Edit'), x.custom ? h('button', { class: 'btn quiet small', onclick: async () => { await deleteRow(x.custom); b.known.delete(x.id); list = list.filter(y => y !== x); changed = true; draw(); keep(); } }, 'Delete') : h('button', { class: 'btn quiet small', 'data-act': 'show', onclick: () => { on ? off.add(x.id) : off.delete(x.id); draw(x.id, 'show'); keep(); } }, on ? 'Hide' : 'Show'),
        h('button', { class: 'icon', 'data-act': 'up', 'aria-label': `Move ${x.label} up`, disabled: i === 0, onclick: () => move(i, -1) }, icon('up2')), h('button', { class: 'icon', 'data-act': 'down', 'aria-label': `Move ${x.label} down`, disabled: i === list.length - 1, onclick: () => move(i, 1) }, icon('down2')));
      return line;
    }));
    if (focus) { const r = box.querySelector(`[data-id="${CSS.escape(focus)}"]`), t = r?.querySelector(`[data-act=${what}]:not(:disabled)`) || r?.querySelector('button:not(:disabled)'); t?.focus(); r?.scrollIntoView({ block: 'nearest' }); }
  }
  draw();
  const shut = modal(h('h2', {}, `Rows on ${name}`), h('p', { class: 'note' }, 'Drag a row, or use the arrows. Hidden rows stay in this list so you can bring them back.'), box, h('div', { class: 'actions' }, h('button', { class: 'btn main', 'data-first': '', onclick: () => close() }, 'Done'), h('button', { class: 'btn', onclick: () => { close(true); addRow(); } }, icon('plus'), 'Add a row'), h('button', { class: 'btn quiet', onclick: async () => { saved(await call('updateProfile', me.id, { rows: { page, order: [], off: [] } })); changed = true; close(); } }, 'Put everything back')));
  const out = onAction(a => { if (a === 'back') { close(); return true; } return false; });
  function close(quiet) { out(); shut(); if (!quiet && changed) done(); }
}
