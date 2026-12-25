/**
 * The machine, live. Its light was worked out in Blender and is painted on (media/paint), so a phone only has to move
 * about 20,000 triangles and look up what the shiny parts reflect.
 */
import { hex, mat, model, mul, picture, program, texture, turn, type Gl, type Mat, type Program } from './gl';
import { COLS, ROWS, Led } from './led';
import decals from './media/decals.json';
import binUrl from './media/machine.bin?url';
import packUrl from './media/machine.pack?url';
import paintA from './media/paint.avif?url';
import paintW from './media/paint.webp?url';
import decalA from './media/decals.avif?url';
import decalW from './media/decals.webp?url';
import labelA from './media/labels.avif?url';
import labelW from './media/labels.webp?url';
import shineUrl from './media/shine.webp?url';

export interface Pose { x: number; y: number; u: number; yaw: number; pitch: number; roll: number }

// the same places as in blender/stopper/machine.py, in the site's axes
const FRONT = 1.75, BUTTON = [2.42, -2.42], DIAL = [-2.72, -2.5], SEAT = [-3.05, 4.4, .55];
const EYES = [[-3.47, 5.38, 1.53], [-2.63, 5.38, 1.53]];
const CART = [.2, 4.75, .42], SCREEN = [0, 1.72, 6.75, 3.8];
/** Distance of the camera, in units of the machine */
const FAR = 40;

const VS = `
in vec4 a_p; in vec4 a_n; in vec2 a_t; in vec4 a_c;
uniform mat4 u_part, u_turn; uniform vec4 u_view; uniform vec3 u_goo;
out vec3 v_n; out vec2 v_t; out vec4 v_c; out float v_s;
void main() {
  vec3 p = a_p.xyz / 2048., n = a_n.xyz;
  if (u_goo.y > 0.) p += n * u_goo.y * (sin(p.y * 1.9 + u_goo.x * 2.3) + sin(p.x * 2.6 - u_goo.x * 1.6)) + vec3(0., min(p.y + .9, 0.) * u_goo.z, 0.);
  vec4 m = u_turn * (u_part * vec4(p, 1.));
  float w = 1. - m.z / ${FAR}.;
  gl_Position = vec4(u_view.xy * w + m.xy * u_view.zw, -m.z / 26., w);
  v_n = mat3(u_turn) * (mat3(u_part) * n);
  v_t = vec2(a_t.x, 1. - a_t.y); v_c = a_c; v_s = a_n.w;
}`;

const SOLID = `
in vec3 v_n; in vec2 v_t; in vec4 v_c; in float v_s; out vec4 o;
uniform sampler2D u_tex, u_shine; uniform float u_paint; uniform vec3 u_tint, u_glow;
void main() {
  vec3 n = normalize(v_n), m = texture(u_shine, n.xy * vec2(.485, -.485) + .5).rgb;
  vec3 c = u_paint > .5 ? texture(u_tex, v_t).rgb : v_c.rgb * u_tint;
  if (v_s < -.5) c = vec3(.86, .88, .94) * (m.b * 1.15 + .08);
  else c += mix(m.g * .3, m.r, v_s) * (.3 + .7 * max(v_s, 0.));
  o = vec4(c + u_glow, 1.);
}`;

const DECAL = `
in vec3 v_n; in vec2 v_t; in vec4 v_c; in float v_s; out vec4 o;
uniform sampler2D u_tex, u_shine; uniform float u_fade;
void main() {
  vec4 c = texture(u_tex, v_t) * v_c.a;
  vec3 n = normalize(v_n);
  c.rgb += texture(u_shine, n.xy * vec2(.485, -.485) + .5).g * .16 * c.a;
  o = c * u_fade;
}`;

