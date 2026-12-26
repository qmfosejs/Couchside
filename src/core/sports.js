'use strict';
// Sorts live channels and events into sports, by their groups, catalog and channel names.
const KINDS = [
  ['Football', /\b(nfl|ncaaf|cfb|american football|college football|super bowl|redzone|gridiron|xfl|ufl)\b/i],
  ['Basketball', /\b(basketball|nba|wnba|ncaab|euroleague|march madness)\b/i],
  ['Baseball', /\b(baseball|mlb|world series)\b/i],
  ['Hockey', /\b(hockey|nhl)\b/i],
  ['Soccer', /\b(soccer|futbol|f[uú]tbol|premier league|epl|efl|la ?liga|bundesliga|serie a|ligue 1|uefa|champions league|europa league|fifa|mls|liga mx|copa)\b/i],
  ['Fighting', /\b(ufc|mma|boxing|box|wwe|aew|wrestling|fight|fights|fighting|bellator|pfl|kickboxing|martial arts)\b/i],
  ['Racing', /\b(f1|formula ?(1|one|e|2|3)|nascar|motogp|motorsports?|moto|indycar|racing|supercross|motocross|superbike|wec|rally|grand prix)\b/i],
  ['Tennis', /\b(tennis|atp|wta|wimbledon|roland garros)\b/i],
  ['Golf', /\b(golf|pga|liv golf|masters tournament)\b/i],
  ['Cricket', /\b(cricket|ipl|t20|odi)\b/i],
  ['Rugby', /\b(rugby|six nations|nrl|afl|aussie rules)\b/i],
  ['More sports', /\b(olympics?|athletics|volleyball|handball|darts|snooker|cycling|swimming|gymnastics|lacrosse|softball|skiing|surfing|skateboarding|esports|horse racing|billiards|pool)\b/i],
];
const CHANNEL = /\b(sports?|espn\w*|fs1|fs2|bein|dazn|eurosport|setanta|supersport|tsn\d?|sportsnet|bally|nesn|msg|yes network|willow|stadium|cbs sports|tnt sports|sky sports|acc network|sec network|big ten|btn)\b|sports?\b/i;
const ORDER = [...KINDS.map(k => k[0]).filter(k => k !== 'More sports'), 'More sports', 'Sports channels'];
// peers: the other groups listed beside this one, which tell American football from soccer
function sportOf(text, peers = []) {
  text = String(text || ''); for (const [name, re] of KINDS) if (re.test(text)) return name;
  if (/\bfootball\b/i.test(text)) return peers.some(p => /american|nfl/i.test(p) && p !== text) ? 'Soccer' : 'Football';
  return CHANNEL.test(text) ? 'Sports channels' : null;
}
module.exports = { sportOf, ORDER };
