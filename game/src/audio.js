// Tumbleworks — sound. One job: synthesized WebAudio effects, no assets.
// Thuds, pops, booms, clicks and a win jingle, all made from oscillators
// and filtered noise.

export function createAudio() {
  return {
    ctx: null,
    muted: false,
    ensure() {
      if (!this.ctx) {
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          this.ctx = new AC();
        } catch {
          this.ctx = null;
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    },
    tone(freq, dur, type = 'sine', gain = 0.15, slideTo = null) {
      if (this.muted) return;
      const ctx = this.ensure();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), ctx.currentTime + dur);
      g.gain.setValueAtTime(gain, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    },
    noise(dur, gain = 0.2, filterFreq = 800) {
      if (this.muted) return;
      const ctx = this.ensure();
      if (!ctx) return;
      const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = filterFreq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(ctx.destination);
      src.start();
    },
    thud(strength) {
      const s = Math.min(1, strength);
      this.noise(0.09, 0.12 + s * 0.25, 500 + s * 600);
      this.tone(90 + s * 60, 0.1, 'sine', 0.1 + s * 0.15, 50);
    },
    pop() {
      this.tone(520, 0.08, 'sine', 0.15, 900);
    },
    boom() {
      this.noise(0.6, 0.5, 900);
      this.tone(150, 0.55, 'sine', 0.4, 38);
    },
    click() {
      this.tone(700, 0.05, 'square', 0.06);
    },
    spawn() {
      this.tone(440, 0.07, 'triangle', 0.1, 660);
    },
    win() {
      const notes = [523, 659, 784, 1047];
      notes.forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.35, 'triangle', 0.18), i * 110);
      });
    },
    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    },
  };
}
