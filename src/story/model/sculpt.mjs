// Sculpts the hooded iron figure of the story and writes it to figure.bin.
//   node src/story/model/sculpt.mjs [cell size, default 0.0085]
// The shape is a signed distance field: everything below is written by hand, there is no source model.
// Only the right half is stored; the page mirrors it. The face looks along +z, the chin sits near y = -1.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

const CELL = Number(process.argv[2]) || 0.0085;
const OUT = process.argv[3] || join(dirname(fileURLToPath(import.meta.url)), 'figure.bin');
const TRIS = { iron: 44000, cloth: 15000 };

const { abs, min, max, sqrt, hypot, exp, sin, cos, atan2, pow, floor } = Math;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const bell = (x, w) => exp(-(x * x) / (w * w));

/** Smooth profile through [y, value] points, tabulated */
function profile(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0]), n = p.length, N = 2048, lo = p[0][0], hi = p[n - 1][0], table = new Float32Array(N + 1);
  const m = p.map((_, i) => { if (!i || i === n - 1) return 0; const l = (p[i][1] - p[i - 1][1]) / (p[i][0] - p[i - 1][0]), r = (p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]); return l * r <= 0 ? 0 : (2 * l * r) / (l + r); });
  m[0] = (p[1][1] - p[0][1]) / (p[1][0] - p[0][0]); m[n - 1] = (p[n - 1][1] - p[n - 2][1]) / (p[n - 1][0] - p[n - 2][0]);
  for (let k = 0, i = 0; k <= N; k++) { const x = lo + ((hi - lo) * k) / N; while (i < n - 2 && x > p[i + 1][0]) i++; const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, t2 = t * t, t3 = t2 * t; table[k] = (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * h * m[i + 1]; }
  return (x) => { const f = clamp((x - lo) / (hi - lo)) * N, i = min(N - 1, floor(f)); return table[i] + (table[i + 1] - table[i]) * (f - i); };
}
/** Catmull-Rom through 2D points */
function spline(pts, per = 8) {
  const out = [], P = (i) => pts[clamp(i, 0, pts.length - 1)];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < per; k++) { const t = k / per, [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)]; out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3))); }
  return [...out, pts.at(-1)];
}
/** Signed distance to an open curve; positive on its left when walking along it */
function curve(pts, per) {
  const c = per === 0 ? pts : spline(pts, per);
  return (x, y) => { let best = 1e9, sign = 1; for (let i = 0; i < c.length - 1; i++) { const [ax, ay] = c[i], ex = c[i + 1][0] - ax, ey = c[i + 1][1] - ay, px = x - ax, py = y - ay, t = clamp((px * ex + py * ey) / (ex * ex + ey * ey)), d = hypot(px - ex * t, py - ey * t); if (d < best - 1e-7) { best = d; sign = ex * py - ey * px >= 0 ? 1 : -1; } } return best * sign; };
}
/** Signed distance to a closed polygon, negative inside */
function poly(c) {
  return (x, y) => { let d = 1e9, s = 1; for (let i = 0, j = c.length - 1; i < c.length; j = i++) { const ex = c[j][0] - c[i][0], ey = c[j][1] - c[i][1], wx = x - c[i][0], wy = y - c[i][1], t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey)); d = min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2); const a = y >= c[i][1], b = y < c[j][1], k = ex * wy > ey * wx; if ((a && b && k) || (!a && !b && !k)) s = -s; } return s * sqrt(d); };
}
const box = (x, y, w, h) => { const a = abs(x) - w, b = abs(y) - h; return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0); };

/** An upright body whose cross-section is a rounded box: half width w, front zf, back zb */
function trunk(ax, z, w, zf, zb, n) {
  const c = (zf + zb) / 2, D = (zf - zb) / 2, a = ax / w, b = abs(z - c) / D, an = pow(a, n - 1), bn = pow(b, n - 1), r = pow(an * a + bn * b, 1 / n);
  if (r < 1e-3) return -min(w, D);
  const k = pow(r, 1 - n);
  return (r - 1) / hypot((k * an) / w, (k * bn) / D);
}

