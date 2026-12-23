import * as THREE from 'three';
import { clamp, smoothstep } from '../../lib/math';
import { fbm3 } from './noise';

type P3 = [number, number, number];

export const GROUND = -60;
/** Where the light tears open. The first world stands in front of it, the second one lies behind it. */
export const PORTAL = new THREE.Vector3(-2.6, -55.6, -17);
export const CORE_B = new THREE.Vector3(-4.6, -57.4, -44);
export const RING = new THREE.Vector3(0, -55, -150);
/** The planet at the end of the projects, which the fist blows apart */
export const PLANET = new THREE.Vector3(0, -42, -300);
export const GATE = new THREE.Vector3(0, -46.6, -521);

/** The thread: one unbroken line from the first frame to the last. */
const THREAD: P3[] = [
  [-2.6, -51.3, -17.2], [-1.4, -50.4, -24], [-5.8, -49.6, -32], [-6.2, -50.4, -39.5], [-4.6, -52.6, -44], [-4.6, -59.2, -44], [-3.2, -59.55, -39.5], [2.5, -59.5, -37.6],
  [8.5, -59.2, -45], [12, -58, -62], [6, -56.4, -86], [-7, -55.6, -110], [-12, -56, -131], [-6.5, -53, -143], [-1.2, -46, -149], [0, -43, -150], [0, -51, -150], [0, -59.2, -150],
  [3, -58.6, -157], [10, -54, -174], [4, -49, -202], [-9, -44, -226], [-15, -36.5, -253], [2, -34.5, -262], [15, -38.5, -276], [8, -45.9, -288], [-9, -46, -291], [-14, -38, -283],
  [-3, -34.6, -276], [9.6, -37.4, -289], [7, -42.6, -301], [3, -47.4, -332], [-2, -54.4, -365], [-2.4, -59, -396], [1, -59.3, -409], [2.7, -59.3, -418], [0.4, -59.3, -428], [-3, -59.2, -436], [0.6, -59.3, -444.5], [2.7, -59.3, -452], [0.4, -59, -461], [-3, -57.6, -469], [0.6, -55.6, -478.5], [2.7, -54.7, -486], [1.6, -53, -499], [0, -51.6, -512],
  [0, -47.5, -522], [0, -46.6, -545], [2.6, -47, -585], [-1.6, -48.6, -625], [3.2, -47.8, -665], [-1.2, -47.8, -705], [2.2, -45.8, -755], [1.4, -42, -810], [0.8, -40, -850],
];
export const threadCurve = new THREE.CatmullRomCurve3(THREAD.map((p) => new THREE.Vector3(...p)), false, 'centripetal');

/** Hills of chapter five: down from where the planet was, then up to the gate on the crest. */
export function hills(x: number, z: number) {
  const rise = 8.6 * smoothstep(-452, -516, z), bank = 13 * smoothstep(-404, -312, z);
  return GROUND + rise + bank + Math.sin(x * 0.07 + z * 0.021) * 1.1 * (1 - rise / 10) + Math.sin(x * 0.19 - z * 0.05) * 0.35 - Math.max(0, Math.abs(x) - 14) * 0.05 * (rise / 8.6);
}

/** The ground as it is drawn there, bumps included */
export const soil = (x: number, z: number) => hills(x, z) + (fbm3(x * 0.4, 2, z * 0.4, 3) - 0.43) * 0.5;

/** One doorway per job on the way up to the gate: x, z and how high its sill is */
export const DOORS = [-418, -452, -486].map((z) => ({ x: 2.7, z, y: hills(2.7, z) }));

