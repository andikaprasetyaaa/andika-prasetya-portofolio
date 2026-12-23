import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { clamp, lerp, mulberry32, smoothstep } from '../../lib/math';
import { voronoiBall } from './cells';
import { BLAZE, RIM, blockNoise } from './fire';
import { FOG, U, flare } from './kit';
import { GLSL_NOISE, fbm3 } from './noise';

/* A small planet with a ring. The fist sits inside it: the first blow cracks the crust, the second one goes through, the third one
   blows the whole thing apart and tears the way open into the next world. Everything follows the scroll, both ways. */

type V3 = THREE.Vector3;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Its radius, how thick the crust is, and the molten ball under it */
export const RADIUS = 4.2;
const DEEP = 1, CORE = 3.12;
/** Where the light comes from, and which way the ring faces */
const SUN = V(-0.66, 0.5, 0.56).normalize(), TILT = V(0.3, 0.87, 0.36).normalize();
const RING_A = 1.4, RING_B = 2.02;

/** The three blows; the last one blows it apart */
export const BLOWS = [0.641, 0.649, 0.657];
/** How hard the picture is hit at a moment, 0..1 */
export const blowAt = (s: number) => BLOWS.reduce((a, b, i) => Math.max(a, (0.4 + i * 0.3) * smoothstep(b - 0.0014, b, s) * (1 - smoothstep(b, b + (i === 2 ? 0.012 : 0.005), s))), 0);
/** How far the cracks have run, as an angle from the point that is hit */
const reachAt = (s: number) => 0.62 * smoothstep(BLOWS[0] - 0.0012, BLOWS[0] + 0.0012, s) + 1.15 * smoothstep(BLOWS[1] - 0.0012, BLOWS[1] + 0.0012, s) + 3 * smoothstep(BLOWS[2] - 0.0015, BLOWS[2] + 0.001, s);
/** Time since it blew apart, 0..1 until the lens has passed through */
export const blastAt = (s: number) => Math.max(0, (s - BLOWS[2] + 0.0006) / 0.052);
/** The same clock for the few pieces that already go with the second blow */
const pokeAt = (s: number) => Math.max(0, (s - BLOWS[1] + 0.0008) / 0.052);

/* ------------------------------ the land ------------------------------ */

/** Paints the surface once into a cube map: which way the ground faces (rgb) and how high it is (a). Far too much work to do for every frame. */
function paintLand(renderer: THREE.WebGLRenderer, size: number) {
  const target = new THREE.WebGLCubeRenderTarget(size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  const u = { uX: { value: V() }, uY: { value: V() }, uZ: { value: V() }, uStep: { value: 2 / size } };
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: u, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: /* glsl */ `varying vec2 vP; uniform vec3 uX,uY,uZ; uniform float uStep; ${GLSL_NOISE}
      float hills(vec3 p,int n){ float a=.5,s=0.; for(int i=0;i<n;i++){ s+=a*vn3(p); p=p*2.03+vec3(11.3,5.7,8.1); a*=.5; } return s; }
      float ridges(vec3 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ float n=1.-abs(vn3(p)*2.-1.); s+=a*n*n; p=p*2.07+vec3(3.1,9.2,4.7); a*=.52; } return s; }
      // craters: a bowl with a flat floor, a raised rim and a skirt of thrown-out ground
      float craters(vec3 d,float k,float seed,float rare){ vec3 q=d*k,b=floor(q); float h=0.;
        for(int i=0;i<27;i++){ vec3 c=b+vec3(float(i%3)-1.,float((i/3)%3)-1.,float(i/9)-1.)+.5; if(abs(length(c)-k)>1.||h13(c+seed)<rare) continue;
          vec3 o=normalize(c+(vec3(h13(c+seed+7.),h13(c+seed+13.),h13(c+seed+19.))-.5)*.7)*k; float w=h13(c+seed+23.),R=mix(.14,.6,w*w*w),r=length(q-o)/R; if(r>2.4) continue;
          h+=R*(-.36*(1.-smoothstep(.3,1.,r))+.16*exp(-(r-1.)*(r-1.)*30.)+.05*exp(-(r-1.)*2.6)*smoothstep(.9,1.1,r)*smoothstep(2.4,1.8,r)); }
        return h/k; }
      float land(vec3 d){ vec3 w=vec3(hills(d*1.7+3.,4),hills(d*1.7+17.,4),hills(d*1.7+31.,4))-.47; float base=hills(d*1.5+w*2.2+1.7,6),up=smoothstep(.42,.6,base);
        float h=.11+(base-.47)*.24+up*.045+up*ridges(d*4.2+w*3.)*.075+(hills(d*21.,4)-.47)*.012;
        return h+craters(d,2.3,1.,.55)*1.1+craters(d,5.1,2.,.4)*1.1+craters(d,11.,3.,.35)*1.2+craters(d,23.,4.,.3)*1.2+craters(d,47.,5.,.35); }
      void main(){ vec3 d=normalize(uX*vP.x+uY*vP.y+uZ),a=normalize(cross(d,abs(d.y)<.8?vec3(0.,1.,0.):vec3(1.,0.,0.))),b=cross(d,a); float h=land(d),e=uStep*1.1;
        vec3 n=normalize(d-(a*(land(normalize(d+a*e))-h)+b*(land(normalize(d+b*e))-h))/e*1.05); gl_FragColor=vec4(n*.5+.5,clamp(h*3.4,0.,1.)); }`,
  }));
  const before = renderer.getRenderTarget();
  // the six sides in the order and with the axes that cube maps use
  const sides: Array<[V3, V3, V3]> = [[V(0, 0, -1), V(0, -1, 0), V(1)], [V(0, 0, 1), V(0, -1, 0), V(-1)], [V(1), V(0, 0, 1), V(0, 1)], [V(1), V(0, 0, -1), V(0, -1)], [V(1), V(0, -1), V(0, 0, 1)], [V(-1), V(0, -1), V(0, 0, -1)]];
  sides.forEach(([x, y, z], i) => {
    u.uX.value.copy(x); u.uY.value.copy(y); u.uZ.value.copy(z);
    target.texture.generateMipmaps = i === 5; // once, when all six are there
    renderer.setRenderTarget(target, i);
    quad.render(renderer);
  });
  renderer.setRenderTarget(before);
  (quad.material as THREE.Material).dispose();
  quad.dispose();
  return target;
}

