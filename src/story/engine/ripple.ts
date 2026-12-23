import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { clamp } from '../../lib/math';

const STEP = 1 / 120, ROWS = 220;

/** A shallow sheet of water over the whole picture. The pointer drags a wake through it; clicks are drops. */
export class Ripple {
  private a: THREE.WebGLRenderTarget;
  private b: THREE.WebGLRenderTarget;
  private quad = new FullScreenQuad();
  private water: THREE.ShaderMaterial;
  private bank = 0;
  private aspect = 1;
  private to = new THREE.Vector2(-9, -9);
  private from = new THREE.Vector2(-9, -9);
  private drops: THREE.Vector4[] = [];
  /** Seconds of motion left; at rest the simulation is skipped entirely */
  private awake = 0;

  constructor(private renderer: THREE.WebGLRenderer) {
    const rt = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.a = rt();
    this.b = rt();
    this.water = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { tMap: { value: null }, uPx: { value: new THREE.Vector2() }, uAspect: { value: 1 }, uA: { value: new THREE.Vector2() }, uB: { value: new THREE.Vector2() }, uPush: { value: 0 }, uDrop: { value: new THREE.Vector4() } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: /* glsl */ `varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx,uA,uB; uniform float uAspect,uPush; uniform vec4 uDrop;
        float h(float x,float y){ return texture2D(tMap,vUv+vec2(x,y)*uPx).r; }
        void main(){ vec2 c=texture2D(tMap,vUv).rg; float n=(h(1.,0.)+h(-1.,0.)+h(0.,1.)+h(0.,-1.))*.2+(h(1.,1.)+h(-1.,1.)+h(1.,-1.)+h(-1.,-1.))*.05;
          float v=(c.g+(n-c.r)*.95)*.982, y=(c.r+v)*.994;
          vec2 k=vec2(uAspect,1.), p=vUv*k, a=uA*k, ba=uB*k-a; float t=clamp(dot(p-a,ba)/max(dot(ba,ba),1e-7),0.,1.); float d=length(p-a-ba*t);
          y-=uPush*exp(-d*d/.0016); float r=length(p-uDrop.xy*k); y-=uDrop.w*exp(-r*r/(uDrop.z*uDrop.z));
          gl_FragColor=vec4(clamp(y,-1.5,1.5),clamp(v,-1.5,1.5),0.,1.); }`,
    });
    this.quad.material = this.water;
  }

  get texture() { return this.a.texture; }
  get still() { return this.awake <= 0; }

  resize(aspect: number) {
    this.aspect = aspect;
    const w = Math.round(ROWS * aspect);
    [this.a, this.b].forEach((t) => t.setSize(w, ROWS));
    this.water.uniforms.uPx.value.set(1 / w, 1 / ROWS);
    this.water.uniforms.uAspect.value = aspect;
  }

  /** Pointer position in 0..1, origin bottom left */
  stir(x: number, y: number) {
    if (this.to.x < -1) this.from.set(x, y);
    this.to.set(x, y);
    this.awake = 2.4;
  }

  drop(x: number, y: number, size = 0.05, force = 0.8) {
    if (this.drops.length < 6) this.drops.push(new THREE.Vector4(x, y, size, force));
    this.awake = 2.4;
  }

  update(dt: number) {
    if (this.still) return;
    this.awake -= dt;
    this.bank = Math.min(this.bank + dt, STEP * 6);
    const n = Math.floor(this.bank / STEP), u = this.water.uniforms;
    if (!n) return;
    this.bank -= n * STEP;
    const dx = (this.to.x - this.from.x) * this.aspect, dy = this.to.y - this.from.y, speed = Math.hypot(dx, dy) / (n * STEP);
    for (let i = 0; i < n; i++) {
      u.uA.value.lerpVectors(this.from, this.to, i / n);
      u.uB.value.lerpVectors(this.from, this.to, (i + 1) / n);
      u.uPush.value = clamp(speed * 0.085, 0, 0.24);
      u.uDrop.value.copy(this.drops.shift() ?? u.uDrop.value.set(0, 0, 1, 0));
      u.tMap.value = this.a.texture;
      this.renderer.setRenderTarget(this.b);
      this.quad.render(this.renderer);
      [this.a, this.b] = [this.b, this.a];
    }
    this.from.copy(this.to);
  }

  dispose() { this.a.dispose(); this.b.dispose(); this.water.dispose(); this.quad.dispose(); }
}