const SCREENS = `
in vec3 v_n; in vec2 v_t; in vec4 v_c; in float v_s; out vec4 o;
uniform sampler2D u_led, u_film, u_shine; uniform vec3 u_cut; uniform float u_on;
void main() {
  vec2 uv = vec2(v_t.x, v_t.y), g = uv * vec2(${COLS}., ${ROWS}.), c = floor(g);
  float px = fwidth(g.x), d = length(g - c - .5);
  float lamp = mix(1. - smoothstep(.43 - px * .6, .43 + px * .6, d), .56, smoothstep(.45, .8, px));
  vec4 l = texelFetch(u_led, ivec2(clamp(c, vec2(0.), vec2(${COLS - 1}., ${ROWS - 1}.))), 0);
  vec3 halo = texture(u_led, uv).rgb;
  vec2 cell = vec2(mod(u_cut.x, 6.), floor(u_cut.x / 6.));
  vec3 rough = texture(u_film, (cell + clamp((c + .5) / vec2(${COLS}., ${ROWS}.), .004, .996)) / 6.).rgb;
  vec3 fine = texture(u_film, (cell + clamp(uv, .004, .996)) / 6.).rgb;
  vec3 film = mix(rough, fine, .7) * mix(.66, 1.1, lamp) * u_cut.y;
  vec3 col = mix(film, vec3(.05, .045, .075) * lamp + l.rgb * lamp * 1.05 + halo * .2 * l.a, l.a) * u_on;
  vec3 n = normalize(v_n);
  vec2 r = n.xy + (uv - .5) * vec2(.55, -.34);
  col += texture(u_shine, clamp(r, -1., 1.) * vec2(.485, -.485) + .5).r * .2;
  float s = uv.x * 1.2 + uv.y * .6 + n.x * 1.6;
  col += .035 * smoothstep(.0, .02, s - .55) * smoothstep(.02, .0, s - .95);
  o = vec4(col, 1.);
}`;

const TAPE = `
in vec3 v_n; in vec2 v_t; in vec4 v_c; in float v_s; out vec4 o;
uniform sampler2D u_tex; uniform float u_run, u_fade; uniform vec3 u_tint;
void main() {
  vec3 n = normalize(v_n);
  vec3 c = gl_FrontFacing ? texture(u_tex, vec2(v_t.x * 12. + u_run, v_t.y)).rgb : u_tint;
  o = vec4(c * (.8 + .22 * abs(n.z)) + .06 * n.y, 1.) * u_fade;
}`;

const WALL_VS = `in vec2 a_p; void main() { gl_Position = vec4(a_p, 0., 1.); }`;
const WALL = `
out vec4 o;
uniform vec3 u_a, u_b, u_edge; uniform vec2 u_size, u_at; uniform float u_ratio, u_r, u_cell; uniform vec4 u_shade; uniform float u_dark;
void main() {
  vec2 p = vec2(gl_FragCoord.x, u_size.y * u_ratio - gl_FragCoord.y) / u_ratio;
  vec3 c = u_b;
  if (u_r >= 0.) {
    vec2 q = mat2(.992, -.122, .122, .992) * (p - u_at), m = (floor(q / u_cell) + .5) * u_cell;
    float k = clamp((u_r - length(m)) / (u_cell * 9.), 0., 1.), rad = k * .75 * u_cell;
    c = mix(u_a, mix(u_edge, u_b, smoothstep(.12, .4, k)), smoothstep(rad + .8, rad - .8, length(q - m)) * step(.001, k));
  }
  // a pegboard: rows of small holes, lit from above
  vec2 h = mod(p - vec2(u_size.x * .5, 0.), 32.) - 16.;
  float e = length(h), f = length(h - vec2(0., 1.3));
  float l = dot(c, vec3(.3, .6, .1));
  c = mix(c, c + .1, smoothstep(3.6, 2.6, f) * .7);
  c = mix(c, c * mix(.6, .8, l), smoothstep(3., 2.2, e));
  vec2 s = (p - u_shade.xy) / u_shade.zw;
  c *= 1. - u_dark * exp(-dot(s, s) * 1.4);
  o = vec4(c, 1.);
}`;

interface Part { vao: WebGLVertexArrayObject; from: number; count: number }
/** Only while developing: /?cut draws the machine without the wall, for the still picture */
export const CUT = import.meta.env.DEV && location.search === '?cut';

const ATTR = ['a_p', 'a_n', 'a_t', 'a_c'];
const BYTES = 20;

/** Flat pieces in the same form as the points from Blender */
function quads(list: Array<{ corners: number[][]; n: number[]; uv: [number, number, number, number]; shine?: number }>) {
  const b = new ArrayBuffer(list.length * 4 * BYTES), v = new DataView(b), idx = new Uint16Array(list.length * 6);
  list.forEach(({ corners, n, uv: [u0, v0, u1, v1], shine = 0 }, k) => {
    corners.forEach((c, i) => {
      const o = (k * 4 + i) * BYTES;
      c.forEach((x, a) => v.setInt16(o + a * 2, Math.round(x * 2048), true));
      n.forEach((x, a) => v.setInt8(o + 8 + a, Math.round(x * 127)));
      v.setInt8(o + 11, Math.round(shine * 127));
      v.setUint16(o + 12, Math.round((i === 0 || i === 3 ? u0 : u1) * 65535), true);
      v.setUint16(o + 14, Math.round((1 - (i < 2 ? v1 : v0)) * 65535), true);
      v.setUint32(o + 16, 0xffffffff, true);
    });
    idx.set([0, 1, 2, 0, 2, 3].map((i) => i + k * 4), k * 6);
  });
  return { b, idx };
}

