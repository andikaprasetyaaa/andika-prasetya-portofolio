import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../lib/math';
import { GLSL_NOISE, fbm3 } from './noise';

/** Uniform holders shared by every custom shader in the story. */
export const U = {
  uTime: { value: 0 },
  uFog: { value: new THREE.Color() },
  uDens: { value: 0.02 },
  uRim: { value: new THREE.Color() },
  uPx: { value: 900 },
  /** Where the pointer touches the world (xyz) and how hard (w) */
  uTouch: { value: new THREE.Vector4(0, -999, 0, 0) },
  /** The burning fist as a light: where it is (xyz) and how bright (w). Only the grass needs it, the rest is lit by a real lamp. */
  uFire: { value: new THREE.Vector4(0, -999, 0, 0) },
};
export const FOG = /* glsl */ `uniform vec3 uFog; uniform float uDens; vec3 fogged(vec3 c,float d){ float f=d*uDens; return mix(uFog,c,exp(-f*f)); }`;

/** Standard material with procedural surface grain and a coloured rim, so nothing needs a texture file. */
export function surface(opts: THREE.MeshStandardMaterialParameters & { grain?: number; scale?: number; rim?: number }) {
  const { grain = 0.6, scale = 3, rim = 0.5, ...rest } = opts;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, ...rest });
  m.onBeforeCompile = (s) => {
    s.uniforms.uRim = U.uRim;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vObj; uniform vec3 uRim;\n${GLSL_NOISE}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 q=vObj*${scale.toFixed(2)}; float e=.09; float n0=fb3(q); vec3 g=vec3(fb3(q+vec3(e,0,0))-n0,fb3(q+vec3(0,e,0))-n0,fb3(q+vec3(0,0,e))-n0)/e;
          normal=normalize(normal-(viewMatrix*vec4(g,0.)).xyz*${(grain * 0.32).toFixed(3)}); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float f=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),3.2); totalEmissiveRadiance+=uRim*f*${rim.toFixed(2)}; }`);
  };
  m.customProgramCacheKey = () => `s${grain}-${scale}-${rim}`;
  return m;
}

/** A boulder: a sphere chipped by random planes, then weathered with noise. */
export function rockGeometry(seed: number, detail: number) {
  const r = mulberry32(seed);
  const raw = new THREE.IcosahedronGeometry(1, detail);
  raw.deleteAttribute('uv');
  raw.deleteAttribute('normal');
  const g = mergeVertices(raw, 1e-4);
  raw.dispose();
  const planes = Array.from({ length: 13 }, () => {
    const n = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
    return { n, h: 0.62 + r() * 0.26 };
  });
  const sx = 0.85 + r() * 0.4, sy = 0.8 + r() * 0.35;
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let d = 1;
    for (const k of planes) {
      const c = v.dot(k.n);
      if (c > 0.05) d = Math.min(d, k.h / c);
    }
    d += (fbm3(v.x * 2.2 + seed, v.y * 2.2, v.z * 2.2) - 0.47) * 0.22 + (fbm3(v.x * 9, v.y * 9 + seed, v.z * 9, 3) - 0.43) * 0.055;
    p.setXYZ(i, v.x * d * sx, v.y * d * sy, v.z * d);
  }
  g.computeVertexNormals();
  return g;
}

export interface Placement { p: [number, number, number]; s: number; }

/** Many small rocks, tumbling slowly in the vertex shader-free way: matrices are refreshed by `spin`. */
export function rockField(geo: THREE.BufferGeometry, material: THREE.Material, list: Placement[], seed = 1) {
  const r = mulberry32(seed);
  const mesh = new THREE.InstancedMesh(geo, material, list.length);
  const axes = list.map(() => ({ a: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), w: (r() - 0.5) * 0.35, o: r() * 6.28 }));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const spin = (t: number) => {
    list.forEach((it, i) => {
      const k = axes[i];
      q.setFromAxisAngle(k.a, k.o + t * k.w);
      p.set(it.p[0], it.p[1] + Math.sin(t * 0.3 + k.o) * 0.18 * it.s, it.p[2]);
      m.compose(p, q, s.setScalar(it.s));
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  spin(0);
  mesh.frustumCulled = false;
  return { mesh, spin };
}

export interface Blade { x: number; y: number; z: number; h: number; w: number; lx: number; lz: number; }

/** Instanced grass lit by one glowing point. */
export function grass(blades: Blade[], colors: { root: THREE.ColorRepresentation; tip: THREE.ColorRepresentation; light: THREE.Color; at: THREE.Vector3; reach: number }) {
  const SEG = 6;
  const g = new THREE.InstancedBufferGeometry();
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG;
    pos.push(-0.5, t, 0, 0.5, t, 0);
    if (i < SEG) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const A = new Float32Array(blades.length * 4), B = new Float32Array(blades.length * 4);
  blades.forEach((b, i) => { A.set([b.x, b.y, b.z, b.h], i * 4); B.set([b.lx, b.lz, b.w, (i * 0.618) % 1], i * 4); });
  g.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4));
  g.setAttribute('aB', new THREE.InstancedBufferAttribute(B, 4));
  g.instanceCount = blades.length;
  const lin = (c: THREE.ColorRepresentation) => new THREE.Color(c);
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...U, uRoot: { value: lin(colors.root) }, uTip: { value: lin(colors.tip) }, uLight: { value: colors.light }, uAt: { value: colors.at }, uReach: { value: colors.reach } },
    vertexShader: /* glsl */ `attribute vec4 aA,aB; uniform float uTime; uniform vec4 uTouch; varying float vT,vR,vD; varying vec3 vW; varying float vSide;
      void main(){ float t=position.y; float h=aA.w; vec2 lean=aB.xy;
        float wind=sin(uTime*1.1+aA.x*.35+aA.z*.27)*.5+sin(uTime*2.3+aB.w*20.)*.25; lean+=vec2(wind*.07,wind*.03);
        vec2 away=aA.xz-uTouch.xz; float near=exp(-dot(away,away)/4.5)*uTouch.w; lean+=normalize(away+1e-3)*near*(1.7+.25*sin(uTime*7.+aB.w*9.));
        float L=length(lean); vec3 p=aA.xyz; p.y+=h*t*(1.-min(L*L*.42*t,.75)); p.xz+=lean*h*t*t;
        vec2 dir=normalize(vec2(cos(aB.w*40.),sin(aB.w*40.))+1e-3); float w=aB.z*(1.-pow(t,1.6)); p.xz+=dir*position.x*w;
        vT=t; vR=aB.w; vSide=position.x; vec4 wp=modelMatrix*vec4(p,1.); vW=wp.xyz; vec4 mv=viewMatrix*wp; vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `uniform vec3 uRoot,uTip,uLight,uAt; uniform vec4 uFire; uniform float uReach; varying float vT,vR,vD,vSide; varying vec3 vW; ${FOG}
      void main(){ vec3 c=mix(uRoot,uTip,vT*vT)*(.55+.75*vR); float d=distance(vW,uAt); float k=1./(1.+pow(d/uReach,2.6)); c+=uLight*k*(.25+vT*1.1)*(.5+vR*.8); vec3 to=vW-uFire.xyz; c+=vec3(1.,.3,.05)*uFire.w/(1.+dot(to,to)*.4)*(.15+vT)*(.4+vR*.9); c*=.8+.4*abs(vSide); c*=.25+.75*smoothstep(0.,.35,vT); gl_FragColor=vec4(fogged(c,vD),1.); }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}

/** Rolling ground tile */
export function terrain(w: number, d: number, seg: number, height: (x: number, z: number) => number, cx: number, cz: number, material: THREE.Material) {
  const g = new THREE.PlaneGeometry(w, d, seg, Math.round((seg * d) / w));
  g.rotateX(-Math.PI / 2);
  g.translate(cx, 0, cz);
  g.deleteAttribute('uv');
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  return mesh;
}

/** Dust that always surrounds the camera; close specks open up into soft discs. */
export function dust(count: number) {
  const r = mulberry32(99);
  const a = new Float32Array(count * 3), b = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    a.set([r(), r(), r()], i * 3);
    b.set([r(), Math.pow(r(), 4), r()], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  g.setAttribute('aB', new THREE.BufferAttribute(b, 3));
  const uniforms = { ...U, uA: { value: new THREE.Color(1, 0.1, 0.05) }, uB: { value: new THREE.Color(1, 0.6, 0.4) }, uAmt: { value: 1 }, uFlow: { value: new THREE.Vector3() }, tDepth: { value: null as THREE.Texture | null }, uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.1 }, uFar: { value: 900 } };
  const m = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute vec3 aB; uniform float uTime,uPx; uniform vec3 uFlow; varying float vA,vM,vSoft,vZ;
      void main(){ vec3 box=vec3(34.,24.,34.); vec3 w=position*box+uFlow+vec3(sin(uTime*.13+aB.x*30.),uTime*(.12+aB.x*.25),cos(uTime*.11+aB.z*30.))*vec3(.8,1.,.8);
        vec3 p=mod(w-cameraPosition+box*.5,box)-box*.5+cameraPosition; vec4 mv=viewMatrix*vec4(p,1.); float d=-mv.z; vZ=d; float size=.017+.075*aB.y;
        float blur=max(0.,(5.-d)/5.); float px=(size+blur*.055*(.4+aB.x))*uPx/max(d,.3); gl_PointSize=clamp(px,1.2,uPx*.07); gl_Position=projectionMatrix*mv;
        vSoft=smoothstep(.05,.5,blur); vA=smoothstep(.35,1.4,d)*smoothstep(17.,9.,d)*mix(2.4,.22,vSoft)*(.45+.55*sin(uTime*(.5+aB.x*2.)+aB.z*40.)*.5+.3); vM=aB.z; }`,
    fragmentShader: /* glsl */ `uniform vec3 uA,uB; uniform float uAmt,uNear,uFar; uniform sampler2D tDepth; uniform vec2 uRes; varying float vA,vM,vSoft,vZ;
      void main(){ float z=texture2D(tDepth,gl_FragCoord.xy/uRes).x; if(uNear*uFar/(uFar-z*(uFar-uNear))<vZ) discard; float d=length(gl_PointCoord-.5)*2.; float disc=mix(pow(max(1.-d,0.),1.6),smoothstep(1.,.82,d)*(.65+.35*d),vSoft); gl_FragColor=vec4(mix(uA,uB,vM*vM)*disc*vA*uAmt,1.); }`,
  });
  const points = new THREE.Points(g, m);
  points.frustumCulled = false;
  points.renderOrder = 30;
  return { points, uniforms };
}

