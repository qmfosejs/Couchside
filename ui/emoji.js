// The emoji button in a chat: a small sheet of the ones people use most, with this profile's last ones first.
import { h, icon } from './lib.js';
const SETS = [
  ['Faces', '😂 laughing,🤣 rolling with laughter,😀 grinning,😄 happy,😁 beaming,😅 nervous laugh,😊 smiling,🙂 slight smile,😉 wink,😍 heart eyes,🥰 loved,😘 kiss,😎 cool,🤩 starstruck,🥳 party,😋 yum,😜 silly,🤪 goofy,🤔 thinking,🤨 suspicious,😏 smirk,🙄 eye roll,😬 grimace,😴 asleep,🥱 yawning,😮 surprised,😱 screaming,🤯 mind blown,😳 blushing,🥺 pleading,😢 sad,😭 crying,😤 huffing,😡 angry,🤢 sick,🤠 cowboy,🤓 nerd,👻 ghost,💀 dead,🤖 robot,👽 alien,🤡 clown'],
  ['Hands and hearts', '👍 thumbs up,👎 thumbs down,👏 clapping,🙌 hands up,🙏 please or thanks,👋 waving,🤝 handshake,✌️ peace,🤞 fingers crossed,🤘 rock on,👌 okay,💪 strong,👀 looking,🤷 shrug,🤦 facepalm,❤️ red heart,🧡 orange heart,💛 yellow heart,💚 green heart,💙 blue heart,💜 purple heart,🖤 black heart,💔 broken heart,💯 hundred,🔥 fire,✨ sparkles,⭐ star,🎉 celebration'],
  ['Watching and music', '🍿 popcorn,🎬 movie,📺 television,🎥 film camera,🎟️ ticket,🎧 headphones,🎵 music,🎸 guitar,🎤 microphone,🎮 game,⚽ soccer,🏀 basketball,🏈 football,🏆 trophy,🛋️ couch,⏰ alarm,🌙 moon,☀️ sun,🌧️ rain,❄️ snow'],
  ['Food and animals', '🍕 pizza,🍔 burger,🍟 fries,🌮 taco,🍣 sushi,🍜 noodles,🍩 donut,🍪 cookie,🍫 chocolate,🍦 ice cream,☕ coffee,🍺 beer,🍷 wine,🥤 soda,🐶 dog,🐱 cat,🐻 bear,🦊 fox,🐸 frog,🐵 monkey,🦖 dinosaur,🦈 shark,🐢 turtle,🦄 unicorn']
].map(([name, l]) => [name, l.split(',').map(x => { const i = x.indexOf(' '); return [x.slice(0, i), x.slice(i + 1)]; })]), NAMES = new Map(SETS.flatMap(s => s[1]));
const key = who => `emoji:${who}`, last = who => { try { return JSON.parse(localStorage.getItem(key(who)) || '[]').filter(e => NAMES.has(e)).slice(0, 16); } catch { return []; } };
// One to three emojis and nothing else: shown large, like texting does
export const only = t => { const s = String(t || '').replace(/\s+/g, ''); return !!s && /^(\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D)+$/u.test(s) && [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s)].length <= 3; };
// field: where they go. who: the profile. Returns the button and the place where the sheet opens
export function emoji(field, who) {
  const place = h('div', { class: 'emoji-place' }), btn = h('button', { class: 'icon emoji-btn', type: 'button', 'aria-label': 'Emojis', title: 'Emojis', 'aria-expanded': 'false', onclick: () => place.firstChild ? shut(true) : show() }, icon('smile'));
  const shut = back => { if (!place.firstChild) return false; place.replaceChildren(); btn.setAttribute('aria-expanded', 'false'); if (back) field.focus({ preventScroll: true }); return true; };
  const put = e => { const a = field.selectionStart ?? field.value.length, b = field.selectionEnd ?? a; if (field.value.length - (b - a) + e.length > field.maxLength) return; field.setRangeText(e, a, b, 'end'); try { localStorage.setItem(key(who), JSON.stringify([e, ...last(who).filter(x => x !== e)].slice(0, 16))); } catch { /* not kept then */ } };
  const show = () => { const mine = last(who).map(e => [e, NAMES.get(e)]); place.replaceChildren(h('div', { class: 'emojis', role: 'group', 'aria-label': 'Emojis' }, [...mine.length ? [['Last used', mine]] : [], ...SETS].map(([n, l]) => h('div', {}, h('h3', {}, n), h('div', { class: 'emoji-grid' }, l.map(([e, name]) => h('button', { type: 'button', 'aria-label': name, title: name, onclick: () => put(e) }, e))))))); btn.setAttribute('aria-expanded', 'true'); place.querySelector('.emoji-grid button').focus({ preventScroll: true }); };
  return { btn, place, shut };
}
