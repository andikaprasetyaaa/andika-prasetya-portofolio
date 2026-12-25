/** Every sound is worked out on the spot: no file to download. Off until the switch is pressed. */
type Name = 'stop' | 'cart' | 'eject' | 'tick' | 'squish' | 'fling' | 'print' | 'blip' | 'flood';

let ctx: AudioContext | null = null, out: GainNode, hiss: AudioBuffer, on = false;
try { on = localStorage.getItem('sound') === 'on'; } catch { /* private window */ }

function wake() {
  if (!ctx) {
    const A = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!A) return null;
    ctx = new A();
    const squash = ctx.createDynamicsCompressor();
    out = ctx.createGain();
    out.gain.value = .5;
    out.connect(squash).connect(ctx.destination);
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== 'running') void ctx.resume();
  return ctx;
}

const shape = (g: AudioParam, t: number, peak: number, up: number, down: number) => {
  g.setValueAtTime(0, t); g.linearRampToValueAtTime(peak, t + up); g.exponentialRampToValueAtTime(.0008, t + up + down);
};

function tone(at: number, type: OscillatorType, from: number, to: number, len: number, peak: number, up = .004) {
  const c = ctx!, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(to, 20), t + len);
  shape(g.gain, t, peak, up, len);
  o.connect(g).connect(out); o.start(t); o.stop(t + len + up + .05);
}

function noise(at: number, from: number, to: number, q: number, len: number, peak: number, up = .003, type: BiquadFilterType = 'bandpass') {
  const c = ctx!, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = hiss; s.loop = true;
  f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len);
  shape(g.gain, t, peak, up, len);
  s.connect(f).connect(g).connect(out); s.start(t, Math.random() * .8); s.stop(t + len + up + .05);
}

const SOUNDS: Record<Name, () => void> = {
  // a big spring button, then two turns of a siren
  stop() { noise(0, 1800, 500, 1, .06, .9); tone(0, 'triangle', 210, 70, .16, .9); noise(.11, 2600, 1500, 2, .03, .5); for (let i = 0; i < 2; i++) tone(.16 + i * .22, 'square', 520, 790, .2, .13, .03); },
  cart() { noise(0, 900, 2400, 1.4, .09, .35, .03); noise(.12, 2400, 900, 1, .04, .9); tone(.12, 'square', 180, 90, .06, .4); tone(.2, 'square', 660, 660, .06, .1); tone(.27, 'square', 990, 990, .1, .1); },
  eject() { noise(0, 1500, 3200, 1.6, .07, .5); tone(0, 'square', 130, 260, .07, .25); },
  tick() { noise(0, 3800, 2800, 3, .018, .5); },
  squish() { tone(0, 'sine', 320, 120, .13, .5, .01); noise(0, 700, 260, 3, .15, .5, .012); tone(.1, 'sine', 180, 420, .1, .25, .02); },
  fling() { tone(0, 'sine', 260, 1250, .34, .32, .02); noise(0, 500, 2600, 1.2, .3, .3, .05); tone(.4, 'sine', 900, 140, .3, .22, .02); },
  print() { for (let i = 0; i < 3; i++) noise(i * .026, 2900 + i * 300, 2500, 4, .016, .32); },
  blip() { tone(0, 'square', 880, 880, .045, .1); },
  flood() { noise(0, 260, 3400, .8, .5, .34, .12); for (let i = 0; i < 6; i++) tone(.03 + i * .055, 'square', 330 * 1.19 ** i, 330 * 1.19 ** i, .04, .05); },
};

const last: Partial<Record<Name, number>> = {};
export function play(name: Name, gap = 60) {
  if (!on || document.hidden) return;
  const now = performance.now();
  if (now - (last[name] ?? -1e9) < gap || !wake()) return;
  last[name] = now;
  SOUNDS[name]();
}

export const sounding = () => on;
export function toggle() {
  on = !on;
  try { localStorage.setItem('sound', on ? 'on' : 'off'); } catch { /* private window */ }
  if (on) { wake(); play('cart'); }
  return on;
}

// browsers only allow sound after a touch or a key, also when the switch was left on last time
for (const e of ['pointerdown', 'keydown'] as const) window.addEventListener(e, () => { if (on) wake(); }, { passive: true });
document.addEventListener('visibilitychange', () => { if (ctx) void (document.hidden ? ctx.suspend() : on && ctx.resume()); });
