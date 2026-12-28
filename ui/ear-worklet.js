// Hands the sound over in small pieces, both speakers mixed together
registerProcessor('ear', class extends AudioWorkletProcessor {
  constructor(o) { super(); const p = o?.processorOptions || {}; this.size = p.size || 1000; this.voice = !!p.voice; this.b = new Float32Array(this.size); this.n = 0; }
  process(i) { const c = i[0]; if (!c?.length) return true; for (let k = 0; k < c[0].length; k++) { let s = 0; if (this.voice && c.length >= 6) s = c[2][k]; else { for (const x of c) s += x[k]; s /= c.length; } this.b[this.n++] = s; if (this.n === this.size) { this.port.postMessage(this.b.slice()); this.n = 0; } } return true; }
});
