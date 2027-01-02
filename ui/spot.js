// Pressing something in Settings redraws part of the page. The button that was pressed is then a new one, so the highlight is put back on it, and a controller or the keyboard goes on from there.
const CAN = 'button:not([disabled]),input:not([type=hidden]),select,textarea,a[href]', says = el => el.getAttribute('aria-label') || el.placeholder || el.textContent.trim();
const headed = s => s.id || s.querySelector('h2')?.textContent || '', seen = (box, all) => [...box.querySelectorAll(CAN)].filter(x => all || x.offsetParent);
let last = null;
function remember(el, wrap) {
  const part = el.closest('section') || wrap, group = el.closest('.choices,[role=group]');
  last = { el, part: part === wrap ? null : headed(part), group: group && part.contains(group) ? group.id || group.getAttribute('aria-label') || '' : null, text: says(el), same: seen(part).filter(x => says(x) === says(el)).indexOf(el), n: seen(part).indexOf(el) };
}
function find(wrap) {
  const part = last.part === null ? wrap : [...wrap.querySelectorAll('section')].find(s => headed(s) === last.part); if (!part) return null;
  const group = last.group && [...part.querySelectorAll('.choices,[role=group]')].find(g => (g.id || g.getAttribute('aria-label')) === last.group), l = seen(part);
  return group && seen(group).find(x => says(x) === last.text) || l.filter(x => says(x) === last.text)[Math.max(0, last.same)] || l.find(x => says(x) === last.text) || l[Math.min(Math.max(0, last.n), l.length - 1)] || null;
}
export function back(wrap) {
  if (!last || last.el.isConnected || !wrap.isConnected) return;
  const now = document.activeElement; if (now && now !== document.body && now.isConnected && !now.closest('.modal')) return;
  if (document.querySelector('.modal')) { clearTimeout(back.t); back.t = setTimeout(() => back(wrap), 150); return; } // a question is open: when it closes
  const el = find(wrap); if (!el) return; el.focus({ preventScroll: true }); last.el = el; const b = el.getBoundingClientRect(); if (b.top < 90 || b.bottom > innerHeight - 20) el.scrollIntoView({ block: 'center' });
}
export function keepSpot(wrap) {
  wrap.addEventListener('focusin', e => remember(e.target, wrap)); new MutationObserver(() => back(wrap)).observe(wrap, { childList: true, subtree: true });
}
