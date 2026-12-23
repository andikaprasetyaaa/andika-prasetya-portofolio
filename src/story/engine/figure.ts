import * as THREE from 'three';
import { damp } from '../../lib/math';
import { FOG, U } from './kit';
import { GLSL_NOISE } from './noise';
import file from '../model/figure.bin?url';

/* The hooded iron figure. Its shape is sculpted by model/sculpt.mjs; the metal, the cloth and the cape are painted here. */

export interface FigureState {
  t: number;
  dt: number;
  /** The pointer's ray, or null when there is no pointer */
  ray: THREE.Ray | null;
  /** Extra turn of the head, radians */
  turn: number;
  nod: number;
  /** How bright the eyes burn, 0..1 */
  eyes: number;
  /** Which way the air pulls the cape, in the figure's own space */
  wind: THREE.Vector3;
  /** Light from above and from the ground */
  sky: THREE.Color;
  ground: THREE.Color;
  /** The strong light from the side */
  hot: THREE.Color;
}
export interface Figure { group: THREE.Group; update: (o: FigureState) => void; }

const REACH = 2.6;
/** Reads the sculpted half and mirrors it */
export async function loadFigure(): Promise<THREE.BufferGeometry[]> {
  const res = await fetch(file);
  if (!res.ok) throw new Error(`figure.bin: ${res.status}`);
  const data = await res.arrayBuffer(), head = new Uint32Array(data, 0, 5);
  let at = head.byteLength;
  return Array.from({ length: head[0] }, (_, k) => {
    const n = head[1 + k * 2], m = head[2 + k * 2];
    const p = new Int16Array(data, at, n * 4), q = new Int8Array(data, at + n * 8, n * 4), ix = new Uint16Array(data, at + n * 12, m);
    at += n * 12 + Math.ceil(m / 2) * 4;
    const pos = new Float32Array(n * 6), nor = new Int8Array(n * 8), wear = new Float32Array(n * 4), idx = new Uint32Array(m * 2);
    for (let i = 0; i < n; i++) for (const s of [0, 1]) {
      const j = s * n + i, f = s ? -1 : 1;
      pos.set([(p[i * 4] / 32767) * REACH * f, (p[i * 4 + 1] / 32767) * REACH, (p[i * 4 + 2] / 32767) * REACH], j * 3);
      nor.set([q[i * 4] * f, q[i * 4 + 1], q[i * 4 + 2], 0], j * 4);
      wear.set([p[i * 4 + 3] / 32767, (q[i * 4 + 3] / 127 + 1) / 2], j * 2);
    }
    for (let i = 0; i < m; i += 3) { idx.set([ix[i], ix[i + 1], ix[i + 2]], i); idx.set([ix[i] + n, ix[i + 2] + n, ix[i + 1] + n], m + i); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    g.setAttribute('aWear', new THREE.BufferAttribute(wear, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  });
}

const VERT = /* glsl */ `attribute vec2 aWear; varying vec3 vO,vN,vW; varying vec2 vA; varying float vD;
  void main(){ vO=position; vA=aWear; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vec4 mv=viewMatrix*w; vD=-mv.z; gl_Position=projectionMatrix*mv; }`;
/* Light that travels with the figure, so it looks the same in every chapter. Directions are relative to the lens. */
const LIGHT = /* glsl */ `uniform vec3 uSky,uGround,uHot; uniform float uTime;
  vec3 lens(vec3 v){ return normalize((vec4(v,0.)*viewMatrix).xyz); }
  float ggx(vec3 N,vec3 V,vec3 L,float r){ vec3 H=normalize(L+V); float a=r*r,nh=max(dot(N,H),0.),nl=max(dot(N,L),0.),nv=max(dot(N,V),1e-3),d=nh*nh*(a*a-1.)+1.; float k=a*.5+.03; return a*a/(3.1416*d*d+1e-5)*nl/((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.); }
  vec3 room(vec3 r,float rough){ float s=mix(.06,.6,rough); vec3 c=mix(uGround,uSky,smoothstep(-.7,.9,r.y)); vec3 q=(viewMatrix*vec4(r,0.)).xyz;
    c+=vec3(.74,.77,.80)*smoothstep(s,-s*.3,abs(q.y-.62)-.10)*smoothstep(.95,.1,abs(q.x-.12)); c+=uHot*.13*smoothstep(s,-s*.3,abs(q.x+.80)-.07)*smoothstep(1.,.1,abs(q.y)); c+=vec3(.03,.16,.085)*smoothstep(s,-s*.3,abs(q.x-.86)-.05)*smoothstep(1.,.1,abs(q.y)); return c; }`;

export function buildFigure([iron, cloth]: THREE.BufferGeometry[], high: boolean): Figure {
  const group = new THREE.Group(), body = new THREE.Group();
  group.add(body);
  const u = { ...U, uSky: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uHot: { value: new THREE.Color() }, uEyes: { value: 0 }, uWind: { value: new THREE.Vector3() } };

  const mask = new THREE.Mesh(iron, new THREE.ShaderMaterial({
    uniforms: u, vertexShader: VERT,
    fragmentShader: /* glsl */ `uniform float uEyes; varying vec3 vO,vN,vW; varying vec2 vA; varying float vD; ${FOG} ${GLSL_NOISE} ${LIGHT}
      void main(){ vec3 V=normalize(cameraPosition-vW),N=normalize(vN); float ao=vA.x,edge=vA.y;
        // beaten by hand: soft dents, then fine brushing
        float e=.05; vec3 p=vO*7.; float n0=vn3(p); vec3 g=vec3(vn3(p+vec3(e*7.,0.,0.)),vn3(p+vec3(0.,e*7.,0.)),vn3(p+vec3(0.,0.,e*7.)))-n0; N=normalize(N-(modelViewMatrixN(g))*.42);
        ${high ? 'vec3 b=vO*vec3(31.,46.,31.); float m0=vn3(b); vec3 gb=vec3(vn3(b+vec3(.4,0.,0.)),vn3(b+vec3(0.,.4,0.)),vn3(b+vec3(0.,0.,.4)))-m0; N=normalize(N-modelViewMatrixN(gb)*.13);' : 'float m0=.5;'}
        float grime=fb3(vO*3.1+4.),fine=vn3(vO*vec3(90.,14.,90.)); float worn=smoothstep(.56,.8,edge); float pit=smoothstep(.46,.2,edge);
        float rough=clamp(.27+.26*grime+.09*(fine-.5)+.12*(m0-.5)-.12*worn+.25*pit,.14,.8);
        vec3 f0=mix(vec3(.42,.40,.385),vec3(.27,.225,.19),smoothstep(.42,.68,grime)*.85); f0=mix(f0,vec3(.78,.76,.74),worn*.75); f0*=mix(1.,.34,pit)*mix(.45,1.,ao); f0*=.86+.28*fine;
        float nv=max(dot(N,V),0.); vec3 F=f0+(1.-f0)*pow(1.-nv,5.)*.6; vec3 R=reflect(-V,N); float so=clamp(pow(nv+ao,2.)-1.+ao,0.,1.)*mix(.25,1.,ao);
        vec3 c=room(R,rough)*F*so*1.05;
        c+=ggx(N,V,lens(vec3(.35,.8,.62)),rough)*vec3(.62,.61,.6)*F*ao; c+=ggx(N,V,lens(vec3(-.92,.12,.18)),rough+.08)*uHot*.42*F*mix(.3,1.,ao); c+=ggx(N,V,lens(vec3(.95,-.1,-.05)),rough+.05)*vec3(.12,.7,.33)*.42*F*mix(.3,1.,ao);
        c+=f0*(mix(uGround,uSky,N.y*.5+.5)*.16*ao+vec3(.05,.05,.053)*max(dot(N,lens(vec3(.35,.8,.62))),0.)*ao);
        // the fire behind the eyes licks the edges of the openings
        vec2 q=vec2(abs(vO.x)-.36,vO.y-.33); float lick=exp(-dot(q*vec2(1.,1.7),q*vec2(1.,1.7))*24.)*smoothstep(.2,.45,vO.z); c+=vec3(.9,.07,.018)*lick*uEyes*(.08+.9*(1.-ao))*(.85+.15*sin(uTime*7.));
        gl_FragColor=vec4(fogged(c,vD),1.); }`.replace(/modelViewMatrixN\(/g, 'turned('),
  }));
  // normals are bent in object space, so the bend has to follow the figure's rotation
  const frag = mask.material as THREE.ShaderMaterial;
  frag.vertexShader = VERT.replace('varying float vD;', 'varying float vD; varying mat3 vM;').replace('vO=position;', 'vO=position; vM=mat3(modelMatrix)/length(modelMatrix[0].xyz);');
  frag.fragmentShader = frag.fragmentShader.replace('varying float vD;', 'varying float vD; varying mat3 vM; vec3 turned(vec3 g){ return vM*g; }');

  const hood = new THREE.Mesh(cloth, new THREE.ShaderMaterial({
    uniforms: u, vertexShader: VERT, side: THREE.DoubleSide,
    fragmentShader: /* glsl */ `varying vec3 vO,vN,vW; varying vec2 vA; varying float vD; ${FOG} ${GLSL_NOISE} ${LIGHT}
      void main(){ vec3 V=normalize(cameraPosition-vW),N=normalize(vN); float ao=vA.x; float weave=vn3(vO*vec3(70.,26.,70.)); float soft=fb3(vO*2.3+9.); N=normalize(N+(vec3(weave,vn3(vO*40.+3.),vn3(vO*52.+7.))-.5)*.09);
        float nv=max(abs(dot(N,V)),0.); vec3 K=lens(vec3(.35,.8,.62)); float wrap=max((dot(N,K)+.35)/1.35,0.);
        vec3 dye=mix(vec3(.002,.017,.007),vec3(.007,.05,.021),soft)*(.75+.5*weave); float hem=smoothstep(.62,.86,vA.y);
        vec3 c=dye*(wrap*.55+mix(uGround,uSky,N.y*.5+.5)*.5)*mix(.18,1.,ao); vec3 sheen=vec3(.05,.42,.18);
        c+=sheen*pow(1.-nv,3.2)*(.03+.13*wrap)*ao; c+=ggx(N,V,K,.47)*sheen*.085*ao; c+=ggx(N,V,lens(vec3(-.92,.12,.18)),.45)*uHot*.016*ao; c+=ggx(N,V,lens(vec3(.95,-.1,-.05)),.42)*vec3(.03,.5,.2)*.12*ao;
        c+=hem*(vec3(.004,.05,.02)*(.35+wrap)+ggx(N,V,K,.28)*vec3(.07,.4,.18)*.5+ggx(N,V,lens(vec3(-.92,.12,.18)),.3)*uHot*.03)*mix(.4,1.,ao);
        gl_FragColor=vec4(fogged(c,vD),1.); }`,
  }));

  // darkness behind the mask, with two fires in it
  const inside = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), new THREE.ShaderMaterial({
    uniforms: u, vertexShader: `varying vec3 vP; void main(){ vP=position*vec3(.6,.95,.47)+vec3(0.,.05,0.); gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.); }`,
    fragmentShader: /* glsl */ `varying vec3 vP; uniform float uTime,uEyes; ${GLSL_NOISE} void main(){ vec2 q=vec2(abs(vP.x)-.345,vP.y-.325); q.y-=q.x*.36; float n=fb3(vec3(vP.xy*7.+vec2(0.,-uTime*.9),uTime*.5)); float r=length(q*vec2(1.,2.1)); vec3 c=vec3(.004,.003,.004);
      c+=(vec3(1.1,.06,.014)*exp(-r*r*60.)*(.4+n)+vec3(7.,1.5,.4)*exp(-r*r*520.)*(.6+.8*n))*uEyes; c+=vec3(.16,.008,.003)*exp(-dot(vP-vec3(0.,-.5,.3),vP-vec3(0.,-.5,.3))*16.)*n*uEyes*.8; gl_FragColor=vec4(c,1.); }`,
  }));

  // the cape: a sheet hung from the shoulders that burns away at its hem
  const A = high ? 150 : 90, B = high ? 70 : 40, sheet = new THREE.PlaneGeometry(1, 1, A, B);
  const cape = new THREE.Mesh(sheet, new THREE.ShaderMaterial({
    uniforms: u, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `uniform float uTime; uniform vec3 uWind; varying vec3 vO,vN,vW; varying vec2 vQ; varying float vD; ${GLSL_NOISE}
      vec3 skin(float a,float k){ float d=k*3.9; float w=mix(1.55,1.90,smoothstep(0.,.17,k))+k*.55; float f=.74+k*.35,b=1.06+k*1.; float ripple=sin(a*9.+vn3(vec3(a*1.3,k*2.,uTime*.25))*5.-uTime*1.1+k*3.)*.21*smoothstep(.1,1.,k)+sin(a*21.+k*5.-uTime*1.7)*.05*smoothstep(.1,1.,k);
        vec3 p=vec3(sin(a)*w,-1.72-d,cos(a)*(cos(a)>0.?f:b)-.05); p.xz*=1.+ripple; float g=k*k; p+=uWind*g*3.2; p.x+=sin(uTime*.9+k*4.)*.16*g; p.z+=(vn3(vec3(a*2.,k*3.-uTime*.8,uTime*.3))-.5)*.9*g; return p; }
      void main(){ float a=(uv.x-.5)*6.28318,k=1.-uv.y; vec3 p=skin(a,k); vec3 n=normalize(cross(skin(a+.02,k)-p,skin(a,k+.01)-p)); vQ=vec2(uv.x,k); vO=p; vN=normalize(mat3(modelMatrix)*-n); vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vec4 mv=viewMatrix*w; vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `varying vec3 vO,vN,vW; varying vec2 vQ; varying float vD; ${FOG} ${GLSL_NOISE} ${LIGHT}
      void main(){ vec3 ring=vec3(cos(vQ.x*6.2832),sin(vQ.x*6.2832),0.)*1.6; float n=fb3(ring*1.5+vec3(0.,0.,vQ.y*3.2-uTime*.10))*.72+vn3(ring*8.+vec3(0.,0.,vQ.y*15.-uTime*.4))*.28; float cut=n-smoothstep(.30,1.02,vQ.y)*.95+.08; if(cut<0.) discard;
        vec3 V=normalize(cameraPosition-vW),N=normalize(vN); if(dot(N,V)<0.) N=-N; float weave=vn3(vO*vec3(46.,20.,46.)); vec3 K=lens(vec3(.35,.8,.62)); float wrap=max((dot(N,K)+.35)/1.35,0.),nv=max(dot(N,V),0.); float in_=smoothstep(0.,.12,vQ.y);
        vec3 dye=mix(vec3(.002,.017,.007),vec3(.007,.05,.021),fb3(vO*1.7))*(.75+.5*weave); vec3 c=dye*(wrap*.55+mix(uGround,uSky,N.y*.5+.5)*.5)*(.25+.75*in_); c+=vec3(.05,.42,.18)*pow(1.-nv,3.)*(.02+.12*wrap); c+=ggx(N,V,K,.47)*vec3(.05,.42,.18)*.085; c+=ggx(N,V,lens(vec3(-.92,.12,.18)),.45)*uHot*.018; c+=ggx(N,V,lens(vec3(.95,-.1,-.05)),.45)*vec3(.03,.5,.2)*.12;
        c*=.35+.65*smoothstep(0.,.16,cut); float burn=smoothstep(.035,0.,cut); c+=mix(vec3(1.6,.09,.02),vec3(8.,1.9,.5),smoothstep(.022,.0,cut))*burn*(.6+.4*sin(uTime*5.+vQ.x*60.)); c+=vec3(.5,.03,.01)*smoothstep(.12,0.,cut)*.5;
        gl_FragColor=vec4(fogged(c,vD),1.); }`,
  }));
  [mask, hood, inside, cape].forEach((m) => { m.frustumCulled = false; body.add(m); });

  const c = new THREE.Vector3(), near = new THREE.Vector3();
  let ax = 0, ay = 0;
  return {
    group,
    update: ({ t, dt, ray, turn, nod, eyes, wind, sky, ground, hot }) => {
      u.uSky.value.copy(sky);
      u.uGround.value.copy(ground);
      u.uHot.value.copy(hot);
      u.uEyes.value = eyes;
      u.uWind.value.copy(wind);
      // the gaze follows the pointer
      let wx = 0, wy = 0;
      if (ray) {
        group.getWorldPosition(c);
        ray.closestPointToPoint(c, near);
        group.worldToLocal(near);
        wx = Math.max(-0.5, Math.min(0.5, near.x * 0.11));
        wy = Math.max(-0.26, Math.min(0.26, -near.y * 0.09));
      }
      ax = damp(ax, wx, 3.4, dt);
      ay = damp(ay, wy, 3.4, dt);
      body.rotation.set(nod + ay + Math.sin(t * 0.7) * 0.018, turn + ax + Math.sin(t * 0.43) * 0.03, Math.sin(t * 0.55) * 0.016 - ax * 0.12);
    },
  };
}
