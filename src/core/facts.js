'use strict';
// Where and when a title takes place, and what it is about, for the drawn posters. From Wikidata, which is sent only IMDb title numbers.
const fs = require('fs'), DAY = 864e5, LONG = 90 * DAY, SHORT = 21 * DAY;
const P = { P840: 'p', P2408: 't', P921: 'a' }, clean = s => String(s || '').replace(/[<>&"]/g, '').slice(0, 60), QID = /^Q\d+$/;
function read(rows) {
  const by = new Map(); for (const b of rows) {
    const id = b.id?.value, k = P[b.p?.value.split('/').pop()], n = clean(b.vLabel?.value); if (!/^tt\d+$/.test(id || '') || !k || !n || QID.test(n)) continue; const f = by.get(id) || by.set(id, { p: [], t: [], a: [] }).get(id);
    if (k !== 'p') { if (!f[k].includes(n) && f[k].length < 12) f[k].push(n); const land = clean(b.cLabel?.value); if (k === 'a' && b.co && land && !f.near) f.near = land; continue; }
    if (f.p.some(x => x[0] === n) || f.p.length >= 12) continue; const co = /^(<[^>]*>)?\s*Point\((-?[\d.]+) (-?[\d.]+)\)/.exec(b.co?.value || ''), away = !!co?.[1] && !/Q2>$/.test(co[1]); f.p.push([n, clean(b.cLabel?.value), co ? +Number(co[2]).toFixed(1) : null, co ? +Number(co[3]).toFixed(1) : null, away ? 1 : 0]);
  } return by;
}
async function ask(ids, get = fetch) {
  const q = `SELECT ?id ?p ?vLabel ?cLabel ?co WHERE { VALUES ?id { ${ids.map(i => `"${i}"`).join(' ')} } ?n wdt:P345 ?id . VALUES ?p { wdt:P840 wdt:P2408 wdt:P921 } ?n ?p ?v . OPTIONAL { ?v wdt:P17 ?c } OPTIONAL { ?v wdt:P625 ?co } SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul" } }`;
  for (const host of ['query.wikidata.org', 'query-next.wikidata.org']) try { const r = await get(`https://${host}/sparql?format=json&query=${encodeURIComponent(q)}`, { headers: { accept: 'application/sparql-results+json', 'user-agent': 'Couchside (personal desktop media app)' }, signal: AbortSignal.timeout(25000) }); if (r.ok) return read((await r.json()).results.bindings); } catch { /* the second address */ }
  return null;
}
class Facts {
  constructor(file, get) { this.file = file; this.get = get; this.all = {}; this.busy = Promise.resolve(); this.rest = 0; if (file) try { this.all = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { /* nothing looked up yet */ } }
  // Everything known about these titles. What is not known yet is looked up, forty at a time
  async many(ids) {
    ids = [...new Set((Array.isArray(ids) ? ids : []).filter(i => /^tt\d{5,10}$/.test(i)))].slice(0, 200); const fresh = i => { const f = this.all[i]; return f && Date.now() - f.at < (f.p ? LONG : SHORT); }; const old = ids.filter(i => !fresh(i));
    if (old.length && Date.now() > this.rest) { const run = this.busy.then(async () => { const todo = old.filter(i => !fresh(i)); for (let n = 0; n < todo.length; n += 40) { const part = todo.slice(n, n + 40), got = await ask(part, this.get); if (!got) { this.rest = Date.now() + 6e5; return; } for (const i of part) this.all[i] = { at: Date.now(), ...got.get(i) }; } if (todo.length) this.save(); }); this.busy = run.catch(() => { }); await this.busy; }
    return Object.fromEntries(ids.map(i => { const f = this.all[i]; return [i, f?.p ? { p: f.p, t: f.t, a: f.a, near: f.near } : null]; }));
  }
  save() { if (!this.file) return; const k = Object.keys(this.all); if (k.length > 6000) for (const i of k.sort((a, b) => this.all[a].at - this.all[b].at).slice(0, k.length - 5000)) delete this.all[i]; fs.writeFile(this.file + '.tmp', JSON.stringify(this.all), e => { if (!e) fs.rename(this.file + '.tmp', this.file, () => { }); }); }
}
module.exports = { Facts, read, ask };
