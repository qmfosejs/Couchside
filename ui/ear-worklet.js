// Hands the sound over in small pieces, both speakers mixed together
registerProcessor('ear', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(1000); this.n = 0; }
  process(i) { const c = i[0]; if (!c?.length) return true; for (let k = 0; k < c[0].length; k++) { let s = 0; for (const x of c) s += x[k]; this.b[this.n++] = s / c.length; if (this.n === 1000) { this.port.postMessage(this.b.slice()); this.n = 0; } } return true; }
});
