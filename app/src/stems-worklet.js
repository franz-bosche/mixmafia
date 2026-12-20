// Separazione voce / strumentale in tempo reale (beta).
// STFT stereo: le componenti uguali sui due canali (centro) nella banda della voce sono trattate come "voce",
// tutto il resto (bassi, kick sotto 150 Hz, piatti sopra 8 kHz, suoni laterali) come "strumentale".
// Con voce=1 e strumentale=1 la ricostruzione è identica all'originale.
class StemsProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    const N = this.N = 2048, H = this.H = 512;
    this.inL = new Float32Array(N); this.inR = new Float32Array(N);
    this.accL = new Float32Array(2 * N); this.accR = new Float32Array(2 * N);
    this.outL = new Float32Array(H); this.outR = new Float32Array(H);
    this.rover = N - H;
    this.win = new Float32Array(N); for (let i = 0; i < N; i++) this.win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
    this.reL = new Float64Array(N); this.imL = new Float64Array(N); this.reR = new Float64Array(N); this.imR = new Float64Array(N);
    const bits = Math.log2(N); this.rev = new Uint32Array(N);
    for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); this.rev[i] = r; }
    this.cs = new Float64Array(N / 2); this.sn = new Float64Array(N / 2);
    for (let i = 0; i < N / 2; i++) { this.cs[i] = Math.cos(-2 * Math.PI * i / N); this.sn[i] = Math.sin(-2 * Math.PI * i / N); }
    this.gv = 1; this.gi = 1; this.tv = 1; this.ti = 1;
    this.kLo = Math.round(150 * N / sampleRate); this.kHi = Math.round(8000 * N / sampleRate);
    this.port.onmessage = (e) => { this.tv = e.data.v; this.ti = e.data.i; };
  }
  fft(re, im, inv) {
    const n = this.N, rev = this.rev;
    for (let i = 0; i < n; i++) { const j = rev[i]; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1, step = n / len;
      for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) {
        const wr = this.cs[k * step], wi = inv ? -this.sn[k * step] : this.sn[k * step];
        const a = i + k, b = a + half, xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
  }
  frame() {
    const N = this.N, H = this.H, w = this.win;
    const reL = this.reL, imL = this.imL, reR = this.reR, imR = this.imR;
    this.gv += (this.tv - this.gv) * 0.35; this.gi += (this.ti - this.gi) * 0.35;
    const identity = Math.abs(this.gv - 1) < 1e-3 && Math.abs(this.gi - 1) < 1e-3;
    for (let i = 0; i < N; i++) { reL[i] = this.inL[i] * w[i]; imL[i] = 0; reR[i] = this.inR[i] * w[i]; imR[i] = 0; }
    if (!identity) {
      this.fft(reL, imL, false); this.fft(reR, imR, false);
      const gv = this.gv, gi = this.gi;
      for (let k = 0; k <= N / 2; k++) {
        let c = gi;
        if (k >= this.kLo && k <= this.kHi) {
          const a = reL[k], b = imL[k], c2 = reR[k], d = imR[k];
          const den = a * a + b * b + c2 * c2 + d * d + 1e-12;
          let s = 2 * (a * c2 + b * d) / den; if (s < 0) s = 0;
          const m = s * s * s * s;
          c = gi + (gv - gi) * m;
        }
        reL[k] *= c; imL[k] *= c; reR[k] *= c; imR[k] *= c;
        if (k > 0 && k < N / 2) { const j = N - k; reL[j] = reL[k]; imL[j] = -imL[k]; reR[j] = reR[k]; imR[j] = -imR[k]; }
      }
      this.fft(reL, imL, true); this.fft(reR, imR, true);
      for (let i = 0; i < N; i++) { reL[i] /= N; reR[i] /= N; }
    }
    const sc = 1 / 1.5;
    for (let i = 0; i < N; i++) { this.accL[i] += reL[i] * w[i] * sc; this.accR[i] += reR[i] * w[i] * sc; }
    for (let i = 0; i < H; i++) { this.outL[i] = this.accL[i]; this.outR[i] = this.accR[i]; }
    this.accL.copyWithin(0, H); this.accR.copyWithin(0, H); this.accL.fill(0, 2 * N - H); this.accR.fill(0, 2 * N - H);
    this.inL.copyWithin(0, H); this.inR.copyWithin(0, H);
  }
  process(inputs, outputs) {
    const inp = inputs[0], out = outputs[0];
    const L = inp[0], R = inp[1] || inp[0];
    const oL = out[0], oR = out[1] || out[0];
    const n = oL.length, N = this.N, H = this.H;
    for (let i = 0; i < n; i++) {
      this.inL[this.rover] = L ? L[i] : 0; this.inR[this.rover] = R ? R[i] : 0;
      const o = this.rover - (N - H);
      oL[i] = this.outL[o]; if (oR !== oL) oR[i] = this.outR[o];
      if (++this.rover >= N) { this.rover = N - H; this.frame(); }
    }
    return true;
  }
}
registerProcessor('stems', StemsProcessor);