interface Key { s: number; pos: P3; look: P3; fov?: number; roll?: number; focus?: number; ap?: number; }
const fromPortal = (x: number, y: number, z: number): P3 => [PORTAL.x + x, PORTAL.y + y, PORTAL.z + z];
const CAM: Key[] = [
  { s: 0, pos: fromPortal(0, 0, 17), look: fromPortal(0, -0.2, 0), fov: 42, focus: 16, ap: 0.5 },
  { s: 0.03, pos: fromPortal(0.5, 0.3, 11.5), look: fromPortal(0, 0, 0), roll: 0.03, focus: 11, ap: 0.6 },
  // straight in: the cross tears open and the lens goes through it
  { s: 0.056, pos: fromPortal(-0.6, -0.1, 8.4), look: fromPortal(0, 0, -1), roll: 0.06, focus: 9, ap: 0.6 },
  { s: 0.079, pos: fromPortal(-0.15, 0.05, 5.6), look: fromPortal(-0.2, -0.3, -12), roll: 0.03, focus: 24, ap: 0.4 },
  { s: 0.102, pos: fromPortal(0, 0.1, -0.8), look: fromPortal(-0.4, -0.7, -20), focus: 26, ap: 0.4 },
  { s: 0.12, pos: fromPortal(1.4, 0.2, -5.8), look: fromPortal(0, -1, -27), fov: 44, focus: 22, ap: 0.5 },
  { s: 0.147, pos: [1.6, -55.6, -28.5], look: [0.4, -57, -44], focus: 15, ap: 0.7 },
  { s: 0.17, pos: [0.2, -57, -33], look: [-1.2, -57.2, -44], focus: 11, ap: 0.8 },
  { s: 0.19, pos: [-2.2, -57.5, -37.4], look: [-4.1, -57, -44], focus: 7, ap: 0.9 },
  { s: 0.207, pos: [0.6, -56.4, -41.5], look: [3, -56.6, -58], focus: 12 },
  { s: 0.224, pos: [3, -52.5, -66], look: [0, -55.5, -100], focus: 30, ap: 0.4 },
  { s: 0.248, pos: [-2.6, -56.6, -122], look: [0.6, -55, -150], fov: 42, focus: 28, ap: 0.6 },
  { s: 0.275, pos: [-1.6, -57.6, -135], look: [0, -54.8, -150], roll: -0.03, focus: 15, ap: 0.8 },
  { s: 0.305, pos: [0.5, -57.5, -139.6], look: [0, -54.4, -150], roll: 0.02, focus: 10.6, ap: 0.8 },
  { s: 0.332, pos: [0.3, -56.4, -143], look: [0, -54.9, -150], focus: 7.5, ap: 0.8 },
  { s: 0.35, pos: [0.4, -53.6, -153], look: [2.4, -53, -176], focus: 22, ap: 0.4 },
  { s: 0.372, pos: [3, -50.5, -190], look: [-3, -45, -226], roll: 0.12, focus: 30 },
  { s: 0.395, pos: [-2, -44, -228], look: [-1.5, -42, -262], focus: 30, ap: 0.4 },
  { s: 0.418, pos: [-2.8, -41.9, -249.2], look: [-2.7, -41.8, -262], roll: 0.03, focus: 11.5, ap: 0.5 },
  { s: 0.448, pos: [-3.2, -41.8, -254.6], look: [-3.3, -41.8, -262], focus: 6.3, ap: 0.4 },
  { s: 0.462, pos: [-1.4, -41.6, -256.4], look: [0.4, -41.8, -267], focus: 9 },
  { s: 0.474, pos: [1.8, -41.7, -258], look: [2.7, -41.9, -268.5], roll: -0.03, focus: 10.5 },
  { s: 0.504, pos: [3.3, -41.9, -261.4], look: [3.4, -41.9, -268.5], focus: 6.3, ap: 0.4 },
  { s: 0.518, pos: [1.2, -42, -263.4], look: [-0.6, -42.1, -273], focus: 9 },
  { s: 0.53, pos: [-1.9, -42.2, -265], look: [-2.7, -42.2, -275], roll: 0.03, focus: 10.5 },
  { s: 0.558, pos: [-3.2, -42.2, -268.2], look: [-3.3, -42.2, -275], focus: 6.1, ap: 0.4 },
  { s: 0.571, pos: [-1.2, -42, -269.8], look: [0.6, -42, -279], focus: 9 },
  { s: 0.583, pos: [1.8, -41.8, -271.4], look: [2.7, -41.8, -281.4], roll: -0.03, focus: 10.5 },
  { s: 0.61, pos: [3.2, -41.8, -274.6], look: [3.3, -41.8, -281.4], focus: 6.1, ap: 0.4 },
  // past the last screen, then the planet
  { s: 0.624, pos: [0.4, -42, -277], look: [0.9, -41.9, -290], focus: 13, ap: 0.4 },
  { s: 0.633, pos: [-1.3, -42.4, -281.8], look: [-0.3, -41.9, -300], roll: 0.03, focus: 17, ap: 0.3 },
  { s: 0.641, pos: [-0.3, -42.8, -285.6], look: [0, -41.8, -300], roll: -0.015, focus: 14, ap: 0.3 },
  { s: 0.655, pos: [0.1, -42.7, -287.2], look: [0, -42, -300], focus: 12, ap: 0.3 },
  { s: 0.664, pos: [-0.3, -42.6, -284.9], look: [0, -42, -298], roll: 0.025, focus: 10.4, ap: 0.36 },
  { s: 0.68, pos: [-1.5, -42.5, -288.4], look: [0.1, -42, -295], roll: 0.04, focus: 6.4, ap: 0.5 },
  { s: 0.694, pos: [0.7, -42.2, -289.2], look: [0, -42, -295.4], roll: -0.02, focus: 6, ap: 0.4 },
  { s: 0.706, pos: [0.3, -42.2, -296], look: [0, -43.4, -320], focus: 6, ap: 0.12 },
  { s: 0.7145, pos: [0.1, -43.4, -311], look: [0, -48.6, -356], fov: 44, focus: 5.4, ap: 0.09 },
  { s: 0.7275, pos: [0, -52.2, -384], look: [0.4, -55, -430], focus: 5.4, ap: 0.09 },
  { s: 0.7395, pos: [-0.35, -57.5, -410], look: [1.15, -57.75, -418], focus: 6.4, ap: 0.09 },
  { s: 0.7505, pos: [-0.2, -57.5, -411.2], look: [1.3, -57.75, -418], focus: 6.4, ap: 0.09 },
  { s: 0.757, pos: [-1.5, -57, -429], look: [0.4, -57.5, -447], focus: 5.4, ap: 0.09 },
  { s: 0.7625, pos: [-0.35, -57.5, -444], look: [1.15, -57.75, -452], focus: 6.4, ap: 0.09 },
  { s: 0.7735, pos: [-0.2, -57.5, -445.2], look: [1.3, -57.75, -452], focus: 6.4, ap: 0.09 },
  { s: 0.779, pos: [-1.5, -55.8, -463], look: [0.4, -54.2, -481], focus: 5.4, ap: 0.09 },
  { s: 0.7845, pos: [-0.35, -53.6, -478], look: [1.15, -53.1, -486], focus: 6.4, ap: 0.09 },
  { s: 0.7955, pos: [-0.2, -53.5, -479.2], look: [1.3, -53, -486], focus: 6.4, ap: 0.09 },
  // it stops in front of the gate and watches the fist go in, then follows
  { s: 0.7988, pos: [-0.7, -50.4, -497.5], look: [0.1, -47.4, -521], focus: 5.4, ap: 0.09 },
  { s: 0.8035, pos: [0.3, -49.1, -501.5], look: [0, -47, -521], roll: 0.012, focus: 5.4, ap: 0.09 },
  { s: 0.807, pos: [0, -46.6, -517], look: [0, -46.6, -541], focus: 5.4, ap: 0.09 },
  { s: 0.822, pos: [0, -45.8, -556], look: [0, -45.6, -610], focus: 5.4, ap: 0.09 },
  { s: 0.855, pos: [0.2, -45.4, -640], look: [0, -44.6, -700], roll: 0.08, focus: 5.4, ap: 0.09 },
  { s: 0.888, pos: [0, -43.6, -724], look: [0, -42, -790], roll: 0.2, focus: 5.4, ap: 0.09 },
  { s: 0.914, pos: [0, -40, -800], look: [0, -38.5, -860], roll: 0.1, focus: 5.4, ap: 0.09 },
  { s: 0.94, pos: [0, -38, -868], look: [0, -38, -900], roll: 0, focus: 12, ap: 0.06 },
  { s: 0.972, pos: [0.6, -38.2, -874], look: [0.4, -38, -900], roll: -0.02, focus: 10, ap: 0.06 },
  { s: 1, pos: [1.2, -39.6, -881], look: [0.6, -38.6, -900], roll: -0.05, focus: 7, ap: 0.06 },
];

