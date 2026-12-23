import * as THREE from 'three';
import { clamp, damp, mulberry32, smoothstep } from '../../lib/math';
import type { Job } from '../content';
import { voronoi, type P2 } from './cells';
import { buildEmblem } from './emblems';
import { BLAZE, blockNoise } from './fire';
import { FOG, U, surface } from './kit';
import { GLSL_NOISE, fbm3 } from './noise';
import { DOORS, soil } from './path';

/* The doors of the jobs. Each one stands until the fist lands, then flies apart and leaves the job in the open doorway.
   Every fragment follows a path that is worked out beforehand and depends only on the seconds since the blow,
   so a door can also fly back together when the visitor scrolls up. */

type V3 = THREE.Vector3;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Half width of the opening, its height, and where the slab starts and ends */
const IN = 1.4, TOP = 4.08, SILL = -0.4, BOW = TOP - IN, FRONT = -0.04, BACK = -0.22;
const TURN = -0.16, G = 12.5;
/** Where the knuckles land, in the door's own space */
const HIT = V(0, 2.02, FRONT);
/** For this long the blow only presses and the door cracks; then it gives way */
export const HOLD = 0.08;
/** Which way the pieces are driven, and how hard */
const BLOW = [{ way: V(0.5, -0.06, -0.86), power: 1 }, { way: V(0.3, -0.42, -0.86), power: 1.08 }, { way: V(0.42, 0.1, -0.9), power: 1.32 }];

/* ------------------------------ cutting ------------------------------ */

const SLAB = 0, FRAME = 1, STRIP = 2, CHIP = 3;
interface Piece { c: V3; kind: number; size: number; /** too deep in the ground to be thrown */ stays: boolean; /** sides it can come to rest on */ sides: V3[]; }
interface Cut { geometry: THREE.BufferGeometry; pieces: Piece[]; }

