'use strict';
// Opens a copy and the next ones that are just as sharp side by side, and says which to play. The first one stays the first choice.
// Another one goes before it only when the first is silent, does not open, or has to be converted while the other plays as it is.
// tries: functions that open one copy → { ready: plays as it is, ... }. → { n, out }, or throws what the first one threw
module.exports = function sooner(tries, { grace = 2500, wait = 8000 } = {}) {
  return new Promise((ok, no) => {
    const state = tries.map(() => null); let done = false, timer = null, end = null; const settled = x => x && true, as = n => state[n]?.out?.ready;
    const take = n => { if (done) return; done = true; clearTimeout(timer); clearTimeout(end); state[n]?.out ? ok({ n, out: state[n].out }) : no(state[n]?.error || new Error('This copy did not open.')); };
    const look = late => {
      if (done) return; if (as(0)) return take(0); const other = state.findIndex((x, n) => n && as(n)), all = state.every(settled);
      if (state[0] && other > 0) return take(other); if (!state[0] && other > 0) { if (late === 'grace') return take(other); timer ||= setTimeout(look, grace, 'grace'); return; }
      if (!state[0]) return; if (all || late === 'end') { const any = state[0].out ? 0 : state.findIndex(x => x?.out); return take(any < 0 ? 0 : any); } end ||= setTimeout(look, wait, 'end');
    };
    tries.forEach((f, n) => Promise.resolve().then(f).then(out => { state[n] = { out }; }, error => { state[n] = { error }; }).then(() => look()));
  });
};
