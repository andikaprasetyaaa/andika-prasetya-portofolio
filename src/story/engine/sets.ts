import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { clamp, damp, mulberry32, smoothstep } from '../../lib/math';
import { JOBS, TUNNEL_WORDS, WORKS } from '../content';
import { U, canvasTexture, filament, flare, grass, rockField, rockGeometry, surface, terrain, type Blade, type Placement } from './kit';
import { fbm3 } from './noise';
import { buildDoor, type Door } from './doors';
import { buildEmblem } from './emblems';
import { buildGate } from './gate';
import { CORE_B, DOORS, GATE, GROUND, PLANET, PORTAL, RING, hills, soil } from './path';
import { blastAt, blowAt, buildPlanet, type Planet } from './planet';
import { buildPortal, tearAt, type Portal } from './portal';
import { SCREEN_H, SCREEN_W, drawScreen } from './screens';

export interface Lamp { p: THREE.Vector3; c: THREE.Color; i: number; d: number; }
export interface StorySet { group: THREE.Group; range: [number, number]; lamps: Lamp[]; key: { c: THREE.Color; i: number; dir: THREE.Vector3 }; update?: (s: number, t: number, hand: Hand) => void; }
/** The pointer inside the world */
export interface Hand { /** width / height of the frame */ aspect: number; x: number; y: number; ray: THREE.Ray; live: boolean; dt: number; hot: number; /** Seconds since the fist hit each door and then the gate, below zero while they stand */ ages: number[]; }
export interface Quality { high: boolean; renderer: THREE.WebGLRenderer; }

const RED = () => new THREE.Color(1, 0.055, 0.025);
const lamp = (x: number, y: number, z: number, c: THREE.Color, i: number, d = 40): Lamp => ({ p: new THREE.Vector3(x, y, z), c, i, d });
const key = (r: number, g: number, b: number, i: number, x: number, y: number, z: number) => ({ c: new THREE.Color(r, g, b), i, dir: new THREE.Vector3(x, y, z).normalize() });
const place = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; };

