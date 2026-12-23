import * as THREE from 'three';
import { mulberry32 } from '../../lib/math';
import { U } from './kit';
import type { FistShape } from './fist';

/* Fire as a real volume: every pixel walks through it, so it wraps around the fist and hides behind things.
   Everything here is drawn with the dust, after the depth of field, and reads the depth of the finished scene. */

const CELLS = 16, SIZE = 64;
let block: THREE.Data3DTexture | null = null;
/** A block of smooth noise that repeats every 16 cells. Reading it is cheap enough to do dozens of times per pixel. */
export function blockNoise() {
  if (block) return block;
  const r = mulberry32(2024), grid = Float32Array.from({ length: CELLS ** 3 }, r), data = new Uint8Array(SIZE ** 3), per = SIZE / CELLS;
  const axis = Array.from({ length: SIZE }, (_, i) => { const x = i / per, a = Math.floor(x), f = x - a; return { a, b: (a + 1) % CELLS, w: f * f * f * (f * (f * 6 - 15) + 10) }; });
  for (let k = 0, o = 0; k < SIZE; k++) for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const x = axis[i], y = axis[j], z = axis[k], g = (a: number, b: number, c: number) => grid[a + CELLS * (b + CELLS * c)], mix = (a: number, b: number, w: number) => a + (b - a) * w;
    data[o++] = 255 * mix(mix(mix(g(x.a, y.a, z.a), g(x.b, y.a, z.a), x.w), mix(g(x.a, y.b, z.a), g(x.b, y.b, z.a), x.w), y.w), mix(mix(g(x.a, y.a, z.b), g(x.b, y.a, z.b), x.w), mix(g(x.a, y.b, z.b), g(x.b, y.b, z.b), x.w), y.w), z.w);
  }
  block = new THREE.Data3DTexture(data, SIZE, SIZE, SIZE);
  block.format = THREE.RedFormat;
  block.minFilter = block.magFilter = THREE.LinearFilter;
  block.wrapS = block.wrapT = block.wrapR = THREE.RepeatWrapping;
  block.unpackAlignment = 1;
  block.needsUpdate = true;
  return block;
}

/** Noise from the block, the colours of fire from cold (0) to white hot (1), and the point the fist strikes with */
export const BLAZE = /* glsl */ `uniform sampler3D tNoise; const vec3 HUB=vec3(.06,-.02,.5);
  float tn(vec3 p){ return texture(tNoise,p/16.).r; }
  float tf(vec3 p){ return tn(p)*.55+tn(p*2.03+3.1)*.28+tn(p*4.1+7.7)*.17; }
  vec3 blaze(float h){ vec3 c=mix(vec3(.45,.009,.002),vec3(2.1,.085,.007),smoothstep(0.,.2,h)); c=mix(c,vec3(3.1,.3,.014),smoothstep(.16,.4,h)); c=mix(c,vec3(4.,.95,.045),smoothstep(.36,.62,h)); c=mix(c,vec3(5.,2.5,.42),smoothstep(.58,.84,h)); return mix(c,vec3(6.4,4.9,2.7),smoothstep(.82,1.1,h)); }`;
/** Flames that stand on the rim of a hole. d: how far outside the rim, w: a place along the rim (xy) and the time (z) */
export const RIM = /* glsl */ `vec3 burning(float d,vec3 w,float size){ float big=tn(vec3(w.xy,w.z*.45)),tall=size*(.22+2.3*big*big),u=max(d,0.)/tall; float n=tn(vec3(w.xy*2.3,u*1.4-w.z*2.1))*.5+tn(vec3(w.xy*5.3,u*2.5-w.z*3.8))*.5; float h=.46+.3*big-u*.78+(n-.5)*1.35; return (blaze(clamp(h,0.,.78))*smoothstep(0.,.22,h)*smoothstep(1.3,.5,u)*.62+vec3(.5,.035,.008)*exp(-max(d,0.)*1.1/size)*.6)*exp(min(d,0.)*7.); }`;
/** How far a pixel may look before it meets something solid */
const DEPTH = /* glsl */ `uniform sampler2D tDepth; uniform vec2 uRes; uniform float uNear,uFar; float solid(){ float z=texture2D(tDepth,gl_FragCoord.xy/uRes).x; return uNear*uFar/(uFar-z*(uFar-uNear)); }
  float dither(){ return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uTime*7.31); }`; // spread evenly over every 3 x 3 pixels, which `Post` smooths together

