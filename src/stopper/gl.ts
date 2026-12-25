/** The few lines of WebGL this site needs, instead of a 3D library */
export type Gl = WebGL2RenderingContext;
export type Mat = Float32Array;

export function program(gl: Gl, vs: string, fs: string, attribs: string[]) {
  const make = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, `#version 300 es\nprecision highp float;\n${src}`);
    gl.compileShader(s);
    return s;
  };
  const p = gl.createProgram()!, v = make(gl.VERTEX_SHADER, vs), f = make(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v); gl.attachShader(p, f);
  attribs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
    throw new Error(`${gl.getShaderInfoLog(v) ?? ''}${gl.getShaderInfoLog(f) ?? ''}${gl.getProgramInfoLog(p) ?? ''}`);
  const seen = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => {
    if (!seen.has(name)) seen.set(name, gl.getUniformLocation(p, name));
    return seen.get(name)!;
  };
  return { p, u };
}
export type Program = ReturnType<typeof program>;

export interface TexOptions { mips?: boolean; repeat?: boolean; near?: boolean; premul?: boolean }

export function texture(gl: Gl, src: TexImageSource | [number, number], o: TexOptions = {}) {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!o.premul);
  if (Array.isArray(src)) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, src[0], src[1], 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  const f = o.near ? gl.NEAREST : gl.LINEAR;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mips ? gl.LINEAR_MIPMAP_LINEAR : f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (o.mips) {
    gl.generateMipmap(gl.TEXTURE_2D);
    const e = gl.getExtension('EXT_texture_filter_anisotropic');
    if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  }
  return t;
}

/** Decoded away from the main thread where the browser can do that */
export async function picture(url: string): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try {
      const r = await fetch(url);
      if (r.ok) return await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    } catch { /* some browsers know the function but not its options */ }
  }
  const i = new Image();
  i.decoding = 'async';
  i.src = url;
  await i.decode();
  return i;
}

/** The points and triangles from Blender. They travel packed (see `squeeze` in blender/stopper/pack.py) wherever the browser can open gzip by itself. */
export async function model(packed: string, plain: string, bytes: number): Promise<ArrayBuffer> {
  const get = async (url: string) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url} ${r.status}`); return r; };
  if ('DecompressionStream' in window) {
    try { return unpack(await new Response((await get(packed)).body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), bytes); } catch { /* then the plain one */ }
  }
  return (await get(plain)).arrayBuffer();
}

function unpack(b: ArrayBuffer, bytes: number) {
  const base = 8 + new DataView(b).getUint32(4, true), from = new Uint8Array(b), to = new Uint8Array(b.byteLength);
  const parts = Object.values(JSON.parse(new TextDecoder().decode(from.subarray(8, base))) as Record<string, number[]>);
  to.set(from.subarray(0, base));
  let r = base;
  for (const [a, n] of parts) for (let k = 0; k < bytes; k++) for (let i = 0, v = 0, w = base + a * bytes + k; i < n; i++, w += bytes) to[w] = v = (v + from[r++]) & 255;
  const n = (b.byteLength - r) / 2;
  for (let i = 0, v = 0, w = r; i < n; i++, w += 2) {
    const z = from[r + i] | (from[r + n + i] << 8);
    v = (v + ((z >> 1) ^ -(z & 1))) & 65535;
    to[w] = v & 255; to[w + 1] = v >> 8;
  }
  return to.buffer;
}

// ---- 4 x 4 matrices, column by column
export const mat = (tx = 0, ty = 0, tz = 0, sx = 1, sy = sx, sz = sx): Mat => new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, tx, ty, tz, 1]);

export function mul(a: Mat, b: Mat): Mat {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}

/** Turns in radians: around the upright axis, then nodding, then tilting the head */
export function turn(yaw: number, pitch = 0, roll = 0): Mat {
  const [a, b] = [Math.cos(yaw), Math.sin(yaw)], [c, d] = [Math.cos(pitch), Math.sin(pitch)], [e, f] = [Math.cos(roll), Math.sin(roll)];
  const y = new Float32Array([a, 0, -b, 0, 0, 1, 0, 0, b, 0, a, 0, 0, 0, 0, 1]);
  const x = new Float32Array([1, 0, 0, 0, 0, c, d, 0, 0, -d, c, 0, 0, 0, 0, 1]);
  const z = new Float32Array([e, f, 0, 0, -f, e, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return mul(z, mul(x, y));
}

export const hex = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
