'use strict';
// Asks the YouTube app on a TV to play a video, the way YouTube's own cast button does.
// The TV gives its screen name, YouTube gives a pass for that screen, and the video is set through it.
const crypto = require('crypto');
const BASE = 'https://www.youtube.com/api/lounge/', ME = { device: 'REMOTE_CONTROL', id: crypto.randomBytes(13).toString('hex'), name: 'Couchside', 'mdx-version': '3', pairing_type: 'cast', app: 'android-phone-13.14.55' };
const NO = 'YouTube did not pass the video on to the TV. Try again in a moment.';
async function post(path, query, body, pass) {
  let r; try { r = await fetch(`${BASE}${path}${query ? '?' + new URLSearchParams(query) : ''}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...(pass && { 'x-youtube-loungeid-token': pass }) }, body: new URLSearchParams(body).toString(), signal: AbortSignal.timeout(12e3) }); } catch { throw new Error(NO); }
  if (!r.ok) throw new Error(NO); return r.text();
}
async function play(screen, id, time = 0) {
  let pass; try { pass = JSON.parse(await post('pairing/get_lounge_token_batch', null, { screen_ids: screen })).screens[0].loungeToken; } catch { /* told below */ } if (!pass) throw new Error(NO);
  const hello = await post('bc/bind', { RID: 0, VER: 8, CVER: 1 }, ME, pass), sid = /"c","(.*?)","/.exec(hello)?.[1], group = /"S","(.*?)"\]/.exec(hello)?.[1]; if (!sid || !group) throw new Error(NO);
  await post('bc/bind', { SID: sid, gsessionid: group, RID: 1, VER: 8, CVER: 1 }, { req0__sc: 'setPlaylist', req0_videoId: id, req0_listId: '', req0_currentTime: String(Math.max(0, Math.floor(time) || 0)), req0_currentIndex: '-1', req0_audioOnly: 'false', count: '1' }, pass);
}
module.exports = { play };
