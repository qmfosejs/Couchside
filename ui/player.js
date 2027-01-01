import { tidy } from './sdh.js';
import { h, icon, call, clock, toast, addAddon } from './lib.js';
import { controls, padFor } from './keys.js';
import { onAction, focusFirst, move, padLately } from './input.js';
import { createMoved } from './still.js';
import { episodePanel } from './episodes.js'; import { tvList } from './tvs.js';
import { styled, atSpeed } from './styled.js'; import { voices, listenVoices } from './voices.js';
import { listen, listener, inSong, pack, unpack, RATE } from './ear.js';

export function capabilities() {
  const v = document.createElement('video'), can = t => v.canPlayType(t) !== '';
  const video = ['h264', 'vp8', 'vp9'], audio = ['aac', 'mp3', 'opus', 'vorbis', 'flac'];
  if (can('video/mp4; codecs="hvc1.1.6.L150.B0"')) video.push('h265', 'hevc');
  if (can('video/mp4; codecs="av01.0.08M.08"')) video.push('av1');
  if (can('audio/mp4; codecs="ac-3"')) audio.push('ac3');
  if (can('audio/mp4; codecs="ec-3"')) audio.push('eac3');
  return { video, audio, channels: 2 };
}
const quality = r => r >= 2160 ? '4K' : r ? `${r}p` : '';
const TWO = { eng: 'en', jpn: 'ja', jap: 'ja', kor: 'ko', zho: 'zh', chi: 'zh', cmn: 'zh', spa: 'es', fra: 'fr', fre: 'fr', deu: 'de', ger: 'de', ita: 'it', por: 'pt', pob: 'pt', rus: 'ru', hin: 'hi', ara: 'ar', tur: 'tr', pol: 'pl', nld: 'nl', dut: 'nl', swe: 'sv', dan: 'da', nor: 'no', nob: 'no', fin: 'fi', tha: 'th', heb: 'he', ell: 'el', gre: 'el', fas: 'fa', per: 'fa', isl: 'is', tam: 'ta', tel: 'te' };
const code = l => { l = String(l || '').toLowerCase().split(/[-_]/)[0]; l = TWO[l] || l; return /^[a-z]{2,3}$/.test(l) && !/^(und|mis|mul|zxx)$/.test(l) ? l : null; };
const NAMED = [['uk', /\bukrainian\b|українськ/i], ['ru', /\b(russian|rus)\b|[а-яё]{3,}/i], ['en', /\b(english|eng)\b/i], ['ja', /\b(japanese|jpn|jap)\b|日本/i], ['ko', /\b(korean|kor)\b/i], ['es', /\b(spanish|castellano|latino)\b/i], ['fr', /\b(french|vff)\b/i], ['de', /\b(german|deutsch)\b/i], ['it', /\b(italian|ita)\b/i]];
const heardIn = (lang, name) => code(lang) || NAMED.find(([, re]) => re.test(name || ''))?.[0] || null; // many files only name the track
const langName = c => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(c.length === 3 ? ({ eng: 'en', spa: 'es', fre: 'fr', fra: 'fr', ger: 'de', deu: 'de', ita: 'it', por: 'pt', pob: 'pt-BR', jpn: 'ja', kor: 'ko', chi: 'zh', zho: 'zh', rus: 'ru', ara: 'ar', dut: 'nl', nld: 'nl', swe: 'sv', pol: 'pl', tur: 'tr', hin: 'hi' }[c] || c) : c); } catch { return c; } };

