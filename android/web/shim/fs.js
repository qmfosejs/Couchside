// The shared code thinks it is saving a file; on a phone that goes to the app's private storage.
const base = f => String(f).split('/').pop();
module.exports = { readFileSync(f) { const t = Native.read(base(f)); if (t === null || t === undefined) { const e = new Error('no file'); e.code = 'ENOENT'; throw e; } return t; }, writeFileSync(f, t) { this.t = [base(f).replace(/\.tmp$/, ''), t]; if (!Native.write(...this.t)) throw new Error('The phone is out of storage.'); }, renameSync() { }, mkdirSync() { }, copyFileSync(a, b) { const t = Native.read(base(a)); if (t) Native.write(base(b), t); } };
