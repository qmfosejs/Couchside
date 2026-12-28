'use strict';
// Which language a sound track is in, and how a TV is made to play the right one.
const TWO = { eng: 'en', jpn: 'ja', jap: 'ja', kor: 'ko', zho: 'zh', chi: 'zh', cmn: 'zh', spa: 'es', fra: 'fr', fre: 'fr', deu: 'de', ger: 'de', ita: 'it', por: 'pt', pob: 'pt', rus: 'ru', ukr: 'uk', hin: 'hi', ara: 'ar', tur: 'tr', pol: 'pl', nld: 'nl', dut: 'nl', swe: 'sv', dan: 'da', nor: 'no', nob: 'no', fin: 'fi', tha: 'th', heb: 'he', ell: 'el', gre: 'el', fas: 'fa', per: 'fa', isl: 'is', tam: 'ta', tel: 'te' };
const NAMES = [['uk', /\bukrainian\b|українськ/i], ['ru', /\b(russian|rus)\b|[а-яё]{3,}/i], ['en', /\b(english|eng)\b/i], ['ja', /\b(japanese|jpn|jap)\b|日本/i], ['ko', /\b(korean|kor)\b/i], ['es', /\b(spanish|castellano|latino)\b/i], ['fr', /\b(french|vff)\b/i], ['de', /\b(german|deutsch)\b/i], ['it', /\b(italian|ita)\b/i], ['pt', /\bportuguese\b/i], ['hi', /\bhindi\b/i], ['zh', /\b(chinese|mandarin|cantonese)\b/i]];
// lang: what the file says; label: the name of the track, which is often the only thing filled in
function langOf(lang, label = '') {
  let l = String(lang || '').toLowerCase().split(/[-_]/)[0]; l = TWO[l] || l; if (!/^[a-z]{2,3}$/.test(l) || /^(und|mis|mul|zxx)$/.test(l)) l = null;
  return l || NAMES.find(([, re]) => re.test(label))?.[0] || null;
}
const attr = (l, k) => new RegExp(`[:,]${k}=(?:"([^"]*)"|([^,]*))`, 'i').exec(l)?.slice(1).find(x => x !== undefined) ?? null;
const isSound = l => /^#EXT-X-MEDIA:/.test(l) && /[:,]TYPE=AUDIO(,|$)/i.test(l);
// The sound tracks a playlist offers, each once
function offered(text) {
  const out = []; for (const l of String(text).split(/\r?\n/)) { if (!isSound(l)) continue; const name = attr(l, 'NAME') || '', tag = attr(l, 'LANGUAGE') || ''; if (!out.some(x => x.name === name && x.tag === tag)) out.push({ name, tag, lang: langOf(tag, name), on: /[:,]DEFAULT=YES/i.test(l) }); }
  if (out.length && !out.some(x => x.on)) out[0].on = true; return out;
}
// The same playlist with only that track in it, so a TV has nothing else to start with
function only(text, pick) {
  const lines = String(text).split('\n'), is = l => (attr(l, 'NAME') || '') === pick.name && (attr(l, 'LANGUAGE') || '') === pick.tag, groups = new Set(lines.filter(l => isSound(l) && is(l)).map(l => attr(l, 'GROUP-ID')));
  return lines.filter(l => !isSound(l) || is(l) || !groups.has(attr(l, 'GROUP-ID'))).map(l => isSound(l) && is(l) ? l.replace(/,(DEFAULT|AUTOSELECT)=(YES|NO)/gi, '').replace(/(\r?)$/, ',DEFAULT=YES,AUTOSELECT=YES$1') : l).join('\n');
}
// The track to play. want: the language someone asked for; original: the title's own
function choose(list, want, original) {
  const main = list.filter(t => !/comment|descri/i.test(t.name || '')), l = main.length ? main : list; if (!l.length) return null;
  return want && l.find(t => t.lang === want) || original && l.find(t => t.lang === original) || l.find(t => t.lang === 'en') || l.find(t => t.on) || l[0];
}
// A language nobody asked for: neither the wanted one, nor the title's own, nor English
const stray = (heard, want, original) => !!heard && heard !== want && heard !== original && heard !== 'en';
module.exports = { langOf, offered, only, choose, stray };