/* ------------------------------ 0-1 · the knot, and the portal inside it ------------------------------ */
export function knotSet(q: Quality): StorySet & { portal: Portal } {
  const group = new THREE.Group();
  group.position.copy(PORTAL);
  const line = (a: THREE.Vector3, b: THREE.Vector3, r: number) => filament(new THREE.LineCurve3(a, b), 60, r, 1.25);
  const v = line(new THREE.Vector3(0, -4.8, 0), new THREE.Vector3(0, 4.3, 0), 0.05);
  const h = line(new THREE.Vector3(-4.1, 0, 0), new THREE.Vector3(4.1, 0, 0), 0.036);
  group.add(v.group, h.group);

  // measuring ticks and small readouts along the beams
  const tick = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 0.9, 0.3) });
  const tg = new THREE.BoxGeometry(1, 1, 1);
  const ticks = new THREE.InstancedMesh(tg, tick, 22);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 11; i++) {
    const o = -3.6 + i * 0.72;
    ticks.setMatrixAt(i, m.makeScale(0.016, i % 3 === 1 ? 0.42 : 0.16, 0.016).setPosition(o, 0, 0));
    ticks.setMatrixAt(11 + i, m.makeScale(i % 3 === 1 ? 0.36 : 0.14, 0.016, 0.016).setPosition(0, o, 0));
  }
  group.add(ticks);
  const label = canvasTexture(1024, 256, (c) => {
    c.fillStyle = '#fff';
    c.font = '500 38px "Geist Mono", monospace';
    ['TOKENS IN', 'EMBED 768', 'ENTAIL OK', 'RANK K=8', 'NODE 0x4F', 'EDGE +1', 'LOSS DOWN', 'SIGNAL'].forEach((s, i) => c.fillText(s, 20 + (i % 4) * 256, 70 + Math.floor(i / 4) * 128));
  }).texture;
  const lm = (i: number) => { const g = new THREE.PlaneGeometry(1.35, 0.675); const uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let k = 0; k < 4; k++) uv.setXY(k, ((i % 4) + uv.getX(k)) / 4, (1 - Math.floor(i / 4) + uv.getY(k)) / 2); return g; };
  const lmat = new THREE.MeshBasicMaterial({ map: label, color: new THREE.Color(3.2, 0.3, 0.14), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  [[-3.1, 0.34], [-2.1, -0.3], [2.1, 0.34], [3.3, -0.3], [0.88, 2.5], [0.88, -2.1], [-0.5, 3.1], [-0.5, -2.9]].forEach(([x, y], i) => group.add(place(new THREE.Mesh(lm(i), lmat), x, y, 0.05)));

  const stone = surface({ color: 0x4c515c, roughness: 0.95, grain: 1.1, scale: 5.5, rim: 0.12 });
  const rocks: THREE.Mesh[] = [];
  const geos = [11, 23, 37, 58].map((k) => rockGeometry(k, q.high ? 34 : 18));
  const r = mulberry32(5);
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 2 - (i / 8) * Math.PI * 2;
    const R = i % 2 ? 5.35 : 5.55;
    const rock = new THREE.Mesh(geos[i % 4], stone);
    place(rock, Math.cos(a) * R * 1.06, Math.sin(a) * R * 0.98 - (i === 4 ? 0.2 : 0), (r() - 0.5) * 1.6, r() * 6, r() * 6, r() * 6);
    rock.scale.setScalar(1.12 + r() * 0.3);
    rocks.push(rock);
    group.add(rock);
  }
  const homes = rocks.map((k) => k.position.clone()), home = new THREE.Vector3(), near = new THREE.Vector3(), away = new THREE.Vector3();
  const far: Placement[] = [];
  for (let i = 0; i < 70; i++) { const a = r() * 6.28, R = 9 + r() * 22; far.push({ p: [Math.cos(a) * R, Math.sin(a) * R * 0.7 - r() * 18, -4 - r() * 30], s: 0.1 + r() * r() * 1.4 }); }
  const field = rockField(rockGeometry(71, 7), stone, far, 3);
  group.add(field.mesh);
  const star = flare(new THREE.Color(3, 0.16, 0.06), 5, 5);
  group.add(star);
  const portal = buildPortal(q.high);
  group.add(portal.group);
  const lamps = [lamp(0, 0, 0.6, RED(), 95, 60), lamp(0, 2.9, 0.4, RED(), 26, 30), lamp(0, -3.4, 0.6, RED(), 34, 30), lamp(-9, 9, 12, new THREE.Color(0.55, 0.62, 0.9), 190, 60)];
  lamps.forEach((l) => l.p.add(PORTAL));
  return {
    group, portal, range: [-1, 0.2], lamps,
    key: key(0.6, 0.7, 1, 0.9, -0.6, 0.9, 0.5),
    update: (s, t, hand) => {
      const tear = tearAt(s);
      lmat.opacity = 1 - tear;
      field.spin(t);
      // boulders drift away from the pointer and roll, then settle back
      rocks.forEach((k, i) => {
        // the opening shoulders them aside
        home.copy(homes[i]).multiplyScalar(1 + tear * 0.3).add(PORTAL);
        hand.ray.closestPointToPoint(home, near);
        away.subVectors(home, near);
        const d = away.length(), f = hand.live ? Math.exp(-(d * d) / 3.4) : 0;
        away.multiplyScalar((f * 1.25) / Math.max(d, 0.25));
        home.sub(PORTAL);
        k.position.set(damp(k.position.x, home.x + away.x, 3.2, hand.dt), damp(k.position.y, home.y + away.y, 3.2, hand.dt), damp(k.position.z, home.z + away.z + f * 0.7, 3.2, hand.dt));
        const spin = hand.dt * (0.05 + f * 1.5 + tear * 0.5);
        k.rotation.x += spin * (i % 2 ? 0.7 : -0.7);
        k.rotation.y += spin;
      });
      star.material.uniforms.uI.value = (0.9 + Math.sin(t * 2.1) * 0.1) * (1 - tear * 0.8);
    },
  };
}

