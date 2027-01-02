'use strict';
// Opens one copy, and brings in the next one that is just as sharp only when it is needed. A service like TorBox keeps every copy that is
// opened, so opening several each time would fill it up. The next one is opened when the one before it fails, when its service says nothing
// for a while (quiet), or when the file itself takes very long to open (slow).
// tries: functions (heard) => a copy that opened. heard() says that the service has answered. → { n, out }, or throws what the first one threw
module.exports = function sooner(tries, { quiet = 6000, slow = 11000, grace = 500, also = () => { } } = {}) {
  return new Promise((ok, no) => {
    const state = tries.map(() => null), timers = new Set(), later = (f, ms) => { const t = setTimeout(f, ms); timers.add(t); return t; }; let done = false, begun = 0, waiting = false;
    const end = (f, x) => { if (done) return; done = true; for (const t of timers) clearTimeout(t); f(x); };
    const look = () => {
      if (done) return; if (state[0]?.out) return end(ok, { n: 0, out: state[0].out }); const n = state.findIndex(x => x?.out);
      if (n > 0) { if (state[0]) return end(ok, { n, out: state[n].out }); if (!waiting) { waiting = true; later(() => end(ok, { n, out: state[n].out }), grace); } return; }
      if (state.every(x => x?.error)) end(no, state[0].error);
    };
    const begin = (n, why) => {
      if (done || n >= tries.length || n < begun) return; begun = n + 1; if (n) also(n, why); let heard = false;
      later(() => { if (!heard && !state[n]) begin(n + 1, 'silent'); }, quiet); later(() => { if (!state[n]) begin(n + 1, 'slow'); }, slow);
      Promise.resolve().then(() => tries[n](() => { heard = true; })).then(out => { state[n] = { out }; }, error => { state[n] = { error }; begin(n + 1, 'failed'); }).then(look);
    };
    begin(0);
  });
};