/* ------------------------------ the mask ------------------------------ */
const faceW = profile([[1.3, 0.04], [1.15, 0.36], [0.95, 0.56], [0.65, 0.71], [0.35, 0.765], [0.05, 0.775], [-0.3, 0.745], [-0.58, 0.655], [-0.72, 0.53], [-0.88, 0.37], [-1.0, 0.27], [-1.08, 0.2]]);
const faceF = profile([[1.3, 0.1], [1.1, 0.4], [0.9, 0.55], [0.65, 0.645], [0.4, 0.665], [0.1, 0.665], [-0.15, 0.69], [-0.4, 0.715], [-0.62, 0.715], [-0.85, 0.7], [-0.98, 0.64], [-1.08, 0.55]]);
const brow = curve([[0.1, -0.2], [0.082, 0.02], [0.088, 0.2], [0.13, 0.34], [0.24, 0.47], [0.4, 0.585], [0.6, 0.70], [0.86, 0.80]]);
const eye = poly([[0.15, 0.268], [0.215, 0.318], [0.33, 0.366], [0.555, 0.452], [0.578, 0.43], [0.56, 0.375], [0.475, 0.292], [0.36, 0.248], [0.235, 0.236]]);
const cheek = curve([[0.80, 0.32], [0.66, 0.2], [0.545, 0.03], [0.475, -0.18], [0.415, -0.4], [0.385, -0.6], [0.335, -0.82], [0.25, -1.06]]);
const fold = curve([[0.15, 0.02], [0.215, -0.12], [0.285, -0.27], [0.315, -0.4], [0.33, -0.5]]);
const frown = curve([[-0.1, -0.588], [0, -0.588], [0.13, -0.6], [0.235, -0.68], [0.295, -0.82], [0.32, -1.0], [0.33, -1.15]]);
const chin = poly(spline([[0, -0.668], [0.095, -0.672], [0.15, -0.735], [0.185, -0.86], [0.205, -0.975], [0.15, -1.0], [0, -1.008], [-0.15, -1.0], [-0.205, -0.975], [-0.185, -0.86], [-0.15, -0.735], [-0.095, -0.672], [0, -0.668]], 6).slice(0, -1));
const vent = poly(spline([[0.60, 0.145], [0.70, 0.12], [0.83, 0.0], [0.90, -0.17], [0.89, -0.33], [0.80, -0.43], [0.725, -0.33], [0.68, -0.15], [0.60, 0.145]], 6).slice(0, -1));
const RIVETS = [[0.592, 0.035], [0.522, -0.165], [0.466, -0.36], [0.437, -0.55], [0.388, -0.76]];

