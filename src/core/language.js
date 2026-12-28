'use strict';
// Works out which copies of a title are likely to be in the language someone wants, from how they are labeled.
const COUNTRY = { japan: 'ja', 'south korea': 'ko', korea: 'ko', china: 'zh', taiwan: 'zh', 'hong kong': 'zh', france: 'fr', germany: 'de', 'west germany': 'de', austria: 'de', spain: 'es', mexico: 'es', argentina: 'es', colombia: 'es', chile: 'es', italy: 'it', brazil: 'pt', portugal: 'pt', india: 'hi', turkey: 'tr', 'türkiye': 'tr', denmark: 'da', sweden: 'sv', norway: 'no', finland: 'fi', iceland: 'is', poland: 'pl', russia: 'ru', netherlands: 'nl', iran: 'fa', israel: 'he', thailand: 'th', greece: 'el', 'united states': 'en', 'united states of america': 'en', usa: 'en', us: 'en', 'united kingdom': 'en', uk: 'en', canada: 'en', australia: 'en', 'new zealand': 'en', ireland: 'en' };
function original(meta, type) {
  const c = String([].concat(meta?.country || [])[0] || '').split(',')[0].trim().toLowerCase();
  if (COUNTRY[c]) return COUNTRY[c];
  return type === 'anime' || /^(kitsu|mal|anilist|anidb):/.test(meta?.id || '') ? 'ja' : null;
}
const FLAGS = { '🇬🇧': 'en', '🇺🇸': 'en', '🇯🇵': 'ja', '🇰🇷': 'ko', '🇨🇳': 'zh', '🇹🇼': 'zh', '🇫🇷': 'fr', '🇩🇪': 'de', '🇪🇸': 'es', '🇲🇽': 'es', '🇮🇹': 'it', '🇵🇹': 'pt', '🇧🇷': 'pt', '🇷🇺': 'ru', '🇮🇳': 'hi', '🇹🇷': 'tr', '🇵🇱': 'pl', '🇳🇱': 'nl', '🇺🇦': 'uk', '🇸🇪': 'sv', '🇩🇰': 'da', '🇳🇴': 'no', '🇫🇮': 'fi' };
const WORDS = { en: /\b(english|eng)\b/, ja: /\b(japanese|jpn|jap)\b/, ko: /\b(korean|kor)\b/, zh: /\b(chinese|mandarin|cantonese)\b/, fr: /\b(french|truefrench|vff|vostfr)\b/, de: /\b(german|deutsch)\b/, es: /\b(spanish|castellano|latino)\b/, it: /\b(italian|ita)\b/, pt: /\b(portuguese|dublado)\b/, ru: /\b(russian|rus|lostfilm|newstudio|coldfilm|baibako|alexfilm|hdrezka|jaskier|anilibria|anidub|rutracker)\b|[а-яё]{4,}/, hi: /\bhindi\b/, ta: /\btamil\b/, te: /\btelugu\b/, tr: /\bturkish\b/, pl: /\bpolish\b/ };

function hints(raw) {
  let t = String(raw).toLowerCase().replace(/[._]/g, ' '); const langs = new Set(); let subbed = false;
  // "English subs" says nothing about the sound, so those words are taken out first
  t = t.replace(/\b(?:multi(?:ple)?|dual|english|eng|e|soft|hard|fan)?[\s-]*(?:subs|subbed|sub|subtitles?|subtitled|esubs?|msubs?)\b(?!\w)/g, () => { subbed = true; return ' '; });
  if (/\b(subsplease|erai-raws|horriblesubs)\b/.test(t)) subbed = true;
  for (const [f, l] of Object.entries(FLAGS)) if (raw.includes(f)) langs.add(l);
  for (const [l, re] of Object.entries(WORDS)) if (re.test(t)) langs.add(l);
  const dual = /\bdual\b|\bmulti\b(?![\s-]*season)/.test(t) || langs.has('ru') && /\b(original|orig)\b/.test(t);
  if (/\bdub(bed)?\b/.test(t) && !langs.size) langs.add('en');
  return { langs: [...langs], dual, dub: /\bdub(bed)?\b/.test(t), subbed };
}
// 2: labeled as having it, 1: no label either way, 0: labeled as something else
function fit(h, mode, og) {
  const want = mode === 'original' ? og : 'en'; if (!want) return h.langs.length && !h.dual && og === null ? (h.langs.includes('en') ? 1 : 0) : 1;
  if (og === 'en' || !og) return h.langs.length && !h.langs.includes('en') && !h.dual ? 0 : 1;
  if (h.dual) return 2;
  if (h.dub && h.langs.includes('en')) return want === 'en' ? 2 : h.langs.includes(want) ? 2 : 0;
  if (h.langs.includes(want)) return 2;
  if (h.langs.length) return 0;
  if (h.subbed) return want === og ? 2 : 0;
  return 1;
}
module.exports = { original, hints, fit };