/* ------------------------------ the pieces ------------------------------ */

const TOP = 0, ROCK = 1, COLD = 2;

/** The crust, already cut, with loose rubble under it and boulders in the ring. At rest the pieces fit together without a visible seam. */
function cutCrust(high: boolean) {
  const r = mulberry32(88), pos: number[] = [], nor: number[] = [], cen: number[] = [], rot: number[] = [], vel: number[] = [], tag: number[] = [];
  let C = V(), spin = [0, 0, 1, 0], fly = [0, 0, 0, 0];
  const vert = (p: V3, n: V3, e: number, kind: number, heat: number) => { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); cen.push(C.x, C.y, C.z); rot.push(...spin); vel.push(...fly); tag.push(e, kind, heat); };
  const ab = V(), ac = V(), n = V(), mid = V();
  /** A triangle that is turned to look away from the middle of its piece */
  const tri = (a: V3, b: V3, c: V3, kind: number, e: [number, number, number], heat: [number, number, number]) => {
    n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
    if (n.lengthSq() < 1e-12) return;
    n.normalize();
    const flip = n.dot(mid.copy(a).add(b).add(c).divideScalar(3).sub(C)) < 0;
    if (flip) n.negate();
    vert(a, n, e[0], kind, heat[0]);
    if (flip) { vert(c, n, e[2], kind, heat[2]); vert(b, n, e[1], kind, heat[1]); } else { vert(b, n, e[1], kind, heat[1]); vert(c, n, e[2], kind, heat[2]); }
  };
  const turn = (most: number) => { const a = V(r() - 0.5, r() - 0.5, r() - 0.5).normalize(); spin = [a.x, a.y, a.z, (r() < 0.5 ? -1 : 1) * most]; };
  /** Outward, and on the near side also away from the line on which the fist comes out. Pieces with a negative delay go with the second blow. */
  const launch = (d: V3, first: boolean, force: number) => {
    const an = r() * 6.2832, side = Math.hypot(d.x, d.y) > 0.12 ? V(d.x, d.y).normalize() : V(Math.cos(an), Math.sin(an)), near = smoothstep(-0.1, 0.9, d.z);
    const v = d.clone().multiplyScalar((3 + r() * 6) * force).addScaledVector(side, near * (2.4 + r() * 4.2) * force);
    v.z += near * r() * r() * 11;
    if (first) v.copy(side).multiplyScalar(2.6 + r() * 5).setZ(2.5 + r() * 7);
    fly = [v.x, v.y, v.z, first ? -1 : (1 - near) * 0.016 + r() * 0.02];
  };

  // small cells where the fist comes through, large ones on the far side
  const sites: V3[] = [], belt = (count: number, a: number, b: number) => {
    for (let i = 0; i < count; i++) {
      let best = V(), gap = -1;
      for (let k = 0; k < 3; k++) { const z = lerp(Math.cos(a), Math.cos(b), r()), an = r() * 6.2832, q = Math.sqrt(1 - z * z), p = V(Math.cos(an) * q, Math.sin(an) * q, z), d = sites.reduce((m, o) => Math.min(m, o.distanceToSquared(p)), 9); if (d > gap) { gap = d; best = p; } }
      sites.push(best);
    }
  };
  const k = high ? 1 : 0.62;
  belt(Math.round(24 * k), 0, 0.34); belt(Math.round(66 * k), 0.34, 0.95); belt(Math.round(86 * k), 0.95, 1.95); belt(Math.round(40 * k), 1.95, Math.PI);
  // neighbours share their edges, so the same wobble at the same place keeps them fitting
  const wobble = (d: V3) => { const w = (o: number) => (fbm3(d.x * 5.3 + o, d.y * 5.3, d.z * 5.3) - 0.47) * 0.1 + (fbm3(d.x * 17 + o, d.y * 17, d.z * 17, 2) - 0.37) * 0.022; return d.set(d.x + w(0), d.y + w(20), d.z + w(40)).normalize(); };
  const step = high ? 0.045 : 0.09, at = (d: V3, m: V3, inset: number, radius: number) => d.clone().lerp(m, inset).normalize().multiplyScalar(radius);
  for (const poly of voronoiBall(sites)) {
    const P: V3[] = [];
    poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], m = Math.max(1, Math.min(14, Math.round(p.angleTo(q) / step))); for (let j = 0; j < m; j++) P.push(wobble(p.clone().lerp(q, j / m).normalize())); });
    const m = P.reduce((a, p) => a.add(p), V()).normalize(), size = Math.max(...P.map((p) => p.angleTo(m))), low = RADIUS - DEEP * (0.62 + r() * 0.5), first = Math.acos(clamp(m.z, -1, 1)) < 0.3;
    C = m.clone().multiplyScalar((RADIUS + low) / 2);
    turn(0.7 + r() * (0.8 + 0.55 / Math.max(size, 0.12)));
    launch(m, first, 1);
    const top = m.clone().multiplyScalar(RADIUS), base = m.clone().multiplyScalar(low);
    const ring = P.map((p) => at(p, m, 0.42, RADIUS)), rim = P.map((p) => p.clone().multiplyScalar(RADIUS)), belly = P.map((p) => at(p, m, (r() - 0.35) * 0.16, lerp(RADIUS, low, 0.3 + r() * 0.3))), foot = P.map((p) => at(p, m, 0.12 + r() * 0.24, low + (r() - 0.3) * 0.22));
    P.forEach((p, i) => {
      const j = (i + 1) % P.length, reach = Math.abs(Math.asin(clamp(ab.crossVectors(p, P[j]).normalize().dot(m), -1, 1))) * RADIUS, e = reach * 0.42;
      tri(top, ring[i], ring[j], TOP, [reach, e, e], [0, 0, 0]);
      tri(ring[i], rim[i], rim[j], TOP, [e, 0, 0], [0, 0, 0]); tri(ring[i], rim[j], ring[j], TOP, [e, 0, e], [0, 0, 0]);
      tri(rim[i], belly[i], belly[j], ROCK, [0, 0.1, 0.1], [0, 0.45, 0.45]); tri(rim[i], belly[j], rim[j], ROCK, [0, 0.1, 0], [0, 0.45, 0]);
      tri(belly[i], foot[i], foot[j], ROCK, [0.1, 0.1, 0.1], [0.45, 1, 1]); tri(belly[i], foot[j], belly[j], ROCK, [0.1, 0.1, 0.1], [0.45, 1, 0.45]);
      tri(base, foot[i], foot[j], ROCK, [0.1, 0.1, 0.1], [1, 1, 1]);
    });
  }

  // rubble that lies under the crust until it opens, and the larger rocks that travel with the ring
  const chip = new THREE.OctahedronGeometry(1, 0), cp = chip.getAttribute('position'), side = V().crossVectors(TILT, V(0, 0, 1)).normalize(), front = V().crossVectors(side, TILT);
  const stone = (kind: number, s: number) => {
    const k3 = [s * (0.6 + r() * 0.8), s * (0.6 + r() * 0.8), s * (0.5 + r() * 0.7)], heat = r();
    for (let j = 0; j < cp.count; j += 3) { const p = [0, 1, 2].map((o) => V(cp.getX(j + o) * k3[0], cp.getY(j + o) * k3[1], cp.getZ(j + o) * k3[2]).add(C)); tri(p[0], p[1], p[2], kind, [0.1, 0.1, 0.1], [heat, heat, heat]); }
  };
  for (let i = 0; i < (high ? 640 : 240); i++) {
    const z = lerp(1, i % 3 ? 0.1 : -1, r()), an = r() * 6.2832, q = Math.sqrt(1 - z * z), d = V(Math.cos(an) * q, Math.sin(an) * q, z);
    C = d.clone().multiplyScalar(lerp(CORE + 0.15, RADIUS - 0.35, r()));
    turn(4 + r() * 9);
    launch(d, r() < 0.12 && z > 0.93, 1.1 + r() * 1.5);
    stone(ROCK, 0.035 + r() ** 3 * 0.2);
  }
  for (let i = 0; i < (high ? 190 : 80); i++) {
    const an = r() * 6.2832, R = RADIUS * lerp(RING_A + 0.04, RING_B + 0.08, Math.sqrt(r())), d = V().addScaledVector(side, Math.cos(an)).addScaledVector(front, Math.sin(an));
    C = d.clone().multiplyScalar(R).addScaledVector(TILT, (r() - 0.5) * 0.14);
    turn(2 + r() * 5);
    launch(d, false, 0.8 + r());
    fly[3] = 0.012 + (R / RADIUS - 1) * 0.022;
    stone(COLD, 0.022 + r() ** 4 * 0.13);
  }
  chip.dispose();
  const g = new THREE.BufferGeometry(), put = (name: string, a: number[], size: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, size));
  put('position', pos, 3); put('normal', nor, 3); put('aC', cen, 3); put('aR', rot, 4); put('aV', vel, 4); put('aE', tag, 3);
  return g;
}

