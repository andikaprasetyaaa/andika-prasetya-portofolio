import * as THREE from 'three';
import { FOG, U } from './kit';
import { BLAZE, blockNoise } from './fire';
import file from '../model/fist.bin?url';

/* The burning fist. Its shape is sculpted by model/fist.mjs; the skin and the heat in it are painted here, the flames in fire.ts. */

export interface FistShape {
  skin: THREE.BufferGeometry;
  /** Distance to the skin, sampled in the box between lo and hi; the flames are wrapped around it */
  field: THREE.Data3DTexture;
  lo: THREE.Vector3;
  hi: THREE.Vector3;
  /** The largest distance the field can hold */
  far: number;
}

const REACH = 4;
export async function loadFist(): Promise<FistShape> {
  const res = await fetch(file);
  if (!res.ok) throw new Error(`fist.bin: ${res.status}`);
  const data = await res.arrayBuffer(), [n, m, dx, dy, dz] = new Uint32Array(data, 0, 5), box = new Float32Array(data, 20, 7);
  let at = 48;
  const p = new Int16Array(data, at, n * 4), q = new Int8Array(data, at + n * 8, n * 4), ix = new Uint16Array(data, at + n * 12, m);
  at += n * 12 + Math.ceil(m / 2) * 4;
  const pos = new Float32Array(n * 3), wear = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) pos[i * 3 + c] = (p[i * 4 + c] / 32767) * REACH;
    wear.set([p[i * 4 + 3] / 32767, (q[i * 4 + 3] / 127 + 1) / 2], i * 2);
  }
  const skin = new THREE.BufferGeometry();
  skin.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  skin.setAttribute('normal', new THREE.BufferAttribute(q, 4, true));
  skin.setAttribute('aWear', new THREE.BufferAttribute(wear, 2));
  skin.setIndex(new THREE.BufferAttribute(ix, 1));
  const field = new THREE.Data3DTexture(new Uint8Array(data, at, dx * dy * dz), dx, dy, dz);
  field.format = THREE.RedFormat;
  field.minFilter = field.magFilter = THREE.LinearFilter;
  field.unpackAlignment = 1;
  field.needsUpdate = true;
  return { skin, field, lo: new THREE.Vector3(box[0], box[1], box[2]), hi: new THREE.Vector3(box[3], box[4], box[5]), far: box[6] };
}

export interface FistState {
  /** How hot the knuckles are, 0..1 */
  heat: number;
  /** Light from above and from the ground */
  sky: THREE.Color;
  ground: THREE.Color;
}