/* ------------------------------ 2 · the yard of old machines ------------------------------ */
export function yardSet(q: Quality): StorySet {
  const group = new THREE.Group();
  const H = (x: number, z: number) => GROUND + (fbm3(x * 0.11, 0, z * 0.11) - 0.47) * 1.9 + (fbm3(x * 0.6, 3, z * 0.6, 3) - 0.43) * 0.3;
  const soil = surface({ color: 0x4a5348, grain: 1.4, scale: 2.4, rim: 0.05 });
  group.add(terrain(110, 110, q.high ? 170 : 90, H, 0, -62, soil));

  const shell = surface({ color: 0xa9b3a4, roughness: 0.7, grain: 0.5, scale: 1.6, rim: 0.35 });
  const dark = surface({ color: 0x1b211c, roughness: 0.4, grain: 0.15, scale: 2, rim: 0.4 });

  // a giant keyboard, face up and half swallowed by the ground
  const board = new THREE.Group();
  board.add(new THREE.Mesh(new RoundedBoxGeometry(8.4, 0.75, 3.2, 3, 0.16), shell));
  const cap = new RoundedBoxGeometry(0.46, 0.34, 0.46, 2, 0.07);
  const caps = new THREE.InstancedMesh(cap, shell, 14 * 5);
  const r = mulberry32(41), m = new THREE.Matrix4();
  for (let i = 0; i < 14; i++) for (let j = 0; j < 5; j++) {
    const lost = r() < 0.07;
    m.makeRotationZ((r() - 0.5) * 0.06).setPosition(-3.71 + i * 0.571, lost ? -0.4 : 0.44 + (r() < 0.12 ? -0.1 : 0), -1.14 + j * 0.571);
    caps.setMatrixAt(i * 5 + j, m);
  }
  board.add(caps);
  group.add(place(board, 5.4, GROUND + 1.9, -47.5, 0.55, -0.5, 0.62));

  // toppled monitors
  const monitor = (s: number) => {
    const g = new THREE.Group();
    g.add(place(new THREE.Mesh(new RoundedBoxGeometry(3, 2.5, 1.1, 3, 0.14), shell), 0, 0, 0));
    const back = new THREE.CylinderGeometry(0.85, 1.65, 1.5, 4, 1);
    back.rotateY(Math.PI / 4); back.rotateX(-Math.PI / 2);
    g.add(place(new THREE.Mesh(back, shell), 0, 0, -1.25));
    g.add(place(new THREE.Mesh(new RoundedBoxGeometry(2.4, 1.85, 0.12, 3, 0.1), dark), 0, 0.12, 0.53));
    for (let i = 0; i < 6; i++) g.add(place(new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.5, 0.05), dark), -1.52, 0, 0.3 - i * 0.12));
    g.scale.setScalar(s);
    return g;
  };
  group.add(place(monitor(1), 1.5, GROUND + 0.95, -49.5, -0.5, 0.7, 0.35), place(monitor(0.8), 9.8, GROUND + 0.7, -41.5, 0.2, -0.9, -0.9), place(monitor(1.25), -11.5, GROUND + 1.1, -55, 0.25, 0.8, 0.25), place(monitor(0.7), -8.8, GROUND + 0.6, -38.8, 1.2, 0.3, 0.2));

  const stones: Placement[] = [];
  for (let i = 0; i < 90; i++) { const x = (r() - 0.5) * 46, z = -30 - r() * 48, s = 0.12 + r() * r() * 1.1; if (Math.hypot(x + 0.5, z + 36) > 3.2) stones.push({ p: [x, H(x, z) + s * 0.2, z], s }); }
  group.add(rockField(rockGeometry(19, 9), surface({ color: 0x77806f, grain: 1, scale: 4, rim: 0.2 }), stones, 9).mesh);

  // the one machine still running
  const core = new THREE.Group();
  const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 2.5, 1.8) });
  for (let i = 0; i < 9; i++) core.add(place(new THREE.Mesh(new RoundedBoxGeometry(1.5 + (i % 3 === 1 ? 0.12 : 0), 0.36, 1.5 + (i % 3 === 1 ? 0.12 : 0), 2, 0.07), lit), 0, i * 0.44, 0));
  core.add(place(new THREE.Mesh(new RoundedBoxGeometry(1.2, 4.2, 1.2, 2, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 1.5, 0.6) })), 0, 1.8, 0));
  core.add(place(new THREE.Mesh(new RoundedBoxGeometry(2.1, 0.5, 2.1, 2, 0.08), shell), 0, -0.45, 0));
  group.add(place(core, CORE_B.x, GROUND + 0.55, CORE_B.z, 0, 0.35, 0));

  const hud = canvasTexture(1024, 720, (c, w, h) => {
    c.strokeStyle = '#d8ffe4'; c.fillStyle = '#d8ffe4'; c.lineWidth = 3; c.strokeRect(8, 8, w - 16, h - 16);
    c.font = '34px "Geist Mono", monospace'; c.fillText('NODE_01 / STILL RUNNING', 40, 64);
    c.font = '20px "Geist Mono", monospace';
    for (let i = 0; i < 9; i++) { c.globalAlpha = 0.75; c.fillText(['ingest', 'clean', 'embed', 'index', 'retrieve', 'rank', 'answer', 'verify', 'report'][i].padEnd(12, '.') + ' ok', 40, 118 + i * 30); }
    c.globalAlpha = 0.9;
    for (let i = 0; i < 46; i++) { const b = 14 + Math.abs(Math.sin(i * 0.41) * Math.cos(i * 0.17)) * 150; c.fillRect(40 + i * 11, h - 46 - b, 7, b); }
    c.globalAlpha = 0.35; for (let i = 0; i < 8; i++) c.fillRect(40, h - 46 - i * 28, 520, 1.5);
  }).texture;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(5, 3.5), new THREE.MeshBasicMaterial({ map: hud, color: new THREE.Color(0.4, 1.5, 0.7), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  group.add(place(panel, CORE_B.x - 2.3, GROUND + 3.2, CORE_B.z + 0.3, 0, 0.28, 0));
  const glow = flare(new THREE.Color(0.35, 1.5, 0.7), 6, 5);
  glow.material.depthTest = false;
  group.add(place(glow, CORE_B.x, CORE_B.y + 0.4, CORE_B.z));

  const blades: Blade[] = [];
  const n = q.high ? 15000 : 6000;
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * 44, z = -29 - r() * 44, d = fbm3(x * 0.2, 9, z * 0.2, 3);
    if (d < 0.4 || Math.hypot(x - CORE_B.x, z - CORE_B.z) < 1.4 || Math.hypot(x, z + 33) < 1.6) continue;
    blades.push({ x, y: H(x, z) - 0.04, z, h: 0.7 + r() * 1.9 * d * 1.6, w: 0.07, lx: (r() - 0.5) * 0.9, lz: (r() - 0.5) * 0.9 });
  }
  group.add(grass(blades, { root: '#020905', tip: '#0f3a1d', light: new THREE.Color(0.14, 0.95, 0.36), at: CORE_B, reach: 4.6 }));

  // the arms of the cross run on behind the portal and lead the eye to the machine, then slip into it
  const SEG = 220;
  const guides = [[[-4.1, 0, -0.1], [-6, 0.9, -9], [-7.2, -1.2, -19], [-2, -0.6, -27]], [[4.1, 0, -0.1], [5.4, 1.1, -9], [3.6, -0.9, -19], [-2, -1.4, -27]], [[0, -3.6, -0.1], [-1.6, -3.1, -8], [1.4, -3.2, -18], [-2, -3, -27]]].map((k) => {
    const line = filament(new THREE.CatmullRomCurve3(k.map(([x, y, z]) => new THREE.Vector3(x, y, z).add(PORTAL)), false, 'centripetal'), SEG, 0.045);
    group.add(line.group);
    return line.group;
  });
  return {
    group, range: [-1, 0.232],
    lamps: [lamp(CORE_B.x + 0.4, CORE_B.y + 0.6, CORE_B.z + 1.9, new THREE.Color(0.45, 1, 0.62), 150, 46), lamp(9, GROUND + 7, -56, new THREE.Color(0.1, 1, 0.35), 200, 46), lamp(1, GROUND + 0.9, -38.5, RED(), 9, 12), lamp(-14, GROUND + 6, -60, new THREE.Color(0.1, 0.9, 0.4), 120, 40)],
    key: key(0.55, 1, 0.7, 0.7, 0.3, 0.9, 0.35),
    update: (s, t) => {
      lit.color.setRGB(1.5, 2.5, 1.8).multiplyScalar(0.92 + Math.sin(t * 9) * 0.03 + Math.sin(t * 1.7) * 0.05);
      const gone = smoothstep(0.1, 0.142, s);
      guides.forEach((g, i) => {
        g.visible = gone < 1;
        g.children.forEach((c) => { const tube = (c as THREE.Mesh).geometry as THREE.TubeGeometry; tube.setDrawRange(Math.floor(Math.min(1, gone * (1 + i * 0.12)) * SEG) * tube.parameters.radialSegments * 6, Infinity); });
      });
    },
  };
}

