// Comments and related videos beside a YouTube video.
import { videoStars } from './stars.js';
import { h, icon, call, toast, art } from './lib.js';

// The edge between the video and the panel. Drag it, or use the arrow keys on it; a double click puts it back
export function sideEdge(bar, me) {
  const most = () => Math.max(300, Math.min(900, Math.round(innerWidth * .6))), edge = h('div', { class: 'side-edge', role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-label': 'Width of the sidebar', title: 'Drag to resize. Double-click to reset' }); let w = 400, frame = 0;
  const set = (x, keep) => { w = Math.min(most(), Math.max(300, Math.round(x))); bar.style.setProperty('--side', w + 'px'); edge.setAttribute('aria-valuenow', String(w)); if (keep) { me.sideWidth = w; call('youtubeSideWidth', w, true).catch(() => { }); } else { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => call('youtubeSideWidth', w, false).catch(() => { })); } };
  edge.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); edge.setPointerCapture(e.pointerId); edge.classList.add('on'); const from = e.clientX, was = w; const move = e => set(was + from - e.clientX), up = () => { edge.classList.remove('on'); edge.removeEventListener('pointermove', move); cancelAnimationFrame(frame); set(w, true); }; edge.addEventListener('pointermove', move); edge.addEventListener('lostpointercapture', up, { once: true }); });
  edge.addEventListener('dblclick', () => set(400, true)); edge.addEventListener('keydown', e => { const d = { ArrowLeft: 24, ArrowRight: -24 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); set(w + d, true); } });
  if (!me.kid) set(me.sideWidth || 400); return edge;
}
export function createSidebar({ onPlay, onHide, onSettings, onChannel, onSeek }) {
  let video = null, tab = 'comments', order = 'relevance', run = 0, parts = [], now = 0;
  const body = h('div', { class: 'side-body' });
  const tabs = h('div', { class: 'side-tabs', role: 'tablist' }, [['comments', 'Comments'], ['chapters', 'Chapters'], ['next', 'Up next']].map(([id, label]) => h('button', { role: 'tab', 'data-t': id, onclick: () => show(id) }, label)),
    h('button', { class: 'icon', 'aria-label': 'Hide sidebar', onclick: () => onHide() }, icon('x')));
  const el = h('aside', { class: 'side', 'aria-label': 'Comments and related videos' }, tabs, body);
  const say = (text, ...more) => body.replaceChildren(h('div', { class: 'side-note' }, h('p', { class: 'note' }, text), more));
  const spin = () => body.replaceChildren(h('div', { class: 'side-note' }, h('div', { class: 'spin' })));

  function show(id) { tab = id; for (const b of tabs.querySelectorAll('[role=tab]')) b.setAttribute('aria-selected', String(b.dataset.t === id)); body.scrollTop = 0; if (video) ({ next: related, chapters: partList }[id] || comments)(); }
  // The parts the creator cut the video into. The one playing is lit, and pressing one goes there
  const time = s => { const m = Math.floor(s / 60), x = String(Math.floor(s % 60)).padStart(2, '0'); return m > 59 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${x}` : `${m}:${x}`; }, here = () => parts.findLastIndex(c => now >= c.start - .5);
  function partList() { run++; body.replaceChildren(h('div', { class: 'side-parts' }, parts.map(c => h('button', { class: 'part', onclick: () => { now = c.start; onSeek(c.start); light(); } }, art(c.thumb || video.thumb, ''), h('div', {}, h('b', {}, c.title), h('span', {}, time(c.start))))))); light(true); }
  function light(jump) { if (tab !== 'chapters') return; const n = here(); [...body.querySelectorAll('.part')].forEach((b, i) => { const on = i === n; if (on && b.getAttribute('aria-current') !== 'true' || on && jump) b.scrollIntoView({ block: 'nearest' }); b.setAttribute('aria-current', String(on)); }); }
  const partTab = tabs.querySelector('[data-t=chapters]'); partTab.hidden = true;

  async function related() {
    const mine = ++run; spin();
    try {
      const list = await call('youtubeRelated', video.id); if (mine !== run) return;
      if (!list.length) return say('YouTube has no suggestions for this video.');
      body.replaceChildren(...list.map(v => { const pic = art(v.thumb, v.title); if (v.length || v.live) pic.append(h('span', { class: 'len' }, v.live ? 'Live' : v.length)); return h('button', { class: 'side-video', onclick: () => onPlay(v) }, pic, h('div', { class: 'under' }, h('b', {}, v.title), h('span', {}, v.channelId ? h('a', { class: 'chan', title: `Open ${v.channel}`, onclick: e => { e.stopPropagation(); onChannel({ id: v.channelId, name: v.channel }); } }, v.channel) : v.channel, v.published || v.views ? `, ${v.published || v.views}` : ''), videoStars(v.id))); }));
    } catch (e) { if (mine === run) say(e.message, h('button', { class: 'btn', onclick: related }, 'Try again')); }
  }

  async function comments() {
    const mine = ++run; spin();
    let st; try { st = await call('commentState'); } catch (e) { st = { error: e.message }; }
    if (mine !== run) return;
    if (st.error) return say(st.error, h('button', { class: 'btn', onclick: comments }, 'Try again'));
    if (!st.connected) return say('Connect this profile’s YouTube account to read and write comments.', h('button', { class: 'btn main', onclick: onSettings }, 'Connect YouTube'));
    if (!st.allowed) return say('Comments need one more approval from Google. Its page will say Couchside can manage your YouTube videos, ratings and comments, because Google has no smaller permission for comments. Couchside only reads comments, posts one when you press Comment or Reply, and saves a video when you press Watch Later.',
      h('button', { class: 'btn main', onclick: async e => {
        const b = e.currentTarget; b.disabled = true; b.textContent = 'Waiting for your browser';
        try { if (await call('youtubeConnect', true)) toast('Comments are on'); } catch (x) { toast(x.message); }
        if (video && tab === 'comments') comments();
      } }, 'Allow comments'), h('button', { class: 'btn quiet', onclick: () => call('youtubeCancelConnect') }, 'Cancel'));
    const list = h('div', { class: 'side-list' }), more = h('button', { class: 'btn' }, 'More comments'); let next = null;
    const sort = h('div', { class: 'side-sort' }, [['relevance', 'Top'], ['time', 'Newest']].map(([v, l]) => h('button', { 'aria-pressed': String(order === v), onclick: () => { order = v; comments(); } }, l)));
    const load = async () => {
      more.disabled = true;
      try { const r = await call('comments', video.id, order, next); if (mine !== run) return; list.append(...r.items.map(c => comment(c))); next = r.next; more.style.display = next ? '' : 'none'; if (!list.children.length) list.append(h('p', { class: 'note' }, 'No comments yet.')); }
      catch (e) { if (mine !== run) return; if (/turned off/.test(e.message)) return say(e.message); more.style.display = ''; more.textContent = 'Try again'; toast(e.message); }
      finally { more.disabled = false; }
    };
    more.onclick = () => { more.textContent = 'More comments'; load(); }; more.style.display = 'none';
    body.replaceChildren(composer(st.name ? `Comment as ${st.name}` : 'Add a comment', 'Comment', async t => { const c = await call('postComment', video.id, t); list.querySelector(':scope > .note')?.remove(); list.prepend(comment(c)); }), sort, list, more);
    load();
  }

  function composer(label, action, send, onCancel) {
    const box = h('textarea', { class: 'field', rows: '2', placeholder: label, 'aria-label': label, maxlength: '10000' }), err = h('p', { class: 'err' });
    const go = h('button', { class: 'btn main', disabled: true }, action);
    box.addEventListener('input', () => { go.disabled = !box.value.trim(); box.style.height = 'auto'; box.style.height = Math.min(220, box.scrollHeight + 2) + 'px'; });
    return h('form', { class: 'side-compose', onsubmit: async e => {
      e.preventDefault(); if (!box.value.trim() || go.dataset.busy) return; go.dataset.busy = '1'; go.disabled = true; err.textContent = '';
      try { await send(box.value.trim()); box.value = ''; box.style.height = ''; } catch (x) { err.textContent = x.message; go.disabled = false; } finally { delete go.dataset.busy; }
    } }, box, err, h('div', { class: 'actions' }, go, onCancel && h('button', { class: 'btn quiet', type: 'button', onclick: onCancel }, 'Cancel')));
  }

  // YouTube lets no app like a comment, so an emoji is sent as a reply, and the heart opens the comment where it can be liked
  const FACES = ['👍', '❤️', '😂', '😮', '👏'];
  function reactions(c, parent, done) {
    return h('div', { class: 'c-faces', role: 'group', 'aria-label': `Reply to ${c.author} with an emoji` }, FACES.map(f => h('button', { title: `Reply with ${f}. Everyone can see it`, onclick: async e => { const l = [...e.currentTarget.parentElement.querySelectorAll('button')]; l.forEach(b => { b.disabled = true; }); try { done(await call('postReply', parent || c.id, f)); } catch (x) { toast(x.message); l.forEach(b => { b.disabled = false; }); } } }, f)), h('button', { class: 'c-act', title: 'Opens this comment on YouTube in your browser', onclick: () => call('openExternal', `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}&lc=${encodeURIComponent(c.id)}`) }, 'Like it on YouTube'));
  }
  // “Read more” is there whenever some of the text is cut off, however wide the sidebar is
  const cut = new WeakMap(), sizes = new ResizeObserver(l => { for (const { target: t } of l) { const b = cut.get(t); if (b && t.clientHeight && !t.classList.contains('open')) b.hidden = t.scrollHeight <= t.clientHeight + 1; } });
  function comment(c, parent) {
    const text = h('p', { class: 'c-text' }, c.text), kids = h('div', { class: 'c-replies' }), slot = h('div');
    const expand = h('button', { class: 'c-act', hidden: true, 'aria-expanded': 'false', onclick: () => { const open = text.classList.toggle('open'); expand.textContent = open ? 'Show less' : 'Read more'; expand.setAttribute('aria-expanded', String(open)); } }, 'Read more'); cut.set(text, expand); sizes.observe(text);
    const reply = h('button', { class: 'c-act', onclick: () => {
      if (slot.firstChild) return slot.replaceChildren();
      slot.append(composer(`Reply to ${c.author}`, 'Reply', async t => { const r = await call('postReply', parent || c.id, t); slot.replaceChildren(); (parent ? node.parentElement : kids).append(comment(r, parent || c.id)); }, () => { slot.replaceChildren(); reply.focus(); })); slot.querySelector('textarea').focus();
    } }, 'Reply');
    const react = c.canReply === false ? null : h('button', { class: 'c-act', 'aria-expanded': 'false', onclick: () => { const open = slot.querySelector('.c-faces'); slot.replaceChildren(); react.setAttribute('aria-expanded', String(!open)); if (!open) { slot.append(reactions(c, parent, r => { slot.replaceChildren(); (parent ? node.parentElement : kids).append(comment(r, parent || c.id)); toast('Posted as a reply'); })); slot.querySelector('button').focus(); } } }, 'React');
    let next = null, loaded = false;
    const many = !parent && c.replies > 0 && h('button', { class: 'c-act', onclick: async () => {
      if (loaded && !next) { kids.hidden = !kids.hidden; many.textContent = kids.hidden ? label() : 'Hide replies'; return; }
      many.disabled = true; try { const r = await call('commentReplies', c.id, next); kids.append(...r.items.map(x => comment(x, c.id))); next = r.next; loaded = true; many.textContent = next ? 'More replies' : 'Hide replies'; } catch (e) { toast(e.message); } finally { many.disabled = false; }
    } });
    const label = () => c.replies === 1 ? '1 reply' : `${c.replies} replies`; if (many) many.textContent = label();
    const pic = h('span', { class: 'c-pic' }, (c.author.replace(/^@/, '')[0] || '?').toUpperCase()); if (c.avatar) pic.append(h('img', { src: c.avatar, alt: '', loading: 'lazy', onerror: e => e.target.remove() }));
    if (c.channelId) { pic.classList.add('chan'); pic.title = `Open ${c.author}`; pic.addEventListener('click', () => onChannel({ id: c.channelId, name: c.author })); }
    const node = h('div', { class: 'comment' }, pic, h('div', {}, h('div', { class: 'c-who' }, c.channelId ? h('a', { class: 'chan', title: `Open ${c.author}`, onclick: () => onChannel({ id: c.channelId, name: c.author }) }, h('b', {}, c.author)) : h('b', {}, c.author), h('span', {}, c.when)), text, h('div', { class: 'c-acts' }, c.likes > 0 && h('span', { class: 'c-likes', role: 'img', title: c.likes === 1 ? '1 like' : `${c.likes.toLocaleString('en-US')} likes`, 'aria-label': c.likes === 1 ? '1 like' : `${c.likes.toLocaleString('en-US')} likes` }, `❤️ ${c.likes.toLocaleString('en-US')}`), expand, c.canReply !== false && reply, react, many), slot, kids));
    return node;
  }
  let own = { id: null, list: [] }; const fit = () => { parts = video && own.id === video.id ? own.list : []; partTab.hidden = parts.length < 2; };
  return { el, chapters(id, list) { own = { id, list }; fit(); if (tab === 'chapters') show(parts.length > 1 ? 'chapters' : 'comments'); }, at(t) { now = t; light(); },
    load(v) { if (video?.id === v.id) return; video = v; now = 0; fit(); show(tab === 'chapters' && parts.length < 2 ? 'comments' : tab); }, retry() { if (video) show(tab); } };
}
