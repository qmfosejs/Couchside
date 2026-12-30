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
// Opens Firefox minimized, unless it is already running. Firefox opens the way it was closed, often as large as the screen, whatever it is asked.
// So its first window is put down as soon as it appears, and again when it comes back up while starting. After a few quiet seconds it is left alone
const DOWN = `$w = Add-Type -Name Win -Namespace Couchside -PassThru -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int n); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);'
$end = (Get-Date).AddSeconds(30); $calm = 0; $met = $false
while ((Get-Date) -lt $end -and $calm -lt 25) {
  $up = 0
  foreach ($p in @(Get-Process -Name firefox -ErrorAction SilentlyContinue)) { $h = $p.MainWindowHandle; if ($h -ne [IntPtr]::Zero) { if (-not $met) { $met = $true; $end = (Get-Date).AddSeconds(10) }; if (-not $w::IsIconic($h)) { [void]$w::ShowWindowAsync($h, 7); $up++ } } }
  if ($met -and $up -eq 0) { $calm++ } else { $calm = 0 }
  Start-Sleep -Milliseconds 120
}`;
function quietly({ platform = process.platform, exe = where(), run = require('child_process') } = {}) {
  if (!exe || platform !== 'win32') return;
  run.execFile('tasklist', ['/FI', 'IMAGENAME eq firefox.exe', '/NH'], { windowsHide: true }, (e, out) => {
    if (e || /firefox\.exe/i.test(out)) return; const quiet = { windowsHide: true, stdio: 'ignore' };
    const d = run.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', DOWN], quiet); d.on('error', () => { }); // without it Firefox still opens, only not minimized
    const c = run.spawn('cmd.exe', ['/d', '/s', '/c', `"start "" /min "${exe}""`], { ...quiet, windowsVerbatimArguments: true }); c.on('error', () => { });
  });
}
// Until Mozilla has signed the add-on it can only be loaded by hand, from a file that is easy to find
function copyTo(dir) { const to = path.join(dir, 'Couchside-for-Firefox.zip'); fs.copyFileSync(LOOSE, to); return to; }
module.exports = { where, signed, open, quietly, copyTo };
