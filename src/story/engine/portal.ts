import * as THREE from 'three';
import { mulberry32, smoothstep } from '../../lib/math';
import { U } from './kit';
import { GLSL_NOISE } from './noise';
import { PORTAL } from './path';

/** How far the tear has opened at a moment of the story, 0..1 */
export const tearAt = (s: number) => smoothstep(0.036, 0.095, s);

/* The opening starts as a four-pointed star on the arms of the cross and swells into a round gate. d < 0 is inside. */
const FIELD = /* glsl */ `uniform float uA,uR,uM,uRag,uTime; ${GLSL_NOISE}
  float star(vec2 p,float a){ vec2 q=abs(p); if(max(q.x,q.y)>a) return min(length(q-vec2(a,0.)),length(q-vec2(0.,a))); return a-length(q-a); }
  float field(vec2 p){ float d=mix(star(p,uA),length(p)-uR,uM); float n=fb3(vec3(p*1.15,uTime*.4))-.5+(vn3(vec3(p*4.6,uTime*1.1))-.5)*.4; return d+n*uRag; }`;
const VERT = /* glsl */ `varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

/** A tear in the picture. The world behind it is rendered with the same camera, so walking through is seamless. */
export function buildPortal(high: boolean) {
  const group = new THREE.Group();
  const uniforms = {
    uTime: U.uTime, uA: { value: 0 }, uR: { value: 2.9 }, uM: { value: 0 }, uRag: { value: 0 }, uGain: { value: 0 }, uThin: { value: 1 },
    tBeyond: { value: null as THREE.Texture | null }, tBeyondZ: { value: null as THREE.Texture | null }, uRes: { value: new THREE.Vector2(1, 1) },
  };
  const plane = new THREE.PlaneGeometry(16, 16);
  const pane = new THREE.Mesh(plane, new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, transparent: true, blending: THREE.NoBlending, depthFunc: THREE.AlwaysDepth,
    // it carries the depth of the world behind, so focus and dust treat the opening as air, not as a surface
    fragmentShader: /* glsl */ `varying vec2 vP; uniform sampler2D tBeyond,tBeyondZ; uniform vec2 uRes; ${FIELD}
      void main(){ float d=field(vP); if(d>0.) discard; vec2 uv=gl_FragCoord.xy/uRes; float e=.02; vec2 g=vec2(field(vP+vec2(e,0.))-d,field(vP+vec2(0.,e))-d)/e;
        vec2 u=clamp(uv-g*exp(d/.34)*.035,vec2(.001),vec2(.999)); gl_FragColor=vec4(texture2D(tBeyond,u).rgb,1.); gl_FragDepth=texture2D(tBeyondZ,uv).x; }`,
  }));
  const rim = new THREE.Mesh(plane, new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    fragmentShader: /* glsl */ `varying vec2 vP; uniform float uGain,uThin; ${FIELD}
      void main(){ float d=field(vP),a=abs(d)/uThin; float n=vn3(vec3(vP*2.2,uTime*1.6)); float core=exp(-a*a/.0011)*(.4+.9*n);
        // loose threads that split off the edge and join it again
        float w=abs(d-.1*uThin-(vn3(vec3(vP*3.1+7.,uTime*.8))-.5)*.42*uThin)/uThin; float loose=exp(-w*w/.00022)*smoothstep(.35,.75,vn3(vec3(vP*1.7,uTime*.7+4.)));
        float skin=exp(-a/(d>0.?.11:.05)); float air=exp(-a/(d>0.?.6:.12))*smoothstep(8.,5.,length(vP));
        gl_FragColor=vec4((vec3(7.5,.95,.42)*core+vec3(4.2,.5,.2)*loose+vec3(1.3,.075,.03)*skin+vec3(.42,.02,.01)*air)*uGain,1.); }`,
  }));
  pane.renderOrder = 29;
  rim.renderOrder = 30;

  // sparks pulled in through the opening
  const n = high ? 1500 : 600, r = mulberry32(17), seed = new Float32Array(n * 6 * 4), side = new Float32Array(n * 6 * 3);
  const quad = [[0, -1], [1, -1], [1, 1], [0, -1], [1, 1], [0, 1]];
  for (let i = 0; i < n; i++) {
    const k = [r(), r(), r(), r()];
    quad.forEach((c, j) => { seed.set(k, (i * 6 + j) * 4); side.set([c[0], c[1], 0], (i * 6 + j) * 3); });
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(side, 3));
  sg.setAttribute('aS', new THREE.BufferAttribute(seed, 4));
  const pull = { uTime: U.uTime, uGain: uniforms.uGain, uR: { value: 0 }, tDepth: { value: null as THREE.Texture | null }, uRes: uniforms.uRes, uNear: { value: 0.1 }, uFar: { value: 900 } };
  const sparks = new THREE.Mesh(sg, new THREE.ShaderMaterial({
    uniforms: pull, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `attribute vec4 aS; uniform float uTime,uR; varying float vK,vZ; varying vec2 vQ;
      vec3 at(float k){ float a=aS.x*6.2832+k*k*(1.1+aS.y*1.3); float r=mix(3.6+aS.z*4.6,uR*(.25+.75*aS.y),k*k); return vec3(cos(a)*r,sin(a)*r,(1.-k)*(1.-k)*(1.+aS.w*3.4)-.05); }
      void main(){ float k=fract(aS.w*7.+uTime*(.09+aS.z*.13)); vec3 p=at(k),q=at(max(k-.035-.05*k,0.)); vec3 t=normalize(p-q+1e-4); vec3 w=normalize(cross(t,vec3(0.,0.,1.))+1e-4);
        vec3 v=mix(q,p,position.x)+w*position.y*(.0035+.007*aS.y); vK=smoothstep(.1,.6,k)*smoothstep(1.,.86,k)*(.15+.85*aS.x*aS.x); vQ=position.xy; vec4 mv=modelViewMatrix*vec4(v,1.); vZ=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `uniform float uGain,uNear,uFar; uniform sampler2D tDepth; uniform vec2 uRes; varying float vK,vZ; varying vec2 vQ;
      void main(){ float z=texture2D(tDepth,gl_FragCoord.xy/uRes).x; if(uNear*uFar/(uFar-z*(uFar-uNear))<vZ) discard; gl_FragColor=vec4(mix(vec3(1.6,.1,.04),vec3(5.5,1.5,.8),vQ.x*vQ.x)*vQ.x*(1.-vQ.y*vQ.y)*vK*uGain,1.); }`,
  }));
  // drawn with the dust, after the depth of field, so they stay needle-sharp
  sparks.position.copy(PORTAL);
  sparks.visible = false;
  [pane, rim, sparks].forEach((m) => { m.frustumCulled = false; });
  group.add(pane, rim);

  return {
    group, uniforms, sparks, sparkDepth: pull.tDepth,
    /** `away` is how far the lens still is from the opening */
    update(s: number, away: number) {
      const reach = smoothstep(0.036, 0.074, s), round = smoothstep(0.058, 0.09, s);
      group.visible = reach > 0;
      uniforms.uA.value = 0.02 + reach * 4;
      uniforms.uM.value = round;
      uniforms.uR.value = 2.05;
      uniforms.uThin.value = 0.35 + 0.65 * smoothstep(0, 9, away);
      uniforms.uRag.value = 0.1 * reach + 0.26 * round;
      uniforms.uGain.value = smoothstep(0.036, 0.05, s);
      pull.uR.value = 0.5 + reach * 1.1;
    },
  };
}
export type Portal = ReturnType<typeof buildPortal>;