let cuts: Cut | null = null;
/** One door, already in pieces. At rest they fit together without a visible seam. */
function cut(high: boolean): Cut {
  if (cuts) return cuts;
  const r = mulberry32(711), pieces: Piece[] = [], pos: number[] = [], nor: number[] = [], cen: number[] = [], tag: number[] = [];
  let C = V();
  const add = (piece: Piece) => { C = piece.c; pieces.push(piece); };
  const vert = (p: V3, n: V3, kind: number, edge: number, inside: number) => { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); cen.push(C.x, C.y, C.z); tag.push(pieces.length - 1, kind, edge, inside); };
  const ab = V(), ac = V(), face = V();
  /** A triangle that is turned to look along `out` */
  const tri = (a: V3, b: V3, c: V3, out: V3, kind: number, e: [number, number, number], inside: number, n?: [V3, V3, V3]) => {
    face.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
    if (face.lengthSq() < 1e-12) return;
    const flip = face.dot(out) < 0;
    face.normalize().multiplyScalar(flip ? -1 : 1);
    const flat = face.clone(), N = n ?? [flat, flat, flat];
    vert(a, N[0], kind, e[0], inside);
    if (flip) { vert(c, N[2], kind, e[2], inside); vert(b, N[1], kind, e[1], inside); } else { vert(b, N[1], kind, e[1], inside); vert(c, N[2], kind, e[2], inside); }
  };

  // the two leaves: small cells where the fist lands, large ones at the rim
  const rim = (x: number, y: number) => Math.min(y > BOW ? IN - Math.hypot(x, y - BOW) : IN - Math.abs(x), y - SILL);
  const wobble = ([x, y]: P2): P2 => { const k = 0.15 * smoothstep(0, 0.16, rim(x, y)); return [x + (fbm3(x * 4.3, y * 4.3, 3) - 0.47) * k, y + (fbm3(x * 4.3, y * 4.3, 19) - 0.47) * k]; };
  const sites: P2[] = [], ring = (n: number, a: number, b: number) => { for (let i = 0; i < n; i++) { const an = r() * 6.2832, R = Math.sqrt(a * a + r() * (b * b - a * a)), x = Math.cos(an) * R, y = HIT.y + Math.sin(an) * R; if (rim(x, y) > 0.03) sites.push([x, y]); } };
  ring(high ? 30 : 18, 0, 0.7);
  ring(high ? 44 : 26, 0.7, 1.6);
  ring(high ? 60 : 34, 1.6, 2.9);
  const step = high ? 0.11 : 0.2, FZ = V(0, 0, 1), BZ = V(0, 0, -1);
  for (const { poly } of voronoi(sites, [[-IN, SILL], [IN, SILL], ...Array.from({ length: 25 }, (_, i): P2 => [Math.cos((i / 24) * Math.PI) * IN, BOW + Math.sin((i / 24) * Math.PI) * IN])])) {
    const P: P2[] = [];
    poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / step)); for (let j = 0; j < n; j++) P.push(wobble([p[0] + ((q[0] - p[0]) * j) / n, p[1] + ((q[1] - p[1]) * j) / n])); });
    const x = P.reduce((a, p) => a + p[0], 0) / P.length, y = P.reduce((a, p) => a + p[1], 0) / P.length, z = (FRONT + BACK) / 2, size = Math.max(...P.map((p) => Math.hypot(p[0] - x, p[1] - y)));
    add({ c: V(x, y, z), kind: SLAB, size, stays: false, sides: [FZ] });
    // the break is rough: it bulges in the middle and has lost some stone at the back
    const back = P.map((p): P2 => { const k = r() * 0.24; return [p[0] + (x - p[0]) * k, p[1] + (y - p[1]) * k]; }), belly = P.map((p): P2 => { const k = 1 + (r() - 0.35) * 0.12; return [x + (p[0] - x) * k, y + (p[1] - y) * k]; });
    P.forEach((p, i) => {
      const j = (i + 1) % P.length, q = P[j], len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (q[1] - p[1]) / len, ny = -(q[0] - p[0]) / len, reach = Math.abs((x - p[0]) * nx + (y - p[1]) * ny), out = V(nx, ny, 0);
      const f = [V(p[0], p[1], FRONT), V(q[0], q[1], FRONT)], m = [V(belly[i][0], belly[i][1], z), V(belly[j][0], belly[j][1], z)], b = [V(back[i][0], back[i][1], BACK), V(back[j][0], back[j][1], BACK)];
      tri(V(x, y, FRONT), f[0], f[1], FZ, SLAB, [reach, 0, 0], 0);
      tri(V(x, y, BACK), b[0], b[1], BZ, SLAB, [reach, 0, 0], 1);
      tri(f[0], m[0], m[1], out, SLAB, [0, 0.1, 0.1], 1); tri(f[0], m[1], f[1], out, SLAB, [0, 0.1, 0], 1);
      tri(m[0], b[0], b[1], out, SLAB, [0.1, 0, 0], 1); tri(m[0], b[1], m[1], out, SLAB, [0.1, 0, 0.1], 1);
    });
  }

  // the frame: one bar bent into an arch, broken across
  const LEG = BOW - SILL, MID = 1.51, LONG = LEG * 2 + Math.PI * MID;
  const ray = (l: number) => { if (l < LEG) return V(-1); if (l > LONG - LEG) return V(1); const a = Math.PI - (l - LEG) / MID; return V(Math.cos(a), Math.sin(a)); };
  const onArch = (l: number, rho: number, z: number) => { const d = ray(l).multiplyScalar(rho); return l < LEG ? V(d.x, SILL + l, z) : l > LONG - LEG ? V(d.x, SILL + LONG - l, z) : V(d.x, BOW + d.y, z); };
  const b = 0.04, r0 = 1.365, r1 = 1.655, z0 = -0.335, z1 = 0.195;
  const bar: P2[] = [[r0 + b, z0], [r1 - b, z0], [r1, z0 + b], [r1, z1 - b], [r1 - b, z1], [r0 + b, z1], [r0, z1 - b], [r0, z0 + b]];
  const ends = [0];
  while (ends[ends.length - 1] < LONG - 0.75) ends.push(ends[ends.length - 1] + 0.34 + r() * 0.34);
  ends.push(LONG);
  const jag = ends.map((_, k) => bar.map(() => (k && k < ends.length - 1 ? (r() - 0.5) * 0.24 : 0)));
  for (let k = 0; k < ends.length - 1; k++) {
    const la = ends[k], lb = ends[k + 1], mid = (la + lb) / 2, n = Math.max(2, Math.round((lb - la) / (high ? 0.13 : 0.24))), L = (i: number, j: number) => la + jag[k][i] + ((lb + jag[k + 1][i] - la - jag[k][i]) * j) / n;
    const far = (l: number) => Math.min(k ? l - la : 9, k < ends.length - 2 ? lb - l : 9), way = V().subVectors(onArch(mid + 0.01, MID, 0), onArch(mid - 0.01, MID, 0)).normalize();
    add({ c: onArch(mid, MID, -0.07), kind: FRAME, size: (lb - la) / 2, stays: lb < 1.35 || la > LONG - 1, sides: [FZ, ray(mid)] });
    bar.forEach((p, i) => {
      const h = (i + 1) % bar.length, q = bar[h], len = Math.hypot(q[0] - p[0], q[1] - p[1]), nr = (q[1] - p[1]) / len, nz = -(q[0] - p[0]) / len;
      for (let j = 0; j < n; j++) {
        const l = [L(i, j), L(i, j + 1), L(h, j + 1), L(h, j)], w = [onArch(l[0], ...p), onArch(l[1], ...p), onArch(l[2], ...q), onArch(l[3], ...q)], N = l.map((x) => ray(x).multiplyScalar(nr).setZ(nz)), e = l.map((x) => Math.max(0, Math.min(0.5, far(x))));
        tri(w[0], w[1], w[2], N[0], FRAME, [e[0], e[1], e[2]], 0, [N[0], N[1], N[2]]);
        tri(w[0], w[2], w[3], N[0], FRAME, [e[0], e[2], e[3]], 0, [N[0], N[2], N[3]]);
      }
    });
    for (const [end, dir] of [[k, -1], [k + 1, 1]]) {
      if (!end || end === ends.length - 1) continue;
      const rimAt = bar.map((p, i) => onArch(ends[end] + jag[end][i], ...p)), heart = onArch(ends[end] + dir * r() * 0.05, MID, -0.07), out = way.clone().multiplyScalar(dir);
      rimAt.forEach((p, i) => tri(heart, p, rimAt[(i + 1) % rimAt.length], out, FRAME, [0.14, 0, 0], 1));
    }
    // the strip of light in the edge breaks with it
    const tube = (l: number, a: number) => onArch(l, 1.38 + Math.cos(a) * 0.026, 0.2 + Math.sin(a) * 0.026);
    for (let j = 0; j < n; j++) for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832, c = ((i + 1) / 6) * 6.2832, x = L(6, j), y = L(6, j + 1), out = ray(x).multiplyScalar(Math.cos((a + c) / 2)).setZ(Math.sin((a + c) / 2)); tri(tube(x, a), tube(y, a), tube(y, c), out, STRIP, [0, 0, 0], 0); tri(tube(x, a), tube(y, c), tube(x, c), out, STRIP, [0, 0, 0], 0); }
  }

  // chips, hidden inside the slab until it breaks
  const chip = new THREE.OctahedronGeometry(1, 0), cp = chip.getAttribute('position');
  for (let i = 0; i < (high ? 150 : 60); i++) {
    const an = r() * 6.2832, R = Math.sqrt(r()) * 1.25, s = 0.018 + r() ** 3 * 0.055, k = [s * (0.6 + r() * 0.7), s * (0.6 + r() * 0.7), s * (0.5 + r() * 0.5)];
    add({ c: V(Math.cos(an) * R, HIT.y + Math.sin(an) * R, (FRONT + BACK) / 2), kind: CHIP, size: s, stays: false, sides: [] });
    for (let j = 0; j < cp.count; j += 3) { const p = [0, 1, 2].map((o) => V(cp.getX(j + o) * k[0], cp.getY(j + o) * k[1], cp.getZ(j + o) * k[2])), out = p[0].clone().add(p[1]).add(p[2]); p.forEach((q) => q.add(C)); tri(p[0], p[1], p[2], out, CHIP, [0, 0, 0], 1); }
  }
  chip.dispose();
  const g = new THREE.BufferGeometry(), put = (name: string, a: number[], n: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
  put('position', pos, 3); put('normal', nor, 3); put('aC', cen, 3); put('aP', tag, 4);
  cuts = { geometry: g, pieces };
  return cuts;
}