/** Lens flare with a horizontal streak */
export function flare(color: THREE.Color, size: number, streak = 6) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uC: { value: color }, uS: { value: size }, uK: { value: streak }, uI: { value: 1 } },
    vertexShader: /* glsl */ `uniform float uS,uK; varying vec2 vP; void main(){ vP=position.xy*vec2(uK,1.); vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.); mv.xy+=position.xy*vec2(uK,1.)*uS; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `uniform vec3 uC; uniform float uK,uI; varying vec2 vP; void main(){ float r=length(vP)*2.; float core=exp(-r*r*70.)*1.3+exp(-r*r*14.)*.16+exp(-r*4.)*.14; float s=exp(-abs(vP.y)*46.)*exp(-abs(vP.x)*2.4/uK*2.2)*.34; float e=smoothstep(1.,.6,abs(vP.x)*2./uK)*smoothstep(1.,.6,abs(vP.y)*2.); gl_FragColor=vec4((uC*(core+s)+uC*core*core*.5)*e*uI,1.); }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 28;
  return mesh;
}

/** Glowing filament along a curve: a white-hot core inside a soft sheath. */
export function filament(curve: THREE.Curve<THREE.Vector3>, segments: number, radius: number, heat = 1) {
  const group = new THREE.Group();
  const uniforms = { ...U, uHeat: { value: heat } };
  const vertexShader = /* glsl */ `uniform float uTime; varying vec2 vUv; varying float vD; varying vec3 vN,vV; void main(){ vUv=uv; float near=-(modelViewMatrix*vec4(position,1.)).z; vec3 q=position-normal*RAD*.6*(1.-smoothstep(.8,9.,near)); vec4 mv=modelViewMatrix*vec4(q,1.); vD=-mv.z; vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`;
  const core = new THREE.Mesh(
    new THREE.TubeGeometry(curve, segments, radius, 7, false),
    new THREE.ShaderMaterial({
      uniforms, vertexShader: vertexShader.replace('RAD', radius.toFixed(4)),
      fragmentShader: /* glsl */ `uniform float uTime,uHeat; varying vec2 vUv; varying float vD; ${FOG} ${GLSL_NOISE}
        void main(){ float a=vUv.x*${(segments / 6).toFixed(1)}; float n=vn3(vec3(a*1.7-uTime*1.4,uTime*.4,1.)); float pulse=pow(.5+.5*sin(a*.8-uTime*2.6),12.); vec3 c=mix(vec3(4.6,.2,.07),vec3(9.5,1.15,.6),clamp(n*.9+pulse,0.,1.))*uHeat; float f=vD*uDens*.62; gl_FragColor=vec4(mix(uFog,c,exp(-f*f)),1.); }`,
    }),
  );
  const sheath = new THREE.Mesh(
    new THREE.TubeGeometry(curve, segments, radius * 7, 8, false),
    new THREE.ShaderMaterial({
      uniforms, vertexShader: vertexShader.replace('RAD', (radius * 7).toFixed(4)), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      fragmentShader: /* glsl */ `uniform float uHeat,uDens; varying float vD; varying vec3 vN,vV; void main(){ float k=pow(clamp(dot(normalize(vN),normalize(vV)),0.,1.),4.5); float f=vD*uDens*.62; gl_FragColor=vec4(vec3(1.,.055,.02)*k*.42*uHeat*exp(-f*f)*smoothstep(.2,1.5,vD),1.); }`,
    }),
  );
  core.frustumCulled = sheath.frustumCulled = false;
  sheath.renderOrder = 20;
  group.add(core, sheath);
  return { group, uniforms };
}

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return { texture: t, ctx, canvas };
}