const FLAT = (() => {
  let fov = 42, focus = 10, ap = 0.5;
  return CAM.map((k) => { fov = k.fov ?? fov; focus = k.focus ?? focus; ap = k.ap ?? 0.5; return { s: k.s, v: [...k.pos, ...k.look, fov, k.roll ?? 0, focus, ap] }; });
})();
const TAN = FLAT.map((k, i) => k.v.map((_, c) => {
  const a = FLAT[Math.max(0, i - 1)], b = FLAT[Math.min(FLAT.length - 1, i + 1)];
  if (i === 0 || i === FLAT.length - 1) return 0;
  // one-sided slopes of opposite sign mean a turning point: rest there instead of overshooting
  const l = (k.v[c] - a.v[c]) / (k.s - a.s), r = (b.v[c] - k.v[c]) / (b.s - k.s);
  return l * r <= 0 ? 0 : (2 * l * r) / (l + r);
}));

const out = new Array<number>(10).fill(0);
/** Camera state at scroll position s: pos(3) look(3) fov roll focus aperture */
export function cameraAt(s: number) {
  s = clamp(s);
  let i = 0;
  while (i < FLAT.length - 2 && s > FLAT[i + 1].s) i++;
  const a = FLAT[i], b = FLAT[i + 1], h = b.s - a.s, t = clamp((s - a.s) / h), t2 = t * t, t3 = t2 * t;
  for (let c = 0; c < 10; c++) out[c] = (2 * t3 - 3 * t2 + 1) * a.v[c] + (t3 - 2 * t2 + t) * h * TAN[i][c] + (-2 * t3 + 3 * t2) * b.v[c] + (t3 - t2) * h * TAN[i + 1][c];
  return out;
}

