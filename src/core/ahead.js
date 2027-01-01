'use strict';
// Gets the next episode going while this one still plays, so a slow torrent has a head start.
// d: { find(item, video) → play, warm(stream, { episode, bytes, signal, held }) → { ok }, now(hash) → stats, health }
module.exports = function createAhead(d) {
  let cur = null, held = false; const keyOf = (item, video) => `${item?.ref}|${video?.id || ''}`, FRESH = 3 * 3600e3;
  const stop = () => { cur?.stop?.abort(); };
  // Watches one torrent the way the player does, and gives up on it for the same reasons
  async function tryOne(s, play, job) {
    const own = new AbortController(), off = () => own.abort(); job.stop.signal.addEventListener('abort', off, { once: true }); const t = { kind: s.kind, size: s.size, resolution: s.resolution, seeds: s.seeds }; let bad = null;
    const look = s.kind === 'torrent' ? setInterval(async () => { if (held) { t.health = null; return; } const h = d.health.look(t, 'start', await d.now(s.infoHash)); if (h.left === 0) { bad = h.state; own.abort(); } }, 2000) : setTimeout(off, 20000);
    try { const bytes = Math.min(150e6, Math.max(15e6, d.health.need(s) * 1e6 / 8 * 180)); return (await d.warm(s, { episode: play.episode, bytes, signal: own.signal, held: () => held }))?.ok ? 'ready' : bad || 'failed'; } catch { return bad || 'failed'; } finally { clearInterval(look); clearTimeout(look); job.stop.signal.removeEventListener('abort', off); }
  }
  async function load(item, video) {
    const key = keyOf(item, video); if (cur?.key === key && (cur.state !== 'none') && Date.now() - cur.at < FRESH) return { state: cur.state }; stop(); held = false; const job = cur = { key, state: 'loading', at: Date.now(), stop: new AbortController() };
    try {
      const play = await d.find(item, video); if (cur !== job) return { state: 'none' }; const dead = new Set(); let slow = null, n = 0; job.play = play; job.dead = dead;
      for (const s of play.list.filter(s => ['torrent', 'direct'].includes(s.kind) && !s.poor && !s.waiting && s.ep !== -1)) {
        if (n >= 5 || job.stop.signal.aborted) break; if (dead.has(s.infoHash)) continue; n++; const r = await tryOne(s, play, job); if (job.stop.signal.aborted) break;
        if (r === 'ready') { play.list = [s, ...play.list.filter(x => x !== s)]; job.state = 'ready'; return { state: 'ready' }; } if (r === 'slow') slow ||= s; if (s.infoHash) dead.add(s.infoHash);
      }
      const last = x => x === slow ? 0 : dead.has(x.infoHash) ? 2 : 1; play.list = [...play.list].sort((a, b) => (a.ep === -1) - (b.ep === -1) || last(a) - last(b)); // sort keeps the order within each group
      job.state = job.stop.signal.aborted ? 'none' : 'tried';
    } catch { job.state = 'none'; } return { state: job.state };
  }
  // Hands over what was prepared, if it is for this very episode
  function take(item, video) { const j = cur; if (!j || j.key !== keyOf(item, video)) { stop(); if (cur) cur = null; return null; } const ok = j.play && Date.now() - j.at < FRESH; j.stop.abort(); cur = null; if (ok && j.state !== 'ready' && j.dead?.size) j.play.list = [...j.play.list].sort((a, b) => (a.ep === -1) - (b.ep === -1) || j.dead.has(a.infoHash) - j.dead.has(b.infoHash)); return ok ? j.play : null; }
  return { load, take, stop, forget: () => { stop(); cur = null; }, hold: on => { held = !!on; } };
};
