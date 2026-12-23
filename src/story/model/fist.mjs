// Sculpts the fist of the story and writes it to fist.bin.
//   node src/story/model/fist.mjs [cell size in cm, default 0.07] [output file]
// The shape is a signed distance field in centimetres: everything below is written by hand, there is no source model.
// It is a right hand. The knuckles strike along +z, the thumb lies on the +y side and the fingers curl in on the +x side.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

const CELL = Number(process.argv[2]) || 0.07;
const OUT = process.argv[3] || join(dirname(fileURLToPath(import.meta.url)), 'fist.bin');
const TRIS = 46000;
/** Centimetres to one unit of the story */
const UNIT = 4;

const { abs, min, max, sqrt, hypot, exp, sin, cos, floor, ceil, round } = Math;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const bell = (x, w) => exp(-(x * x) / (w * w));

/** Smooth profile through [z, value] points */
function profile(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0]), n = p.length;
  const m = p.map((_, i) => { if (!i || i === n - 1) return 0; const l = (p[i][1] - p[i - 1][1]) / (p[i][0] - p[i - 1][0]), r = (p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]); return l * r <= 0 ? 0 : (2 * l * r) / (l + r); });
  return (x) => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0;
    while (x > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

/** A limb between two joints of different thickness */
function limb(a, b, ra, rb) {
  const [ax, ay, az] = a, bx = b[0] - ax, by = b[1] - ay, bz = b[2] - az, l2 = bx * bx + by * by + bz * bz, rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2;
  return (x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az, t = px * bx + py * by + pz * bz, u = t - l2;
    const qx = px * l2 - bx * t, qy = py * l2 - by * t, qz = pz * l2 - bz * t, x2 = qx * qx + qy * qy + qz * qz, y2 = t * t * l2, z2 = u * u * l2, k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(u) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - rb;
    if (Math.sign(t) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - ra;
    return (sqrt(x2 * a2 * il2) + t * rr) * il2 - ra;
  };
}
/** An ellipsoid, close enough to a true distance near its skin */
const egg = ([cx, cy, cz], [rx, ry, rz]) => (x, y, z) => { const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz, k = hypot(a, b, c); return k < 1e-4 ? -min(rx, ry, rz) : (k * (k - 1)) / hypot(a / rx, b / ry, c / rz); };

/* ------------------------------ bones ------------------------------ */
// knuckle, middle joint, end joint, fingertip — and how thick the finger is at each of them
const FINGERS = [
  { k: [-1.55, 2.84, 2.3], p: [1.98, 2.98, 2.4], d: [2.0, 2.84, -0.45], t: [0.4, 2.7, -0.2], r: [1.12, 1.06, 0.93, 0.8] },
  { k: [-1.9, 0.98, 2.7], p: [2.3, 1.02, 2.66], d: [2.32, 0.98, -0.55], t: [0.5, 0.95, -0.25], r: [1.17, 1.1, 0.97, 0.84] },
  { k: [-1.68, -1.0, 2.4], p: [2.34, -1.0, 2.3], d: [2.26, -0.92, -0.75], t: [0.5, -0.86, -0.4], r: [1.13, 1.07, 0.94, 0.8] },
  { k: [-1.3, -2.78, 1.84], p: [1.96, -2.9, 1.72], d: [1.86, -2.7, -0.85], t: [0.4, -2.55, -0.6], r: [1.03, 0.98, 0.86, 0.72] },
];
const ROOTS = [[-1.0, 1.62, -5.0], [-1.18, 0.56, -5.2], [-1.08, -0.56, -5.1], [-0.82, -1.62, -4.9]];
const near = FINGERS.map((f) => limb(f.k, f.p, f.r[0], f.r[1]));
const middle = FINGERS.map((f) => limb(f.p, f.d, f.r[1] * 0.99, f.r[2]));
const far = FINGERS.map((f) => limb(f.d, f.t, f.r[2], f.r[3]));
// a bent joint is square, not round: two bony corners under the skin
const corner = FINGERS.map((f) => [-1, 1].map((s) => egg([f.p[0] + f.r[1] * 0.3, f.p[1] + s * f.r[1] * 0.42, f.p[2] + f.r[1] * 0.3], [f.r[1] * 0.62, f.r[1] * 0.56, f.r[1] * 0.62])));
const palm = FINGERS.map((f, i) => limb(ROOTS[i], [f.k[0] + 0.12, f.k[1], f.k[2] - 0.5], 1.34, f.r[0] * 0.98));
const cord = FINGERS.map((f, i) => { const a = ROOTS[i], b = f.k; return (y, z) => { const t = clamp((z - a[2]) / (b[2] - a[2])); return y - mix(a[1] * 0.62, b[1], t); }; });

const THUMB = { base: [0.5, 2.05, -4.7], k: [2.02, 3.12, -1.75], j: [3.62, 2.9, 0.86], t: [4.0, 0.98, 1.72] };
const ball = limb(THUMB.base, THUMB.k, 1.42, 1.28);
const thumbNear = limb(THUMB.k, THUMB.j, 1.2, 0.98);
const thumbFar = limb(THUMB.j, THUMB.t, 0.98, 0.84);
const heel = limb([0.42, -1.95, -4.6], [0.86, -2.62, -1.05], 1.5, 1.42);
const web = egg([-0.5, 3.05, -0.9], [1.35, 1.15, 2.5]);
const rim = egg([-0.35, -2.95, -1.6], [1.25, 1.12, 2.6]);
const fill = egg([0.1, 0.1, -1.1], [1.45, 3.0, 2.9]);
const pad = egg([1.45, 1.25, -2.9], [1.5, 2.0, 2.2]);
const hollow = egg([0.35, -0.55, -3.0], [1.45, 2.3, 2.3]);
const ulna = egg([-1.75, -1.95, -6.7], [0.95, 0.95, 1.15]);

// wrist and forearm: an oval that swells towards the elbow
const armX = profile([[-15, 3.2], [-11.5, 2.65], [-9, 2.15], [-7.2, 1.92], [-5.6, 1.9], [-4, 1.6]]);
const armY = profile([[-15, 3.9], [-11.5, 3.4], [-9, 2.95], [-7.2, 2.72], [-5.6, 2.78], [-4, 2.5]]);
function arm(x, y, z) {
  const rx = armX(z), ry = armY(z), a = (x + 0.48) / rx, b = (y + 0.05) / ry, k = hypot(a, b);
  const d = k < 1e-4 ? -rx : (k * (k - 1)) / hypot(a / rx, b / ry);
  return max(-smin(-d, -(z + 3.1), 1.8), -14.6 - z);
}

// the thumbnail lies in its own frame: u runs to the tip, v across, n away from the bone
const NAIL = (() => {
  const { j, t } = THUMB, l = hypot(t[0] - j[0], t[1] - j[1], t[2] - j[2]), u = [0, 1, 2].map((i) => (t[i] - j[i]) / l);
  const raw = [0.8, 0.1, 0.6], dot = raw[0] * u[0] + raw[1] * u[1] + raw[2] * u[2], n0 = raw.map((c, i) => c - u[i] * dot), nl = hypot(...n0), n = n0.map((c) => c / nl);
  const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], c = [0, 1, 2].map((i) => j[i] + u[i] * l * 0.86);
  return { u, v, n, c };
})();

function fist(x, y, z) {
  const back = step(-2.5, 0.5, x);
  // fingers melt into the hand at the knuckles and part cleanly towards the palm
  const seam = mix(1.0, 0.2, back);
  let hand = smin(smin(palm[0](x, y, z), palm[1](x, y, z), 1.5), smin(palm[2](x, y, z), palm[3](x, y, z), 1.5), 1.5);
  hand = smin(hand, fill(x, y, z), 0.9);
  hand = smin(hand, arm(x, y, z), 1.7);
  if (hand > 5.5) return hand - 1.5;
  hand = smin(hand, heel(x, y, z), 0.8);
  hand = smin(hand, rim(x, y, z), 1.1);
  hand = smin(hand, web(x, y, z), 1.1);
  hand = smin(hand, ulna(x, y, z), 0.9);
  hand = smin(hand, hollow(x, y, z), 0.8);
  hand = smin(hand, ball(x, y, z), 0.75);
  hand = smin(hand, pad(x, y, z), 0.8);

  let row = 1e3, curl = 1e3;
  for (let i = 0; i < 4; i++) {
    const f = smin(near[i](x, y, z), min(corner[i][0](x, y, z), corner[i][1](x, y, z)), 0.55), c = smin(middle[i](x, y, z), far[i](x, y, z), 0.35);
    row = i ? smin(row, f, seam) : f;
    curl = i ? smin(curl, c, 0.16) : c;
  }
  let d = smin(hand, row, mix(1.05, 0.2, back));
  d = smin(d, curl, mix(0.14, 0.5, step(0.6, 1.9, z) * step(0.6, 1.8, x)));

  const thumb = smin(thumbNear(x, y, z), thumbFar(x, y, z), 0.4), root = step(0.4, -1.6, z);
  d = smin(d, thumb, mix(0.12, 0.8, root));
  if (d > 0.8) return d * 0.85;

  // the bony heads of the knuckles, with hollows between them
  const dorsal = step(-0.6, -2.2, x);
  for (let i = 0; i < 4; i++) {
    const [kx, ky, kz] = FINGERS[i].k, q = hypot(x - kx + 0.75, (y - ky) * 1.05, z - kz - 0.62);
    d -= [0.09, 0.14, 0.07, 0.05][i] * bell(q, 0.72);
    if (i < 3) { const n = FINGERS[i + 1].k; d += [0.13, 0.13, 0.1][i] * bell(hypot((x - (kx + n[0]) / 2 + 0.95) * 0.7, y - (ky + n[1]) / 2, (z - (kz + n[2]) / 2 - 0.35) * 0.75), 0.55); }
    // tendons over the back of the hand
    const t = cord[i](y, z);
    d -= 0.055 * bell(t, 0.3) * dorsal * step(-5.8, -3.6, z) * step(kz + 0.2, kz - 1.4, z);
  }
  // veins wander between them
  const vein = y + 0.55 * sin(z * 0.62 + 0.7) + 0.2 * sin(z * 1.7) - 0.15 * z - 0.2, fork = y - 1.5 + 0.35 * sin(z * 0.9 + 2.1) + 0.28 * z;
  d -= (0.032 * bell(vein, 0.19) + 0.028 * bell(fork, 0.17) * step(-3.4, -1.6, z)) * dorsal * step(-7.5, -4.8, z) * step(1.2, -0.4, z);

  // creases: across the wrist, under the little finger, at the thumb joint
  const palmar = step(-0.4, 1.0, x);
  d += 0.075 * bell(z + 6.25 + 0.06 * y * y * 0.5 - 0.12 * x, 0.1) * step(3.1, 1.6, abs(y)) * palmar;
  d += 0.05 * bell(z + 6.85 + 0.05 * y * y * 0.5, 0.09) * palmar;
  d += 0.055 * bell(z + 5.35 + 0.32 * x - 0.05 * y, 0.11) * step(-1.4, -2.4, y);
  {
    const { u, v, n, c } = NAIL, px = x - c[0], py = y - c[1], pz = z - c[2], a = px * u[0] + py * u[1] + pz * u[2], b = px * v[0] + py * v[1] + pz * v[2], h = px * n[0] + py * n[1] + pz * n[2];
    if (h > 0) {
      const plate = Math.pow(Math.pow(abs((a - 0.02) / 0.74), 3) + Math.pow(abs(b / 0.62), 3), 1 / 3) - 1, face = step(0.25, 0.55, h);
      d += (0.055 * bell(plate - 0.05, 0.12) * step(0.95, 0.5, a) - 0.035 * step(0.02, -0.12, plate)) * face;
      for (const at of [-1.78, -1.55, -2.0]) d += 0.035 * bell(a - at - 0.05 * sin(b * 4), 0.055) * step(0.8, 0.3, abs(b)) * face;
    }
  }
  // skin is never perfectly even
  d -= 0.022 * sin(x * 1.9 + 1.3 * sin(z * 1.1)) * sin(y * 1.7 + 0.8) * sin(z * 1.5 + 2);
  return d * 0.85;
}

/* ------------------------------ surface nets ------------------------------ */
function mesh(sdf, lo, hi, h) {
  const [nx, ny, nz] = [0, 1, 2].map((i) => ceil((hi[i] - lo[i]) / h) + 1);
  const X = (i) => lo[0] + i * h, Y = (j) => lo[1] + j * h, Z = (k) => lo[2] + k * h, at = (i, j, k) => (i * ny + j) * nz + k;
  const v = new Float32Array(nx * ny * nz).fill(1), B = 8, reach = B * h * 1.35;
  for (let i = 0; i < nx; i += B) for (let j = 0; j < ny; j += B) for (let k = 0; k < nz; k += B) {
    const c = sdf(X(i + B / 2), Y(j + B / 2), Z(k + B / 2)), full = abs(c) < reach;
    for (let a = i; a < min(nx, i + B); a++) for (let b = j; b < min(ny, j + B); b++) for (let e = k; e < min(nz, k + B); e++) v[at(a, b, e)] = full ? sdf(X(a), Y(b), Z(e)) : c;
  }
  const id = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], g = new Float32Array(8);
  for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) for (let k = 0; k < nz - 1; k++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) { g[c] = v[at(i + ((c >> 2) & 1), j + ((c >> 1) & 1), k + (c & 1))]; if (g[c] < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) { if ((g[a] < 0) === (g[b] < 0)) continue; const t = g[a] / (g[a] - g[b]); sx += mix((a >> 2) & 1, (b >> 2) & 1, t); sy += mix((a >> 1) & 1, (b >> 1) & 1, t); sz += mix(a & 1, b & 1, t); n++; }
    id[at(i, j, k)] = pos.length / 3;
    pos.push(X(i + sx / n), Y(j + sy / n), Z(k + sz / n));
  }
  const quad = (a, b, c, d, flip) => { if (min(a, b, c, d) < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let i = 1; i < nx - 1; i++) for (let j = 1; j < ny - 1; j++) for (let k = 1; k < nz - 1; k++) {
    const a = v[at(i, j, k)] < 0;
    if (a !== v[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !a);
    if (a !== v[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !a);
    if (a !== v[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !a);
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}

const grad = (f, x, y, z, e, o) => { const a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = hypot(a, b, c) || 1; o[0] = a / l; o[1] = b / l; o[2] = c / l; return l / (2 * e); };

/** Position, normal, how buried and how exposed every point is */
function dress(f, m, target) {
  const n = m.pos.length / 3, g = [0, 0, 0], N = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    let [x, y, z] = m.pos.subarray(i * 3, i * 3 + 3);
    for (let k = 0; k < 2; k++) { const s = grad(f, x, y, z, CELL * 0.5, g), d = clamp(f(x, y, z) / max(s, 0.3), -CELL, CELL); x -= g[0] * d; y -= g[1] * d; z -= g[2] * d; }
    m.pos.set([x, y, z], i * 3);
    grad(f, x, y, z, CELL * 0.8, g);
    N.set(g, i * 3);
  }
  const [ix] = MeshoptSimplifier.simplifyWithAttributes(m.idx, m.pos, 3, N, 3, [0.35, 0.35, 0.35], null, target * 3, 0.02, []);
  const map = new Int32Array(n).fill(-1), P = [], Q = [], A = [];
  const idx = Array.from(ix, (i) => {
    if (map[i] >= 0) return map[i];
    const [x, y, z] = m.pos.subarray(i * 3, i * 3 + 3), nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
    let close = 0, wide = 0;
    for (const [e, k] of [[0.12, 1], [0.28, 0.7], [0.5, 0.5]]) close += (k * clamp(e - f(x + nx * e, y + ny * e, z + nz * e) / 0.85, 0, e)) / e;
    const s = nz >= 0 ? 1 : -1, q = -1 / (s + nz), b = nx * ny * q;
    for (let k = 0; k < 16; k++) {
      const a = k * 2.39996, c = 1 - (k + 0.5) / 18, r = sqrt(1 - c * c), ta = cos(a) * r, tb = sin(a) * r;
      const dx = (1 + s * nx * nx * q) * ta + b * tb + nx * c, dy = s * b * ta + (s + ny * ny * q) * tb + ny * c, dz = -s * nx * ta - ny * tb + nz * c;
      let t = 0.18, o = 1;
      for (let j = 0; j < 9 && t < 5; j++) { const d = f(x + dx * t, y + dy * t, z + dz * t); o = min(o, clamp(0.5 + (4 * d) / t)); t += max(0.16, d); }
      wide += 1 - o;
    }
    const e = 0.16, l = hypot(ny, nz) > 0.3 ? [0, nz, -ny] : [-ny, nx, 0], ll = hypot(...l), t1 = l.map((c) => c / ll), t2 = [ny * t1[2] - nz * t1[1], nz * t1[0] - nx * t1[2], nx * t1[1] - ny * t1[0]];
    let bend = 0;
    for (const t of [t1, t2]) for (const k of [-1, 1]) bend += f(x + t[0] * e * k, y + t[1] * e * k, z + t[2] * e * k);
    P.push(x, y, z); Q.push(nx, ny, nz); A.push(clamp(1 - close / 2.2) * clamp(1 - (wide / 16) * 0.95), clamp(0.5 + (bend / (4 * e)) * 2.2));
    return (map[i] = P.length / 3 - 1);
  });
  return { P, Q, A, idx };
}

await MeshoptSimplifier.ready;
const t0 = Date.now();
const m = dress(fist, mesh(fist, [-4, -4.9, -15], [5.6, 5.1, 4.8], CELL), TRIS), n = m.P.length / 3;
if (n > 65535) throw new Error('too many points for 16-bit indices');

// the same shape as a coarse volume of distances: the fire is wrapped around it (engine/fire.ts)
const BOX = { lo: [-5.6, -6.2, -9.2], hi: [6.8, 6.4, 5.8] }, DIM = [32, 32, 38], FAR = 5.2, volume = new Uint8Array(DIM[0] * DIM[1] * DIM[2]);
for (let k = 0, o = 0; k < DIM[2]; k++) for (let j = 0; j < DIM[1]; j++) for (let i = 0; i < DIM[0]; i++) {
  const [x, y, z] = [i, j, k].map((c, a) => mix(BOX.lo[a], BOX.hi[a], c / (DIM[a] - 1)));
  volume[o++] = round(clamp(fist(x, y, z) / 0.85 / FAR * 0.5 + 0.5) * 255);
}

// header: points, indices, volume size (3); then volume box (6) and range in story units
const REACH = 4, head = new ArrayBuffer(48);
new Uint32Array(head, 0, 5).set([n, m.idx.length, ...DIM]);
new Float32Array(head, 20, 7).set([...BOX.lo, ...BOX.hi, FAR].map((c) => c / UNIT));
const pos = new Int16Array(n * 4), nor = new Int8Array(n * 4), idx = new Uint16Array(m.idx);
for (let i = 0; i < n; i++) {
  for (let c = 0; c < 3; c++) { pos[i * 4 + c] = round((m.P[i * 3 + c] / UNIT / REACH) * 32767); nor[i * 4 + c] = round(m.Q[i * 3 + c] * 127); }
  pos[i * 4 + 3] = round(m.A[i * 2] * 32767);
  nor[i * 4 + 3] = round((m.A[i * 2 + 1] * 2 - 1) * 127);
}
const file = Buffer.concat([head, pos.buffer, nor.buffer, idx.buffer, new ArrayBuffer((4 - (idx.byteLength % 4)) % 4), volume.buffer].map((b) => Buffer.from(b)));
writeFileSync(OUT, file);
console.log(`${n} points, ${m.idx.length / 3} faces | volume ${DIM.join('×')} | ${(file.length / 1024).toFixed(0)} KB | ${((Date.now() - t0) / 1000).toFixed(1)} s`);
