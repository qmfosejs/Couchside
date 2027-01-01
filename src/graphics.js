'use strict';
// Laptops often have two graphics cards, and Windows gives everyday programs the weak one. Couchside asks for the strong one, as it may have to play 4K.
// Not when the PC ran on battery the last time, and never again after the strong one made trouble.
const fs = require('fs'), path = require('path');
const MAKER = { 0x10de: 'NVIDIA', 0x1002: 'AMD', 0x1022: 'AMD', 0x8086: 'Intel', 0x5143: 'Qualcomm', 0x1414: 'none, Windows draws by itself' };
const file = app => path.join(app.getPath('userData'), 'graphics.json'), read = app => { try { return JSON.parse(fs.readFileSync(file(app), 'utf8')) || {}; } catch { return {}; } };
const keep = (app, x) => { try { fs.writeFileSync(file(app), JSON.stringify({ ...read(app), ...x })); } catch { /* only a preference */ } };
let asked = false;
function choose(app) {
  const was = read(app); if (process.platform === 'win32' && !was.battery && !was.trouble) { app.commandLine.appendSwitch('force_high_performance_gpu'); asked = true; }
  app.on('child-process-gone', (_e, d) => { if (asked && d.type === 'GPU' && /^(crashed|launch-failed|abnormal-exit|integrity-failure)$/.test(d.reason)) keep(app, { trouble: true }); });
  app.whenReady().then(() => { const { powerMonitor } = require('electron'), on = battery => keep(app, { battery }); on(powerMonitor.isOnBatteryPower()); powerMonitor.on('on-battery', () => on(true)); powerMonitor.on('on-ac', () => on(false)); }).catch(() => { });
}
async function about(app) {
  const l = (await app.getGPUInfo('basic').catch(() => null))?.gpuDevice || [], name = x => MAKER[x.vendorId] || 'Unknown card', used = l.find(x => x.active) || l[0], helps = app.getGPUFeatureStatus().video_decode;
  return { card: used ? name(used) : null, cards: [...new Set(l.map(name))], asked, video: /^enabled/.test(helps || '') ? 'helped by the card' : 'not helped by the card' };
}
module.exports = { choose, about };
