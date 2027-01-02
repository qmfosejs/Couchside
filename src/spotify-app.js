'use strict';
// What Couchside keeps about Spotify, in a file of its own next to the saved data. Backups, syncing with the phone and the copy made before an update never look at this file,
// so a sign-in cannot end up in any of them. The sign-in itself is locked to this PC by Windows; without that lock it is not written down at all.
const fs = require('fs'), path = require('path'), S = require('./core/spotify');
const FRESH = 2 * 60e3, AGAIN = 14 * 864e5, MOST = 60;
module.exports = function createSpotify({ dir, encrypt, decrypt, person, search, openBrowser, copy = () => { }, hasApp = () => false, front = () => { }, fetch: get = fetch, now = Date.now, port }) {
  const file = path.join(dir, 'spotify.json'); let data = null, soon = null; const live = new Map(), looking = new Map(), reading = new Map();
  const load = () => { if (data) return data; try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* none yet, or damaged: people connect again */ } if (!data || typeof data !== 'object' || !data.who || typeof data.who !== 'object') data = { v: 1, who: {} }; return data; };
  const save = () => { clearTimeout(soon); soon = null; const t = file + '.new'; try { fs.writeFileSync(t, JSON.stringify(load())); fs.renameSync(t, file); } catch (e) { console.error('spotify file', e.code || ''); } }, slow = () => { soon ||= setTimeout(save, 2500); soon.unref?.(); };
  const me = () => { const p = person(); if (!p) throw new Error('Choose a profile first.'); if (p.kid) throw new Error('Spotify is not on for this profile.'); return p.id; }, of = id => load().who[id] ||= {};
  const seal = (id, refresh) => { const s = encrypt(refresh); if (!s) throw new Error('Windows could not lock this sign-in, so it was not saved. Restart Couchside and try again.'); of(id).key = s; save(); };
  function account(id) { if (live.has(id)) return live.get(id); const w = of(id); let refresh = null; if (w.key) try { refresh = decrypt(w.key); } catch { /* another PC or another Windows account */ } if (!refresh) return null; const a = new S.Account({ client: w.client, refresh, save: r => { if (live.get(id) === a) seal(id, r); }, fetch: get, now }); live.set(id, a); return a; }
  const need = id => { const a = account(id); if (!a) throw new S.SpotifyError(of(id).key ? 'Windows could not open your Spotify sign-in. Connect again.' : 'Connect Spotify first.', 'expired'); return a; };
  // Signed out by Spotify: remembered, so the page offers to connect again instead of an empty shelf
  const watch = async (id, f) => { try { const r = await f(); if (of(id).problem) { delete of(id).problem; slow(); } return r; } catch (e) { if (e.code === 'expired') { live.delete(id); of(id).problem = 'expired'; save(); } throw e; } };
  const view = l => ({ id: l.id, name: l.name, by: l.by, count: l.count, art: l.art, ...(l.arts?.length > 1 && { arts: l.arts }), ...(l.closed && { closed: l.closed }) });
  const songOf = (t, f) => ({ track: t.id, title: t.title, artist: t.artists.join(', '), duration: t.duration, album: t.album, art: t.art, ...(f && (f.id ? { id: f.id } : { missing: true })) });
  async function lists(id, fresh) {
    const w = of(id); if (reading.has(id)) return reading.get(id); if (!fresh && w.all && now() - w.at < FRESH) return w.all;
    const p = watch(id, async () => { const a = need(id), l = w.liked ? [await a.liked()] : []; return [...l, ...await a.playlists()]; }).then(all => { if (!load().who[id]) return all; const was = new Map((w.all || []).map(l => [l.id, l])); w.all = all.map(l => ({ ...l, ...(was.get(l.id)?.closed && was.get(l.id).snap === l.snap && { closed: was.get(l.id).closed }) })); w.at = now(); w.chosen = (w.chosen || []).filter(x => all.some(l => l.id === x)); for (const k of Object.keys(w.songs || {})) if (!w.chosen.includes(k)) delete w.songs[k]; save(); return w.all; }).finally(() => reading.delete(id)); reading.set(id, p); return p;
  }
  // The songs of one list. Read again only when Spotify says the list changed
  async function tracks(id, list) {
    const w = of(id), l = (await lists(id).catch(e => { if (w.songs?.[list]) return w.all || []; throw e; })).find(x => x.id === list); if (!l || !(w.chosen || []).includes(list)) throw new Error('This playlist is not on your shelf.'); const k = (w.songs ||= {})[list]; if (k && k.snap === l.snap && l.snap) return k.tracks;
    try { const t = await watch(id, () => list === S.LIKED ? need(id).likedTracks(k?.tracks, Number(/^\d+/.exec(k?.snap || '')?.[0]) || k?.tracks?.length) : need(id).tracks(list)); if ((w.chosen || []).includes(list)) { w.songs[list] = { snap: l.snap, tracks: t }; delete l.closed; save(); } return t; } catch (e) { if (k) return k.tracks; if (e.code === 'closed') { l.closed = e.message; save(); } throw e; }
  }
  // The video of a song, remembered once found. What was not found is looked for again after two weeks
  function find(id, t) {
    const w = of(id), f = (w.found ||= {})[t.id]; if (f && (f.id || now() - f.at < AGAIN)) return Promise.resolve(f); if (looking.has(t.id)) return looking.get(t.id);
    const p = S.match(t, async q => (await search(q)).filter(v => !f?.no?.includes(v.id))).then(v => { const x = v ? { id: v.id, channel: String(v.channel || '').slice(0, 100), channelId: v.channelId || null, duration: v.duration || 0, at: now() } : { at: now() }; if (f?.no) x.no = f.no; w.found[t.id] = x; const all = Object.keys(w.found); if (all.length > 6000) delete w.found[all[0]]; slow(); return x; }).finally(() => looking.delete(t.id)); looking.set(t.id, p); return p;
  }
  const api = {
    spotifyState() { const w = of(me()), a = !!account(me()); return { client: w.client || null, redirect: S.REDIRECT, connected: a && w.problem !== 'expired', again: !!w.key && (!a || w.problem === 'expired'), more: a && w.problem !== 'expired' && !w.liked, name: w.name || null, chosen: (w.chosen || []).length }; },
    async spotifyConnect(client) {
      const id = me(), w = of(id); client = String(client || w.client || '').trim(); const got = await S.connect(client, openBrowser, { fetch: get, ...(port !== undefined && { port }) }); front(); if (!got) return false; if (!load().who[id] || person()?.id !== id) throw new Error('The profile changed while you were connecting. Try again.');
      const a = new S.Account({ client, refresh: got.refresh, fetch: get, now, save: r => { if (live.get(id) === a) seal(id, r); } }); a.access = got.access; a.until = got.until; const name = await a.me(); if (w.name && w.name !== name) { delete w.chosen; delete w.songs; } seal(id, a.refresh); if (got.liked && !w.liked && w.chosen?.length) w.chosen = [S.LIKED, ...w.chosen.filter(x => x !== S.LIKED)]; Object.assign(w, { client, name, liked: got.liked }); delete w.problem; delete w.all; live.set(id, a); save(); return true;
    },
    spotifyCancel: () => S.cancel(),
    // The key is thrown away here. Spotify has no address where an app can end it, so the page says where the person can
    spotifyOut() { const id = me(), client = of(id).client; live.delete(id); load().who[id] = client ? { client } : {}; save(); return true; },
    async spotifyLists(fresh) { const id = me(), l = await lists(id, !!fresh), c = new Set(of(id).chosen || []); return l.map(x => ({ ...view(x), on: c.has(x.id) })); },
    async spotifyChoose(ids) { const id = me(), w = of(id), all = await lists(id); w.chosen = [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter(x => all.some(l => l.id === x)).slice(0, MOST); for (const k of Object.keys(w.songs || {})) if (!w.chosen.includes(k)) delete w.songs[k]; save(); return w.chosen.length; },
    // What is on the shelf. Without internet the last one is shown, with the reason
    // quick: what is known already, without asking Spotify first
    async spotifyShelf(quick) { const id = me(), w = of(id), s = api.spotifyState(); if (!s.connected) return { ...s, lists: [] }; let problem = null; if (!quick || !w.all) try { await lists(id); } catch (e) { problem = e.message; } const by = new Map((w.all || []).map(l => [l.id, l])), t = api.spotifyState(); return { ...t, problem, lists: t.connected ? (w.chosen || []).map(x => by.get(x)).filter(Boolean).map(view) : [] }; },
    async spotifySongs(list, quick) { const id = me(), k = quick && (of(id).chosen || []).includes(String(list)) && of(id).songs?.[String(list)]; if (quick && !k) return null; const t = k ? k.tracks : await tracks(id, String(list)), f = of(id).found || {}; return t.map(x => songOf(x, f[x.id])); },
    // → the song as the Music page plays it, or null when YouTube does not have it
    async spotifyFind(list, track) { const id = me(), same = x => x.id === track, t = (of(id).chosen || []).includes(String(list)) && of(id).songs?.[String(list)]?.tracks.find(same) || (await tracks(id, String(list))).find(same); if (!t) throw new Error('This song is no longer in the playlist.'); const f = await find(id, t); return f.id ? { id: f.id, title: t.title.slice(0, 140), artist: t.artists[0], duration: f.duration || t.duration, thumb: `https://i.ytimg.com/vi/${f.id}/hqdefault.jpg`, channel: f.channel, channelId: f.channelId, track: t.id, list: String(list) } : null; },
    // A video that does not play anywhere: not used again for this song. → another one, or null
    async spotifyOther(list, track, video) { const f = (of(me()).found ||= {}); f[track] = { at: 0, no: [...new Set([...f[track]?.no || [], String(video)])].slice(-6) }; return api.spotifyFind(list, track); },
    spotifyDashboard: () => openBrowser('https://developer.spotify.com/dashboard'), spotifyCopy: () => { copy(S.REDIRECT); return true; },
    // In Spotify's own app when it is on this PC, otherwise on the website
    async spotifyOpen(list) { if (hasApp()) try { await openBrowser(APP(list)); return 'app'; } catch { /* it was removed */ } await openBrowser(LISTS(list)); return 'web'; },
  };
  const APP = l => l === S.LIKED ? 'spotify:collection:tracks' : l && S.LIST.test(l) ? `spotify:playlist:${l}` : 'spotify:';
  const LISTS = l => l === S.LIKED ? 'https://open.spotify.com/collection/tracks' : l && S.LIST.test(l) ? `https://open.spotify.com/playlist/${l}` : 'https://open.spotify.com/';
  return { api, forget(id) { live.delete(id); if (load().who[id]) { delete data.who[id]; save(); } }, flush: () => { if (soon) save(); }, file };
};
