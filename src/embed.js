'use strict';
// What both YouTube players share: who Couchside says it is, how to see that YouTube refuses to play a video there, and the full page with only the video on it.
// YouTube wants an app on a computer to name itself as https:// and its app id. An address on this PC, as before, is turned down for most songs of the big labels.
const WHO = 'https://home.couchside.app/';
// The old error screen and the one from late 2026. A video that has started is never blocked
const BLOCKED = "(()=>{const e=[...document.querySelectorAll('.ytp-error,yt-player-interstitial-renderer')].some(x=>x.getClientRects().length),v=document.querySelector('video');return e&&!(v&&v.readyState>0)})()";
const watchPage = (id, at) => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}${at > 0 ? `&t=${Math.floor(at)}s` : ''}`, isWatch = u => /^https:\/\/www\.youtube\.com\/watch/.test(u);
module.exports = { WHO, BLOCKED, watchPage, isWatch };