/* ------------------------------ atmosphere ------------------------------ */

type C3 = [number, number, number];
export interface Air { top: C3; mid: C3; low: C3; fog: C3; dens: number; rim: C3; sky: C3; hemi: number; dustA: C3; dustB: C3; dust: number; bloom: number; exposure: number; }
const air = (a: Partial<Air>): Air => ({ top: [0, 0, 0], mid: [0, 0, 0], low: [0, 0, 0], fog: [0, 0, 0], dens: 0.02, rim: [0.3, 0.02, 0.01], sky: [0.2, 0.22, 0.3], hemi: 0.3, dustA: [1, 0.08, 0.04], dustB: [1, 0.55, 0.35], dust: 1, bloom: 0.5, exposure: 1, ...a });

export const AIR = {
  knot: air({ top: [0.008, 0.003, 0.008], mid: [0.034, 0.003, 0.008], low: [0.006, 0.002, 0.005], fog: [0.02, 0.0022, 0.006], dens: 0.028, sky: [0.3, 0.34, 0.5], hemi: 0.5, dust: 2.6 }),
  fall: air({ fog: [0.002, 0.002, 0.002], dens: 0.024, hemi: 0.05, dustB: [0.6, 1, 0.8], dust: 0.5 }),
  yard: air({ top: [0.002, 0.03, 0.01], mid: [0.006, 0.12, 0.034], low: [0.002, 0.03, 0.01], fog: [0.004, 0.075, 0.022], dens: 0.036, rim: [0.02, 0.24, 0.08], sky: [0.35, 0.8, 0.5], hemi: 0.42, dustA: [0.3, 1, 0.5], dustB: [0.8, 1, 0.9], dust: 0.9, bloom: 0.46 }),
  desert: air({ top: [0.03, 0.001, 0.001], mid: [0.6, 0.014, 0.003], low: [0.09, 0.005, 0.003], fog: [0.26, 0.009, 0.003], dens: 0.019, rim: [0.7, 0.05, 0.015], sky: [0.7, 0.2, 0.14], hemi: 0.5, dustA: [1, 0.3, 0.1], dustB: [1, 0.75, 0.4], dust: 1.3, bloom: 0.42 }),
  work: air({ top: [0.02, 0.001, 0.003], mid: [0.15, 0.004, 0.008], low: [0.03, 0.002, 0.004], fog: [0.075, 0.002, 0.005], dens: 0.026, rim: [0.5, 0.03, 0.02], sky: [0.5, 0.3, 0.4], hemi: 0.3, dust: 1.5, bloom: 0.4 }),
  dusk: air({ top: [0.024, 0.026, 0.031], mid: [0.085, 0.088, 0.098], low: [0.03, 0.03, 0.034], fog: [0.04, 0.041, 0.047], dens: 0.0088, rim: [0.1, 0.1, 0.16], sky: [0.7, 0.74, 0.95], hemi: 0.62, dustA: [1, 0.6, 0.5], dustB: [0.9, 0.9, 1], dust: 0.6, bloom: 0.42 }),
  tunnel: air({ mid: [0.012, 0.0008, 0.0008], fog: [0.006, 0.0005, 0.0005], dens: 0.011, rim: [0.55, 0.03, 0.015], sky: [0.7, 0.4, 0.45], hemi: 0.42, dust: 0.9 }),
  stars: air({ top: [0.001, 0.001, 0.003], mid: [0.002, 0.002, 0.006], fog: [0.001, 0.001, 0.003], dens: 0.008, rim: [0.14, 0.05, 0.08], sky: [0.7, 0.7, 0.95], hemi: 0.5, dustB: [0.8, 0.85, 1], dust: 0.5 }),
  dawn: air({ top: [0.07, 0.028, 0.03], mid: [0.085, 0.08, 0.082], low: [0.025, 0.025, 0.027], fog: [0.06, 0.055, 0.057], dens: 0.012, rim: [0.2, 0.08, 0.08], hemi: 0.5, dustA: [1, 0.8, 0.8], dustB: [1, 1, 1], dust: 0.8, bloom: 0.5 }),
};
const TIMES: Array<[number, Air]> = [
  // AIR.knot fills the first world, on the near side of the portal
  [0, AIR.yard], [0.205, AIR.yard], [0.232, AIR.desert], [0.34, AIR.desert], [0.366, AIR.fall], [0.392, AIR.work],
  // AIR.work stays on the near side of the planet
  [0.62, AIR.work], [0.64, AIR.dusk], [0.804, AIR.dusk], [0.813, AIR.tunnel], [0.89, AIR.tunnel], [0.912, AIR.stars], [0.97, AIR.stars], [0.995, AIR.dawn],
];

