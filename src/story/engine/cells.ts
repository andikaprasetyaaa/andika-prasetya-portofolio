import * as THREE from 'three';
import { clamp } from '../../lib/math';

/* Cutting things into the pieces they break into. */

export type P2 = [number, number];

/** What is left of a convex outline where a·x + b·y stays below c */
function clip(poly: P2[], a: number, b: number, c: number) {
  const out: P2[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], f = a * p[0] + b * p[1] - c, g = a * q[0] + b * q[1] - c;
    if (f <= 0) out.push(p);
    if (f < 0 !== g < 0) { const t = f / (f - g); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  return out;
}

/** The convex cell around every site, cut to a convex outline */
export function voronoi(sites: P2[], outline: P2[]) {
  return sites.map((c) => {
    let poly = outline;
    const others = sites.filter((o) => o !== c).map((o) => ({ o, d: Math.hypot(o[0] - c[0], o[1] - c[1]) })).sort((a, b) => a.d - b.d);
    for (const { o, d } of others) {
      if (d / 2 > Math.max(...poly.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])))) break;
      const nx = (o[0] - c[0]) / d, ny = (o[1] - c[1]) / d;
      poly = clip(poly, nx, ny, nx * (c[0] + o[0]) / 2 + ny * (c[1] + o[1]) / 2);
      if (poly.length < 3) break;
    }
    return { c, poly };
  }).filter((k) => k.poly.length > 2);
}

/** The same on a ball. Seen from its centre, the borders are straight lines on the plane that touches the ball at the site. */
export function voronoiBall(sites: THREE.Vector3[]) {
  const u = new THREE.Vector3(), v = new THREE.Vector3();
  return sites.map((c) => {
    u.set(-c.y, c.x, 0);
    if (u.lengthSq() < 0.01) u.set(0, -c.z, c.y);
    v.crossVectors(c, u.normalize());
    let poly: P2[] = [[-4, -4], [4, -4], [4, 4], [-4, 4]];
    const others = sites.filter((o) => o !== c).map((o) => ({ o, d: c.dot(o) })).sort((a, b) => b.d - a.d);
    for (const { o, d } of others) {
      if (Math.acos(clamp(d, -1, 1)) / 2 > Math.atan(Math.max(...poly.map((p) => Math.hypot(p[0], p[1]))))) break;
      poly = clip(poly, u.dot(o), v.dot(o), 1 - d);
      if (poly.length < 3) break;
    }
    return poly.map(([x, y]) => c.clone().addScaledVector(u, x).addScaledVector(v, y).normalize());
  }).filter((k) => k.length > 2);
}