/* ------------------------------ 3 · the ring in the fire ------------------------------ */
export function ringSet(q: Quality): StorySet & { anchors: THREE.Vector3[] } {
  const group = new THREE.Group();
  const H = (x: number, z: number) => GROUND + (fbm3(x * 0.045, 1, z * 0.045) - 0.47) * 5.5 * smoothstep(6, 26, Math.hypot(x, z + 146)) + (fbm3(x * 0.5, 4, z * 0.5, 3) - 0.43) * 0.22;
  group.add(terrain(190, 190, q.high ? 170 : 90, H, 0, -160, surface({ color: 0x7a5145, grain: 1.2, scale: 1.6, rim: 0.05 })));

  // an eight-sided ring, like the cage it is named after in the repositories
  const oct = (R: number) => Array.from({ length: 8 }, (_, i) => { const a = Math.PI / 8 + (i / 8) * Math.PI * 2; return new THREE.Vector2(Math.cos(a) * R, Math.sin(a) * R * 1.12); });
  const shape = new THREE.Shape(oct(4.2));
  shape.holes.push(new THREE.Path(oct(3.3)));
  const steel = surface({ color: 0x3b2a2c, roughness: 0.32, metalness: 0.55, grain: 0.05, scale: 1, rim: 1.1 });
  const ring = new THREE.Group();
  const body = new THREE.ExtrudeGeometry(shape, { depth: 0.8, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 2 });
  body.translate(0, 0, -0.4);
  ring.add(new THREE.Mesh(body, steel));
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(body, 30), new THREE.LineBasicMaterial({ color: new THREE.Color(1.5, 0.85, 0.8), transparent: true, opacity: 0.75 }));
  ring.add(edge);
  group.add(place(ring, RING.x, RING.y + 0.45, RING.z, 0.06, 0.22, -0.13));
  ring.updateMatrixWorld(true);
  const P = oct(4.2);
  const anchors = [P[3], P[0], P[4], P[7]].map((v) => ring.localToWorld(new THREE.Vector3(v.x, v.y, 0.45)));

  const r = mulberry32(77), blades: Blade[] = [];
  const tuft = (cx: number, cz: number, R: number, count: number, h: number, spread: number) => {
    for (let i = 0; i < count; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()), x = cx + Math.cos(a) * R * d, z = cz + Math.sin(a) * R * d;
      blades.push({ x, y: H(x, z) - 0.05, z, h: h * (0.55 + r() * 0.6) * (1.12 - d * 0.45), w: 0.05, lx: Math.cos(a) * d * spread + (r() - 0.5) * 0.35, lz: Math.sin(a) * d * spread + (r() - 0.5) * 0.35 });
    }
  };
  const k = q.high ? 1 : 0.45;
  tuft(0, -149.4, 2.5, 7200 * k, 3.7, 1.25);
  tuft(-7.4, -147.5, 2.6, 3000 * k, 2.5, 1);
  tuft(7.2, -148.6, 2.7, 3200 * k, 2.6, 1);
  tuft(-4.4, -143.2, 1.5, 1500 * k, 1.9, 1.1);
  tuft(5.4, -142.6, 1.6, 1700 * k, 2, 1.1);
  tuft(13, -154, 3.2, 1600 * k, 2.4, 0.9);
  tuft(-14, -155, 3.2, 1600 * k, 2.4, 0.9);
  const fire = new THREE.Vector3(0, GROUND + 1.9, -149.2);
  group.add(grass(blades, { root: '#160301', tip: '#7c1c06', light: new THREE.Color(2.2, 0.36, 0.05), at: fire, reach: 2.2 }));

  const stones: Placement[] = [{ p: [-2.6, GROUND + 0.25, -142.3], s: 0.95 }, { p: [-1.5, GROUND + 0.1, -141.6], s: 0.5 }, { p: [3.2, GROUND + 0.1, -143.4], s: 0.6 }];
  for (let i = 0; i < 46; i++) { const x = (r() - 0.5) * 60, z = -118 - r() * 60; if (Math.abs(x) > 3 || z < -152) stones.push({ p: [x, H(x, z) + 0.1, z], s: 0.2 + r() * r() * 1.8 }); }
  group.add(rockField(rockGeometry(29, q.high ? 16 : 8), surface({ color: 0x9a8580, grain: 1, scale: 5, rim: 0.12 }), stones, 13).mesh);
  const sun = flare(new THREE.Color(5, 0.42, 0.08), 24, 4);
  group.add(place(sun, 34, GROUND + 9, -232));
  const heart = flare(new THREE.Color(2.6, 0.5, 0.1), 3.4, 3);
  group.add(place(heart, 0, GROUND + 2.1, -148.6));
  return {
    group, anchors, range: [0.212, 0.366],
    lamps: [lamp(0, GROUND + 3, -147.2, new THREE.Color(1, 0.3, 0.08), 70, 34), lamp(24, GROUND + 9, -186, new THREE.Color(1, 0.14, 0.04), 900, 120), lamp(0, GROUND + 8.5, -148.5, RED(), 120, 30), lamp(-7, GROUND + 5, -137, new THREE.Color(1, 0.5, 0.4), 40, 26)],
    key: key(1, 0.42, 0.3, 0.5, 0.6, 0.5, -0.6),
    update: (_s, t) => { heart.material.uniforms.uI.value = 0.55 + Math.sin(t * 6) * 0.05 + Math.sin(t * 2.3) * 0.08; },
  };
}

