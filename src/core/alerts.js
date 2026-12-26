'use strict';
// New seasons of shows, and sequels to movies, that a profile watched or liked.
// Seasons come from the add-ons. Sequels come from Wikidata, which is sent only IMDb title numbers.
const DAY = 864e5, RECENT = 180 * DAY, AHEAD = 400 * DAY;
const time = d => { const t = d ? new Date(d).getTime() : NaN; return isNaN(t) ? null : t; };
const say = (d, now, yearOnly) => yearOnly ? String(new Date(d).getUTCFullYear()) : new Date(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(new Date(d).getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' }) });

// episodes: [{id, season, released}], seen: Set of watched episode ids, upTo: highest season started, last: when they last watched it
function season(episodes, { seen = new Set(), upTo = 0, last = 0 }, now = Date.now()) {
  const start = new Map();
  for (const e of episodes) { const t = time(e.released); if (!(e.season > 0) || !t) continue; start.set(e.season, Math.min(start.get(e.season) ?? Infinity, t)); if (seen.has(e.id)) upTo = Math.max(upTo, e.season); }
  const next = [...start].filter(([s]) => s > Math.max(1, upTo)).sort((a, b) => b[0] - a[0]);
  const out = next.find(([, t]) => t <= now && (now - t < RECENT || (last && t > last))), soon = next.filter(([, t]) => t > now && t - now < AHEAD).pop();
  if (out) return { id: `s${out[0]}`, text: `Season ${out[0]} is out`, at: out[1], out: true };
  return soon ? { id: `s${soon[0]}`, text: `Season ${soon[0]} starts ${say(soon[1], now)}`, at: soon[1], out: false } : null;
}
function sequel({ date, from }, last = 0, now = Date.now()) {
  const t = time(date); if (!t) return null; const yearOnly = /-01-01T00:00/.test(date);
  if (t > now ? t - now > 2 * AHEAD : now - t > 2 * RECENT && !(last && t > last)) return null;
  return { id: 'sequel', text: `Sequel to ${from}, ${t > now ? 'coming' : 'released'} ${say(yearOnly ? t + 40 * DAY : t, now, yearOnly)}`, at: t, out: t <= now };
}

const known = new Map();
function readSequels(json) {
  const by = new Map();
  for (const b of json?.results?.bindings || []) {
    const src = b.src?.value, id = b.id?.value; if (!src || !/^tt\d+$/.test(id || '') || src === id) continue;
    const list = by.get(src) || by.set(src, new Map()).get(src), old = list.get(id), date = b.date?.value || null;
    list.set(id, { id, name: b.nLabel?.value || old?.name || '', date: old?.date && (!date || old.date < date) ? old.date : date }); // the earliest release date
  }
  return new Map([...by].map(([k, v]) => [k, [...v.values()]]));
}
async function sequels(ids, get = fetch) {
  const want = [...new Set(ids)].filter(i => /^tt\d+$/.test(i)), fresh = want.filter(i => !(known.get(i)?.until > Date.now()));
  if (fresh.length) {
    const q = `SELECT ?src ?id ?nLabel ?date WHERE { VALUES ?src { ${fresh.map(i => `"${i}"`).join(' ')} } ?m wdt:P345 ?src . { ?m wdt:P156 ?n } UNION { ?n wdt:P155 ?m } ?n wdt:P345 ?id . FILTER EXISTS { ?n wdt:P31/wdt:P279* wd:Q11424 } OPTIONAL { ?n wdt:P577 ?date } SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul" } }`;
    // The first address is due to be retired in 2027; the second is its replacement
    for (const host of ['query.wikidata.org', 'query-next.wikidata.org']) try {
      const r = await get(`https://${host}/sparql?format=json&query=${encodeURIComponent(q)}`, { headers: { accept: 'application/sparql-results+json', 'user-agent': 'Couchside/1.8 (personal desktop media app)' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) continue; const found = readSequels(await r.json());
      for (const i of fresh) known.set(i, { until: Date.now() + DAY, value: found.get(i) || [] }); break;
    } catch { /* try the next one, or again on the next visit */ }
  }
  return new Map(want.map(i => [i, known.get(i)?.value || []]));
}
module.exports = { season, sequel, sequels, readSequels };