export function airAt(s: number, into: Air) {
  let i = 0;
  while (i < TIMES.length - 2 && s > TIMES[i + 1][0]) i++;
  const [a, A] = TIMES[i], [b, B] = TIMES[i + 1], t = smoothstep(a, b, s);
  (Object.keys(A) as Array<keyof Air>).forEach((k) => {
    const x = A[k], y = B[k];
    if (typeof x === 'number') (into[k] as number) = x + ((y as number) - x) * t;
    else for (let c = 0; c < 3; c++) (into[k] as C3)[c] = x[c] + ((y as C3)[c] - x[c]) * t;
  });
  return into;
}
export const newAir = () => air({});

const bump = (s: number, a: number, m: number, b: number) => smoothstep(a, m, s) * (1 - smoothstep(m, b, s));
/** Heat-haze distortion between worlds */
export const warpAt = (s: number) => 0.18 * bump(s, 0.08, 0.0965, 0.114) + 0.75 * bump(s, 0.336, 0.357, 0.378) + 0.35 * bump(s, 0.208, 0.222, 0.236) + 0.6 * bump(s, 0.8035, 0.808, 0.82);
/** Full-frame red flash: the planet blowing apart, then the gate */
export const flashAt = (s: number) => Math.max(0.42 * bump(s, 0.656, 0.6576, 0.6615), bump(s, 0.8042, 0.808, 0.823));