/* ------------------------------ 4 · the work ------------------------------ */
export function workSet(q: Quality): StorySet & { faces: THREE.Mesh[]; planet: Planet } {
  const group = new THREE.Group();
  const r = mulberry32(303);
  const stone = surface({ color: 0x5b4a4a, grain: 1, scale: 4.5, rim: 0.35 });
  const near: Placement[] = [];
  for (let i = 0; i < 230; i++) { const a = r() * 6.28, R = 7.5 + r() * 24; near.push({ p: [Math.cos(a) * R * 1.2, -41 + Math.sin(a) * R * 0.62, -240 - r() * 54], s: 0.1 + r() * r() * 1.5 }); }
  const field = rockField(rockGeometry(83, q.high ? 10 : 6), stone, near, 21);
  group.add(field.mesh);

  const at: Array<[number, number, number, number, number]> = [[-3.3, -41.8, -262, 0.1, 0.035], [3.4, -41.9, -268.5, -0.1, -0.03], [-3.3, -42.2, -275, 0.1, 0.02], [3.3, -41.8, -281.4, -0.1, -0.035]];
  const screens = WORKS.map((w, i) => {
    const { texture, ctx } = canvasTexture(SCREEN_W, SCREEN_H, (c) => drawScreen(c, w.emblem, w.color, 1.2));
    const bend = (g: THREE.BufferGeometry) => { const p = g.getAttribute('position') as THREE.BufferAttribute; for (let k = 0; k < p.count; k++) p.setZ(k, p.getZ(k) + p.getX(k) ** 2 * 0.028); g.computeVertexNormals(); return g; };
    const holder = new THREE.Group();
    const face = new THREE.Mesh(bend(new THREE.PlaneGeometry(5.6, 3.28, 28, 1)), new THREE.MeshBasicMaterial({ map: texture, color: new THREE.Color(1.05, 1.05, 1.05), side: THREE.DoubleSide }));
    const c = new THREE.Color(w.color);
    const back = new THREE.Mesh(bend(new THREE.BoxGeometry(5.82, 3.5, 0.14, 28, 1, 1)), new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(0.7) }));
    const lens = flare(c.clone().multiplyScalar(1.7), 2.6, 8);
    holder.add(place(back, 0, 0, -0.12), face, place(lens, i % 2 ? -2.9 : 2.9, 0.1, 0.1));
    const [x, y, z, ry, rz] = at[i];
    group.add(place(holder, x, y, z, 0, ry, rz));
    const icon = buildEmblem(w.emblem, w.color, q.high);
    icon.group.scale.setScalar(0.92);
    holder.add(icon.group);
    return { holder, face, back, c, texture, ctx, w, icon, tick: 0, warm: 0 };
  });

  const planet = buildPlanet(q.high, q.renderer);
  group.add(place(planet.group, PLANET.x, PLANET.y, PLANET.z));

  const floor: Blade[] = [];
  for (let i = 0; i < (q.high ? 9000 : 3500); i++) { const x = (r() - 0.5) * 30, z = -258 - r() * 40; floor.push({ x, y: -48.6 + Math.abs(x) * 0.05, z, h: 1.2 + r() * 1.7, w: 0.05, lx: (r() - 0.5) * 0.7, lz: (r() - 0.5) * 0.7 }); }
  group.add(grass(floor, { root: '#0a0102', tip: '#2e0406', light: new THREE.Color(0.5, 0.035, 0.015), at: PLANET.clone().setY(-46.5), reach: 6 }));

  const lamps = [lamp(0, -41, -258, new THREE.Color(1, 0.12, 0.08), 160, 50), lamp(-12, -35.5, -291.5, new THREE.Color(1, 0.2, 0.1), 0, 44), lamp(12, -35.5, -291.5, new THREE.Color(1, 0.2, 0.1), 0, 44), lamp(0, -41.4, -298, new THREE.Color(1, 0.24, 0.08), 0, 30)];
  return {
    group, planet, range: [0.352, 0.8], lamps, faces: screens.map((k) => k.face),
    key: key(1, 0.7, 0.7, 0.35, 0.1, 0.8, 0.6),
    update: (s, t, hand) => {
      field.spin(t);
      screens.forEach((k, i) => {
        const [a, b] = k.w.show;
        k.holder.visible = s < b + 0.05 && s < 0.64;
        // the screen under the pointer leans in and lights up
        k.warm = damp(k.warm, hand.hot === i ? 1 : 0, 6, hand.dt);
        k.holder.position.y = at[i][1] + Math.sin(t * 0.6 + i * 2) * 0.05;
        k.holder.position.z = at[i][2] + k.warm * 0.32;
        k.holder.rotation.set(-hand.y * 0.13 * k.warm, at[i][3] + hand.x * 0.2 * k.warm, at[i][4] * (1 - k.warm * 0.7));
        k.face.material.color.setScalar(1.05 + k.warm * 0.22);
        k.back.material.color.copy(k.c).multiplyScalar(0.7 + k.warm * 1.5);
        if (s > a - 0.03 && s < b + 0.02 && ++k.tick % 3 === 0) { drawScreen(k.ctx, k.w.emblem, k.w.color, t); k.texture.needsUpdate = true; }
        k.icon.group.position.set(hand.x * 0.12 * k.warm, 0.02 + Math.sin(t * 0.7 + i) * 0.04, 1.05 + k.warm * 0.25);
        k.icon.group.rotation.set(hand.y * 0.16, Math.sin(t * 0.4 + i) * 0.09 + hand.x * 0.32, 0);
        if (k.holder.visible) k.icon.update({ t, warm: k.warm, x: hand.x, y: hand.y });
      });
      // far away it is lost in the red haze
      planet.group.visible = s > 0.395;
      if (planet.group.visible) planet.update(s, t);
      const up = smoothstep(0.6, 0.632, s), blow = blowAt(s);
      lamps[0].i = 160 * (1 - up * 0.75);
      lamps[1].i = 260 * up;
      lamps[2].i = 200 * up;
      lamps[3].i = blow * 260 + 26 * clamp(blastAt(s) * 4);
    },
  };
}

