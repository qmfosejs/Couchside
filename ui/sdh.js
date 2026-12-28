// Takes out what is only there for people who cannot hear: [door slams], (LAUGHS), MARY:, and lone music notes. null: nothing is left to say
export function tidy(text) {
  const l = String(text).split('\n').map(x => {
    let t = x.replace(/\[[^\]\n]*\]/g, ' ').replace(/\(([^)\n]*)\)/g, (all, a) => !/[a-z]/.test(a) || x.replace(/<[^>]*>/g, '').replace(/^[-–—\s]+/, '').trim() === all ? ' ' : all);
    t = t.replace(/^((?:<[^>]*>)*\s*[-–—]?\s*)(?=[A-Z])[A-Z][A-Z0-9 .'#&-]{1,28}:(?=\s|$)\s*/, '$1');
    return /^[\s♪♫#*–—-]*$/.test(t.replace(/<[^>]*>/g, '')) ? '' : t.replace(/ {2,}/g, ' ').replace(/ +([,.!?])/g, '$1').trim();
  }).filter(Boolean);
  return l.length ? l.join('\n') : null;
}