/** A tape that comes from the left, runs behind the machine and climbs out on the right (kept at half size, so that it fits into 16 bits) */
function tapeMesh(tile: number) {
  const N = 150, b = new ArrayBuffer((N + 1) * 2 * BYTES), v = new DataView(b), idx = new Uint16Array(N * 6), P: number[][] = [];
  const ease = (x: number) => { const k = Math.min(Math.max(x, 0), 1); return k * k * (3 - 2 * k); };
  for (let i = 0; i <= N; i++) {
    const x = -30 + (52 * i) / N;
    P.push([x, -4.35 + .45 * Math.sin((x + 15) * .42) + 8.6 * ease((x + 1) / 13), -2.9 + 1.5 * Math.cos(x * .3) * Math.min(1, Math.abs(x) / 7)]);
  }
  let run = 0;
  P.forEach((p, i) => {
    const a = P[Math.max(i - 1, 0)], c = P[Math.min(i + 1, N)];
    const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], l = Math.hypot(...d);
    if (i) run += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
    const t = d.map((x) => x / l), roll = .5 * Math.sin(p[0] * .3 + .6);
    // across the tape: upright, square to its run, rolled a little
    const s0 = [-t[1], t[0], 0], m0 = Math.hypot(...s0), s = s0.map((x) => x / m0);
    const f = [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]];
    const side = s.map((x, k) => x * Math.cos(roll) + f[k] * Math.sin(roll)), n = f.map((x, k) => x * Math.cos(roll) - s[k] * Math.sin(roll));
    for (const e of [0, 1]) {
      const o = (i * 2 + e) * BYTES, h = (e - .5) * 1.5;
      for (let k = 0; k < 3; k++) { v.setInt16(o + k * 2, Math.round((p[k] + side[k] * h) * 1024), true); v.setInt8(o + 8 + k, Math.round(n[k] * 127)); }
      v.setUint16(o + 12, Math.round((run / tile / 12) * 65535), true);
      v.setUint16(o + 14, e * 65535, true);
      v.setUint32(o + 16, 0xffffffff, true);
    }
    if (i < N) idx.set([0, 2, 3, 0, 3, 1].map((k) => k + i * 2), i * 6);
  });
  return { b, idx };
}

const spring = (v: number) => ({ v, to: v, s: 0 });
type Spring = ReturnType<typeof spring>;
const pull = (k: Spring, dt: number, stiff: number, damp: number) => {
  // small fixed steps, so that a slow phone gets the same movement as a fast one
  for (let left = Math.min(dt, .1); left > 0; left -= .008) {
    const d = Math.min(left, .008);
    k.s += ((k.to - k.v) * stiff - k.s * damp) * d;
    k.v += k.s * d;
  }
};

export class Stage {
  readonly led = new Led();
  ready = false;
  /** The machine's place, and where it is on its way to */
  private at: Pose = { x: 0, y: 0, u: 1, yaw: 0, pitch: 0, roll: 0 };
  private goal: Pose | null = null;
  private lean = { yaw: spring(0), pitch: spring(0) };
  private button = spring(0);
  private dial = spring(0);
  private cart = spring(14);
  private cartNow = -1;
  private cartNext = -1;
  private goo = { sit: spring(1), squash: spring(0), off: -1, there: true };
  private look = { x: 0, y: 0, tx: 0, ty: 0 };
  private blink = 2.4;
  private wall = { a: [0, 0, 0], b: [0, 0, 0], edge: [1, 1, 1], r: -1, x: 0, y: 0 };
  private tape = spring(1);
  private alarm = 0;
  private clip = { url: '', tex: null as WebGLTexture | null, start: 0 };
  private clips = new Map<string, WebGLTexture>();
  private gl!: Gl;
  private prog!: Record<'solid' | 'decal' | 'screen' | 'tape' | 'wall', Program>;
  private parts: Record<string, Part> = {};
  private tex: Record<string, WebGLTexture> = {};
  private full!: WebGLVertexArrayObject;
  private ratio = 1;
  private w = 1;
  private h = 1;
  private last = 0;
  private slow = 0;
  private ledAt = 0;
  tints: Array<[number, number, number]> = [];
  calm = false;
  /** Told when the browser takes the graphics away, and when it gives them back */
  gone: (lost: boolean) => void = () => {};