function iron(x, y, z) {
  const ax = abs(x), w = faceW(y), zf = faceF(y), base = max(trunk(ax, z, w, zf, -0.8, 2.35), -(y + 1.075), y - 1.25);
  let d = 1;
  if (base < 0.42) {
    let h = 0;
    const front = step(-0.05, 0.25, z);
    // forehead shield, then the heavy brow under it
    const b = brow(ax, y);
    h += (0.04 * step(-0.012, 0.012, b) - 0.022 * bell(b + 0.012, 0.016)) * step(-0.13, 0.06, y);
    const reach = step(0.12, 0.3, y) * (1 - 0.35 * step(0.45, 0.75, ax));
    h += 0.092 * reach * pow(clamp(1 - ((b + 0.088) / 0.078) ** 2), 0.55);
    h -= 0.02 * reach * bell(b + 0.182, 0.014);
    // eyes, sunk under it and slanting inwards
    const e = eye(ax, y);
    h -= 0.085 * step(0.13, 0.01, e) * step(0.6, 0.4, y - ax * 0.24);
    h += 0.02 * bell(e - 0.02, 0.013);
    // the nose is a plain wedge
    const nl = clamp((0.36 - y) / 0.49), nw = mix(0.055, 0.2, pow(nl, 0.9)), nh = 0.27 * pow(nl, 0.9) * step(-0.215, -0.15, y + ax * 0.12);
    h += y < 0.36 ? nh * clamp((nw - ax) / (nw - 0.014)) : 0;
    h -= 0.012 * bell(ax - nw - 0.012, 0.012) * step(0.3, 0.1, y) * step(-0.2, -0.1, y);
    // cheeks: front plate, riveted strap, jaw plate
    const c = -cheek(ax, y), under = step(0.36, 0.2, y - (ax - 0.6) * 0.5);
    h += under * (0.05 * step(-0.012, 0.012, c) - 0.03 * bell(c + 0.112, 0.012) + 0.016 * step(-0.105, -0.13, c));
    h += under * 0.035 * bell(c - 0.045, 0.05) * step(0.2, -0.1, y);
    const f = fold(ax, y);
    h -= 0.03 * bell(f, 0.016) * step(0.03, -0.05, y) * step(-0.52, -0.44, y);
    h += 0.03 * step(0, 0.11, -f) * step(0.11, 0.2, 0.31 - (-f)) * step(-0.05, -0.2, y) * step(-0.55, -0.4, y) * 0.6;
    for (const [rx, ry] of RIVETS) { const q = hypot(ax - rx, y - ry); if (q < 0.06) h += 1.05 * sqrt(max(0, 0.031 ** 2 - q * q)) - 0.012 * bell(q - 0.037, 0.007); }
    // mouth frame and chin
    const m = box(ax, y + 0.455, 0.215, 0.058) - 0.018;
    h += 0.034 * bell(m - 0.024, 0.022);
    const fr = frown(ax, y);
    h += 0.03 * bell(fr - 0.03, 0.03) - 0.028 * step(0.004, -0.02, fr) * step(-0.56, -0.6, y);
    const ch = chin(x, y);
    h += (0.085 + 0.03 * (1 - clamp(ax / 0.2) ** 2)) * step(0.014, -0.03, ch);
    d = base - h * front;
    // side vents with slats, laid out along the curve of the face
    const u = atan2(ax / w, max(1e-3, (z + 0.07) / (zf + 0.07))) * 0.74, v = vent(u, y);
    if (v < 0.05) { const slat = abs(((u * 0.9 + y * 0.42 + 9) / 0.082) % 1 - 0.5) * 0.082; d -= 0.022 * bell(v - 0.014, 0.012); d = max(d, min(-(v), base + 0.13 - 0.105 * step(0.028, 0.014, slat))); }
    d = max(d, -(base + 0.19));
    if (z > 0.1) {
      d = max(d, -e);
      if (m < 0.02) { const bars = min(abs(ax - 0.062), abs(ax - 0.158)) - 0.0155, sill = max(abs(y + 0.455) - 0.012, ax - 0.062); d = max(d, min(-m, max(min(bars, sill), base - 0.012))); }
      const nose = hypot((ax - 0.066) / 1.7, y + 0.15 - ax * 0.12) - 0.021;
      d = max(d, -max(nose, -(z - 0.66)));
    }
  } else d = base - 0.3;
  // gorget: overlapping plates that dip to a point in front
  if (y < -0.7) {
    const lay = (y + ax * 0.52 + 0.16 * step(0.3, 0, ax) * ax) / 0.215 + 9, k = lay - floor(lay), row = 9 - floor(lay);
    const gw = 0.53 + step(-1.0, -1.95, y) * 0.62, gz = 0.36 + step(-1.0, -1.95, y) * 0.34;
    const g = trunk(ax, z, gw, gz, -0.7, 2.2) - 0.05 * (1 - k) - 0.012 * bell(k - 0.1, 0.09) + 0.02 * bell(k - 1, 0.06) - row * 0.004;
    d = min(d, max(g, y + 0.86 - 0.12 * step(0.3, 0.7, ax), -(y + 2.1), -(g + 0.13)));
  }
  return d * 0.8;
}

/* ------------------------------ the hood ------------------------------ */
const hoodW = profile([[1.95, 0.05], [1.87, 0.17], [1.72, 0.38], [1.45, 0.69], [1.15, 0.86], [0.75, 0.985], [0.25, 1.11], [-0.25, 1.24], [-0.6, 1.32], [-0.8, 1.29], [-0.98, 1.27], [-1.2, 1.4], [-1.55, 1.66], [-2.0, 1.86], [-2.5, 1.95]]);
const hoodF = profile([[1.93, -0.02], [1.8, 0.24], [1.55, 0.5], [1.25, 0.7], [0.95, 0.82], [0.5, 0.86], [0, 0.82], [-0.5, 0.74], [-0.9, 0.66], [-1.3, 0.68], [-1.8, 0.82], [-2.5, 0.92]]);
const hoodB = profile([[1.93, -0.2], [1.75, -0.6], [1.4, -0.93], [0.9, -1.13], [0.3, -1.2], [-0.4, -1.12], [-0.9, -0.98], [-1.4, -1.02], [-2.5, -1.3]]);
const mouth = [[0, 1.04], [0.15, 0.985], [0.33, 0.86], [0.49, 0.70], [0.63, 0.48], [0.73, 0.22], [0.80, -0.08], [0.835, -0.4], [0.825, -0.75], [0.76, -1.06], [0.62, -1.36], [0.42, -1.62], [0.2, -1.79], [0, -1.86]];
const opening = poly([...spline(mouth, 7), ...spline(mouth, 7).slice(1, -1).reverse().map(([a, b]) => [-a, b])]);

