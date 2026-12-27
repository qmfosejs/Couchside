'use strict';
// Every Marvel Cinematic Universe movie and show in the order its story happens. Shown on the Disney+ page.
// [type, IMDb number, name, year it came out, when it is set]
const ORDER = `s 13968252 Eyes of Wakanda|2025|Wakanda through the ages
m 0458339 Captain America: The First Avenger|2011|1940s
s 3475734 Agent Carter|2015|1946
m 4154664 Captain Marvel|2019|1995
m 0371746 Iron Man|2008|2010
m 1228705 Iron Man 2|2010|2011
m 0800080 The Incredible Hulk|2008|2011
m 0800369 Thor|2011|2011
m 0848228 The Avengers|2012|2012
m 1981115 Thor: The Dark World|2013|2013
m 1300854 Iron Man 3|2013|December 2012
s 2364582 Agents of S.H.I.E.L.D.|2013|2013 onward
m 1843866 Captain America: The Winter Soldier|2014|2014
m 2015381 Guardians of the Galaxy|2014|2014
m 3896198 Guardians of the Galaxy Vol. 2|2017|2014
s 13623148 I Am Groot|2022|2014
s 3322312 Daredevil|2015|2015 onward
s 2357547 Jessica Jones|2015|2015 onward
m 2395427 Avengers: Age of Ultron|2015|2015
m 0478970 Ant-Man|2015|2015
s 3322314 Luke Cage|2016|2016 onward
s 3322310 Iron Fist|2017|2016 onward
s 4230076 The Defenders|2017|2016
m 3498820 Captain America: Civil War|2016|2016
m 3480822 Black Widow|2021|2016
m 1825683 Black Panther|2018|2016
m 2250912 Spider-Man: Homecoming|2017|2016
s 5675620 The Punisher|2017|2016 onward
m 1211837 Doctor Strange|2016|2016 to 2017
m 3501632 Thor: Ragnarok|2017|2017
s 4154858 Inhumans|2017|2017
s 1236246 Runaways|2017|2017 onward
s 5614844 Cloak & Dagger|2018|2017 onward
m 5095030 Ant-Man and the Wasp|2018|2018
m 4154756 Avengers: Infinity War|2018|2018
m 4154796 Avengers: Endgame|2019|2018 and 2023
s 9140554 Loki|2021|Outside of time
s 10168312 What If...?|2021|Other universes
s 16027014 Marvel Zombies|2025|Another universe
s 9140560 WandaVision|2021|2023
m 9376612 Shang-Chi and the Legend of the Ten Rings|2021|2024
s 9208876 The Falcon and the Winter Soldier|2021|2024
m 6320628 Spider-Man: Far From Home|2019|2024
m 9032400 Eternals|2021|2024
m 10872600 Spider-Man: No Way Home|2021|2024
m 9419884 Doctor Strange in the Multiverse of Madness|2022|2024
s 10160804 Hawkeye|2021|December 2024
s 10234724 Moon Knight|2022|2025
m 9114286 Black Panther: Wakanda Forever|2022|2025
s 13966962 Echo|2024|2025
s 10857160 She-Hulk: Attorney at Law|2022|2025
s 10857164 Ms. Marvel|2022|2025
m 10648342 Thor: Love and Thunder|2022|2025
s 13623126 Ironheart|2025|2025
m 15318872 Werewolf by Night|2022|2025
m 13623136 The Guardians of the Galaxy Holiday Special|2022|December 2025
m 10954600 Ant-Man and the Wasp: Quantumania|2023|2026
m 6791350 Guardians of the Galaxy Vol. 3|2023|2026
s 13157618 Secret Invasion|2023|2026
m 11290922 The Marvels|2023|2026
m 6263850 Deadpool & Wolverine|2024|2024, another universe
s 15571732 Agatha All Along|2024|2026
s 18923754 Daredevil: Born Again|2025|2026 onward
m 14513804 Captain America: Brave New World|2025|2027
m 20969586 Thunderbolts*|2025|2027
m 10676052 The Fantastic Four: First Steps|2025|1960s, another universe
s 21066182 Wonder Man|2026|2026
m 36042156 The Punisher: One Last Kill|2026|2027
m 22084616 Spider-Man: Brand New Day|2026|2028
s 23112594 VisionQuest|2026|2028
m 21357150 Avengers: Doomsday|2026|2028`.split('\n').map(l => { const [, k, n, name, year, set] = /^(\w) (\d+) (.+)\|(\d+)\|(.+)$/.exec(l); return { id: 'tt' + n, type: k === 's' ? 'series' : 'movie', name, year: Number(year), set }; });
const art = (id, k) => `https://images.metahub.space/${k}/medium/${id}/img`, metaOf = x => ({ id: x.id, type: x.type, name: x.name, releaseInfo: String(x.year), poster: art(x.id, 'poster'), background: art(x.id, 'background'), genres: ['Action', 'Adventure'] });
// What has come out since this list was made, from Wikidata. New stories nearly always take place last, so they join the end in the order they came out
const KNOWN = '2026-12-19'; let late = { until: 0, list: [] };
async function since(get = fetch, now = Date.now()) {
  if (late.until > now) return late.list; const q = `SELECT ?id (SAMPLE(?n) AS ?name) (MIN(?d) AS ?day) (MAX(?s) AS ?show) WHERE { ?x wdt:P179|wdt:P8345|wdt:P1434 wd:Q642878 ; wdt:P345 ?id ; wdt:P31 ?k ; wdt:P577|wdt:P580 ?d ; rdfs:label ?n . FILTER(LANG(?n) = "en" && STRSTARTS(?id, "tt")) FILTER(?d > "${KNOWN}T00:00:00Z"^^xsd:dateTime) BIND(IF(EXISTS { ?k wdt:P279* wd:Q5398426 }, 1, 0) AS ?s) } GROUP BY ?id`;
  for (const host of ['query.wikidata.org', 'query-next.wikidata.org']) try {
    const r = await get(`https://${host}/sparql?format=json&query=${encodeURIComponent(q)}`, { headers: { accept: 'application/sparql-results+json', 'user-agent': 'Couchside (personal desktop media app)' }, signal: AbortSignal.timeout(15000) }); if (!r.ok) continue;
    const have = new Set(ORDER.map(x => x.id)), list = (await r.json()).results.bindings.filter(b => /^tt\d+$/.test(b.id?.value || '') && b.day && !have.has(b.id.value) && Date.parse(b.day.value) <= now).map(b => ({ id: b.id.value, type: b.show?.value === '1' ? 'series' : 'movie', name: b.name.value, year: new Date(b.day.value).getUTCFullYear(), day: b.day.value, set: 'New' })).sort((a, b) => a.day < b.day ? -1 : 1).slice(0, 40);
    late = { until: now + 864e5, list }; return list;
  } catch { /* the second address, or the list as it is */ }
  late = { until: now + 3600e3, list: late.list }; return late.list;
}
// Watched: ticked by hand, or played to the end here
function seen(p, x) { if (p.marvel && x.id in p.marvel) return !!p.marvel[x.id]; const r = Object.values(p.progress || {}).find(r => r.item?.imdb === x.id); return !!r && !r.next && r.duration > 0 && r.time / r.duration > .9; }
async function list(p, index, view) { const all = [...ORDER, ...await since().catch(() => [])]; let next = false; return all.map((x, i) => { const done = seen(p, x), first = !done && !next; if (first) next = true; return { n: i + 1, set: x.set, done, next: first, item: view(index.add(metaOf(x), null)) }; }); }
module.exports = { ORDER, list, seen, since };
