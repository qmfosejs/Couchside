'use strict';
// What a kid profile may see: chosen ratings, an age range, chosen services, and a YouTube made of channels a parent picked.
const { ALL } = require('./ratings');
const PRESETS = [{ id: 'little', name: 'Little ones', from: 2, to: 5, ratings: ['G', 'TV-Y', 'TV-G'] }, { id: 'kids', name: 'Kids', from: 6, to: 9, ratings: ['G', 'PG', 'TV-Y', 'TV-G', 'TV-Y7'] }, { id: 'big', name: 'Big kids', from: 9, to: 12, ratings: ['G', 'PG', 'TV-Y', 'TV-G', 'TV-Y7', 'TV-PG'] }, { id: 'teens', name: 'Teens', from: 13, to: 16, ratings: ['G', 'PG', 'PG-13', 'TV-Y', 'TV-G', 'TV-Y7', 'TV-PG', 'TV-14'] }];
// The ages each rating is usually made for, which is not the same as who is allowed to watch it
const FOR = { 'TV-Y': [1, 6], 'TV-G': [3, 10], 'TV-Y7': [6, 12], 'TV-PG': [8, 15], 'TV-14': [13, 18], 'TV-MA': [17, 18], G: [3, 11], PG: [6, 14], 'PG-13': [12, 18], R: [17, 18], 'NC-17': [18, 18] };
const SMALL = /\b(toddlers?|preschool(ers?)?|pre-school|bab(y|ies)|nursery|potty|alphabet|abcs?|peppa|paw patrol|blippi|cocomelon|teletubbies|mickey mouse clubhouse|bubble guppies|daniel tiger|ms\.? rachel|baby shark|pocoyo|pinkfong)\b/i;
// How well a title suits the age range: 0 is made for someone else, higher is better
function suits({ name, description }, rating, { from, to }) {
  let [a, b] = FOR[rating] || [0, 18]; if (SMALL.test(`${name} ${description || ''}`)) [a, b] = [1, 5]; const over = Math.min(b, to) - Math.max(a, from) + 1; if (over <= 0) return 0; return over / (to - from + 1) + (a >= from - 2 ? 0.5 : 0);
}

