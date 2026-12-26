'use strict';
// Finds Firefox on this PC, and opens the add-on or YouTube in it even when another browser is the usual one.
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const SIGNED = path.join(__dirname, '..', 'vendor', 'couchside-for-firefox.xpi'), LOOSE = path.join(__dirname, '..', 'vendor', 'couchside-for-firefox.zip');
function where() {
  const e = process.env, all = [e.COUCHSIDE_FIREFOX, ...[e.ProgramFiles, e['ProgramFiles(x86)'], e.LOCALAPPDATA].filter(Boolean).map(d => path.join(d, 'Mozilla Firefox', 'firefox.exe')), e.LOCALAPPDATA && path.join(e.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'firefox.exe')];
  return all.find(f => { try { return f && fs.lstatSync(f); } catch { return false; } }) || null;
}
const signed = () => fs.existsSync(SIGNED);
const PAGES = { youtube: 'https://www.youtube.com/', debugging: 'about:debugging#/runtime/this-firefox' };
function open(what) { const exe = where(), at = what === 'addon' ? signed() && SIGNED : PAGES[what]; if (!exe || !at) return false; const c = spawn(exe, [at], { detached: true, stdio: 'ignore' }); c.on('error', () => { }); c.unref(); return true; }
// Opens Firefox minimized, unless it is already running
function quietly() {
  const exe = where(); if (!exe || process.platform !== 'win32') return;
  require('child_process').execFile('tasklist', ['/FI', 'IMAGENAME eq firefox.exe', '/NH'], { windowsHide: true }, (e, out) => { if (e || /firefox\.exe/i.test(out)) return; const c = spawn('cmd.exe', ['/d', '/s', '/c', `"start "" /min "${exe}""`], { windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore' }); c.on('error', () => { }); });
}
// Until Mozilla has signed the add-on it can only be loaded by hand, from a file that is easy to find
function copyTo(dir) { const to = path.join(dir, 'Couchside-for-Firefox.zip'); fs.copyFileSync(LOOSE, to); return to; }
module.exports = { where, signed, open, quietly, copyTo };
