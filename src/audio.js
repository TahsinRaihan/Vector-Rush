// Synthesized sound: engine, turbo, tires, wind, nitro, impacts, and rival fly-bys.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Sound {
  constructor() { this.on = true; }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = (this.ctx = new C());
    this.master = c.createGain(); this.master.gain.value = this.on ? 0.55 : 0; const comp = c.createDynamicsCompressor(); this.master.connect(comp).connect(c.destination);
    const len = c.sampleRate * 2, buf = (this.noise = c.createBuffer(1, len, c.sampleRate)), d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.engine = this.makeEngine(1); this.rival = this.makeEngine(0.86);
    this.loops = { tire: this.loop('bandpass', 950, 2.2), tire2: this.loop('bandpass', 1750, 7), wind: this.loop('bandpass', 420, 0.5), nitro: this.loop('lowpass', 900, 0.8), road: this.loop('lowpass', 160, 0.7), scrape: this.loop('bandpass', 2600, 1.2) };
    this.turbo = this.osc('sine', 3000); this.whine = this.osc('triangle', 700);
  }

  // Harmonic-rich oscillators through a soft clipper; the filter opens with load and engine speed.
  makeEngine(tune) {
    const c = this.ctx, real = new Float32Array(24), imag = new Float32Array(24); for (let i = 1; i < 24; i++) imag[i] = ([0, 1, 0.75, 0.42, 0.62, 0.3, 0.36, 0.18, 0.28][i] ?? 0.9 / i) * (i % 2 ? 1 : 0.9);
    const wave = c.createPeriodicWave(real, imag), mix = c.createGain(), shape = c.createWaveShaper(), filter = c.createBiquadFilter(), out = c.createGain(), pan = c.createStereoPanner(), curve = new Float32Array(512); for (let i = 0; i < 512; i++) curve[i] = Math.tanh((i / 256 - 1) * 2.6); shape.curve = curve; filter.type = 'lowpass'; filter.Q.value = 1.1; mix.gain.value = 0.5; out.gain.value = 0;
    const oscs = [[1, 0.6], [0.5, 0.5], [1.006, 0.35], [2.01, 0.12]].map(([m, g]) => { const o = c.createOscillator(), a = c.createGain(); o.setPeriodicWave(wave); a.gain.value = g; o.connect(a).connect(mix); o.start(); return [o, m]; });
    mix.connect(shape).connect(filter).connect(out).connect(pan).connect(this.master);
    const api = { tune: 1, set: (rpm, load, vol, p, t) => { const f = (52 + rpm * 268) * tune * api.tune; for (const [o, m] of oscs) o.frequency.setTargetAtTime(f * m, t, 0.025); filter.frequency.setTargetAtTime(280 + rpm * 2100 * (0.45 + load * 0.75), t, 0.05); out.gain.setTargetAtTime(vol, t, 0.05); pan.pan.setTargetAtTime(p, t, 0.08); } }; return api;
  }

  loop(type, freq, q) { const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(this.master); s.start(0, Math.random()); return { g: g.gain, f: f.frequency }; }
  osc(type, freq) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = freq; g.gain.value = 0; o.connect(g).connect(this.master); o.start(); return { g: g.gain, f: o.frequency }; }

  tone(freq, dur = 0.12, vol = 0.2, type = 'triangle', slide = 1) { if (!this.ctx || !this.on) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(this.master); o.start(); o.stop(t + dur); }
  burst(freq, dur, vol, type = 'lowpass') { if (!this.ctx || !this.on) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = type; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(freq * 0.25, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(f).connect(g).connect(this.master); s.start(0, Math.random()); s.stop(t + dur); }

  event(type, v = 0) {
    if (type === 'click') this.tone(900, 0.05, 0.08); else if (type === 'count') this.tone(440, 0.22, 0.25, 'square'); else if (type === 'go') this.tone(880, 0.6, 0.25, 'square');
    else if (type === 'nitro') { this.burst(3200, 0.7, 0.8); this.tone(v === 3 ? 60 : 90, 0.8, 0.5, 'sawtooth', v > 1 ? 4 : 2.4); } else if (type === 'shift') { this.burst(1400, 0.09, 0.22, 'bandpass'); if (v > 0) this.burst(5200, 0.16, 0.1, 'highpass'); }
    else if (type === 'hit') { this.burst(900, 0.28, clamp(v / 14, 0.15, 1)); this.tone(85, 0.2, clamp(v / 18, 0.1, 0.6), 'sine', 0.5); } else if (type === 'crash') { this.burst(2400, 0.9, 1.2); this.burst(500, 1.3, 1.2); this.tone(60, 0.7, 0.7, 'sine', 0.4); for (let i = 0; i < 6; i++) setTimeout(() => this.tone(1800 + Math.random() * 3200, 0.09, 0.08, 'square'), 60 + Math.random() * 600); }
    else if (type === 'pickup') { this.tone(680, 0.1, 0.16); setTimeout(() => this.tone(1020, 0.16, 0.16), 70); } else if (type === 'reward') [523, 659, 784].forEach((f, i) => setTimeout(() => this.tone(f, 0.22, 0.15), i * 70)); else if (type === 'land') { this.burst(300, 0.25, 0.7); this.tone(55, 0.2, 0.4, 'sine', 0.6); }
  }

  update(race, live) {
    if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(this.on ? 0.55 : 0, t, 0.03);
    const c = live && race?.player, L = this.loops, set = (n, g, f) => { L[n].g.setTargetAtTime(g, t, 0.05); if (f) L[n].f.setTargetAtTime(f, t, 0.05); };
    if (!c) { this.engine.set(0.2, 0, 0, 0, t); this.rival.set(0.2, 0, 0, 0, t); for (const n in L) set(n, 0); this.turbo.g.setTargetAtTime(0, t, 0.05); this.whine.g.setTargetAtTime(0, t, 0.05); return; }
    const w = c.wreck > 0, load = race.time < 0 ? 0.6 : c.throttle, sp = clamp(c.u / 100, 0, 1.2); this.engine.tune = c.spec.tune; this.engine.set(c.rpm, load, w ? 0.02 : 0.12 + load * 0.1 + c.rpm * 0.06, 0, t);
    this.turbo.f.setTargetAtTime(2600 + c.rpm * 5200, t, 0.12); this.turbo.g.setTargetAtTime(w ? 0 : load * c.rpm * 0.008, t, 0.1); this.whine.f.setTargetAtTime(180 + c.u * 14, t, 0.04); this.whine.g.setTargetAtTime(w ? 0 : 0.006 + sp * 0.007, t, 0.1);
    const slide = c.grounded && !w ? Math.max(c.drift ? 0.6 + Math.min(0.7, Math.abs(c.slip)) : 0, clamp(Math.abs(c.slip) * 5 - 0.45, 0, 1), c.braking && c.u > 25 ? 0.3 : 0) : 0; set('tire', slide * 0.2, 820 + sp * 500); set('tire2', slide * 0.16, 1500 + sp * 600 + Math.sin(t * 9) * 60); set('wind', sp * sp * 0.24, 300 + sp * 900); set('road', c.grounded ? sp * 0.3 : 0); set('nitro', c.boost ? 0.3 + c.boost * 0.07 : 0, 600 + c.boost * 500); set('scrape', c.scrape > 0.3 ? 0.25 : 0);
    let near = null, best = 45; for (const o of race.cars) { if (o === c) continue; const d = Math.hypot(o.x - c.x, o.z - c.z); if (d < best) { best = d; near = o; } }
    if (near) { const side = -Math.cos(c.heading) * (near.x - c.x) + Math.sin(c.heading) * (near.z - c.z); this.rival.tune = near.spec.tune; this.rival.set(near.rpm, 1, 0.13 * (1 - best / 45) ** 1.5, clamp(side / 8, -0.8, 0.8), t); } else this.rival.set(0.3, 0, 0, 0, t);
  }
}