/* ------------------------------ 5 · out in the world ------------------------------ */
export function worldSet(q: Quality): StorySet & { doors: Door[] } {
  const group = new THREE.Group();
  const r = mulberry32(515);
  group.add(terrain(150, 254, q.high ? 130 : 80, soil, 0, -428, surface({ color: 0x45464b, grain: 1.2, scale: 1.4, rim: 0.02 })));
  const blades: Blade[] = [];
  for (let i = 0; i < (q.high ? 21000 : 8500); i++) {
    const x = (r() - 0.5) * 70, z = -304 - r() * 210, d = fbm3(x * 0.12, 6, z * 0.12, 3);
    if (d < 0.42 || Math.abs(x) < 2.2 || DOORS.some((k) => Math.hypot(x - k.x + 0.6, (z - k.z - 2.6) * 0.55) < 3.1)) continue;
    blades.push({ x, y: hills(x, z) - 0.1, z, h: 1 + r() * 2.6 * d * 1.5, w: 0.05, lx: (r() - 0.5) * 0.9, lz: (r() - 0.5) * 0.9 });
  }
  group.add(grass(blades, { root: '#050506', tip: '#141417', light: new THREE.Color(0.9, 0.06, 0.03), at: new THREE.Vector3(0, GROUND, -470), reach: 9 }));
  const sky: Placement[] = [];
  for (let i = 0; i < 330; i++) sky.push({ p: [(r() - 0.5) * 120, -47 + r() * 44, -380 - r() * 150], s: 0.16 + r() * r() * 1.7 });
  const field = rockField(rockGeometry(97, 6), surface({ color: 0x24252a, grain: 1, scale: 4, rim: 0.1 }), sky, 31);
  group.add(field.mesh);

  // a door for every job, each one lighting up as it is reached
  const doors = JOBS.map((j, i) => buildDoor(j, i, q.high));
  doors.forEach((k) => group.add(k.holder));
  const gate = buildGate(q.high);
  group.add(gate.group);
  const lamps = [lamp(0, GATE.y, GATE.z + 5, RED(), 1500, 90), lamp(0, 0, 0, RED(), 26, 16), lamp(0, 0, 0, new THREE.Color(0.75, 0.8, 1), 34, 30), lamp(2, GROUND + 2, -416, RED(), 60, 24)];
  return {
    group, doors, range: [0.6, 0.8085], lamps,
    key: key(0.72, 0.78, 1, 0.8, -0.35, 0.9, 0.45),
    update: (s, t, hand) => {
      field.spin(t);
      doors.forEach((k, i) => k.update(s, t, hand.ages[i], hand));
      gate.update(s, t, hand.ages[JOBS.length]);
      lamps[0].i = 1500 * gate.glow;
      const mid = (i: number) => (JOBS[i].show[0] + JOBS[i].show[1]) / 2, near = doors.reduce((a, _, i) => (Math.abs(mid(i) - s) < Math.abs(mid(a) - s) ? i : a), 0);
      const { holder: { position: d }, on } = doors[near], burns = smoothstep(0.1, 1, hand.ages[near]);
      // red light on the door while it stands; what is left of it burns
      lamps[3].p.set(d.x - 0.5, d.y + 1.4 + burns * 0.5, d.z + 2.6 - burns * 2.4);
      lamps[3].i = (12 + on * 60) * (1 - burns * 0.55 + burns * 0.1 * Math.sin(t * 11));
      lamps[3].c.setRGB(1, 0.055 + burns * 0.24, 0.025 + burns * 0.03);
    },
  };
}