/* ------------------------------ flying ------------------------------ */

interface Flight { rest: V3; from: V3; v: V3; drag: number; lag: number; axis: V3; spin: number; hot: number; /** first touch of the ground */ t1: number; p1: V3; v1: V3; q1: THREE.Quaternion; /** and where it stays */ t2: number; q2: THREE.Quaternion; }
/** Thrown with speed v, slowed by the air, pulled down */
const glide = (out: V3, p: V3, v: V3, k: number, t: number) => { const e = (1 - Math.exp(-k * t)) / k; return out.set(p.x + v.x * e, p.y + (v.y + G / k) * e - (G / k) * t, p.z + v.z * e); };

function plan(pieces: Piece[], at: V3, i: number): Array<Flight | null> {
  const r = mulberry32(90 + i * 7), cos = Math.cos(TURN), sin = Math.sin(TURN), { way, power } = BLOW[i], p = V(), out = V(), n = V(), up = V();
  const floor = (x: number, z: number) => soil(at.x + x * cos + z * sin, at.z - x * sin + z * cos) - at.y;
  const land = (from: V3, v: V3, k: number, lift: number, most: number) => {
    let t = 0;
    while (t < most) { glide(p, from, v, k, t + 0.04); if (p.y - lift < floor(p.x, p.z)) break; t += 0.04; }
    for (let h = 0.02; h > 0.002; h /= 2) { glide(p, from, v, k, t + h); if (p.y - lift >= floor(p.x, p.z)) t += h; }
    return Math.min(most, Math.max(t, 0.02));
  };
  return pieces.map((k) => {
    if (k.stays) return null;
    out.subVectors(k.c, HIT).setZ(0);
    const d = out.length(), near = Math.exp(-d * 0.42), a = r() * 6.2832, v = V(), chip = k.kind === CHIP, frame = k.kind === FRAME;
    if (d < 0.12) out.set(Math.cos(a), Math.sin(a), 0); else out.divideScalar(d);
    if (chip) {
      v.set(r() - 0.5, r() - 0.3, r() - 0.5).normalize().multiplyScalar(3 + r() * 7).addScaledVector(way, (r() < 0.35 ? -0.7 : 1) * (4 + r() * 13));
      v.y += 2;
    } else if (frame) v.copy(out).multiplyScalar(2.8 + r() * 3.6).addScaledVector(way, 2 + r() * 4.5).add(p.set((r() - 0.5) * 2, 1.4 + r() * 2.4, (r() - 0.3) * 3));
    else {
      v.copy(way).multiplyScalar(4.5 + 14 * near * (0.6 + r() * 0.8)).addScaledVector(out, (2.4 + r() * 5) * (0.6 + near));
      v.y += 0.8 + r() * 3;
      // some of it comes back at the visitor
      if (r() < 0.2) v.set(out.x * (2 + r() * 4) - 0.8, 2 + out.y * 2 + r() * 3.4, 3 + r() * 6.5);
    }
    v.multiplyScalar(power);
    const drag = chip ? 1.5 : frame ? 0.35 : 0.75, lift = chip ? k.size * 0.6 : frame ? 0.15 : 0.08, spin = (r() < 0.5 ? -1 : 1) * (chip ? 8 + r() * 18 : frame ? 1.2 + r() * 4.5 : (2.5 + r() * 9) * (0.6 + 0.25 / Math.max(k.size, 0.12)));
    const from = k.c.clone().addScaledVector(way, chip || frame ? 0 : 0.14 * near), axis = V(r() - 0.5, r() - 0.5, (r() - 0.5) * 0.6).normalize(), lag = d * 0.016 + (frame ? 0.015 : 0);
    const t1 = land(from, v, drag, lift, 3.4), p1 = glide(V(), from, v, drag, t1), e = Math.exp(-drag * t1), v1 = V(v.x * e * 0.42, Math.max(0.7, Math.abs((v.y + G / drag) * e - G / drag) * 0.26), v.z * e * 0.42), t2 = land(p1, v1, drag, lift, 1.3);
    // it settles on the side that already looks up or down the most
    const q1 = new THREE.Quaternion().setFromAxisAngle(axis, spin * t1), q2 = q1.clone();
    const best = k.sides.map((s) => s.clone().applyQuaternion(q1)).sort((x, y) => Math.abs(y.y) - Math.abs(x.y))[0];
    if (best) q2.premultiply(new THREE.Quaternion().setFromUnitVectors(n.copy(best), up.set((r() - 0.5) * 0.3, Math.sign(best.y) || 1, (r() - 0.5) * 0.3).normalize()));
    return { rest: k.c, from, v, drag, lag, axis, spin, hot: clamp((frame ? 0.55 : 1.1 - d * 0.32) + (r() - 0.5) * 0.4, 0.15, 1.1), t1, p1, v1, q1, t2, q2 };
  });
}