export function buildFist(shape: FistShape, high: boolean) {
  const group = new THREE.Group();
  const u = { ...U, tNoise: { value: blockNoise() }, uSky: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uHeat: { value: 0.4 } };
  const skin = new THREE.Mesh(shape.skin, new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: /* glsl */ `attribute vec2 aWear; varying vec3 vO,vN,vW; varying vec2 vA; varying float vD; varying mat3 vM;
      void main(){ vO=position; vA=aWear; vM=mat3(modelMatrix)/length(modelMatrix[0].xyz); vN=vM*normal; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vec4 mv=viewMatrix*w; vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `varying vec3 vO,vN,vW; varying vec2 vA; varying float vD; varying mat3 vM; uniform vec3 uSky,uGround; uniform float uTime,uHeat; ${FOG} ${BLAZE}
      vec3 lens(vec3 v){ return normalize((vec4(v,0.)*viewMatrix).xyz); }
      float ggx(vec3 N,vec3 V,vec3 L,float r){ vec3 H=normalize(L+V); float a=r*r,nh=max(dot(N,H),0.),nl=max(dot(N,L),0.),nv=max(dot(N,V),1e-3),d=nh*nh*(a*a-1.)+1.; float k=a*.5+.03; return a*a/(3.1416*d*d+1e-5)*nl/((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.); }
      // two layers of noise, each tilted its own way: their grids cannot be seen
      const mat3 TILT=mat3(.36,.48,-.8,-.8,.6,0.,.48,.64,.6); float pore(vec3 p){ vec3 q=TILT*p; return tn(q)*.5+tn(TILT*q*1.37+5.3)*.5; }
      // light bleeds through skin, red furthest
      vec3 soft(float d){ vec3 w=vec3(.42,.27,.2); return max((d+w)/(1.+w),0.)/(1.+w); }
      void main(){
        // the arm burns away behind the wrist
        float eat=smoothstep(.24,.76,tf(vec3(vO.xy*3.8,vO.z*1.15+uTime*1.5))), gone=smoothstep(-.95,-2.1,vO.z), cut=eat-gone*1.25+.1,rim=clamp(cut/max(fwidth(cut),1e-4)+.5,0.,1.); if(rim<=0.) discard;
        vec3 V=normalize(cameraPosition-vW),N=normalize(vN); float ao=pow(clamp(vA.x,0.,1.),2.6),edge=vA.y; // clamped: at the rim of a triangle it can fall outside 0..1
        ${high ? 'float px=length(fwidth(vO)),near=smoothstep(.032,.012,px); float p0=mix(.5,pore(vO*40.),near); vec3 g=(vec3(pore(vO*40.+vec3(.6,0.,0.)),pore(vO*40.+vec3(0.,.6,0.)),pore(vO*40.+vec3(0.,0.,.6)))-p0)*near*.2; float p1=pore(vO*9.); g+=(vec3(pore(vO*9.+vec3(.5,0.,0.)),pore(vO*9.+vec3(0.,.5,0.)),pore(vO*9.+vec3(0.,0.,.5)))-p1)*.14; N=normalize(N-vM*g);' : 'float p0=.5;'}
        float blot=tf(vO*2.6+4.), fold=smoothstep(.45,.2,edge), bone=smoothstep(.6,.88,edge);
        vec3 tone=mix(vec3(.37,.215,.142),vec3(.31,.14,.085),clamp(fold*.7+bone*.4+(blot-.5)*.9,0.,1.))*(.84+.32*p0);
        vec3 K=lens(vec3(.45,.75,.65)), F=lens(vec3(-.9,.1,-.25)), B=lens(vec3(.85,-.35,-.4)); float nv=clamp(dot(N,V),0.,1.);
        // the fire that wraps the hand lights it from behind and from the sides
        float back=smoothstep(.75,-.9,vO.z), lick=.55+.9*tn(vO*2.2+vec3(0.,0.,uTime*3.4)); vec3 flame=vec3(1.7,.62,.17)*lick*(.3+.8*uHeat);
        vec3 lit=soft(dot(N,K))*vec3(1.1,1.04,1.)*1.25+mix(uGround,uSky,N.y*.5+.5)*.6+pow(max(dot(N,F),0.),1.4)*flame*1.5+pow(max(dot(N,B),0.),1.4)*flame*1.2+flame*back*.22;
        vec3 c=tone*lit*mix(vec3(.09,.075,.07),vec3(1.),ao);
        float fr=.04+.5*pow(1.-nv,5.); c+=(ggx(N,V,K,.42)*vec3(1.)*1.1+ggx(N,V,F,.4)*flame*1.2+ggx(N,V,B,.4)*flame)*fr*ao*1.6; c+=flame*pow(1.-nv,3.)*.3*ao;
        // heat spreads from the knuckles in streaks and runs back along the hand; the skin chars before it glows
        vec3 a=vO-HUB; float u=length(a*vec3(1.,1.,.9)),r=length(a.xy),hot=smoothstep(.5,.78,uHeat),graze=pow(1.-nv,1.5); vec2 dir=a.xy/max(r,.22); float sway=(tn(vO*2.3+vec3(0.,0.,uTime*.5))-.5)*.5+(tn(vO*7.5+3.)-.5)*.16; dir=mat2(cos(sway),-sin(sway),sin(sway),cos(sway))*dir;
        float w1=.38*smoothstep(.05,.3,r),w2=.34*hot*smoothstep(.14,.42,r),s=(tn(vec3(dir*3.4,u*1.9-uTime*1.3))*.28+tn(vec3(dir*9.5+5.,u*2.9-uTime*2.7))*w1+tn(vec3(dir*24.+9.,u*4.4-uTime*4.4))*w2)/(.28+w1+w2); s=smoothstep(.27,.73,s);
        float k=uHeat*1.5-u*(1.1-.4*uHeat)-.34-.26*smoothstep(.74,.46,uHeat)+(s-.5)*(.2+1.1*smoothstep(.25,.9,uHeat))+bone*.2+uHeat*.62*smoothstep(.78,.43,u)*smoothstep(.35,.75,uHeat)+hot*.55*exp(-r*r*11.); k-=(1.-ao)*.55*(1.-.7*hot)+pow(1.-nv,2.)*.32;
        // the arm glows through, and its torn end takes the colour of the flames around it
        float arm=smoothstep(-.75,-1.95,vO.z); k=max(k,max(arm*2.05-1.1+(eat-.5)*.6,smoothstep(.16,.03,cut)*2.-1.2)-.8*graze); k=mix(k,.6-.42*graze,smoothstep(.07,0.,cut));
        float ember=fold*(.25+1.1*tn(vO*3.1-vec3(0.,uTime*.35,uTime*.6)))*smoothstep(.12,.5,uHeat); c*=1.-.8*smoothstep(-.34,.02,k); c+=vec3(2.6,.3,.028)*ember*ember*1.3;
        float on=smoothstep(-.04,.24,k); c=mix(c,blaze(k*.95),on); c+=vec3(1.3,.07,.012)*smoothstep(-.2,.04,k)*(1.-on)*.35;
        gl_FragColor=vec4(fogged(c,vD),rim); }`,
    alphaToCoverage: true,
  }));
  skin.frustumCulled = false;
  group.add(skin);
  return {
    group,
    update: ({ heat, sky, ground }: FistState) => {
      u.uSky.value.copy(sky);
      u.uGround.value.copy(ground);
      u.uHeat.value = heat;
    },
  };
}
export type Fist = ReturnType<typeof buildFist>;
