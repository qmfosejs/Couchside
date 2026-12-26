// Walks someone through bringing in their YouTube history from Firefox, one small step at a time. It moves on by itself where it can.
import { h, icon, call, toast } from './lib.js';
const wait = t => h('div', { class: 'wait' }, h('div', { class: 'spin small' }), h('p', {}, t)), done = t => h('p', { class: 'good' }, icon('check'), t);
export async function firefoxGuide({ modal, listeners, name, start, at }) {
  let s = await call('firefoxState'), timer = null, step = null, over = false; const box = h('div', { class: 'ff-guide' }), close = modal(box);
  const oldDone = listeners['pair-done'], oldAccount = listeners['yt-account'], gone = new MutationObserver(() => { if (!box.isConnected) stop(); });
  const stop = () => { if (over) return; over = true; clearInterval(timer); gone.disconnect(); listeners['pair-done'] = oldDone; listeners['yt-account'] = oldAccount; if (step === 'connect') call('phonePairingStop'); };
  gone.observe(document.body, { childList: true });
  const poll = (fn, ms = 2000) => { clearInterval(timer); timer = setInterval(async () => { try { s = await call('firefoxState'); if (!over) fn(); } catch { /* look again */ } }, ms); };
  const ORDER = ['firefox', 'youtube', 'addon', 'connect', 'choose', 'end'];
  const draw = (id, title, body, list, buttons, status) => {
    if (step === 'connect' && id !== 'connect' && !s.connected) call('phonePairingStop'); step = id; clearInterval(timer);
    box.replaceChildren(h('p', { class: 'note' }, id === 'end' ? 'Done' : `Step ${ORDER.indexOf(id) + 1} of 5`), h('h2', {}, title), h('p', {}, body), list && h('ol', { class: 'steps' }, list.map(x => h('li', {}, h('p', {}, x)))), status || '', h('div', { class: 'actions' }, buttons.filter(Boolean).map((b, i) => h('button', { class: `btn ${i ? '' : 'main'}`, ...(i === 0 && { 'data-first': '' }), onclick: async () => { try { await b.act(); } catch (e) { toast(e.message); } } }, b.label)), id !== 'end' && h('button', { class: 'btn quiet', onclick: () => close() }, 'Do this later')));
    box.querySelector('[data-first]')?.focus();
  };
  const openIn = async (what, fallback) => { if (!await call('firefoxOpen', what)) fallback ? await call('openExternal', fallback) : toast('Couchside could not open Firefox. Open it yourself, then follow the steps.'); };
  const go = {
    firefox: () => { draw('firefox', 'First, you need Firefox', 'YouTube does not let apps see your history, so a small add-on for the free Firefox browser brings it over.', ['Press the button to open Firefox’s download page.', 'Download it, open the file, and follow what it says.', 'Come back here. This moves on by itself.'], [{ label: 'Get Firefox', act: () => call('openExternal', 'https://www.firefox.com/') }], wait('Looking for Firefox on this PC.')); poll(() => s.installed && go.youtube()); },
    youtube: () => draw('youtube', 'Sign in to YouTube in Firefox', 'Use the YouTube account whose history you want in Couchside.', ['Press the button. YouTube opens in Firefox.', 'If it says “Sign in” at the top, press it and sign in.', 'Come back here and press Next.'], [{ label: 'Open YouTube in Firefox', act: () => openIn('youtube', 'https://www.youtube.com/') }, { label: 'Next', act: () => go.addon() }]),
    addon: () => s.signed ? draw('addon', 'Add Couchside to Firefox', 'It sees only the history of the YouTube accounts you choose, and sends it only to this PC.', ['Press the button. Firefox asks if you want to add Couchside for YouTube.', 'Press Add. The note about browsing activity means your YouTube history, and it goes only to this PC.', 'A page called Couchside for YouTube opens. Come back here and press Next.'], [{ label: 'Add to Firefox', act: () => openIn('addon') }, { label: 'Next', act: () => go.connect() }])
      : draw('addon', 'Add Couchside to Firefox', 'This is an early version of the add-on. Firefox removes it each time you close Firefox, so you would do this step again.', ['Press “Save the file”. It goes in your Downloads folder.', 'In Firefox, type about:debugging in the address bar and press Enter.', 'Press “This Firefox”, then “Load Temporary Add-on”.', 'Choose Couchside-for-Firefox in Downloads. A page called Couchside for YouTube opens.'], [{ label: 'Save the file', act: async () => { await call('firefoxFile'); toast('Saved to your Downloads folder'); } }, { label: 'Next', act: () => go.connect() }]),
    connect: async () => {
      if (s.connected) return go.choose(); await call('browserPairing'); let at = Date.now();
      draw('connect', 'Connect the two', 'Couchside is listening for Firefox now. Leave this open.', ['If Windows asks about the firewall, choose Allow.', 'In Firefox, on the Couchside for YouTube page, press Connect. If Firefox asks for permission, choose Allow.', 'A number shows here and in Firefox. If they match, press “Yes, they match”.'], [{ label: 'Go back a step', act: () => go.addon() }], wait('Waiting for Firefox.'));
      poll(() => { if (s.connected) return go.choose(); if (Date.now() - at > 150e3 && !document.querySelector('.modal .digits')) { at = Date.now(); call('browserPairing'); } });
    },
    choose: () => { draw('choose', 'Choose your account', 'Firefox now lists the YouTube accounts signed in there.', [`Next to your own account, choose “${name}’s profile”.`, 'If other people here use this PC, each account goes to its own person. An account set to “Don’t read” is left alone.', 'Come back here. This finishes by itself.'], [{ label: 'Close', act: () => close() }], wait('Waiting for your history. It can take a minute.')); poll(() => s.history && go.end()); },
    end: () => { draw('end', 'Your YouTube history is here', 'Videos you started anywhere now show under Continue watching on YouTube. It stays up to date while Firefox and Couchside are both open.', null, [{ label: 'Finish', act: () => close() }], done(start.on ? 'Firefox starts with Couchside.' : 'All connected.')); if (!start.on && s.signed) box.querySelector('.actions').append(h('button', { class: 'btn', onclick: async e => { await start.set(true); e.target.replaceWith(done('Firefox will start with Couchside.')); } }, 'Start Firefox with Couchside')); },
  };
  listeners['pair-done'] = () => { }; listeners['yt-account'] = n => { oldAccount?.(n); };
  at && !s.connected ? go[at]() : s.history && s.connected ? go.end() : s.connected ? go.choose() : s.installed ? go.youtube() : go.firefox();
}
