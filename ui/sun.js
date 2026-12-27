// Where the sun and moon are, worked out on this PC from the date and a place. Good to about a minute.
const R = Math.PI / 180, DAY = 864e5, J = t => t / DAY + 2440587.5 - 2451545;
function sunEq(d) { const g = (357.529 + 0.98560028 * d) * R, L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = 23.439 * R; return { ra: Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec: Math.asin(Math.sin(e) * Math.sin(L)), L }; }
const altAz = ({ ra, dec }, d, lat, lon) => { const H = (280.46061837 + 360.98564736629 * d + lon) * R - ra, f = lat * R; return { alt: Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H)) / R, ha: ((H / R + 540) % 360 + 360) % 360 - 180 }; };
export const sunAt = (t, lat, lon) => altAz(sunEq(J(t)), J(t), lat, lon);
export function moonAt(t, lat, lon) {
  const d = J(t), l = (218.316 + 13.176396 * d) * R, m = (134.963 + 13.064993 * d) * R, f = (93.272 + 13.22935 * d) * R, L = l + 6.289 * R * Math.sin(m), b = 5.128 * R * Math.sin(f), e = 23.439 * R;
  const ra = Math.atan2(Math.sin(L) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(L)), dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(L)), age = ((L - sunEq(d).L) / R % 360 + 360) % 360; return { ...altAz({ ra, dec }, d, lat, lon), age }; // age: 0 new, 180 full
}
// Sunrise and sunset around the given moment, or null where the sun stays up or down all day
export function sunTimes(t, lat, lon) {
  const noon = t - sunAt(t, lat, lon).ha / 15 * 36e5, find = (a, b) => { const up = x => sunAt(x, lat, lon).alt + 0.833; if (up(a) * up(b) > 0) return null; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; up(a) * up(m) <= 0 ? b = m : a = m; } return (a + b) / 2; };
  return { noon, rise: find(noon - 12 * 36e5, noon), set: find(noon, noon + 12 * 36e5) };
}
// 0 winter, 1 spring, 2 summer, 3 autumn, running smoothly round the year. Turned about below the equator
export function seasonAt(t, lat) { const d = new Date(t), day = (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 1)) / DAY; return ((day - 15) / 365.25 * 4 + (lat < 0 ? 2 : 0) + 4) % 4; }
