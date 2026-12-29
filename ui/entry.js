// Invites: the small box where a friend pastes one, and the list for the person who gives Couchside away.
import { h, call, toast } from './lib.js';
const day = (t, timeZone) => new Date(t).toLocaleDateString('en-US', { timeZone, month: 'long', day: 'numeric', year: 'numeric' });
const pw = (label, first) => h('input', { class: 'field', type: 'password', placeholder: label, 'aria-label': label, autocomplete: 'new-password', ...(first && { 'data-first': '' }) });

export function entrySections(modal, confirmBox) {
  const mine = h('section', { id: 'entry-settings' }), own = h('section', { id: 'owner-settings' }); mine.hidden = own.hidden = true;
  const box = async () => drawMine(await call('entryState')), boss = async s => drawOwner(s || await call('ownerState'));

  // A window with a few fields. work: gets the values, may throw what to say; → true closes it
  function askFor(title, about, fields, label, work) {
    const err = h('p', { class: 'err', role: 'alert' }), b = h('button', { class: 'btn main' }, label);
    const form = h('form', { onsubmit: async e => { e.preventDefault(); b.disabled = true; err.textContent = ''; try { if (await work()) close(); } catch (x) { err.textContent = x.message; } finally { b.disabled = false; } } }, h('h2', {}, title), ...[about].flat().map(t => h('p', { class: 'note' }, t)), ...fields, err, h('div', { class: 'actions' }, b, h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Cancel'))), close = modal(form); return close;
  }
  function restore() {
    const p = pw('Backup password', true), spare = h('input', { type: 'checkbox' });
    askFor('Bring back your signing key', 'For the person who gives Couchside away. Type the password of your invite backup, then choose the file.', [p, h('label', { class: 'check' }, spare, ' My everyday key was stolen or lost: use the spare key')], 'Choose the file', async () => { const s = await call('ownerRestore', p.value, spare.checked); if (!s.here) return false; toast('Your signing key is back'); await boss(s); box(); return true; });
  }
  function drawMine(s) {
    mine.hidden = !s.on && !s.owner; if (!s.on) { mine.hidden = true; return; }
    const text = h('textarea', { class: 'field', rows: '3', placeholder: 'Paste the whole message here', 'aria-label': 'Invite message', spellcheck: 'false' }), err = h('p', { class: 'err', role: 'alert' });
    mine.replaceChildren(h('h2', {}, 'I have an invite'),
      s.code && !s.off ? h('p', { class: 'good' }, `Your invite is saved. It was made on ${day(s.day, 'UTC')}.`) : s.off ? h('p', { class: 'note' }, 'The invite on this PC was switched off. Ask for a new one and paste it here.') : h('p', { class: 'note' }, 'If you got an invite, paste the message here. You can use Couchside without one.'),
      h('form', { onsubmit: async e => { e.preventDefault(); err.textContent = ''; try { drawMine(await call('entryUse', text.value)); toast('Your invite is saved'); } catch (x) { err.textContent = x.message; } } }, text, err, h('div', { class: 'actions' }, h('button', { class: 'btn' }, s.code ? 'Use this invite instead' : 'Save invite'), !s.owner && h('button', { class: 'btn quiet', type: 'button', onclick: restore }, 'I give out the invites'))));
  }
  function drawOwner(s) {
    own.hidden = !s.here; if (!s.here) return; const go = f => async () => { try { const r = await f(); if (r) drawOwner(r); } catch (e) { toast(e.message); } };
    if (s.broken) return own.replaceChildren(h('h2', {}, 'Invites you gave out'), h('p', { class: 'err' }, s.broken), h('div', { class: 'actions' }, h('button', { class: 'btn main', onclick: restore }, 'Bring back my backup')));
    const name = h('input', { class: 'field', placeholder: 'Who is it for?', 'aria-label': 'Who is the invite for', maxlength: '40' });
    const copy = id => go(async () => { await call('ownerCopy', id); toast('Invite copied. Send it to them'); });
    const saveList = async sure => { try { const r = await call('ownerList', sure); drawOwner(r); if (r.saved) toast('List saved. Now upload it to GitHub'); } catch (e) { if (e.message !== 'UNSEEN') return toast(e.message); confirmBox('Couchside can’t read the list that is online', 'A new list made now could switch somebody back on by mistake. It is safer to wait until your internet works.', 'Make it anyway', () => saveList(true)); } };
    own.replaceChildren(...[h('h2', {}, 'Invites you gave out'), h('p', { class: 'note' }, 'Everyone gets an invite of their own, so you can switch one off without touching the others. The signing key and these names never leave this PC.'),
      !s.known && h('div', { class: 'owner-box' }, h('p', {}, 'Other PCs don’t know your key yet. Send the two public keys to Claude, so the next version can recognize your invites. They are safe to share.'), h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: go(async () => { await call('ownerCopyKeys'); toast('Public keys copied'); }) }, 'Copy public keys'))),
      h('form', { class: 'own', onsubmit: async e => { e.preventDefault(); try { const r = await call('ownerAdd', name.value); drawOwner(r); await call('ownerCopy', r.made); toast('Invite made and copied. Send it to them'); } catch (x) { toast(x.message); } } }, name, h('button', { class: 'btn main' }, 'Make an invite')),
      s.people.length ? h('div', { class: 'owner-list' }, s.people.map(p => h('div', { class: p.off ? 'owner-row off' : 'owner-row', 'data-invite': p.name }, h('div', {}, h('b', {}, p.name), h('small', {}, `${p.off ? 'Switched off' : 'On'}, made on ${day(p.at)}`)), !p.off && h('button', { class: 'btn quiet', onclick: copy(p.id) }, 'Copy invite'), h('button', { class: 'btn quiet', onclick: go(() => call('ownerTurn', p.id, !p.off)) }, p.off ? 'Switch on' : 'Switch off')))) : h('p', { class: 'note' }, 'No invites yet.'),
      s.waiting && h('div', { class: 'owner-box' }, h('p', {}, 'Your friends’ PCs don’t know about your last change yet. Save the list, then drop the file on the GitHub page and press Commit changes.'), h('div', { class: 'actions' }, h('button', { class: 'btn main', onclick: () => saveList(false) }, 'Save the list'), h('button', { class: 'btn', onclick: () => call('ownerUpload') }, 'Open the GitHub page'))),
      h('p', { class: 'note' }, s.backed ? `Last backup on ${day(s.backed)}. Make a new one after you add people, and keep it somewhere other than this PC.` : 'There is no backup yet.'),
      h('div', { class: 'actions' }, h('button', { class: 'btn quiet', onclick: () => { const p = pw('New password, 12 characters or more', true), q = pw('The same password again'); askFor('Back up your invites', 'This file and its password together can make invites, so keep both safe. Nobody can bring back a lost password. Keep your very first backup too: only that one holds the spare key.', [p, q], 'Save the backup', async () => { if (p.value !== q.value) throw new Error('The two passwords are not the same.'); const r = await call('ownerBackup', p.value); drawOwner(r); return true; }); } }, 'Back up the invites'), !s.waiting && h('button', { class: 'btn quiet', onclick: () => saveList(false) }, 'Save the list again'))].filter(Boolean));
  }
  box().catch(() => mine.remove()); boss().catch(() => own.remove()); return [mine, own];
}
