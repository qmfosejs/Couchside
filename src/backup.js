'use strict';
// Making, keeping and bringing back backups on this PC. What is inside and how it is locked: core/backup.js
const fs = require('fs'), path = require('path'), B = require('./core/backup'), { writeWhole, parse } = require('./core/migrations'), vault = require('./core/vault');
const WEEK = 7 * 864e5, KEEP = 4, UNDO = 30 * 864e5, two = n => String(n).padStart(2, '0'), day = t => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
const why = e => ({ ENOSPC: 'The disk is full.', ENOENT: 'The folder is not there. Is the drive plugged in?', EACCES: 'Windows does not allow saving there.', EPERM: 'Windows does not allow saving there.', EROFS: 'That drive cannot be written to.' })[e.code] || 'The file could not be saved there.';

// d: { store, dir: where Couchside keeps its data, entry: the invite file, saved(): the downloads list or null, encrypt, decrypt, app: version, tell(), restart(), now? }
class Backups {
  constructor(d) { this.d = { now: Date.now, tell: () => { }, ...d }; this.held = null; this.back = path.join(d.dir, 'before-backup.json'); this.tidy(); }
  get mine() { return this.d.store.data.backup || null; }
  state() { const m = this.mine, u = this.undoable(); return { weekly: !!m?.lock, dir: m?.dir ? path.basename(m.dir) || m.dir : null, last: m?.last || null, problem: m?.lock && m.problem || null, undo: u ? { at: u.at, until: u.at + UNDO } : null, kept: this.d.store.data.kept || null }; }
  open(v) { try { return this.d.decrypt(v); } catch { return null; } }
  entryFile() { try { const s = JSON.parse(fs.readFileSync(this.d.entry, 'utf8')); return s && typeof s === 'object' && !Array.isArray(s) ? s : null; } catch { return null; } }
  inside() { return B.pack({ data: this.d.store.data, saved: this.d.saved()?.data, entry: this.entryFile()?.code, app: this.d.app, now: this.d.now() }, v => this.open(v)); }
  name() { return `Couchside backup ${day(this.d.now())}.couchside`; }
  // ---- making ----
  // Written, then read again: a backup that cannot be opened is worse than none
  write(file, k) { const x = this.inside(), text = B.lock(x, k); writeWhole(file, text); if (fs.readFileSync(file, 'utf8') !== text) { const e = new Error('The file did not arrive whole.'); e.code = 'EIO'; throw e; } return x.lost; }
  // where: asks the person for a place, or gives null when they changed their mind
  async make(pw, weekly, where) {
    const k = await B.keyFrom(pw), file = await where(this.name()); if (!file) return null; let lost; try { lost = this.write(file, k); } catch (e) { try { fs.rmSync(file + '.tmp', { force: true }); } catch { } throw new Error(why(e)); }
    const s = this.d.store, m = { dir: path.dirname(file), last: this.d.now(), names: [] }; if (weekly) { m.lock = this.d.encrypt(JSON.stringify(k)); if (!m.lock) { delete m.lock; s.data.backup = m; s.save(); throw new Error('The backup is saved, but Windows could not protect its key, so no weekly ones are made.'); } m.names = [path.basename(file)]; }
    s.data.backup = m; s.save(); return { ...this.state(), lost };
  }
  stopWeekly() { const m = this.mine; if (m) { delete m.lock; delete m.problem; m.names = []; this.d.store.save(); } return this.state(); }
  // The weekly one: to the same place, with the same password. Only files made here are ever deleted, the newest four stay
  week() {
    const m = this.mine; if (!m?.lock || this.d.now() - (m.last || 0) < WEEK) return false; let k = null; try { k = JSON.parse(this.open(m.lock)); } catch { } const had = m.problem;
    if (!k?.key) m.problem = 'Windows could not open the key for the weekly backup. Make a new backup to start it again.';
    else try { if (!fs.existsSync(m.dir)) throw Object.assign(new Error('gone'), { code: 'ENOENT' }); const n = this.name(); this.write(path.join(m.dir, n), k); m.last = this.d.now(); delete m.problem; m.names = [...(m.names || []).filter(x => x !== n), n]; for (const x of m.names.splice(0, Math.max(0, m.names.length - KEEP))) if (/^Couchside backup \d{4}-\d\d-\d\d\.couchside$/.test(x)) try { fs.rmSync(path.join(m.dir, x), { force: true }); } catch { /* it stays then */ } }
      catch (e) { m.problem = why(e); }
    this.d.store.soon(); if (m.problem !== had) this.d.tell(m.problem ? 'problem' : 'fine'); return !m.problem;
  }
  start(first = 3 * 60e3, every = 3600e3) { const t = () => { try { this.week(); } catch { /* the next hour */ } }; this.timers = [setTimeout(t, first), setInterval(t, every)]; this.timers.forEach(x => x.unref?.()); }
  stop() { clearTimeout(this.timers?.[0]); clearInterval(this.timers?.[1]); }
  // ---- bringing back ----
  async look(text, pw) { const x = await B.unlock(text, pw); this.held = { x, at: this.d.now() }; const here = this.d.store.data.profiles; return { ...B.about(x), here: here.length, same: x.data.profiles.filter(p => here.some(q => q.id === p.id)).length }; }
  bring({ mode, twin } = {}) {
    const h = this.held; if (!h || this.d.now() - h.at > 15 * 60e3) throw new Error('Choose the backup file again.'); const s = this.d.store, saved = this.d.saved();
    const got = B.bring(s.data, h.x, { mode: mode === 'combine' && s.data.profiles.length ? 'combine' : 'replace', twin: !!twin, seal: v => this.d.encrypt(v) }), lists = saved && !saved.newer ? B.lists(saved.data, h.x.saved, mode) : null;
    // What is here now goes into a file first. Without that nothing is changed
    const entry = this.entryFile(); if (s.data.profiles.length) try { writeWhole(this.back, vault.text(s.data, x => ({ at: this.d.now(), data: x, entry, saved: saved?.data ? JSON.parse(vault.text(saved.data)) : null }))); } catch (e) { throw new Error(`Nothing was changed, because what is here now could not be kept first. ${why(e)}`); }
    this.put(got.data, got.entry ? { ...entry || { v: 1, first: this.d.now() }, code: got.entry } : null, lists); this.held = null; this.d.restart(); return { lost: got.lost };
  }
  put(data, entry, lists) {
    const s = this.d.store, was = s.data; s.data = data; try { s.save(); } catch (e) { s.data = was; throw new Error(`Nothing was changed. ${why(e)}`); }
    if (entry) try { writeWhole(this.d.entry, JSON.stringify(entry)); } catch { /* an invite can be pasted again */ } const l = this.d.saved(); if (lists && l) try { l.data = lists; l.save(); } catch { /* only a list of titles */ }
  }
  undoable() { if (this.undoing !== undefined) return this.undoing; try { const u = JSON.parse(fs.readFileSync(this.back, 'utf8')); return this.undoing = u?.at && this.d.now() - u.at < UNDO && parse(JSON.stringify(u.data)) ? { at: u.at } : null; } catch { return this.undoing = null; } }
  undo() { if (!this.undoable()) throw new Error('There is nothing to go back to any more.'); const u = JSON.parse(fs.readFileSync(this.back, 'utf8')); this.put(vault.read(u.data), u.entry, vault.read(u.saved)); fs.rmSync(this.back, { force: true }); this.undoing = null; this.d.restart(); return true; }
  tidy() { if (!this.undoable()) try { fs.rmSync(this.back, { force: true }); } catch { /* the next start */ } }
}
module.exports = { Backups, WEEK, UNDO, KEEP };
