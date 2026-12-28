'use strict';
// What a picture file really is, read from its first bytes: its kind and its size. Nothing is taken on trust from a name or a header.
function measure(b) {
  b = Buffer.from(b.buffer || b, b.byteOffset || 0, b.byteLength ?? b.length); if (b.length < 32) return null;
  if (b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a && b.toString('latin1', 12, 16) === 'IHDR') return { type: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) { let i = 2; while (i + 9 < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m === 0xff) { i++; continue; } if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { type: 'jpeg', height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) }; if (m === 0xd8 || m >= 0xd0 && m <= 0xd7) { i += 2; continue; } i += 2 + b.readUInt16BE(i + 2); } return null; }
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') { const k = b.toString('latin1', 12, 16); if (k === 'VP8X') return { type: 'webp', width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) }; if (k === 'VP8 ') return { type: 'webp', width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }; if (k === 'VP8L') { const n = b.readUInt32LE(21); return { type: 'webp', width: (n & 0x3fff) + 1, height: (n >> 14 & 0x3fff) + 1 }; } }
  return null;
}
module.exports = { measure };