/* ------------------------------ the whole thing ------------------------------ */

/** How far the cracks have run at a point of the crust: long fingers, not a neat disc */
const SPREAD = /* glsl */ `uniform float uReach; float spread(vec3 d){ vec2 q=d.xy/max(length(d.xy),1e-4); float n=vn3(vec3(q*2.4,3.))*.6+vn3(vec3(q*6.5,8.))*.55; return clamp((uReach*(.45+.95*n)-acos(clamp(d.z,-1.,1.)))/.4,0.,1.); }`;
const GONE = /* glsl */ `uniform float uBlast; float after(float lag){ return max(uBlast-lag,0.); } float thrown(float go){ return 1.-exp(-go*5.5); }`;

export function buildPlanet(high: boolean, renderer: THREE.WebGLRenderer) {
  const group = new THREE.Group(), body = new THREE.Group(), r = mulberry32(12);
  const land = paintLand(renderer, high ? 1024 : 448);
  const u = {
    ...U, tNoise: { value: blockNoise() }, tLand: { value: land.texture }, uTurn: { value: new THREE.Matrix3() }, uSun: { value: SUN }, uTilt: { value: TILT },
    uReach: { value: 0 }, uPush: { value: 0 }, uBlast: { value: 0 }, uPoke: { value: 0 }, uHeat: { value: 0 }, uWave: { value: new THREE.Vector2(9, 0) }, uBurn: { value: 0 },
  };
  /** Light that is left where the ring lets it through, and the pattern of the ring itself */
  const BANDS = /* glsl */ `float bands(float r){ float x=(r/${RADIUS.toFixed(2)}-${RING_A.toFixed(2)})/${(RING_B - RING_A).toFixed(2)}; float a=.45+.55*tn(vec3(x*13.,2.5,1.))+.5*(tn(vec3(x*41.,7.5,1.))-.5); a*=smoothstep(0.,.05,x)*smoothstep(1.,.93,x)*(1.-.92*smoothstep(.035,.02,abs(x-.63)))*(1.-.6*smoothstep(.02,.008,abs(x-.3))); return clamp(a,0.,1.); }`;

  const crust = new THREE.Mesh(cutCrust(high), new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: /* glsl */ `attribute vec3 aC,aE; attribute vec4 aR,aV; uniform float uPush,uPoke; uniform vec2 uWave; uniform vec3 uSun; varying vec3 vP,vN,vL,vV,vH,vE; varying float vGo,vD,vK; ${GLSL_NOISE} ${SPREAD} ${GONE}
      vec3 about(vec3 v,vec3 k,float a){ float c=cos(a),s=sin(a); return v*c+cross(k,v)*s+k*dot(k,v)*(1.-c); }
      void main(){
        vec3 n=normalize(aC); float a=acos(clamp(n.z,-1.,1.)),bound=step(aE.y,1.5),swell=spread(n)*uPush*bound,go=aV.w<-.5?uPoke:after(aV.w),burst=thrown(go);
        // the crust swells where it is hit, and every blow runs around the whole planet as a wave
        float lift=swell*(.07+.3*exp(-a*a*4.)+.16*aR.y*aR.y)+uWave.y*exp(-pow((a-uWave.x)/.22,2.))*.16*bound, ang=aR.w*(burst*.75+go*1.5)+aR.x*.2*swell;
        vec3 p=aC+n*lift+about((position-aC)*(1.-.045*swell),aR.xyz,ang)+aV.xyz*(burst+go*.35);
        vP=position; vN=normal; vE=aE; vGo=burst; vK=fract(aR.x*37.1+aR.z*11.3+aC.x);
        // light and sight are turned back into the piece, so that its surface can stay as it was painted
        vec4 w=modelMatrix*vec4(p,1.); vL=about(uSun,aR.xyz,-ang); vV=about(cameraPosition-w.xyz,aR.xyz,-ang); vH=about(-p,aR.xyz,-ang);
        vec4 mv=viewMatrix*w; vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `varying vec3 vP,vN,vL,vV,vH,vE; varying float vGo,vD,vK; uniform samplerCube tLand; uniform mat3 uTurn; uniform vec3 uRim,uTilt; uniform vec2 uWave; uniform float uHeat,uTime,uBurn,uPush; ${FOG} ${GLSL_NOISE} ${SPREAD} ${BLAZE} ${BANDS} ${GONE}
      void main(){
        float eat=1.; if(uBurn>0.){ eat=tn(vP*1.7+vK*9.)*.75+tn(vP*4.1+3.)*.25-(uBurn*1.5-.5*vK); if(eat<0.) discard; }
        vec3 V=normalize(vV),L=normalize(vL),N,c,d=normalize(vP); float hd=length(vH),n0=tn(vP*4.6),open=spread(d)*step(vE.y,1.5),heat=0.,day=1.; vec3 fire=vec3(1.7,.46,.08)*uHeat*smoothstep(0.,.12,uBlast)/(1.+hd*hd*.05);
        if(vE.y<.5){
          vec3 m=uTurn*d; vec4 g=textureCube(tLand,m); N=normalize((g.xyz*2.-1.)*uTurn); float h=g.a,far=tf(m*3.3+5.),lat=abs(m.y)+(far-.5)*.2+(h-.4)*.12;
          // dark basins, pale highlands, rust in between and ice on the poles
          c=mix(vec3(.028,.03,.042),vec3(.17,.105,.08),smoothstep(.16,.44,h)); c=mix(c,vec3(.43,.3,.215),smoothstep(.42,.78,h+(far-.5)*.45)); c=mix(c,vec3(.33,.085,.03),smoothstep(.47,.66,tf(m*2.1+11.))*.8*smoothstep(.85,.4,h)); c=mix(c,vec3(.7,.72,.8),smoothstep(.83,.87,lat)); c*=.72+.56*tn(m*26.);
          float up=dot(d,L); day=mix(smoothstep(-.1,.16,up),1.,vGo);
          // the ring throws its shadow on the ground
          float k=-dot(vP,uTilt)/dot(L,uTilt); if(k>0.) day*=1.-.72*bands(length(vP+L*k))*(1.-vGo);
          // cracks: the borders between the pieces, and finer ones inside them
          float e=vE.x+(n0-.5)*.1,near=exp(-pow(acos(clamp(d.z,-1.,1.))*1.25,2.)),some=smoothstep(.3,.62,tn(vP*1.15+21.)+.5*near+.45*uPush*open),wide=(.008+.06*open*open)*(.2+1.5*vn3(vP*.9+5.))*(.25+.75*some),hot=smoothstep(wide,0.,e)*smoothstep(0.,.25,open)*(.35+.65*some),fine=smoothstep(.028*open*open,0.,abs(tf(vP*1.9+3.)-.5))*smoothstep(.25,.7,open); heat=max(hot,fine*.5)*(.26+.5*n0+.42*near);
          c*=1.-.75*smoothstep(.34,0.,e)*open; c+=vec3(.6,.035,.008)*smoothstep(.5,0.,e)*open*open*uHeat*.5*(1.-vGo);
        } else {
          N=normalize(vN+(vec3(tn(vP*8.),tn(vP*8.+7.),tn(vP*8.+13.))-.5)*1.1); c=vE.y>1.5?vec3(.42,.37,.34)*(.5+n0):mix(vec3(.075,.052,.046),vec3(.04,.028,.026),vE.z)*(.4+1.2*n0);
          // broken rock is molten where it touched the core, and cools as it flies
          if(vE.y<1.5) heat=(smoothstep(.2,1.,vE.z)*(.16+.66*smoothstep(.3,.75,tn(vP*3.3+9.)))+.2*smoothstep(.5,.78,tn(vP*6.+vec3(0.,uTime*.3,0.))))*open;
        }
        vec3 lit=vec3(2.05,1.86,1.7)*max(dot(N,L),0.)*day+uRim*.1+vec3(.02,.016,.024); vec3 o=c*(lit+fire*max(dot(N,vH/hd)*.8+.2,0.));
        float graze=pow(1.-clamp(dot(vE.y<.5?d:N,V),0.,1.),3.); if(vE.y<.5) o+=vec3(.7,.2,.09)*graze*(day*.8+.05)*(1.-vGo);
        float k=heat*uHeat*(vE.y<.5?1.-.8*smoothstep(0.,.45,vGo):1.-.42*smoothstep(0.,.5,vGo)); o=mix(o,blaze(clamp(k,0.,1.02)),smoothstep(.03,.3,k)); o+=vec3(3.2,.75,.12)*exp(-pow((acos(clamp(d.z,-1.,1.))-uWave.x)/.05,2.))*uWave.y*step(vE.y,.5)*.5;
        if(uBurn>0.) o=mix(blaze(.44),o*smoothstep(0.,.3,eat),smoothstep(0.,.11,eat));
        gl_FragColor=vec4(fogged(o,vD),1.); }`,
  }));
  crust.frustumCulled = false;

  const core = new THREE.Mesh(new THREE.SphereGeometry(CORE, 72, 48), new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: /* glsl */ `varying vec3 vP; varying float vD; ${GONE} void main(){ vP=normalize(position); vec4 mv=modelViewMatrix*vec4(position*(1.+uBlast*3.2),1.); vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `varying vec3 vP; varying float vD; uniform float uTime,uHeat; ${FOG} ${BLAZE} ${GONE}
      void main(){ vec3 d=normalize(vP),w=vec3(tn(d*5.+uTime*.2),tn(d*5.+5.-uTime*.17),tn(d*5.+9.+uTime*.13))-.5; float n=tf(d*6.+w*3.+uTime*.1),v=1.-abs(n*2.-1.); if(tf(d*4.+3.)<uBlast*9.-.2) discard;
        gl_FragColor=vec4(fogged(blaze(clamp(.12+pow(v,3.5)*.8,0.,1.))*(.35+.65*uHeat),vD*.7),1.); }`,
  }));

  // the ring: dust in bands. It lets light through by leaving out samples, so it needs no sorting and keeps its own depth.
  const plane = new THREE.RingGeometry(RADIUS * RING_A, RADIUS * RING_B, high ? 220 : 120, 5);
  const ring = new THREE.Mesh(plane, new THREE.ShaderMaterial({
    uniforms: u, side: THREE.DoubleSide, alphaToCoverage: true,
    vertexShader: /* glsl */ `varying vec3 vP; varying vec2 vQ; varying float vD,vGo; ${BLAZE} ${GONE} void main(){ vP=(modelMatrix*vec4(position,0.)).xyz; float R=length(position.xy); vGo=thrown(after(.012+(R/${RADIUS.toFixed(2)}-1.)*.022)); vQ=position.xy;
        vec3 q=position; q.xy*=1.+vGo*(1.1+1.7*tn(vec3(position.xy*.8,3.))); q.z+=(tn(vec3(position.xy*1.3,8.))-.5)*vGo*7.; vec4 mv=modelViewMatrix*vec4(q,1.); vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `varying vec3 vP; varying vec2 vQ; varying float vD,vGo; uniform vec3 uSun; uniform float uHeat,uTime; ${FOG} ${BLAZE} ${BANDS}
      void main(){ float R=length(vQ),a=bands(R),dust=tn(vec3(vQ*3.1,2.)),grit=tn(vec3(vQ*1.4,R*34.))*.65+tn(vec3(vQ*16.,R*9.))*.35; a*=.66+.4*dust+.7*(grit-.5); a=min(a,.96)-smoothstep(0.,.75,vGo+(dust-.5)*.5)*1.1; if(a<.04) discard;
        // the planet keeps the sun off a part of it
        float b=dot(vP,uSun),off=sqrt(max(dot(vP,vP)-b*b,0.)),dark=b<0.?smoothstep(${(RADIUS * 1.03).toFixed(2)},${(RADIUS * 0.94).toFixed(2)},off):0.;
        vec3 c=mix(vec3(.58,.41,.31),vec3(.2,.1,.075),smoothstep(.3,.7,tn(vec3(R*4.3,1.,4.))))*(.35+1.1*grit)*(1.05*(1.-dark*.96)+.03); c+=vec3(3.,.7,.12)*vGo*(1.-vGo)*2.*dust; gl_FragColor=vec4(fogged(c,vD),a); }`,
  }));
  ring.quaternion.setFromUnitVectors(V(0, 0, 1), TILT);
  ring.frustumCulled = false;

  // air: how much of it a line of sight passes through, brighter where the sun stands behind it
  const haze = new THREE.Mesh(new THREE.SphereGeometry(RADIUS * 1.5, 48, 32), new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `varying vec3 vP; varying vec3 vE; void main(){ vP=position; vE=cameraPosition-vec3(modelMatrix[3]); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */ `varying vec3 vP,vE; uniform vec3 uSun; uniform float uHeat,uReach,uDens; ${GONE}
      void main(){ vec3 rd=normalize(vP-vE),q=vE-rd*dot(vE,rd); float b=length(q)/${RADIUS.toFixed(2)},up=max(b-1.,0.),s=dot(q/length(q),uSun); float a=(exp(-up*26.)*.6+exp(-up*7.)*.13)*smoothstep(.985,1.004,b)*smoothstep(1.5,1.3,b);
        float f=length(vE)*uDens*.8; vec3 c=mix(vec3(1.,.13,.05),vec3(1.6,.5,.26),smoothstep(-.2,.9,s))*(.1+.9*smoothstep(-.55,.75,s))+vec3(1.4,.3,.05)*min(uReach*.16,.5)*uHeat; gl_FragColor=vec4(c*a*exp(-f*f)*exp(-uBlast*30.),1.); }`,
  }));
  haze.frustumCulled = false;
  haze.renderOrder = 18;

  // the way into the next world, torn open by the blast (see portal.ts)
  const view = { tBeyond: { value: null as THREE.Texture | null }, tBeyondZ: { value: null as THREE.Texture | null }, uRes: { value: new THREE.Vector2(1, 1) } };
  const tear = { ...view, uTime: U.uTime, tNoise: u.tNoise, uOpen: { value: 0 }, uGain: { value: 0 } };
  const FIELD = /* glsl */ `uniform float uOpen,uTime; ${BLAZE} float field(vec2 p){ float r=length(p); vec2 q=p/max(r,.001); return r-uOpen*(.86+.34*tn(vec3(q*2.6,uTime*.12))+.16*(tn(vec3(q*8.,uTime*.3+4.))-.5))-(tn(vec3(p*1.7,uTime*.5))-.5)*.5; }`;
  const VERT = 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', sheet = new THREE.PlaneGeometry(56, 56);
  const pane = new THREE.Mesh(sheet, new THREE.ShaderMaterial({
    uniforms: tear, depthFunc: THREE.AlwaysDepth, vertexShader: VERT,
    fragmentShader: /* glsl */ `varying vec2 vP; uniform sampler2D tBeyond,tBeyondZ; uniform vec2 uRes; ${FIELD} void main(){ if(field(vP)>0.) discard; vec2 uv=gl_FragCoord.xy/uRes; gl_FragColor=vec4(texture2D(tBeyond,uv).rgb,1.); gl_FragDepth=texture2D(tBeyondZ,uv).x; }`,
  }));
  const edge = new THREE.Mesh(sheet, new THREE.ShaderMaterial({
    uniforms: tear, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: VERT,
    fragmentShader: /* glsl */ `varying vec2 vP; uniform float uGain; ${FIELD} ${RIM} void main(){ float d=field(vP); if(d>6.||d<-.8) discard; gl_FragColor=vec4(burning(d,vec3(normalize(vP+1e-4)*8.,uTime),1.)*uGain,1.); }`,
  }));
  pane.position.z = edge.position.z = -0.55;
  pane.renderOrder = -5;
  edge.renderOrder = 22;

  // stars, drawn before the opening so that they do not shine into the next world
  const sky = new THREE.BufferGeometry(), count = high ? 900 : 450, sp = new Float32Array(count * 3), sa = new Float32Array(count);
  for (let i = 0; i < count; i++) { const an = r() * 6.2832, R = Math.sqrt(r()) * 150; sp.set([Math.cos(an) * R, Math.sin(an) * R * 0.7, -110 - r() * 60], i * 3); sa[i] = r() ** 5; }
  sky.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sky.setAttribute('aA', new THREE.BufferAttribute(sa, 1));
  const far = { ...U, uShow: { value: 0 } };
  const stars = new THREE.Points(sky, new THREE.ShaderMaterial({
    uniforms: far, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float aA; uniform float uPx,uTime; varying float vA; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=max(1.4,uPx*(.0016+.0026*aA)); vA=(.18+.9*aA)*(.8+.2*sin(uTime*(1.+aA*3.)+position.x)); gl_Position=projectionMatrix*mv; }',
    fragmentShader: 'varying float vA; uniform float uShow; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(1.,.8,.72)*smoothstep(1.,.1,d)*vA*uShow,1.); }',
  }));
  stars.renderOrder = -7;

  // the shock runs out in the plane of the ring
  const wave = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { ...U, tNoise: u.tNoise, uBlast: u.uBlast }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */ `varying vec2 vP; uniform float uTime; ${BLAZE} ${GONE} void main(){ float r=length(vP); vec2 q=vP/max(r,.001); float n=tn(vec3(q*7.,uBlast*9.)),m=tn(vec3(q*23.,r*7.-uBlast*30.)); float d=r-.93-.05*(n-.5); float a=exp(-d*d*7000.)*(.2+1.3*n*n)+exp(min(d,0.)*9.)*step(d,0.)*.2*(.1+1.4*m*m); a*=smoothstep(.3,.62,r)*exp(-uBlast*13.); gl_FragColor=vec4((vec3(5.,1.5,.42)*a+vec3(3.,2.,1.4)*a*a)*1.3,1.); }`,
  }));
  wave.quaternion.copy(ring.quaternion);
  wave.frustumCulled = false;
  wave.renderOrder = 27;

  // clouds of dust
  const puffs = high ? 72 : 36, puff = new THREE.InstancedBufferGeometry(), card = new THREE.PlaneGeometry(1, 1), a = new Float32Array(puffs * 4), b = new Float32Array(puffs * 4);
  puff.index = card.index;
  puff.setAttribute('position', card.getAttribute('position'));
  for (let i = 0; i < puffs; i++) { const z = lerp(1, -0.35, r()), an = r() * 6.2832, q = Math.sqrt(1 - z * z), R = 1.4 + r() * 2.6, k = 1.5 + r() * 5; a.set([Math.cos(an) * q * R, Math.sin(an) * q * R, z * R, r()], i * 4); b.set([Math.cos(an) * q * k, Math.sin(an) * q * k, z * k * 0.8, 1.8 + r() * 3], i * 4); }
  puff.setAttribute('aP', new THREE.InstancedBufferAttribute(a, 4));
  puff.setAttribute('aQ', new THREE.InstancedBufferAttribute(b, 4));
  puff.instanceCount = puffs;
  const dust = new THREE.Mesh(puff, new THREE.ShaderMaterial({
    uniforms: { ...U, tNoise: u.tNoise, uBlast: u.uBlast }, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `attribute vec4 aP,aQ; uniform float uBlast,uTime; varying vec2 vP; varying float vA,vR,vD; void main(){ float f=1.-exp(-uBlast*7.); vec3 c=aP.xyz+aQ.xyz*(f+uBlast*.5); vec4 mv=modelViewMatrix*vec4(c,1.); float z=aQ.w*(.5+f*1.5+uBlast*.6); mv.xy+=position.xy*z; vP=position.xy*2.; vR=aP.w; vD=-mv.z; vA=smoothstep(0.,.03,uBlast)*pow(max(1.-uBlast*1.05,0.),1.8)*smoothstep(1.2,4.5,vD); gl_Position=vA>.004?projectionMatrix*mv:vec4(2.,2.,2.,1.); }`,
    fragmentShader: /* glsl */ `varying vec2 vP; varying float vA,vR,vD; uniform float uTime; ${FOG} ${BLAZE} void main(){ float d=length(vP); if(d>1.) discard; float n=tf(vec3(vP*1.5+vR*30.,vR*9.+uTime*.12)); float a=smoothstep(1.,.15,d+(n-.5)*1.1)*smoothstep(1.,.8,d)*vA*.3; vec3 c=mix(vec3(.045,.014,.012),vec3(.62,.12,.05),smoothstep(.35,.8,n))*(.6+.6*smoothstep(1.,-1.,vP.y)); gl_FragColor=vec4(fogged(c,vD),a); }`,
  }));
  dust.frustumCulled = false;
  dust.renderOrder = 24;

  const glare = flare(new THREE.Color(5, 0.7, 0.2), 9, 5);
  glare.position.z = RADIUS + 0.4;
  body.add(core, crust, ring, haze, glare);
  group.add(stars, pane, edge, body, wave, dust);
  crust.material.addEventListener('dispose', () => land.dispose());

  const upright = new THREE.Quaternion().setFromUnitVectors(V(0.38, 0.88, 0.28).normalize(), V(0, 1, 0)), q = new THREE.Quaternion(), m = new THREE.Matrix4(), axis = V(0, 1, 0);
  return {
    group, view,
    update(s: number, t: number) {
      const reach = reachAt(s), blast = blastAt(s), hit = blowAt(s), whole = blast < 0.99;
      u.uReach.value = reach;
      u.uBlast.value = blast;
      u.uPoke.value = pokeAt(s);
      u.uPush.value = 0.4 * smoothstep(BLOWS[0] - 0.001, BLOWS[0] + 0.001, s) + 0.6 * smoothstep(BLOWS[1] - 0.001, BLOWS[1] + 0.001, s);
      u.uBurn.value = smoothstep(0.4, 0.9, blast);
      // it turns as the visitor comes closer, and stands still once it is cracked
      u.uTurn.value.setFromMatrix4(m.makeRotationFromQuaternion(q.setFromAxisAngle(axis, 2.1 + Math.max(BLOWS[0] - s, 0) * 6).multiply(upright)));
      // the fire in the cracks flares with every blow and cools once the crust has gone
      u.uHeat.value = (0.8 + 0.08 * Math.sin(t * 5) + hit * 0.4) * (1 - 0.7 * smoothstep(0.02, 0.5, blast));
      const last = BLOWS.filter((k) => s > k - 0.0006).pop() ?? 0, run = (s - last + 0.0006) / 0.0062;
      u.uWave.value.set(run * Math.PI, last && run < 1 && blast === 0 ? (1 - run) * 0.9 : 0);
      // it is knocked towards the visitor
      body.position.set(0, 0, hit * 0.42 * (1 - smoothstep(0, 0.05, blast)));
      crust.visible = whole;
      core.visible = reach > 0 && blast < 0.14;
      ring.visible = blast < 0.32;
      haze.visible = blast < 0.16;
      stars.visible = s > 0.5;
      far.uShow.value = smoothstep(0.52, 0.62, s) * (1 - smoothstep(0.6, 0.85, blast));
      tear.uOpen.value = 3.1 * smoothstep(0, 0.06, blast) + 2.4 * smoothstep(0.03, 0.22, blast) + 11 * smoothstep(0.2, 0.78, blast);
      tear.uGain.value = smoothstep(0, 0.02, blast);
      pane.visible = edge.visible = blast > 0;
      wave.visible = blast > 0 && blast < 0.42;
      wave.scale.setScalar(3 + 34 * (1 - Math.exp(-blast * 7)));
      dust.visible = blast > 0 && blast < 0.95;
      glare.material.uniforms.uI.value = hit * 0.42 * (1 - smoothstep(0.015, 0.05, blast)) + 0.04 * smoothstep(0, 1.6, reach) * (1 - smoothstep(0, 0.12, blast));
      glare.visible = glare.material.uniforms.uI.value > 0.01;
    },
  };
}
export type Planet = ReturnType<typeof buildPlanet>;
