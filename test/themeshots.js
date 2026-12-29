// Pictures of the Home page in every theme, for the theme choice in Settings. Made with the app itself and made-up titles.
// usage: xvfb-run node test/themeshots.js <app folder> <output folder>
const [, , APP, OUT] = process.argv, { _electron } = require('playwright-core'), mock = require('./mock'), fs = require('fs'), D = '/tmp/e2e/data-shots', sleep = ms => new Promise(r => setTimeout(r, ms)); fs.rmSync(D, { recursive: true, force: true }); fs.mkdirSync(D, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
(async () => {
  mock.start(); mock.stremio(); const env = { ...process.env, COUCHSIDE_DATA: D }; delete env.NODE_OPTIONS; let w;
  const app = await _electron.launch({ args: [APP, '--no-sandbox', '--password-store=basic', '--disable-gpu', '--no-proxy-server', '--ignore-certificate-errors', '--host-resolver-rules=' + ['com', 'io', 'net', 'org', 'tv', 'app', 'club'].map(x => `MAP *.${x} 127.0.0.1:8443`).join(', ')], env });
  for (let i = 0; i < 100 && !w; i++) { w = app.windows().find(x => /127\.0\.0\.1:\d+\/$/.test(x.url())); await sleep(150); } const C = (m, ...a) => w.evaluate(([m, a]) => window.couchside.call(m, ...a), [m, a]);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(x => x.getTitle() === 'Couchside').setContentSize(1180, 760));
  const p = await C('createProfile', { name: 'Sam' }); await C('selectProfile', p.id); await C('stremioLogin', 'a@b.c', 'right'); await C('updateProfile', p.id, { hello: 'off' }); await w.evaluate(() => localStorage.setItem('test-settings', JSON.stringify(['You', 'Look']))); await w.reload(); await w.click('.face >> nth=0'); await w.waitForSelector('.top');
  await w.click('[data-tab=settings]'); await w.click('.theme-card:has-text("National park")'); await w.fill('[aria-label="Your town"]', 'Tacoma, WA'); await w.keyboard.press('Enter'); await w.click('.places button:has-text("Tacoma")'); await sleep(1500);
  for (const [n, name, tone] of [['classic', 'Classic', 'Dark'], ['live', 'National park', 'Light'], ['bookshop', 'Cozy bookshop', 'Light'], ['rooftop', 'Rooftop Dusk', 'Theme default'], ['clean-light', 'Clean', 'Light'], ['clean-dark', 'Clean', 'Dark']]) {
    await w.click('[data-tab=settings]'); await w.click(`.theme-card:has-text("${name}")`); await sleep(400); const t = w.locator(`#tone >> button:has-text("${tone}")`); if (await t.count()) await t.first().click(); await sleep(500); await w.click('[data-tab=home]'); await w.mouse.move(5, 400); await sleep(5000); await w.screenshot({ path: `${OUT}/${n}.png` }); console.log(n);
  } await app.close(); process.exit();
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
