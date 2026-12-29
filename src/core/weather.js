'use strict';
// The weather outside, from Open-Meteo (free, no account). It is sent a position rounded to about 10 km, and nothing else.
const { getJson } = require('./addons');
const US = { WA: 'pnw', OR: 'pnw', ID: 'rockies', MT: 'rockies', WY: 'rockies', CO: 'rockies', UT: 'desert', NV: 'desert', AZ: 'desert', NM: 'desert', CA: 'coast', ND: 'plains', SD: 'plains', NE: 'plains', KS: 'plains', OK: 'plains', IA: 'plains', IL: 'plains', IN: 'plains', TX: 'hills', FL: 'tropics', HI: 'tropics', PR: 'tropics', AK: 'rockies' };
const STATES = { Washington: 'WA', Oregon: 'OR', Idaho: 'ID', Montana: 'MT', Wyoming: 'WY', Colorado: 'CO', Utah: 'UT', Nevada: 'NV', Arizona: 'AZ', 'New Mexico': 'NM', California: 'CA', 'North Dakota': 'ND', 'South Dakota': 'SD', Nebraska: 'NE', Kansas: 'KS', Oklahoma: 'OK', Iowa: 'IA', Illinois: 'IL', Indiana: 'IN', Texas: 'TX', Florida: 'FL', Hawaii: 'HI', Alaska: 'AK' };
// Which landscape suits a place. Only a first guess: anyone can pick another in Settings
function sceneFor({ lat, lon, country, region }) {
  if (country === 'US') { const st = STATES[region]; if (st === 'WA' || st === 'OR') return lon < -120.6 ? 'pnw' : 'rockies'; if (st === 'TX') return lon < -103 ? 'desert' : lat > 33.2 ? 'plains' : lat < 27.2 ? 'tropics' : 'hills'; if (st === 'CA') return lat > 40.3 ? 'pnw' : lon > -117 && lat < 36.5 ? 'desert' : lon > -120.3 && lat > 36.8 ? 'rockies' : 'coast'; return US[st] || 'woods'; }
  if (country === 'PR') return 'tropics'; if (country === 'CA') return lon < -121 ? 'pnw' : lon < -113 ? 'rockies' : lon < -96 ? 'plains' : 'woods'; if (country === 'MX') return lat > 23 ? 'desert' : 'tropics';
  if (['CH', 'AT', 'NP', 'LI', 'AD', 'BT', 'KG'].includes(country)) return 'rockies'; if (['NO', 'IS', 'FI', 'SE'].includes(country)) return 'pnw'; if (['EG', 'SA', 'AE', 'QA', 'KW', 'OM', 'LY', 'DZ', 'JO', 'IL', 'IQ', 'IR', 'NA', 'MR', 'ML', 'NE', 'TD', 'SD', 'YE', 'BH'].includes(country)) return 'desert'; if (['UA', 'HU', 'MN', 'KZ'].includes(country)) return 'plains';
  if (country === 'NZ') return 'rockies'; if (country === 'AU') return lat > -20 ? 'tropics' : lon > 126 && lon < 141 && lat > -32 ? 'desert' : 'coast'; if (['PT', 'ES', 'GR', 'HR', 'MT', 'CY', 'IE', 'CL', 'UY', 'ZA'].includes(country)) return 'coast'; return Math.abs(lat) < 23.5 ? 'tropics' : 'woods';
}
async function find(name) {
  name = String(name || '').trim().slice(0, 80); if (name.length < 2) return []; const [town, ...rest] = name.split(',').map(x => x.trim()), r = await getJson('https://geocoding-api.open-meteo.com/v1/search?' + new URLSearchParams({ name: town, count: 20, language: 'en', format: 'json' }), { ttl: 36e5, timeout: 12000 });
  const want = rest.join(' ').toLowerCase(), full = Object.fromEntries(Object.entries(STATES).map(([k, v]) => [v.toLowerCase(), k.toLowerCase()])), l = (r.results || []).map(x => ({ name: x.name, region: x.admin1 || '', land: x.country || '', country: x.country_code || '', lat: x.latitude, lon: x.longitude, zone: x.timezone || null }));
  if (/\d/.test(town)) l.sort((a, b) => /^\d{5}$/.test(town) ? (b.country === 'US') - (a.country === 'US') : 0); // five digits are most likely a ZIP code
  return (want ? l.filter(x => [x.region, x.land, x.country].some(y => y.toLowerCase().startsWith(full[want] || want))) : l).slice(0, 6);
}
// WMO weather codes, as inks and motion
function read(code) {
  const has = (...l) => l.includes(code), rain = has(51, 56, 61, 80) ? .35 : has(53, 63, 66, 81) ? .65 : has(55, 57, 65, 67, 82, 95, 96, 99) ? 1 : 0, snow = has(71, 77, 85) ? .4 : has(73) ? .7 : has(75, 86) ? 1 : 0;
  const text = code === 0 ? 'Clear' : code === 1 ? 'Mostly clear' : code === 2 ? 'Partly cloudy' : code === 3 ? 'Cloudy' : has(45, 48) ? 'Foggy' : has(95, 96, 99) ? 'Thunderstorm' : has(56, 57, 66, 67) ? 'Freezing rain' : code >= 51 && code <= 57 ? 'Drizzle' : code >= 61 && code <= 67 ? 'Raining' : code >= 80 && code <= 82 ? 'Showers' : snow ? 'Snowing' : 'Cloudy';
  return { rain, snow, fog: has(45, 48) ? .8 : 0, storm: has(95, 96, 99), text };
}
async function now({ lat, lon }) {
  const r = await getJson('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({ latitude: lat.toFixed(1), longitude: lon.toFixed(1), current: 'temperature_2m,weather_code,cloud_cover,wind_speed_10m,snow_depth', timezone: 'auto' }), { ttl: 14 * 60e3, timeout: 12000 }), c = r.current || {}, w = read(Number(c.weather_code)); if (!Number.isFinite(c.temperature_2m)) throw new Error('No weather right now.');
  return { ...w, cloud: Math.max(w.rain || w.snow || w.storm ? .8 : 0, Math.min(1, Math.max(0, (Number(c.cloud_cover) || 0) / 100))), wind: Number(c.wind_speed_10m) || 0, temp: c.temperature_2m, ground: Math.min(1, (Number(c.snow_depth) || 0) / .04) };
}
// The next five days, and the next twelve hours. Times are the town's own
async function ahead({ lat, lon }) {
  const r = await getJson('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({ latitude: lat.toFixed(1), longitude: lon.toFixed(1), daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max', hourly: 'temperature_2m,weather_code,precipitation_probability,is_day', forecast_days: 5, forecast_hours: 13, timezone: 'auto' }), { ttl: 30 * 60e3, timeout: 12000 }), d = r.daily || {}, t = r.hourly || {}, wet = v => Number.isFinite(v) ? Math.round(v) : null;
  const days = (d.time || []).map((day, i) => ({ day, ...look(d.weather_code?.[i]), high: d.temperature_2m_max?.[i], low: d.temperature_2m_min?.[i], wet: wet(d.precipitation_probability_max?.[i]) })).filter(x => Number.isFinite(x.high) && Number.isFinite(x.low)).slice(0, 5);
  const hours = (t.time || []).map((at, i) => ({ at, ...look(t.weather_code?.[i], t.is_day?.[i] === 0), temp: t.temperature_2m?.[i], wet: wet(t.precipitation_probability?.[i]) })).filter(x => Number.isFinite(x.temp)).slice(1, 13);
  if (!days.length) throw new Error('No forecast right now.'); return { days, hours };
}
const CALM = { Raining: 'Rain', Snowing: 'Snow', Foggy: 'Fog' };
function look(code, night) { const w = read(Number(code)); return { text: CALM[w.text] || w.text, sky: w.storm ? 'storm' : w.snow ? 'snow' : w.rain ? 'rain' : w.fog ? 'fog' : w.text === 'Clear' || w.text === 'Mostly clear' ? night ? 'moon' : 'sun' : w.text === 'Partly cloudy' ? night ? 'cloud' : 'suncloud' : 'cloud' }; }
module.exports = { find, now, ahead, read, sceneFor };
