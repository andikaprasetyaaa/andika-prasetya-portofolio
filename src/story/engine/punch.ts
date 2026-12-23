import * as THREE from 'three';
import { clamp, damp, lerp, mulberry32, smoothstep } from '../../lib/math';
import { JOBS } from '../content';
import { HOLD, target, type Door } from './doors';
import { buildBlast, buildFlame, type Solids } from './fire';
import { buildFist, type FistShape } from './fist';
import { U } from './kit';
import { GATE, PLANET, hills, type Air } from './path';
import { BLOWS, RADIUS, blastAt } from './planet';
import { buildSparks } from './sparks';

/* The burning fist as an actor. It blows up the planet it sits in, leads the way, smashes the door of every job, and flies into the gate at the end, which explodes.
   Everything up to a blow follows the scroll. The blow itself runs on the clock, so it always lands with full force. */

/** Moments on the story line at which it goes for each door, and last for the gate */
export const STRIKES = [...JOBS.map((j) => j.show[0] + 0.0055), 0.7988];
const LAST = JOBS.length;
/** Seconds from the wound-up pose to the target, and until it is back beside the lens */
const LUNGE = STRIKES.map((_, i) => (i < LAST ? 0.17 : 0.32)), HOME = 1.35;
/** How much further down the line a target lies behind the lens */
const GONE = STRIKES.map((_, i) => (i < LAST ? 0.0125 : 0.0092));
/** An age at which nothing moves any more */
const OVER = 60;
/** How far the knuckles stand in front of the middle of the hand, and how large the fist is when it lands */
const REACH = 1.02, FULL = 0.98;
const POWER = [1, 1.08, 1.35, 1.6];
/** Size of the ball of fire */
const BALL = [3, 3.24, 4.05, 8.6];

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const bump = (x: number, a: number, m: number, b: number) => smoothstep(a, m, x) * (1 - smoothstep(m, b, x));
interface Rig { p: THREE.Vector3; q: THREE.Quaternion; k: number; }

export interface PunchOptions { shape: FistShape; doors: Door[]; /** For what is drawn at full size, and for the fire on its smaller canvas */ solids: Solids; coarse: Solids; high: boolean; still: boolean; /** A blow lands; force 0..1.6 */ onBlow: (force: number, at: THREE.Vector3) => void; /** It goes for a door or the gate */ onSwing: () => void; }

export class Punch {
  /** Part of the solid world */
  readonly group = new THREE.Group();
  readonly lamp = new THREE.PointLight(new THREE.Color(1, 0.4, 0.11), 0, 34, 2);
  /** Drawn after the depth of field: the flames, and the sparks that fly off them */
  readonly fire = new THREE.Scene();
  readonly dust: THREE.Object3D;
  /** Seconds since each door and then the gate was hit; below zero while it stands */
  readonly ages = LUNGE.map((k) => -k);
  /** What a blow does to the picture, 0..1.6, fading by itself */
  jolt = 0;
  flash = 0;
  private fist: ReturnType<typeof buildFist>;
  private flame: ReturnType<typeof buildFlame>;
  private sparks: ReturnType<typeof buildSparks>;
  private blasts: Array<ReturnType<typeof buildBlast>>;
  /** Which way each blow goes; worked out in the first moment of the swing */
  private ways = STRIKES.map(() => V(0, 0, -1));
  private fresh = STRIKES.map(() => false);
  private wind = 0;
  private blaze = 0;
  private was = 0;
  private owed = 0;
  private speed = V();
  private before = V();
  private at: Rig = { p: V(), q: new THREE.Quaternion(), k: 1 };
  private to: Rig = { p: V(), q: new THREE.Quaternion(), k: 1 };
  private bend = new THREE.Vector2();
  private r = mulberry32(77);
  private a = V();
  private b = V();
  private c = V();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private sky = new THREE.Color();
  private ground = new THREE.Color();

