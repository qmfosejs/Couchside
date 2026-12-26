'use strict';
// Works out which link in the chain is slow: the internet, an add-on, the service that sends the file, the torrent, or this PC.
const SERVICES = [[/torbox|tb-cdn/i, 'TorBox'], [/real-?debrid|rdb\.so/i, 'Real-Debrid'], [/all-?debrid/i, 'AllDebrid'], [/premiumize/i, 'Premiumize'], [/debrid-?link/i, 'Debrid-Link'], [/off-?cloud/i, 'Offcloud'], [/easy-?debrid/i, 'EasyDebrid'], [/put\.?io/i, 'Put.io']];
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const serviceOf = (...urls) => { for (const u of urls) for (const [re, name] of SERVICES) if (u && re.test(u)) return name; return null; };
// Add-ons answer with a short clip that says what is wrong instead of the real file. Its name tells which
const CLIPS = [[/download_failed|failed_opening|failed_unexpected/i, 'failed'], [/downloading/i, 'fetching'], [/failed_access|blocked_access|invalid_token|unauthorized/i, 'account'], [/limits?_exceeded|quota/i, 'limit'], [/infringement/i, 'removed'], [/failed_rar/i, 'format']];
const clipOf = u => { let p = ''; try { p = new URL(u).pathname; } catch { } if (!/\/(videos|static|assets)\//i.test(p)) return null; return CLIPS.find(([re]) => re.test(p))?.[1] || null; };
// Megabits a second this version needs
const needs = t => t.size && t.duration > 60 ? t.size * 8 / t.duration / 1e6 : t.resolution >= 2160 ? 25 : t.resolution >= 1080 ? 9 : t.resolution >= 720 ? 5 : 3;
const mb = n => n >= 10 ? Math.round(n) : Math.round(n * 10) / 10;

// t: the version that was tried. net and file: { ok, mbps, ms, status, clip }. torrent: { peers, mbps }. Says which part is at fault, and what to do
function judge({ t, net, file, torrent, player }) {
  const need = t ? needs(t) : 9, from = t?.from || 'The service';
  if (net && !net.ok) return { part: 'internet', head: 'It is your internet', text: 'Couchside could not reach the internet at all. Check your Wi-Fi or restart your router.' };
  if (!t) return net?.mbps && net.mbps < need ? { part: 'internet', head: 'Your internet is slow right now', text: `It is getting ${mb(net.mbps)} Mbps. HD needs about 9 and 4K about 25.` } : { part: null, head: 'The basics are working', text: 'Play something that gives you trouble, then come back and check again. Couchside will test that exact video.' };
  if (t.kind === 'torrent') {
    if (player === false) return { part: 'player', head: 'It is the Stremio part on this PC', text: 'It opens torrents for Couchside and is not running. Make sure Stremio is installed, then restart Couchside.' };
    if (torrent && !torrent.peers) return { part: 'torrent', head: 'It is the torrent', text: 'Nobody is sharing this one right now, so there is nothing to download from. Press “Try another version” while watching.' };
    if (net?.mbps && net.mbps < need) return { part: 'internet', head: 'It is your internet speed', text: `This version needs about ${mb(need)} Mbps and you are getting ${mb(net.mbps)}. Pick a lower quality in Settings.` };
    if (torrent && torrent.mbps < need) return { part: 'torrent', head: 'It is the torrent', text: `${torrent.peers} ${torrent.peers === 1 ? 'person is' : 'people are'} sharing it, but only ${mb(torrent.mbps)} Mbps is coming in and it needs about ${mb(need)}. Your internet can do more. Another version may have more people sharing.` };
  } else if (file) {
    const say = { fetching: ['has not got this file yet', `${from} is still downloading it to its own servers. Wait a few minutes, or press “Try another version”.`], failed: ['could not get this file', 'It tried to fetch the torrent and gave up. Press “Try another version”.'], account: ['turned down your account', `Your ${from} key or plan was refused. Check that your subscription is active, then set the add-on up again with a new key.`], limit: ['says you reached a limit', `Your ${from} plan has a limit on downloads. Wait a while, or remove old ones on its website.`], removed: ['has blocked this file', 'It was taken down. Press “Try another version”.'], format: ['cannot open this kind of file', 'It is packed in a way that cannot be streamed. Press “Try another version”.'] }[file.clip];
    if (say) return { part: 'service', head: `${from} ${say[0]}`, text: say[1] };
    if (file.status === 401 || file.status === 403) return { part: 'service', head: `${from} refused to send it`, text: 'The link has expired or your account was turned down. Play it again to get a new link. If it keeps happening, check your account there.' };
    if (file.status === 404 || file.status === 410) return { part: 'service', head: 'That file is gone', text: `${from} no longer has it. Press “Try another version”.` };
    if (file.status === 429) return { part: 'service', head: `${from} is asking you to slow down`, text: 'Too many requests came from your account or address. Wait a few minutes.' };
    if (!file.ok) return { part: 'service', head: `It is ${from}`, text: file.status >= 500 ? `It answered with an error on its side (${file.status}). Nothing on your PC will fix that. Try again later, or another version.` : 'It did not answer. Your internet is fine, so the problem is on its side. Try again later, or another version.' };
    if (net?.mbps && net.mbps < need && !(file.mbps >= need)) return { part: 'internet', head: 'It is your internet speed', text: `This version needs about ${mb(need)} Mbps and you are getting ${mb(net.mbps)}. Pick a lower quality in Settings.` };
    if (file.mbps < need) return { part: 'service', head: `${from} is sending it too slowly`, text: `It is sending ${mb(file.mbps)} Mbps and this version needs about ${mb(need)}.${net?.mbps ? ` Your internet can do ${mb(net.mbps)}, so it is not you.` : ''} Try another version, or a lower quality in Settings.` };
    if (file.ms > 8000) return { part: 'service', head: `${from} is slow to start`, text: `It took ${Math.round(file.ms / 1000)} seconds to begin sending. After that the speed is fine, so give it a little longer.` };
  }
  if (t.converting && (t.stalls || t.state !== 'playing')) return { part: 'player', head: 'It is most likely this PC', text: 'The file arrives fast enough, but it is in a format this PC has to convert while you watch. Press “Try another version”.' };
  return { part: null, head: 'Everything is fast enough now', text: t.state === 'playing' && !t.stalls ? 'The last thing you played had no trouble.' : 'The problem seems to have passed, or it was only that version. Play it again, and press “Try another version” if it still struggles.' };
}
module.exports = { serviceOf, host, clipOf, needs, judge };
