import * as THREE from 'three';
import { mulberry32 } from '../../lib/math';
import { BLAZE, type Solids, blockNoise } from './fire';
import { U } from './kit';

/* Sparks and embers. They live in the world, not on the fist, so they are left behind when it moves. */

const DRAG = 1.1;

export function buildSparks(solids: Solids, count: number, ground: (x: number, z: number) => number) {
  const r = mulberry32(1207), g = new THREE.InstancedBufferGeometry(), card = new THREE.PlaneGeometry(1, 1);
  const pos = new Float32Array(count * 3), vel = new Float32Array(count * 3), life = new Float32Array(count), full = new Float32Array(count), size = new Float32Array(count), calm = new Uint8Array(count);
  const A = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
  A.setUsage(THREE.DynamicDrawUsage);
  B.setUsage(THREE.DynamicDrawUsage);
  g.index = card.index;
  g.setAttribute('position', card.getAttribute('position'));
  g.setAttribute('aA', A);
  g.setAttribute('aB', B);
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uPx: U.uPx, tNoise: { value: blockNoise() }, ...solids, uNear: { value: 0.1 }, uFar: { value: 900 } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    // a streak from where the spark was a moment ago to where it is now
    vertexShader: /* glsl */ `attribute vec4 aA,aB; uniform float uPx; varying vec2 vP; varying float vH,vZ;
      void main(){ vec3 a=(viewMatrix*vec4(aA.xyz,1.)).xyz,b=(viewMatrix*vec4(aA.xyz-aB.xyz*.026,1.)).xyz; vP=position.xy*2.; vH=aB.w; float w=max(aA.w,-a.z*2.4/uPx);
        vec2 way=a.xy/max(-a.z,.05)-b.xy/max(-b.z,.05); way=length(way)<1e-5?vec2(0.,1.):normalize(way); vec3 p=mix(b,a,position.y+.5); p.xy+=vec2(-way.y,way.x)*position.x*w+way*position.y*w; vZ=-p.z; gl_Position=min(-a.z,-b.z)<.25?vec4(2.,2.,2.,1.):projectionMatrix*vec4(p,1.); }`,
    fragmentShader: /* glsl */ `varying vec2 vP; varying float vH,vZ; uniform sampler2D tDepth; uniform vec2 uRes; uniform float uNear,uFar; ${BLAZE}
      void main(){ float z=texture2D(tDepth,gl_FragCoord.xy/uRes).x; if(uNear*uFar/(uFar-z*(uFar-uNear))<vZ) discard; float a=pow(max(1.-abs(vP.x),0.),1.5)*pow(max(1.-abs(vP.y),0.),.6); gl_FragColor=vec4(blaze(vH)*a*1.5*smoothstep(0.,.22,vH)*smoothstep(.2,1.4,vZ),1.); }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 33;
  let next = 0;
  const v = new THREE.Vector3();
  return {
    mesh,
    /** One spark. `drift` makes it an ember that floats up instead of falling. */
    add(p: THREE.Vector3, d: THREE.Vector3, seconds: number, width: number, drift = false) {
      const i = next;
      next = (next + 1) % count;
      pos.set([p.x, p.y, p.z], i * 3);
      vel.set([d.x, d.y, d.z], i * 3);
      life[i] = full[i] = seconds;
      size[i] = width;
      calm[i] = drift ? 1 : 0;
    },
    /** A shower from one point: most of it follows `way`, the rest goes everywhere */
    burst(at: THREE.Vector3, way: THREE.Vector3, n: number, speed: number, spread: number, reach = 0.4) {
      for (let k = 0; k < n; k++) {
        const e = r(), s = speed * (0.25 + e * e * 1.1);
        v.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
        const p = v.clone().multiplyScalar(reach * r()).add(at);
        v.multiplyScalar(spread * s).addScaledVector(way, s);
        v.y += 1.5 + r() * 2.5;
        this.add(p, v, 0.35 + r() * r() * 1.7, 0.012 + r() * r() * 0.034, r() < 0.12);
      }
    },
    update(dt: number, t: number) {
      let n = 0;
      const keep = Math.exp(-DRAG * dt);
      for (let i = 0; i < count; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        const o = i * 3;
        if (calm[i]) {
          // embers ride the warm air
          vel[o] += Math.sin(t * 2.1 + i * 1.7) * 2.2 * dt; vel[o + 1] += (1.9 - vel[o + 1]) * 1.4 * dt; vel[o + 2] += Math.cos(t * 1.7 + i * 2.3) * 2.2 * dt;
        } else vel[o + 1] -= 10.5 * dt;
        for (let c = 0; c < 3; c++) { vel[o + c] *= keep; pos[o + c] += vel[o + c] * dt; }
        const y = ground(pos[o], pos[o + 2]) + 0.02;
        if (pos[o + 1] < y) { pos[o + 1] = y; vel[o] *= 0.55; vel[o + 1] *= -0.38; vel[o + 2] *= 0.55; }
        if (life[i] <= 0) continue;
        const h = life[i] / full[i];
        A.array.set([pos[o], pos[o + 1], pos[o + 2], size[i] * (calm[i] ? 1.25 : 1)], n * 4);
        B.array.set([vel[o], vel[o + 1], vel[o + 2], Math.min(1, h * 1.15) * (calm[i] ? 0.62 + 0.2 * Math.sin(t * 9 + i) : 1)], n * 4);
        n++;
      }
      g.instanceCount = n;
      mesh.visible = n > 0;
      A.needsUpdate = B.needsUpdate = true;
    },
    clear() { life.fill(0); },
  };
}
export type Sparks = ReturnType<typeof buildSparks>;