  constructor(private canvas: HTMLCanvasElement, private tapeText: string, private tapeColors: [string, string, string]) {}

  /** False when this browser cannot draw it; the still picture stays then */
  async start(progress: (k: number) => void): Promise<boolean> {
    const gl = this.canvas.getContext('webgl2', { alpha: CUT, antialias: true, depth: true, stencil: false, powerPreference: 'default', failIfMajorPerformanceCaveat: false });
    if (!gl) return false;
    this.gl = gl;
    let done = 0;
    const jobs = 5, step = <T,>(p: Promise<T>) => p.then((v) => { progress(++done / jobs); return v; });
    const either = (a: string, w: string) => picture(a).catch(() => picture(w));
    const [bin, paint, shine, sheet, labels] = await Promise.all([
      step(model(packUrl, binUrl, BYTES)),
      step(either(paintA, paintW)), step(picture(shineUrl)), step(either(decalA, decalW)), step(either(labelA, labelW)),
    ]);
    await Promise.race([Promise.all([document.fonts.load('100px Gasoek', 'STOP'), document.fonts.load('900 100px Golos', 'STOP')]), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
    this.led.fresh();
    this.build(bin, { paint, shine, sheet, labels });
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ready = false; this.gone(true); });
    this.canvas.addEventListener('webglcontextrestored', () => { this.parts = {}; this.clips.clear(); this.clip.tex = null; this.build(bin, { paint, shine, sheet, labels }); if (this.clip.url) this.film(this.clip.url); this.gone(false); });
    return true;
  }