// ---- topics ----
const C = (id, name, from, to) => ({ id, name, from, to });
const TOPICS = [
  { id: 'learn', name: 'Learning', match: /\b(learn|educational|school|teach|alphabet|letters|numbers|curious|curiosity)\b/i, channels: [C('UCG2CL6EUjG8TVT1Tpl9nJdg', 'Ms Rachel', 1, 4), C('UCoookXUzPciGrEZEXmh4Jjg', 'Sesame Street', 2, 5), C('UC5PYHgAzJ1wLEidB58SK6Xw', 'Blippi', 2, 6), C('UCVcQH8A634mauPrGbWs7QlQ', 'Jack Hartmann', 4, 7), C('UCrNnk0wFBnCS1awGjq_ijGQ', 'PBS KIDS', 3, 8), C('UCfPyVJEBD7Di1YYjTdS2v8g', 'Homeschool Pop', 6, 11), C('UCsooa4yRKGN_zEE8iknghZA', 'TED-Ed', 11, 18)] },
  { id: 'science', name: 'Science and space', match: /\b(science|scientist|space|planets?|astronaut|galaxy|robots?|invent(or|ion)s?|experiments?|dinosaurs?|universe)\b/i, channels: [C('UCRFIPG2u1DxKLNuE3y2SjHA', 'SciShow Kids', 5, 9), C('UCONtPx56PSebXJOxbFv-2jQ', 'Crash Course Kids', 8, 12), C('UCB7u3w8o8Tu8ve1LBfIvtkA', 'Peekaboo Kidz', 6, 11), C('UCebMFnw6WxozGmqGekJHOJg', 'Free School', 7, 12), C('UCLA_DiR1FfKNvjuUpBHmylQ', 'NASA', 10, 18)] },
  { id: 'nature', name: 'Animals and nature', match: /\b(animals?|wildlife|nature|ocean|jungle|forest|zoo|birds?|sharks?|whales?|dogs?|puppy|puppies|cats?|horses?|penguins?|lions?|bears?|reef|safari)\b/i, channels: [C('UCXVCgDuD_QCkI7gTKU7-tpg', 'Nat Geo Kids', 6, 12), C('UCxEmDFo1yUbbxjEb9RjitVA', 'Wild Kratts', 5, 10), C('UC6E2mP01ZLH_kbAyeazCNdg', 'Brave Wilderness', 8, 16)] },
  { id: 'math', name: 'Math', match: /\b(math|numbers|counting|puzzles?)\b/i, channels: [C('UCPlwvN0w4qFSP1FllALB92w', 'Numberblocks', 3, 7), C('UCBuMwlP7kHkNxdPAqtFSJTw', 'Math Antics', 9, 15)] },
  { id: 'stories', name: 'Stories', match: /\b(fairy ?tales?|storybook|fable|book series|magical?|princess|dragons?|wizards?)\b/i, channels: [C('UCnBdzaRy-Ky9Vh54XJlFz1Q', 'Storyline Online', 4, 9)] },
  { id: 'art', name: 'Art and making', match: /\b(draw(ing)?|paint(ing|er)?|art|craft|baking|cooking|build(ing)?|lego)\b/i, channels: [C('UC5XMF3Inoi8R9nSI8ChOsdQ', 'Art for Kids Hub', 4, 12)] },
  { id: 'move', name: 'Move and dance', match: /\b(danc(e|ing)|ballet|sports?|soccer|basketball|gymnast|skat(e|ing))\b/i, channels: [C('UC5uIZ2KOZZeQDQo_Gsi_qbQ', 'Cosmic Kids Yoga', 3, 8), C('UC2YBT7HYqCbbvzu3kKZ3wnw', 'GoNoodle', 5, 11), C('UC3wCAOfSB0W9iuKDDtNJeGw', 'Danny Go!', 3, 7)] },
  { id: 'music', name: 'Songs', match: /\b(music(al)?|songs?|sing(ing|er)?|band)\b/i, channels: [C('UCLsooMJoIpl_7ux2jvdPB-Q', 'Super Simple Songs', 1, 5), C('UCKE0Xnj818IDaHvIcRiq0Bg', 'KIDZ BOP', 6, 12)] },
  { id: 'fun', name: 'Cartoons', match: null, channels: [C('UCVzLLZkDuFGAE2BGdBuBNBg', 'Bluey', 3, 8), C('UCNcdbMyA59zE-Vk668bKWOg', 'Disney Jr.', 2, 6)] },
];
const inRange = (c, k) => c.from <= k.to && c.to >= k.from;
const packChannels = k => TOPICS.filter(t => k.yt.topics.includes(t.id)).map(t => ({ ...t, channels: t.channels.filter(c => inRange(c, k) && !k.yt.off.includes(c.id)) })).filter(t => t.channels.length);
const approved = k => new Set([...packChannels(k).flatMap(t => t.channels.map(c => c.id)), ...k.yt.channels.map(c => c.id)]);

// ---- settings ----
const strs = (l, n, len) => [...new Set((Array.isArray(l) ? l : []).map(x => String(x).replace(/\s+/g, ' ').trim().slice(0, len)).filter(Boolean))].slice(0, n);
function tidy(k = {}, was = {}) {
  const { IDS } = require('./services'), v = { ...was, ...k }, num = (x, d) => Math.max(1, Math.min(17, Math.round(Number(x) || d))), a = num(v.from, 6), b = num(v.to, 9), y = { ...was.yt, ...k.yt };
  return { from: Math.min(a, b), to: Math.max(a, b), ratings: ALL.filter(r => (v.ratings || PRESETS[1].ratings).includes(r)), services: IDS.filter(x => (v.services || []).includes(x)), more: v.more !== false, blocked: strs(v.blocked, 500, 80), daily: [0, 15, 30, 45, 60, 90, 120, 180, 240].includes(v.daily) ? v.daily : 0,
    extra: was.extra || null, until: was.until || 0, up: !!was.up,
    yt: { on: y.on !== false, topics: TOPICS.map(t => t.id).filter(t => (y.topics || TOPICS.map(x => x.id)).includes(t)), off: strs(y.off, 100, 24), channels: (Array.isArray(y.channels) ? y.channels : []).filter(c => /^UC[\w-]{22}$/.test(c?.id)).map(c => ({ id: c.id, name: String(c.name || '').slice(0, 100) })).slice(0, 100), add: strs(y.add, 20, 60), block: strs(y.block, 100, 60) } };
}