/* ------------------------------ looks ------------------------------ */

const CLOCK = `uAge-${HOLD.toFixed(3)}`;
type Uniforms = Record<string, THREE.IUniform>;

/** Iron while it stands, glowing stone where it is broken */
function skin(u: Uniforms) {
  const m = surface({ color: 0x2a1c1d, roughness: 0.38, metalness: 0.35, grain: 0.12, scale: 1.6, rim: 0.7 }), base = m.onBeforeCompile;
  m.onBeforeCompile = (s, renderer) => {
    base.call(m, s, renderer);
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec3 aC; attribute vec4 aP; uniform sampler2D tMove; uniform float uAge; varying vec4 vT; varying float vHot; vec4 mP,mQ;
        vec3 turned(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }`)
      .replace('#include <beginnormal_vertex>', /* glsl */ `#include <beginnormal_vertex>
        vT=aP; ivec2 at=ivec2(int(aP.x+.5),0); mP=texelFetch(tMove,at,0); mQ=texelFetch(tMove,at+ivec2(0,1),0); vHot=mP.w; if(uAge>0.) objectNormal=turned(mQ,objectNormal);`)
      .replace('#include <begin_vertex>\nvObj=position;', '#include <begin_vertex>\nvObj=position; if(uAge>0.) transformed=mP.xyz+turned(mQ,position-aC);');
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', /* glsl */ `varying vec4 vT; varying float vHot; uniform float uAge,uOn,uTime; uniform vec3 uTint; ${BLAZE}
        // two leaves with two sunk panels each; below zero inside a panel
        float panel(vec2 p){ float a=abs(p.x),arch=p.y>${BOW.toFixed(2)}?length(vec2(p.x,p.y-${BOW.toFixed(2)}))-${IN.toFixed(2)}:a-${IN.toFixed(2)}; return min(max(max(.17-a,a-1.17),max(.1-p.y,p.y-1.36)),max(max(.17-a,arch+.23),1.64-p.y)); }
        float relief(vec2 p){ return smoothstep(-.05,.012,panel(p))+.8*smoothstep(.014,.04,abs(p.x))-.45*smoothstep(-.12,-.2,panel(p)); }
        void main() {`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        bool leaf=vT.y<.5&&vT.w<.5; if(vT.w>.5) diffuseColor.rgb=vec3(.075,.055,.052)*(.5+tn(vObj*9.)); else if(leaf) diffuseColor.rgb*=.8*smoothstep(.0,.03,abs(vObj.x))*mix(.62,1.,smoothstep(-.03,.01,panel(vObj.xy)));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif(vT.w>.5) roughnessFactor=.95;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        if(leaf){ vec2 e=vec2(.012,0.); float h=relief(vObj.xy); vec2 g=vec2(relief(vObj.xy+e)-h,relief(vObj.xy+e.yx)-h)/e.x; normal=normalize(normal-(viewMatrix*vec4(g*.045,0.,0.)).xyz); }`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        { float cool=max(${CLOCK},0.),live=uAge<0.?1.:exp(-uAge*2.8); vec2 p=vObj.xy;
          if(leaf){ float n=fb3(vec3(p*vec2(1.1,.7)+vec2(0.,-uTime*.16),uTime*.1)),r=length((p-vec2(0.,2.05))*vec2(1.,.72));
            // light presses through the gaps from the other side
            vec3 c=uTint*(.01+.05*uOn)*exp(-r*r*.8)*(.4+n)+uTint*.6*uOn*pow(smoothstep(1.5,-.4,p.y),2.)*(.25+n)+uTint*.5*uOn*smoothstep(.75,1.4,abs(p.x))*(.4+n);
            c+=uTint*(.5+3.4*uOn)*smoothstep(.016,.004,abs(p.x))*(.6+.6*n)+uTint*(.08+.5*uOn)*exp(-abs(p.x)*15.)*(.3+n)+uTint*(.05+.42*uOn)*smoothstep(.035,.0,abs(panel(p)+.02))*(.3+n); totalEmissiveRadiance+=c*live; }
          if(vT.y>1.5&&vT.y<2.5){ float beat=uAge<0.?1.:(.2+.8*step(.45,h13(vec3(floor(uTime*21.),vT.x,2.))))*exp(-cool*1.5); totalEmissiveRadiance+=uTint*(.7+3.6*uOn)*beat; }
          else if(uAge>0.){
            // cracks run out from the knuckles, then every broken side is molten and cools
            float run=smoothstep(0.,.5,uAge*48.-length(p-vec2(${HIT.x.toFixed(2)},${HIT.y.toFixed(2)}))),n=tn(vObj*7.)*.6+tn(vObj*17.+3.)*.4,k=0.,on;
            if(vT.w>.5){ k=.08+.74*vHot*smoothstep(.25,.72,n)-cool*(.3+.2*n); on=smoothstep(0.,.16,k); }
            else { float w=.012+.05*vHot*n; k=(.25+.75*vHot)*smoothstep(w,0.,vT.z)-cool*.3; on=smoothstep(0.,.2,k)*run; totalEmissiveRadiance+=vec3(.55,.045,.008)*smoothstep(.2,0.,vT.z)*run*vHot*exp(-cool*1.4); }
            totalEmissiveRadiance+=blaze(clamp(k,0.,1.05))*on*.85;
            totalEmissiveRadiance+=vec3(1.7,.22,.03)*smoothstep(.6,.74,tn(vObj*11.+vec3(0.,uTime*.35,0.)))*(vT.w>.5?1.:smoothstep(.07,0.,vT.z))*exp(-cool*.2)*(.4+vHot)*smoothstep(.1,.5,cool); }
        }`);
  };
  m.customProgramCacheKey = () => 'door';
  return m;
}

/** Smoke that the blow throws out, and thin columns that keep rising from what is left */
function smoke(u: Uniforms, high: boolean, i: number) {
  const n = high ? 44 : 22, r = mulberry32(400 + i), g = new THREE.InstancedBufferGeometry(), card = new THREE.PlaneGeometry(1, 1), a = new Float32Array(n * 4), b = new Float32Array(n * 4), { way } = BLOW[i];
  g.index = card.index;
  g.setAttribute('position', card.getAttribute('position'));
  for (let k = 0; k < n; k++) {
    const an = r() * 6.2832, R = r() * 1.3, rises = k % 4 === 0;
    a.set(rises ? [(k % 8 ? 1.5 : -1.5) + (r() - 0.5) * 0.4, 0.4, -0.1, 1 + r()] : [Math.cos(an) * R, 1.7 + Math.sin(an) * R * 1.2, 0, r()], k * 4);
    b.set(rises ? [r(), 0, 0, 0.5 + r() * 0.4] : [Math.cos(an) * (1 + r() * 2.6) + way.x * 2, Math.sin(an) * 1.4 + 0.5, way.z * r() * 5 + r() * 2.4, 1 + r() * 1.5], k * 4);
  }
  g.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 4));
  g.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 4));
  g.instanceCount = n;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...U, ...u }, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `attribute vec4 aA,aB; uniform float uAge,uTime; varying vec2 vP; varying float vA,vR,vD,vW; void main(){ float a=max(${CLOCK},0.); vec3 c; float z;
        if(aA.w<1.){ float f=1.-exp(-a*3.4); c=aA.xyz+aB.xyz*f; c.y+=a*.3; z=aB.w*(.45+f*1.5+a*.3); vA=smoothstep(.02,.14,a)*pow(max(1.-a/3.6,0.),1.7)*.42; vW=exp(-a*2.1); }
        else { float k=fract(uTime*.11+aB.x); c=aA.xyz+vec3(sin(uTime*.6+aB.x*9.)*.12+k*k*.7,k*3.6,-k*.5); z=aB.w*(.7+k*3.); vA=sin(3.1416*k)*(1.-k)*.34*smoothstep(.9,2.4,a); vW=.35*exp(-k*6.); }
        vec4 mv=modelViewMatrix*vec4(c,1.); mv.xy+=position.xy*z; vP=position.xy*2.; vR=fract(aA.w*7.3+aB.x); vD=-mv.z; vA*=smoothstep(.8,3.,vD); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `varying vec2 vP; varying float vA,vR,vD,vW; uniform float uTime; ${FOG} ${GLSL_NOISE} void main(){ float d=length(vP),n=fb3(vec3(vP*1.6+vR*30.,vR*9.+uTime*.14)); float a=smoothstep(1.,.2,d+(n-.5)*1.2)*smoothstep(1.,.75,d)*vA; if(a<.003) discard; vec3 c=mix(vec3(.028,.026,.03),vec3(.13,.115,.12),smoothstep(.3,.75,n+vP.y*.18))+vec3(1.1,.24,.04)*vW*smoothstep(.75,.3,n)*(.7-.3*vP.y); gl_FragColor=vec4(fogged(c,vD),a); }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 24;
  return mesh;
}

/** Little flames, on the stumps and on some of the pieces */
export function licks(u: Uniforms, spots: Array<{ p: V3; size: number; from: number }>) {
  const r = mulberry32(61), g = new THREE.InstancedBufferGeometry(), card = new THREE.PlaneGeometry(1, 1), a = new Float32Array(spots.length * 4), b = new Float32Array(spots.length * 2);
  card.translate(0, 0.5, 0);
  g.index = card.index;
  g.setAttribute('position', card.getAttribute('position'));
  spots.forEach((s, i) => { a.set([s.p.x, s.p.y, s.p.z, s.size], i * 4); b.set([r(), s.from], i * 2); });
  g.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 4));
  g.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 2));
  g.instanceCount = spots.length;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...U, ...u }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute vec4 aA; attribute vec2 aB; uniform float uAge,uTime; varying vec2 vP; varying float vS,vD; void main(){ float k=smoothstep(aB.y,aB.y+.7,uAge)*(.86+.14*sin(uTime*7.+aB.x*40.)); vec4 mv=modelViewMatrix*vec4(aA.xyz,1.); mv.x+=position.x*aA.w*1.25*k; mv.y+=(position.y*1.12-.08)*aA.w*k; vP=vec2(position.x*2.,position.y); vS=aB.x; vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `varying vec2 vP; varying float vS,vD; uniform float uTime,uDens; ${BLAZE} void main(){ vec2 p=vP; float n=tn(vec3(p.x*1.5+vS*61.,p.y*2.1-uTime*2.7,vS*31.+uTime*.6))*.58+tn(vec3(p.x*3.7+vS*23.,p.y*5.2-uTime*5.6,vS*13.))*.42;
        float x=p.x+(n-.5)*1.3*p.y,h=(1.-abs(x)/(.74*(1.-p.y*.7)+.02))*.85-p.y*.7+(n-.5)*1.7+.08; h*=smoothstep(1.,.7,p.y)*smoothstep(1.,.75,abs(p.x)); h=min(h,.95); if(h<.01) discard; float f=vD*uDens*.7; gl_FragColor=vec4(blaze(h)*smoothstep(0.,.3,h)*smoothstep(0.,.1,p.y)*exp(-f*f)*.8,1.); }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 25;
  return mesh;
}

/* ------------------------------ a door ------------------------------ */

export function buildDoor(job: Job, index: number, high: boolean) {
  const { geometry, pieces } = cut(high), n = pieces.length, home = DOORS[index], tint = new THREE.Color(job.color);
  const holder = new THREE.Group();
  holder.position.set(home.x, home.y, home.z);
  holder.rotation.y = TURN;
  const data = new Float32Array(n * 8), move = new THREE.DataTexture(data, n, 2, THREE.RGBAFormat, THREE.FloatType);
  const u = { uAge: { value: -1 }, uOn: { value: 0 }, uTint: { value: tint }, uTime: U.uTime, tMove: { value: move }, tNoise: { value: blockNoise() } };
  const body = new THREE.Mesh(geometry, skin(u));
  body.frustumCulled = false;
  const icon = buildEmblem(job.emblem, job.color, high), puffs = smoke(u, high, index);
  holder.add(body, icon.group, puffs);

  let flights: Array<Flight | null> = [], fires: ReturnType<typeof licks> | null = null, x = NaN, wrote = NaN, on = 0;
  const p = V(), q = new THREE.Quaternion();
  /** Where everything lands depends on the ground, so it is worked out again when the door is moved */
  const settle = () => {
    x = holder.position.x;
    wrote = NaN;
    flights = plan(pieces, holder.position, index);
    const spots = [{ p: V(-1.53, 0.7, 0.02), size: 1.25, from: 0.15 }, { p: V(-1.4, 0.62, -0.1), size: 0.8, from: 0.3 }, { p: V(-1.22, 0, 0.05), size: 0.75, from: 0.5 }, { p: V(1.53, 0.38, 0), size: 1.1, from: 0.2 }, { p: V(1.4, 0.3, 0.1), size: 0.7, from: 0.35 }, { p: V(1.12, 0, -0.05), size: 0.6, from: 0.6 }];
    // the largest pieces keep burning where they lie
    pieces.map((k, i) => ({ k, f: flights[i] })).filter(({ k, f }) => f && k.kind !== CHIP && f.t1 < 2.4).sort((a, b) => b.k.size - a.k.size).slice(0, high ? 9 : 5).forEach(({ k, f }, j) => { if (f) spots.push({ p: glide(V(), f.p1, f.v1, f.drag, f.t2), size: (0.3 + k.size * 0.9) * (j % 3 ? 0.75 : 1.4), from: HOLD + f.lag + f.t1 }); });
    if (fires) { holder.remove(fires); fires.geometry.dispose(); (fires.material as THREE.Material).dispose(); }
    holder.add((fires = licks(u, spots)));
  };
  const write = (age: number) => {
    // once everything lies still there is nothing left to work out
    const now = Math.min(age, 6);
    if (now === wrote) return;
    wrote = now;
    const press = clamp(now / HOLD);
    pieces.forEach((k, i) => {
      const f = flights[i], o = i * 4, t = f ? now - HOLD - f.lag : 0;
      let hot = 1;
      q.identity();
      if (!f) p.copy(k.c);
      else {
        hot = f.hot;
        if (t <= 0) p.copy(f.rest).lerp(f.from, press);
        else if (t < f.t1) { glide(p, f.from, f.v, f.drag, t); q.setFromAxisAngle(f.axis, f.spin * t); }
        else { glide(p, f.p1, f.v1, f.drag, Math.min(t - f.t1, f.t2)); q.copy(f.q1).slerp(f.q2, smoothstep(0, Math.max(f.t2, 0.2), t - f.t1)); }
      }
      data[o] = p.x; data[o + 1] = p.y; data[o + 2] = p.z; data[o + 3] = hot;
      data[n * 4 + o] = q.x; data[n * 4 + o + 1] = q.y; data[n * 4 + o + 2] = q.z; data[n * 4 + o + 3] = q.w;
    });
    move.needsUpdate = true;
  };

  return {
    holder,
    get on() { return on; },
    /** `age`: seconds since the knuckles touched the door, below zero while it stands */
    update(s: number, t: number, age: number, hand: { aspect: number; x: number; y: number; dt: number }) {
      const [a, b] = job.show, here = smoothstep(a - 0.008, a + 0.002, s) * (1 - smoothstep(b, b + 0.006, s));
      on = damp(on, here, 5, hand.dt);
      // a narrow frame cannot see that far to the side, so the doors step closer to the path
      holder.position.x = hand.aspect < 0.8 ? 1.55 : home.x;
      holder.visible = s < b + 0.012;
      if (!holder.visible) return;
      if (holder.position.x !== x) settle();
      u.uAge.value = age;
      u.uOn.value = on * (0.92 + 0.08 * Math.sin(t * 3 + index)) * (job.now ? 1.4 : 1);
      if (age > 0) write(age);
      puffs.visible = age > HOLD;
      if (fires) fires.visible = age > HOLD;
      // the job itself waits behind the door and comes forward out of the fire
      const e = smoothstep(0.42, 1.25, age), big = 0.82 * (e + Math.sin(e * Math.PI) * 0.16);
      icon.group.visible = e > 0.01;
      if (!icon.group.visible) return;
      icon.group.scale.setScalar(big);
      icon.group.position.set(0, 2.08 + Math.sin(t * 0.8 + index) * 0.05 + Math.sin(e * Math.PI) * 0.3, -1.7 + e * 2 + on * 0.15);
      icon.group.rotation.set(hand.y * 0.14 + (1 - e) * 0.9, 0.12 + hand.x * 0.34 + (1 - on) * 0.5 - (1 - e) * 3.6, 0);
      icon.update({ t, warm: on, x: hand.x, y: hand.y });
    },
  };
}
export type Door = ReturnType<typeof buildDoor>;
/** The point of a door the fist aims at */
export const target = (door: Door, out: V3) => out.copy(HIT).applyAxisAngle(V(0, 1, 0), TURN).add(door.holder.position);