function cloth(x, y, z) {
  const ax = abs(x), w = hoodW(y), zf = hoodF(y), zb = hoodB(y);
  let d = max(trunk(ax, z, w, zf, zb, 2.12), y - 1.885);
  if (abs(d) > 0.3) return (abs(d) - 0.2) * 0.8;
  const th = atan2(ax, z - (zf + zb) / 2), o = opening(ax, y), low = step(-0.75, -1.35, y), side = step(0.5, 1.2, th);
  // a spine from the peak, long folds down the sides, and a drape over the shoulders
  let h = 0.035 * bell(ax, 0.05) * step(0.95, 1.35, y);
  h += 0.022 * sin(th * 5.2 + y * 1.9 + sin(y * 2.3) * 0.7) * side * step(1.5, 0.7, y) + 0.012 * sin(th * 11 - y * 2.6) * side * step(1.2, 0.2, y);
  h += low * (0.05 * sin(th * 7.5 + sin(y * 2.1) * 0.9 + 0.6) + 0.02 * sin(th * 17 + y * 1.4));
  h += 0.035 * bell(y + 0.70 + 0.1 * cos(th * 2), 0.07) * side - 0.045 * bell(y + 0.86 + 0.12 * cos(th * 2), 0.06) * step(0.4, 1, th);
  h += 0.02 * bell(o - 0.17 - 0.03 * sin(y * 3), 0.05) - 0.012 * bell(o - 0.085, 0.025);
  d -= h;
  const inFront = z > (zf + zb) / 2 - 0.1;
  let s = abs(d + 0.024) - 0.028;
  if (inFront) { s = max(s, -o); s = smin(s, hypot(o, d + 0.012) - 0.043, 0.03); }
  // the mantle ends in a rolled, wavy hem that lies over the cape
  const hem = y + 2.36 - 0.07 * sin(th * 7.5 + 2.2);
  s = smin(max(s, -hem), hypot(hem, d + 0.012) - 0.036, 0.03);
  return s * 0.8;
}