  constructor(private o: PunchOptions) {
    this.fist = buildFist(o.shape, o.high);
    this.flame = buildFlame(o.shape, o.coarse, o.high);
    this.sparks = buildSparks(o.solids, o.high ? 1100 : 420, (x, z) => (z < -304 && z > -530 ? hills(x, z) : -1e3));
    this.blasts = [...STRIKES, 0].map(() => buildBlast(o.coarse, o.high));
    this.group.add(this.fist.group);
    this.dust = this.sparks.mesh;
    this.fire.add(this.flame.mesh, ...this.blasts.map((k) => k.mesh));
  }

  /** The point it aims at */
  private aim(i: number, out: THREE.Vector3) { return i < LAST ? target(this.o.doors[i], out) : out.copy(GATE); }

  /** The clock of the blows: real time once a target is reached, and quickly backwards when the visitor scrolls up */
  step(s: number, dt: number) {
    const fade = Math.exp(-dt * 7);
    this.jolt *= fade;
    this.flash *= Math.exp(-dt * 15);
    this.blaze = damp(this.blaze, 0, 1.6, dt);
    STRIKES.forEach((m, i) => {
      const was = this.ages[i], start = -LUNGE[i], gate = i === LAST;
      let age = was;
      // whoever rushes on gets a faster blow, and none at all once the target lies behind the lens
      if (s > m) age = was < HOLD ? (this.o.still || s > m + GONE[i] ? OVER : was + dt * (1 + 5 * smoothstep(0, GONE[i], s - m))) : Math.min(OVER, was + dt);
      else if (was > start) age = this.o.still ? start : Math.max(start, Math.min(was, 2.2) - dt * 3.2);
      this.ages[i] = age;
      if (age <= was || age > 1.5) return;
      this.aim(i, this.a);
      if (was <= start) { this.fresh[i] = true; this.blaze = 1; this.o.onSwing(); }
      if (was < 0 && age >= 0) { this.jolt = 0.5 * POWER[i]; this.flash = 0.14; this.sparks.burst(this.a, this.b.copy(this.ways[i]).multiplyScalar(-0.5), this.o.high ? 70 : 30, 9, 1, 0.2); }
      if (was < HOLD && age >= HOLD) { this.jolt = POWER[i]; this.flash = gate ? 0.6 : 0.4; this.sparks.burst(this.a, gate ? this.b.set(0, 0.2, 0.75) : this.b.copy(this.ways[i]).multiplyScalar(0.55).add(this.c.set(-0.1, 0.12, 0.3)), (this.o.high ? 380 : 150) * (gate ? 1.7 : 1), 17 * POWER[i], 0.95, gate ? 3 : 0.7); this.o.onBlow(POWER[i], this.a); }
    });
    // the planet is struck from the inside: fire spits out of the cracks, and the last blow opens it
    if (!this.o.still && s > this.was) BLOWS.forEach((m, i) => {
      if (this.was >= m || s < m || s > m + 0.02) return;
      const last = i === BLOWS.length - 1;
      this.sparks.burst(this.a.copy(PLANET).setZ(PLANET.z + (last ? 1 : RADIUS + 0.2)), this.b.set(0, 0.1, last ? 0.9 : 0.6), (last ? 420 : 110) * (this.o.high ? 1 : 0.4), last ? 19 : 9, last ? 0.9 : 1.1, last ? 2.2 : 1.4);
      this.o.onBlow(0.45 + i * 0.35, this.a);
    });
    this.was = s;
  }

  /** Turns so that the knuckles look along `way`, thumb up */
  private face(out: THREE.Quaternion, way: THREE.Vector3, roll: number) {
    const z = this.a.copy(way).normalize(), x = this.b.set(0, 1, 0).cross(z).normalize(), y = this.c.crossVectors(z, x);
    out.setFromRotationMatrix(this.m.makeBasis(x, y, z));
    if (roll) out.multiply(this.q.setFromAxisAngle(this.c.set(0, 0, 1), roll));
  }

