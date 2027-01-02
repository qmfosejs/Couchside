const t = require('node:test'), a = require('node:assert/strict');
const { TitleIndex } = require('../src/core/merge');
const { describe, rank } = require('../src/core/streams');
const { extractVideos, pageData, parseFeed } = require('../src/core/youtube');
const { catalogRows, resourceUrl, normaliseUrl, supports } = require('../src/core/addons');
const { Store } = require('../src/core/store');
const N = { name: 'Netflix', url: 'n' }, D = { name: 'Disney+', url: 'd' };

t('same IMDb id merges and records both services', () => {
  const x = new TitleIndex(), p = x.add({ id: 'tt1234567', type: 'series', name: 'Dark', releaseInfo: '2017-2020' }, N), q = x.add({ id: 'tt1234567', type: 'series', name: 'Dark' }, D);
  a.equal(p, q); a.deepEqual(p.sources, ['Netflix', 'Disney+']);
});
t('different id systems merge by title and year', () => {
  const x = new TitleIndex(), p = x.add({ id: 'tt1', type: 'movie', name: 'x' }, N);
  const q = x.add({ id: 'tt0000100', type: 'movie', name: 'The Café & Me', releaseInfo: '2019' }, N);
  a.equal(q, x.add({ id: 'tmdb:9', type: 'movie', name: 'Cafe and Me', year: 2020 }, D)); a.notEqual(p, q);
  a.equal(x.add({ id: 'nfx:1', type: 'anime', name: 'Naruto', year: 2002 }, N), x.add({ id: 'kitsu:1', type: 'series', name: 'NARUTO', releaseInfo: '2002-2007' }, D));
});
t('remakes, and film vs show, stay separate', () => {
  const x = new TitleIndex();
  const o = x.add({ id: 'tt0087182', type: 'movie', name: 'Dune', year: '1984' }, N), n = x.add({ id: 'tt1160419', type: 'movie', name: 'Dune', year: '2021' }, N);
  a.notEqual(o, n); a.equal(x.add({ id: 'tmdb:438631', type: 'movie', name: 'Dune', year: 2021 }, D), n);
  a.notEqual(x.add({ id: 'z:1', type: 'series', name: 'Dune', year: 2021 }, D), n);
  const u = x.add({ id: 'q:1', type: 'movie', name: 'Dune' }, D); a.ok(u !== o && u !== n);
});
t('an id that links two entries joins them', () => {
  const x = new TitleIndex(); const p = x.add({ id: 'tt0000200', type: 'movie', name: 'Amelie', year: 2001 }, N); x.add({ id: 'tmdb:194', type: 'movie', name: "Le Fabuleux Destin", year: 2001 }, D);
  x.add({ id: 'tt0000200', moviedb_id: 194, type: 'movie', name: 'Amelie' }, N);
  a.equal(x.get('movie|tmdb:194'), p); a.equal(p.sources.length, 2);
});
const S = (name, o = {}) => describe({ name, url: 'https://h/' + Math.random(), ...o }, 'A');
const T = (title, h) => describe({ title, infoHash: h.repeat(40), fileIdx: 0 }, 'A');
t('highest resolution first, whatever the source', () => {
  const r = rank([S('1080p'), T('Show 2160p\n👤 80 💾 20 GB', 'a'), S('720p')]); a.deepEqual(r.map(s => s.resolution), [2160, 1080, 720]);
});
t('cams and dead torrents rank below working copies, links out never play', () => {
  const r = rank([describe({ externalUrl: 'https://netflix.com/x', name: '4K' }, 'A'), T('X HDCAM 2160p 👤 900', 'b'), T('X 2160p 👤 0', 'c'), T('X 720p 👤 40', 'd')]);
  a.deepEqual(r.map(s => s.infoHash?.[0] || 'ext'), ['d', 'c', 'b']);
});
t('quality cap, tie-breaks and duplicates', () => {
  const u = { url: 'https://h/same' };
  a.equal(rank([S('4K'), S('1080p'), S('720p')], 1080)[0].resolution, 1080);
  a.equal(rank([S('4K'), S('1440p')], 1080)[0].resolution, 1440);
  a.equal(rank([S('1080p', u), S('1080p', u)]).length, 1);
  a.equal(rank([T('1080p 👤 9', 'a'), S('1080p')])[0].kind, 'direct');
  a.equal(rank([T('1080p 👤 9', 'a'), T('1080p 👤 90', 'b')])[0].seeds, 90);
  a.equal(S('4khdhub 1080p').resolution, 1080);
});
t('add-on addressing', () => {
  a.equal(resourceUrl({ url: 'https://x.y/cfg=a|b/manifest.json' }, 'catalog', 'movie', 'top', { search: 'a b&c' }), 'https://x.y/cfg=a|b/catalog/movie/top/search=a%20b%26c.json');
  a.equal(normaliseUrl('stremio://x.y/abc/configure'), 'https://x.y/abc/manifest.json'); a.throws(() => normaliseUrl('hello'));
  const m = { manifest: { types: ['movie'], resources: ['catalog', { name: 'stream', types: ['series'], idPrefixes: ['tt'] }] } };
  a.ok(supports(m, 'stream', 'series', 'tt1:1:1')); a.ok(!supports(m, 'stream', 'series', 'kitsu:1')); a.ok(!supports(m, 'stream', 'movie', 'tt1'));
  const rows = catalogRows([{ url: 'u', manifest: { name: 'C', catalogs: [{ type: 'movie', id: 'top', name: 'Popular' }, { type: 'movie', id: 's', extra: [{ name: 'search', isRequired: true }] }] } }]);
  a.deepEqual(rows.map(r => r.label), ['Popular movies']);
});
const vr = (id, o = {}) => ({ videoRenderer: { videoId: id, title: { runs: [{ text: 'T' + id }] }, ownerText: { runs: [{ text: 'Chan', navigationEndpoint: { browseEndpoint: { browseId: 'UC1' } } }] }, lengthText: { simpleText: '1:02:03' }, publishedTimeText: { simpleText: '2 hours ago' }, ...o } });
t('YouTube: videos kept, every form of Short dropped', () => {
  const lock = (id, badge, url, pct) => ({ lockupViewModel: { contentId: id, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO', contentImage: { thumbnailViewModel: { overlays: [{ b: { text: badge } }, { p: { startPercent: pct } }] } }, metadata: { lockupMetadataViewModel: { title: { content: 'L' + id }, metadata: { contentMetadataViewModel: { metadataRows: [{ metadataParts: [{ text: { content: 'Chan' } }] }, { metadataParts: [{ text: { content: '5K views' } }, { text: { content: '3 days ago' } }] }] } } } }, rendererContext: { url } } });
  const data = { contents: [vr('a'), vr('a'), vr('s1', { navigationEndpoint: { reelWatchEndpoint: {} } }), vr('s2', { thumbnailOverlays: [{ x: { style: 'SHORTS' } }] }), vr('s3', { title: { simpleText: 'wow #shorts' } }), vr('up', { upcomingEventData: {} }),
    { reelShelfRenderer: { items: [vr('s4')] } }, { richShelfRenderer: { isShorts: true, contents: [vr('s5')] } }, { shortsLockupViewModel: { v: vr('s6') } }, lock('b', '12:34', '/watch?v=b', 40), lock('s7', '0:30', '/shorts/s7')] };
  const v = extractVideos(pageData(`<script>var ytInitialData = ${JSON.stringify(data)};</script><script>x={}</script>`));
  a.deepEqual(v.map(x => x.id), ['a', 'b']); a.equal(v[0].duration, 3723); a.equal(v[0].channelId, 'UC1');
  a.deepEqual([v[1].channel, v[1].published, v[1].views, v[1].length, v[1].watched], ['Chan', '3 days ago', '5K views', '12:34', 40]);
});
t('channel feed skips Shorts', () => {
  const e = (id, p) => `<entry><yt:videoId>${id}</yt:videoId><title>A &amp; B</title><link rel="alternate" href="https://www.youtube.com/${p}${id}"/><published>2026-12-20T00:00:00+00:00</published></entry>`;
  const f = parseFeed(e('a', 'watch?v=') + e('b', 'shorts/'), { id: 'UC', name: 'C' }); a.equal(f.length, 1); a.equal(f[0].title, 'A & B');
});
t('profiles keep separate progress and lists', () => {
  const s = new Store(`/tmp/cs-${process.pid}-${Date.now()}.json`), b = s.createProfile({ name: 'Me' }), w = s.createProfile({ name: 'Wife' });
  a.notEqual(b.color, w.color); s.setProgress(b.id, { key: 'x', time: 100, duration: 1000 }); s.setProgress(b.id, { key: 'done', time: 990, duration: 1000 });
  a.deepEqual(s.continueWatching(b.id).map(r => r.key), ['x']); a.equal(s.continueWatching(w.id).length, 0); s.flush();
  a.equal(new Store(s.file).continueWatching(b.id).length, 1);
});

const G = require('../src/core/google');
t('Google client file and Takeout file are read, wrong files explained', () => {
  const c = G.readClient(JSON.stringify({ installed: { client_id: 'x.apps.googleusercontent.com', client_secret: 's', project_id: 'p' } })); a.deepEqual(c, { id: 'x.apps.googleusercontent.com', secret: 's', project: 'p' });
  a.throws(() => G.readClient('{"web":{}}'), /web app/); a.throws(() => G.readClient('hi'), /not the file/);
  const id = 'UC' + 'a'.repeat(22); a.deepEqual(G.parseTakeout(`\uFEFFChannel Id,Channel Url,Channel Title\r\n${id},http://x,"Cars, Bikes"\r\n`), [{ id, name: 'Cars, Bikes' }]); a.throws(() => G.parseTakeout('a,b,c'));
  a.equal(G.isoSeconds('PT1H2M3S'), 3723); a.equal(G.isoSeconds('P0D'), 0);
});

const { understand: U, describe: L, watchWeight: W } = require('../src/core/smart');
t('smart search understands plain requests', () => {
  const g = u => u.genres.map(x => x.any[0]);
  let u = U('funny 90s movies', 2026); a.deepEqual([g(u), u.type, u.from, u.to, L(u)], [['Comedy'], 'movie', 1990, 1999, 'Comedy movies from the 1990s']);
  u = U('best sci-fi shows since 2015', 2026); a.deepEqual([g(u), u.type, u.from, u.minRating], [['Sci-Fi'], 'series', 2015, 7.5]);
  u = U('scary movie under 2 hours', 2026); a.deepEqual([g(u), u.maxMinutes], [['Horror'], 120]);
  u = U('romcom with Hugh Grant', 2026); a.deepEqual([u.genres[0].any, u.keywords], [['Comedy', 'Romance'], ['hugh', 'grant']]);
  u = U('shows like Harbor Lights', 2026); a.deepEqual([u.like, u.type], ['harbor lights', 'series']);
  u = U('show me something about lighthouses', 2026); a.deepEqual([u.type, u.keywords, u.intent], [null, ['lighthouse'], false]);
  u = U('20s westerns', 2026); a.equal(u.from, 2020); a.equal(U('new horror', 2026).from, 2025); a.equal(U('saltwater', 2026).intent, false);
});
t('finished and recent watching counts most', () => {
  const n = Date.now(), r = (p, d) => W({ time: p * 100, duration: 100, at: n - d * 864e5 }, n); a.ok(r(1, 1) > r(0.4, 1)); a.ok(r(1, 1) > r(1, 90)); a.ok(r(0.05, 10) < 0);
});

t('skip times: best source used, doubtful ones never automatic, right YouTube video only', async () => {
  const S2 = require('../src/core/skips'), real = globalThis.fetch, crypto = require('crypto'); const urls = [];
  globalThis.fetch = async u => { urls.push(u); const j = o => ({ ok: true, json: async () => o });
    if (u.includes('skipdb')) return j({ segments: { intro: { start_ms: 60000, end_ms: 90000, match: 'exact', confidence: 0.9 }, recap: null, outro: { start_ms: 1, end_ms: 9e6, match: 'out-of-range', confidence: 1 }, preview: null } });
    if (u.includes('introdb')) return j({ intro: { start_sec: 1, end_sec: 20, confidence: 1 }, recap: { start_sec: 0, end_sec: 30, confidence: 0.4 }, outro: { start_sec: 2700, end_sec: 2800, confidence: 0.9 }, no_outro: false });
    return j([{ videoID: 'OTHER', segments: [{ segment: [0, 50], category: 'intro' }] }, { videoID: 'abc', segments: [{ segment: [30, 60], category: 'sponsor', actionType: 'skip', videoDuration: 600 }, { segment: [5, 5], category: 'chapter' }] }]); };
  try {
    a.deepEqual(await S2.episodeSkips({ imdb: 'tt0000001', season: 1, episode: 1, duration: 2820 }), [{ kind: 'recap', start: 0, end: 30, sure: false }, { kind: 'intro', start: 60, end: 90, sure: true }, { kind: 'outro', start: 2700, end: 2800, sure: true }]);
    a.deepEqual(await S2.youtubeSkips('abc'), [{ kind: 'sponsor', start: 30, end: 60, length: 600 }]);
    a.ok(urls.at(-1).includes('/' + crypto.createHash('sha256').update('abc').digest('hex').slice(0, 4) + '?') && !urls.at(-1).includes('abc?')); a.deepEqual(await S2.episodeSkips({ imdb: null, season: 1, episode: 1 }), []);
  } finally { globalThis.fetch = real; }
});


t('a show stays in Continue watching when the next episode has only just started', () => {
  const s = new Store(`/tmp/cs-${process.pid}-n${Date.now()}.json`), b = s.createProfile({ name: 'B' }), item = { ref: 'series|tt1', type: 'series', name: 'X' };
  s.setProgress(b.id, { key: 'title:series|tt1', kind: 'title', item, time: 4, duration: 1414, next: false, video: { id: 'e2' } }); a.equal(s.continueWatching(b.id).length, 0); // opened by accident, nothing watched
  s.setProgress(b.id, { key: 'mark:series|tt1:e1', kind: 'mark', ref: 'series|tt1', time: 1299, duration: 1413 }); a.equal(s.continueWatching(b.id).length, 1);
  s.setProgress(b.id, { key: 'title:series|tt1', time: 1400, duration: 1414 }); a.equal(s.continueWatching(b.id).length, 0); s.flush();
});

t('like percentage needs enough votes', () => {
  const { percent } = require('../src/core/votes'), as = require('node:assert');
  as.equal(percent({ likes: 31885, dislikes: 579721 }), 5); as.equal(percent({ likes: 960, dislikes: 40 }), 96); as.equal(percent({ likes: 3, dislikes: 1 }), null); as.equal(percent({}), null);
});

t('alerts: new seasons and sequels', () => {
  const { season, sequel, readSequels } = require('../src/core/alerts'), now = Date.parse('2026-12-25T12:00Z'), E = (s, d) => ({ id: `x:${s}`, season: s, released: d });
  const eps = [E(0, '2026-12-01'), E(1, '2020-01-01'), E(2, '2021-01-01'), E(3, '2026-12-10'), E(4, '2027-03-04T12:00Z')];
  a.equal(season(eps, { upTo: 2, last: now - 9e10 }, now).text, 'Season 3 is out'); a.equal(season(eps, { upTo: 3, last: now }, now).text, 'Season 4 starts March 4, 2027'); a.equal(season(eps.slice(0, 3), { upTo: 1, last: now }, now), null); a.equal(season(eps.slice(0, 3), { upTo: 1, last: Date.parse('2020-06-01') }, now).id, 's2'); a.equal(season(eps, { seen: new Set(['x:4']) }, now), null); a.equal(season([E(1, '2026-12-20')], {}, now), null);
  a.equal(sequel({ date: '2027-01-01T00:00:00Z', from: 'One' }, 0, now).text, 'Sequel to One, coming 2027'); a.equal(sequel({ date: '2010-05-05', from: 'One' }, now, now), null); a.equal(sequel({ date: null, from: 'One' }), null);
  const b = (d, id = 'tt2') => ({ src: { value: 'tt1' }, id: { value: id }, nLabel: { value: 'Two' }, date: { value: d } }); a.deepEqual(readSequels({ results: { bindings: [b('2024-03-01'), b('2024-02-28'), b('2020', 'nm5')] } }).get('tt1'), [{ id: 'tt2', name: 'Two', date: '2024-02-28' }]);
});
t('watch time follows the calendar', () => {
  const { Store } = require('../src/core/store'), s = Object.create(Store.prototype); s.data = { profiles: [{ id: 'p' }] }; s.soon = () => { };
  const now = new Date(2027, 0, 1, 20); s.addWatch('p', 't', 3600, now); s.addWatch('p', 'y', 1800, new Date(2026, 11, 31, 9)); s.addWatch('p', 't', 20 * 3600, new Date(2026, 11, 5, 9)); s.addWatch('p', 't', -5, now);
  const r = s.watchStats('p', now); a.deepEqual([r.today.t, r.today.y], [3600, 0]); a.deepEqual([r.week.t, r.week.y], [3600, 1800]); a.deepEqual([r.month.t, r.year.t, r.year.y], [3600, 3600, 0]); a.equal(r.today.full, 20 * 3600);
});
require('node:test').skip('updates only offer a newer release from the right place', () => {
  const M = require('module'), load = M._load; M._load = (r, ...x) => r === 'electron' ? { app: {} } : load(r, ...x); const { read, newer, before, REPO } = require('../src/updates'); M._load = load;
  { const rel = (v, more) => ({ tag_name: v, body: '', assets: [{ name: `Couchside-Setup-${v.slice(1)}.exe`, size: 9, digest: 'sha256:' + 'a'.repeat(64), browser_download_url: `https://github.com/${REPO}/releases/download/${v}/Couchside-Setup.exe` }], ...more }), l = [rel('v1.51.0'), rel('v1.48.2'), rel('v1.49.0'), rel('v1.49.5', { draft: true }), rel('v1.49.6', { prerelease: true }), rel('v1.50.0')]; a.equal(before(l, '1.50.0').version, '1.49'); a.equal(before(l, '1.51.0').version, '1.50'); a.equal(before([], '1.50.0'), null); a.equal(before([rel('v1.50.0')], '1.50.0'), null); }
  a.ok(newer('v1.10.0', '1.9.0') && newer('v2', '1.9.0') === false && !newer('1.9', '1.9.0') && !newer('v1.8.5', '1.9.0'));
  const j = (o, u = `https://github.com/${REPO}/releases/download/v2.0/Couchside-Setup-2.0.exe`) => ({ tag_name: 'v2.0', assets: [{ name: 'Couchside-source.zip', size: 1 }, { name: 'Couchside-Setup-2.0.exe', size: 5, browser_download_url: u }], ...o });
  a.equal(read(j(), '1.9.0').version, '2.0'); a.equal(read(j({}, 'https://github.com/someone/else/releases/download/v2.0/Couchside-Setup-2.0.exe'), '1.9.0'), null); a.equal(read(j({ prerelease: true }), '1.9.0'), null); a.equal(read(j(), '2.0.0'), null);
});

t('languages: which copies fit', () => {
  const { hints, fit, original } = require('../src/core/language'), { rank, describe } = require('../src/core/streams');
  a.equal(original({ country: 'Japan' }), 'ja'); a.equal(original({ country: 'United States, Japan' }), 'en'); a.equal(original({}, 'anime'), 'ja'); a.equal(original({}, 'series'), null);
  const f = (t, m, o = 'ja') => fit(hints(t), m, o);
  for (const [t, en, og] of [['Show.S01.1080p.Dual-Audio', 2, 2], ['Show [English Dub]', 2, 0], ['[SubsPlease] Show 1080p', 0, 2], ['Show Eng Subs 1080p', 0, 2], ['Show 1080p WEB', 1, 1], ['Show 🇬🇧 / 🇯🇵', 2, 2], ['Show ITA 1080p', 0, 0], ['Show Multi-Subs', 0, 2], ['Show Dual Audio Multi Subs', 2, 2], ['Show Dubbed', 2, 0], ['Show Hindi Dubbed', 0, 0]]) a.deepEqual([f(t, 'english'), f(t, 'original')], [en, og], t);
  a.equal(f('Movie 2160p', 'english', 'en'), 1); a.equal(f('Movie English', 'english', 'en'), 1); a.equal(f('Movie French', 'english', 'en'), 0);
  const s = [['[SubsPlease] A 1080p'], ['A 720p Dual Audio'], ['A 1080p']].map(([title], i) => describe({ title, url: `https://x/${i}` }, 'x'));
  a.deepEqual(rank([...s], 0, 'english', 'ja').map(x => x.url.at(-1)), ['1', '2', '0']); a.equal(rank([...s], 0, 'english', 'en')[0].resolution, 1080);
});

t('Stremio starts without its window, only once, and stops with Couchside', async () => {
  const fs = require('fs'), path = require('path'), dir = fs.mkdtempSync('/tmp/stremio-'), at = path.join(dir, 'Programs/Stremio'); fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, 'stremio-runtime.exe'), `#!/bin/sh\necho x >> ${dir}/runs\nexec "${process.execPath}" "$@"\n`, { mode: 0o755 }); fs.writeFileSync(path.join(at, 'stremio-shell-ng.exe'), `#!/bin/sh\ntouch ${dir}/window\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(at, 'server.js'), "setTimeout(() => require('http').createServer((q, r) => { r.setHeader('content-type', 'application/json'); r.end('{}'); }).listen(11470, '127.0.0.1'), 700)");
  const was = process.env.LOCALAPPDATA; process.env.LOCALAPPDATA = dir; const p = require('../src/core/player');
  a.deepEqual(await Promise.all([p.startQuietly(), p.startQuietly()]), [true, true]); a.ok(!fs.existsSync(dir + '/window')); a.equal(fs.readFileSync(dir + '/runs', 'utf8').trim().split('\n').length, 1);
  p.stopQuiet(); await new Promise(r => setTimeout(r, 500)); a.equal(await p.serverUp(), false);
  if (was === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = was; fs.rmSync(dir, { recursive: true });
});

t('sports are told apart', () => {
  const { sportOf: s } = require('../src/core/sports');
  for (const [x, y] of [['NFL RedZone', 'Football'], ['ESPN 2', 'Sports channels'], ['Sky Sports F1', 'Racing'], ['Lakers vs Celtics NBA', 'Basketball'], ['UFC 310', 'Fighting'], ['LaLiga TV', 'Soccer'], ['CNN International', null], ['Cartoon Network', null], ['Food Network', null], ['Golf Channel', 'Golf'], ['TNT', null]]) a.equal(s(x), y, x);
  a.equal(s('Football', ['Football', 'American Football']), 'Soccer'); a.equal(s('Football', ['Football', 'Basketball']), 'Football');
});
t('sync: additions, changes and removals from both sides', () => {
  const { merge } = require('../src/core/sync'), P = (name, o = {}) => ({ info: { name, color: 'x' }, progress: {}, ratings: {}, langs: {}, watch: {}, dismissed: {}, google: null, list: [], follows: [], customRows: [], ...o }), S = (profiles, o = {}) => ({ stremio: null, addons: [], profiles, ...o }), I = ref => ({ ref });
  let m = merge(null, S({ pc: P('Brandon', { list: [I('a')], watch: { d: { t: 100, y: 0 } } }), w: P('Wife') }, { stremio: 'K', addons: [{ url: '1' }] }), S({ ph: P('brandon ', { list: [I('b')], watch: { d: { t: 50, y: 5 } } }), kid: P('Kid') }));
  a.deepEqual(Object.keys(m.profiles).sort(), ['kid', 'pc', 'w']); a.deepEqual(m.profiles.pc.list.map(x => x.ref), ['b', 'a']); a.deepEqual(m.profiles.pc.watch.d, { t: 150, y: 5 }); a.equal(m.stremio, 'K');
  const base = m, pc = structuredClone(m), ph = structuredClone(m); pc.profiles.pc.list.pop(); pc.profiles.pc.progress.x = { time: 5, at: 10 }; ph.profiles.pc.progress.x = { time: 9, at: 20 }; ph.profiles.pc.list.unshift(I('c')); ph.profiles.pc.watch.d.t += 30; pc.profiles.pc.watch.d.t += 10; delete ph.profiles.kid; pc.profiles.w.info.name = 'Anna'; ph.addons = [{ url: '2' }];
  m = merge(base, pc, ph); a.deepEqual(m.profiles.pc.list.map(x => x.ref), ['c', 'b']); a.equal(m.profiles.pc.progress.x.time, 9); a.equal(m.profiles.pc.watch.d.t, 190); a.ok(!m.profiles.kid); a.equal(m.profiles.w.info.name, 'Anna'); a.deepEqual(m.addons.map(x => x.url), ['2']);
  a.deepEqual(merge(m, m, m), m);
});
t('phone link: matching digits, encrypted, no replays, no strangers', async () => {
  const { Remote } = require('../src/remote'), { PcLink } = require('../src/core/phone-link'), ev = [], store = { data: {}, save() { }, soon() { } }, r = new Remote({ store, emit: (n, d) => ev.push([n, d]), seal: x => 's:' + x, unseal: x => x.slice(2), handle: async m => { if (m.do === 'boom') throw new Error('no such thing'); return { got: m }; } }); r.port = 47999; const wire = [];
  const post = async (url, body) => { wire.push([url, body]); const x = await fetch(url, { method: 'POST', body, headers: { 'x-couchside': '1' } }); return { status: x.status, body: await x.json() }; }, p = new PcLink(post), at = '127.0.0.1:47999';
  await r.start(); a.equal((await p.hello(at)).pairing, false); await a.rejects(p.pair(at, 'Pixel', () => { }), /Connect a phone/); await r.openPairing();
  let code; const going = p.pair(at, 'Pixel', c => { code = c; }); while (!ev.some(e => e[0] === 'pair-ask')) await new Promise(r => setTimeout(r, 20)); await new Promise(r => setTimeout(r, 50)); a.match(code, /^\d{6}$/); a.equal(ev.find(e => e[0] === 'pair-ask')[1].code, code); await a.rejects(new PcLink(post).pair(at, 'Other', () => { }), /Connect a phone/); r.answer(true); await going;
  a.deepEqual((await p.ask({ do: 'x', secret: 'hush' })).got, { do: 'x', secret: 'hush' }); a.ok(!JSON.stringify(wire).includes('hush')); await a.rejects(p.ask({ do: 'boom' }), /no such thing/); const last = wire.at(-1); a.equal((await post(...last)).status, 409); a.equal((await fetch(`http://${at}/hello`, { method: 'POST', body: '{}' })).status, 404);
  const again = new PcLink(post, p.saved); a.ok(await again.ask({ do: 'y' })); r.forget(p.saved.id); await a.rejects(p.ask({ do: 'x' }), /away|removed|fetch failed/); r.stop();
});
t('streaming services: rows, coming soon, repeats and settings', () => {
  const a = require('node:assert/strict'), { arrange, SERVICES, DEFAULTS, IDS } = require('../src/core/services'), now = Date.parse('2026-12-26');
  const e = (name, released, o = {}) => ({ show: true, released, entry: { name, year: 2020, rating: '7', genres: ['Drama'], ...o } });
  const rows = arrange([e('Old', '2010-01-01', { rating: '9' }), e('Fresh', '2026-11-01'), e('Newer', '2026-12-01'), e('Later', null, { year: 2027 }), e('Dated', '2027-03-01'), e('No date', null, { year: 2026 })], [], now), get = l => rows.find(r => r.label === l)?.items.map(x => x.name);
  a.deepEqual(get('Trending shows'), ['Old', 'Fresh', 'Newer', 'No date']); a.deepEqual(get('New releases'), ['Newer', 'Fresh']); a.deepEqual(get('Top rated'), ['Old']); a.deepEqual(get('Coming soon'), ['Dated', 'Later']); a.equal(get('Trending movies'), undefined);
  a.equal(new Set(IDS).size, SERVICES.length); a.ok(DEFAULTS.every(x => IDS.includes(x)));
});
t('YouTube history: words, resume, import from Google in both formats, sync', () => {
  const a = require('node:assert/strict'), H = require('../src/core/history'), { merge, apply, snapshot } = require('../src/core/sync'), p = {}, now = Date.now();
  H.add(p, { id: 'aaaaaaaaaaa', title: 'Van build part 1', channel: 'Road Notes', thumb: 'x' }, 50, 100); H.add(p, { id: 'bbbbbbbbbbb', title: 'Sourdough', channel: 'Slow Kitchen' }, 99, 100, now - 864e5);
  a.deepEqual(H.find(p, 'road VAN').videos.map(v => [v.id, v.resume, v.published]), [['aaaaaaaaaaa', 50, 'Watched today']]); a.deepEqual([H.find(p, 'sour').videos[0].resume, H.find(p, 'sour').videos[0].published], [0, 'Watched yesterday']); a.equal(H.find(p, 'nothing').total, 0);
  const c = 'https://www.youtube.com/channel/UC' + 'q'.repeat(22), j = H.parse(JSON.stringify([{ title: 'Watched One & two', titleUrl: 'https://www.youtube.com/watch?v\u003dccccccccccc', subtitles: [{ name: 'Q', url: c }], time: '2025-01-02T03:04:05Z' }, { title: 'Watched an ad', titleUrl: 'https://www.youtube.com/watch?v=ddddddddddd', details: [{ name: 'From Google Ads' }], time: '2025-01-02T03:04:05Z' }])); a.deepEqual(j.map(x => [x.video.id, x.video.title, x.video.channel]), [['ccccccccccc', 'One & two', 'Q']]);
  const html = `<div class="outer-cell"><div>Watched\u00a0<a href="https://www.youtube.com/watch?v=eeeeeeeeeee">Salt &amp; fire</a><br><a href="${c}">Cook</a><br>Dec 24, 2025, 9:14:02\u202fPM PST<br></div></div><div class="outer-cell"><div>Watched\u00a0<a href="https://www.youtube.com/watch?v=fffffffffff">Ad</a><br><a href="${c}">Shop</a><br>Dec 24, 2025, 9:10:02\u202fPM PST<br></div><div>Details: From Google Ads</div></div>`; const k = H.parse(html); a.deepEqual(k.map(x => [x.video.id, x.video.title, x.video.channel, new Date(x.at).getFullYear()]), [['eeeeeeeeeee', 'Salt & fire', 'Cook', 2025]]); a.throws(() => H.parse('hello'), /no YouTube history/);
  const D = (seen, ids = ['z', 'b']) => ({ addons: [], profiles: ids.map(id => ({ id, name: id, color: 'x', seen: id === 'z' ? seen : {} })) }), snap = d => snapshot(d, () => null, () => null), r = (id, at, time) => ({ [id]: { at, time, duration: 100, video: { id, title: id } } });
  const base = snap(D(r('v', 1, 10))), m = merge(base, snap(D({ ...r('v', 2, 20), ...r('w', 2, 5) })), snap(D(r('v', 3, 60)))); a.equal(m.profiles.z.seen.v.time, 60); a.ok(m.profiles.z.seen.w); const ph = { addons: [], profiles: [] }; apply(ph, m, () => null, () => null); a.deepEqual(ph.profiles.map(x => x.id), ['z', 'b']);
});
t('connection check blames the right part and never the wrong one', () => {
  const a = require('node:assert/strict'), { judge, serviceOf, clipOf, needs } = require('../src/core/checkup'), T = { kind: 'direct', from: 'TorBox', resolution: 1080, state: 'failed', stalls: 0 }, net = { ok: true, mbps: 200 }, J = (x, t = T) => judge({ t, net, ...x });
  a.equal(serviceOf('https://torrentio.strem.fun/resolve/torbox/KEY/abc/null/0/x.mkv'), 'TorBox'); a.equal(serviceOf('https://store-011.wnam.tb-cdn.io/x'), 'TorBox'); a.equal(serviceOf('https://example.com'), null); a.equal(clipOf('https://torrentio.strem.fun/videos/downloading_v2.mp4'), 'fetching'); a.equal(clipOf('https://torrentio.strem.fun/videos/download_failed_v2.mp4'), 'failed'); a.equal(clipOf('https://cdn.x/The.Downloading.mkv'), null);
  a.equal(J({ net: { ok: false } }).part, 'internet'); a.match(J({ file: { ok: true, clip: 'fetching' } }).head, /TorBox has not got/); a.match(J({ file: { ok: true, clip: 'account' } }).text, /subscription/); a.equal(J({ file: { ok: false, status: 503 } }).part, 'service'); a.match(J({ file: { ok: false, status: 0 } }).text, /internet is fine/);
  a.equal(J({ file: { ok: true, mbps: 2, ms: 300 } }).part, 'service'); a.match(J({ file: { ok: true, mbps: 2, ms: 300 } }).text, /not you/); a.equal(J({ net: { ok: true, mbps: 4 }, file: { ok: true, mbps: 3.5, ms: 300 } }).part, 'internet'); a.equal(J({ file: { ok: true, mbps: 90, ms: 9500 } }).part, 'service'); a.equal(J({ file: { ok: true, mbps: 90, ms: 300 } }).part, null); a.equal(J({ file: { ok: true, mbps: 90, ms: 300 } }, { ...T, converting: true }).part, 'player');
  const R = { ...T, kind: 'torrent' }; a.match(J({ torrent: { peers: 0, mbps: 0 } }, R).text, /Nobody/); a.equal(J({ torrent: { peers: 9, mbps: 1 } }, R).part, 'torrent'); a.equal(J({ player: false }, R).part, 'player'); a.equal(J({}, null).part, null); a.ok(Math.abs(needs({ size: 9e9, duration: 3600 }) - 20) < 0.01);
});
t('tub details, older days without details, row order, custom rows, sync', () => {
  const a = require('node:assert/strict'), { Store } = require('../src/core/store'), { merge, snapshot } = require('../src/core/sync'), fs = require('fs'), f = require('path').join(require('os').tmpdir(), `couch-${process.pid}-${Math.random()}.json`), s = new Store(f), p = s.createProfile({ name: 'A' }), now = new Date('2026-12-26T20:00:00'), old = new Date('2026-12-25T20:00:00');
  s.addWatch(p.id, 't', 600, old); s.remember(p.id, { ref: 'movie|tt1', type: 'movie', name: 'Dust', imdb: 'tt1' }); s.addWatch(p.id, 't', 3600, now, 'movie|tt1'); s.addWatch(p.id, 't', 1800, now, 'series|tt2'); s.addWatch(p.id, 'y', 900, now); s.addWhat(p.id, 'yt:Music', 900, Object.keys(s.profile(p.id).watch).sort().at(-1));
  const d = s.watchDetails(p.id, 'year', now); a.deepEqual(d.items.map(x => [x.kind, x.name, x.secs]), [['movie', 'Dust', 3600], ['show', 'Something you watched', 1800], ['youtube', 'Music', 900]]); a.equal(d.total, 6900); a.equal(d.before, 600); a.equal(s.watchDetails(p.id, 'today', now).total, 6300); a.equal(s.watchDetails(p.id, 'ever', now), null); const st = s.watchStats(p.id, now); a.equal(st.today.s, 1800); a.equal(st.today.t, 5400);
  const snap = () => snapshot(s.data, () => null, () => null), base = snap(); s.addWatch(p.id, 't', 60, now, 'movie|tt1'); const pc = snap(), day = Object.keys(pc.profiles[p.id].watch).sort().at(-1), ph = structuredClone(base); ph.profiles[p.id].watch[day].k['movie|tt1'] += 40; ph.profiles[p.id].watch[day].t += 40; const m = merge(base, pc, ph).profiles[p.id].watch[day]; a.equal(m.k['movie|tt1'], 3700); a.equal(m.t, 5500); a.equal(m.s, 1800);
  s.updateProfile(p.id, { rows: { page: 'home', order: ['picks', 'couch', 'picks', 5], off: ['uploads'] } }); a.deepEqual(s.profile(p.id).rows.home, { order: ['picks', 'couch'], off: ['uploads'], on: [] }); s.updateProfile(p.id, { rows: { page: 'nowhere', order: ['x'] } }); s.updateProfile(p.id, { rows: { page: 'home', order: [], off: [] } }); a.deepEqual(s.profile(p.id).rows, {});
  a.equal(s.saveCustomRow(p.id, { words: 'hlu', kind: 'service', page: 'home' }).name, 'Trending on Hulu'); a.throws(() => s.saveCustomRow(p.id, { words: 'nope', kind: 'service', page: 'home' }), /Choose a streaming/); a.throws(() => s.saveCustomRow(p.id, { words: 'x', kind: 'titles', page: 'youtube' }), /cannot go there/); clearTimeout(s.timer); fs.rmSync(f, { force: true });
});
t('YouTube history from Firefox: accounts, days, resume, only what changed', () => {
  const a = require('node:assert/strict'), { owner, history, daysAgo, face } = require('../firefox/src/read'), { fromAccount, find } = require('../src/core/history'), now = new Date('2026-12-26T12:00:00'), L = (id, title, pct, len = '10:00') => ({ lockupViewModel: { contentId: id, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO', contentImage: { x: { overlays: [{ badge: { text: len } }, { bar: { startPercent: pct } }] } }, metadata: { lockupMetadataViewModel: { title: { content: title }, metadata: { m: { metadataRows: [{ metadataParts: [{ text: { content: 'Road Notes' } }] }] } } } } } }), S = (title, ...v) => ({ itemSectionRenderer: { header: { h: { title: { runs: [{ text: title }] } } }, contents: v } }), H = (id, ...s) => `<script>ytcfg.set({"LOGGED_IN":true,"DATASYNC_ID":"${id}||"});var ytInitialData = ${JSON.stringify({ c: s })};</script>`;
  a.equal(owner(H('me')), 'me||'); a.equal(owner('{"LOGGED_IN":false,"DATASYNC_ID":"x||"}'), null); a.deepEqual(['Today', 'Yesterday', 'Wednesday', 'Dec 20', 'Dec 30', 'Dec 20, 2024', 'huh'].map(x => daysAgo(x, now)), [0, 1, 3, 6, 361, 736, null]);
  a.equal(face(")]}'\n" + JSON.stringify({ d: [{ accountItem: { accountName: { simpleText: 'No' }, isSelected: false } }, { accountItem: { accountName: { simpleText: 'Brandon' }, isSelected: true } }] })).name, 'Brandon');
  const list = history(H('me', S('Today', L('aaaaaaaaaaa', 'Van build', 40), L('bbbbbbbbbbb', 'Done one', 100)), S('Yesterday', L('ccccccccccc', 'Bread', 25, '1:00:00'))), now); a.deepEqual(list.map(v => [v.id, v.pct, v.days, v.duration]), [['aaaaaaaaaaa', 40, 0, 600], ['bbbbbbbbbbb', 100, 0, 600], ['ccccccccccc', 25, 1, 3600]]);
  const p = { progress: {} }, t0 = +now; a.equal(fromAccount(p, list, t0), 3); a.equal(p.progress['yt:ccccccccccc'].time, 900); a.equal(p.progress['yt:aaaaaaaaaaa'].time, 240); a.equal(fromAccount(p, list, t0 + 6e4), 0); p.progress['yt:aaaaaaaaaaa'] = { ...p.progress['yt:aaaaaaaaaaa'], time: 500, at: t0 + 12e4 }; a.equal(fromAccount(p, list, t0 + 18e4), 0); a.equal(p.progress['yt:aaaaaaaaaaa'].time, 500);
  list[0].pct = 95; a.equal(fromAccount(p, list, t0 + 24e4), 1); a.equal(p.progress['yt:aaaaaaaaaaa'].time, 570); a.equal(find(p, 'bread').videos[0].resume, 900); a.equal(fromAccount(p, [{ id: 'bad', title: 'x' }, null, { id: 'ddddddddddd', title: 'short #shorts' }], t0), 0);
});

t('calendar: days, seasons that land together, premieres worth listing, and the date for this country', () => {
  const C = require('../src/core/calendar'), span = { from: '2027-01-01', to: '2027-06-30' };
  a.deepEqual(C.dayOf('2027-01-05T00:00:00.000Z'), { day: '2027-01-05', at: null }); a.equal(C.dayOf('nope'), null); a.equal(C.dayOf(null), null);
  const at = new Date(2027, 0, 5, 18).toISOString(); a.equal(C.dayOf(at).day, '2027-01-05');
  const e = C.episodes([1, 2, 3].map(n => ({ season: 2, episode: n, released: '2027-02-01' })).concat({ season: 2, episode: 4, released: '2027-02-08' }, { season: 2, episode: 5, released: '2027-02-15' }, { season: 2, episode: 6, released: '2027-02-15' }, { season: 0, episode: 1, released: '2027-02-02' }, { season: 1, episode: 1, released: '2020-01-01' }), span);
  a.deepEqual(e.map(x => [x.day, x.text]), [['2027-02-01', 'Season 2 starts'], ['2027-02-08', 'Season 2, episode 4'], ['2027-02-15', 'Season 2, episodes 5 to 6']]);
  const S = (imdb, o = {}, n = {}) => ({ season: 1, number: 1, airdate: '2027-01-07', airstamp: '2027-01-08T02:00:00+00:00', ...n, _embedded: { show: { name: imdb, type: 'Scripted', language: 'English', weight: 99, externals: { imdb }, webChannel: { name: 'Netflix', country: null }, ...o } } });
  const p = C.premieres([S('tt1'), S('tt2', { weight: 60 }), S('tt3', {}, { number: 2 }), S('tt4', { type: 'Talk Show' }), S('tt5', {}, { season: 2027 }), S('tt6', { webChannel: null, network: { name: 'BBC', country: { code: 'GB' } }, weight: 97 }), S('tt7', { webChannel: null, network: { name: 'ABC', country: { code: 'US' } }, weight: 97 }), S('tt8', { externals: {} })], 'US', span);
  a.deepEqual(p.map(x => x.imdb), ['tt1', 'tt7']); a.equal(p[0].at, null); a.ok(p[1].at); a.equal(p[1].day, '2027-01-07');
  a.equal(C.filmDay([{ day: '2026-12-02', land: 'Q1' }, { day: '2026-12-18', land: 'Q30' }], 'Q30'), '2026-12-18'); a.equal(C.filmDay([{ day: '2027-01-28', land: 'Q28' }, { day: '2026-07-31', land: 'Q36' }], 'Q30'), '2026-07-31');
});
t('reminders: only what comes out after they were set, once it is really out', () => {
  const C = require('../src/core/calendar'), now = new Date(2027, 1, 10, 12).getTime(), r = (events, set = new Date(2027, 0, 20).getTime()) => ({ ref: 'series|tt1', item: { type: 'series' }, at: set, events });
  a.equal(C.due(r([{ day: '2027-01-10', text: 'old' }]), now), null); a.equal(C.due(r([{ day: '2027-02-11', text: 'later' }]), now), null);
  a.equal(C.due(r([{ day: '2027-02-10', at: now + 3600e3, text: 'tonight' }]), now), null); a.equal(C.due(r([{ day: '2027-02-10', at: now - 1, text: 'just now' }]), now).text, 'just now');
  a.equal(C.due(r([{ day: '2027-02-03', text: 'one' }, { day: '2027-02-10', text: 'two' }]), now).key, 'drop:series|tt1|2027-02-10'); a.equal(C.next(r([{ day: '2027-02-10', text: 'x' }, { day: '2027-02-17', text: 'y' }]), now).text, 'y');
});

t('release dates read out of sentences: the newest plan, only for what is ahead', () => {
  const { readText: R } = require('../src/core/when'), now = new Date(2026, 11, 26).getTime(), f = (s, o) => { const r = R(s, o, now); return r && [r.day || r.about, r.text]; };
  a.deepEqual(f('The first season was released on November 3, 2023. The second season is scheduled to premiere on January 19, 2027.', { aired: 1 }), ['2027-01-19', 'Season 2 starts']);
  a.deepEqual(f('Season 2 is set to be released on 19 January 2027.', { aired: 1 }), ['2027-01-19', 'Season 2 starts']);
  a.deepEqual(f('Originally planned for 2026, the third season was delayed to early 2028.', { aired: 2 }), ['early 2028', 'Season 3 starts']);
  a.deepEqual(f('A third season is expected in 2028. The second season premieres in March 2027.', { aired: 1 }), ['March 2027', 'Season 2 starts']);
  a.equal(f('The second season was released on January 19, 2024. The series was set in 2077 Tokyo.', { aired: 2 }), null); a.equal(f('In December 2023, it was renewed for a second season.', { aired: 1 }), null);
  a.equal(f('Season 2 premiered in 2025.', { aired: 1 }), null); a.equal(f('The second season has 6 episodes. A video game is due in 2028.', { aired: 1 }), null);
  a.deepEqual(f('The film is scheduled to be released in the United States on May 28, 2027. A sequel is planned for 2029.', { film: true }), ['2027-05-28', 'Movie release']);
});
t('TVmaze: next episode, nothing planned, unknown show', async () => {
  const { tvmaze } = require('../src/core/when'), now = new Date(2026, 11, 26).getTime(), G = (s, e, code = 200) => async u => ({ ok: code === 200, status: code, json: async () => /embed/.test(u) ? { _embedded: { nextepisode: e } } : s });
  const n = await tvmaze('tt1', G({ id: 5, status: 'Running', webChannel: { name: 'Netflix', country: null }, _links: { nextepisode: {} } }, { season: 2, number: 1, airdate: '2027-01-19', airstamp: '2027-01-19T12:00:00+00:00' }), now); a.deepEqual([n.day, n.at, n.text, n.on], ['2027-01-19', null, 'Season 2 starts', 'Netflix']);
  a.deepEqual(await tvmaze('tt1', G({ id: 5, status: 'Ended', _links: {} }), now), { over: true }); a.equal(await tvmaze('tt1', G(null, null, 404), now), null);
});

t('release dates: real sentences from Wikipedia', () => {
  const { readText: R } = require('../src/core/when'), now = new Date(2026, 11, 26).getTime(), f = (aired, ...s) => { const r = R(s.join('\n'), { aired }, now); return r && `${r.text} ${r.day || r.about}`; };
  a.equal(f(1, 'In December 2023, the series was renewed for a second season, which is set to premiere on January 19, 2027.', 'In August 2026, the series was renewed for a third and final season.', 'The second season, consisting of six episodes, is set to premiere in January 2027.', 'The second season, set to consist of six episodes, was originally scheduled to premiere in 2026 but was delayed to January 19, 2027.'), 'Season 2 starts 2027-01-19');
  a.equal(f(2, 'The first season was filmed in Alberta from July 2021 to June 2022; the third is filming in British Columbia from March 2026 to February 2027.', 'A third season is expected to air in 2027.', 'Filming is taking an eight-week hiatus from November 18 before a final five weeks of production from January 18 to February 22, 2027.'), 'Season 3 starts 2027');
  a.equal(f(3, 'The series was renewed for a third season in June 2024, which premiered on June 21, 2026.', 'A fourth and final season is in development and expected to be released in 2028.'), 'Season 4 starts 2028');
  a.equal(f(3, 'On July 25, 2026, Apple announced at San Diego Comic-Con that the final season would premiere in summer 2027 and unveiled a short promotional video.', 'In December 2024, the series was renewed for a fourth and final season, which is set to premiere on July 9, 2027.'), 'Season 4 starts 2027-07-09');
  a.equal(f(3, 'The eight-episode third season was broadcast between April 12 and May 31, 2026.', 'The eight-episode third season premiered on April 12, 2026, and concluded on May 31.'), null);
  a.equal(f(2, 'Filming of the third season began in July 2026, with Kogonada as the new producing director.', 'The third season is scheduled to finish filming in March 2027.'), null);
});

t('passwords: hashed, checked, and slowed down after wrong tries', () => {
  const L = require('../src/core/locks'), x = L.make('dino77'); a.ok(!JSON.stringify(x).includes('dino77')); a.ok(L.fits(x, ' dino77 ')); a.ok(!L.fits(x, 'dino78')); a.ok(!L.fits(null, '')); a.throws(() => L.make('abc'), /at least 4/); a.match(L.spare(), /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const d = {}, T = new L.Tries(d, () => { }); for (let i = 0; i < 4; i++) T.wrong('p', 0); T.check('p', 1); T.wrong('p', 0); a.throws(() => T.check('p', 1), /Wait 30 seconds/); T.check('p', 31e3); T.wrong('p', 31e3); a.throws(() => new L.Tries(d, () => { }).check('p', 32e3), /Wait 59 seconds/); T.right('p'); T.check('p', 32e3);
});
t('ratings: read, compared, and never guessed', async () => {
  const R = require('../src/core/ratings'); a.deepEqual(['Rated PG-13', 'pg13', 'TV-Y7-FV', 'tv-ma', 'TVPG', 'Not Rated', 'NR', 'Approved', 'Unrated', '', null, '18'].map(R.read), ['PG-13', 'PG-13', 'TV-Y7', 'TV-MA', 'TV-PG', null, null, null, null, null, null, null]);
  a.equal(R.strictest(['TV-G', 'TV-14', 'TV-Y7']), 'TV-14'); a.equal(R.strictest([null]), null); a.deepEqual(R.abroad([{ p: 'P2629', label: 'PG certificate' }, { p: 'P1981', label: 'FSK 12' }]), { r: 'PG-13', by: 'Wikidata', from: 'Germany: FSK 12' }); a.equal(R.abroad([{ p: 'P9', label: 'x' }]), null);
  const get = l => async () => ({ ok: true, json: async () => ({ results: l }) }), A = (n, r, d = '2020-01-01') => ({ artistName: n, trackName: n, contentAdvisoryRating: r, releaseDate: d });
  a.equal((await R.apple({ type: 'series', name: 'Bluey', year: 2018 }, get([A('Bluey: Minisodes', 'TV-Y'), A('Bluey', 'TV-Y'), A('Bluey', 'TV-G')]))).r, 'TV-G'); a.equal(await R.apple({ type: 'series', name: 'Hilda', year: 2018 }, get([A('Hilda Furacao', 'TV-14')])), null); a.equal(await R.apple({ type: 'movie', name: 'Heidi', year: 2015 }, get([A('Heidi', 'G', '1937-01-01')])), null);
  const all = {}, r = new R.Ratings({ all, save: () => { }, meta: async () => null, gap: 0 }, async u => { if (/wikidata/.test(u)) return { ok: true, json: async () => ({ results: { bindings: [{ id: { value: 'tt1' }, p: { value: 'x/P1657' }, rLabel: { value: 'PG' } }] } }) }; if (/itunes/.test(u) && /Down/.test(u)) return { ok: false, status: 500 }; return { ok: true, json: async () => ({ results: [] }) }; });
  await r.many([{ type: 'movie', imdb: 'tt1', name: 'One', ref: 'a' }, { type: 'series', imdb: 'tt2', name: 'Two', ref: 'b' }, { type: 'series', imdb: 'tt3', name: 'Down', ref: 'c' }]); a.equal(r.of({ imdb: 'tt1' }).r, 'PG'); a.equal(r.of({ imdb: 'tt2' }), null); a.ok(r.known({ imdb: 'tt2' })); a.ok(!r.known({ imdb: 'tt3' }), 'asked again when a source was down');
  r.set({ imdb: 'tt2' }, 'TV-G'); r.put({ imdb: 'tt2' }, null); a.equal(r.of({ imdb: 'tt2' }).by, 'parent'); a.throws(() => r.set({ imdb: 'tt2' }, 'X'));
});
t('kids: age range, settings kept in bounds, and YouTube judged carefully', () => {
  const K = require('../src/core/kids'), ten = { from: 9, to: 11 }, three = { from: 2, to: 4 }; const S = (n, r, k, d = '') => K.suits({ name: n, description: d }, r, k);
  a.equal(S('Ms. Rachel', 'TV-G', ten), 0); a.equal(S('Paw Patrol', 'TV-Y', ten), 0); a.ok(S('Ms. Rachel', 'TV-G', three) > 0); a.ok(S('Finding Nemo', 'G', ten) > 0); a.ok(S('Percy Jackson', 'TV-PG', ten) > S('Something', 'TV-Y7', { from: 2, to: 6 })); a.equal(S('Grown up', 'R', ten), 0);
  const k = K.tidy({ from: 12, to: 8, ratings: ['G', 'PG', 'nope', 'PG-13'], services: ['dnp', 'xx'], daily: 7, yt: { add: [' dinosaurs ', 'dinosaurs'], block: ['spider', 'C++'], channels: [{ id: 'bad' }, { id: 'UC' + 'a'.repeat(22), name: 'A' }], topics: ['science', 'zzz'] } }); a.deepEqual([k.from, k.to, k.ratings, k.services, k.daily, k.yt.add, k.yt.topics, k.yt.channels.length], [8, 12, ['G', 'PG', 'PG-13'], ['dnp'], 0, ['dinosaurs'], ['science'], 1]);
  a.deepEqual(K.packChannels(K.tidy({ from: 9, to: 11, yt: { topics: ['learn'] } }))[0].channels.map(c => c.name), ['Homeschool Pop', 'TED-Ed']); a.ok(K.packChannels(K.tidy({ from: 2, to: 3, yt: { topics: ['learn'] } }))[0].channels.some(c => c.name === 'Ms Rachel'));
  const v = (title, o) => ({ title, channel: 'Fossil Friends', duration: 600, ...o }); a.ok(K.looksSafe(v('How dinosaurs lived'), k)); for (const t of ['Scary dinosaurs', 'Dinosaur PRANK', 'Spiders in space', 'What?!! Dinosaurs', 'Learn C++', 'Tiny #shorts']) a.ok(!K.looksSafe(v(t), k), t); a.ok(!K.looksSafe(v('Dinosaurs', { live: true }), k)); a.ok(!K.looksSafe(v('Dinosaurs', { duration: 30 }), k)); a.ok(K.looksFine(v('The skilled gunner bird'), k), 'words only match whole words');
  a.ok(K.pageSafe('"isFamilySafe":true,"category":"Film \\u0026 Animation"')); a.ok(!K.pageSafe('"isFamilySafe":false,"category":"Education"')); a.ok(!K.pageSafe('"isFamilySafe":true,"category":"Gaming"')); a.ok(!K.pageSafe('"category":"Education"')); a.ok(!K.pageSafe('"status":"LOGIN_REQUIRED","isFamilySafe":true,"category":"Education"'));
});

t('health: plain reasons, and a wait that only real progress restarts', () => {
  const { look } = require('../src/core/health'), x = { kind: 'torrent', resolution: 1080, size: 0 }; let r = look(x, 'start', { peers: 0, sending: 0, mbps: 0 }, 1000); a.match(r.text, /Nobody has answered/); a.equal(r.left, 20);
  for (let s = 2; s < 15; s++) r = look(x, 'start', { peers: 3, sending: 0, mbps: 0 }, s * 1000); a.match(r.text, /found 3 people, but nobody is sending/); a.equal(r.left, 7);
  r = look(x, 'start', { peers: 3, sending: 2, mbps: 12 }, 15000); a.equal(r.left, null); a.match(r.text, /12 Mbps from 2 people/); r = look(x, 'start', { peers: 3, sending: 1, mbps: 1 }, 16000); a.equal(r.left, 40); a.match(r.text, /slow: 1.0 Mbps from 1 person. This video needs about 5.0 Mbps/);
  const h = { kind: 'direct', from: 'Real-Debrid' }; a.equal(look(h, 'stall', null, 0).text, 'Real-Debrid stopped sending the video'); for (let s = 1; s < 15; s++) r = look(h, 'stall', null, s * 1000); a.equal(r.left, 0);
});

t('streams: a slow add-on does not hold up a good copy; outros guessed from neighbours', async () => {
  const A2 = require('../src/core/addons'), S2 = require('../src/core/skips'), was = globalThis.fetch, j = o => ({ ok: true, json: async () => o }), ad = n => ({ url: `https://${n}.x/manifest.json`, enabled: true, manifest: { name: n, resources: ['stream'], types: ['series'], idPrefixes: ['tt'], catalogs: [] } });
  try {
    globalThis.fetch = async u => { if (u.includes('slow.x')) await new Promise(r => setTimeout(r, 3000)); return j({ streams: [1, 2].map(n => ({ name: 'A 1080p', title: '👤 50', infoHash: (u.includes('slow') ? 'a' : 'b').repeat(39) + n })) }); }; const at = Date.now(), r = await A2.fetchStreams([ad('slow'), ad('fast')], [{ type: 'series', id: 'tt1:1:1' }], 200); a.equal(r.streams.length, 2); a.ok(Date.now() - at < 1000);
    const o = { 4: [1307, 1420], 6: [1310, 1422], 3: [1300, 1412], 7: null }; globalThis.fetch = async u => { const e = new URL(u).searchParams.get('episode'); return u.includes('introdb') ? j({ outro: o[e] ? { start_sec: o[e][0], end_sec: o[e][1], confidence: 1 } : null }) : j({ segments: {} }); }; const g = await S2.episodeSkips({ imdb: 'tt7777777', season: 1, episode: 5, duration: 1413 }); a.deepEqual(g, [{ kind: 'outro', start: 1301, end: 1413, sure: true }]);
  } finally { globalThis.fetch = was; }
});

t('streams: a copy the service has to download first comes after all that are ready', () => {
  const S = n => describe({ name: n, url: 'https://x.y/' + n.length }, 'X'), l = rank([S('[TB download] 2160p'), S('[TB⬇️] Comet 1080p x'), S('[TB+] 720p'), S('[TB⚡] Comet 480p')]); a.deepEqual(l.map(s => !!s.waiting), [false, false, true, true]); a.equal(l[0].resolution, 720);
});

t('streams: what this PC would have to convert in 4K gives way to what it plays by itself', () => {
  const S = (n, x = {}) => describe({ name: n, url: 'https://x.y/' + n.length + n.slice(-3), ...x }, 'X'), all = () => [S('2160p x265 a'), S('2160p web bb'), S('1080p x264 ccc'), S('1080p hevc dddd'), S('720p x264 eeeee')], names = l => l.map(s => `${s.resolution} ${s.codec}`);
  a.deepEqual(names(rank(all(), 0, 'english', null, false, ['h264', 'hevc'])).slice(0, 2), ['2160 hevc', '2160 null']); a.deepEqual(names(rank(all(), 0)).slice(0, 2), ['2160 hevc', '2160 null'], 'not known yet: as before');
  const weak = rank(all(), 0, 'english', null, false, ['h264', 'vp9']); a.deepEqual(names(weak).slice(0, 2), ['1080 h264', '1080 hevc']); a.deepEqual(weak.filter(s => s.heavy).length, 2, 'both 4K ones are kept in mind for a TV');
  a.equal(names(rank([...all(), S('2160p x264 ffffff')], 0, 'english', null, false, ['h264']))[0], '2160 h264', '4K that it does play stays first'); a.equal(rank(all(), 1080, 'english', null, false, ['h264']).filter(s => s.heavy).length, 0, 'above the limit somebody set: not for a TV either');
});
t('search: the well known title comes before what nobody knows', async () => {
  const { order } = await import('../ui/search-order.js'), T = (name, poster, rating) => ({ ref: name + (poster || '') + Math.random(), name, poster, rating }), story = { label: 'Matches in the story or cast', items: [T('Star Wars: Maul - Shadow Lord', 'p', 8.1), T('The Clone Wars', 'p', 8.4)] };
  const rows = order('maul', [T('Maul'), T('Maul'), T('Mauler', 'p', 3.1), T('Mauli', 'p', 5.5), T('Maul Dogs', 'p')], story); a.equal(rows[0].items[0].name, 'Star Wars: Maul - Shadow Lord'); a.equal(rows[0].items.length, 6); a.deepEqual(rows[1].items.map(i => i.name), ['The Clone Wars']);
  a.equal(order('dune', [T('Dune Drifter', 'p', 3), T('Dune', 'p', 8)], null)[0].items[0].name, 'Dune'); a.equal(order('it', [T('Italian Job', 'p', 7), T('It', 'p', 7.3)], null)[0].items[0].name, 'It');
});

t('files in somebody’s TorBox: the link that comes with them plays, and they stay out of a search', async () => {
  const A2 = require('../src/core/addons'), { TitleIndex } = require('../src/core/merge'), smart = require('../src/core/smart'), was = globalThis.fetch, file = { id: 'torbox:torrents-1', type: 'other', name: 'Star.Wars.Maul.S01.2160p.WEB-DL' };
  const ad = { url: 'https://tio.x/torbox=secret/manifest.json', enabled: true, manifest: { name: 'Torrentio TB', resources: [{ name: 'stream', types: ['movie', 'series'], idPrefixes: ['tt'] }, { name: 'meta', types: ['other'], idPrefixes: ['torbox'] }], types: ['movie', 'series', 'other'], catalogs: [{ id: 'torrentio-torbox-torrents', name: 'TorBox', type: 'other', extra: [{ name: 'skip' }] }, { id: 'find', name: 'Find', type: 'series', extra: [{ name: 'search' }] }] } };
  const real = { id: 'tt39000000', type: 'series', name: 'Star Wars: Maul', releaseInfo: '2026' }, url = 'https://tio.x/go/1';
  globalThis.fetch = async u => ({ ok: true, json: async () => u.includes('/meta/') ? { meta: { ...file, videos: [{ id: 'torbox:torrents-1:7', title: 'Maul.S01E01.2160p.mkv', season: 1, episode: 1, streams: [{ url }, { url: 'http://192.168.1.5/x' }] }, { id: 'torbox:torrents-1:8', title: 'two' }] } } : { metas: /skip/.test(u) ? [] : [file, real] } });
  try {
    const index = new TitleIndex(), e = index.add(file, { name: 'Torrentio TB' }), m = await A2.fetchMeta([ad], e), l = A2.ownStreams(m, 'torbox:torrents-1:7');
    a.equal(l.length, 1, 'never one that leads into a home network'); a.equal(l[0].url, url); a.equal(l[0].kind, 'direct'); a.equal(l[0].resolution, 2160); a.deepEqual(A2.ownStreams(m, 'torbox:torrents-1:8'), []); a.deepEqual(A2.ownStreams(null, 'x'), []); a.ok(!JSON.stringify(m).includes('secret'));
    a.deepEqual((await A2.searchTitles([ad], 'star wars', index)).map(x => x.name), ['Star Wars: Maul']); a.deepEqual((await smart.smartSearch([ad], 'maul', index, async () => null)).items.map(x => x.name), ['Star Wars: Maul']);
    a.ok(!A2.isFile(index.add({ id: 'kitsu:1', type: 'anime', name: 'A' }))); } finally { globalThis.fetch = was; }
});

t('streams: a well shared copy beats a sharper one that hardly anybody has', () => {
  const T = (n, k) => describe({ name: n, infoHash: k.repeat(40) }, 'X'), best = (...l) => { const x = rank(l.map((n, i) => T(n, 'abcdef'[i])))[0]; return `${x.resolution}/${x.seeds}`; };
  a.equal(best('4k 👤 32', '1080p 👤 182', '1080p 👤 11'), '1080/182'); a.equal(best('4k 👤 300', '1080p 👤 900'), '2160/300'); a.equal(best('1080p 👤 3', '720p 👤 40'), '720/40'); a.equal(best('1080p 👤 30', '720p 👤 400'), '1080/30');
});

t('search: spaces do not matter, and a slow add-on does not hold it up', async () => {
  const A2 = require('../src/core/addons'), { TitleIndex } = require('../src/core/merge'), was = globalThis.fetch, ad = n => ({ url: `https://${n}.x/manifest.json`, enabled: true, manifest: { name: n, resources: ['catalog'], types: ['series'], catalogs: [{ type: 'series', id: 'top', extra: [{ name: 'search' }] }] } });
  try { globalThis.fetch = async u => { if (u.includes('slowsearch')) await new Promise(r => setTimeout(r, 6000)); return { ok: true, json: async () => ({ metas: [['tt1000001', 'Vision Quest: The Full Picture'], ['tt1000002', 'A Quest'], ['tt1000003', 'VisionQuest']].map(([id, name]) => ({ id, name, type: 'series' })) }) }; };
    const at = Date.now(), l = await A2.searchTitles([ad('slowsearch'), ad('quicksearch')], 'vision quest', new TitleIndex()); a.deepEqual(l.map(x => x.name), ['VisionQuest', 'Vision Quest: The Full Picture', 'A Quest']); a.ok(Date.now() - at < 5000);
  } finally { globalThis.fetch = was; }
});

t('search: whatever is typed, no title the add-ons found is ever dropped', async () => {
  const { order } = await import('../ui/search-order.js'), smart = require('../src/core/smart'), fs2 = require('fs'), src = fs2.readFileSync(require('path').join(__dirname, '../src/core/smart.js'), 'utf8');
  const genre = [...src.slice(src.indexOf('const GENRES'), src.indexOf('const WORD')).matchAll(/'([a-z0-9 ]{6,})'/g)].flatMap(m => m[1].split(' ')), extra = ['new', 'best', 'top', 'old', 'classic', 'short', '1984', '90s', 'movies', 'show', 'like']; a.ok(genre.length > 90);
  const names = w => [`Vision ${w}`, `Vision${w[0].toUpperCase()}${w.slice(1)}`, `The ${w} Games`, `${w}`, `Somebody Else’s ${w}`, 'Amélie', 'WALL·E', 'Love, Death & Robots', '進撃の巨人', '9-1-1', 'M*A*S*H'].map((name, i) => ({ ref: `r${i}`, name }));
  for (const w of [...genre, ...extra]) for (const q of [`vision ${w}`, w, `the ${w} games`]) for (const idea of [undefined, null, { label: 'Adventure movies and shows', items: [{ ref: 'x1', name: 'Other' }, { ref: 'r2', name: 'dup' }] }, { label: 'Matches in the story or cast', items: [{ ref: 'x2', name: 'Another' }] }]) {
    const l = names(w), out = order(q, l, idea).flatMap(r => r.items.map(i => i.ref)); for (const i of l) a.ok(out.includes(i.ref), `${q}: ${i.name}`); a.equal(new Set(out).size, out.length);
  }
  const first = (q, ...n) => order(q, n.map((name, i) => ({ ref: 'n' + i, name })), { label: 'Adventure', items: [{ ref: 'z', name: 'Z' }] })[0].items.map(i => i.name); a.deepEqual(first('vision quest', 'A Quest', 'VisionQuest'), ['VisionQuest']); a.deepEqual(first('amelie', 'Amélie'), ['Amélie']); a.deepEqual(first('911', '9-1-1'), ['9-1-1']); a.deepEqual(first('love death and robots', 'Love, Death & Robots'), ['Love, Death & Robots']); a.deepEqual(first('wall e', 'WALL·E'), ['WALL·E']);
});

t('featured: five a day, friends first, nothing disliked or repeated', () => {
  const F = require('../src/core/featured'), l = (p, n, why) => Array.from({ length: n }, (_, i) => ({ item: { ref: p + i, name: p + i }, why })), from = { friends: [], fresh: l('n', 3, 'New season'), picks: [...l('a', 20, 'Because you liked X'), ...l('b', 20, 'Picked for you')], page: l('p', 60) }, T = 1e12;
  const one = F.choose(null, from, { now: T }); a.equal(one.items.length, 5); a.equal(one.items.filter(x => x.tag === 'fresh').length, 2); a.ok(new Set(one.items.map(x => x.why)).size >= 3); a.deepEqual(F.choose(one, from, { now: T + 3600e3 }).items.map(x => x.item.ref), one.items.map(x => x.item.ref));
  const two = F.choose(one, from, { now: T + 25 * 3600e3 }); a.ok(!two.items.some(x => one.items.some(y => y.item.ref === x.item.ref)));
  const bad = one.items[1].item.ref, less = F.choose(one, from, { now: T + 60e3, not: r => r === bad }); a.equal(less.items.length, 5); a.ok(!less.items.some(x => x.item.ref === bad)); a.equal(less.items.filter(x => one.items.some(y => y.item.ref === x.item.ref)).length, 4);
  const pal = F.choose(one, { ...from, friends: [{ item: { ref: 'f1', name: 'F' }, by: 'Kim' }] }, { now: T + 60e3 }); a.equal(pal.items[0].by, 'Kim'); a.equal(pal.items.length, 5);
  let all = new Set(), cur = null; for (let d = 0; d < 12; d++) { cur = F.choose(cur, from, { now: T + d * 25 * 3600e3 }); cur.items.forEach(x => all.add(x.item.ref)); } a.ok(all.size >= 55, String(all.size));
});
t('weather: codes, scenes and town search', async () => {
  const W = require('../src/core/weather'), was = globalThis.fetch; a.equal(W.read(95).storm, true); a.equal(W.read(75).snow, 1); a.equal(W.read(0).text, 'Clear'); a.equal(W.sceneFor({ lat: 47.2, lon: -122.4, country: 'US', region: 'Washington' }), 'pnw'); a.equal(W.sceneFor({ lat: 29.4, lon: -98.5, country: 'US', region: 'Texas' }), 'hills');
  try { globalThis.fetch = async u => ({ ok: true, json: async () => u.includes('geocoding') ? { results: [{ name: 'Austin', admin1: 'Minnesota', country: 'United States', country_code: 'US', latitude: 43, longitude: -92 }, { name: 'Austin', admin1: 'Texas', country: 'United States', country_code: 'US', latitude: 30, longitude: -97 }] } : { current: { temperature_2m: 5, weather_code: 63, cloud_cover: 40, wind_speed_10m: 9 } } }); a.deepEqual((await W.find('Austin, TX')).map(x => x.region), ['Texas']); a.equal((await W.find('Austin')).length, 2); const n = await W.now({ lat: 30.123, lon: -97.456 }); a.equal(n.rain, .65); a.equal(n.cloud, .8); } finally { globalThis.fetch = was; }
});
t('streaming services: all of a service, page by page, and search inside it', async () => {
  const a = require('node:assert/strict'), S = require('../src/core/services'), { TitleIndex } = require('../src/core/merge'), was = global.fetch, asked = []; const all = Array.from({ length: 230 }, (_, i) => ({ node: { objectType: 'SHOW', content: { title: i === 229 ? 'VisionQuest' : `Show ${i}`, originalReleaseYear: 2020, originalReleaseDate: '2020-01-01', genres: [{ shortName: 'scf' }], externalIds: { imdbId: i === 5 ? null : `tt77${String(i).padStart(5, '0')}` }, scoring: null } } })); let down = false;
  global.fetch = async (u, o) => { if (down || !String(u).includes('justwatch')) throw new Error('away'); const { f, n, o: at, c: land } = JSON.parse(o.body).variables; if (!f) return { ok: true, json: async () => ({ data: { packages: [{ shortName: 'dnz', clearName: 'Disney Plus' }, { shortName: 'dch', clearName: 'Disney Plus Amazon Channel' }] } }) }; asked.push({ ...f, land }); const l = (f.objectTypes?.[0] === 'MOVIE' ? [] : all).filter(x => !f.searchQuery || x.node.content.title.toLowerCase().includes(f.searchQuery.toLowerCase())); return { ok: true, json: async () => ({ data: { popularTitles: { totalCount: l.length, edges: l.slice(at, at + n) } } }) }; };
  try {
    const ix = new TitleIndex(), c = await S.catalog('dnp', ix); a.equal(c.whole, true); a.equal(c.totals.series, 230); a.equal(c.rows[0].items.length, 99); a.deepEqual(asked[0].packages, ['dnp']);
    const m = await S.more('dnp', 'series', 200, ix); a.equal(m.next, null); a.equal(m.items.at(-1).name, 'VisionQuest'); a.equal((await S.more('dnp', 'series', 0, ix)).next, 100);
    for (const q of ['VisionQuest', 'vision quest', 'Vision-Quest']) a.deepEqual((await S.search('dnp', q, ix)).map(x => x.name), ['VisionQuest'], q); a.deepEqual(await S.search('dnp', 'zzzz', ix), []); a.equal(asked[0].land, 'US'); asked.length = 0; a.equal((await S.catalog('dnp@GB', ix)).whole, true); a.deepEqual([asked[0].land, asked[0].packages], ['GB', ['dnz']]); await a.rejects(S.catalog('hlu@GB', ix), /does not list Hulu/); a.equal(S.split('nfx@ZZ').c, 'US'); down = true; await a.rejects(S.search('hlu', 'x1', ix)); await a.rejects(S.catalog('hlu', ix), /not answering/); await a.rejects(S.search('nope', 'xx', ix));
  } finally { global.fetch = was; }
});
t('Marvel in story order: every title once, watched marks and what is next', async () => {
  const a = require('node:assert/strict'), M = require('../src/core/marvel'), { TitleIndex } = require('../src/core/merge'), was = global.fetch; a.equal(new Set(M.ORDER.map(x => x.id)).size, M.ORDER.length); a.ok(M.ORDER.length > 65); const at = n => M.ORDER.findIndex(x => x.name === n); a.ok(at('Captain America: The First Avenger') < at('Iron Man') && at('Avengers: Infinity War') < at('Avengers: Endgame') && at('WandaVision') < at('VisionQuest'));
  global.fetch = async () => ({ ok: true, json: async () => ({ results: { bindings: [{ id: { value: 'tt99999999' }, name: { value: 'Next One' }, day: { value: '2027-01-02T00:00:00Z' }, show: { value: '1' } }, { id: { value: 'tt0371746' }, name: { value: 'Iron Man' }, day: { value: '2026-12-30T00:00:00Z' } }] } }) });
  try { a.deepEqual((await M.since(undefined, Date.parse('2027-02-01'))).map(x => [x.id, x.type]), [['tt99999999', 'series']]); const p = { progress: { x: { item: { imdb: 'tt13968252' }, time: 95, duration: 100 } }, marvel: { tt0458339: 1 } }, l = await M.list(p, new TitleIndex(), e => ({ name: e.name, imdb: e.imdb })); a.deepEqual(l.slice(0, 3).map(x => [x.done, x.next]), [[true, false], [true, false], [false, true]]); a.equal(l.filter(x => x.next).length, 1); a.equal(l.at(-1).item.name, 'Next One'); } finally { global.fetch = was; }
});
t('national parks: each town gets the best known one near it', () => {
  const a = require('node:assert/strict'), { parkFor, parkById, PARKS } = require('../src/core/parks'), at = (lat, lon, country = 'US') => parkFor({ lat, lon, country })?.id; a.equal(PARKS.length, 63); a.equal(at(47.25, -122.44), 'rainier'); a.equal(at(29.42, -98.49), 'big-bend'); a.equal(at(37.77, -122.42), 'yosemite'); a.equal(at(37.57, 126.98, 'KR'), 'bukhansan'); a.equal(at(35.68, 139.69, 'JP'), 'fuji-hakone-izu'); a.equal(at(51.5, -.1, 'GB'), 'south-downs'); a.equal(at(64.1, -51.7, 'GL'), undefined); a.equal(parkFor(null), null); a.equal(parkById('zion').name, 'Zion'); const idaho = (lat, lon) => parkFor({ lat, lon, country: 'US', region: 'Idaho' })?.id; for (const [la, lo] of [[43.62, -116.2], [47.68, -116.78], [43.49, -112.03], [42.56, -114.46], [46.42, -117.02]]) a.equal(idaho(la, lo), 'sawtooth'); a.equal(parkFor({ lat: 47.66, lon: -117.43, country: 'US', region: 'Washington' }).id !== 'sawtooth', true); a.equal(parkById('sawtooth').kind, 'National Recreation Area'); const art = require('fs').readFileSync(require('path').join(__dirname, '../ui/park-scenes.js'), 'utf8') + require('fs').readFileSync(require('path').join(__dirname, '../ui/land.js'), 'utf8'); const { WORLD } = require('../src/core/parks'); a.equal(new Set([...PARKS, ...WORLD].map(p => p.id)).size, PARKS.length + WORLD.length); for (const p of [...PARKS, ...WORLD]) a.ok(art.includes(`\n    ${p.art}(`) || art.includes(`\n  ${p.art}(`) || art.includes(`'${p.art}'(`) || art.includes(`${p.art}: o =>`), p.art);
});
t('friend codes and letters: only the friend can open one, resent until it arrives, strangers can only ask', async () => {
  const a = require('node:assert/strict'), L = require('../src/core/letters'), createPost = require('../src/post'), k = L.make(), m = L.make(), z = L.make(); a.equal(L.readCode(` hi ${L.codeOf(k.x)} `), k.x); a.throws(() => L.readCode(L.codeOf(k.x).slice(0, -1) + '_')); a.throws(() => L.readCode('hello')); a.notEqual(L.box(k.x), L.box(m.x));
  const s = L.seal(k, m.x, { t: 'secret words' }); a.ok(!s.includes('secret') && !s.includes(k.x)); a.deepEqual(L.unseal(m, s), { from: k.x, letter: { t: 'secret words' } }); a.throws(() => L.unseal(z, s)); a.throws(() => L.unseal(m, s.replace(/"b":"(.{40})./, (x, y) => `"b":"${y}${x.at(-1) === 'A' ? 'B' : 'A'}`)));
  // Two people and a relay
  const boxes = {}; let down = false; const relay = async (u, o = {}) => { const [, top] = /ntfy\.sh\/(\w+)/.exec(u); if (down) throw new Error('away'); if (o.method === 'POST') { (boxes[top] ||= []).push(o.body); return { ok: true }; } return { ok: true, body: (async function* () { await new Promise((r, no) => o.signal.addEventListener('abort', () => no(new Error('stop')))); })() }; };
  const person = name => { const p = { id: name, name }, said = [], post = createPost({ store: { save() { }, soon() { } }, profile: () => p, emit: (n, x) => n === 'post-new' && said.push(x), seal: JSON.stringify, unseal: JSON.parse, fetch: relay }); return { p, post, api: post.api, said }; }, B = person('Brandon'), K = person('Kim'), X = person('Stranger');
  const deliver = async () => { for (let i = 0; i < 3; i++) { await Promise.all([B, K, X].map(x => x.post.flush())); for (const x of [B, K, X]) { if (!x.p.post?.key) continue; const t = L.box(JSON.parse(x.p.post.key).x), l = boxes[t] || []; boxes[t] = []; for (const y of l) x.post.take(x.p, y); } } await Promise.all([B, K, X].map(x => x.post.flush())); };
  a.equal(B.api.postState().code, null); const code = K.api.postCode(); B.api.postAdd(code); a.throws(() => B.api.postAdd(code), /already/); a.throws(() => K.api.postAdd(code), /your own/); await deliver(); a.equal(K.said[0].kind, 'ask'); a.equal(K.api.postState().asks[0].name, 'Brandon'); K.api.postAccept(K.api.postState().asks[0].key); await deliver(); a.equal(B.api.postState().friends[0].name, 'Kim'); a.equal(B.api.postState().friends[0].back, true); a.equal(B.p.post.out.length, 0);
  const kim = B.api.postState().friends[0].key, bra = K.api.postState().friends[0].key; B.api.postSend(kim, { text: 'You will love this', content: { kind: 'title', item: { type: 'movie', name: 'Saltwater', imdb: 'tt9000002', ids: [{ type: 'movie', id: 'tt9000002' }] } } }); a.equal(B.api.postChat(kim).messages.at(-1).state, 'waiting'); await deliver(); a.equal(B.api.postChat(kim).messages.at(-1).state, 'got'); a.equal(K.p.inbox[0].content.item.name, 'Saltwater'); a.equal(K.api.postState().friends[0].unread, 1); a.equal(K.api.postChat(bra).messages[0].text, 'You will love this'); a.equal(K.api.postState().friends[0].unread, 0); a.deepEqual(K.said.at(-1).title, 'Saltwater');
  down = true; K.api.postSend(bra, { text: 'one' }); await deliver(); a.equal(K.p.post.out.filter(x => x.letter.k !== 'read').length, 1); down = false; for (const x of K.p.post.out) x.tried = 0; K.post.stop(); K.post.start(); await deliver(); a.equal(B.api.postChat(kim).messages.at(-1).text, 'one'); a.equal(K.p.post.out.length, 0);
  X.api.postCode(); X.p.friends.push({ key: L.readCode(code), name: 'Kim' }); X.api.postSend(L.readCode(code), { text: 'spam' }); await deliver(); a.equal(K.api.postState().friends.length, 1); a.equal(K.api.postState().asks.length, 0); a.throws(() => createPost({ store: { save() { } }, profile: () => ({ name: 'x', kid: {} }) }).api.postCode(), /grown-ups/); for (const x of [B, K, X]) x.post.stop();
});
t('Discord: what it says, only when asked to, never for kids', async () => {
  const a = require('node:assert/strict'), net = require('node:net'), path = '/tmp/couchside-discord-' + process.pid, got = [], D = require('../src/discord'), { activity, pack } = D, ep = { content: { kind: 'title', item: { name: 'Harbor Lights', imdb: 'tt9000000' }, video: { season: 2, episode: 3 } }, time: 60, duration: 600 };
  const x = activity(ep, 'title', 1e6); a.deepEqual([x.type, x.details, x.state, x.timestamps], [3, 'Harbor Lights', 'Season 2, episode 3', { start: 940000, end: 1540000 }]); a.ok(!JSON.stringify(activity(ep, 'app')).includes('Harbor')); a.match(activity({ ...ep, paused: true }, 'title').state, /paused/); a.equal(activity(null, 'title'), null);
  const s = net.createServer(c => c.on('data', b => { while (b.length) { const n = b.readUInt32LE(4), op = b.readUInt32LE(0), j = JSON.parse(b.subarray(8, 8 + n)); got.push([op, j]); if (op === 0) c.write(pack(1, { evt: 'READY', data: { user: { id: '1', username: 'bran', global_name: 'Bran' } } })); b = b.subarray(8 + n); } })); await new Promise(r => s.listen(path, r)); process.env.COUCHSIDE_DISCORD_PIPE = path;
  try {
    let p = { discord: null }, playing = ep; const wait = () => new Promise(r => setTimeout(r, 60)), d = D({ profile: () => p, now: async () => playing, id: '123' }), said = () => got.filter(g => g[0] === 1).map(g => g[1].args.activity), HIM = { id: '1', name: 'Bran' }, HER = { id: '2', name: 'Jess' };
    await d.tick(); p = { discord: 'title', discordUser: HIM, kid: {} }; await d.tick(); p = { discord: 'title' }; await d.tick(); a.equal(got.length, 0, 'not for kids, not before an account is linked');
    a.deepEqual(await d.whoIs(), HIM); a.equal(said().length, 0); p = { discord: 'title', discordUser: HIM }; await d.tick(); await wait(); a.equal(got[0][1].client_id, '123'); a.equal(said()[0].details, 'Harbor Lights'); await d.tick(); a.equal(said().length, 1);
    playing = { ...ep, content: { ...ep.content, item: { name: 'Her show' } } }; p = { discord: 'title', discordUser: HER }; await d.tick(); await wait(); await d.tick(); await wait(); a.equal(said().length, 2); a.equal(said()[1], null, 'his status is cleared'); a.ok(!JSON.stringify(got).includes('Her show'), 'her show never reaches his Discord'); d.stop();
  } finally { delete process.env.COUCHSIDE_DISCORD_PIPE; s.close(); }
});

t('sending an add-on: private links are never sent, only the plain public one', async () => {
  const a = require('node:assert/strict'), { share, read } = require('../src/core/addon-share'), M = { id: 'tor', name: 'Tor', behaviorHints: { configurable: true } }, asked = [], load = async u => { asked.push(u); if (u === 'https://t.example.com/manifest.json' || u === 'https://b.example.com/stremio/manifest.json') return M; throw new Error('no'); };
  a.deepEqual(await share({ url: 'https://t.example.com/manifest.json', manifest: M }, { load }), { u: 'https://t.example.com/manifest.json', n: 'Tor' }); a.equal(asked.length, 0);
  const r = await share({ url: 'https://t.example.com/realdebrid=SECRETKEY/manifest.json', manifest: M }, { load }); a.deepEqual(r, { u: 'https://t.example.com/manifest.json', n: 'Tor', s: 1 });
  a.equal((await share({ url: 'https://b.example.com/stremio/SECRETKEY/x/manifest.json', manifest: M }, { load })).u, 'https://b.example.com/stremio/manifest.json');
  a.equal((await share({ url: 'https://t.example.com/manifest.json?key=SECRETKEY', manifest: M }, { load })).u, 'https://t.example.com/manifest.json');
  a.equal((await share({ url: 'https://c.example.com/SECRETKEY/manifest.json', manifest: M }, { load, list: [{ id: 'tor', url: 'https://pub.example.com/tor/manifest.json' }] })).u, 'https://pub.example.com/tor/manifest.json');
  for (const url of ['https://c.example.com/SECRETKEY/manifest.json', 'http://192.168.1.5:7000/manifest.json', 'https://me:pw@c.example.com/manifest.json']) await a.rejects(share({ url, manifest: M }, { load }), /will not send/);
  a.ok(!asked.some(u => /SECRET|pw/.test(u)), 'a key was even asked for');
  for (const u of ['http://a.com/manifest.json', 'https://127.0.0.1/manifest.json', 'https://pc.local/manifest.json', 'https://a.com/x', 'javascript:alert(1)']) a.equal(read({ u, n: 'x' }), null); a.equal(read({ u: 'https://a.com/manifest.json', n: 'x\u0000y' }).n, 'x y');
});

t('messages when both are there: instant, received and read, the slow relay left alone, and read receipts can be turned off', async () => {
  const a = require('node:assert/strict'), createPost = require('../src/post'), L = require('../src/core/letters'), meet = require('./meet'), { Pool } = require('../src/relay'), m = meet(), url = await m.start(), wait = ms => new Promise(r => setTimeout(r, ms)), until = async f => { for (let i = 0; i < 100; i++) { if (f()) return; await wait(40); } throw new Error('never: ' + f); }; let posts = 0;
  const slow = async (u, o) => { if (o?.method === 'POST') { posts++; return { ok: true }; } await new Promise((r, no) => o.signal.addEventListener('abort', () => no(new Error('stop')))); };
  const person = name => { const p = { id: name, name }, said = [], pool = new Pool([url]), post = createPost({ store: { save() { }, soon() { } }, profile: () => p, emit: (n, x) => n === 'post-new' && said.push(x), seal: JSON.stringify, unseal: JSON.parse, fetch: slow, meet: pool, quick: 500 }); return { p, post, api: post.api, said, pool }; }, B = person('Brandon Tester'), K = person('Kimberly Tester'), code = x => x.api.postCode(), key = x => L.readCode(code(x));
  code(B); code(K); await until(() => B.pool.up && K.pool.up); await wait(50); B.api.postAdd(code(K)); await until(() => K.said.length === 1); K.api.postAccept(key(B)); await until(() => B.api.postState().friends[0].back); await wait(200); posts = 0;
  B.api.postSend(key(K), { text: 'Movie night?' }); const mine = () => B.api.postChat(key(K)).messages.at(-1); a.equal(mine().state, 'waiting'); await until(() => mine().state === 'got'); a.ok(mine().gotAt); a.equal(K.api.postState().friends[0].unread, 1);
  K.api.postChat(key(B), false); await wait(200); a.equal(mine().state, 'got', 'not read while nobody looks'); a.equal(K.api.postState().friends[0].unread, 1); K.api.postChat(key(B)); await until(() => mine().state === 'read'); a.ok(mine().read); await wait(700); a.equal(posts, 0, 'nothing went the slow way'); a.equal(B.p.post.out.length + K.p.post.out.length, 0);
  B.p.receipts = false; a.equal(mine().state, 'got'); K.api.postSend(key(B), { text: 'Yes' }); await until(() => B.api.postState().friends[0].unread === 1); B.api.postChat(key(K)); await wait(250); a.equal(K.api.postChat(key(B)).messages.at(-1).state, 'got');
  K.post.stop(); await wait(100); B.api.postSend(key(K), { text: 'Still there?' }); a.equal(posts, 0); await until(() => posts === 1); a.ok(!m.log.some(([, x]) => /Movie night|Still there|Kimberly|Brandon|Tester/.test(x))); B.post.stop(); B.pool.close(); K.pool.close(); m.stop();
});

t('new uploads: when a channel’s feed does not answer, its own page is read, newest first, no Shorts', async () => {
  const a = require('node:assert/strict'), { YouTube, newest, agoTime } = require('../src/core/youtube'), now = Date.now(), V = (id, title, when, extra = {}) => ({ videoRenderer: { videoId: id, title: { runs: [{ text: title }] }, ownerText: { runs: [{ text: 'X' }] }, publishedTimeText: { simpleText: when }, lengthText: { simpleText: '10:00' }, ...extra } }), asked = [];
  a.ok(Math.abs(agoTime('3 days ago', now) - (now - 3 * 864e5)) < 5); a.ok(agoTime('2 hours ago', now) > agoTime('1 day ago', now));
  const page = { contents: [V('aaaaaaaaaa1', 'Old one', '2 weeks ago'), V('aaaaaaaaaa2', 'New one', '4 hours ago'), V('aaaaaaaaaa3', 'A short', '1 hour ago', { navigationEndpoint: { reelWatchEndpoint: {} } })] }, yt = new YouTube(async u => { asked.push(u); if (/feeds/.test(u)) throw new Error('404'); return `<script>var ytInitialData = ${JSON.stringify(page)};</script>`; });
  const r = await newest(yt, [{ id: 'UCfallback', name: 'Garage' }]); a.deepEqual(r.videos.map(v => [v.title, v.channel]), [['New one', 'Garage'], ['Old one', 'Garage']]); a.equal(r.failed, 0); a.equal(asked.length, 2);
});

t('HDR: read from the name, wanted only where it can be seen, Dolby Vision alone comes last', () => {
  const a = require('node:assert/strict'), { hdrOf } = require('../src/core/streams'), S = (n, i) => describe({ name: n, url: `https://x.com/${i}` }, 'A'), first = (hdr, ...l) => rank(l.map(S), 0, 'english', null, hdr)[0].url.at(-1);
  a.deepEqual(['Film 2160p HDR10+ HEVC', 'Film 2160p WEB-DL DV HDR', 'Film.2160p.DV.WEB-DL', 'Film 2160p BluRay REMUX DoVi', 'Film 2160p WEB', 'Film HDRip 1080p', 'Film 2160p HDR', 'Dolby Vision 4K', 'DVDRip'].map(hdrOf), ['hdr', 'hdr', 'dv', 'hdr', null, null, 'hdr', 'dv', null]);
  a.equal(first(true, '2160p', '2160p HDR'), '1'); a.equal(first(false, '2160p HDR', '2160p'), '1'); a.equal(first(true, '1080p HDR', '2160p'), '1'); a.equal(first(false, '2160p HDR', '1080p'), '0'); a.equal(first(true, '2160p DV', '1080p'), '1'); a.equal(first(true, '2160p DV'), '0');
});

t('Firefox and phones: when the place is taken after a restart, Couchside keeps trying', async () => {
  const a = require('node:assert/strict'), net = require('net'), { Remote } = require('../src/remote'), said = [], block = net.createServer(); await new Promise(ok => block.listen(0, ok)); const r = new Remote({ store: { data: {}, save() { }, soon() { } }, emit() { }, note: w => said.push(w) }); r.port = block.address().port; r.announce = () => { };
  const keep = setInterval(() => { }, 50), on = r.keepOn(40); await new Promise(ok => setTimeout(ok, 150)); a.equal(r.server, null); await new Promise(ok => block.close(ok)); a.equal(await on, true); a.ok(r.server.listening); r.stop(); clearInterval(keep); a.deepEqual(said, ['could not listen', 'listening']);
});

t('The better copy: size for its length, not how many share it; HDR and the very best on request', () => {
  const a = require('node:assert/strict'), L = ['2160p x265 WEBRip 👤 95 💾 5.1 GB', '2160p WEB-DL x265 👤 20 💾 27 GB', '2160p WEB-DL HDR x265 👤 30 💾 28 GB', '2160p BluRay REMUX HDR x265 👤 9 💾 84 GB', '1080p x264 👤 300 💾 16 GB', '[TB download] 2160p HDR 💾 60 GB', 'AI Upscaled 2160p 👤 50 💾 30 GB', '2160p HDR10 x265 👤 400 💾 6 GB'];
  const go = (hdr, more, l = L) => rank(l.map((n, i) => describe({ name: n, url: `https://x.com/${i}` }, 'A')), 0, 'english', null, hdr, null, { minutes: 158, ...more }).map(s => s.url.at(-1)).join('');
  a.equal(go(false)[0], '1'); a.equal(go(true).slice(0, 3), '237'); a.equal(go(true, { aim: 'best' })[0], '3'); a.equal(go(false, { aim: 'best' })[0], '1'); a.equal(go(true).at(-1), '5', 'not there yet'); a.ok(go(false).indexOf('4') < go(false).indexOf('6'), 'a real 1080p before one blown up');
  a.equal(go(false, { minutes: 24 }, ['1080p 👤 90 💾 300 MB', '1080p 👤 10 💾 1.4 GB'])[0], '1');
  a.equal(go(true, { aim: 'best' }, ['2160p HDR COMPLETE UHD BLURAY 💾 92 GB', '2160p HDR WEB-DL 💾 70 GB', 'Film.2160p.UHD.BluRay.REMUX.HDR 💾 62 GB', '1080p BDRemux 💾 30 GB']), '2130', 'Blu-ray first, a whole disc last');
  a.equal(go(true, { aim: 'fast' }, ['2160p HDR 💾 28 GB', '1080p x264 💾 16 GB', '1080p x264 💾 5.5 GB', '720p 💾 2 GB', '1080p x264 💾 900 MB'])[0], '2', 'fast: 1080p at a modest size');
  const T = (n, k) => describe({ name: n, infoHash: k.repeat(40) }, 'X'); a.equal(rank([T('2160p 👤 90 💾 60 GB', 'a'), T('2160p 👤 400 💾 12 GB', 'b')], 0, 'english', null, false, null, { minutes: 120 })[0].seeds, 400, 'a torrent too big for its people waits');
  for (const k of ['fast', 'balanced', 'best']) for (let n = 0; n < 9; n++) a.equal(go(true, { aim: k }, L), go(true, { aim: k }, L));
});

t('Gemini: models, the right parts of an article, answers with their sources', () => {
  const a = require('node:assert/strict'), G = require('../src/core/gemini'), M = n => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] });
  a.deepEqual(G.pick(['gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-3.8-flash', 'gemini-3-flash-preview', 'gemini-2.5-flash', 'gemini-4-argon', 'gemini-3.5-flash-lite'].map(M)), ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.5-flash']);
  a.equal(G.reception('Intro\n== Plot ==\nEnd\n== Reception ==\nTop\n=== Critical response ===\nGood\n==== Season 2 ====\nBetter\n=== Accolades ===\nPrize\n=== Audience response ===\nLoud\n== Legacy ==\nNo\n== Critical reception ==\nMore'), 'Top\nGood\nBetter\nLoud\nMore');
  a.ok(G.allowed('US')); a.ok(!G.allowed('GB')); a.ok(!G.allowed('de')); a.deepEqual(G.shape('nonsense', []).sections, []); a.deepEqual(G.shape('{"overall":{"text":"","sources":[]},"like":[],"complaints":[],"fit":{"text":"x","sources":[]}}', [{ url: 'u', title: 't' }]).sections, []);
});
t('Poster small print: only real versions count, and Atmos is read', () => { const a = require('node:assert/strict'), { marksOf, names } = require('../src/core/marks'), S = o => ({ kind: 'direct', resolution: 1080, hdr: null, atmos: false, ...o }); a.deepEqual(names(marksOf([S({ resolution: 2160, poor: true }), S({ atmos: true, waiting: true })])), []); a.deepEqual(names(marksOf([S({ resolution: 2160 }), S({ hdr: 'hdr' }), S({ hdr: 'dv' }), S({ atmos: true })])), ['4K', 'HDR', 'Dolby Atmos']); a.deepEqual(names(marksOf([S({ hdr: 'dv' })])), []); });
t('YouTube chapters: from the list, or from times in the description', async () => { const a = require('node:assert/strict'), { YouTube } = require('../src/core/youtube'), P = o => 'var ytInitialData = ' + JSON.stringify(o) + ';', of = async (id, about) => new YouTube(async () => P({ contents: { x: { attributedDescription: { content: about } } } })).chapters(id);
  a.deepEqual((await of('a1', 'Hi\n0:00 Intro\n1:05 - The ride\n(1:02:03) Home again\nThanks')).map(c => [c.start, c.title]), [[0, 'Intro'], [65, 'The ride'], [3723, 'Home again']]); a.deepEqual(await of('a2', 'See 2:30 for the crash\n4:10 more'), []); a.deepEqual((await of('a3', 'Start 0:00\nMiddle – 3:00\nEnd 9:59')).map(c => c.title), ['Start', 'Middle', 'End']); });

t('Summaries: slowed-down Wikipedia is asked again, and Rotten Tomatoes fills in when there is no article', async () => {
  const a = require('node:assert/strict'), G = require('../src/core/gemini'), who = require('../src/core/who'); a.match(who, /^Couchside\/\d+\.\d+\.\d+ \(https:\/\/github\.com\//); G.gap = 0; G.second = 1; const asked = [], R = (o, status = 200) => ({ ok: status < 300, status, headers: { get: k => k === 'retry-after' ? '2' : null }, json: async () => o });
  const answer = JSON.stringify({ overall: { text: 'Mostly liked.', sources: [2] }, like: [{ text: 'The views', sources: [2, 1] }], complaints: [], fit: { text: 'If you like slow dramas.', sources: [2] } }); let busy = 1, sent = null;
  const get = async (u, o) => { asked.push(u); if (/generativelanguage/.test(u)) { sent = JSON.parse(o.body); return R({ candidates: [{ content: { parts: [{ text: 'Here:\n```json\n' + answer + '\n```' }] }, urlContextMetadata: { urlMetadata: [{ retrievedUrl: 'https://www.rottentomatoes.com/tv/the_madison', urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_SUCCESS' }, { retrievedUrl: 'https://www.metacritic.com/tv/the-madison/', urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_ERROR' }] } }] }); } a.equal(o.headers['user-agent'], who); if (busy-- > 0) return R({}, 429); if (/sparql/.test(u)) return R({ results: { bindings: [{ rt: { value: 'tv/the_madison' } }] } }); return R({ query: { pages: {} } }); };
  const T = { ref: 'x', type: 'series', name: 'The Madison', year: 2026, imdb: 'tt31199857' }, ai = { key: 'k', models: ['gemini-3.5-flash-lite'] }; answer.length; let s = await G.summarize(ai, T, get); a.deepEqual(sent.tools, [{ url_context: {} }]); a.deepEqual(s.sources.map(x => x.title), ['The Madison, on Rotten Tomatoes']); a.equal(s.sections[0].items[0].parts[0].text, 'Mostly liked.'); a.deepEqual(s.sections[1].items[0].parts[0].cites, [0]);
  busy = 1; await a.rejects(G.summarize(ai, T, get, false), /busy/); busy = 99; s = await G.summarize(ai, T, get); a.equal(s.sources.length, 1, 'works with Wikipedia away altogether');
  a.deepEqual(G.reviewPages({ type: 'movie', name: 'Spider-Man: No Way Home', year: 2021 }).map(x => x.url), ['https://www.rottentomatoes.com/m/spider_man_no_way_home_2021', 'https://www.rottentomatoes.com/m/spider_man_no_way_home', 'https://www.metacritic.com/movie/spider-man-no-way-home/']);
});

t('sound tracks: language from the tag or the name, and a TV gets only the right one', () => {
  const S = require('../src/core/sounds'), { hints, fit } = require('../src/core/language'); a.equal(S.langOf('rus'), 'ru'); a.equal(S.langOf('und', 'Дубляж'), 'ru'); a.equal(S.langOf('', 'English 5.1'), 'en'); a.equal(S.langOf('', 'Stereo'), null);
  const M = '#EXTM3U\r\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="one",LANGUAGE="rus",DEFAULT=YES,AUTOSELECT=YES,URI="1.m3u8"\r\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="two",LANGUAGE="eng",DEFAULT=NO,URI="2.m3u8"\r\n#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="s",NAME="x",URI="3.m3u8"\r\n#EXT-X-STREAM-INF:BANDWIDTH=1,AUDIO="a"\r\nv.m3u8', l = S.offered(M), x = S.choose(l, 'en', null), o = S.only(M, x);
  a.deepEqual(l.map(t => [t.lang, t.on]), [['ru', true], ['en', false]]); a.equal(x.lang, 'en'); a.ok(!/rus/.test(o) && /LANGUAGE="eng".*DEFAULT=YES/.test(o) && /SUBTITLES/.test(o) && /v\.m3u8/.test(o)); a.equal(S.only(M, { name: 'gone', tag: '' }), M);
  a.equal(S.choose(S.offered('#EXTM3U'), 'en', null), null); a.equal(S.choose([{ lang: 'ru', on: true }, { lang: 'ja' }], 'en', 'ja').lang, 'ja'); a.ok(S.stray('ru', 'en', 'ja')); a.ok(!S.stray('ja', 'en', 'ja')); a.ok(!S.stray(null, 'en', null));
  a.equal(fit(hints('Во все тяжкие 1080p LostFilm'), 'english', 'en'), 0); a.equal(fit(hints('Во все тяжкие / Breaking Bad MVO + Original'), 'english', 'en'), 1); a.equal(fit(hints('Breaking Bad 1080p'), 'english', 'en'), 1);
});
t('friends’ add-ons: names for all, links only without anything private, no adult ones, and never more than a letter holds', async () => {
  const a = require('node:assert/strict'), { wares, readWares } = require('../src/core/addon-share'), M = (id, o = {}) => ({ id, name: id.toUpperCase(), description: 'x'.repeat(300), ...o }), load = async () => { throw new Error('no'); };
  const l = await wares([{ url: 'https://plain.example.com/manifest.json', manifest: M('plain') }, { url: 'https://tor.example.com/realdebrid=SECRETKEY123/manifest.json', manifest: M('tor') }, { url: 'https://user:pw@x.example.com/manifest.json', manifest: M('login') }, { url: 'http://192.168.1.5:7000/manifest.json', manifest: M('lan') }, { url: 'https://xxx.example.com/manifest.json', manifest: M('xxx', { behaviorHints: { adult: true } }) }, { url: 'https://off.example.com/manifest.json', enabled: false, manifest: M('off') }], { load });
  a.deepEqual(l.map(x => [x.n, x.u]), [['PLAIN', 'https://plain.example.com/manifest.json'], ['TOR', undefined], ['LOGIN', undefined], ['LAN', undefined]]); a.ok(!/SECRET|pw@|192\.168/.test(JSON.stringify(l)));
  const many = await wares(Array.from({ length: 60 }, (_, i) => ({ url: `https://s${i}.example.com/manifest.json`, manifest: M('addon' + i) })), { load }); a.ok(Buffer.byteLength(JSON.stringify(many)) <= 2600 && many.length > 10);
  a.deepEqual(readWares([{ n: 'A', u: 'https://k.example.com/key=1/manifest.json?x=1' }, { n: '' }, null, { n: 'B\u0000', u: 'javascript:1', s: 1 }]), [{ n: 'A' }, { n: 'B' }]); a.deepEqual(readWares('x'), []);
});

t('Gemini search: only what was typed is sent, made-up answers are cleaned, and a used-up limit is not asked again', async () => {
  const a = require('node:assert/strict'), G = require('../src/core/gemini'), sent = [], ok = (o, status = 200) => ({ ok: status < 300, status, json: async () => o }), say = o => ok({ candidates: [{ content: { parts: [{ text: typeof o === 'string' ? o : JSON.stringify(o) }] } }] }), ai = { key: 'k', models: ['gemini-3.8-flash', 'gemini-3.5-flash-lite'] };
  let replies = [say({ say: 'Sea *stories*', titles: [{ name: 'Harbor Lights', year: 2021, type: 'series' }, { name: 'Harbor Lights', year: 2021, type: 'series' }, { name: '' }, { name: '<b>X</b>', year: 5 }], searches: ['a', 'a', '', 'b'] })]; const get = async (u, o) => { sent.push([u, JSON.parse(o.body)]); return replies.shift(); };
  const r = await G.find(ai, 'quiet shows by the sea', 'all', get, new Date('2027-01-02')); a.equal(r.say, 'Sea stories'); a.deepEqual(r.titles, [{ name: 'Harbor Lights', year: 2021, type: 'series' }, { name: 'b X /b', year: null, type: 'movie' }]); a.deepEqual(r.searches, ['a', 'b']);
  a.match(sent[0][0], /3\.8-flash:/); a.equal(sent[0][1].contents[0].parts[0].text, 'Today is 2027-01-02.\nRequest: quiet shows by the sea'); a.ok(!sent[0][0].includes('k=')); // the one that knows most comes first
  replies = [ok({}, 503), say({ say: '', titles: [], searches: ['x'] })]; a.deepEqual((await G.find(ai, 'q', 'music', get)).searches, ['x']); // busy: the other one, once
  const up = () => ok({ error: { message: 'q', details: [{ retryDelay: '30s' }] } }, 429), rest = new Map(), now = new Date(); sent.length = 0; replies = [up(), say({ titles: [], searches: ['y'] })]; a.deepEqual((await G.find(ai, 'q', 'all', get, now, rest)).searches, ['y']); a.equal(sent.length, 2);
  sent.length = 0; replies = [up()]; await a.rejects(G.find(ai, 'q', 'all', get, now, rest), e => e.rest === 60e3 && /used up/.test(e.message)); a.equal(sent.length, 1); a.match(sent[0][0], /lite/); // the used-up one is left alone
  sent.length = 0; await a.rejects(G.find(ai, 'q', 'all', get, now, rest), /used up/); a.equal(sent.length, 0);
  const y = G.wanted(JSON.stringify({ say: '', titles: [], searches: [], from: 1990, to: 1999, plain: 'christmas romcom 90s' })); a.deepEqual([y.from, y.to, y.plain], [1990, 1999, 'christmas romcom 90s']); a.ok(!('from' in G.wanted('{"from":0,"to":0}')));
  a.equal(G.restFor({ error: { details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProject' }] }] } }), 3600e3); replies = [say('no json'), say('{"titles":[]}')]; await a.rejects(G.find(ai, 'q', 'all', get), /no idea/); a.equal(G.wanted('{"titles":"x","searches":{}}').titles.length, 0);
});

t('covers: every add-on\'s picture is remembered, also when two entries turn out to be one', () => {
  const a = require('node:assert/strict'), { TitleIndex } = require('../src/core/merge'), x = new TitleIndex(), m = (id, poster, o = {}) => ({ id, type: 'series', name: 'Home Repair', releaseInfo: '2013-', poster, ...o }), pics = e => [e.poster, ...e.posters || []];
  let e = x.add(m('tt1827882', 'https://a.test/1.jpg'), { name: 'A' }); e = x.add(m('tt1827882', 'https://b.test/1.jpg'), { name: 'B' }); e = x.add(m('tt1827882', 'https://a.test/1.jpg'), { name: 'C' }); e = x.add(m('tt1827882', 'javascript:1'), { name: 'D' }); a.deepEqual(pics(e), ['https://a.test/1.jpg', 'https://b.test/1.jpg']);
  for (let i = 2; i < 12; i++) e = x.add(m('tt1827882', `https://c.test/${i}.jpg`), { name: 'E' }); a.ok(pics(e).length <= 5);
});

t('forecast: five days and the next twelve hours, without the hour that has begun', async () => {
  const W = require('../src/core/weather'), was = globalThis.fetch; let asked = '';
  try {
    globalThis.fetch = async u => { asked = String(u); return { ok: true, json: async () => ({ daily: { time: ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'], weather_code: [61, 73, 0, 45, 95], temperature_2m_max: [8, 1, null, 5, 6], temperature_2m_min: [4, -4, 1, 2, 3], precipitation_probability_max: [90, null, 0, 5, 60] }, hourly: { time: Array.from({ length: 13 }, (_x, i) => `2026-12-29T${String(8 + i).padStart(2, '0')}:00`), temperature_2m: Array(13).fill(5), weather_code: Array(13).fill(0), precipitation_probability: Array(13).fill(0), is_day: Array.from({ length: 13 }, (_x, i) => i < 9 ? 1 : 0) } }) }; };
    const r = await W.ahead({ lat: 11.111, lon: 22.222 }); a.match(asked, /latitude=11\.1&/); a.match(asked, /forecast_hours=13/); a.deepEqual(r.days.map(d => [d.day.slice(8), d.sky, d.text, d.wet]), [['29', 'rain', 'Rain', 90], ['30', 'snow', 'Snow', null], ['01', 'fog', 'Fog', 5], ['02', 'storm', 'Thunderstorm', 60]]);
    a.equal(r.hours.length, 12); a.equal(r.hours[0].at.slice(11), '09:00'); a.equal(r.hours[0].sky, 'sun'); a.equal(r.hours.at(-1).sky, 'moon');
  } finally { globalThis.fetch = was; }
});
