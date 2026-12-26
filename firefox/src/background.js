// Every few minutes: for each account somebody chose, and only those, read its YouTube history and hand it to Couchside.
const { owner, face, history } = require('./read'), { PcLink } = require('../../src/core/phone-link');
const YT = 'https://www.youtube.com', get = () => browser.storage.local.get({ pc: null, profiles: [], accounts: {}, last: null }), put = v => browser.storage.local.set(v);
// Signed out, YouTube sends the browser on to Google's sign-in page. The add-on may not go there, so that arrives as a network error and counts as nobody
const page = async path => {
  const ask = redirect => fetch(YT + path, { credentials: 'include', cache: 'no-store', redirect, signal: AbortSignal.timeout(30000) }); let r;
  try { r = await ask('follow'); } catch { const m = await ask('manual').catch(() => null); if (m?.type === 'opaqueredirect') return ''; throw new Error('Firefox could not reach YouTube. Open youtube.com in Firefox to check that it works, then look again.'); } if (!r.ok) throw new Error(`YouTube answered with error ${r.status}.`); return r.text();
};
const post = async (url, body, ms = 12e3) => { try { const r = await fetch(url, { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-couchside': '1' }, signal: AbortSignal.timeout(ms) }); return { status: r.status, body: await r.json().catch(() => null) }; } catch { throw new Error('away'); } };
const link = async () => new PcLink(post, (await get()).pc), AWAY = 'Couchside is not answering. Open it on the PC and try again.';
// Which place in YouTube's list of signed-in accounts belongs to whom. Reads the settings page only, which holds no history
async function places() { const out = []; for (let n = 0; n < 8; n++) { const id = owner(await page(`/account?authuser=${n}`)); if (!id || out.some(x => x.id === id)) break; out.push({ id, n }); } return out; }
async function findAccounts() { const out = []; for (const p of await places()) { const f = await page(`/getAccountSwitcherEndpoint?authuser=${p.n}`).then(face, () => null); out.push({ ...p, name: f?.name || `Account ${p.n + 1}`, about: f?.about || '', pic: f?.pic || null }); } return out; }
let busy = null, sent = new Map();
function sync(why) {
  return busy ||= (async () => {
    const s = await get(), chosen = Object.entries(s.accounts); if (!s.pc || !chosen.length) return null; const notes = []; let n = 0;
    try {
      const at = await places(), pc = new PcLink(post, s.pc);
      for (const [id, a] of chosen) {
        const here = at.find(x => x.id === id); if (!here) { notes.push(`${a.name} is not signed in to YouTube in this Firefox.`); continue; }
        const html = await page(`/feed/history?authuser=${here.n}&hl=en`); if (owner(html) !== id) { notes.push(`YouTube opened a different account than ${a.name}, so nothing was read.`); continue; } // never someone else's
        const list = history(html), mark = JSON.stringify(list.map(v => [v.id, v.pct])); if (!list.length) { notes.push(`YouTube shows no history for ${a.name}. Check that watch history is on.`); continue; }
        if (sent.get(id) !== mark || why === 'asked') { await pc.ask({ do: 'youtube', profile: a.profile, list }, 25e3); sent.set(id, mark); } n++;
      }
      await put({ last: { at: Date.now(), ok: n > 0 && !notes.length, text: notes.join(' ') || 'Up to date.' } });
    } catch (e) { if (e.gone) await put({ pc: null, profiles: [], accounts: {} }); await put({ last: { at: Date.now(), ok: false, text: e.gone ? 'Couchside removed this Firefox. Connect it again.' : e.message === 'away' ? AWAY : e.message } }); }
    return (await get()).last;
  })().finally(() => { busy = null; });
}
let digits = null, stop = false;
const does = {
  state: async () => ({ ...await get(), pc: ((await get()).pc || {}).name || null, digits }), accounts: findAccounts, sync: () => sync('asked'),
  async pair({ at }) {
    at = String(at || '').trim() || '127.0.0.1'; if (!/^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/.test(at)) throw new Error('Type the address Couchside shows, like 192.168.1.20.'); if (!at.includes(':')) at += ':47816'; stop = false; const pc = new PcLink(post, null);
    // Couchside listens only while its own "Connect Firefox" box is open, so wait for that box. The order the two are pressed in does not matter
    const until = Date.now() + 180e3; for (;;) { const r = await post(`http://${at}/hello`, '{}', 4000).catch(() => null); if (stop) throw new Error('Cancelled.'); if (r?.body?.app === 'couchside' && r.body.pairing) break; if (Date.now() > until) throw new Error('Couchside did not answer in three minutes. Open its Settings, press “Connect Firefox”, and leave that box open. If it was open, allow Couchside through the Windows firewall.'); await new Promise(ok => setTimeout(ok, 1000)); }
    try { await pc.pair(at, 'Firefox', d => { digits = d; }, () => stop); } catch (e) { throw new Error(e.message === 'away' ? 'Couchside stopped answering. Press “Connect Firefox” in its Settings, leave that box open, and try again.' : /open Settings, then Phones/.test(e.message) ? 'In Couchside, open Settings and press “Connect Firefox”, then try again here.' : e.message.replace('The PC said no.', 'Couchside said no.')); } finally { digits = null; }
    await put({ pc: pc.saved, profiles: await pc.ask({ do: 'profiles' }) }); return true;
  },
  stopPair() { stop = true; }, async profiles() { try { const profiles = await (await link()).ask({ do: 'profiles' }); await put({ profiles }); return profiles; } catch { return (await get()).profiles; } },
  // One account per profile, and an account nobody chose is never read
  async choose({ account, profile }) { const { accounts } = await get(); delete accounts[account.id]; sent.delete(account.id); if (profile) { for (const [k, v] of Object.entries(accounts)) if (v.profile === profile) delete accounts[k]; accounts[account.id] = { profile, name: account.name }; } await put({ accounts }); if (profile) sync('asked'); return accounts; },
  async forget() { sent.clear(); await put({ pc: null, profiles: [], accounts: {}, last: null }); },
};
browser.runtime.onMessage.addListener(m => Object.hasOwn(does, m?.do) ? Promise.resolve(does[m.do](m)).then(value => ({ value }), e => ({ error: e.message })) : undefined);
browser.browserAction.onClicked.addListener(() => browser.runtime.openOptionsPage()); browser.runtime.onInstalled.addListener(d => { if (d.reason === 'install') browser.runtime.openOptionsPage(); });
browser.alarms.create('sync', { delayInMinutes: 0.2, periodInMinutes: 3 }); browser.alarms.onAlarm.addListener(() => sync());
