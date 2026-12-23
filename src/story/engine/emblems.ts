import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { clamp, lerp, mulberry32, smoothstep } from '../../lib/math';
import type { Emblem as Kind } from '../content';
import { FOG, U, canvasTexture } from './kit';
import { GLSL_NOISE } from './noise';

/* One sculpted object per project and per job. Everything is built here, no model files. */

export interface EmblemState { t: number; /** 0..1, how much the pointer is on it */ warm: number; /** pointer, -1..1 */ x: number; y: number; }
export interface EmblemModel { group: THREE.Group; update: (s: EmblemState) => void; }

type V3 = [number, number, number];
const TAU = Math.PI * 2;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const at = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; };

/* ------------------------------ materials ------------------------------ */

interface Gloss { color: THREE.ColorRepresentation; metal?: number; film?: number; glow?: number; /** cloth folds */ fold?: number; /** wound thread */ wound?: number; map?: THREE.Texture; side?: THREE.Side; }
/** Enamel or chrome under studio lights: two soft boxes, a warm floor and a cool ceiling. */
function gloss({ color, metal = 0, film = 0, glow = 0, fold = 0, wound = 0, map, side = THREE.FrontSide }: Gloss) {
  return new THREE.ShaderMaterial({
    side, defines: map ? { MAP: '' } : {},
    uniforms: { ...U, uC: { value: new THREE.Color(color) }, uK: { value: new THREE.Vector4(metal, film, glow, fold) }, uWound: { value: wound }, uMap: { value: map ?? null } },
    vertexShader: /* glsl */ `varying vec3 vN,vW,vO; varying vec2 vUv; varying float vD;
      void main(){ vUv=uv; vO=position; mat4 M=modelMatrix;
      #ifdef USE_INSTANCING
        M=M*instanceMatrix;
      #endif
        vec4 w=M*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(M)*normal); vec4 mv=viewMatrix*w; vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `uniform vec3 uC; uniform vec4 uK; uniform float uTime,uWound; uniform sampler2D uMap; varying vec3 vN,vW,vO; varying vec2 vUv; varying float vD; ${FOG} ${GLSL_NOISE}
      vec3 room(vec3 r){ vec3 c=mix(vec3(.10,.018,.03),vec3(.20,.22,.30),smoothstep(-.4,.8,r.y)); c+=vec3(.85,.16,.08)*exp(-pow((r.y+.22)*4.,2.))*.55;
        c+=vec3(1.9,1.85,1.95)*smoothstep(.17,.09,abs(r.y-.62-r.x*.15))*smoothstep(.85,.35,abs(r.x+.1)); c+=vec3(1.15,1.05,1.3)*smoothstep(.12,.05,abs(r.x-.74))*smoothstep(.75,.3,abs(r.y)); c+=vec3(.9,.5,.5)*smoothstep(.09,.03,abs(r.x+.82))*smoothstep(.8,.3,abs(r.y)); return c; }
      void main(){ vec3 N=normalize(vN),V=normalize(cameraPosition-vW); if(dot(N,V)<0.) N=-N;
        if(uK.w>0.){ vec3 q=vO*vec3(3.4,1.5,2.)+3.; float e=.08,n=fb3(q); N=normalize(N-vec3(fb3(q+vec3(e,0.,0.))-n,fb3(q+vec3(0.,e,0.))-n,0.)/e*uK.w); }
        if(uWound>0.) N=normalize(N+vec3(0.,cos(vO.y*uWound+atan(vO.z,vO.x)),0.)*.75);
        float nv=clamp(dot(N,V),0.,1.); vec3 R=reflect(-V,N); vec3 base=uC;
      #ifdef MAP
        base*=texture2D(uMap,vUv).rgb;
      #endif
        float key=.5+.5*dot(N,normalize(vec3(-.35,.8,.62))); float side=pow(clamp(dot(N,normalize(vec3(.9,.1,.25))),0.,1.),2.);
        vec3 cloth=base*(.10+1.15*key*key)+base*vec3(1.,.55,.5)*side*.5; float F=.045+.75*pow(1.-nv,4.5);
        vec3 film=.5+.5*cos(6.2832*(vec3(.0,.33,.60)+nv*1.15+vO.y*.22+uTime*.02));
        vec3 enamel=cloth+room(R)*F*(1.-min(uK.w*3.,.8)); vec3 chrome=room(R)*mix(base,base*film*1.9,uK.y)*(.72+.5*pow(1.-nv,3.));
        vec3 c=mix(enamel,chrome,uK.x)+uC*uK.z; gl_FragColor=vec4(fogged(c,vD*.6),1.); }`,
  });
}
const chrome = (film = 0.35, color: THREE.ColorRepresentation = 0xf2eef2) => gloss({ color, metal: 1, film });
const light = (r: number, g: number, b: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
const hdr = (color: string, k: number) => { const c = new THREE.Color(color).multiplyScalar(k); return light(c.r, c.g, c.b); };

/* ------------------------------ shapes ------------------------------ */

const box = (w: number, h: number, d: number, r: number, seg = 5) => new RoundedBoxGeometry(w, h, d, seg, r);
const tube = (pts: V3[], r: number, closed = false, seg = 64) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p)), closed), seg, r, 10, closed);
const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material) => {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 8), m);
  mesh.position.copy(a).lerp(b, 0.5);
  mesh.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
  return mesh;
};

/** Signed distance to a closed polygon, negative inside */
const poly = (P: Array<[number, number]>) => (x: number, y: number) => {
  let d = Infinity, s = 1;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, ay] = P[i], [bx, by] = P[j], ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay, k = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey));
    d = Math.min(d, (wx - ex * k) ** 2 + (wy - ey * k) ** 2);
    const a = y >= ay, b = y < by, c = ex * wy > ey * wx;
    if ((a && b && c) || (!a && !b && !c)) s = -s;
  }
  return s * Math.sqrt(d);
};

/** Blows a flat outline up into a cushion. */
function puff(sd: (x: number, y: number) => number, w: number, h: number, n: number, depth: number, round: number) {
  const e = w / n, nx = n + 1, ny = Math.round(h / e) + 1, X: number[] = [], Y: number[] = [], Z: number[] = [], kind: number[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let x = -w / 2 + i * e, y = -h / 2 + j * e, d = sd(x, y), k = d < 0 ? 2 : 0;
    if (Math.abs(d) < e * (d > 0 ? 0.8 : 0.3)) {
      for (let it = 0; it < 2; it++) { const o = 1e-3, gx = (sd(x + o, y) - sd(x - o, y)) / (2 * o), gy = (sd(x, y + o) - sd(x, y - o)) / (2 * o); x -= gx * d; y -= gy * d; d = sd(x, y); }
      d = 0; k = 1;
    }
    X.push(x); Y.push(y); kind.push(k);
    Z.push(k === 2 ? depth * Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, -d / round)) ** 2)) : 0);
  }
  for (let it = 0; it < 5; it++) { const old = Z.slice(); for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const a = j * nx + i; if (kind[a] === 2 && Z[a] > depth * 0.62) Z[a] = (old[a] * 2 + old[a - 1] + old[a + 1] + old[a - nx] + old[a + nx]) / 6; } }
  const pos: number[] = [], front: number[] = [], back: number[] = [], idx: number[] = [];
  kind.forEach((k, a) => {
    if (!k) { front.push(-1); back.push(-1); return; }
    front.push(pos.length / 3); pos.push(X[a], Y[a], Z[a]);
    if (k === 1) back.push(front[a]); else { back.push(pos.length / 3); pos.push(X[a], Y[a], -Z[a]); }
  });
  const tri = (a: number, b: number, c: number) => { if (kind[a] && kind[b] && kind[c]) idx.push(front[a], front[b], front[c], back[a], back[c], back[b]); };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    if (kind[a] && kind[d]) { tri(a, b, d); tri(a, d, c); } else { tri(a, b, c); tri(b, d, c); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ------------------------------ the emblems ------------------------------ */

/** UFC GraphRAG: the octagon, with the knowledge graph fighting its way out of it */
function octagon(color: string, high: boolean): EmblemModel {
  const group = new THREE.Group(), stage = new THREE.Group(), R = 1.32;
  group.add(at(stage, 0, -0.62, 0, 0.42));
  const spin = new THREE.Group();
  stage.add(spin);
  const P = (r: number, i: number, y = 0) => { const a = TAU * ((i + 0.5) / 8); return V(Math.cos(a) * r, y, Math.sin(a) * r); };
  const slab = (r: number, d: number, bevel: number) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(Array.from({ length: 8 }, (_, i) => { const p = P(r, i); return new THREE.Vector2(p.x, p.z); })), { depth: d, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4 }); g.rotateX(-Math.PI / 2); return g; };
  spin.add(at(new THREE.Mesh(slab(R, 0.12, 0.06), chrome(0.3, 0xaab4ff)), 0, -0.2, 0));
  spin.add(at(new THREE.Mesh(slab(R - 0.1, 0.02, 0.02), gloss({ color: '#1b2f9e' })), 0, 0, 0));
  spin.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.014, 6, 80), hdr('#9db4ff', 1.9)), 0, 0.05, 0, Math.PI / 2));
  const pad = gloss({ color }), steel = chrome(0.2), H = 0.62;
  for (let i = 0; i < 8; i++) {
    const a = P(R - 0.03, i), b = P(R - 0.03, i + 1), top = V(0, H, 0);
    spin.add(at(new THREE.Mesh(new THREE.CapsuleGeometry(0.065, H - 0.08, 5, 14), i % 4 === 0 ? gloss({ color: '#ff3b2f' }) : pad), a.x, H / 2 + 0.03, a.z));
    spin.add(rod(a.clone().add(top), b.clone().add(top), 0.032, pad));
  }
  const wire: number[] = [], N = 9, M = 5;
  for (let i = 0; i < 8; i++) { const a = P(R - 0.03, i), b = P(R - 0.03, i + 1); for (let k = -M; k < N; k++) for (const s of [1, -1]) { let u0 = k / N, u1 = (k + M) / N, v0 = 0, v1 = 1; if (u0 < 0) { v0 = -u0 * N / M; u0 = 0; } if (u1 > 1) { v1 = 1 - ((u1 - 1) * N) / M; u1 = 1; } const p = (u: number, v: number) => { const q = a.clone().lerp(b, s > 0 ? u : 1 - u); wire.push(q.x, 0.05 + v * (H - 0.06), q.z); }; p(u0, v0); p(u1, v1); } }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  spin.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: new THREE.Color(0.5, 0.62, 1.3), transparent: true, opacity: 0.55 })));

  const r = mulberry32(9), nodes = [V(0, 1.42, 0)];
  // spread evenly over a globe, so it reads as a network from every side
  for (let i = 0; i < 15; i++) { const y = 1 - ((i + 0.5) / 15) * 2, a = i * 2.39996, k = Math.sqrt(1 - y * y), R1 = 0.86 + r() * 0.2; nodes.push(V(Math.cos(a) * k * R1 * 1.22, 1.42 + y * R1 * 0.78, Math.sin(a) * k * R1)); }
  const graph = new THREE.Group(), links: Array<[number, number]> = [];
  nodes.forEach((p, i) => { if (i) links.push([0, i]); });
  nodes.forEach((p, i) => nodes.forEach((q, j) => { if (i && j > i && p.distanceTo(q) < 0.86) links.push([i, j]); }));
  const line = light(0.34, 0.46, 1.25), seg = high ? 28 : 16;
  links.forEach(([a, b]) => graph.add(rod(nodes[a], nodes[b], 0.0085, line)));
  nodes.forEach((p, i) => graph.add(at(new THREE.Mesh(new THREE.SphereGeometry(i ? (i % 4 === 1 ? 0.15 : 0.095) : 0.27, seg, seg), i === 0 ? chrome(0.7) : i % 4 === 1 ? gloss({ color: '#ff3b2f' }) : i % 3 === 0 ? chrome(0.2) : gloss({ color, glow: 0.12 })), p.x, p.y, p.z)));
  const beads = links.slice(0, 16).map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), light(5, 5.6, 9)); graph.add(m); return m; });
  spin.add(graph);
  return { group, update: ({ t, warm }) => { spin.rotation.y = t * 0.22 + warm * 0.5; graph.position.y = Math.sin(t * 0.9) * 0.05 + warm * 0.12; beads.forEach((b, i) => { const [a, c] = links[(i * 5) % links.length]; b.position.copy(nodes[a]).lerp(nodes[c], (t * 0.45 + i * 0.31) % 1); }); } };
}

/** News summarisation: a whole front page in, three sentences out */
function paper(color: string): EmblemModel {
  const group = new THREE.Group(), W = 1.74, H = 2.36;
  const rows: Array<[number, number, number]> = [];
  const { texture } = canvasTexture(870, 1180, (c, w, h) => {
    c.fillStyle = '#efe9dc'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#17130f'; c.textAlign = 'center'; c.font = '800 142px Georgia, serif'; c.fillText('BERITA', w / 2, 152);
    c.fillRect(48, 182, w - 96, 7); c.fillRect(48, 196, w - 96, 2); c.font = '600 21px Georgia, serif'; c.fillText('EDISI PAGI   ·   DENPASAR   ·   HALAMAN SATU', w / 2, 226); c.fillRect(48, 242, w - 96, 2);
    c.textAlign = 'left'; c.font = '700 66px Georgia, serif'; c.fillText('Seribu kata,', 50, 322); c.fillText('tiga kalimat.', 50, 392);
    const g = c.createLinearGradient(0, 430, 0, 740); g.addColorStop(0, '#8f8578'); g.addColorStop(1, '#2d2823'); c.fillStyle = g; c.fillRect(50, 430, 440, 310);
    c.fillStyle = '#d9cfbf'; c.beginPath(); c.arc(370, 520, 44, 0, 7); c.fill(); c.fillStyle = '#3e372f'; c.beginPath(); c.moveTo(50, 740); c.lineTo(190, 560); c.lineTo(290, 680); c.lineTo(370, 600); c.lineTo(490, 740); c.fill();
    c.fillStyle = '#efe9dc'; for (let y = 432; y < 740; y += 6) for (let x = 52; x < 490; x += 6) c.fillRect(x, y, 1.6, 1.6);
    const r = mulberry32(4), text = (x: number, y: number, cw: number, n: number) => { for (let i = 0; i < n; i++) { let k = x; const end = x + cw * (i % 6 === 5 ? 0.6 : 1); while (k < end - 8) { const l = Math.min(12 + r() * 40, end - k); c.fillRect(k, y + i * 19, l, 8); k += l + 7; } } };
    c.fillStyle = '#5c544a'; text(520, 434, 300, 17); text(50, 772, 236, 19); text(318, 772, 236, 19); text(586, 772, 236, 19);
  });
  [[-0.42, 0.29, 0.6], [0.43, 0.03, 0.62], [-0.42, -0.66, 0.44]].forEach((p) => rows.push(p as V3));
  const wave = (x: number, y: number, k: number) => 0.1 * Math.sin(x * 1.7 + 0.6) + 0.13 * Math.max(0, -y - 0.5) ** 2 + 0.2 * Math.max(0, x - 0.45) ** 2 * (y > 0 ? 1.7 : 1) - k * 0.045;
  const sheet = new THREE.Group();
  for (let k = 0; k < 4; k++) {
    const g = new THREE.PlaneGeometry(W, H, 40, 40), p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setZ(i, wave(p.getX(i), p.getY(i), k) - k * 0.03 * Math.max(0, p.getX(i)));
    g.computeVertexNormals();
    sheet.add(at(new THREE.Mesh(g, gloss({ color: k ? '#b9b1a2' : '#ffffff', map: k ? undefined : texture, side: THREE.DoubleSide })), k * 0.028, -k * 0.022, 0, 0, 0, k * -0.012));
  }
  group.add(at(sheet, -0.42, 0.06, 0, -0.1, 0.34, 0.07));
  const card = new THREE.Group();
  card.add(new THREE.Mesh(box(1.34, 0.98, 0.15, 0.075, 6), gloss({ color })));
  card.add(at(new THREE.Mesh(box(1.2, 0.84, 0.02, 0.01), gloss({ color: '#06281f' })), 0, 0, 0.075));
  group.add(at(card, 0.86, -0.62, 0.66, -0.06, -0.26, -0.05));
  const slots: V3[] = [[0, 0.22, 0.11], [0, 0, 0.11], [-0.17, -0.22, 0.11]], len = [0.96, 0.96, 0.62];
  const lines = rows.map((_, i) => { const m = new THREE.Mesh(box(1, 0.085, 0.04, 0.019, 3), hdr(i === 1 ? '#ffffff' : '#8dffd9', 1.5)); group.add(m); return m; });
  const scan = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.06, 0.022), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 4.2, 2.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sheet.add(scan);
  const a = V(0, 0, 0), b = V(0, 0, 0), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  return { group, update: ({ t, warm }) => {
    const k = (t * 0.17 + 0.75) % 1; // starts on the finished summary
    scan.position.set(0, lerp(H * 0.42, -H * 0.42, clamp(k / 0.34)), 0.24);
    scan.material.opacity = smoothstep(0, 0.03, k) * (1 - smoothstep(0.32, 0.38, k));
    sheet.rotation.y = 0.34 + Math.sin(t * 0.5) * 0.05; card.position.z = 0.66 + warm * 0.2 + Math.sin(t * 0.8) * 0.03;
    group.updateMatrixWorld();
    lines.forEach((m, i) => {
      const go = smoothstep(0.3 + i * 0.07, 0.5 + i * 0.07, k), show = smoothstep(0.05 + i * 0.09, 0.08 + i * 0.09, k) * (1 - smoothstep(0.95, 1, k)), [x, y, w] = rows[i];
      a.set(x, y, wave(x, y, 0) + 0.04).applyMatrix4(sheet.matrix); b.set(...slots[i]).applyMatrix4(card.matrix);
      m.position.copy(a).lerp(b, go); m.position.z += Math.sin(go * Math.PI) * 0.4;
      m.quaternion.copy(qa.setFromEuler(sheet.rotation)).slerp(qb.setFromEuler(card.rotation), go);
      m.scale.set(lerp(w, len[i], go) * Math.max(show, 0.001), Math.max(show, 0.001), 1); m.visible = show > 0.01;
    });
  } };
}

/** RIN: a friendly voice in a headset, and the five agents working for it */
function companion(color: string, high: boolean): EmblemModel {
  const group = new THREE.Group(), head = new THREE.Group();
  group.add(head);
  const tail = poly([[-0.62, -0.5], [-0.05, -0.62], [-0.72, -1.16]]);
  const bubble = (x: number, y: number) => { const qx = Math.abs(x) - 0.5, qy = Math.abs(y - 0.06) - 0.28, b = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - 0.55, d = tail(x, y) - 0.05, k = 0.16, h = clamp(0.5 + (0.5 * (d - b)) / k); return lerp(d, b, h) - k * h * (1 - h); };
  head.add(new THREE.Mesh(puff(bubble, 2.4, 2.6, high ? 120 : 70, 0.5, 0.62), gloss({ color })));
  const face = new THREE.Group();
  const visor = (x: number, y: number) => { const qx = Math.abs(x) - 0.42, qy = Math.abs(y) - 0.08; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - 0.34; };
  head.add(at(new THREE.Mesh(puff(visor, 1.7, 1, high ? 80 : 50, 0.1, 0.16), gloss({ color: '#1a060d' })), 0, 0.08, 0.47));
  const eye = hdr('#ffd9e4', 2.1), eyes = [-0.3, 0.3].map((x) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.13, 6, 16), eye); face.add(at(m, x, 0.06, 0)); m.scale.z = 0.35; return m; });
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 8, 24, Math.PI), eye);
  face.add(at(smile, 0, -0.1, 0, 0, 0, Math.PI));
  head.add(at(face, 0, 0.08, 0.6));
  const steel = chrome(0.45), band = new THREE.Mesh(new THREE.TorusGeometry(1.13, 0.062, 14, 80, Math.PI), steel);
  band.scale.y = 0.93;
  head.add(at(band, 0, 0.1, 0));
  head.add(at(new THREE.Mesh(new THREE.TorusGeometry(1.13, 0.1, 12, 40, 1.1), gloss({ color: '#22080f' })), 0, 0.03, 0, 0, 0, Math.PI / 2 - 0.55));
  [-1, 1].forEach((k) => {
    const cup = (r: number, d: number, x: number, m: THREE.Material) => head.add(at(new THREE.Mesh(new THREE.CylinderGeometry(r, r, d, 44), m), k * x, 0.05, 0, 0, 0, Math.PI / 2));
    cup(0.36, 0.2, 1.1, gloss({ color: '#22080f' })); cup(0.31, 0.12, 1.24, steel); cup(0.2, 0.05, 1.31, gloss({ color, glow: 0.35 }));
    head.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.018, 8, 44), hdr('#ff7ba2', 2.2)), k * 1.305, 0.05, 0, 0, Math.PI / 2));
  });
  head.add(new THREE.Mesh(tube([[1.12, -0.2, 0.05], [1.04, -0.56, 0.35], [0.66, -0.74, 0.62]], 0.03), steel), at(new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.12, 6, 18), gloss({ color: '#22080f' })), 0.6, -0.76, 0.64, 0, 0, 1.2));
  const agents = Array.from({ length: 5 }, (_, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(i % 2 ? 0.085 : 0.11, 24, 18), i % 2 ? chrome(0.6) : gloss({ color: '#ffd4e0' })); group.add(m); return m; });
  const path = at(new THREE.Mesh(new THREE.TorusGeometry(1.86, 0.006, 6, 120), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.5, 0.75), transparent: true, opacity: 0.5 })), 0, 0, 0, Math.PI / 2 - 0.28, 0.12);
  group.add(path);
  return { group, update: ({ t, warm, x, y }) => {
    head.position.y = Math.sin(t * 1.1) * 0.045; head.rotation.z = Math.sin(t * 0.7) * 0.045;
    face.position.x = x * 0.13; face.position.y = 0.08 - y * 0.07;
    const c = t % 3.7, blink = c < 0.16 ? Math.abs(c / 0.08 - 1) : 1;
    eyes.forEach((e) => { e.scale.y = Math.max(0.08, blink * (1 - warm * 0.35)); });
    smile.scale.setScalar(1 + warm * 0.55 + Math.abs(Math.sin(t * 5) * Math.sin(t * 1.3)) * 0.3);
    agents.forEach((a, i) => { const k = t * 0.45 + (i / 5) * TAU; a.position.set(Math.cos(k) * 1.86, Math.sin(k) * 1.86, 0).applyEuler(path.rotation); });
  } };
}

/** Fashion Ops: a garment on its hanger, moving through the six steps of the pipeline */
function garment(color: string, high: boolean): EmblemModel {
  const group = new THREE.Group(), sway = new THREE.Group();
  group.add(at(sway, 0, 1.18, 0));
  const half: Array<[number, number]> = [[0.27, 0.82], [0.56, 0.75], [1.12, 0.33], [0.88, -0.02], [0.6, 0.17], [0.6, -0.98]];
  const neck = Array.from({ length: 7 }, (_, i) => { const a = Math.PI + (i / 6) * Math.PI; return [Math.cos(a) * 0.23, 0.83 + Math.sin(a) * 0.2] as [number, number]; });
  const outline: Array<[number, number]> = [...half, ...half.slice().reverse().map(([x, y]) => [-x, y] as [number, number]), ...neck];
  const sd = poly(outline), shirt = new THREE.Group();
  shirt.add(new THREE.Mesh(puff((x, y) => sd(x, y) - 0.05, 2.5, 2.2, high ? 130 : 76, 0.25, 0.3), gloss({ color: '#e2d9fb', fold: 0.2 })));
  const seam = gloss({ color: '#5a35d6' }), dash = (pts: V3[], n: number) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => V(...p))); for (let i = 0; i < n; i++) shirt.add(rod(c.getPointAt((i + 0.18) / n), c.getPointAt((i + 0.76) / n), 0.0095, seam)); };
  dash([[-0.56, -0.84, 0.225], [0, -0.85, 0.262], [0.56, -0.84, 0.225]], 20);
  dash([[0.99, 0.4, 0.15], [0.9, 0.22, 0.2], [0.8, 0.07, 0.15]], 7); dash([[-0.99, 0.4, 0.15], [-0.9, 0.22, 0.2], [-0.8, 0.07, 0.15]], 7);
  shirt.add(new THREE.Mesh(tube(neck.map(([x, y]) => [x * 1.13, y - 0.045 + Math.abs(x) * 0.12, 0.09 + (0.27 - Math.abs(x)) * 0.36] as V3), 0.042), gloss({ color })));
  shirt.add(at(new THREE.Mesh(box(0.3, 0.3, 0.03, 0.05), gloss({ color })), 0.3, 0.3, 0.262), at(new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 8, 30), hdr('#ff4526', 2.4)), 0.3, 0.3, 0.29));
  sway.add(at(shirt, 0, -1.42, 0));
  const steel = chrome(0.25);
  sway.add(new THREE.Mesh(tube([[0, -0.38, 0], [0, -0.2, 0], [0.03, -0.1, 0], [0.16, 0, 0], [0.15, 0.17, 0], [0, 0.25, 0], [-0.15, 0.17, 0], [-0.165, 0.06, 0]], 0.036), steel));
  sway.add(new THREE.Mesh(tube([[-0.88, -0.92, 0], [-0.45, -0.6, 0], [-0.08, -0.4, 0], [0.08, -0.4, 0], [0.45, -0.6, 0], [0.88, -0.92, 0]], 0.045), steel));
  const { texture } = canvasTexture(256, 400, (c, w, h) => { c.fillStyle = '#f6f1e8'; c.fillRect(0, 0, w, h); c.fillStyle = '#17131f'; const r = mulberry32(3); let x = 34; while (x < w - 40) { const k = 3 + r() * 9; c.fillRect(x, 190, k, 140); x += k + 4 + r() * 7; } c.fillRect(34, 104, 120, 14); c.fillRect(34, 136, 78, 14); c.beginPath(); c.arc(w / 2, 50, 15, 0, 7); c.fill(); });
  const tag = new THREE.Group();
  tag.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.62), gloss({ color: '#ffffff', map: texture, side: THREE.DoubleSide })), 0, -0.56, 0), new THREE.Mesh(tube([[0, 0, 0], [0.02, -0.14, 0.02], [0, -0.3, 0]], 0.008), light(1.6, 0.25, 0.12)));
  shirt.add(at(tag, -0.86, 0.0, 0.24));
  const ring = at(new THREE.Group(), 0, -0.12, 0, Math.PI / 2 - 0.3, 0.16);
  ring.add(new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.012, 8, 140), light(0.75, 0.6, 1.5)));
  const steps = Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * TAU + 0.3, m = new THREE.Mesh(new THREE.SphereGeometry(0.085, 22, 16), gloss({ color: '#cbbcff' })); ring.add(at(m, Math.cos(a) * 1.72, Math.sin(a) * 1.72, 0)); return m; });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), light(7, 1.5, 0.7));
  ring.add(head);
  group.add(ring);
  return { group, update: ({ t, warm }) => {
    sway.rotation.z = Math.sin(t * 0.9) * 0.045; sway.rotation.y = Math.sin(t * 0.55) * 0.2; tag.rotation.z = Math.sin(t * 1.6) * 0.16 + 0.1; tag.rotation.y = Math.sin(t * 1.1) * 0.5;
    const k = (t * 0.1) % 1, a = k * TAU + 0.3;
    head.position.set(Math.cos(a) * 1.72, Math.sin(a) * 1.72, 0);
    steps.forEach((m, i) => { const d = (k * 6 - i + 6) % 6, on = Math.exp(-d * 1.4); m.scale.setScalar(1 + on * 0.75 + warm * 0.2); (m.material as THREE.ShaderMaterial).uniforms.uK.value.z = on * 1.6; });
  } };
}

/** Android developer: apps stepping off the phone */
function phone(color: string): EmblemModel {
  const group = new THREE.Group(), body = new THREE.Group();
  body.add(new THREE.Mesh(box(1.2, 2.36, 0.16, 0.079, 8), chrome(0.3)), at(new THREE.Mesh(box(1.11, 2.27, 0.03, 0.014), gloss({ color: '#0d0608' })), 0, 0, 0.078));
  const { texture } = canvasTexture(440, 900, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#2a0709'); g.addColorStop(0.55, '#a81d10'); g.addColorStop(1, '#ff7a45'); c.fillStyle = g; c.beginPath(); c.roundRect(0, 0, w, h, 44); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(w / 2, 34, 9, 0, 7); c.fill(); c.globalAlpha = 0.16; for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) { c.beginPath(); c.roundRect(44 + i * 124, 110 + j * 140, 104, 104, 26); c.fill(); } c.globalAlpha = 0.85; c.beginPath(); c.roundRect(150, h - 40, w - 300, 9, 5); c.fill();
  });
  body.add(at(new THREE.Mesh(new THREE.PlaneGeometry(1.04, 2.18), new THREE.MeshBasicMaterial({ map: texture, transparent: true })), 0, 0, 0.095));
  const mats = [gloss({ color: '#fff3ea' }), gloss({ color }), chrome(0.5), gloss({ color: '#ff9a5c' })];
  const tiles = [[-0.29, 0.52, 0], [0.29, 0.52, 1], [0, 0.18, 2], [-0.29, -0.16, 1], [0.29, -0.16, 3], [0, -0.5, 0]].map(([x, y, m], i) => { const k = at(new THREE.Mesh(box(0.27, 0.27, 0.09, 0.044, 6), mats[m]), x, y, 0.2); body.add(k); return { k, x, y, i }; });
  // the model that runs on the device
  const chip = new THREE.Group();
  chip.add(new THREE.Mesh(box(0.52, 0.52, 0.09, 0.04), gloss({ color: '#1a0b0d' })), at(new THREE.Mesh(box(0.26, 0.26, 0.03, 0.014), hdr('#ff6a3c', 2)), 0, 0, 0.045));
  const pin = chrome(0.1, 0xffd9b8);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { chip.add(at(new THREE.Mesh(box(0.05, 0.12, 0.03, 0.012, 2), pin), -0.17 + i * 0.113, s * 0.3, 0), at(new THREE.Mesh(box(0.12, 0.05, 0.03, 0.012, 2), pin), s * 0.3, -0.17 + i * 0.113, 0)); }
  body.add(at(chip, 0.62, -0.8, 0.36, 0, -0.1, 0.16));
  group.add(at(body, 0, 0, 0, -0.06, -0.38, 0.06));
  return { group, update: ({ t, warm }) => { body.rotation.y = -0.38 + Math.sin(t * 0.5) * 0.14; body.position.y = Math.sin(t * 0.8) * 0.04; chip.position.z = 0.36 + Math.sin(t * 1.2) * 0.04; tiles.forEach(({ k, i }) => { k.position.z = 0.2 + (0.5 + 0.5 * Math.sin(t * 1.1 + i * 1.3)) * 0.2 + warm * 0.1; k.rotation.y = Math.sin(t * 0.9 + i) * 0.12; }); } };
}

/** Data analyst: the numbers standing up */
function chart(color: string): EmblemModel {
  const group = new THREE.Group(), body = at(new THREE.Group(), 0, -0.95, 0, 0.22, -0.5);
  body.add(at(new THREE.Mesh(box(2.4, 0.12, 1.02, 0.055), gloss({ color: '#2a0d0c' })), 0, -0.07, 0), at(new THREE.Mesh(box(2.3, 0.02, 0.92, 0.009), gloss({ color: '#571610' })), 0, -0.003, 0));
  const hs = [0.62, 1.0, 0.82, 1.42, 1.86], mats = [gloss({ color: '#fff0e6' }), chrome(0.55), gloss({ color: '#ff9a5c' }), chrome(0.3, 0xffd2c4), gloss({ color, glow: 0.25 })];
  const bars = hs.map((h, i) => { const g = box(0.34, 1, 0.34, 0.05, 5); g.translate(0, 0.5, 0); const m = at(new THREE.Mesh(g, mats[i]), -0.88 + i * 0.44, 0, 0.08); body.add(m); return { m, h }; });
  const pts = hs.map((h, i) => V(-0.88 + i * 0.44, h + 0.3, 0.08)), line = light(4.6, 0.7, 0.3);
  const trend = new THREE.Group();
  pts.forEach((p, i) => { if (i) trend.add(rod(pts[i - 1], p, 0.016, line)); trend.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.062, 20, 14), chrome(0.1)), p.x, p.y, p.z)); });
  body.add(trend);
  const ring = at(new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.105, 18, 60, TAU * 0.72), gloss({ color })), -0.84, 1.75, 0.05), slice = at(new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.105, 18, 30, TAU * 0.22), chrome(0.4)), -0.84, 1.75, 0.09);
  body.add(ring, slice);
  group.add(body);
  return { group, update: ({ t, warm }) => { body.rotation.y = -0.5 + Math.sin(t * 0.45) * 0.16; bars.forEach(({ m, h }, i) => { m.scale.y = h * (1 + Math.sin(t * 1.3 + i * 0.9) * 0.045 + warm * 0.05); }); trend.position.y = Math.sin(t * 0.9) * 0.03 + warm * 0.08; ring.rotation.z = t * 0.3; slice.rotation.z = t * 0.3 + TAU * 0.75; } };
}

/** Automation in fashion: a spool that winds itself */
function spool(color: string): EmblemModel {
  const group = new THREE.Group(), body = at(new THREE.Group(), -0.1, 0, 0, 0.3, 0, 0.2), reel = new THREE.Group();
  const steel = chrome(0.55, 0xc9bcc4), cap = new THREE.LatheGeometry([[0, 0], [0.7, 0], [0.8, 0.03], [0.84, 0.1], [0.8, 0.17], [0.68, 0.21], [0.3, 0.24], [0.26, 0.2], [0.17, 0.2], [0.15, 0.3]].map(([x, y]) => new THREE.Vector2(x, y)), 72);
  reel.add(at(new THREE.Mesh(cap, steel), 0, 0.74, 0), at(new THREE.Mesh(cap, steel), 0, -0.74, 0, Math.PI));
  const wound = new THREE.LatheGeometry(Array.from({ length: 25 }, (_, i) => { const k = i / 24; return new THREE.Vector2(0.62 + Math.sin(k * Math.PI) * 0.09, -0.74 + k * 1.48); }), 72);
  reel.add(new THREE.Mesh(wound, gloss({ color, wound: 62, glow: 0.12, side: THREE.DoubleSide })));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; reel.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.03, 18), gloss({ color: '#1c0709' })), Math.cos(a) * 0.5, 0.965, Math.sin(a) * 0.5)); }
  body.add(reel);
  group.add(body);
  const needle = new THREE.Group();
  needle.add(new THREE.Mesh(new THREE.LatheGeometry([[0, -1.25], [0.02, -1.05], [0.045, -0.5], [0.05, 0.6], [0.045, 0.72]].map(([x, y]) => new THREE.Vector2(x, y)), 20), chrome(0.15)));
  const eye = at(new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 10, 30), chrome(0.15)), 0, 0.88, 0);
  eye.scale.set(0.62, 1.75, 1);
  needle.add(eye);
  group.add(at(needle, 0.98, 0.1, 0.55, 0, 0.3, -0.34));
  const thread = (pts: V3[]) => new THREE.Mesh(tube(pts, 0.02, false, 90), light(5.4, 0.5, 0.18));
  group.add(thread([[0.35, -0.34, 0.6], [0.62, -0.52, 0.72], [0.98, -0.2, 0.86], [1.12, 0.42, 0.72], [1.26, 0.93, 0.56], [1.5, 1.12, 0.4], [1.62, 0.7, 0.3], [1.5, 0.1, 0.2], [1.62, -0.6, 0.1], [1.4, -1.3, 0]]));
  return { group, update: ({ t, warm }) => { reel.rotation.y = -t * 0.7; needle.position.y = 0.1 + Math.sin(t * 1.4) * 0.035 + warm * 0.1; body.rotation.z = 0.2 + Math.sin(t * 0.5) * 0.04; } };
}

export function buildEmblem(kind: Kind, color: string, high: boolean): EmblemModel {
  switch (kind) {
    case 'octagon': return octagon(color, high);
    case 'paper': return paper(color);
    case 'companion': return companion(color, high);
    case 'garment': return garment(color, high);
    case 'phone': return phone(color);
    case 'chart': return chart(color);
    default: return spool(color);
  }
}
