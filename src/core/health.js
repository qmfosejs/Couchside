'use strict';
// Says in plain words why a video is not playing yet, and when it is better to move on to another copy.
const people = n => n === 1 ? '1 person' : `${n} people`, speed = m => m >= 10 ? `${Math.round(m)} Mbps` : `${Math.max(0.1, m).toFixed(1)} Mbps`;
// About how fast a video has to arrive
const need = t => t.size > 0 && t.duration > 300 ? t.size * 8 / t.duration / 1e6 : t.resolution >= 2160 ? 18 : t.resolution >= 1080 ? 5 : 2.5;
// t: { kind, from, seeds, size, duration, resolution, health }  phase: 'start' or 'stall'  st: { peers, sending, mbps } or null
// Returns { state, text, left }: left is the seconds until giving up on this copy, or null while it is worth waiting
function look(t, phase, st, now = Date.now()) {
  const start = phase === 'start', h = t.health; let state, text, wait;
  if (t.kind !== 'torrent') { state = 'host'; const who = t.from || 'The place this video comes from'; text = start ? `${who} has not answered yet` : `${who} stopped sending the video`; wait = start ? 25 : 14; }
  else if (!st) { state = 'none'; text = 'Opening the torrent'; wait = 25; }
  else if (!st.sending && !(st.peers > 0)) { state = 'empty'; text = start ? 'Looking for people who share this torrent. Nobody has answered yet' : 'Bad connection to the torrent: everyone sharing it is gone'; wait = start ? 20 : 12; }
  else if (st.mbps < 0.05) { state = 'silent'; text = `Bad connection to the torrent: found ${people(st.peers)}, but nobody is sending`; wait = start ? 20 : 12; }
  else if (st.mbps < need(t) * 0.7) { state = 'slow'; text = `The torrent is slow: ${speed(st.mbps)} from ${people(st.sending || st.peers)}. This video needs about ${speed(need(t))}`; wait = start ? 40 : 22; }
  else { state = 'good'; text = start ? `Getting the video: ${speed(st.mbps)} from ${people(st.sending || st.peers)}` : `Catching up: ${speed(st.mbps)} from ${people(st.sending || st.peers)}`; wait = null; }
  // Going from bad to another kind of bad does not start the wait over, only real progress does
  const bad = s => s !== 'good', next = t.health = h && h.phase === phase && bad(h.state) === bad(state) && now - h.last < 6000 ? { ...h, state, last: now } : { phase, state, since: now, last: now };
  return { state, text, left: wait === null ? null : Math.max(0, Math.ceil(wait - (now - next.since) / 1000)) };
}
const WHY = { host: 'the last one stopped answering', none: 'the torrent did not open', empty: 'nobody was sharing the last one', silent: 'nobody was sending the last one', slow: 'the last one was too slow', good: 'the last one did not start' };
module.exports = { look, need, WHY };
