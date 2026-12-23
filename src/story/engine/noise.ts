import { mulberry32 } from '../../lib/math';

const P = new Uint8Array(512);
{
  const r = mulberry32(7);
  const base = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [base[i], base[j]] = [base[j], base[i]];
  }
  for (let i = 0; i < 512; i++) P[i] = base[i & 255];
}
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Value noise, 0..1 */
export function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
  const h = (i: number, j: number, k: number) => P[P[P[(xi + i) & 255] + ((yi + j) & 255)] + ((zi + k) & 255)] / 255;
  return mix(
    mix(mix(h(0, 0, 0), h(1, 0, 0), u), mix(h(0, 1, 0), h(1, 1, 0), u), v),
    mix(mix(h(0, 0, 1), h(1, 0, 1), u), mix(h(0, 1, 1), h(1, 1, 1), u), v),
    w,
  );
}

export function fbm3(x: number, y: number, z: number, octaves = 4) {
  let s = 0, a = 0.5;
  for (let i = 0; i < octaves; i++) {
    s += a * noise3(x, y, z);
    x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; z = z * 2.03 + 8.1;
    a *= 0.5;
  }
  return s;
}

export const GLSL_NOISE = /* glsl */ `
float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vn3(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fb3(vec3 p){ return vn3(p)*.55+vn3(p*2.07+3.1)*.28+vn3(p*4.3+7.7)*.17; }
`;