  private build(bin: ArrayBuffer, img: Record<'paint' | 'shine' | 'sheet' | 'labels', TexImageSource>) {
    const gl = this.gl;
    this.prog = {
      solid: program(gl, VS, SOLID, ATTR), decal: program(gl, VS, DECAL, ATTR), screen: program(gl, VS, SCREENS, ATTR),
      tape: program(gl, VS, TAPE, ATTR), wall: program(gl, WALL_VS, WALL, ['a_p']),
    };
    this.tex = {
      paint: texture(gl, img.paint, { mips: true }), shine: texture(gl, img.shine), sheet: texture(gl, img.sheet, { mips: true, premul: true }),
      labels: texture(gl, img.labels, { mips: true }), led: texture(gl, [COLS, ROWS]), black: texture(gl, [1, 1]),
    };
    // ---- points from Blender
    const v = new DataView(bin), n = v.getUint32(4, true);
    const info: Record<string, [number, number, number, number]> = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 8, n)));
    const base = 8 + n, points = Object.values(info).reduce((s, i) => s + i[1], 0);
    const pts = new Uint8Array(bin, base, points * BYTES), tri = new Uint8Array(bin, base + points * BYTES);
    const buffer = (verts: ArrayBufferView | ArrayBuffer, idx: ArrayBufferView | ArrayBuffer, first = 0) => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, verts as ArrayBuffer, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx as ArrayBuffer, gl.STATIC_DRAW);
      ([[4, gl.SHORT, false, 0], [4, gl.BYTE, true, 8], [2, gl.UNSIGNED_SHORT, true, 12], [4, gl.UNSIGNED_BYTE, true, 16]] as const).forEach(([size, type, norm, off], i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, type, norm, BYTES, first + off);
      });
      return vao;
    };
    for (const [k, [a, c, b, m]] of Object.entries(info))
      this.parts[k] = { vao: buffer(pts.subarray(a * BYTES, (a + c) * BYTES), tri.subarray(b * 2, (b + m) * 2)), from: 0, count: m };
    const flat = (name: string, list: Parameters<typeof quads>[0]) => { const { b, idx } = quads(list); this.parts[name] = { vao: buffer(b, idx), from: 0, count: idx.length }; };
    // ---- prints and stickers
    const [sw, sh] = decals.size, group: Record<string, Parameters<typeof quads>[0]> = {};
    for (const d of Object.values(decals.items) as Array<{ box: number[]; part: string; at: number[]; size: number[]; lift: number; turn?: number }>) {
      const [x, y, w, h] = d.box, uv: [number, number, number, number] = [x / sw, y / sh, (x + w) / sw, (y + h) / sh];
      const a = ((d.turn ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      const at = (i: number, j: number) => [(i * d.size[0] * c - j * d.size[1] * s) / 2, (i * d.size[0] * s + j * d.size[1] * c) / 2];
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
        const [p, q] = at(i, j);
        // on the side the words climb up from the foot
        return d.part === 'side' ? [4.3 + d.lift, d.at[1] + p, -d.at[0] + q] : [d.at[0] + p, d.at[1] + q, FRONT + d.lift];
      });
      if (d.part === 'button') corners.forEach((k) => (k[2] -= FRONT));
      (group[d.part] ??= []).push({ corners, n: d.part === 'side' ? [1, 0, 0] : [0, 0, 1], uv });
    }
    for (const [k, l] of Object.entries(group)) flat(`ink-${k}`, l);
    for (let i = 0; i < 10; i++) flat(`label-${i}`, [{ corners: [[-1.36, -.1], [1.36, -.1], [1.36, 1.97], [-1.36, 1.97]].map(([x, y]) => [x, y, .437]), n: [0, 0, 1], uv: [((i % 5) + .004) / 5, (Math.floor(i / 5) + .004) / 2, ((i % 5) + .996) / 5, (Math.floor(i / 5) + .996) / 2] }]);
    const [cx, cy, w, h] = SCREEN, z = FRONT + .292;
    flat('screen', [{ corners: [[cx - w / 2, cy - h / 2, z], [cx + w / 2, cy - h / 2, z], [cx + w / 2, cy + h / 2, z], [cx - w / 2, cy + h / 2, z]], n: [0, 0, 1], uv: [0, 0, 1, 1] }]);
    // ---- the tape
    const c = document.createElement('canvas'), g = c.getContext('2d')!;
    const font = '62px Gasoek, sans-serif';
    g.font = font;
    const [back, ink] = this.tapeColors, size = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 2048);
    const long = g.measureText(this.tapeText).width;
    c.width = size; c.height = 96;
    g.fillStyle = back; g.fillRect(0, 0, size, 96);
    g.fillStyle = ink; g.fillRect(0, 5, size, 4); g.fillRect(0, 87, size, 4);
    g.font = font; g.textBaseline = 'alphabetic';
    g.setTransform(size / long, 0, 0, 1, 0, 0);
    g.fillText(this.tapeText, 0, 70);
    this.tex.tape = texture(gl, c, { mips: true, repeat: true });
    const tm = tapeMesh((long / 96) * 1.5);
    this.parts.tape = { vao: buffer(tm.b, tm.idx), from: 0, count: tm.idx.length };
    // ---- one big triangle for the wall
    this.full = gl.createVertexArray()!;
    gl.bindVertexArray(this.full);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    if (gl.isContextLost()) return;
    this.ready = true;
  }

  size(w: number, h: number) {
    this.w = w; this.h = h;
    const r = Math.min(window.devicePixelRatio || 1, 2);
    if (!this.slow || this.ratio > r) this.ratio = r;
    this.fit();
  }

  private fit() {
    this.canvas.width = Math.round(this.w * this.ratio);
    this.canvas.height = Math.round(this.h * this.ratio);
  }

  // ---------------------------------------------------------------- what the page can ask for

  place(p: Pose, jump = false) { this.goal = p; if (jump || !this.last || !this.ready) this.at = { ...p }; }
  get pose() { return this.at; }

  /** Where a point of the machine is on the screen, in CSS pixels */
  spot(x: number, y: number, z: number): [number, number, number] {
    const m = this.turned(), p = [0, 1].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z), d = m[2] * x + m[6] * y + m[10] * z, k = this.at.u / (1 - d / FAR);
    return [this.at.x + p[0] * k, this.at.y - p[1] * k, k];
  }
  buttonSpot() { return this.spot(BUTTON[0], BUTTON[1], FRONT + .8); }
  slotSpot() { return this.spot(CART[0], 4.72, 1.05); }

  paint(color: string, x?: number, y?: number, edge = '#FFF6E4') {
    const b = hex(color);
    if (this.wall.b.every((v, i) => Math.abs(v - b[i]) < .001)) return;
    const first = !this.last;
    this.wall = { a: this.wall.b, b, edge: hex(edge), r: first || this.calm ? -1 : 0, x: x ?? this.at.x, y: y ?? this.at.y };
  }

  press() { this.button.s = -16; this.button.v = Math.max(this.button.v, .2); this.button.to = 1; setTimeout(() => (this.button.to = 0), 130); }
  siren(seconds: number) { this.alarm = Math.max(this.alarm, seconds); }
  ribbon(on: boolean) { this.tape.to = on ? 1 : 0; }
  turnDial(i: number) { this.dial.to = ((-135 + i * 30) * Math.PI) / 180; }
  insert(i: number) { this.cartNext = i; if (this.cartNow === i) this.cart.to = 0; else this.cart.to = 9.5; }
  eject() { this.cartNext = -1; this.cart.to = 14; }
  /** Slop sits on the machine, or is thrown off it */
  slop(there: boolean) {
    if (there === this.goo.there) return;
    this.goo.there = there;
    if (there) { this.goo.off = -1; this.goo.sit.v = 0; this.goo.sit.s = 0; this.goo.sit.to = 1; } else { this.goo.off = 0; this.goo.squash.s = 9; }
  }
  poke() { this.goo.squash.s += 7; }
  gaze(x: number, y: number) { this.look.tx = x; this.look.ty = y; }
  tilt(yaw: number, pitch: number, held = false) { this.lean.yaw.to = yaw; this.lean.pitch.to = pitch; if (held) { this.lean.yaw.v = yaw; this.lean.yaw.s = 0; } }

  /** The next film; the one that runs goes on until this one has arrived */
  film(url: string, now = performance.now()) {
    if (!this.gl) return;
    this.clip.url = url;
    this.clip.start = now;
    this.fetchFilm(url).then((t) => { if (this.clip.url === url) this.clip.tex = t; }).catch(() => {});
  }
  private coming = new Map<string, Promise<WebGLTexture>>();
  fetchFilm(url: string): Promise<WebGLTexture> {
    if (!this.gl) return Promise.reject(new Error('no WebGL'));
    const have = this.clips.get(url);
    if (have) { this.clips.delete(url); this.clips.set(url, have); return Promise.resolve(have); }
    let p = this.coming.get(url);
    if (!p) {
      p = picture(url).then((i) => {
        const t = texture(this.gl, i);
        if ('close' in i) i.close();
        this.clips.set(url, t);
        // at most three films stay in the graphics memory
        for (const [k, old] of this.clips) { if (this.clips.size <= 3) break; if (k !== this.clip.url && k !== url) { this.gl.deleteTexture(old); this.clips.delete(k); } }
        return t;
      }).finally(() => this.coming.delete(url));
      this.coming.set(url, p);
    }
    return p;
  }

  // ---------------------------------------------------------------- one frame

  private turned() { const a = this.at; return turn(a.yaw + this.lean.yaw.v, a.pitch + this.lean.pitch.v, a.roll); }

  frame(now: number) {
    if (!this.ready) return;
    const gap = this.last ? now - this.last : 16, dt = Math.min(gap, 60) / 1000, t = now / 1000;
    // a phone that cannot keep up gets fewer pixels, not fewer frames
    if (this.last && gap < 120) {
      this.slow = Math.max(0, this.slow + (gap > 24 ? 1 : -.34));
      if (this.slow > 24 && this.ratio > .8) { this.ratio = Math.max(.8, this.ratio * .82); this.slow = 1; this.fit(); }
    }
    this.last = now;
    this.move(dt, t);
    this.draw(now, t);
  }

  private move(dt: number, t: number) {
    const a = this.at, g = this.goal, k = this.calm ? 1 : 1 - Math.exp(-dt * 6.5);
    if (g) for (const i of ['x', 'y', 'u', 'yaw', 'pitch', 'roll'] as const) a[i] += (g[i] - a[i]) * k;
    pull(this.lean.yaw, dt, 90, 13); pull(this.lean.pitch, dt, 90, 13);
    pull(this.button, dt, 620, 26); pull(this.dial, dt, 160, 15); pull(this.tape, dt, 30, 10);
    // out with one cartridge, in with the next
    if (this.cart.to > 5 && this.cartNext >= 0 && (this.cart.v > 9 || this.cartNow < 0)) { this.cartNow = this.cartNext; this.cart.v = 9; this.cart.s = -30; this.cart.to = 0; }
    pull(this.cart, dt, this.cart.to > 5 ? 130 : 210, this.cart.to > 5 ? 16 : 21);
    if (this.cart.v < -.12) { this.cart.v = -.12; this.cart.s = Math.abs(this.cart.s) * .3; this.poke(); }
    pull(this.goo.squash, dt, 170, 7); pull(this.goo.sit, dt, 150, 11);
    if (this.goo.off >= 0) this.goo.off += dt;
    this.alarm = Math.max(0, this.alarm - dt);
    this.look.x += (this.look.tx - this.look.x) * Math.min(1, dt * 9); this.look.y += (this.look.ty - this.look.y) * Math.min(1, dt * 9);
    this.blink -= dt; if (this.blink < -.16) this.blink = 1.6 + ((t * 7.3) % 1) * 3;
    const w = this.wall;
    if (w.r >= 0) { w.r += dt * (900 + w.r * 3.4 + Math.max(this.w, this.h) * .5); if (w.r > Math.hypot(this.w, this.h) * 1.25 + 300) w.r = -1; }
  }

  private draw(now: number, t: number) {
    const gl = this.gl, a = this.at, { w, h, ratio } = this, W = this.wall;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    // ---- wall
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    let p = this.prog.wall;
    gl.useProgram(p.p);
    gl.uniform3fv(p.u('u_a'), W.a); gl.uniform3fv(p.u('u_b'), W.b); gl.uniform3fv(p.u('u_edge'), W.edge);
    gl.uniform2f(p.u('u_size'), w, this.canvas.height / ratio); gl.uniform2f(p.u('u_at'), W.x, W.y);
    gl.uniform1f(p.u('u_ratio'), ratio); gl.uniform1f(p.u('u_r'), W.r); gl.uniform1f(p.u('u_cell'), w < 700 ? 13 : 17);
    gl.uniform4f(p.u('u_shade'), a.x + a.u * 1.1, a.y + a.u * 1.6, a.u * 7, a.u * 7.4); gl.uniform1f(p.u('u_dark'), .2);
    gl.bindVertexArray(this.full);
    if (CUT) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } else gl.drawArrays(gl.TRIANGLES, 0, 3);
    // ---- everything solid
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.depthFunc(gl.LEQUAL);
    const bob = this.calm ? 0 : Math.sin(t * 1.25) * .07;
    const view: [number, number, number, number] = [(a.x / w) * 2 - 1, 1 - ((a.y - bob * a.u) / h) * 2, (2 * a.u) / w, (2 * a.u) / h];
    const T = mul(this.turned(), turn(this.calm ? 0 : Math.sin(t * .8) * .018, this.calm ? 0 : Math.sin(t * 1.1) * .012));
    const none = mat();
    const use = (q: Program, view4 = view, T4: Mat = T) => {
      gl.useProgram(q.p);
      gl.uniformMatrix4fv(q.u('u_turn'), false, T4); gl.uniform4fv(q.u('u_view'), view4); gl.uniform3f(q.u('u_goo'), 0, 0, 0); gl.uniformMatrix4fv(q.u('u_part'), false, none);
    };
    const bind = (q: Program, name: string, unit: number, tex: WebGLTexture) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(q.u(name), unit); };
    const go = (name: string, q: Program, m?: Mat) => {
      const s = this.parts[name];
      if (!s) return;
      if (m) gl.uniformMatrix4fv(q.u('u_part'), false, m);
      gl.bindVertexArray(s.vao);
      gl.drawElements(gl.TRIANGLES, s.count, gl.UNSIGNED_SHORT, s.from);
    };
    if (this.tape.v > .02 && !CUT) {
      p = this.prog.tape;
      const out = (1 - this.tape.v) * 26;
      use(p, [view[0], view[1], view[2], view[3]], none);
      gl.uniformMatrix4fv(p.u('u_part'), false, mat(out * .4, -out, 0, 2));
      bind(p, 'u_tex', 0, this.tex.tape);
      gl.uniform1f(p.u('u_run'), this.calm ? 0 : -t * .035); gl.uniform1f(p.u('u_fade'), 1); gl.uniform3fv(p.u('u_tint'), hex(this.tapeColors[2]));
      go('tape', p);
    }
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    p = this.prog.solid;
    use(p);
    bind(p, 'u_tex', 0, this.tex.paint); bind(p, 'u_shine', 1, this.tex.shine);
    gl.uniform1f(p.u('u_paint'), 1); gl.uniform3f(p.u('u_tint'), 1, 1, 1); gl.uniform3f(p.u('u_glow'), 0, 0, 0);
    go('body', p, none);
    const push = mat(BUTTON[0], BUTTON[1], FRONT - .34 * this.button.v);
    go('button', p, push);
    go('dial', p, mul(mat(DIAL[0], DIAL[1], FRONT), turn(0, 0, -this.dial.v)));
    const lamp = this.alarm > 0 ? .5 + .5 * Math.sin(t * 22) : 0;
    gl.uniform3f(p.u('u_glow'), lamp * .5, lamp * .24, lamp * .12);
    go('lamp', p, none);
    gl.uniform3f(p.u('u_glow'), 0, 0, 0);
    // ---- cartridge and Slop carry their light in their points
    gl.uniform1f(p.u('u_paint'), 0);
    let slot: Mat | null = null;
    if (this.cartNow >= 0 && this.cart.v < 13) {
      slot = mul(mat(CART[0], CART[1] + this.cart.v, CART[2]), turn(0, 0, this.cart.v * -.018));
      const c = this.tints[this.cartNow] ?? [1, 1, 1];
      gl.uniform3f(p.u('u_tint'), c[0] * 1.14, c[1] * 1.14, c[2] * 1.14);
      go('cart', p, slot);
    }
    gl.uniform3f(p.u('u_tint'), 1, 1, 1);
    const G = this.goo, flying = G.off >= 0;
    let shade = 0;
    if (!flying || G.off < 1.1) {
      const q = G.squash.v * .09, size = Math.max(.001, G.sit.v);
      let m = mat(SEAT[0], SEAT[1] + (flying ? 0 : 0), SEAT[2], size * (1 + q * .7), size * (1 - q), size * (1 + q * .7));
      if (flying) m = mul(mul(mat(SEAT[0] - G.off * 11, SEAT[1] + 13 * G.off - 26 * G.off * G.off, SEAT[2] + G.off * 2), turn(0, 0, G.off * 7)), mat(0, 0, 0, 1 + .3 * Math.sin(G.off * 20), 1 - .3 * Math.sin(G.off * 20)));
      shade = flying ? 0 : Math.min(1, size);
      gl.uniform3f(p.u('u_goo'), t, this.calm ? 0 : .028, this.calm ? 0 : .05 + .05 * Math.sin(t * .9));
      go('goo', p, m);
      gl.uniform3f(p.u('u_goo'), 0, 0, 0);
      const shut = this.blink < 0 && !this.calm ? .12 : 1, big = this.alarm > 0 || flying ? 1.25 : 1;
      for (const e of EYES) {
        const r = e.map((v, i) => v - SEAT[i]);
        const at = mul(m, mat(r[0], r[1], r[2], big, big * shut, big));
        go('eye', p, at);
        go('pupil', p, mul(m, mat(r[0] + this.look.x * .13, r[1] + this.look.y * .15, r[2] + .17 * big, big > 1 ? .7 : 1, (big > 1 ? .7 : 1) * shut, 1)));
      }
    }
    // ---- screen
    if (now - this.ledAt > 32) {
      this.ledAt = now;
      this.led.tick(now);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex.led);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, COLS, ROWS, gl.RGBA, gl.UNSIGNED_BYTE, this.led.px);
    }
    p = this.prog.screen;
    use(p);
    bind(p, 'u_led', 0, this.tex.led); bind(p, 'u_shine', 1, this.tex.shine); bind(p, 'u_film', 2, this.clip.tex ?? this.tex.black);
    gl.uniform3f(p.u('u_cut'), this.calm ? 12 : Math.floor(((now - this.clip.start) / 1000) * 12) % 36, this.clip.tex ? 1 : 0, 0); gl.uniform1f(p.u('u_on'), 1);
    go('screen', p, none);
    // ---- prints and stickers
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    p = this.prog.decal;
    use(p);
    bind(p, 'u_tex', 0, this.tex.sheet); bind(p, 'u_shine', 1, this.tex.shine);
    gl.uniform1f(p.u('u_fade'), shade);
    if (shade > .01 && !CUT) go('ink-goo', p, none);
    gl.uniform1f(p.u('u_fade'), 1);
    go('ink-body', p, none); go('ink-side', p, none); go('ink-button', p, push);
    if (slot) { bind(p, 'u_tex', 0, this.tex.labels); go(`label-${this.cartNow}`, p, slot); }
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }
}
