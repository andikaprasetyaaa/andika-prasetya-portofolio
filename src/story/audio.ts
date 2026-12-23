/** Quiet generative score: a low drone, a breath of wind and a soft hit on every chapter. Made of oscillators, no files. */
export class Score {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private tone: BiquadFilterNode | null = null;
  private wind: GainNode | null = null;
  private hiss: AudioBuffer | null = null;
  on = false;

  private boot() {
    const ctx = new AudioContext();
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(ctx.destination);
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass'; tone.frequency.value = 260; tone.Q.value = 3;
    tone.connect(out);
    [55, 55.4, 82.4, 110.3].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = i < 2 ? 'sawtooth' : 'triangle'; o.frequency.value = f; g.gain.value = [0.1, 0.09, 0.07, 0.04][i];
      o.connect(g).connect(tone); o.start();
    });
    const len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { b = b * 0.985 + (Math.random() * 2 - 1) * 0.015; d[i] = b * 6; }
    const noise = ctx.createBufferSource(), band = ctx.createBiquadFilter(), wind = ctx.createGain();
    noise.buffer = buf; noise.loop = true; band.type = 'bandpass'; band.frequency.value = 520; band.Q.value = 0.6; wind.gain.value = 0.05;
    noise.connect(band).connect(wind).connect(out); noise.start();
    const hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), h = hiss.getChannelData(0);
    for (let i = 0; i < h.length; i++) h[i] = Math.random() * 2 - 1;
    this.hiss = hiss;
    this.ctx = ctx; this.out = out; this.tone = tone; this.wind = wind;
  }

  set(on: boolean) {
    this.on = on;
    if (on && !this.ctx) this.boot();
    if (!this.ctx || !this.out) return;
    void this.ctx.resume();
    this.out.gain.setTargetAtTime(on ? 0.34 : 0, this.ctx.currentTime, 0.5);
  }

  move(s: number, velocity: number) {
    if (!this.on || !this.ctx) return;
    const v = Math.min(1, Math.abs(velocity) * 14), now = this.ctx.currentTime;
    this.tone!.frequency.setTargetAtTime(200 + 260 * (0.5 + 0.5 * Math.sin(s * 19)) + v * 900, now, 0.18);
    this.wind!.gain.setTargetAtTime(0.05 + v * 0.35, now, 0.15);
  }

  hit() {
    if (!this.on || !this.ctx || !this.out) return;
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.7);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.75, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 1.6);
  }

  /** Filtered noise that swells and dies: `from` and `to` are the pitch of the filter */
  private rush(type: BiquadFilterType, from: number, to: number, start: number, swell: number, length: number, level: number) {
    const ctx = this.ctx!, t = ctx.currentTime + start, n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = this.hiss; n.loop = true; f.type = type; f.Q.value = 0.8;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(level, t + swell); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    n.connect(f).connect(g).connect(this.out!); n.start(t, Math.random()); n.stop(t + length + 0.05);
  }

  /** The fist cuts through the air */
  swing() { if (this.on && this.ctx) this.rush('bandpass', 260, 1500, 0, 0.13, 0.3, 0.5); }

  /** And lands: a thump, a crack, the roar of the fire and falling stone */
  blow(force: number) {
    if (!this.on || !this.ctx || !this.out) return;
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(165, t); o.frequency.exponentialRampToValueAtTime(27, t + 0.45);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1.3 * force, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 1.4);
    this.rush('highpass', 2600, 700, 0, 0.004, 0.16, 0.55 * force);
    this.rush('lowpass', 1500, 90, 0.02, 0.05, 1.9, 1.1 * force);
    for (let i = 0; i < 9; i++) this.rush('bandpass', 500 + Math.random() * 1900, 260, 0.3 + Math.random() ** 1.5 * 1.3, 0.004, 0.07 + Math.random() * 0.06, (0.1 + Math.random() * 0.2) * force);
  }

  /** A single drop of water */
  drop() {
    if (!this.on || !this.ctx || !this.out) return;
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain(), f = 520 + Math.random() * 260;
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 2.1, t + 0.09);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.22);
  }

  dispose() { void this.ctx?.close(); this.ctx = null; }
}