/** The depth of the finished scene and the size of the picture in pixels */
export interface Solids { tDepth: THREE.IUniform; uRes: THREE.IUniform; }
const PAINT = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

/* ------------------------------ the flames on the fist ------------------------------ */

export interface FlameState { /** 0..1 */ heat: number; /** How far the flames stand off the skin */ size: number; /** Length of the tail behind the wrist */ tail: number; bend: THREE.Vector2; gain: number; /** 1 hides the hand completely */ cover: number; /** 1 surrounds the whole hand with flames that climb, for when it is seen from the front */ aura: number; }

export function buildFlame(shape: FistShape, solids: Solids, high: boolean) {
  const { image } = shape.field;
  const u = {
    uTime: U.uTime, tNoise: { value: blockNoise() }, tShape: { value: shape.field }, ...solids, uNear: { value: 0.1 }, uFar: { value: 900 },
    uLo: { value: shape.lo }, uHi: { value: shape.hi }, uDim: { value: new THREE.Vector3(image.width, image.height, image.depth) }, uReach: { value: shape.far },
    uEye: { value: new THREE.Vector3() }, uHeat: { value: 0.5 }, uSize: { value: 1 }, uTail: { value: 4 }, uBend: { value: new THREE.Vector2() }, uGain: { value: 1 }, uCover: { value: 0 }, uAura: { value: 0 }, uMin: { value: new THREE.Vector3() }, uMax: { value: new THREE.Vector3() },
  };
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({
    ...PAINT, side: THREE.BackSide, uniforms: u,
    vertexShader: /* glsl */ `varying vec3 vP; varying float vZ; uniform vec3 uMin,uMax; void main(){ vP=mix(uMin,uMax,position+.5); vec4 mv=modelViewMatrix*vec4(vP,1.); vZ=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `varying vec3 vP; varying float vZ; uniform sampler3D tShape; uniform vec3 uEye,uLo,uHi,uDim,uMin,uMax; uniform float uTime,uReach,uHeat,uSize,uTail,uGain,uCover,uAura; uniform vec2 uBend; ${BLAZE} ${DEPTH}
      float skin(vec3 p){ vec3 c=clamp(p,uLo,uHi),k=(c-uLo)/(uHi-uLo); return (texture(tShape,(k*(uDim-1.)+.5)/uDim).r*2.-1.)*uReach+length(p-c); }
      void main(){
        vec3 ray=vP-uEye; float L=length(ray); vec3 rd=ray/L,inv=1./rd,a=(uMin-uEye)*inv,b=(uMax-uEye)*inv,mn=min(a,b),mx=max(a,b);
        float t=max(max(mn.x,mn.y),max(mn.z,0.)),end=min(min(mx.x,min(mx.y,mx.z)),solid()*L/vZ); if(t>=end) discard;
        float j=dither(); bool far=true; vec4 acc=vec4(0.);
        for(int i=0;i<${high ? 76 : 38};i++){
          if(t>end||acc.a>.985) break;
          vec3 q=uEye+rd*t; float back=max(-q.z-.5,0.); q.xy-=uBend*back*back; q.y-=back*back*.02;
          // flames lean back: the further from the skin, the further behind the knuckles they can be
          float d=skin(q); if(uAura>.01) d=min(d,skin(q-vec3(.12,.5,-.25)*uAura)+.06+1.5*smoothstep(-.1,.35,q.z)); float side=smoothstep(.8,-1.,q.z+max(d,0.)*1.4),reach=uSize*(.06+.78*side);
          // behind the wrist the arm is nothing but fire
          float r=length((q.xy+vec2(.12,0.))*vec2(1.,.86)),down=smoothstep(-1.1,-uTail,q.z),core=mix(.72,.05,down),tail=r-core+max(q.z+1.15,0.)*2.4;
          float gap=min(d-reach,tail-.42*uSize*(1.-down*.7)); if(gap>.03){ t+=max(gap*.8,.05); far=true; continue; }
          vec3 h=q-HUB; float u=length(h); vec2 dir=h.xy/max(length(h.xy),.5);
          // tongues: long along the flow, thin across it
          vec3 e=vec3(q.xy*1.7,q.z*1.2+uTime*2.6); vec2 w=vec2(tn(e),tn(e+vec3(7.,3.,5.)))-.5; dir=mix(dir,h.xy*1.15,smoothstep(-.7,-1.7,q.z))+w*(.75+.5*side);
          float n=tn(vec3(dir*3.1,u*.85-uTime*2.9))*.4+tn(vec3(dir*8.5+5.,u*1.9-uTime*5.2))*.34+tn(vec3(dir*19.+9.,u*3.6-uTime*8.))*.26;
          n=smoothstep(.29,.71,n); float near=1.-max(d,0.)/reach,hot=max(near,smoothstep(.42,-.5,tail)*(1.-.45*down)*1.15);
          float heat=hot-(1.-n)*(.92+.35*down-.34*uAura)-1.3*smoothstep(-.62*uTail,-uTail-.3,q.z); float rho=smoothstep(0.,.075,heat);
          float dt=${high ? '1.' : '1.9'}*(.032+.036*side+.05*smoothstep(-1.4,-4.,q.z));
          if(far){ far=false; t+=(j-.5)*dt; } // the jumps end on one smooth sheet; without this the steps would show as contour lines
          if(rho>.001){ float al=1.-exp(-rho*(mix(.9,5.4,smoothstep(-.1,-1.5,q.z))+7.*smoothstep(-1.15,-1.9,q.z)+6.*uCover+5.*uAura*smoothstep(.3,-.3,q.z))*(1.-uAura*smoothstep(0.,.45,q.z))*mix(.7,1.15,uHeat)*dt); acc.rgb+=(1.-acc.a)*al*blaze(.05+heat*(.74+.36*uHeat)-.1*down-.06*uCover); acc.a+=(1.-acc.a)*al; }
          t+=dt;
        }
        if(acc.a<.002) discard; gl_FragColor=vec4(acc.rgb,acc.a*.82)*uGain; }`,
  }));
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 31;
  const back = new THREE.Matrix4();
  return {
    mesh,
    /** `follow` is the fist the flames belong to */
    update(follow: THREE.Object3D, eye: THREE.Vector3, o: FlameState) {
      follow.updateWorldMatrix(true, false);
      mesh.matrix.copy(follow.matrixWorld);
      mesh.matrixWorldNeedsUpdate = true;
      u.uEye.value.copy(eye).applyMatrix4(back.copy(follow.matrixWorld).invert());
      u.uHeat.value = o.heat;
      u.uSize.value = o.size;
      u.uTail.value = o.tail;
      u.uBend.value.copy(o.bend);
      u.uGain.value = o.gain;
      u.uCover.value = o.cover;
      u.uAura.value = o.aura;
      const side = 1.15 + o.size * 0.95 + o.aura * 0.4, sway = o.tail * o.tail * 0.8;
      u.uMin.value.set(-side - Math.max(0, -o.bend.x) * sway, -side - Math.max(0, -o.bend.y) * sway, -o.tail - 0.6);
      u.uMax.value.set(side + 0.25 + Math.max(0, o.bend.x) * sway, side + 0.4 + Math.max(0, o.bend.y) * sway, 1.35);
    },
  };
}
export type Flame = ReturnType<typeof buildFlame>;

/* ------------------------------ the blast ------------------------------ */

/** A ball of fire torn into streaks that all point away from the blow, then smoke. `age` runs in seconds.
    The fist flies through it, so it is painted in two halves: what lies behind the fist, and after the flames what lies in front. */
export function buildBlast(solids: Solids, high: boolean) {
  const u = { uTime: U.uTime, tNoise: { value: blockNoise() }, ...solids, uNear: { value: 0.1 }, uFar: { value: 900 }, uEye: { value: new THREE.Vector3() }, uAge: { value: 0 }, uSeed: { value: 0 }, uCut: { value: 0 } };
  const mesh = new THREE.Group(), box = new THREE.BoxGeometry(2.3, 2.3, 2.3), half = (front: number) => new THREE.Mesh(box, new THREE.ShaderMaterial({
    ...PAINT, side: THREE.BackSide, uniforms: { ...u, uFront: { value: front } },
    vertexShader: /* glsl */ `varying vec3 vP; varying float vZ; void main(){ vP=position; vec4 mv=modelViewMatrix*vec4(position,1.); vZ=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `varying vec3 vP; varying float vZ; uniform vec3 uEye; uniform float uAge,uSeed,uTime,uCut,uFront; ${BLAZE} ${DEPTH}
      void main(){
        vec3 ray=vP-uEye; float L=length(ray); vec3 rd=ray/L; float b=dot(uEye,rd),c=dot(uEye,uEye)-1.3,q=b*b-c; if(q<=0.) discard; q=sqrt(q);
        float t=max(-b-q,0.),end=min(-b+q,solid()*L/vZ),cut=uCut*L/vZ; if(uFront>.5) end=min(end,cut); else t=max(t,cut); if(t>=end) discard;
        float dt=${high ? '.042' : '.08'},grow=1.-exp(-uAge*8.5),late=max(uAge-.22,0.); t+=dither()*dt; vec4 acc=vec4(0.);
        for(int i=0;i<${high ? 56 : 29};i++){
          if(t>end||acc.a>.985) break;
          vec3 p=uEye+rd*t; p.y-=late*late*.10; float r=length(p); vec3 w=vec3(tn(p*3.1+uSeed),tn(p*3.1+uSeed+5.),tn(p*3.1+uSeed+11.))-.5,dir=normalize(p+w*r*(.55+uAge*.9)+1e-4);
          // spikes of every size; a few reach far out
          float a=tn(dir*2.1+uSeed)*.34+tn(dir*6.5+uSeed*1.7)*.33+tn(dir*17.+uSeed*2.3)*.33; a=smoothstep(.22,.78,a); float edge=grow*(.46+.6*a),in_=1.-r/edge;
          if(in_>-.25){
            float n=tn(dir*9.+vec3(uSeed,r*2.6-uAge*5.-uTime*.5,0.))*.4+tn(dir*23.+vec3(r*4.4-uAge*7.-uTime*.8,uSeed,3.))*.36+tn(p*10.-dir*uAge*4.)*.24; n=smoothstep(.2,.8,n); float curl=tf(p*3.6-dir*uAge*1.6+uSeed);
            float heat=.2+in_*.85+(n-.5)*.95-uAge*.95+.4*exp(-uAge*12.)+.5*smoothstep(.5,0.,r/grow)*exp(-uAge*2.6); float rho=smoothstep(0.,.1,in_+(n-.5)*.35+(curl-.5)*.9*min(uAge*2.2,1.)-late*.62);
            if(rho>.002){ float fade=1.-smoothstep(.9,1.9,uAge),al=1.-exp(-rho*fade*mix(13.,5.,smoothstep(.1,.9,uAge))*dt*${high ? '1.' : '1.2'}); vec3 soot=mix(vec3(.018,.012,.011),vec3(.16,.035,.012),smoothstep(-.45,.02,heat));
              acc.rgb+=(1.-acc.a)*al*mix(soot,blaze(heat),smoothstep(-.04,.07,heat)); acc.a+=(1.-acc.a)*al; }
          }
          t+=dt;
        }
        if(acc.a<.002) discard; gl_FragColor=vec4(acc.rgb,acc.a*.97); }`,
  }));
  for (const front of [0, 1]) {
    const part = half(front);
    part.frustumCulled = false;
    part.renderOrder = front ? 32 : 30;
    mesh.add(part);
  }
  mesh.visible = false;
  return {
    mesh,
    /** `cut`: how deep in the picture the fist is */
    update(at: THREE.Vector3, radius: number, age: number, seed: number, eye: THREE.Vector3, cut: number) {
      mesh.visible = age > 0 && age < 1.9;
      if (!mesh.visible) return;
      mesh.position.copy(at);
      mesh.scale.setScalar(radius);
      u.uCut.value = cut;
      u.uEye.value.copy(eye).sub(at).divideScalar(radius);
      u.uAge.value = age;
      u.uSeed.value = seed;
    },
  };
}
export type Blast = ReturnType<typeof buildBlast>;
