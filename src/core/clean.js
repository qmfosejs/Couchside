'use strict';
// The one cleaner. Whatever Couchside writes in a log, puts in a problem report or says in an error goes through here first.
// It is never used on what people send each other: friend codes, invites and party links look like secrets, and have to arrive whole.
const { secret } = require('./vault');
const WORDS = [
  [/\benc:[A-Za-z0-9+/=]{8,}/g, '(code)'], [/\blnk:[0-9a-f]{32}\b/g, '(code)'], [/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>)]+/gi, '(address)'], [/\bmagnet:\?\S+/gi, '(address)'], [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '(email)'], [/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '(address)'], [/\b(?:[0-9a-f]{0,4}:){3,7}[0-9a-f]{0,4}\b/gi, '(address)'],
  [/(?:[a-z]:)?[\\/]+(?:users|home|documents and settings)[\\/]+[^\r\n"'<>|]*/gi, '(folder)'], [/\b[a-z]:\\[^\r\n"'<>|]*/gi, '(folder)'], [/"[^"\r\n]*"|“[^”\r\n]*”|`[^`\r\n]*`/g, '(text)'], [/'[^'\r\n]{25,}'/g, '(text)'],
  [/\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|tv|app|club|fun|me|dev|xyz|co|sh|to|cc|info|link|space|online|site)\b(?:[/:]\S*)?/gi, '(address)'], [/\btt\d{5,10}\b/g, '(title)'], [/\b(?:api[_-]?key|key|token|pass(?:word)?|auth|secret|sid|session)\s*[=:]\s*[^\s,;&|]+/gi, '(code)'], [/\b(?!ERR_[A-Z_]+\b)[\w-]{20,}\b/g, '(code)'], [/\b\d{5,}\b/g, '(number)'],
];
// For notes about a problem: nothing personal is left, and a title counts as personal
const clean = (t, n = 220) => { t = String(t ?? '').slice(0, 4000).replace(/[\u0000-\u001f\u007f]+/g, ' '); for (const [a, b] of WORDS) t = t.replace(a, b); return t.replace(/\s+/g, ' ').trim().slice(0, n); };
// For what a person reads on the screen: the words and the name of a site stay, only what could open an account goes
const LONG = /[A-Za-z0-9_-]{16,}/, tell = t => String(t ?? '').slice(0, 4000)
  .replace(/\b(https?|stremio|magnet|wss?):(?:\/\/)?[^\s"'<>]+/gi, a => { if (/^magnet:/i.test(a)) return 'magnet:…'; const m = /^([a-z]+:\/\/)(?:[^/?#@]*@)?([^/?#]*)([^?#]*)([?#].*)?$/i.exec(a); if (!m) return a; const own = /@/.test(a.slice(0, a.indexOf(m[2]) + 1)) || !!m[4] || /[=|]|%3d|%7c/i.test(m[3]) || secret((/^.*?\/manifest\.json/i.exec(a) || [''])[0]) || m[3].split('/').some(f => LONG.test(f) && /\d/.test(f)); return own ? `${m[1]}${m[2]}/…` : a; })
  .replace(/\benc:[A-Za-z0-9+/=]{8,}/g, '…').replace(/\blnk:[0-9a-f]{32}\b/g, '…').replace(/\b(api[_-]?key|token|password|secret)(\s*[=:]\s*)[^\s,;&|"']{6,}/gi, '$1$2…');
// For the console, which also takes whole errors. Where in Couchside's code it happened stays readable
const plain = x => { if (x instanceof Error) return [`${x.name}: ${clean(x.message, 600)}`, ...String(x.stack || '').split('\n').filter(l => /^\s+at /.test(l)).slice(0, 8).map(l => l.replace(/(\()?(?:file:\/\/)?(?:[A-Za-z]:)?[^\s()]*[\\/]((?:src|ui|core|app)[\\/][^\s()]+)/g, '$1$2').replace(/\b[A-Za-z]:\\[^\s()]*|\/(?:home|Users)\/[^\s()]*/g, '(folder)'))].join('\n'); return typeof x === 'string' ? clean(x, 600) : typeof x === 'number' || typeof x === 'boolean' || x == null ? x : clean(JSON.stringify(x), 600); };
module.exports = { clean, tell, plain };