// item: title, video: episode or null, episodes: full list for "next episode"
export function openPlayer({ item, video, episodes = [], start = 0, onClose, openYouTube, leave, register, castTo }) {
  const el = h('video', {}), status = h('div', { class: 'status' });
  let token = null, count = 0, sure = 0, /* the first ones, that really look like this episode */ at = -1, hls = null, run = 0, closed = false, playing = false, resumeAt = start, subs = null, subsUrl = null, needsStremio = false, saved = 0;
  const live = !!item.live, phone = !!window.couchside.phone; let hiddenAt = false, needsPc = false;
  // remote: set while a TV is playing. Everything below asks these, so the same buttons work for both.
  let remote = castTo ? { id: castTo.id, name: castTo.name, playing: false, time: 0, at: 0, duration: 0 } : null;
  const pos = () => remote ? remote.time + (remote.playing ? (Date.now() - remote.at) / 1000 : 0) : el.currentTime, dur = () => remote ? remote.duration : el.duration, halted = () => remote ? !remote.playing : el.paused;
  const seekTo = t => { if (remote) { remote.time = t; remote.at = Date.now(); call('castCommand', 'seek', t); show(); } else el.currentTime = t; };
  const endless = () => live && (remote ? !remote.duration : !isFinite(el.duration));
  const label = () => video ? `${item.name}, season ${video.season} episode ${video.episode}` : item.name;

  const seek = h('input', { type: 'range', min: '0', max: '1000', value: '0', 'aria-label': 'Position', tabindex: '0' });
  const peekPic = h('div', { class: 'peek-pic' }), peekTime = h('span', {}), peek = h('div', { class: 'peek', hidden: true }, peekPic, peekTime);
  const time = h('span', { class: 'clock' }, '0:00');
  const hdrTag = h('span', { class: 'hdr-tag', hidden: true, title: 'This version has brighter highlights and more colors, and your screen shows them' }, 'HDR');
  const playBtn = h('button', { class: 'icon', 'aria-label': 'Play or pause', 'data-first': '', onclick: toggle }, icon('pause'));
  let volWait; const vol = h('input', { type: 'range', min: '0', max: '100', value: '100', 'aria-label': 'Volume', oninput: () => { if (remote) { clearTimeout(volWait); volWait = setTimeout(() => call('castCommand', 'volume', vol.value / 100), 120); } else el.volume = vol.value / 100; vol.style.setProperty('--p', vol.value + '%'); } });
  vol.style.setProperty('--p', '100%');
  const subBtn = h('button', { class: 'txt', onclick: () => showSubs() }, 'Audio and subtitles');
  const epBtn = h('button', { class: 'txt', onclick: () => showEpisodes() }, 'Episodes');
  const nextBtn = h('button', { class: 'txt', onclick: () => next() }, 'Next episode'); let ahead = null; // ahead: the episode being loaded early
  const markBtn = h('button', { class: 'icon grown', 'aria-label': 'Mark the intro', title: 'Mark the intro', hidden: true, onclick: () => markIntro() }, icon('mark'));
  const title = h('h2'), castBtn = h('button', { class: 'icon', 'aria-label': 'Play on a TV', title: 'Play on a TV', onclick: () => showTvs() }, icon('cast'));
  const onTv = h('div', { class: 'on-tv', hidden: true });
  const hud = h('div', { class: 'hud', onclick: e => { if (e.target !== hud) return; if (!phone) { if (controls()?.mouse.click !== false) toggle(); return; } if (hiddenAt) { hiddenAt = false; wake(); } else if (playing) { root.classList.add('idle'); clearTimeout(idle); } }, onpointerdown: () => { hiddenAt = root.classList.contains('idle'); }, ondblclick: e => { if (e.target === hud) call('fullscreen'); } },
    h('header', {}, h('button', { class: 'icon', 'aria-label': 'Back', title: 'Back', onclick: () => goBack() }, icon('back')), title, h('span', { class: 'gap' }),
      h('button', { class: 'icon', 'aria-label': 'Home', title: 'Home', onclick: () => goBack('home') }, icon('home')), h('button', { class: 'icon', 'aria-label': 'Search', title: 'Search', onclick: () => goBack('search') }, icon('search')), h('button', { class: 'icon', 'aria-label': 'Stop watching', title: 'Stop watching', onclick: close }, icon('x'))),
    h('footer', {}, h('div', { class: 'seekwrap' }, peek, seek), h('div', { class: 'controls' },
      playBtn, h('button', { class: 'icon', 'aria-label': 'Back 10 seconds', onclick: () => skip(-10) }, icon('rew')), h('button', { class: 'icon', 'aria-label': 'Forward 10 seconds', onclick: () => skip(10) }, icon('fwd')),
      time, hdrTag, h('span', { class: 'gap' }), h('button', { class: 'txt', onclick: () => showVersions() }, 'Try another version'), markBtn, epBtn, nextBtn, subBtn, icon('vol'), vol,
      castBtn, h('button', { class: 'icon pip', 'aria-label': 'Picture in picture', title: 'Picture in picture', onclick: () => call('popOut') }, icon('pip')),
      h('button', { class: 'icon grown', 'aria-label': 'Watch with friends', title: 'Watch with friends', onclick: () => call('partyMenu') }, icon('friends')), h('button', { class: 'icon', 'aria-label': 'Stop timer', title: 'Stop timer', onclick: () => call('stopTimerMenu') }, icon('timer')),
      h('button', { class: 'icon', 'aria-label': 'Full screen', onclick: () => call('fullscreen') }, icon('full')))));
  const root = h('div', { class: 'player' }, el, onTv, hud, status);
  const skipBox = h('div', { class: 'skipbox' }), healthBox = h('div', { class: 'health', role: 'status', hidden: true }); root.append(skipBox, healthBox);
  document.body.append(root); root.classList.toggle('live', live);

  const say = (head, body, ...buttons) => {
    status.hidden = false; status.style.display = 'grid';
    status.replaceChildren(...[!buttons.length && h('div', { class: 'spin' }), h('h2', {}, head), body && h('p', { class: 'note' }, body), buttons.length && h('div', { class: 'actions' }, buttons)].filter(Boolean));
    if (item.background) status.style.backgroundImage = `linear-gradient(#000c,#000c),url("${CSS.escape ? item.background.replace(/["\\]/g, encodeURIComponent) : ''}")`;
    if (buttons.length) focusFirst(status);
  };
  const backBtn = () => h('button', { class: 'btn', onclick: close }, 'Go back');
  function toggle() { if (remote) { call('castCommand', remote.playing ? 'pause' : 'play'); remote.time = pos(); remote.at = Date.now(); remote.playing = !remote.playing; show(); return wake(); } if (el.paused) el.play().catch(() => { }); else el.pause(); wake(); }
  function skip(s) { if (dur() && !endless()) seekTo(Math.min(dur() - 1, Math.max(0, pos() + s))); wake(); }

  // Says which connection is missing, with a button that opens the step that puts it right
  function sayWhy(w, kid) {
    w ||= { head: 'Nothing to play yet', text: 'Your add-ons have nothing for this one right now.' }; if (kid) return say('This one cannot play right now', 'Ask a grown-up to have a look.', backBtn());
    say(w.head, w.text, ...[w.fix && h('button', { class: `btn ${w.maybe ? '' : 'main'}`, ...(!w.maybe && { 'data-first': '' }), onclick: () => { call('showPage', `setup:${w.fix}`); close(); } }, w.maybe ? 'Check my setup' : 'Show me how to fix it'), w.open && h('button', { class: 'btn main', 'data-first': '', onclick: () => call('openExternal', w.open) }, 'Open its website'), h('button', { class: 'btn', onclick: begin }, 'Try again'), backBtn()].filter(Boolean));
  }
  // In a friend's party, and it does not play here: says which add-on the host uses, and adds it without leaving the party. The usual words come first and stay when it is something else
  async function partyHelp() {
    const mine = run, a = await call('partyNeeds').catch(() => null); if (!a || a.have || mine !== run || closed || playing) return; const from = a.u ? new URL(a.u).hostname : '';
    if (a.u && !a.s) { const add = h('button', { class: 'btn main', 'data-first': '', onclick: async () => { add.disabled = true; add.textContent = 'Adding'; try { await addAddon(a.u); begin(); } catch (e) { if (/already added/.test(e.message)) return begin(); add.disabled = false; add.textContent = 'Add it and join in'; toast(e.message); } } }, 'Add it and join in'); return say(`${a.host} is watching this with ${a.n}`, `You do not have that add-on yet. It comes from ${from}. Add-ons are made by other people, so only add ones you trust.`, add, h('button', { class: 'btn', onclick: begin }, 'Try again'), backBtn()); }
    if (a.u) return say(`${a.host} is watching this with ${a.n}`, 'You do not have that add-on yet, and it needs your own settings first. Its page opens in your browser. Copy the link it gives you, add it in Settings under Add-ons, and come back to the party.', h('button', { class: 'btn main', 'data-first': '', onclick: () => call('openExternal', a.u.replace(/manifest\.json$/, 'configure')) }, 'Open its setup page'), h('button', { class: 'btn', onclick: begin }, 'Try again'), backBtn());
    say(`${a.host} is watching this with ${a.n}`, `You do not have that add-on yet. ${a.host}’s copy has private settings in it, so its link is not shared. Ask ${a.host} how to set up your own.`, h('button', { class: 'btn main', 'data-first': '', onclick: begin }, 'Try again'), backBtn());
  }
  async function begin() {
    const mine = ++run;
    holdAhead(false); ahead = null; holding = false; nextBtn.classList.remove('ready'); nextBtn.title = ''; title.textContent = label(); nextBtn.style.display = following() ? '' : 'none'; epBtn.style.display = video && episodes.length > 1 ? '' : 'none'; needsStremio = false; subs = null; noSubs = null; tvPick = tvSound = null; tvOn = tvHear = byEar = null; tvMissed = 0; tvPlain = tvProved = -1; tvSounds = []; miss = null; tries = 0; accept = asked = false; closeEpisodes(); root.querySelector('.subs')?.remove(); clearSubs(); playing = false;
    stop(); say(label(), live ? 'Tuning in' : 'Finding the best version');
    try {
      const r = await call('play', item, video && { id: video.id, season: video.season, episode: video.episode });
      if (mine !== run || closed) return;
      token = r.token; count = r.count; sure = r.sure ?? r.count; mode = r.mode; original = r.original;
      if (!count) { sayWhy(r.why, r.kid); return partyHelp(); }
      attempt(0);
    } catch (e) { if (mine === run) say('That did not start', e.message, h('button', { class: 'btn main', 'data-first': '', onclick: begin }, 'Try again'), backBtn()); }
  }

  // ---- playing on a TV ----
  let ticker = null;
  function show() { // the picture and controls while the TV plays
    onTv.hidden = !remote; root.classList.toggle('casting', !!remote); castBtn.classList.toggle('on', !!remote); clearInterval(ticker); ticker = null; if (!remote) return;
    onTv.replaceChildren(icon('cast'), h('p', {}, !playing ? `Getting ready on ${remote.name}` : remote.playing ? `Playing on ${remote.name}` : `Paused on ${remote.name}`)); if (item.background) onTv.style.backgroundImage = `linear-gradient(#000b,#000b),url("${item.background.replace(/["\\]/g, encodeURIComponent)}")`;
    playBtn.replaceChildren(icon(remote.playing ? 'pause' : 'play')); ticker = setInterval(tick, 500); tick();
  }
  let tvSounds = [], tvPick = null, tvSound = null, tvLate = 0, tvTimer = 0, tvWords = null, tvAsked = 0, tvOn = null, tvHear = null, tvMissed = 0, byEar = null, tvPlain = -1, tvSince = 0, tvProved = -1, burned = false; // tvProved: the version that is known to play; tvPlain: the version this TV gets converted; tvWords: the part of a long movie whose subtitles the TV has so far
  async function moreWords() { // the TV began with a part of them: before those run out, or after a jump past them, it gets the rest
    const x = tvWords, t = pos(), mine = run; if (!x || !remote?.playing || !playing || t > x.from - 5 && t < x.until - 15 || Date.now() - tvAsked < 5000) return; tvAsked = Date.now(); const r = await call('tvSubsUntil', token, t).catch(() => -1); if (mine !== run || tvWords !== x || !remote?.playing) return;
    if (r === null || r > t + 600 /* each time the TV begins anew, so only for a good stretch */ || r === -1 && !x.again) { tvWords = null; resumeAt = pos(); const again = r === -1; await castAttempt(at); if (again && tvWords) tvWords.again = true; }
  }
  // tvPick: subtitles chosen by hand; tvSound: the sound track chosen by hand, for one version
  async function castAttempt(i, { sound, byHand } = {}) {
    if (sound !== undefined) tvSound = { i, sound }; else if (tvSound?.i !== i) tvSound = null;
    clearTimeout(tvTimer); const mine = ++run, tv = remote; stop(); playing = false; clearSubs(); ownList = null; show();
    if (!byHand && i >= sure && sure < count) return tellOther();
    if (i >= count || !byHand && i >= 6) return say(`This would not play on ${tv.name}`, 'None of the versions worked on that TV.', h('button', { class: 'btn main', 'data-first': '', onclick: () => playHere() }, 'Watch on this PC'), backBtn());
    at = i; say(label(), `Sending it to ${tv.name}`);
    try {
      const s = await call('castLoad', token, i, { ref: item.ref, title: item.name, line: video ? `Season ${video.season}, episode ${video.episode}` : '', poster: item.background || item.poster, time: resumeAt > 5 ? resumeAt : 0, lang: tvHear || want(), live, subs: subPick !== undefined ? subPick : tvOn || (heard === 'en' && mode === 'english' ? null : undefined), pick: tvPick, sound: tvSound?.sound, plain: tvPlain === i, byHand: !!byHand, proved: tvProved === i });
      if (mine !== run || remote !== tv) return; tvWords = s.until ? { from: s.since || 0, until: s.until } : null; onSub = s.subs ? { built: false, n: -1, lang: 'en', inside: s.from === 'video', ...(tvPick && { id: tvPick.inside, n: tvPick.n ?? -1 }) } : null; at = s.i ?? i; if (s.asked && !s.subs && !live) { if (++tvMissed < 3) { tvWords = { from: s.since || 0, until: s.since || 0, again: tvMissed > 1 }; tvAsked = Date.now() + 15000; if (tvMissed === 1) toast('The subtitles are not ready for the TV yet. They come by themselves in a moment'); } else toast('No subtitles could be sent to the TV for this one'); } else if (s.subs) tvMissed = 0; if (tvSound) tvSound.i = at; subs = null; tvSounds = s.sounds || []; heard = s.heard || heard; if (s.stray) toast(`Only ${langName(s.heard)} sound was found for this one`); call('subShift', `${item.ref}|tv`).then(v => { tvLate = Number(v) || 0; }, () => { }); Object.assign(tv, { done: false, time: s.time || resumeAt, at: Date.now(), duration: s.duration || 0, playing: true }); vol.value = s.volume * 100; vol.style.setProperty('--p', vol.value + '%');
      playing = true; tvSince = Date.now(); tvProved = at; status.style.display = 'none'; call('keepAwake', true); show(); wake(); playBtn.focus(); loadSkips(mine); offerBack();
    } catch (e) { if (mine === run && remote === tv) castAttempt(i + 1); }
  }
  function onCast(s) {
    if (!remote) return;
    if (s.gone) { resumeAt = pos(); save(); remote = null; tvSounds = []; heard = null; stop(); playing = false; show(); recheck(); return say('The TV stopped playing', 'It was turned off, disconnected, or someone started something else on it.', h('button', { class: 'btn main', 'data-first': '', onclick: () => attempt(Math.max(0, at)) }, 'Watch on this PC'), backBtn()); }
    if (!playing || remote.done) return;
    if (s.state === 'IDLE') { if (s.why === 'FINISHED') { remote.done = true; remote.time = remote.duration || remote.time; remote.playing = false; save(); following() ? next() : close(); } else if (s.why === 'ERROR') { resumeAt = pos(); if (tvPlain !== at && Date.now() - tvSince < 60e3 && !live) { tvPlain = at; castAttempt(at); } else castAttempt(at + 1); } return; } // it began and then stopped: once more, converted
    if (s.duration > 0) remote.duration = s.duration; const was = remote.playing; remote.playing = s.state === 'PLAYING'; if (s.state !== 'BUFFERING' || s.time) { remote.time = s.time; remote.at = Date.now(); } if (document.activeElement !== vol) { vol.value = s.volume * 100; vol.style.setProperty('--p', vol.value + '%'); } if (was !== remote.playing) { show(); if (!remote.playing) save(); }
  }
  async function startTv(d) {
    root.querySelector('.subs')?.remove(); resumeAt = playing ? pos() : resumeAt; save(); const from = at; tvProved = playing ? at : -1; tvPlain = -1; tvOn = onSub ? code(onSub.lang) || 'en' : null; tvHear = byEar; tvMissed = 0; tvPick = onSub?.inside ? { inside: onSub.id } : onSub && !onSub.built && onSub.n >= 0 ? { n: onSub.n } : null; tvSound = null; run++; stop(); playing = false; say(label(), `Connecting to ${d.name}`);
    try { await call('castConnect', d.id); } catch (e) { toast(e.message); at = from; accept = true; return attempt(Math.max(0, from)); }
    if (closed) return call('castStop'); remote = { id: d.id, name: d.name, playing: false, time: resumeAt, at: Date.now(), duration: 0 }; castAttempt(Math.max(0, from));
  }
  function playHere() { root.querySelector('.subs')?.remove(); resumeAt = playing ? pos() : resumeAt; save(); remote = null; tvSounds = []; show(); call('castStop'); recheck(); attempt(Math.max(0, at)); }
  // The row of buttons always fits: first closer together, then without the volume slider. After that the words get shorter, never cut off at the edge
  { const bar = root.querySelector('.controls'); let last = ''; const fit = () => { if (!bar.isConnected || !bar.clientWidth) return; const now = `${bar.clientWidth} ${[...bar.children].map(x => x.hidden ? 0 : x.textContent.length).join()}`; if (now === last) return; last = now; bar.classList.remove('close', 'closer'); bar.classList.add('measure'); for (const c of ['close', 'closer']) if (bar.scrollWidth > bar.clientWidth) bar.classList.add(c); bar.classList.remove('measure'); };
    const soon = () => requestAnimationFrame(fit), size = new ResizeObserver(soon), text = new MutationObserver(soon); size.observe(bar); text.observe(bar, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] }); }
  function showTvs() {
    const open = root.querySelector('.subs'); if (open) { open.remove(); if (open.dataset.tv) return; } closeEpisodes();
    const l = tvList({ on: remote?.id, pick: startTv, here: playHere, same: () => l.box.remove() }); root.append(l.box); wake(); l.look(); if (!remote && playing && !live && (onSub?.inside || heard && heard !== 'en')) call('tvSubsAhead', token, pos()).catch(() => { }); // a long movie has many subtitles to read
  }
  const offerBack = () => { if (undo) { const u = undo; undo = null; offer(`Now playing episode ${video.episode}`, `Back to episode ${u.video.episode}`, () => jump(u.video, u.at), 9000); } };

  // ---- the box in the corner: why it is not playing, and what happens next ----
  let moved = null, bumps = []; // moved: why the last copy was left, told once the next one plays
  const quietHealth = () => { healthBox.hidden = true; healthBox.replaceChildren(); };
  function tellHealth(r, more, now, stay) {
    const line = r.left !== null && r.left <= 12 && more ? `Trying another copy in ${r.left}` : r.left !== null && !more ? 'This is the last copy, so it keeps trying' : '';
    if (healthBox.hidden || !healthBox.querySelector('b')) healthBox.replaceChildren(h('b'), h('span'), h('div', {}, more && h('button', { class: 'btn small', onclick: now }, 'Try another now'), more && h('button', { class: 'btn quiet small stay', onclick: stay }, 'Keep waiting')));
    const b = healthBox.querySelector('b'), s = healthBox.querySelector('span'); if (b.textContent !== r.text) b.textContent = r.text; s.textContent = line; const k = healthBox.querySelector('.stay'); if (k) k.hidden = !line; healthBox.hidden = false;
  }
  function watchHealth(mine, i, more, leave) {
    let patient = false, asking = false, slow = 0, t = null; const began = Date.now();
    const go = why => { if (mine !== run || closed) return; moved = { why, at: playing || resumeAt > 5 ? true : false }; call('streamDead', token, i).catch(() => { }); leave(why); };
    t = setInterval(async () => {
      if (mine !== run || closed) { clearInterval(t); return; } if (remote || playing && el.paused) { slow = 0; return quietHealth(); }
      const stuck = !playing || el.readyState < 3; slow = stuck ? slow + 1 : 0; if (stuck) lastStuck = Date.now(); if (playing) holdAhead(stuck); if (!stuck) { if (!moved) quietHealth(); return; } if (asking || (playing ? slow < 3 : Date.now() - began < 3500)) return;
      if (playing && slow === 3) { bumps = [...bumps.filter(x => Date.now() - x < 4 * 60e3), Date.now()]; if (bumps.length > 3 && more && !patient) { bumps = []; return go('the last one kept stopping'); } }
      asking = true; const r = await call('streamHealth', token, i, playing ? 'stall' : 'start').catch(() => null); asking = false; if (mine !== run || closed || !r || playing && el.readyState >= 3) return; if (patient) r.left = null;
      if (!playing && more && r.state !== 'good') call('warmOther', token, i + 1).catch(() => { }); if (r.left === 0 && more) return go(r.why || 'the last one stopped answering'); tellHealth(r, more, () => go(null), () => { patient = true; healthBox.querySelector('.stay')?.remove(); healthBox.querySelector('span').textContent = ''; });
    }, 1000);
    return () => clearInterval(t);
  }
  // After a switch: what happened and where it carried on
  function sayMoved() { const m = moved; if (!m) return; const from = resumeAt > 5 ? `Carried on from ${clock(resumeAt)}` : ''; healthBox.replaceChildren(h('b', {}, m.why ? `Switched to another copy, because ${m.why}` : 'Switched to another copy'), h('span', {}, from)); healthBox.hidden = false; setTimeout(() => { if (moved === m) { moved = null; quietHealth(); } }, 6000); }

  const deaf = new Set(); // addresses that do not open the way that lets Couchside listen
  async function attempt(i, byHand = false) {
    if (remote) return castAttempt(i);
    const mine = ++run;
    stop(); playing = false; clearSubs(); subs = null; ownList = null; onSub = null;
    if ((i >= count || i >= 12 || !byHand && i >= sure) && miss !== null && !accept) { accept = true; return attempt(miss); } // nothing matched, so go back to the best one
    if (!byHand && i >= sure && sure < count) { at = -1; tellOther(); return partyHelp(); }
    if (i >= count || (!byHand && i >= 12)) {
      at = -1;
      if (needsPc) return say('This one needs your PC', 'Phones cannot open this kind of video alone. On your home Wi-Fi, with Couchside open on your PC and this phone connected to it, it plays right here.', h('button', { class: 'btn main', 'data-first': '', onclick: () => { needsPc = false; attempt(0); } }, 'Try again'), backBtn());
      if (needsStremio) return say('Stremio is missing', 'Couchside plays this one itself, but needs a part of Stremio that it could not start. Install Stremio on this PC, then try again. You do not have to open it.', h('button', { class: 'btn main', 'data-first': '', onclick: async () => { say(label(), 'Getting ready'); await call('startStremio').catch(() => { }); needsStremio = false; attempt(0); } }, 'Try again'), backBtn());
      const w = byHand ? null : await call('playWhy', token).catch(() => null); if (mine !== run || closed) return; if (w) { sayWhy(w); return partyHelp(); }
      if (!byHand) partyHelp();
      return say(byHand ? 'That was the last version' : 'None of the versions would start', byHand ? 'There are no other versions to try.' : 'Try again in a moment, or make sure Stremio is installed on this PC. It lets Couchside play more video formats.', h('button', { class: 'btn main', 'data-first': '', onclick: () => attempt(0) }, 'Start from the best one'), h('button', { class: 'btn', onclick: () => { call('showPage', 'connections'); close(); } }, 'Find out why'), backBtn());
    }
    at = i; startedAt = Date.now(); quietHealth();
    if (byHand) { accept = true; miss = null; }
    if (miss !== null && !accept || asked && i === 0) say(label(), `Looking for a version with ${want() ? langName(want()) : 'the original'} audio`);
    else if (!byHand && i === 0) say(label(), 'Starting the best version'); else say(label(), 'Trying the next best version');
    const tell = (state, more) => call('attemptState', token, i, state, more).catch(() => { });
    const fail = why => { if (mine !== run || closed) return; tell('failed', { why: typeof why === 'string' ? why.replace('the last one', 'it') : el.error ? 'the file would not open' : 'it stopped answering' }); if (playing) { resumeAt = el.currentTime || resumeAt; recheck(); } attempt(i + 1); };
    const unwatch = live ? () => { } : watchHealth(mine, i, i + 1 < Math.min(sure, 12), fail); cleanup = unwatch;
    let p;
    try { p = await call('attempt', token, i, capabilities(), byHand); } catch { p = null; } burned = !!p?.burned;
    if (mine !== run || closed) return;
    if (!p) return attempt(i + 1, byHand && i + 1 >= count);
    if (p.mode === 'notice') { // the service has nothing to play yet. Going on and on would start a download for every copy
      if (p.says === 'limit' || p.says === 'account' || byHand || p.says === 'fetching' && (p.count > 1 || i + 1 >= Math.min(sure, count))) { run++; at = -1; cleanup?.(); return tellNotice(p, byHand); } return attempt(i + 1);
    }
    if (p.mode === 'needs-pc') { needsPc = true; return attempt(i + 1); }
    if (p.mode === 'needs-stremio') { needsStremio = true; return attempt(i + 1); }
    if (!live && !phone) call('insideAhead', token, resumeAt).catch(() => { });
    if (p.mode === 'youtube') { close(); return openYouTube({ id: p.id, title: label(), channel: '', thumb: item.background }); }
    hdrTag.hidden = !p.hdr; if (p.resolution) status.querySelector('.note').textContent = `Starting in ${quality(p.resolution)}${p.from && p.from !== 'the torrent' ? ` from ${p.from}` : ''}`;

    const limit = setTimeout(() => fail('it took too long to start'), p.torrent ? 100000 : 35000);
    let stalled = 0;
    const watch = setInterval(() => {
      if (mine !== run) return clearInterval(watch);
      if (!playing || el.paused) { stalled = 0; return; }
      // A picture with no decodable sound counts as a failure, unless converting is available.
      if (p.mode === 'file' && !p.converter && el.currentTime > resumeAt + 6 && el.webkitAudioDecodedByteCount === 0) return fail();
      stalled = el.readyState < 3 ? stalled + 1 : 0; if (stalled === 4) tell('stall'); if (stalled > (i + 1 < count ? 45 : 240)) fail('it kept stopping to load');
    }, 1000);
    cleanup = () => { unwatch(); clearTimeout(limit); clearInterval(watch); };
    el.onerror = fail;
    el.onplaying = () => { if (mine !== run) return; clearTimeout(limit); if (!playing) { if (moved) sayMoved(); tell('playing', { duration: isFinite(el.duration) ? el.duration : 0 }); loadSkips(mine); offerBack(); call('popOutIfAway'); } playing = true; status.style.display = 'none'; wake(); if (!root.contains(document.activeElement) || status.contains(document.activeElement)) playBtn.focus(); };
    el.onloadedmetadata = () => { if (mine !== run) return; if (!settle(p, i)) return; if (resumeAt > 5 && resumeAt < (el.duration || Infinity) - 30) el.currentTime = resumeAt; };
    source = p.mode === 'hls' ? 'hls' : 'file';
    if (p.mode === 'hls') {
      hls = new Hls({ startPosition: resumeAt > 5 ? resumeAt : -1, liveDurationInfinity: true });
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => { if (hls && !onSub?.built) hls.subtitleTrack = -1; });
      hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) fail(); });
      hls.loadSource(p.url); hls.attachMedia(el);
    } else {
      const ask = video && !live && !phone && !deaf.has(p.url); el.toggleAttribute('crossorigin', !!ask); // this way the sound can be listened to
      if (ask) { el.onerror = e => { if (mine !== run || closed) return; if (playing) return fail(e); deaf.add(p.url); el.onerror = fail; el.removeAttribute('crossorigin'); el.src = p.url; el.play().catch(e => { if (e.name === 'NotSupportedError') fail(); }); }; el.src = p.url; return void el.play().catch(() => { }); }
      el.src = p.url;
    }
    el.play().catch(e => { if (e.name === 'NotSupportedError') fail(); });
  }
  // ---- which language is heard, and whether English subtitles are needed ----
  // mode: 'english' wants English sound; 'original' wants the title's own language with English subtitles
  let mode = 'english', original = null, miss = null, tries = 0, accept = false, asked = false, heard = null, subPick; // subPick: undefined lets Couchside decide
  const want = () => mode === 'english' ? 'en' : original;
  function sounds() {
    if (remote) return tvSounds.map((t, n) => ({ ...t, use: t.fixed ? null : () => { resumeAt = pos(); castAttempt(at, { sound: n }); } }));
    if (hls) return (hls.audioTracks || []).map((t, n) => ({ lang: heardIn(t.lang, t.name), label: t.name || '', on: hls.audioTrack === n, use: () => { hls.audioTrack = n; } }));
    const all = [...(el.audioTracks || [])]; return all.map(t => ({ lang: heardIn(t.language, t.label), label: t.label || '', on: t.enabled, use: () => { t.enabled = true; for (const x of all) if (x !== t) x.enabled = false; } }));
  }
  const spoken = () => { const all = sounds(), main = all.filter(t => !/comment|descri/i.test(t.label)); return main.length ? main : all; };
  // Returns false when it moved on to another version instead
  const stray = l => !!l && l !== want() && l !== original && l !== 'en'; let missStray = false; // a language nobody asked for, like a Russian dub
  const recheck = () => { accept = false; miss = null; tries = 0; };
  let noEnglish = false, noSubs = null; // noSubs: versions without English subtitles, tried in turn
  function settle(p, i) {
    noEnglish = false;
    const all = spoken(), w = want(); let t = w ? all.find(x => x.lang === w) : all.length > 1 && (all.find(x => x.lang && !['en', 'ru', 'uk'].includes(x.lang)) || all.find(x => x.lang === 'en'));
    if (!t && original) t = all.find(x => x.lang === original); if (!t && all.some(x => x.on && stray(x.lang))) t = all.find(x => !stray(x.lang));
    if (t && !t.on) t.use(); if (t && (!w || t.lang === w)) heard = t.lang;
    else {
      heard = (t || all.find(x => x.on) || all[0])?.lang || (p.fit === 2 ? w : null);
      const odd = stray(heard), wrong = w && (heard ? heard !== w : asked && p.fit === 0);
      // Looking for English subtitles must not end in another language
      if (noSubs && !noSubs.over && i !== noSubs.from && (heard ? heard !== w && heard !== noSubs.heard : p.fit === 0)) { accept = true; if (noSubs.n < 4 && p.nextFit > 0) { noSubs.n++; attempt(i + 1); } else { noSubs.over = true; attempt(noSubs.from); } return false; }
      if (wrong && !accept) {
        if (miss === null || missStray && !odd) { miss = i; missStray = odd; }
        if (tries < (missStray ? 6 : 4) && (p.nextFit === 2 || asked && p.nextFit === 1 || missStray && p.nextFit >= 0)) { tries++; attempt(i + 1); return false; }
        if (miss !== i) { accept = true; attempt(miss); return false; }
      }
      if (wrong && mode === 'english') noEnglish = true; else if (wrong) toast(`No version with ${w ? langName(w) : 'original'} audio was found`);
    }
    accept = true; asked = false; miss = null;
    if (subPick !== undefined) { if (subPick) turnOnSubs(subPick); }
    else if (!burned && (heard ? heard !== 'en' : original && original !== 'en')) turnOnSubs('en', true); // burned: they are in the picture already
    return true;
  }
  async function chooseMode(m) {
    root.querySelector('.subs')?.remove(); subBtn.focus(); mode = m; subPick = undefined; heard = null; tvOn = tvHear = byEar = null; clearSubs(); onSub = null;
    if (remote) { resumeAt = pos(); const c = await call('chooseLanguage', token, item.ref, m).catch(() => 0); if (c) ({ count, sure } = c); return castAttempt(0); } if (hls) hls.subtitleTrack = -1;
    const was = spoken(), w = want(), here = w ? was.some(t => t.lang === w) : was.length > 1;
    const n = await call('chooseLanguage', token, item.ref, m).catch(() => 0);
    if (here || !n) { accept = true; return settle({ fit: 1, nextFit: -1 }, at); }
    if (playing) resumeAt = el.currentTime; ({ count, sure } = n); miss = null; tries = 0; accept = false; asked = true; attempt(0);
  }
  // ---- versions ----
  // What is left carries the name of another episode, so it does not start by itself
  const tellOther = async () => { const mine = run, l = await call('versions', token).catch(() => []), x = l[sure]; if (mine !== run || closed) return; x?.later ? tellLater(x.from) : tellStrange(); };
  // Opening one of these starts a download at the service, so that is left to the person
  const tellLater = from => say('No copy is ready to play yet', `${from || 'Your streaming service'} would have to download this one first, which can take minutes or hours. Pick one from the list to start that, and come back later. One is enough: too many at once, and it stops answering.`, h('button', { class: 'btn main', 'data-first': '', onclick: () => showVersions() }, 'See the versions'), h('button', { class: 'btn', onclick: begin }, 'Search again'), backBtn());
  const tellNotice = (p, byHand) => { const who = p.from || 'Your streaming service', more = h('button', { class: 'btn main', 'data-first': '', onclick: () => showVersions() }, 'See the versions'); if (p.says === 'limit') return say(`${who} asks you to slow down`, 'A limit is reached there, often because too much is being downloaded at once. Remove what is stuck on its website, wait a few minutes, then try again.', h('button', { class: 'btn main', 'data-first': '', onclick: begin }, 'Try again'), backBtn());
    if (p.says === 'account') return say(`${who} turned down your key or plan`, 'Check on its website that your plan is active, and set the add-on up again with your key.', h('button', { class: 'btn main', 'data-first': '', onclick: begin }, 'Try again'), backBtn()); if (p.says === 'fetching') return say(`${who} is downloading this one first`, byHand ? 'It was not there yet. That can take minutes or hours. Come back later and press Play, or pick another version.' : 'The copies that Couchside tried were not there yet. That can take minutes or hours. Come back later and press Play, or pick another version yourself.', more, backBtn()); return say('This copy could not be fetched', `${who} gave up on it. Pick another version.`, more, backBtn()); };
  const tellStrange = () => say('No sure match for this episode', 'The copies that are left look like a different episode, going by their file names. You can still look through them and pick one.', h('button', { class: 'btn main', 'data-first': '', onclick: () => showVersions() }, 'See the versions'), h('button', { class: 'btn', onclick: begin }, 'Search again'), backBtn());
  async function showVersions() {
    const open = root.querySelector('.subs'); if (open) { open.remove(); if (open.dataset.versions) return; } closeEpisodes();
    const list = await call('versions', token).catch(() => []), was = pos(); if (closed || root.querySelector('.subs')) return; const on = at, shut = () => box.remove();
    const go = (i, from) => { shut(); resumeAt = from; if (remote) return castAttempt(i, { byHand: true }); attempt(i, true); };
    const pick = async v => { if (v.i === on) return shut(); await call('versionPick', token, v.i).catch(() => { }); go(v.i, list[on] && v.fit > list[on].fit && list[on].fit < 1 ? 0 : was || resumeAt); };
    const wrong = async () => { shut(); const r = await call('versionWrong', token, on).catch(() => null); if (!r) return; ({ count, sure } = r); resumeAt = 0; moved = null; recheck(); accept = false; toast('Noted. Couchside will not start that one for this episode again.'); remote ? castAttempt(0) : attempt(0); };
    const about = v => [v.resolution ? quality(v.resolution) : 'Quality not given', v.size > 0 && (v.size >= 1e9 ? `${(v.size / 1e9).toFixed(1)} GB` : `${Math.round(v.size / 1e6)} MB`), v.hdr && 'HDR', v.bluray && 'Blu-ray', v.seeds !== null && `${v.seeds} sharing`, v.from || v.addon].filter(Boolean).join(', ');
    const sign = v => v.fit >= 3 ? h('em', { class: 'yes' }, v.fit === 4 ? 'Your choice' : 'This episode') : v.fit !== null && v.fit < 1 ? h('em', { class: 'no' }, v.fit < 0 ? 'Another episode' : 'Maybe another episode') : null;
    const row = v => h('button', { class: 'v-row', 'aria-pressed': String(v.i === on), title: v.file || null, onclick: () => pick(v) }, h('b', {}, about(v)), sign(v), v.file && h('span', {}, v.file)), rows = h('div', {}, list.map(row));
    // Only what is listed changes, never the order in which Couchside tries them
    const show = k => { rows.replaceChildren(...(k === 'hdr' || k === 'bluray' ? list.filter(v => v[k]) : k === 'size' ? [...list].sort((a, b) => !!a.later - !!b.later || b.size - a.size) : list).map(row)); for (const b of box.querySelectorAll('.v-pick button')) b.setAttribute('aria-pressed', String(b.dataset.k === k)); box.scrollTop = 0; wake(); };
    const box = h('div', { class: 'subs versions', 'data-versions': '1' }, h('span', { class: 'sub-head' }, list.length === 1 ? '1 version' : `${list.length} versions`),
      on >= 0 && list[on]?.fit != null && h('button', { class: 'v-act', onclick: wrong }, 'This is the wrong episode'), on >= 0 && on + 1 < list.length && h('button', { class: 'v-act', onclick: () => go(on + 1, was || resumeAt) }, 'Try the next one'),
      list.length > 5 && h('div', { class: 'v-pick', role: 'group', 'aria-label': 'Which versions to show' }, [['', 'All'], list.some(v => v.hdr) && ['hdr', `HDR (${list.filter(v => v.hdr).length})`], list.some(v => v.bluray) && ['bluray', `Blu-ray (${list.filter(v => v.bluray).length})`], ['size', 'Largest first']].filter(Boolean).map(([k, l]) => h('button', { 'data-k': k, 'aria-pressed': String(!k), onclick: () => show(k) }, l))),
      rows);
    root.append(box); wake(); (box.querySelector('.v-act') || box.querySelector('button'))?.focus();
  }
  // ---- episodes ----
  let undo = null, panel = null;
  function closeEpisodes(focus) { if (!panel) return; panel.remove(); panel = null; if (focus) epBtn.focus(); wake(); }
  async function showEpisodes() {
    if (panel) return closeEpisodes(true); root.querySelector('.subs')?.remove(); save();
    const progress = await call('episodeProgress', item.ref).catch(() => ({})); if (closed || panel) return;
    const p = episodePanel({ episodes, current: video.id, progress, onClose: () => closeEpisodes(true), onPick: (e, from) => jump(e, from) }); panel = p.el; root.append(panel); p.ready();
  }
  function jump(e, from = 0) { save(); closeEpisodes(); undo = null; moved = null; video = e; resumeAt = from; begin(); }
  // ---- a small picture of the spot under the pointer ----
  // A second, silent copy of the video jumps to that spot. When Stremio is converting the video live, a second
  // conversion would slow playback, so those show frames kept from the parts already played.
  let source = null, scout = null, wantAt = null, peekTimer, frames = new Map();
  function dropScout() { clearTimeout(peekTimer); if (scout) { scout.onseeked = scout.onloadedmetadata = scout.onerror = null; scout.removeAttribute('src'); scout.load(); scout = null; } wantAt = null; frames = new Map(); source = null; peekPic.replaceChildren(); peek.hidden = true; }
  function scoutGo() {
    if (!scout || wantAt === null || scout.seeking || !scout.duration) return;
    const t = wantAt; wantAt = null; peekPic.classList.add('wait'); scout.currentTime = Math.min(t, scout.duration - 0.5);
  }
  function showPeek(frac) {
    if (remote || !el.duration || !isFinite(el.duration)) return;
    frac = Math.min(1, Math.max(0, frac)); const t = frac * el.duration, w = seek.offsetWidth;
    peek.hidden = false; peekTime.textContent = clock(t);
    peek.style.left = Math.min(w - peek.offsetWidth / 2, Math.max(peek.offsetWidth / 2, frac * w)) + 'px';
    if (source === 'file') {
      if (!scout) {
        scout = h('video', { preload: 'metadata' }); scout.muted = true; scout.src = el.src;
        scout.onloadedmetadata = scoutGo; scout.onseeked = () => { peekPic.classList.remove('wait'); scoutGo(); };
        scout.onerror = () => { peekPic.replaceChildren(); source = null; }; peekPic.replaceChildren(scout);
      }
      wantAt = t; clearTimeout(peekTimer); peekTimer = setTimeout(scoutGo, 90);
    } else if (source === 'hls') {
      let best = null; for (const k of frames.keys()) if (Math.abs(k - t) < 12 && (best === null || Math.abs(k - t) < Math.abs(best - t))) best = k;
      peekPic.replaceChildren(...best === null ? [] : [frames.get(best)]);
    }
  }
  function keepFrame() {
    if (source !== 'hls' || !el.videoWidth || el.readyState < 2) return;
    const k = Math.round(el.currentTime / 10) * 10; if (frames.has(k) || frames.size > 1500) return;
    const c = document.createElement('canvas'); c.width = 240; c.height = Math.round(240 * el.videoHeight / el.videoWidth);
    try { c.getContext('2d').drawImage(el, 0, 0, c.width, c.height); frames.set(k, c); } catch { /* no preview for this frame */ }
  }
  const fracAt = e => { const r = seek.getBoundingClientRect(), knob = 17; return (e.clientX - r.left - knob / 2) / (r.width - knob); };
  seek.addEventListener('pointermove', e => { showPeek(fracAt(e)); });
  seek.addEventListener('pointerleave', () => { if (!dragging) peek.hidden = true; });
  seek.addEventListener('pointerup', e => { if (seek.matches(':hover')) showPeek(fracAt(e)); else peek.hidden = true; });

  // intros, recaps and credits
  let segs = [], skipMode = 'auto', used = new Set(), offered = null, skipTimer, countdown;
  function clearSkip() { clearTimeout(skipTimer); clearInterval(countdown); offered = null; skipBox.replaceChildren(); }
  async function loadSkips(mine) {
    segs = []; used = new Set(); clearSkip();
    if (!video || live) return; if (!(dur() > 0) || !isFinite(dur())) { setTimeout(() => { if (mine === run && !closed) loadSkips(mine); }, 5000); return; } // the length can come in later
    try { const r = await call('episodeSkips', { imdb: item.imdb, season: video.season, episode: video.episode, duration: dur() }); if (mine === run) { segs = r.list; skipMode = r.mode; if (skipMode !== 'off' && dur() > 300 && !segs.some(x => x.kind === 'outro')) segs.push({ kind: 'outro', start: dur() - Math.min(45, Math.max(20, dur() * 0.02)), end: dur() + 9, sure: false }); } } catch { /* nothing to skip */ }
    if (mine === run && skipMode !== 'off' && !phone && !remote) hearIntro(mine).catch(e => console.warn('intro', e));
  }
  // ---- intros nobody has listed ----
  // Listens for the music that opens every episode. Two episodes teach it, or one that was marked by hand; after that it is skipped as it begins
  let earOff = null, prints = [], marking = null; const hasIntro = () => segs.some(x => x.kind === 'intro');
  async function hearIntro(mine) {
    markBtn.hidden = hasIntro(); if (hasIntro()) return; const ref = item.ref, v = video, d = await call('earGet', ref).catch(() => null) || { heard: [], songs: [], marks: {} }; if (mine !== run || closed) return;
    const own = d.marks[v.id]; if (own) { segs.push({ kind: 'intro', start: own.start, end: own.end, sure: true }); markBtn.hidden = true; return; }
    const near = Object.values(d.marks).filter(m => m.season === v.season).at(-1); if (near && !d.songs.length) segs.push({ kind: 'intro', start: near.start, end: near.end, sure: false }); // no music known: a button at the same time
    const songs = d.songs.map(x => ({ ...x, p: unpack(x.f) })), ear = listener(), MOST = 16 * 60; let i = -99, off = null, over = false; prints = [];
    const learn = () => { // the prints go to the core at once, which compares them with the episodes before, even if this window closes now
      if (over || songs.length || prints.filter(Boolean).length < 60 * RATE) return; over = true; const from = prints.findIndex(x => x !== undefined); call('earHeard', ref, { id: v.id, from, f: pack(Array.from(prints, x => x || 0).slice(from)) }).catch(() => { });
    };
    const heardOne = (hop, t) => {
      if (mine !== run || closed) return; if (el.paused || el.seeking || el.playbackRate !== 1) { i = -99; ear.reset(); return; } if (t > MOST) { learn(); return earOff?.(); }
      const want = Math.round(t * RATE); if (Math.abs(want - i - 1) > 4) { i = want; ear.reset(); } else i++; prints[i] = ear.hear(hop);
      if (songs.length && i % 2 === 0 && !segs.some(x => x.kind === 'intro' && x.song)) for (const s of songs) { const k = inSong(Array.from({ length: 32 }, (_, j) => prints[i - 31 + j] || 0), s.p); if (k < 0) continue; segs = segs.filter(x => x.kind !== 'intro'); segs.push({ kind: 'intro', start: Math.max(0, (i - k) / RATE), end: (i + s.p.length - k) / RATE - .4, sure: !s.ask, song: s }); markBtn.hidden = true; break; }
    };
    off = await listen(el, heardOne); if (!off) return; if (mine !== run || closed) return off(); earOff = () => { earOff = null; off(); }; earOff.learn = learn;
  }
  function hush() { const e = earOff; markBtn.hidden = true; marking = null; if (e) { e.learn(); e(); } }
  // Someone went back after a skip: from now on this one only gets a button
  function wrongSong(s) { if (!s.song) return; s.sure = false; const f = s.song.f, ref = item.ref; call('earGet', ref).then(d => { const x = d.songs.find(x => x.f === f); if (x) { x.ask = true; return call('earSet', ref, d); } }).catch(() => { }); }
  function markIntro() {
    if (!video || !playing || marking) return; const stopIt = () => { marking = null; clearSkip(); }, v = video, ref = item.ref;
    clearSkip(); marking = { start: null }; const text = h('span', {}, 'Press when the intro starts'), btn = h('button', { class: 'btn main', onclick: async () => {
      if (marking?.start === null) { marking.start = pos(); text.textContent = 'Now press when it is over'; btn.textContent = 'It is over'; return; }
      const start = marking.start, end = pos(); stopIt(); if (end - start < 3 || end - start > 400) return toast('That was too short or too long for an intro. Try it once more.');
      const heard = Array.from({ length: Math.round((end - start) * RATE) }, (_, j) => prints[Math.round(start * RATE) + j] || 0), d = await call('earGet', ref), good = heard.length >= 10 * RATE && heard.filter(Boolean).length > heard.length * .85;
      d.marks[v.id] = { start, end, season: v.season }; if (good) d.songs = [...d.songs, { f: pack(heard) }]; await call('earSet', ref, d); markBtn.hidden = true; segs = segs.filter(x => x.kind !== 'intro'); const seg = { kind: 'intro', start, end, sure: true }; segs.push(seg); used.add(seg);
      toast(good ? 'Saved. Couchside knows this intro now and skips it in the other episodes too.' : 'Saved. Other episodes in this season get a skip button at the same time.');
    } }, 'It starts now'); skipBox.append(text, btn, h('button', { class: 'btn', onclick: stopIt }, 'Cancel')); wake(); btn.focus();
  }
  function offer(text, action, fn, ms) { clearSkip(); skipBox.append(...[text && h('span', {}, text), h('button', { class: 'btn main', onclick: () => { clearSkip(); fn(); } }, action)].filter(Boolean)); if (ms) skipTimer = setTimeout(clearSkip, ms); }
  // Loads the next episode early, once this one is comfortably ahead of itself
  function loadAhead() {
    const n = following(); if (!n || live || remote || !playing || !(dur() > 0) || !isFinite(dur()) || ahead === n.id || pos() / dur() < 0.4 && dur() - pos() > 720) return; if (el.readyState < 3 || Date.now() - lastStuck < 12e3) return; // only while this one plays smoothly
    ahead = n.id; call('preloadNext', { item, video: { id: n.id, season: n.season, episode: n.episode } }).then(r => { if (closed || following()?.id !== n.id || r?.state !== 'ready') return; nextBtn.classList.add('ready'); nextBtn.title = 'Loaded and ready to play'; }, () => { });
  }
  let lastStuck = Date.now(), holding = false; const holdAhead = on => { if (ahead && on !== holding) { holding = on; call('preloadHold', on).catch(() => { }); } };
  function checkSkips() {
    if (!playing || el.seeking || halted() || marking) return;
    const t = pos(), s = segs.find(x => !used.has(x) && t >= x.start && t < x.end - 1);
    if (!s) { if (offered) clearSkip(); return; }
    if (offered === s) return;
    if (s.kind === 'outro') {
      if (!following()) { used.add(s); return; } // a last episode or a film keeps its credits
      if (skipMode === 'auto' && s.sure) {
        let n = 5; offer(`Next episode in ${n}`, 'Watch credits', () => used.add(s)); offered = s; const text = skipBox.firstChild;
        skipBox.append(h('button', { class: 'btn', onclick: () => { clearSkip(); next(true); } }, 'Play now'));
        countdown = setInterval(() => { if (halted()) return; if (--n <= 0) { clearSkip(); next(true); } else text.textContent = `Next episode in ${n}`; }, 1000);
      } else { offer('', 'Next episode', () => next(true)); offered = s; }
      return;
    }
    if (skipMode === 'auto' && s.sure) { used.add(s); seekTo(s.end); offer(`Skipped ${s.kind}`, 'Undo', () => { wrongSong(s); seekTo(s.start); }, 6000); }
    else { offer('', `Skip ${s.kind}`, () => { used.add(s); seekTo(s.end); }); offered = s; }
  }
  let cleanup = () => { };
  function stop() { hush(); dropScout(); segs = []; clearSkip(); cleanup(); cleanup = () => { }; hls?.destroy(); hls = null; el.onerror = el.onplaying = el.onloadedmetadata = null; el.removeAttribute('src'); el.load(); }

  // progress
  const following = () => { if (!video) return null; const i = episodes.findIndex(e => e.id === video.id), n = i < 0 ? episodes.find(e => e.season > video.season || e.season === video.season && e.episode > video.episode) : episodes[i + 1]; // not in the list: an episode that is hidden there
    return n && (n.season || 0) > 0 && !(n.released && new Date(n.released) > new Date()) ? n : null; };
  const snap = () => { const { ref, type, metaType, name, year, imdb, ids, sources, poster, background, logo, defaultVideoId } = item; return { ref, type, metaType, name, year: typeof year === 'number' ? year : parseInt(year) || null, imdb, ids, sources, poster, background, logo, defaultVideoId }; };
  function save(finish = false) {
    if (!playing || !dur() && !(remote && live)) return; saved = Date.now();
    if (live) return call('saveProgress', { key: `mark:${item.ref}:live`, kind: 'mark', ref: item.ref, videoId: null, time: pos(), duration: 0 }); // counts as couch time, but nothing to resume
    const base = { time: pos(), duration: isFinite(dur()) ? dur() : 0 }, n = following(), credits = segs.find(x => x.kind === 'outro' && x.sure),
      finished = finish || (base.duration && (base.time / base.duration > (n ? 0.9 : 0.93) || (n && credits && base.time >= credits.start)));
    call('saveProgress', { ...base, ...(finish && { time: base.duration }), key: `mark:${item.ref}:${video?.id || 'movie'}`, kind: 'mark', ref: item.ref, videoId: video?.id || null });
    call('saveProgress', { ...(finished && n ? { time: 0, duration: 0, next: true, video: n } : { ...base, next: false, video }), key: `title:${item.ref}`, kind: 'title', item: snap() });
  }
  function tick() {
    if (tvWords) moreWords();
    const p = dur() ? pos() / dur() : 0;
    if (document.activeElement !== seek || !dragging) { seek.value = p * 1000; seek.style.setProperty('--p', p * 100 + '%'); }
    if (endless()) time.replaceChildren(h('span', { class: 'on-air' }, 'Live')); else time.textContent = `${clock(pos())} / ${clock(dur())}`;
    root.classList.toggle('endless', endless());
    checkSkips(); loadAhead(); if (!remote) keepFrame();
    if (Date.now() - saved > 5000 && !halted()) save();
  }
  el.addEventListener('timeupdate', () => { if (!remote) tick(); });
  let dragging = false;
  seek.addEventListener('pointerdown', () => { dragging = true; });
  seek.addEventListener('change', () => { dragging = false; if (dur()) seekTo(seek.value / 1000 * dur()); });
  seek.addEventListener('input', () => seek.style.setProperty('--p', seek.value / 10 + '%'));
  el.addEventListener('play', () => { playBtn.replaceChildren(icon('pause')); call('keepAwake', true); });
  el.addEventListener('pause', () => { if (remote) return; playBtn.replaceChildren(icon('play')); call('keepAwake', false); save(); wake(); });
  el.addEventListener('ended', () => { save(); following() ? next() : close(); });
  function next(finish = false) { const n = following(); if (!n) return; save(finish === true); undo = { video, at: finish === true || !dur() || pos() / dur() > 0.9 ? 0 : pos() }; video = n; resumeAt = 0; begin(); }

  // subtitles
  function clearSubs() { stopFeed(); stopSync(); drawn?.stop(); drawn = null; auto = null; el.querySelectorAll('track[data-own]').forEach(t => t.remove()); if (subsUrl) URL.revokeObjectURL(subsUrl); subsUrl = null; }
  let onSub = null; // the subtitles showing now
  // Never two sets at once. A converted stream brings subtitles of its own, and those can turn themselves on after the ones Couchside put there
  function oneSet() {
    const own = new Set([...el.querySelectorAll('track[data-own]')].map(t => t.track)); if (hls && !onSub?.built && hls.subtitleTrack !== -1) hls.subtitleTrack = -1;
    for (const t of el.textTracks) if (/^(subtitles|captions)$/.test(t.kind) && t.mode === 'showing' && (onSub?.built ? own.has(t) : !own.has(t))) t.mode = 'disabled';
  }
  for (const n of ['change', 'addtrack']) el.textTracks.addEventListener(n, () => { if (!closed) oneSet(); });
  async function subList() {
    if (!subs) { try { subs = await call('subtitles', token, at); } catch { subs = []; } }
    const built = (hls?.subtitleTracks || []).map((t, n) => ({ built: true, id: n, lang: t.lang || t.name || '', label: t.name || '', partial: t.forced || /sign|song|forced/i.test(t.name || '') }));
    const own = (await insideList()).map(t => ({ inside: true, id: t.n, lang: t.lang, label: t.name, partial: t.partial, main: t.main, head: t.head })); // once more here is no use: the converter offers the same ones
    // English only, as everyone here reads it. One without a language stays, since it may be English
    const reads = s => { const c = code(s.lang); return c === 'en' || !c && !/^(?!eng)[a-z]{3}$/i.test(s.lang || '') || /\benglish\b/i.test(s.label || ''); };
    return [...own.length ? own : built, ...subs].filter(reads).sort((a, b) => (code(b.lang) === 'en') - (code(a.lang) === 'en') || !!a.partial - !!b.partial || !!(b.built || b.inside) - !!(a.built || a.inside) || !!b.main - !!a.main || langName(a.lang).localeCompare(langName(b.lang)));
  }
  // Subtitles inside the file: made for this very version, so never late. They come a minute at a time while it plays
  let startedAt = 0, ownList = null, feed = null; const insideList = () => ownList ||= live ? Promise.resolve([]) : call('insideSubs', token).then(l => l || [], () => []);
  // Drawn in their own look when they have one. Anything that goes wrong there gives the plain words instead
  let drawn = null, looks = true, auto = null; const cannotDraw = new Set(); if (!phone) call('subStyle').then(v => { looks = v !== false; }, () => { });
  const drawable = s => looks && !phone && !remote && s.head && !cannotDraw.has(`${s.id}`);
  const quiet = raw => { if (!plain) return false; let i = -1; for (let n = 0; n < 8; n++) { i = raw.indexOf(',', i + 1); if (i < 0) return true; } const t = raw.slice(i + 1); if (/\\p[1-9]/.test(t)) return false; const words = t.replace(/\{[^}]*\}/g, '').replace(/\\[Nnh]/g, ' ').trim(); return !!words && !tidy(words); };
  // The ones inside the file do not come: others are shown instead of nothing. waited: true once it took too long while the video plays
  const waited = () => { let n = 0; const t0 = Date.now(); return () => { if (!el.paused && el.readyState > 2) n++; return n > 6 && Date.now() - t0 > 13000; }; };
  function insideFailed(s) { stopFeed(); ownList = Promise.resolve([]); onSub = null; turnOnSubs(code(s.lang) || 'en'); }
  async function drawInside(s) {
    const mine = run, dead = () => mine !== run || closed || onSub !== s, giveUp = () => { if (dead()) return; cannotDraw.add(`${s.id}`); useSub(s).catch(() => { }); }; let pen; try { pen = await styled(el, { head: s.head, shift: moveBy(), failed: giveUp }); } catch { return giveUp(); }
    if (dead()) return pen.stop(); drawn = pen; call('insideFonts', token).then(l => { if (!dead() && l?.length) pen.fonts(l); }, () => { });
    const have = new Map(), slow = waited(); let bad = 0, was = null, here = false, blank = 0; const get = k => { have.set(k, 1); call('insideRaw', token, s.id, k).then(l => { if (dead()) return; if (!l) throw new Error('none'); here = true; pen.add(l.filter(x => !quiet(x.raw))); }).catch(() => { have.delete(k); if (++bad === 4 && !dead()) here ? giveUp() : insideFailed(s); }); };
    const look = () => { if (dead()) return; if (!here && slow()) return insideFailed(s); if (pen.ready && !pen.shown && !el.paused && pen.due(el.currentTime - moveBy()) && ++blank > 8) return giveUp(); const m = moveBy(); if (m !== was) { was = m; pen.shift(m); } const at = Math.max(0, el.currentTime - m), k = Math.floor(at / 60); for (const n of at % 60 > 25 ? [k, k + 1] : [k]) if (!have.has(n)) get(n); };
    feed = setInterval(look, 400); el.addEventListener('seeking', look); stopFeed = () => { clearInterval(feed); feed = null; el.removeEventListener('seeking', look); stopFeed = () => { }; }; look();
  }
  // ---- subtitles from an add-on, put in time by themselves ----
  // First by the times inside the file, at once. Without those, by listening for voices while it plays
  const moveBy = () => shift + (auto?.shift || 0); let stopSync = () => { };
  function setAuto(r, heardIt) { if (heardIt && onSub?.n >= 0) call('subFitted', token, onSub.n, r.shift, r.speed || 1).catch(() => { }); auto = { shift: r.shift, speed: r.speed || 1 }; const s = onSub; if (s) { s.synced = true; loadShift(s); } moveCues(); }
  async function putInTime(s, ready) {
    const mine = run, dead = () => mine !== run || closed || onSub !== s; if (ready?.sure) return setAuto(ready);
    const r = await call('subSync', token, s.n).catch(() => null); if (dead()) return; const x = r?.[0]; if (x?.sure) { setAuto(x); if (x.by === 'file' || x.by === 'known') return; } if (remote || live || phone) return;
    const ears = voices(); let off = null, over = false, timer = 0, was = null, set = false, hits = 0; stopSync = () => { over = true; clearInterval(timer); off?.(); stopSync = () => { }; };
    let lastT = 0; off = await listenVoices(el, (part, t) => { if (el.paused || el.seeking || el.playbackRate !== 1 || Math.abs(t - lastT) > 1) { lastT = t; return; } lastT = t; ears.hear(part, t); }).catch(() => null); if (over || dead()) return off?.(); if (!off) return;
    let next = 75, busy = false; timer = setInterval(async () => { const h = ears.read(); if (busy || !h || h.heard < next) return; busy = true; next = h.heard + (set ? 90 : 15); try { const r = await call('subHeard', token, s.n, h.from, h.list, false); if (over || dead()) return; if (!r?.sure) { was = null; return; }
      const same = was !== null && Math.abs(r.shift - was) < .35; was = r.shift; if (!same) return; if (!set || Math.abs(r.shift - (auto?.shift || 0)) > .4) { set = true; setAuto({ shift: r.shift, speed: 1 }, true); } if (++hits === 3 && Math.abs(r.shift - auto.shift) < .3) call('subHeard', token, s.n, h.from, h.list, true).catch(() => { }); } catch { /* the next time */ } finally { busy = false; } }, 3000);
  }
  function useInside(s) {
    if (drawable(s)) return drawInside(s);
    subsUrl = URL.createObjectURL(new Blob(['WEBVTT\n\n'], { type: 'text/vtt' })); const t = h('track', { 'data-own': '', kind: 'subtitles', src: subsUrl, srclang: code(s.lang) || 'en' }), mine = run, have = new Map(), seen = new Set(); el.append(t); t.track.mode = 'showing'; let bad = 0, here = false; const late12 = waited(), giveUp = () => { if (mine === run && onSub === s) insideFailed(s); };
    const get = k => { have.set(k, 'busy'); return call('insideText', token, s.id, k).then(l => { if (mine !== run || onSub !== s) return; if (!l) throw new Error('none'); have.set(k, 'here'); here = true; for (const x of l) { const id = `${x.start}|${x.text}`; if (seen.has(id)) continue; seen.add(id); const words = plain ? tidy(x.text) : x.text; if (!words) continue; const c = new VTTCue(x.start, x.end, words.replace(/&/g, '&amp;').replace(/</g, '&lt;')); c.snapToLines = false; c.line = x.top ? 6 : 80; c.lineAlign = x.top ? 'start' : 'end'; t.track.addCue(c); } moveCues(); }, e => { throw e; }).catch(() => { have.delete(k); if (++bad === 4) giveUp(); }); };
    const look = () => { if (mine !== run || closed || onSub !== s) return; const at = Math.max(0, el.currentTime - shift), k = Math.floor(at / 60); for (const n of at % 60 > 25 ? [k, k + 1] : [k]) if (!have.has(n)) get(n); if (!here && late12()) return giveUp(); };
    // Not before the empty track is in place: loading it throws away whatever was added earlier
    let begun = false; const first = () => { if (begun) return; begun = true; look(); }; t.addEventListener('load', first); t.addEventListener('error', first); if (t.readyState > 1) first();
    feed = setInterval(() => begun ? look() : t.readyState > 1 && first(), 1000); const jump2 = () => { if (begun) look(); }; el.addEventListener('seeking', jump2); stopFeed = () => { clearInterval(feed); feed = null; el.removeEventListener('seeking', jump2); stopFeed = () => { }; };
  }
  let stopFeed = () => { };
  const lastWord = vtt => { let m = 0; for (const x of vtt.matchAll(/--> *(?:(\d+):)?(\d+):(\d+)/g)) m = Math.max(m, (x[1] || 0) * 3600 + x[2] * 60 + +x[3]); return m; };
  async function useSub(s, picky, fit) {
    clearSubs(); if (hls) hls.subtitleTrack = -1; s = s ? { ...s } : null; onSub = s; oneSet(); if (!s) return; const mine = run; // a copy each time: what an earlier try still brings in is not shown
    loadShift(s); if (s.inside) return useInside(s);
    if (s.built) { hls.subtitleDisplay = true; hls.subtitleTrack = s.id; return; }
    if (looks && !phone && !cannotDraw.has(`x${s.n}`)) { const text = await call('subtitleStyled', token, s.n).catch(() => null); if (mine !== run || onSub !== s) return; if (text) { // an add-on with subtitles in their own look
      let speed = 0, pen = null, busy = false; const dead = () => mine !== run || closed || onSub !== s, giveUp = () => { if (!dead()) { cannotDraw.add(`x${s.n}`); useSub(s).catch(() => { }); } }, look = async () => { if (dead() || busy) return; const k = auto?.speed || 1; if (k !== speed) { busy = true; speed = k; pen?.stop(); try { pen = await styled(el, { text: atSpeed(text, k), shift: moveBy(), failed: giveUp }); } catch { busy = false; return giveUp(); } busy = false; if (dead()) return pen.stop(); drawn = pen; } pen?.shift(moveBy()); };
      feed = setInterval(look, 400); stopFeed = () => { clearInterval(feed); feed = null; stopFeed = () => { }; }; putInTime(s, fit); return look(); } }
    const vtt = await call('subtitleText', token, s.n); if (mine !== run || onSub !== s) return; if (picky && dur() > 60 && isFinite(dur()) && !fit?.sure && lastWord(vtt) > dur() + 25) throw new Error('Made for a longer version');
    subsUrl = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' })); const t = h('track', { 'data-own': '', kind: 'subtitles', src: subsUrl, srclang: s.lang }); t.onload = () => { for (const c of [...t.track.cues || []]) { if (plain) { const w = tidy(c.text); if (!w) { t.track.removeCue(c); continue; } if (w !== c.text) c.text = w; } c.snapToLines = false; c.line = 80; c.lineAlign = 'end'; } }; el.append(t); t.track.mode = 'showing'; putInTime(s, fit);
  }
  // Subtitles that come too late or too early for this version: moved by hand, and remembered for this show or movie
  // Kept apart for the ones inside the file, which need no moving because others did
  let shift = 0, shiftKey = `${item.ref}|v2`; const loadShift = s => { const k = `${item.ref}|${s.inside || s.built ? 'in' : s.synced ? 'sync' : 'v2'}`; shift = 0; shiftKey = k; call('subShift', k).then(v => { if (shiftKey === k) { shift = Number(v) || 0; moveCues(); } }).catch(() => { }); }; const late = v => !v ? 'On time' : `${Math.abs(v).toFixed(1)} s ${v < 0 ? 'earlier' : 'later'}`;
  const moveCues = () => { for (const t of el.textTracks) if (t.mode === 'showing' && t.cues) for (const c of [...t.cues]) { const by = moveBy(), k = auto?.speed || 1, mark = `${by}|${k}`; if (c.was === undefined) { if (!by && k === 1) continue; c.was = [c.startTime, c.endTime]; } if (c.moved === mark) continue; c.moved = mark; const a = Math.max(0, c.was[0] * k + by), b = Math.max(.01, c.was[1] * k + by); if (a >= c.endTime) { c.endTime = b; c.startTime = a; } else { c.startTime = a; c.endTime = b; } } };
  const cueTimer = setInterval(() => { if (closed) return clearInterval(cueTimer); if (onSub) moveCues(); }, 400);
  let plain = true; call('subTidy').then(v => { plain = v !== false; }, () => { });
  const tidyBtn = () => h('button', { 'aria-pressed': String(plain), onclick: async e => { plain = !plain; e.currentTarget.setAttribute('aria-pressed', String(plain)); call('subTidy', plain).catch(() => { }); const s = onSub; if (s && !s.built) try { await useSub(s); } catch { /* stays as it was */ } } }, 'Hide sounds, like [door slams]');
  const looksBtn = () => h('button', { 'aria-pressed': String(looks), onclick: async e => { looks = !looks; cannotDraw.clear(); e.currentTarget.setAttribute('aria-pressed', String(looks)); call('subStyle', looks).catch(() => { }); const s = onSub; if (s) try { await useSub(s); } catch { /* stays as it was */ } } }, 'Keep their own colors and fonts');
  // On a TV the subtitles are sent along with the video, so it starts again from the same spot
  function tvTiming() {
    const now = h('b', { 'aria-live': 'polite' }, late(tvLate)), set = d => () => { tvLate = d ? Math.max(-60, Math.min(60, Math.round((tvLate + d) * 10) / 10)) : 0; now.textContent = late(tvLate); call('subShift', `${item.ref}|tv`, tvLate).catch(() => { }); clearTimeout(tvTimer); tvTimer = setTimeout(() => { if (remote && playing) { resumeAt = pos(); castAttempt(at); } }, 1600); };
    return h('div', { class: 'sub-timing' }, h('span', { class: 'sub-head' }, 'Timing on the TV'), h('div', {}, h('button', { onclick: set(-.5), title: 'The words come too late' }, '− 0.5 s'), now, h('button', { onclick: set(.5), title: 'The words come too soon' }, '+ 0.5 s')), h('div', {}, h('button', { onclick: set(-2), title: 'Much too late' }, '− 2 s'), h('button', { onclick: set(0) }, 'Reset'), h('button', { onclick: set(2), title: 'Much too soon' }, '+ 2 s')), h('span', { class: 'note' }, 'Words too late? Press −. The TV loads again after each change.'));
  }
  function timing() {
    if (remote) return tvTiming();
    const now = h('b', { 'aria-live': 'polite' }, late(shift)), set = d => () => { shift = d ? Math.max(-60, Math.min(60, Math.round((shift + d) * 10) / 10)) : 0; now.textContent = late(shift); moveCues(); call('subShift', shiftKey, shift).catch(() => { }); };
    return h('div', { class: 'sub-timing' }, h('span', { class: 'sub-head' }, 'Timing'), h('div', {}, h('button', { onclick: set(-.1), title: 'The words come too late' }, '− 0.1 s'), now, h('button', { onclick: set(.1), title: 'The words come too soon' }, '+ 0.1 s')), h('div', {}, h('button', { onclick: set(-1), title: 'Much too late' }, '− 1 s'), h('button', { onclick: set(0) }, 'Reset'), h('button', { onclick: set(1), title: 'Much too soon' }, '+ 1 s')), h('span', { class: 'note' }, onSub?.synced ? 'Put in time by itself. Still a little late? Press −.' : 'Words too late? Press −. Never quite right? Pick another choice from the list.'));
  }
  async function turnOnSubs(lang, tell) {
    const mine = run, got = () => { if (tell && noEnglish) toast('No English audio for this one, so it has English subtitles'); }, all = await insideList(), full = all.filter(t => !t.partial), is = t => (code(t.lang) || (/\benglish\b|\beng\b/i.test(t.name) ? 'en' : full.length === 1 ? lang : t.lang)) === lang;
    const own = full.filter(is).sort((x, y) => !!y.main - !!x.main); if (mine !== run || closed) return; if (own.length) { got(); return useSub({ inside: true, id: own[0].n, lang: own[0].lang, label: own[0].name, head: own[0].head }); }
    const list = (await subList()).filter(s => (code(s.lang) || s.lang) === lang && !s.partial); if (mine !== run || closed) return;
    // The ones that fit this video best come first
    const fits = list.some(s => !s.built && !s.inside) && !live ? await Promise.race([call('subSync', token).catch(() => null), new Promise(r => setTimeout(r, 7000, null))]) : null; if (mine !== run || closed) return;
    for (const f of fits || []) if (f.sure) { const s = list.find(x => !x.built && !x.inside && x.n === f.n); if (s) try { await useSub(s, false, f); got(); return; } catch { if (mine !== run || closed) return; } }
    for (const picky of [true, false]) for (const s of list.slice(0, 5)) try { await useSub(s, picky); got(); return; } catch { if (mine !== run || closed) return; /* try the next one */ }
    if (mine !== run || closed) return; onSub = null; if (!tell) return;
    if (!noSubs?.over && !remote && !live && el.currentTime < resumeAt + 90 && Date.now() - startedAt < 120000) { // very likely another version has them
      noSubs ||= { from: at, n: 0, heard }; if (noSubs.n < 4 && at + 1 < sure) { noSubs.n++; if (el.currentTime > 5) resumeAt = el.currentTime; toast('This version has no English subtitles. Looking for one that does'); accept = true; return attempt(at + 1); }
      if (at !== noSubs.from) { noSubs.over = true; accept = true; return attempt(noSubs.from); }
    }
    toast(noEnglish ? 'No version with English audio or subtitles was found' : 'No English subtitles were found for this one');
  }
  async function showSubs() {
    const open = root.querySelector('.subs'); if (open) return open.remove(); closeEpisodes();
    const head = t => h('span', { class: 'sub-head' }, t), all = spoken(), foreign = original ? original !== 'en' : all.some(t => t.lang && t.lang !== 'en');
    const pick = async s => { box.remove(); subBtn.focus(); subPick = s ? code(s.lang) || s.lang : null; if (remote) { resumeAt = pos(); tvPick = !s ? null : s.inside ? { inside: s.id } : { n: s.n }; return castAttempt(at); } try { await useSub(s); } catch (e) { onSub = null; toast(e.message); } };
    const wait = h('span', { class: 'note' }, 'Looking for subtitles'), subsPart = h('div', {}, wait);
    const box = h('div', { class: 'subs' },
      foreign && [head('Watch with'), ...[['english', 'English audio'], ['original', `${original ? langName(original) : 'Original'} audio, English subtitles`]].map(([m, l]) => h('button', { 'aria-pressed': String(mode === m), onclick: () => chooseMode(m) }, l))],
      (all.length > 1 || all.some(t => stray(t.lang))) && [head('Sound in this version'), ...all.map(t => h('button', { 'aria-pressed': String(t.on), disabled: !t.on && !t.use, onclick: () => { if (!t.on) t.use(); heard = t.lang; byEar = t.lang || null; box.remove(); subBtn.focus(); } }, [t.lang && langName(t.lang), t.label && !/^(soundhandler|audio_?\d*)$/i.test(t.label) && t.label !== (t.lang && langName(t.lang)) && t.label].filter(Boolean).join(', ') || 'Unlabeled'))],
      head('Subtitles'), subsPart);
    root.append(box); wake(); (box.querySelector('[aria-pressed=true]') || box.querySelector('button'))?.focus();
    const full = await subList(); if (!box.isConnected) return; const count2 = {}, list = full.filter(s => { const k = code(s.lang) || s.lang, n = count2[k] = (count2[k] || 0) + 1; s.nth = n; return n === 1 || k === 'en' || s === onSub || k === subPick || s.inside || s.built; }); // other choices only where they are likely to be wanted
    const about = s => s.inside || s.built ? s.partial ? ' (signs and songs)' : ' (from the video)' : s.nth > 1 ? `, choice ${s.nth}` : '';
    subsPart.replaceChildren(...list.length ? [h('button', { 'aria-pressed': String(!onSub), onclick: () => pick(null) }, 'Off'), ...list.map(s => h('button', { 'aria-pressed': String(!!onSub?.built && !!s.built && onSub.id === s.id || !!onSub && !onSub.built && !s.built && !onSub.inside && !s.inside && onSub.n === s.n || !!onSub?.inside && !!s.inside && onSub.id === s.id), onclick: () => pick(s) }, langName(s.lang) + about(s))), onSub && !onSub.built && !remote && tidyBtn(), onSub && !remote && (onSub.head || drawn) && looksBtn(), onSub && timing()].filter(Boolean) : [h('span', { class: 'note' }, 'No subtitles found for this one')]);
    if (!box.contains(document.activeElement)) box.querySelector('button')?.focus();
  }

  let idle; function wake() { root.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => { if (!dragging && playing && !remote && !el.paused && !root.querySelector('.subs,.eplist')) root.classList.add('idle'); }, 2800); }
  // Chromium also reports a “move” when only the page under the pointer changed, which would keep the pointer showing for ever
  const really = createMoved(); if (!phone) root.addEventListener('mousemove', e => { if (really(e, { hidden: root.classList.contains('idle'), pad: padLately() })) wake(); });

  // What a key or a button of the controller stands for. Buttons that are not on the screen right now do nothing
  let loud = 50; const louder = by => { vol.value = Math.max(0, Math.min(100, Number(vol.value) + by)); vol.dispatchEvent(new Event('input')); }, press = b => { if (b && b.offsetParent !== null && !b.disabled) b.click(); };
  function perform(what) {
    ({ pause: toggle, back10: () => skip(-10), ahead10: () => skip(10), back60: () => skip(-60), ahead60: () => skip(60), louder: () => louder(5), quieter: () => louder(-5), mute: () => { if (Number(vol.value) > 0) { loud = Number(vol.value); louder(-100); } else louder(loud); }, full: () => call('fullscreen'), subs: () => showSubs(), next: () => following() && next(), episodes: () => video && episodes.length > 1 && showEpisodes(), versions: () => { if (!live) showVersions(); }, skip: () => skipBox.querySelector('button')?.click(), pip: () => press(root.querySelector('.pip')) })[what]?.();
  }
  if (!phone) root.addEventListener('wheel', e => { if (controls()?.mouse.wheel === false || e.ctrlKey || !e.deltaY || document.body.matches('.mini,.docked') || e.target.closest('.subs,.eplist,.modal')) return; wake(); louder(e.deltaY < 0 ? 4 : -4); }, { passive: true });
  const off = onAction(a => {
    if (document.body.classList.contains('docked')) return false;
    const hidden = root.classList.contains('idle'); wake();
    const menu = root.querySelector('.subs');
    if (panel) { if (a === 'back') { closeEpisodes(true); return true; } if (['up', 'down', 'left', 'right', 'accept'].includes(a)) return false; }
    if (a === 'back') { if (menu) { menu.remove(); subBtn.focus(); } else goBack(); return true; }
    if (a === 'toggle') { toggle(); return true; } if (a.startsWith('do:')) { perform(a.slice(3)); return true; }
    const b = padFor('show', a); if (b !== undefined) { perform(b); return true; }
    if (a === 'accept') { const sk = hidden && skipBox.querySelector('button'); if (sk) { sk.click(); return true; } if (hidden) { toggle(); return true; } return false; }
    if ((a === 'left' || a === 'right') && (hidden || document.activeElement === seek)) { skip(a === 'left' ? -10 : 10); return true; }
    if (menu && (a === 'up' || a === 'down')) { const b = [...menu.querySelectorAll('button')]; b[(b.indexOf(document.activeElement) + (a === 'up' ? -1 : 1) + b.length) % b.length]?.focus(); return true; }
    if (hidden) { playBtn.focus(); return true; }
    return false;
  });
  // While something is playing, going back keeps it going in the small window
  async function goBack(where) { save(); if (await leave(where).catch(() => false)) return; close(); }
  // For a phone acting as the remote
  window.couchsideNow = () => closed ? null : { title: item.name, line: video ? `Season ${video.season}, episode ${video.episode}` : live ? 'Live' : '', time: pos() || 0, duration: isFinite(dur()) ? dur() || 0 : 0, paused: playing ? halted() : false, loading: !playing, volume: vol.value / 100, art: item.background || item.poster || null, next: !!following(), live, tv: remote?.name || null, video: video && { id: video.id, season: video.season, episode: video.episode, name: video.name || '' }, ended: el.ended, busy: !remote && !el.paused && !el.ended && (el.seeking || el.readyState < 3) };
  window.couchsideDo = (op, v) => { if (op === 'party') { if (!playing) return; if (v.rate && !remote) el.playbackRate = v.rate; if (v.seek !== undefined && Math.abs(pos() - v.seek) > (remote ? 2.5 : 0.3) && dur()) seekTo(Math.min(dur() - 0.5, Math.max(0, v.seek))); if (v.pause && !halted() || v.play && halted()) toggle(); return; } if (op === 'toggle') toggle(); else if (op === 'skip') skip(v); else if (op === 'seek' && dur()) seekTo(Math.min(dur() - 1, Math.max(0, v))); else if (op === 'volume') { vol.value = Math.min(100, Math.max(0, v * 100)); vol.oninput(); } else if (op === 'next') next(); else if (op === 'stop') close(); wake(); };
  register(close, onCast); show();
  function close() { if (closed) return; save(); if (playing && !live && !phone && !following() && dur() && pos() / dur() > .93) call('askLiked', snap()).catch(() => { }); closed = true; clearInterval(ticker); if (remote) call('castStop'); run++; stop(); clearSubs(); clearTimeout(idle); off(); call('keepAwake', false); onClose?.(); }
  begin();
}
