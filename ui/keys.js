// What the keys and buttons do right now. The list itself is in core/controls.js
import { call } from './lib.js';
let now = null; export const controls = () => now; export const learn = async () => { now = await call('controls').catch(() => now); return now; }; export const known = x => { now = x; };
const plain = e => e.key.length === 1 ? e.key.toLowerCase() : e.key;
// The action a key stands for in a place, or null
export const keyFor = (place, e) => { const k = plain(e), l = now?.keys[place]; return l && Object.keys(l).find(a => l[a] === k) || null; };
const BUTTON = { lb: 'lb', rb: 'rb', lt: 'lt', rt: 'rt', x: 'x', search: 'y', view: 'view', start: 'menu', r3: 'r3' };
// What a controller button does while watching: undefined when it is not one that can be changed
export const padFor = (mode, action) => { const b = BUTTON[action]; return b && now ? now.pad[mode][b] : undefined; };
export { plain };