// ---- judging a YouTube video that is not from a picked channel ----
const words = l => l.length ? new RegExp(`(^|[^\\p{L}\\p{N}])(${l.map(w => w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')).join('|')})(s|es)?(?=$|[^\\p{L}\\p{N}])`, 'iu') : null;
const NEVER = words(['horror', 'scary', 'creepy', 'creepypasta', 'nightmare', 'jumpscare', 'haunted', 'kill', 'killer', 'killed', 'killing', 'murder', 'dead body', 'death', 'suicide', 'blood', 'bloody', 'gore', 'gun', 'guns', 'shooting', 'shooter', 'weapon', 'knife', 'war crimes', 'terrorist', 'crime', 'arrested', 'police chase', 'sexy', 'sex', 'nude', 'naked', 'hot girl', 'girlfriend', 'boyfriend', 'dating', 'kiss', 'pregnant', 'bikini', 'twerk', 'onlyfans', 'nsfw', '18+', 'drunk', 'beer', 'alcohol', 'vodka', 'weed', 'cocaine', 'drug', 'vape', 'smoking', 'casino', 'gambling', 'prank', 'gone wrong', 'gone sexual', '3am', 'challenge gone', 'roast', 'exposed', 'drama', 'cursed', 'huggy wuggy', 'poppy playtime', 'fnaf', 'five nights', 'momo', 'siren head', 'skibidi', 'squid game', 'gta', 'call of duty', 'fortnite', 'grand theft', 'politic', 'election', 'trump', 'biden', 'explicit', 'uncensored', 'wtf', 'damn', 'hell', 'shit', 'fuck', 'bitch', 'stupid', 'idiot', 'reaction', 'try not to laugh', 'parody', 'asmr', 'mukbang', 'conspiracy', 'demon', 'satan', 'exorcist', 'possessed', 'trailer']);
const GROUPS = new Set(['Education', 'Film & Animation', 'Music', 'Pets & Animals', 'Science & Technology', 'Howto & Style', 'Entertainment', 'Travel & Events', 'Sports']);
const looksFine = (v, k) => { const t = `${v.title} ${v.channel || ''}`, no = words(k.yt.block); return !(no && no.test(t)) && !v.live && !/#shorts?\b/i.test(t); };
const looksSafe = (v, k) => looksFine(v, k) && !NEVER.test(`${v.title} ${v.channel || ''}`) && (!v.duration || v.duration > 60 && v.duration < 3 * 3600) && (v.title.match(/[!?]{2,}/g) || []).length < 1;
// page: YouTube's own page for the video. It must say the video is suitable for families, and be about something fitting
function pageSafe(html) { const cat = /"category":"((?:[^"\\]|\\.)*)"/.exec(html)?.[1]; let c = ''; try { c = JSON.parse(`"${cat || ''}"`); } catch { } return /"isFamilySafe":true/.test(html) && !/"isFamilySafe":false/.test(html) && !/"status":"(LOGIN_REQUIRED|AGE_VERIFICATION_REQUIRED|AGE_CHECK_REQUIRED|CONTENT_CHECK_REQUIRED)"/.test(html) && GROUPS.has(c); }
module.exports = { PRESETS, TOPICS, FOR, suits, tidy, packChannels, approved, looksFine, looksSafe, pageSafe, words, inRange };
