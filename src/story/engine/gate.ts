import * as THREE from 'three';
import { mulberry32, smoothstep } from '../../lib/math';
import { voronoi, type P2 } from './cells';
import { HOLD, licks } from './doors';
import { BLAZE, RIM, blockNoise } from './fire';
import { FOG, U, filament, flare, surface } from './kit';
import { GLSL_NOISE, fbm3 } from './noise';
import { GATE, soil } from './path';

/* The gate at the end of the experience: a frame full of light. The fist flies into it and it explodes: the frame bursts, and the light
   breaks out of its bounds. Everything depends only on the seconds since the blow, so it also closes again when the visitor scrolls up. */

type V3 = THREE.Vector3;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** The opening, and how wide and deep the bars around it are */
const W = 4.6, TALL = 10, BAR = 0.8, DEEP = 0.55, G = 12.5;
const CLOCK = `max(uAge-${HOLD.toFixed(3)},0.)`;

/** The frame, already in pieces, and the chips that are thrown out between them */
function cutFrame(high: boolean) {
  const r = mulberry32(431), pos: number[] = [], nor: number[] = [], cen: number[] = [], rot: number[] = [], vel: number[] = [], tag: number[] = [];
  let C = V(), spin = [0, 0, 1, 0], fly = [0, 0, 0, 0], land = [0, 0];
  const vert = (p: V3, n: V3, edge: number, inside: number) => { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); cen.push(C.x, C.y, C.z); rot.push(...spin); vel.push(...fly); tag.push(edge, inside, ...land); };
  const ab = V(), ac = V(), n = V();
  const tri = (a: V3, b: V3, c: V3, e: [number, number, number], inside: number) => {
    n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
    if (n.lengthSq() < 1e-12) return;
    n.normalize();
    const flip = n.dot(ab.copy(a).add(b).add(c).divideScalar(3).sub(C)) < 0;
    if (flip) n.negate();
    vert(a, n, e[0], inside);
    if (flip) { vert(c, n, e[2], inside); vert(b, n, e[1], inside); } else { vert(b, n, e[1], inside); vert(c, n, e[2], inside); }
  };
  /** Thrown away from the light; a part of it comes at the visitor. It lies still from the moment it touches the ground. */
  const launch = (size: number, chip: boolean) => {
    const a = V(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), out = V(C.x * 1.5, C.y * 0.8).normalize(), drag = chip ? 1.1 : 0.35, speed = chip ? 1.5 : 1;
    spin = [a.x, a.y, a.z, (r() < 0.5 ? -1 : 1) * (chip ? 6 + r() * 14 : 1.4 + r() * 5)];
    const v = out.multiplyScalar((4 + r() * 9) * speed); v.y += 2.5 + r() * 5; v.z = (r() < 0.6 ? 4 + r() * 13 : -3 - r() * 5) * speed;
    const stays = !chip && C.y < -TALL / 2 + 0.9 + (C.x < 0 ? 1 : 0), lag = r() * 0.05;
    let t = 0;
    if (!stays) for (; t < 5; t += 0.04) { const e = (1 - Math.exp(-drag * t)) / drag, y = C.y + (v.y + G / drag) * e - (G / drag) * t; if (GATE.y + y - size * 0.5 < soil(GATE.x + C.x + v.x * e, GATE.z + C.z + v.z * e)) break; }
    fly = [v.x, v.y, v.z, lag];
    land = [t, drag];
  };

  const x0 = W / 2, x1 = x0 + BAR, y0 = TALL / 2, y1 = y0 + BAR;
  for (const [a, b, c, d] of [[-x1, -y1, -x0, y1], [x0, -y1, x1, y1], [-x0, y0, x0, y1], [-x0, -y1, x0, -y0]]) {
    const long = Math.max(c - a, d - b), rows = Math.round(long / (high ? 0.62 : 0.95)), up = d - b > c - a, sites: P2[] = [];
    for (let i = 0; i < rows; i++) for (const side of i % 3 === 1 ? [0.28, 0.76] : [0.5]) { const l = ((i + 0.5 + (r() - 0.5) * 0.7) / rows) * long, w = (side + (r() - 0.5) * 0.3) * BAR; sites.push(up ? [a + w, b + l] : [a + l, b + w]); }
    // the outside of the bar stays straight, only the breaks run crooked
    const rim = ([x, y]: P2) => Math.min(x - a, c - x, y - b, d - y), wobble = (p: P2): P2 => { const k = 0.3 * smoothstep(0, 0.12, rim(p)); return [p[0] + (fbm3(p[0] * 3.7, p[1] * 3.7, 3) - 0.47) * k, p[1] + (fbm3(p[0] * 3.7, p[1] * 3.7, 19) - 0.47) * k]; };
    for (const { poly } of voronoi(sites, [[a, b], [c, b], [c, d], [a, d]])) {
      const P: P2[] = [], raw: P2[] = [];
      poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], m = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / (high ? 0.16 : 0.3))); for (let j = 0; j < m; j++) { const k: P2 = [p[0] + ((q[0] - p[0]) * j) / m, p[1] + ((q[1] - p[1]) * j) / m]; raw.push(k); P.push(wobble(k)); } });
      const x = P.reduce((s, p) => s + p[0], 0) / P.length, y = P.reduce((s, p) => s + p[1], 0) / P.length;
      C = V(x, y, 0);
      launch(Math.max(...P.map((p) => Math.hypot(p[0] - x, p[1] - y))), false);
      const belly = P.map((p, i): P2 => { const k = rim(raw[i]) < 0.01 ? 1 : 1 + (r() - 0.45) * 0.3; return [x + (p[0] - x) * k, y + (p[1] - y) * k]; });
      const top = V(x, y, DEEP), low = V(x, y, -DEEP);
      P.forEach((p, i) => {
        const j = (i + 1) % P.length, q = P[j], skin = rim(raw[i]) < 0.01 && rim(raw[j]) < 0.01 && Math.min(Math.abs(raw[i][0] - raw[j][0]), Math.abs(raw[i][1] - raw[j][1])) < 1e-6, len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const reach = skin ? 0.3 : Math.abs((x - p[0]) * (q[1] - p[1]) - (y - p[1]) * (q[0] - p[0])) / len, e = skin ? 0.3 : 0, inside = skin ? 0 : 1;
        const f = [V(p[0], p[1], DEEP), V(q[0], q[1], DEEP)], m = [V(belly[i][0], belly[i][1], 0), V(belly[j][0], belly[j][1], 0)], k = [V(p[0], p[1], -DEEP), V(q[0], q[1], -DEEP)];
        tri(top, f[0], f[1], [reach, e, e], 0); tri(low, k[0], k[1], [reach, e, e], 0);
        tri(f[0], m[0], m[1], [e, 0.3, 0.3], inside); tri(f[0], m[1], f[1], [e, 0.3, e], inside);
        tri(m[0], k[0], k[1], [0.3, e, e], inside); tri(m[0], k[1], m[1], [0.3, e, 0.3], inside);
      });
    }
  }
  const chip = new THREE.OctahedronGeometry(1, 0), cp = chip.getAttribute('position');
  for (let i = 0; i < (high ? 220 : 90); i++) {
    const top = r() < 0.3, s = 0.03 + r() ** 3 * 0.16, k = [s * (0.6 + r() * 0.8), s * (0.6 + r() * 0.8), s * (0.5 + r() * 0.7)];
    C = top ? V((r() - 0.5) * W, y0 + BAR / 2, 0) : V((r() < 0.5 ? -1 : 1) * (x0 + BAR / 2), (r() - 0.45) * TALL, 0);
    launch(s, true);
    for (let j = 0; j < cp.count; j += 3) { const p = [0, 1, 2].map((o) => V(cp.getX(j + o) * k[0], cp.getY(j + o) * k[1], cp.getZ(j + o) * k[2]).add(C)); tri(p[0], p[1], p[2], [0.1, 0.1, 0.1], 1); }
  }
  chip.dispose();
  const g = new THREE.BufferGeometry(), put = (name: string, a: number[], size: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, size));
  put('position', pos, 3); put('normal', nor, 3); put('aC', cen, 3); put('aR', rot, 4); put('aV', vel, 4); put('aE', tag, 4);
  return g;
}