/* ------------------------------ surface nets ------------------------------ */
function mesh(sdf, lo, hi, h) {
  const nx = Math.ceil((hi[0] + h / 2) / h) + 2, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  // node 0 sits at x = -h/2, so the first column of cells is centred on the mirror plane
  const X = (i) => (i - 0.5) * h, Y = (j) => lo[1] + j * h, Z = (k) => lo[2] + k * h, at = (i, j, k) => (i * ny + j) * nz + k;
  const v = new Float32Array(nx * ny * nz).fill(1), B = 6, reach = B * h * 1.9;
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
    pos.push(i === 0 ? 0 : X(i + sx / n), Y(j + sy / n), Z(k + sz / n));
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
function dress(f, m, target, both) {
  const n = m.pos.length / 3, g = [0, 0, 0], N = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    let [x, y, z] = m.pos.subarray(i * 3, i * 3 + 3);
    const mid = x === 0;
    for (let k = 0; k < 2; k++) { const s = grad(f, x, y, z, CELL * 0.5, g), d = clamp(f(x, y, z) / max(s, 0.3), -CELL, CELL); x -= g[0] * d; y -= g[1] * d; z -= g[2] * d; }
    if (mid) x = 0;
    m.pos.set([x, y, z], i * 3);
    grad(f, x, y, z, CELL * 0.7, g);
    if (mid) { g[0] = 0; const l = hypot(g[1], g[2]) || 1; g[1] /= l; g[2] /= l; }
    N.set(g, i * 3);
  }
  const w = [0.35, 0.35, 0.35];
  const [ix] = MeshoptSimplifier.simplifyWithAttributes(m.idx, m.pos, 3, N, 3, w, null, target * 3, 0.02, ['LockBorder']);
  const map = new Int32Array(n).fill(-1), P = [], Q = [], A = [];
  const T = [0, 0, 0], idx = Array.from(ix, (i) => {
    if (map[i] >= 0) return map[i];
    const [x, y, z] = m.pos.subarray(i * 3, i * 3 + 3), nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
    let near = 0, wide = 0;
    for (const [e, k] of [[0.02, 1], [0.045, 0.7], [0.08, 0.5]]) near += (k * clamp(e - f(x + nx * e, y + ny * e, z + nz * e) / 0.8, 0, e)) / e;
    // wide shadow from both parts, on a small cone of directions
    for (let k = 0; k < 14; k++) { const a = k * 2.39996, c = 1 - (k + 0.5) / 16, r = sqrt(1 - c * c); T[0] = cos(a) * r; T[1] = sin(a) * r; T[2] = c; const s = nz >= 0 ? 1 : -1, q = -1 / (s + nz), b = nx * ny * q; const dx = (1 + s * nx * nx * q) * T[0] + b * T[1] + nx * T[2], dy = s * b * T[0] + (s + ny * ny * q) * T[1] + ny * T[2], dz = -s * nx * T[0] - ny * T[1] + nz * T[2]; let t = 0.03, o = 1; for (let j = 0; j < 9 && t < 1.1; j++) { const d = both(x + dx * t, y + dy * t, z + dz * t); o = min(o, clamp(0.5 + (4 * d) / t)); t += max(0.03, d); } wide += 1 - o; }
    const e = 0.022, l = hypot(ny, nz) > 0.3 ? [0, nz, -ny] : [-ny, nx, 0], ll = hypot(...l), t1 = l.map((q) => q / ll), t2 = [ny * t1[2] - nz * t1[1], nz * t1[0] - nx * t1[2], nx * t1[1] - ny * t1[0]];
    let bend = 0;
    for (const t of [t1, t2]) for (const s of [-1, 1]) bend += f(x + t[0] * e * s, y + t[1] * e * s, z + t[2] * e * s);
    P.push(x, y, z); Q.push(nx, ny, nz); A.push(clamp(1 - near / 2.2) * clamp(1 - (wide / 14) * 0.95), clamp(0.5 + (bend / (4 * e)) * 1.6));
    return (map[i] = P.length / 3 - 1);
  });
  return { P, Q, A, idx };
}

await MeshoptSimplifier.ready;
const t0 = Date.now(), solid = (x, y, z) => min(iron(x, y, z), cloth(x, y, z));
const parts = [
  dress(iron, mesh(iron, [0, -2.15, -0.75], [1.3, 1.2, 1.12], CELL), TRIS.iron, solid),
  dress(cloth, mesh(cloth, [0, -2.55, -1.45], [2.05, 2.0, 1.1], CELL * 1.6), TRIS.cloth, solid),
];
const SCALE = 32767 / 2.6, head = new Uint32Array(1 + parts.length * 2), chunks = [Buffer.from(head.buffer)];
head[0] = parts.length;
parts.forEach((p, k) => {
  const n = p.P.length / 3, pos = new Int16Array(n * 4), nor = new Int8Array(n * 4), idx = n < 65536 ? new Uint16Array(p.idx) : null;
  if (!idx) throw new Error('too many points for 16-bit indices');
  for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) { pos[i * 4 + c] = Math.round(p.P[i * 3 + c] * SCALE); nor[i * 4 + c] = Math.round(p.Q[i * 3 + c] * 127); } pos[i * 4 + 3] = Math.round(p.A[i * 2] * 32767); nor[i * 4 + 3] = Math.round((p.A[i * 2 + 1] * 2 - 1) * 127); }
  head[1 + k * 2] = n; head[2 + k * 2] = idx.length;
  chunks.push(Buffer.from(pos.buffer), Buffer.from(nor.buffer), Buffer.from(idx.buffer), Buffer.alloc((4 - (idx.byteLength % 4)) % 4));
});
const file = Buffer.concat(chunks);
writeFileSync(OUT, file);
console.log(parts.map((p) => `${p.P.length / 3} points, ${p.idx.length / 3} faces`).join(' | '), `| ${(file.length / 1024).toFixed(0)} KB | ${((Date.now() - t0) / 1000).toFixed(1)} s`);