  /** Puts the fist, its flames and its light in place. The camera has to be final. `on`: whether it is part of the story here. */
  pose(s: number, t: number, dt: number, cam: THREE.PerspectiveCamera, px: number, py: number, A: Air, on: boolean) {
    const { at, to, ages, o } = this, still = o.still, eye = cam.position, turn = cam.quaternion;
    const wide = clamp(cam.aspect / 1.5, 0.2, 1), phone = cam.aspect < 0.8;
    const b = blastAt(s), rush = 1 - Math.exp(-b * 9), guide = smoothstep(0.6885, 0.7045, s), gate = bump(s, 0.8035, 0.808, 0.82), tunnel = smoothstep(0.806, 0.822, s), away = smoothstep(0.888, 0.94, s);
    // it winds up just before a door, never faster than an arm could
    const next = STRIKES.findIndex((m, i) => s > m - 0.0046 && s < m + GONE[i] && ages[i] < 0.35), pull = next < 0 ? 0 : smoothstep(STRIKES[next] - (next < LAST ? 0.0044 : 0.0024), STRIKES[next] - (next < LAST ? 0.0006 : 0.0003), s);
    this.wind = still ? 0 : damp(this.wind, pull, pull > this.wind ? 9 : 5, dt);
    const w = this.wind, over = next === 1 ? w : 0, lift = phone ? smoothstep(0.732, 0.74, s) * (1 - smoothstep(0.797, 0.805, s)) : 0;

    // beside the lens, pointing at what comes next
    const way = V(lerp(0.8, 0.46, tunnel) * (1 - gate), 0.03 + 0.05 * tunnel - lift * 0.3, -0.6 - 0.28 * tunnel - 0.4 * gate);
    at.p.set((-1.28 + 0.3 * tunnel) * wide * (1 - gate) * (1 - away * 0.96) - lift * 0.3 + px * 0.3, 0.2 + lift * 1.6 + 0.24 * tunnel + Math.sin(t * 1.7) * 0.045 - py * 0.18 - 0.12 * gate, -5.4 - gate * 3.4 - away * away * 46);
    at.k = 0.62 * (1 - lift * 0.22) * (1 - 0.1 * tunnel);
    // wound up: pulled far to the side, so the blow crosses the picture and the hand stays in sight
    at.p.lerp(this.a.set((-2.95 + over * 0.8) * wide - lift * 0.1, 0.5 + over * 1.25 * (1 - lift) + lift * 1.6, -6 + lift * 1.2), w);
    at.p.x += Math.sin(t * 43) * 0.012 * w;
    at.p.y += Math.sin(t * 51 + 1) * 0.012 * w;
    at.k = lerp(at.k, 0.8 * (1 - lift * 0.3), w);
    at.p.applyQuaternion(turn).add(eye);
    way.applyQuaternion(turn);
    if (w > 0.001 && next >= 0) way.lerp(this.aim(next, this.a).sub(at.p).normalize(), w);
    this.face(at.q, way, Math.sin(t * 0.9) * 0.05 - over * 0.7);

    // before that: knuckles through the crust with the second blow, and straight at the visitor with the third
    if (guide < 1) {
      const out = 6.1 * smoothstep(BLOWS[1] - 0.0012, BLOWS[1] + 0.0003, s) - 0.8 * smoothstep(BLOWS[1] + 0.002, BLOWS[2] - 0.001, s);
      to.p.set(PLANET.x + 0.1, PLANET.y - 0.05 - (1 - rush) * 0.15 + Math.sin(t * 0.8) * 0.05 * rush, PLANET.z + lerp(out - 1.5, 4.7, rush) + 2.4 * bump(b, 0, 0.07, 0.34));
      this.face(to.q, V(0.2, 0.17, 1).applyQuaternion(turn).lerp(this.a.set(0.12, 0.12, 1), 0.4), (1 - rush) * -1.4);
      to.k = 1.2 * Math.min(1, cam.aspect / 0.9 + 0.2);
      at.p.lerp(to.p, 1 - guide);
      at.q.slerp(to.q, 1 - guide);
      at.k = lerp(to.k, at.k, Math.min(1, guide * 1.35));
    }

    // the blows
    let hit = 0;
    ages.forEach((age, i) => {
      // the gate swallows it: there it stays until the lens has followed
      const into = i === LAST, long = LUNGE[i];
      if (age <= -long || (!into && age > HOME)) return;
      const pow = POWER[i], deep = age < 0 ? 0 : 0.14 * Math.min(age / HOLD, 1) + (into ? 9 : 2.2 * pow) * (1 - Math.exp(-Math.max(0, age - HOLD) * (into ? 6 : 11)));
      to.k = into ? FULL * 2.1 : FULL * (phone ? 0.8 : 1) * (0.94 + 0.06 * pow);
      this.aim(i, to.p);
      if (this.fresh[i]) { this.ways[i].subVectors(to.p, at.p).normalize(); this.fresh[i] = false; }
      // a visitor who rushes on takes the fist along: a door that is already beside the lens lets go of it
      const ahead = this.a.subVectors(to.p, eye).dot(this.c.set(0, 0, -1).applyQuaternion(turn)), k = (age < 0 ? ((age + long) / long) ** 2.3 : into ? 1 : 1 - smoothstep(0.46, HOME, age)) * smoothstep(1.5, 4.5, ahead);
      to.p.addScaledVector(this.ways[i], deep - REACH * to.k);
      this.face(to.q, this.ways[i], i === 1 ? -0.7 : 0);
      at.p.lerp(to.p, k);
      if (age > HOLD && !into) at.p.y += Math.sin(k * Math.PI) * 0.45;
      at.q.slerp(to.q, Math.min(1, k * 1.5));
      at.k = lerp(at.k, to.k, k);
      hit = Math.max(hit, age < 0 ? k : 1 - smoothstep(0.3, 1.1, age));
    });

    // from here on it leads with the other hand, whose fingers and thumb face the visitor; the change happens inside the flames
    const left = guide > 0.55, cover = bump(guide, 0.1, 0.55, 0.98) * 1.15, f = this.group;
    f.position.copy(at.p);
    f.quaternion.copy(at.q);
    f.scale.set(left ? -at.k : at.k, at.k, at.k);
    f.visible = on;
    f.updateMatrixWorld(true);

    // how it moves through the air bends the flames
    if (this.before.distanceToSquared(at.p) > 400) this.before.copy(at.p);
    this.a.subVectors(at.p, this.before).divideScalar(Math.max(dt, 0.004));
    this.speed.lerp(this.a, 1 - Math.exp(-dt * 12));
    this.a.copy(this.speed).applyQuaternion(this.q.copy(at.q).invert()).divideScalar(at.k);
    if (left) this.a.x *= -1;
    const hero = 1 - guide, fast = clamp(this.speed.length() / 30), heat = Math.max(hero * (0.6 + 0.16 * smoothstep(0, 0.02, b) - 0.36 * smoothstep(0.05, 0.34, b)), guide * (0.44 + 0.2 * tunnel), w * 0.8, hit * 0.95, this.blaze * 0.8, cover * 0.72);
    this.bend.set(clamp(-this.a.x * 0.0025, -0.05, 0.05), clamp(-this.a.y * 0.0025, -0.05, 0.05) + 0.014 + hero * 0.12);
    this.fist.update({ heat, sky: this.sky.setRGB(...A.sky).multiplyScalar(0.5), ground: this.ground.setRGB(...A.rim).multiplyScalar(0.22) });
    this.flame.mesh.visible = on;
    if (on) this.flame.update(f, eye, { heat, size: 1 + hero * 0.75 - hit * 0.12 + cover * 0.45, tail: 4 + tunnel * 1.6 + fast * 1.2 - hero * 0.6 - lift * 1.3, bend: this.bend, gain: 1, cover, aura: hero });

    // light
    const flick = still ? 1 : 0.86 + 0.1 * Math.sin(t * 23) + 0.08 * Math.sin(t * 37 + 2);
    this.lamp.position.copy(at.p).addScaledVector(this.a.copy(eye).sub(at.p).normalize(), 0.7).y += 0.35;
    this.lamp.intensity = on ? (24 + 34 * heat + hero * 40 + 1100 * this.flash) * flick : 0;
    U.uFire.value.set(at.p.x, at.p.y, at.p.z, on ? (0.35 + 0.55 * heat + 7 * this.flash) * flick : 0);

    // sparks fall off it all the time, more when it moves
    if (on && !still) {
      this.owed += dt * (o.high ? 1 : 0.4) * (55 + 170 * w + 260 * hit + 160 * fast + 160 * hero * (1 - smoothstep(0.1, 0.7, b)) + 140 * cover);
      for (; this.owed > 1; this.owed--) {
        const an = this.r() * 6.2832, R = 0.5 + this.r() * 0.45;
        this.a.set(Math.cos(an) * R, Math.sin(an) * R, -1.7 + this.r() * 1.7).applyMatrix4(f.matrixWorld).addScaledVector(this.c.subVectors(this.before, at.p), this.r());
        this.b.set(this.r() - 0.5, this.r() - 0.2, this.r() - 0.5).multiplyScalar(2.6).addScaledVector(this.speed, 0.22).addScaledVector(this.c.set(0, 0, -1).applyQuaternion(at.q), 1.5 + this.r() * 3);
        this.sparks.add(this.a, this.b, 0.35 + this.r() * 0.9, 0.009 + this.r() ** 3 * 0.024, this.r() < 0.4);
      }
    }
    this.before.copy(at.p);
    // and off the broken doors and the open gate
    if (!still && ages[LAST] > 0.3 && s < 0.8085 && this.r() < dt * 40) this.sparks.add(this.a.set((this.r() - 0.5) * 7, (this.r() - 0.5) * 11, 0.3).add(GATE), this.b.set((this.r() - 0.5) * 4, 1 + this.r() * 3, 2 + this.r() * 5), 1.4 + this.r() * 1.8, 0.014 + this.r() * 0.02, true);
    if (!still) o.doors.forEach(({ holder: door }, i) => {
      const age = ages[i];
      if (age < 0.3 || !door.visible || this.r() > dt * 16) return;
      this.sparks.add(this.a.set((this.r() - 0.5) * 3.2, this.r() * 0.8, (this.r() - 0.5) * 0.6).add(door.position), this.b.set((this.r() - 0.5) * 0.7, 1.4 + this.r() * 1.6, (this.r() - 0.5) * 0.7), 1.2 + this.r() * 1.9, 0.01 + this.r() * 0.014, true);
    });
    this.sparks.update(dt, t);

    // fire: one ball for every door and the gate, and one for the planet that follows the scroll like the planet itself
    const cut = this.a.subVectors(at.p, eye).dot(this.b.set(0, 0, -1).applyQuaternion(turn));
    ages.forEach((age, i) => this.blasts[i].update(this.aim(i, this.c).addScaledVector(this.ways[i], i < LAST ? 0.55 : -1.4), BALL[i], still ? 0 : age - HOLD, 3 + i * 5.3, eye, cut));
    this.blasts[STRIKES.length].update(this.c.copy(PLANET).setZ(PLANET.z + 0.2), 6.6, s < 0.72 ? b * 2.1 : 0, 11.7, eye, cut);
    this.fire.visible = on || this.blasts.some((k) => k.mesh.visible);
  }

  /** For the hidden warm-up: everything has to be drawn once */
  rehearse() { this.ages.fill(HOLD + 0.2); this.sparks.burst(this.at.p, V(0, 0, 1), 20, 5, 1); }
  reset() { LUNGE.forEach((k, i) => { this.ages[i] = -k; }); this.jolt = this.flash = this.blaze = this.wind = this.was = this.owed = 0; this.sparks.clear(); }
}