export function buildGate(high: boolean) {
  const group = new THREE.Group(), r = mulberry32(55), u = { uAge: { value: -1 }, uOpen: { value: 0 }, uTime: U.uTime, tNoise: { value: blockNoise() } };
  group.position.copy(GATE);

  const steel = surface({ color: 0x2a1c1d, roughness: 0.35, metalness: 0.4, grain: 0.05, scale: 1, rim: 0.7 }), base = steel.onBeforeCompile;
  steel.onBeforeCompile = (s, renderer) => {
    base.call(steel, s, renderer);
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        attribute vec3 aC; attribute vec4 aR,aV,aE; uniform float uAge; varying vec4 vE; varying vec3 vPiece; vec3 about(vec3 v,vec3 k,float a){ float c=cos(a),s=sin(a); return v*c+cross(k,v)*s+k*dot(k,v)*(1.-c); }`)
      .replace('#include <beginnormal_vertex>', /* glsl */ `#include <beginnormal_vertex>
        float go=min(max(${CLOCK}-aV.w,0.),aE.z); if(go>0.) objectNormal=about(objectNormal,aR.xyz,aR.w*go);`)
      .replace('#include <begin_vertex>\nvObj=position;', /* glsl */ `#include <begin_vertex>
        vObj=position; vE=aE; vPiece=aC; if(go>0.){ float e=(1.-exp(-aE.w*go))/aE.w; transformed=aC+about(position-aC,aR.xyz,aR.w*go)+vec3(aV.x*e,(aV.y+${(G).toFixed(1)}/aE.w)*e-${(G).toFixed(1)}/aE.w*go,aV.z*e); }`);
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', `varying vec4 vE; varying vec3 vPiece; uniform float uAge,uTime; ${BLAZE}\nvoid main() {`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nif(vE.y>.5) diffuseColor.rgb=vec3(.075,.055,.052)*(.5+tn(vObj*7.));')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif(vE.y>.5) roughnessFactor=.95;')
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        if(uAge>0.){ float cool=${CLOCK},n=tn(vObj*4.)*.6+tn(vObj*10.+3.)*.4,near=exp(-length(vPiece.xy)*.12),k,on;
          if(vE.y>.5){ k=.04+.74*near*smoothstep(.34,.78,n)-cool*(.17+.14*n); on=smoothstep(0.,.16,k); }
          else { k=.95*smoothstep(.02+.1*n,0.,vE.x)-cool*.24; on=smoothstep(0.,.2,k); totalEmissiveRadiance+=vec3(.7,.06,.01)*smoothstep(.34,0.,vE.x)*exp(-cool*1.1); }
          totalEmissiveRadiance+=blaze(clamp(k,0.,1.05))*on*.85; }`);
  };
  steel.customProgramCacheKey = () => 'gate';
  const frame = new THREE.Mesh(cutFrame(high), steel);
  frame.frustumCulled = false;

  // the light: a neat pane at first, then a wound that keeps burning
  const EDGE = /* glsl */ `uniform float uAge,uOpen,uTime; ${BLAZE} float rim(vec2 p){ vec2 q=abs(p)-vec2(${(W / 2).toFixed(2)},${(TALL / 2).toFixed(2)}); float d=length(max(q,0.))+min(max(q.x,q.y),0.); if(uOpen<=0.) return d; return d-uOpen*(.1+1.1*tn(vec3(p*.37+3.3,uTime*.3))+.85*tn(vec3(p*.93+8.1,uTime*.55)))-(tn(vec3(p*2.1,uTime*1.1))-.5)*.7*min(uOpen,1.); }`;
  const VERT = 'varying vec2 vP; varying float vD; void main(){ vP=position.xy; vec4 mv=modelViewMatrix*vec4(position,1.); vD=-mv.z; gl_Position=projectionMatrix*mv; }', sheet = new THREE.PlaneGeometry(40, 36);
  const light = new THREE.Mesh(sheet, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { ...U, ...u }, vertexShader: VERT,
    fragmentShader: /* glsl */ `varying vec2 vP; varying float vD; ${EDGE} ${FOG} ${GLSL_NOISE} void main(){ float d=rim(vP); if(d>0.) discard; vec2 uv=vP/vec2(${W.toFixed(2)},${TALL.toFixed(2)})+.5; float a=${CLOCK};
        vec2 p=uv*vec2(3.,6.); float n=fb3(vec3(p+vec2(0.,-uTime*.35),uTime*.18)); float v=smoothstep(.10,0.,abs(fb3(vec3(p*1.3,uTime*.12+4.))-.5)); float beam=exp(-abs(uv.x-.5)*7.); vec3 c=mix(vec3(.55,.02,.008),vec3(1.7,.2,.05),n*n*1.7)+vec3(2.8,.8,.34)*beam*(.7+.4*n)+vec3(.9,.18,.06)*v*.6;
        // torn open it becomes a whirl of fire: the same pattern at every distance, so it stays sharp when the lens goes in
        if(uOpen>0.){ vec2 v=vP*vec2(1.,.8); float R=length(v),l=log(R+.22),q=l*.75-uTime*.22; vec2 w=mat2(cos(q),-sin(q),sin(q),cos(q))*v/max(R,.01); float bend=(tn(vec3(w*2.3+7.,l*1.3-uTime*.7))-.5)*2.2;
          float s=tn(vec3(w*3.1,l*1.6-uTime*1.2+bend))*.38+tn(vec3(w*7.7+4.,l*3.1-uTime*2.1+bend))*.34+tn(vec3(w*18.+9.,l*6.2-uTime*3.4+bend))*.28; s=smoothstep(.27,.73,s); float h=.03+.6*s+.5*exp(-R*.55)+.4*exp(-a*3.); c=mix(c,blaze(clamp(h,.05,1.05))*(.5+1.3*exp(-a*5.)),min(uOpen*1.6,1.)); }
        float f=vD*uDens*.7; gl_FragColor=vec4(mix(uFog,c,exp(-f*f)),1.); }`,
  }));
  const flames = new THREE.Mesh(sheet, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, ...u }, vertexShader: VERT,
    fragmentShader: /* glsl */ `varying vec2 vP; varying float vD; uniform float uDens; ${EDGE} ${RIM} void main(){ if(uOpen<=0.) discard; float d=rim(vP); if(d<-.8||d>5.) discard; vec2 w=normalize(vP*vec2(1.3,.8)+1e-4); float f=vD*uDens*.7; gl_FragColor=vec4(burning(d,vec3(w*8.,uTime),1.25)*min(uOpen*1.5,1.)*exp(-f*f),1.); }`,
  }));
  flames.position.z = 0.04;
  flames.frustumCulled = false;
  flames.renderOrder = 23;

  // a wall of pressure that runs out from the blow
  const wave = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */ `varying vec2 vP; uniform float uAge; ${BLAZE} void main(){ float a=${CLOCK},r=length(vP); vec2 q=vP/max(r,.001); float n=tn(vec3(q*6.,a*3.)),m=tn(vec3(q*21.,r*7.-a*9.)),d=r-.92-.06*(n-.5); float k=exp(-d*d*9000.)*(.15+1.3*n*n)+exp(min(d,0.)*8.)*step(d,0.)*.2*(.1+1.4*m*m); k*=smoothstep(.25,.6,r)*exp(-a*3.8); gl_FragColor=vec4((vec3(4.2,1.,.22)*k+vec3(1.8,1.,.5)*k*k)*1.1,1.); }`,
  }));
  wave.position.z = 1;
  wave.frustumCulled = false;
  wave.renderOrder = 27;

  // smoke
  const n = high ? 60 : 30, puff = new THREE.InstancedBufferGeometry(), card = new THREE.PlaneGeometry(1, 1), a = new Float32Array(n * 4), b = new Float32Array(n * 4);
  puff.index = card.index;
  puff.setAttribute('position', card.getAttribute('position'));
  for (let i = 0; i < n; i++) { const an = r() * 6.2832, R = 1 + r() * 2.4; a.set([Math.cos(an) * R, Math.sin(an) * R * 1.7, 0.5, r()], i * 4); b.set([Math.cos(an) * (2 + r() * 7), Math.sin(an) * (1.5 + r() * 4.5) + 1, 1 + r() * r() * 10, 2.2 + r() * 3.2], i * 4); }
  puff.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 4));
  puff.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 4));
  puff.instanceCount = n;
  const smoke = new THREE.Mesh(puff, new THREE.ShaderMaterial({
    uniforms: { ...U, ...u }, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `attribute vec4 aA,aB; uniform float uAge,uTime; varying vec2 vP; varying float vA,vR,vD,vW; void main(){ float a=${CLOCK},f=1.-exp(-a*2.9); vec3 c=aA.xyz+aB.xyz*f; c.y+=a*.7; float z=aB.w*(.4+f*1.5+a*.35); vA=smoothstep(.03,.2,a)*pow(max(1.-a/4.2,0.),1.6)*.5; vW=exp(-a*1.5); vec4 mv=modelViewMatrix*vec4(c,1.); mv.xy+=position.xy*z; vP=position.xy*2.; vR=aA.w; vD=-mv.z; vA*=smoothstep(1.2,5.,vD); gl_Position=vA>.004?projectionMatrix*mv:vec4(2.,2.,2.,1.); }`,
    fragmentShader: /* glsl */ `varying vec2 vP; varying float vA,vR,vD,vW; uniform float uTime; ${FOG} ${BLAZE} void main(){ float d=length(vP); if(d>1.) discard; float n=tf(vec3(vP*1.6+vR*30.,vR*9.+uTime*.16)); float a=smoothstep(1.,.2,d+(n-.5)*1.2)*smoothstep(1.,.75,d)*vA; if(a<.003) discard; vec3 c=mix(vec3(.03,.024,.026),vec3(.15,.115,.11),smoothstep(.3,.75,n+vP.y*.18))+vec3(1.3,.27,.04)*vW*smoothstep(.78,.3,n)*(.7-.3*vP.y); gl_FragColor=vec4(fogged(c,vD),a); }`,
  }));
  smoke.frustumCulled = false;
  smoke.renderOrder = 24;

  const x = W / 2 + BAR / 2, foot = -TALL / 2 + 0.9;
  const fires = licks(u, [{ p: V(-x, foot + 0.9, 0.2), size: 2.6, from: 0.15 }, { p: V(-x + 0.3, foot - 0.2, 0.5), size: 1.5, from: 0.3 }, { p: V(-x - 0.3, foot - 0.4, 0.4), size: 1.3, from: 0.5 }, { p: V(x, foot - 0.1, 0.2), size: 2.2, from: 0.2 }, { p: V(x - 0.4, foot - 0.7, 0.5), size: 1.2, from: 0.4 }, { p: V(-1.2, foot - 1, 0.5), size: 1.4, from: 0.6 }, { p: V(0.9, foot - 1, 0.6), size: 1.1, from: 0.7 }]);

  const beam = filament(new THREE.LineCurve3(V(0, 5.8), V(0, 90)), 40, 0.1, 1);
  const halo = flare(new THREE.Color(1.5, 0.12, 0.05), 24, 2.4), burst = flare(new THREE.Color(5, 1.5, 0.45), 40, 3);
  halo.position.z = 1.4;
  burst.position.z = 1.6;
  group.add(frame, light, flames, wave, smoke, fires, beam.group, halo, burst);

  return {
    group,
    /** How much brighter than usual the light shines on everything around it */
    glow: 1,
    /** `age`: seconds since the knuckles reached the light, below zero while it is whole */
    update(s: number, t: number, age: number) {
      const a = Math.max(0, age - HOLD), on = age > HOLD, first = Math.exp(-a * 6), kick = age > 0 && !on ? 0.4 : on ? first : 0;
      u.uAge.value = age;
      // it swells for a moment, tears wide open, and takes up the whole frame when the lens goes in
      u.uOpen.value = on ? 1.9 * (1 - Math.exp(-a * 7)) + 0.5 * first * smoothstep(0, 0.06, a) + 0.12 * Math.sin(t * 2.3) * smoothstep(0.3, 1, a) + 12 * smoothstep(0.8045, 0.8075, s) : 0;
      flames.visible = on;
      wave.visible = on && a < 1.3;
      wave.scale.setScalar(2 + 34 * (1 - Math.exp(-a * 2.6)));
      smoke.visible = on && a < 4.2;
      fires.visible = on;
      // the line that feeds it flares up and goes out
      beam.uniforms.uHeat.value = on ? Math.max(0, 1 - a * 1.6) * (1 + 1.6 * first) * (0.6 + 0.4 * Math.sin(t * 40)) : 1 + kick;
      beam.group.visible = beam.uniforms.uHeat.value > 0.01;
      halo.material.uniforms.uI.value = 1 + kick * 2.5;
      burst.material.uniforms.uI.value = kick;
      burst.visible = kick > 0.02;
      this.glow = 1 + kick * 4 + (on ? 0.35 : 0);
    },
  };
}
export type Gate = ReturnType<typeof buildGate>;
