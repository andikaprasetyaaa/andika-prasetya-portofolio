import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../../lib/math';
import { CHAPTERS, JOBS, WORKS } from '../content';
import { U, dust, filament } from './kit';
import { GLSL_NOISE } from './noise';
import type { Door } from './doors';
import { loadFist } from './fist';
import { AIR, GROUND, PLANET, PORTAL, airAt, cameraAt, flashAt, newAir, threadCurve, warpAt, type Air } from './path';
import { BLOWS, blowAt, type Planet } from './planet';
import type { Portal } from './portal';
import { Post } from './post';
import { Punch } from './punch';
import { Ripple } from './ripple';
import { beyondSet, knotSet, ringSet, workSet, worldSet, yardSet, type Hand, type StorySet } from './sets';

export interface FrameInfo { s: number; velocity: number; /** index of the project screen under the pointer, or -1 */ hot: number; project: (i: number) => { x: number; y: number; on: boolean }; }
export interface EngineOptions { high: boolean; still: boolean; onFrame: (f: FrameInfo) => void; /** The fist lands; force 0..1.6 */ onBlow?: (force: number) => void; /** It goes for a door or the gate */ onSwing?: () => void; }

const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

export class Engine {
  target = 0;
  s = 0;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.1, 900);
  private post: Post;
  private ripple: Ripple;
  private hand: Hand = { aspect: 1, x: 0, y: 0, ray: new THREE.Ray(), live: false, dt: 0.016, hot: -1, ages: [...JOBS, 'gate'].map(() => -1) };
  private caster = new THREE.Raycaster();
  private faces: THREE.Mesh[] = [];
  private sets: StorySet[] = [];
  private knot: StorySet | null = null;
  private yard: StorySet | null = null;
  private portal: Portal | null = null;
  private thread = new THREE.Group();
  private anchors: THREE.Vector3[] = [];
  private lamps: THREE.PointLight[] = [];
  private sun = new THREE.DirectionalLight(0xffffff, 1);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
  /** The burning fist that blows up the planet, leads the way, smashes the doors and sets off the gate */
  private punch: Punch | null = null;
  private doors: Door[] = [];
  private solids = { tDepth: { value: null as THREE.Texture | null }, uRes: { value: new THREE.Vector2(1, 1) } };
  private planet: Planet | null = null;
  private work: StorySet | null = null;
  private world: StorySet | null = null;
  private skyTone = new THREE.Color();
  private speck: ReturnType<typeof dust>;
  private motes = new THREE.Scene();
  private dome: THREE.ShaderMaterial;
  private air = newAir();
  private raf = 0;
  private last = 0;
  private time = 0;
  private intro = 1;
  private entered = false;
  private px = 0;
  private py = 0;
  private mx = 0;
  private my = 0;
  private pace = 0;
  private ratio = 1;
  private slow = 0;
  private dead = false;

  constructor(private canvas: HTMLCanvasElement, private opt: EngineOptions) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.post = new Post(this.renderer, opt.high);
    this.ripple = new Ripple(this.renderer);
    this.scene.fog = new THREE.FogExp2(0x000000, 0.02);
    for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffffff, 0, 40, 2); this.lamps.push(l); this.scene.add(l); }
    this.scene.add(this.sun, this.sun.target, this.hemi);

    this.dome = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false,
      uniforms: { ...U, uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uLow: { value: new THREE.Color() } },
      vertexShader: `varying vec3 vP; void main(){ vP=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
      fragmentShader: `varying vec3 vP; uniform vec3 uTop,uMid,uLow; uniform float uTime; ${GLSL_NOISE} void main(){ vec3 d=normalize(vP); float n=fb3(d*2.2+vec3(uTime*.01)); vec3 c=mix(uMid,uTop,smoothstep(.0,.62,d.y+(n-.5)*.22)); c=mix(c,uLow,smoothstep(-.02,-.4,d.y)); gl_FragColor=vec4(c*(.72+.56*n),1.); }`,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 40, 24), this.dome);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    this.scene.add(sky);
    this.speck = dust(opt.high ? 6500 : 2200);
    this.motes.add(this.speck.points);
    this.speck.uniforms.tDepth.value = this.post.depth;
    this.solids.tDepth.value = this.post.depth;
  }

  /** Builds the world in slices so the gate can show progress. */
  async build(progress: (v: number) => void) {
    const q = { high: this.opt.high, renderer: this.renderer };
    // the story can be told without it, so a failed download only costs the fist: the doors then simply stay whole
    const shape = loadFist().catch((e) => { console.warn('The fist could not be loaded:', e); return null; });
    const steps: Array<() => void | Promise<void>> = [
      () => { this.thread = filament(threadCurve, this.opt.high ? 2600 : 1500, 0.062).group; this.scene.add(this.thread); },
      () => {
        const k = knotSet(q);
        this.knot = k;
        this.portal = k.portal;
        this.portal.uniforms.tBeyond.value = this.post.beyond.texture;
        this.portal.uniforms.tBeyondZ.value = this.post.beyond.depthTexture;
        this.portal.sparkDepth.value = this.post.depth;
        this.motes.add(this.portal.sparks);
        this.add(k);
      },
      () => { this.yard = yardSet(q); this.add(this.yard); },
      () => { const r = ringSet(q); this.anchors = r.anchors; this.add(r); },
      () => { const w = workSet(q); this.faces = w.faces; this.planet = w.planet; this.work = w; this.planet.view.tBeyond.value = this.post.beyond.texture; this.planet.view.tBeyondZ.value = this.post.beyond.depthTexture; this.add(w); },
      () => { const w = worldSet(q); this.world = w; this.doors = w.doors; this.add(w); },
      () => { this.add(beyondSet(q)); },
      async () => {
        const parts = await shape;
        if (!parts || this.dead) return;
        const p = new Punch({ shape: parts, doors: this.doors, solids: this.solids, coarse: { tDepth: this.solids.tDepth, uRes: { value: this.post.fireSize } }, high: this.opt.high, still: this.opt.still, onBlow: this.blow, onSwing: () => this.opt.onSwing?.() });
        this.punch = p;
        this.hand.ages = p.ages;
        this.scene.add(p.group, p.lamp);
        this.motes.add(p.dust);
      },
    ];
    for (let i = 0; i < steps.length; i++) {
      if (this.dead) return;
      await steps[i]();
      progress(((i + 1) / steps.length) * 0.9);
      await breathe();
    }
    this.resize();
    // compile everything while the gate is still closed, so no chapter hitches on arrival
    this.sets.forEach((k) => { k.group.visible = true; });
    await this.renderer.compileAsync(this.scene, this.camera).catch(() => undefined);
    for (const k of [0.02, 0.07, 0.17, 0.3, 0.44, 0.49, 0.55, 0.6, 0.645, 0.665, 0.69, 0.745, 0.768, 0.79, 0.8, 0.85, 0.95]) { if (this.dead) return; if (k > 0.7) this.punch?.rehearse(); this.place(k, 0.016); this.post.render(this.scene, this.camera, this.motes, this.punch?.fire); await breathe(); }
    this.punch?.reset();
    progress(1);
  }

  private add(k: StorySet) { this.sets.push(k); this.scene.add(k.group); }

  start() {
    window.addEventListener('resize', this.resize);
    window.addEventListener('pointermove', this.pointer, { passive: true });
    window.addEventListener('pointerdown', this.press, { passive: true });
    document.documentElement.addEventListener('pointerleave', this.leave);
    this.last = performance.now();
    const loop = (now: number) => { this.raf = requestAnimationFrame(loop); this.tick(now); };
    this.raf = requestAnimationFrame(loop);
  }

  enter(instant = false) { this.entered = true; if (instant) { this.intro = 0; this.s = this.target; } }

  private pointer = (e: PointerEvent) => {
    this.mx = (e.clientX / innerWidth) * 2 - 1;
    this.my = (e.clientY / innerHeight) * 2 - 1;
    this.hand.live = e.pointerType !== 'touch';
    if (!this.opt.still) this.ripple.stir(e.clientX / innerWidth, 1 - e.clientY / innerHeight);
  };
  private press = (e: PointerEvent) => this.drop(e.clientX, e.clientY, 0.055, 1);
  private leave = () => { this.hand.live = false; };
  /** A blow rings through the whole picture, starting where it landed */
  private blow = (force: number, at: THREE.Vector3) => {
    const p = this.v.copy(at).project(this.camera);
    if (p.z < 1 && !this.opt.still) this.ripple.drop(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, 0.07 + force * 0.03, 0.5 + force * 0.5);
    this.opt.onBlow?.(force);
  };
  /** Let a drop fall on the picture, in CSS pixels */
  drop(x: number, y: number, size = 0.045, force = 0.5) { if (!this.opt.still) this.ripple.drop(x / innerWidth, 1 - y / innerHeight, size, force); }

  resize = () => {
    const w = innerWidth, h = innerHeight;
    if (this.ratio === 1) this.ratio = Math.min(devicePixelRatio, this.opt.high ? 1.5 : 1.1);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    const W = Math.floor(w * this.ratio), H = Math.floor(h * this.ratio);
    this.post.resize(W, H);
    this.post.lens.uPxY.value = 1 / h;
    this.ripple.resize(w / h);
    this.post.lens.uRipplePx.value.set(1 / Math.round((w / h) * 220), 1 / 220);
    this.speck.uniforms.uRes.value.set(W, H);
    this.portal?.uniforms.uRes.value.set(W, H);
    this.planet?.view.uRes.value.set(W, H);
    this.solids.uRes.value.set(W, H);
    U.uPx.value = H;
    this.camera.aspect = w / h;
  };

  private tick(now: number) {
    const raw = (now - this.last) / 1000;
    this.last = now;
    if (document.hidden) return;
    const dt = Math.min(raw, 0.05);
    // drop resolution if the machine cannot hold roughly 45 fps
    if (raw > 0.024 && raw < 0.2) { if (++this.slow > 80 && this.ratio > 0.75) { this.ratio = Math.max(0.75, this.ratio * 0.82); this.slow = 0; this.resize(); } } else this.slow = Math.max(0, this.slow - 1);
    this.time += this.opt.still ? 0 : dt;
    const before = this.s;
    this.s = this.opt.still ? this.target : damp(this.s, this.target, 4.6, dt);
    this.pace = damp(this.pace, Math.abs(this.s - before) / Math.max(dt, 0.001), 6, dt);
    if (this.entered) this.intro = damp(this.intro, 0, 1.5, dt);
    this.place(this.s, dt);
    this.ripple.update(raw < 0.2 ? raw : dt);
    this.post.lens.tRipple.value = this.ripple.texture;
    this.post.lens.uRipple.value = this.ripple.still ? 0 : 1;
    this.post.render(this.scene, this.camera, this.motes, this.punch?.fire);
    this.opt.onFrame({ s: this.s, hot: this.hand.hot, velocity: (this.s - before) / Math.max(dt, 0.001), project: this.project });
  }

  private v = new THREE.Vector3();
  private project = (i: number) => {
    const p = this.v.copy(this.anchors[i] ?? this.v.set(0, 0, 0)).project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight, on: p.z < 1 };
  };

  private tip = new THREE.Vector2();
  private rel = new THREE.Vector3();

  private place(s: number, dt: number) {
    const t = this.time, k = cameraAt(s), cam = this.camera, punch = this.punch;
    U.uTime.value = t;
    punch?.step(s, dt);
    const jolt = this.opt.still || !punch ? 0 : punch.jolt;
    // camera
    this.px = damp(this.px, this.mx, 2.6, dt);
    this.py = damp(this.py, this.my, 2.6, dt);
    const reach = clamp(k[8] / 14, 0.12, 1);
    cam.position.set(k[0], k[1], k[2] + this.intro * 13);
    cam.up.set(Math.sin(k[7]), Math.cos(k[7]), 0);
    cam.lookAt(k[3], k[4], k[5]);
    cam.updateMatrixWorld();
    this.rel.set(this.px * 0.8 * reach + Math.sin(t * 0.37) * 0.1 * reach, -this.py * 0.5 * reach + Math.sin(t * 0.29 + 1) * 0.08 * reach, 0).applyQuaternion(cam.quaternion);
    cam.position.add(this.rel);
    cam.rotateY(-this.px * 0.022);
    cam.rotateX(-this.py * 0.014);
    // the picture shakes with every blow; at the planet only while the story is moving
    const shake = (this.opt.still ? 0 : blowAt(s) * clamp(this.pace * 90) * 0.02) + jolt * 0.021;
    if (shake > 0) { cam.rotateX(Math.sin(t * 61) * shake); cam.rotateZ(Math.sin(t * 47 + 2) * shake * 1.3); cam.rotateY(Math.sin(t * 53 + 4) * shake * 0.8); cam.translateZ(jolt * 0.5); }
    const a = cam.aspect, wide = a < 0.75 ? 1.72 : a < 1.1 ? 1.22 : 1;
    cam.fov = (Math.atan(Math.tan((k[6] * Math.PI) / 360) * wide) * 360) / Math.PI + jolt * 2.4;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    // Two openings lead from one world into the next: the portal and the hole that the planet leaves. On the near side of
    // each, the first world is drawn and the second one shows through the opening. Past its plane only the second
    // is left; by then the opening already fills the frame.
    const portal = s < 0.2 && cam.position.z > PORTAL.z + 0.25, space = s > 0.55 && s < 0.8 && cam.position.z > PLANET.z - 0.28;
    const A = portal ? AIR.knot : space ? AIR.work : airAt(s, this.air);
    // dust and glow belong to both worlds, so they change over gradually
    const second = s > 0.4, from = second ? AIR.work : AIR.knot, to = second ? AIR.dusk : AIR.yard;
    const mixing = portal || space || s < 0.13 || (second && s < 0.72), cross = second ? smoothstep(0.7, 0.72, s) : smoothstep(0.086, 0.11, s);
    const D = mixing ? from : A, E = mixing ? to : A, dusty = this.speck.uniforms;
    dusty.uA.value.setRGB(...D.dustA).lerp(this.skyTone.setRGB(...E.dustA), cross);
    dusty.uB.value.setRGB(...D.dustB).lerp(this.skyTone.setRGB(...E.dustB), cross);
    dusty.uAmt.value = D.dust + (E.dust - D.dust) * cross;

    // where the pointer meets the world
    const hand = this.hand;
    hand.aspect = cam.aspect;
    hand.x = this.px;
    hand.y = this.py;
    hand.dt = dt;
    this.caster.setFromCamera(this.tip.set(this.mx, -this.my), cam);
    hand.ray.copy(this.caster.ray);
    const down = hand.ray.direction.y < -0.01 ? (GROUND + 0.5 - hand.ray.origin.y) / hand.ray.direction.y : 1e3;
    hand.ray.at(clamp(down, 1, k[8] * 1.15), this.v);
    const T = U.uTouch.value;
    T.w = damp(T.w, hand.live && !this.opt.still ? 1 : 0, 5, dt);
    if (Math.hypot(T.x - this.v.x, T.z - this.v.z) > 40) T.set(this.v.x, this.v.y, this.v.z, T.w);
    else { T.x = damp(T.x, this.v.x, 7, dt); T.y = damp(T.y, this.v.y, 7, dt); T.z = damp(T.z, this.v.z, 7, dt); }
    const at = WORKS.findIndex((w) => s >= w.show[0] && s <= w.show[1]);
    hand.hot = at >= 0 && hand.live && this.faces[at]?.parent?.visible && this.caster.intersectObject(this.faces[at]).length ? at : -1;

    punch?.pose(s, t, dt, cam, this.px, this.py, A, s > BLOWS[1] - 0.0014 && s < 0.945);

    // stage
    if (portal) this.portal?.update(s, cam.position.z - PORTAL.z);
    const next = portal && this.portal?.group.visible ? this.yard : space && s > BLOWS[2] - 0.002 ? this.world : null;
    if (next) {
      const seen = punch?.group.visible;
      if (punch) punch.group.visible = false;
      this.sets.forEach((k) => { k.group.visible = k === next; });
      this.thread.visible = true;
      next.update?.(s, t, hand);
      this.dress(next === this.yard ? AIR.yard : AIR.dusk, next, s);
      this.post.renderBeyond(this.scene, cam);
      if (punch) punch.group.visible = !!seen;
    }
    this.thread.visible = !portal;
    if (this.portal) this.portal.sparks.visible = portal && this.portal.group.visible;
    let lead: StorySet | undefined;
    for (const set of this.sets) {
      const on = portal ? set === this.knot : space ? set === this.work : set !== this.knot && (set !== this.work || s < 0.6) && s >= set.range[0] && s <= set.range[1];
      set.group.visible = on;
      if (!on) continue;
      lead = set;
      set.update?.(s, t, hand);
    }
    this.dress(A, lead, s);

    // lens
    const L = this.post.lens;
    L.uTime.value = t;
    // a little less glow while the tear is open, so the world inside stays clear
    L.uBloom.value = (D.bloom + (E.bloom - D.bloom) * cross) * (1 - 0.32 * smoothstep(0.045, 0.07, s) * (1 - smoothstep(0.086, 0.11, s)));
    // a blow makes the fire itself flare, rather than whitening the whole frame
    const flare = this.opt.still || !punch ? 0 : punch.flash;
    L.uBloom.value *= 1 + flare * 3.2;
    L.uExposure.value = A.exposure * (1 + flare * 0.7);
    L.uWarp.value = this.opt.still ? 0 : warpAt(s) + jolt * 0.1;
    // red at the planet and the gate, white hot when a door is hit
    const red = flashAt(s) * (this.opt.still ? 0.4 : 0.92), white = flare * 0.13;
    L.uFlash.value = Math.max(red, white);
    L.uFlashColor.value.setRGB(1, 0.05, 0.02).lerp(this.hot, white / (red + white + 1e-4));
    L.uFade.value = 0;
    L.uFringe.value = 0.0026 + warpAt(s) * 0.006 + jolt * 0.009;
    this.post.focus.uFocus.value = k[8] + this.intro * 13;
    this.post.focus.uAperture.value = k[9];
  }

  private hot = new THREE.Color(1.5, 0.75, 0.3);

  /** Sky, fog and lights of one world */
  private dress(A: Air, lead: StorySet | undefined, s: number) {
    const cam = this.camera, fog = this.scene.fog as THREE.FogExp2;
    this.dome.uniforms.uTop.value.setRGB(...A.top);
    this.dome.uniforms.uMid.value.setRGB(...A.mid);
    this.dome.uniforms.uLow.value.setRGB(...A.low);
    U.uFog.value.setRGB(...A.fog);
    U.uDens.value = A.dens;
    U.uRim.value.setRGB(...A.rim);
    fog.color.setRGB(...A.fog);
    fog.density = A.dens;
    this.hemi.color.setRGB(...A.sky);
    this.hemi.groundColor.setRGB(...A.fog);
    this.hemi.intensity = A.hemi;
    if (!lead) return;
    lead.lamps.forEach((l, i) => {
      const L = this.lamps[i];
      L.color.copy(l.c);
      L.intensity = l.i;
      L.distance = l.d;
      if (l.p.lengthSq() === 0) L.position.copy(this.v.set(i === 1 ? 1.5 : i === 0 ? 1.3 : -0.5, i === 0 ? -1.5 : i === 1 ? (s > 0.8 ? 2.6 : -1.5) : 3, i === 2 ? -2.5 : -4.4).applyQuaternion(cam.quaternion).add(cam.position));
      else L.position.copy(l.p);
    });
    this.sun.color.copy(lead.key.c);
    this.sun.intensity = lead.key.i;
    this.sun.position.copy(cam.position).addScaledVector(lead.key.dir, 40);
    this.sun.target.position.copy(cam.position);
    this.sun.target.updateMatrixWorld();
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('pointermove', this.pointer);
    window.removeEventListener('pointerdown', this.press);
    document.documentElement.removeEventListener('pointerleave', this.leave);
    this.ripple.dispose();
    [this.scene, this.motes, ...(this.punch ? [this.punch.fire] : [])].forEach((world) => world.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => { (x as THREE.MeshBasicMaterial).map?.dispose(); x.dispose(); });
    }));
    this.post.dispose();
    this.renderer.dispose();
  }
}

export const chapterAt = (s: number) => { let i = -1; CHAPTERS.forEach((c, k) => { if (s >= c.at) i = k; }); return i; };
