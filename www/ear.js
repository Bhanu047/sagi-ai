// Hands small pieces of microphone sound to the page, for "Hey Sagi".
registerProcessor('ear', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(1600); this.n = 0; }
  process([[c]]) { if (c) for (const x of c) { this.b[this.n++] = x; if (this.n === 1600) { this.port.postMessage(this.b.slice()); this.n = 0; } } return true; }
});