/* ------------------------------ 6 · the tunnel, the stars and the last line ------------------------------ */
export function beyondSet(q: Quality): StorySet {
  const group = new THREE.Group();
  const r = mulberry32(606);
  const cols = TUNNEL_WORDS.length;
  const words = canvasTexture(cols * 64, 1024, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.font = '500 54px "Geist Mono", monospace';
    TUNNEL_WORDS.forEach((s, i) => { for (let k = 0; k < 15; k++) { const ch = s[k % (s.length + 2)] ?? ''; c.globalAlpha = 0.35 + 0.65 * (k / 14); c.fillText(ch, i * 64 + 32, 36 + k * 68); } });
  }).texture;
  const count = 170, g = new THREE.InstancedBufferGeometry();
  const base = new THREE.PlaneGeometry(1, 1);
  g.index = base.index;
  g.setAttribute('position', base.getAttribute('position'));
  g.setAttribute('uv', base.getAttribute('uv'));
  const a = new Float32Array(count * 4), b = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const ang = r() * Math.PI * 2, R = 7 + r() * 13;
    a.set([Math.cos(ang) * R, Math.sin(ang) * R * 0.7 - 44, -548 - r() * 262, 0.55 + r() * 0.75], i * 4);
    b.set([Math.floor(r() * cols), r(), r() < 0.45 ? 1 : 0, r()], i * 4);
  }
  g.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 4));
  g.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 4));
  g.instanceCount = count;
  const rain = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...U, uMap: { value: words } },
    vertexShader: /* glsl */ `attribute vec4 aA,aB; uniform float uTime; varying vec2 vUv; varying float vD,vBar,vS; void main(){ vUv=uv; vBar=aB.z; vS=aB.y; float w=aB.z>.5?.16:.62; float hgt=aB.z>.5?3.+aB.w*4.:9.9; vec3 p=aA.xyz; p.y+=mod(aB.y*40.-uTime*(1.5+aB.w*3.),40.)-20.; p+=vec3(position.x*w*aA.w,position.y*hgt*aA.w,0.); vUv.x=(aB.x+uv.x)/${cols}.; vec4 mv=viewMatrix*vec4(p,1.); vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `uniform sampler2D uMap; uniform float uTime; varying vec2 vUv; varying float vD,vBar,vS; void main(){ float k=vBar>.5?smoothstep(1.,.0,vUv.y)*1.3:texture2D(uMap,vUv).a; float f=exp(-vD*.021)*smoothstep(5.,15.,vD); gl_FragColor=vec4(vec3(3.4,.24,.07)*k*f*(.6+.5*sin(uTime*3.+vS*50.)*.5+.3),1.); }`,
  }));
  rain.frustumCulled = false;
  group.add(rain);

  // converging guide lines
  const lines: number[] = [];
  for (let i = 0; i < 46; i++) { const an = (i / 46) * Math.PI * 2, R = 13 + (i % 3) * 5; lines.push(Math.cos(an) * R, Math.sin(an) * R * 0.75 - 44, -540, Math.cos(an) * R, Math.sin(an) * R * 0.75 - 44, -815); }
  for (let z = -560; z > -810; z -= 21) for (let i = 0; i < 24; i++) { const p = (k: number) => [Math.cos((k / 24) * 6.2832) * 18, Math.sin((k / 24) * 6.2832) * 13.5 - 44, z]; lines.push(...p(i), ...p(i + 1)); }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  const wire = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: new THREE.Color(0.55, 0.03, 0.012), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  wire.frustumCulled = false;
  group.add(wire);

  // star streaks
  const n = q.high ? 900 : 450, sp = new Float32Array(n * 6), sa = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const an = r() * 6.28, R = 3 + Math.sqrt(r()) * 46, z = -770 - r() * 260, x = Math.cos(an) * R, y = Math.sin(an) * R - 40; sp.set([x, y, z, x, y, z], i * 6); sa.set([0, 1], i * 2); }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('aEnd', new THREE.BufferAttribute(sa, 1));
  const starU = { ...U, uLen: { value: 3 }, uI: { value: 0 } };
  const stars = new THREE.LineSegments(sg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: starU,
    vertexShader: `attribute float aEnd; uniform float uLen,uTime; varying float vA; void main(){ vec3 p=position; p.z+=mod(uTime*3.+p.x*7.,40.); p.z-=aEnd*uLen; vec4 mv=viewMatrix*vec4(p,1.); vA=(1.-aEnd*.85)*smoothstep(170.,40.,-mv.z)*smoothstep(1.,6.,-mv.z); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; uniform float uI; void main(){ gl_FragColor=vec4(vec3(.75,.72,.85)*vA*uI,1.); }`,
  }));
  stars.frustumCulled = false;
  group.add(stars);

  // two last beams crossing the frame
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const one = filament(new THREE.CatmullRomCurve3([V(-60, -66.5, -886), V(-15, -44.5, -886), V(-5, -39.6, -888), V(5, -34.8, -889), V(17, -28, -892), V(64, -2, -892)]), 80, 0.075, 1.15);
  const two = filament(new THREE.CatmullRomCurve3([V(-9, -82, -884), V(5.2, -46, -884), V(7.6, -40, -886), V(10.6, -33, -889), V(15.5, -24, -893), V(36, 16, -893)]), 60, 0.05, 0.9);
  const three = filament(new THREE.CatmullRomCurve3([V(-14, -35.6, -889), V(-4, -37, -890), V(5, -38, -890), V(15, -40.2, -891)]), 80, 0.12, 1.2);
  group.add(one.group, two.group, three.group);
  const lamps = [lamp(0, 0, 0, RED(), 70, 22), lamp(0, 0, 0, new THREE.Color(0.85, 0.75, 0.9), 40, 30), lamp(0, 0, 0, RED(), 60, 40), lamp(0, -38, -884, RED(), 60, 40)];
  return {
    // from here on the light of the gate fills the whole frame
    group, range: [0.8068, 2], lamps,
    key: key(0.8, 0.75, 1, 0.55, 0.2, 0.9, 0.5),
    update: (s, _t) => {
      const near = s < 0.93;
      rain.visible = near;
      wire.visible = near;
      (wire.material as THREE.LineBasicMaterial).opacity = 0.55 * (1 - smoothstep(0.885, 0.915, s));
      starU.uI.value = smoothstep(0.872, 0.91, s);
      starU.uLen.value = 1.2 + 9 * smoothstep(0.87, 0.9, s) * (1 - smoothstep(0.915, 0.95, s));
      const fin = smoothstep(0.915, 0.935, s), end = smoothstep(0.965, 0.985, s);
      one.group.visible = two.group.visible = fin > 0.01 && end < 0.99;
      one.uniforms.uHeat.value = 1.15 * fin * (1 - end);
      two.uniforms.uHeat.value = 0.9 * fin * (1 - end);
      three.group.visible = end > 0.01;
      three.uniforms.uHeat.value = 1.2 * end;
    },
  };
}
