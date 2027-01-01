// First-time setup, one small step per screen, for people who are not used to computers.
import { h, icon, call, addAddon } from './lib.js';

// How Couchside chooses between copies of the same title
export const AIMS = [['fast', 'Fastest', 'Starts soonest, in up to 1080p. Good for slower internet.'], ['balanced', 'Balanced', 'Up to 4K, in copies that look great and still start quickly.'], ['best', 'Highest quality', 'Blu-ray copies first, with the picture and sound of the disc. They can be 50 to 100 GB and take longer to start.']];
export const aimSays = r => r?.ok ? `Your internet does about ${Math.round(r.mbps)} Mbps. Recommended: ${AIMS.find(x => x[0] === r.aim)[1]}.` : 'The test could not reach the internet. Balanced suits most homes.';

// Taken from Stremio's own public list, so the address is always the current one
export async function addKitsu() {
  if ((await call('addons')).addons.some(a => /anime ?kitsu/i.test(a.name))) return false; const a = (await call('addonDirectory')).find(x => /anime ?kitsu/i.test(x.name) && !x.setup); if (!a) throw new Error('Anime Kitsu is not in Stremio’s list right now. Try again later in Settings.');
  await addAddon(a.url); return true;
}

export function walkthrough({ root, onBack, create, profile, done, bySelf, restore, stremio, youtube, canLeave, phone, guide, offer }) {
  let trail = [], timer = null, alive = true, chosen = null; // channels followed so far
  // Problem reports are a question for each PC, asked here once. Whoever skips setup finds it in Settings
  let ask = false, picked = false; if (!phone) call('reportsState').then(r => { ask = r.on === null && !r.own; }, () => { });
  const off = onBack(() => { if (trail.length > 1) back(); return true; });
  const stop = () => { alive = false; clearInterval(timer); off(); };
  const watch = (fn, ms = 2500) => { clearInterval(timer); let busy = false; timer = setInterval(async () => { if (busy) return; busy = true; try { await fn(); } catch { /* look again */ } busy = false; }, ms); };
  const PARTS = ['Your name', 'Stremio', 'Add-ons', 'YouTube', 'All done'];
  const back = () => { trail.pop(); show(trail.pop()); };

  function show(s) {
    if (!alive) return; if (s === 'history' && !offer()) s = 'done'; if (s === 'done' && !picked) s = 'quality'; if (s === 'done' && ask) s = 'reports'; clearInterval(timer); trail.push(s); const v = screens[s]();
    const err = h('p', { class: 'err', role: 'alert' });
    const press = (b, fn) => async e => { e?.preventDefault?.(); b.disabled = true; err.textContent = ''; try { await fn(); } catch (x) { err.textContent = x.message; } finally { b.disabled = false; } };
    const button = ({ label, act, quiet }, first) => { const b = h('button', { class: `btn ${quiet ? 'quiet' : first ? 'main' : ''}`, type: 'button', ...(first && !v.field && { 'data-first': '' }) }, label); b.onclick = press(b, act); return b; };
    const box = h('div', { class: 'guide-box' },
      v.part >= 0 && h('div', { class: 'parts', role: 'img', 'aria-label': `Part ${v.part + 1} of ${PARTS.length}: ${PARTS[v.part]}` }, PARTS.map((p, i) => h('span', { class: i < v.part ? 'was' : i === v.part ? 'now' : '' }, i < v.part ? icon('check') : null, p))),
      h('h1', {}, v.title), v.text && h('p', { class: 'say' }, v.text),
      v.list && h('ol', { class: 'do' }, v.list.map(x => h('li', {}, x))), v.body);
    if (v.fields) {
      const go = h('button', { class: 'btn main' }, v.submit), form = h('form', { class: 'ask' }, v.fields, go); form.onsubmit = press(go, v.onSubmit); box.append(form);
    }
    box.append(...[v.status, err].filter(Boolean));
    if (v.buttons) box.append(h('div', { class: 'picks' }, v.buttons.filter(Boolean).map((b, i) => button(b, i === 0 && !v.fields))));
    const foot = h('div', { class: 'guide-foot' }, trail.length > 1 ? h('button', { class: 'btn quiet', onclick: back }, icon('back'), 'Go back') : canLeave ? h('button', { class: 'btn quiet', onclick: () => { stop(); done(); } }, icon('x'), 'Close') : h('span'), v.skip && h('div', {}, h('span', { class: 'note' }, 'Stuck? You can do this part later in Settings.'), h('button', { class: 'btn', onclick: () => show(v.skip) }, 'Skip this part')));
    root.replaceChildren(h('div', { class: 'welcome' }, box, foot));
    (root.querySelector('.ask input') || root.querySelector('[data-first]') || root.querySelector('.btn'))?.focus(); v.after?.(err);
  }
  const waiting = text => h('div', { class: 'wait' }, h('div', { class: 'spin small' }), h('p', {}, text));
  const good = text => h('p', { class: 'good' }, icon('check'), text);
  const field = (label, props) => h('label', {}, h('span', {}, label), h('input', { class: 'field', autocomplete: 'off', spellcheck: 'false', ...props }));

  const screens = {
    hello: () => ({ part: -1, title: 'Welcome to Couchside', text: phone ? 'Your shows, movies and YouTube, all in one place. If Couchside is on your PC, the phone can copy everything from it, accounts included.' : 'Your shows, movies and YouTube, all in one place. Let’s set it up together, one small step at a time. It takes about 10 minutes, and nothing you press here can break your computer.',
      buttons: [phone && { label: 'I use Couchside on a PC', act: () => show('pc') }, { label: phone ? 'Start fresh on this phone' : 'Let’s start', act: () => show('name') }, restore && { label: 'I have a backup', act: async () => restore() }, !phone && { label: 'I’ll set it up myself', quiet: true, act: () => { stop(); bySelf(); } }] }),
    pc: () => ({ part: -1, title: 'Bring it over from your PC', text: 'Everything you set up there comes across: people, lists, accounts and what you were watching. This phone becomes its remote too.', body: phone.connect(async () => { stop(); if (!await phone.after()) { alive = true; show('name'); } }) }),
    name: () => { const f = field('Your first name', { maxlength: '24' }), i = f.querySelector('input'); return { part: 0, title: 'What’s your name?', text: 'Everyone in your home can have their own page. This one is yours.', fields: [f], submit: 'Next', onSubmit: async () => { if (!i.value.trim()) throw new Error('Type your first name in the box, then press Next.'); await create(i.value); trail = []; show(await stremio() ? 'youtube' : 'stremio'); } }; },

    stremio: () => ({ part: 1, title: 'Do you have a Stremio account?', text: 'Stremio is a free service. Couchside uses it to know what you can watch.', skip: 'youtube',
      buttons: [{ label: 'No, or I’m not sure', act: () => show('stremioNew') }, { label: 'Yes, I have one', act: () => show('stremioOld') }] }),
    stremioNew: () => ({ part: 1, title: 'Make a free Stremio account', text: phone ? 'When you press the button, Stremio opens in your web browser.' : 'When you press the button, a new window opens.', skip: phone ? 'youtube' : 'program',
      list: ['In the new window, choose to sign up with your email.', 'Type your email, then make up a password. Write the password down on paper.', 'Tick the box to agree to the terms if you’re happy with them, then finish signing up.', phone ? 'Come back here and sign in with the same email and password.' : 'The window closes by itself when it worked.'],
      buttons: [{ label: 'Open the window', act: async () => { if (phone) { await call('openExternal', 'https://www.stremio.com/register'); return show('stremioOld'); } if (await call('stremioWebLogin')) return show('program'); throw new Error('The window closed before the account was ready. Press the button to try again.'); } }, { label: 'I already have an account', quiet: true, act: () => show('stremioOld') }] }),
    stremioOld: () => { const a = field('Your Stremio email', { type: 'email' }), b = field('Your Stremio password', { type: 'password' }); return { part: 1, title: 'Sign in to Stremio', text: 'Type the same email and password you use for Stremio. Your password goes only to Stremio.', skip: phone ? 'youtube' : 'program', fields: [a, b], submit: 'Sign in',
      onSubmit: async () => { const e = a.querySelector('input').value.trim(), p = b.querySelector('input').value; if (!e || !p) throw new Error('Fill in both boxes, then press Sign in.'); await call('stremioLogin', e, p); show(phone ? 'youtube' : 'program'); },
      buttons: [!phone && { label: 'I sign in with Facebook, Apple or Google', quiet: true, act: async () => { if (await call('stremioWebLogin')) show(phone ? 'youtube' : 'program'); } }] }; },
    program: () => { const status = h('div', {}, waiting('Looking for Stremio on this computer.')); return { part: 1, title: 'Put Stremio on this computer', text: 'Couchside uses the Stremio program quietly in the background to play some videos.', skip: 'torbox', status,
      list: ['Press the button below. Your web browser opens on Stremio’s download page.', 'Choose the Windows download and wait for it to finish.', 'Open the file you downloaded and follow what it says. If Windows asks for permission, check it says Stremio, then press Yes.', 'Open Stremio once, then come back here.'],
      buttons: [{ label: 'Open the download page', act: () => call('openExternal', 'https://www.stremio.com/downloads') }, { label: 'Next', act: () => show('torbox') }],
      after: () => { const look = async () => { if (await call('stremioReady') && alive) { clearInterval(timer); status.replaceChildren(good('Found it. Stremio is ready. Press Next.')); const n = [...root.querySelectorAll('.picks .btn')]; n[0]?.remove(); n[1]?.classList.add('main'); n[1]?.focus(); } }; watch(look); look().catch(() => { }); } }; },

    torbox: () => ({ part: 2, title: 'Do you want to use TorBox?', text: 'TorBox is a paid service that gets videos ready so they start fast. Couchside also works without it. Only use it for things you have the right to watch.', skip: 'anime',
      buttons: [{ label: 'Yes, but I need an account', act: () => show('torboxNew') }, { label: 'Yes, I have an account', act: () => show('torboxKey') }, { label: 'No thanks', quiet: true, act: () => show('anime') }] }),
    torboxNew: () => ({ part: 2, title: 'Make a TorBox account', text: 'When you press the button, TorBox opens in your web browser.', skip: 'anime',
      list: ['Choose Sign Up at the bottom of the page.', 'Type your email and make up a password, then press Continue. Write the password down on paper.', 'Pick a plan. Essential is enough for most people. The free plan is only for trying it.', 'Come back here and press Next.'],
      buttons: [{ label: 'Open TorBox', act: () => call('openExternal', 'https://torbox.app/login') }, { label: 'Next', act: () => show('torboxKey') }] }),
    torboxKey: () => ({ part: 2, title: 'Copy your TorBox key', text: 'The key lets Stremio use your TorBox account. It works like a password, so do not send it to anyone.', skip: 'anime',
      list: ['Press the button below. Your TorBox settings open.', 'Scroll down to API Key.', 'Press Copy API Key.', 'Come back here and press Next.'],
      buttons: [{ label: 'Open TorBox settings', act: () => call('openExternal', 'https://torbox.app/settings?section=account') }, { label: 'Next', act: () => show('comet') }] }),
    comet: () => { let was = null; const look = () => call('addons').then(r => r.addons); return { part: 2, title: 'Connect TorBox to Stremio', text: 'A free add-on called Comet connects the two. Comet is made by other people, not by Couchside.', skip: 'anime',
      list: ['Open Stremio and check that you are signed in.', 'Press the button below. Comet’s setup page opens.', 'Where it asks for a debrid service, choose TorBox, then paste your key.', 'Leave the rest as it is. Press Install, let it open Stremio, and press Install there too.', 'Come back here and press “I installed it”.'],
      after: () => { look().then(l => { was = new Set(l.map(x => x.url)); }, () => { }); },
      buttons: [{ label: 'Open Comet’s setup page', act: () => call('openExternal', 'https://comet.elfhosted.com/configure') },
        { label: 'I installed it', act: async () => { await call('stremioSync').catch(() => { throw new Error('Couchside is not connected to Stremio yet. Press “Paste the link instead”, or go back and sign in.'); }); const l = await look(); if (l.some(x => /comet|torbox/i.test(x.name) || was && !was.has(x.url))) return show('anime'); throw new Error('It is not in your Stremio account yet. Check that Stremio is signed in with the same account, or press “Paste the link instead”.'); } },
        { label: 'Paste the link instead', quiet: true, act: () => show('cometLink') }] }; },
    cometLink: () => { const f = field('The install link', { placeholder: 'https://' }), i = f.querySelector('input'); return { part: 2, title: 'Paste the link', text: 'On Comet’s page, copy the install link instead of pressing Install. The link holds your key, so do not send it to anyone.', skip: 'anime', fields: [f], submit: 'Add it',
      onSubmit: async () => { if (!i.value.trim()) throw new Error('Paste the link in the box first.'); await addAddon(i.value.trim()); i.value = ''; show('anime'); } }; },
    anime: () => ({ part: 2, title: 'Do you like anime?', text: 'A free add-on called Anime Kitsu adds rows and pages full of anime. It is made by other people, not by Couchside.', skip: 'youtube',
      buttons: [{ label: 'Yes, add Anime Kitsu', act: async () => { await addKitsu(); show('youtube'); } }, { label: 'No thanks', act: () => show('youtube') }] }),

    youtube: () => ({ part: 3, title: 'How would you like YouTube?', text: 'The easy way takes a minute: just pick channels you like. Using your own account shows your subscriptions too, but it takes about 10 minutes and has more steps.', skip: 'history',
      buttons: [{ label: 'The easy way: pick channels', act: () => show('channels') }, !phone && { label: 'Use my YouTube account', act: async () => { await youtube.load(); show(youtube.state().hasClient ? 'enable' : 'key'); } }] }),
    channels: () => {
      chosen ||= new Set(youtube.follows().map(f => f.id)); const out = h('div', { class: 'chans' }), f = field('Type a channel or something you like', { type: 'search', placeholder: 'Cooking, fishing, news' }), i = f.querySelector('input'), status = h('div');
      const count = () => { status.replaceChildren(chosen.size ? good(chosen.size === 1 ? 'You follow 1 channel. Add more, or press Next.' : `You follow ${chosen.size} channels. Add more, or press Next.`) : ''); root.querySelector('.picks .btn')?.classList.toggle('main', chosen.size > 0); };
      return { part: 3, title: 'Pick channels you like', text: 'New videos from them show up on your home page.', skip: 'history', fields: [f], submit: 'Search', status,
        onSubmit: async () => { if (!i.value.trim()) throw new Error('Type something in the box first, then press Search.'); out.replaceChildren(waiting('Searching.')); let vs; try { vs = await call('youtubeSearch', i.value); } catch (e) { out.replaceChildren(); throw e; }
          const seen = new Map(); for (const v of vs) if (v.channelId && !seen.has(v.channelId)) seen.set(v.channelId, v); if (!seen.size) { out.replaceChildren(); throw new Error('Nothing found. Check the spelling, or try another word.'); }
          out.replaceChildren(...[...seen.values()].slice(0, 4).map(v => { const b = h('button', { class: 'btn', type: 'button' }), draw = () => { const on = chosen.has(v.channelId); b.textContent = on ? 'Following' : 'Follow'; b.classList.toggle('picked', on); b.setAttribute('aria-label', `${b.textContent} ${v.channel}`); };
            b.onclick = async () => { const on = await call('follow', { id: v.channelId, name: v.channel }); on ? chosen.add(v.channelId) : chosen.delete(v.channelId); draw(); count(); }; draw(); return h('div', {}, h('img', { src: v.thumb, alt: '' }), h('div', {}, h('b', {}, v.channel), h('small', {}, v.title)), b); })); },
        buttons: [{ label: 'Next', act: () => show('history') }], after: () => { root.querySelector('.ask').after(out); count(); } };
    },
    key: () => { const status = h('div', {}, waiting('Waiting for the file. Couchside checks your Downloads folder for it.')); return { part: 3, title: 'Get your key from Google', text: 'Google wants each person to have their own free key. Your web browser will open. If it asks, sign in with the Google account you use for YouTube.', skip: 'history', status,
      list: ['Press the button below to open Google’s page.', 'Choose to make a new project. Any name is fine.', 'Leave “Desktop app” chosen, and turn off the AI agent option.', 'Press Continue, then press Download JSON.', 'Come back here. This page moves on by itself.'],
      buttons: [{ label: 'Open Google', act: () => call('googlePage', 'client') }, { label: 'Find the file myself', quiet: true, act: async () => { if (await call('youtubeClientFile')) { await youtube.load(); show('enable'); } } }],
      after: () => { const since = Date.now() - 15 * 60e3; watch(async () => { if (await call('findClientFile', since) && alive) { clearInterval(timer); status.replaceChildren(good('Got it.')); await youtube.load(); setTimeout(() => show('enable'), 900); } }); } }; },
    enable: () => ({ part: 3, title: 'Switch on YouTube', text: 'One button to press on Google’s page.', skip: 'history', list: ['Press the button below to open the page.', 'Press the blue Enable button and wait until the page changes.', 'Come back here and press Next.'],
      buttons: [{ label: 'Open the page', act: () => call('googlePage', 'api') }, { label: 'Next', act: () => show('approve') }] }),
    approve: () => { const status = h('div'); return { part: 3, title: 'Let Couchside see your YouTube', text: 'This only lets Couchside look at your subscriptions and playlists. It cannot post or change anything.', skip: 'history', status, list: ['Press the button below. Your web browser opens.', 'Pick the same Google account as before.', 'Press Continue or Allow.', 'Come back here when the page says you’re connected.'],
      buttons: [{ label: 'Connect YouTube', act: async () => { status.replaceChildren(waiting('Waiting for you to finish in your web browser.')); let ok; try { ok = await call('youtubeConnect'); } finally { status.replaceChildren(); } if (!ok) throw new Error('That did not finish. Press the button to try again.'); await youtube.load(); const p = youtube.state().problem; if (p?.code === 'api-off') return show('late'); if (p) throw new Error(p.message); show('history'); } }] }; },
    late: () => ({ part: 3, title: 'Almost there', text: 'Google has not switched on YouTube yet. Open the page, press the blue Enable button, wait a minute, then press Check again.', skip: 'history', buttons: [{ label: 'Open the page', act: () => call('googlePage', 'api') }, { label: 'Check again', act: async () => { await call('youtubeRecheck'); await youtube.load(); if (youtube.state().problem) throw new Error('Not ready yet. Wait a minute and press Check again.'); show('history'); } }] }),

    history: () => ({ part: 3, title: 'Carry on videos from your phone?', text: 'Couchside can bring in your real YouTube history and where you stopped, so videos you started on your phone or TV wait for you here. It uses a small add-on for the free Firefox browser, and takes a few minutes.', skip: 'done',
      buttons: [{ label: 'Yes, show me how', act: () => guide() }, { label: 'Next', act: () => show('done') }] }),

    // Anyone can press a level right away. When the test is done, the one that suits the connection moves to the front
    quality: () => { const status = h('div', {}, waiting('Testing your connection. This takes about 5 seconds.')), pick = v => async () => { await call('updateProfile', profile().id, { aim: v }); picked = true; trail.pop(); show('done'); };
      return { part: 4, title: 'How should movies look?', text: 'Most titles come in several copies. Choose what matters most to you, and change it any time in Settings.', status, list: AIMS.map(x => `${x[1]}: ${x[2]}`),
        buttons: ['balanced', 'best', 'fast'].map(v => ({ label: AIMS.find(x => x[0] === v)[1], act: pick(v) })),
        after: async () => { const r = await call('connectionTest').catch(() => null); if (!alive || !status.isConnected) return; status.replaceChildren(r?.ok ? good(aimSays(r)) : h('p', { class: 'note' }, aimSays(r))); if (!r?.ok) return; const box = root.querySelector('.picks'), all = [...box.querySelectorAll('.btn')], b = all.find(x => x.textContent === AIMS.find(y => y[0] === r.aim)[1]); for (const x of all) x.classList.toggle('main', x === b); box.prepend(b); b.focus(); } }; },

    reports: () => { const say = v => async () => { await call('reportsOn', v); ask = false; trail.pop(); show('done'); }; return { part: 4, title: 'Help fix problems?', text: 'When something in Couchside breaks, it can send a short note to the person who makes it, so it gets fixed without you having to say anything.',
      list: ['The note holds the error, Couchside’s version and your Windows version.', 'It never holds your name, what you watch, your links or your messages.', 'Only the maker can open it, and you can change your mind in Settings, under Help.'],
      buttons: [{ label: 'Yes, send them', act: say(true) }, { label: 'No thanks', act: say(false) }] }; },

    done: () => ({ part: 4, title: `You’re all set, ${profile().name}`, text: 'Here is all you need to know:',
      list: ['To watch something, press its picture, then press Play.', 'To find something, press the magnifying glass at the top.', 'To go back, press the arrow in the top left corner.', 'If you stop halfway, it waits for you under Continue watching.'],
      buttons: [{ label: 'Start watching', act: async () => { await call('setupDone'); stop(); done(); } }] }),
  };
  return { start: show, stop };
}
