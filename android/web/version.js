const parts = v => (/(\d+)\.(\d+)(?:\.(\d+))?/.exec(v) || []).slice(1).map(n => Number(n || 0));
module.exports = { newer: (a, b) => { const x = parts(a), y = parts(b); if (!x.length) return false; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; } };
