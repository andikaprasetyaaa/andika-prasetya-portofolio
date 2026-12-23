import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });

const LEVELS = 6;

/** HDR chain: scene → depth of field → wide bloom → lens (warp, fringing, tone curve, grain). */
export class Post {
  readonly lens: Record<string, THREE.IUniform>;
  readonly focus: Record<string, THREE.IUniform>;
  private scene: THREE.WebGLRenderTarget;
  /** The world on the far side of the portal, same camera, same size */
  private far: THREE.WebGLRenderTarget;
  private half: THREE.WebGLRenderTarget;
  private main: THREE.WebGLRenderTarget;
  /** Fire is soft and dear, so it is painted on a smaller canvas, and evened out on a second one */
  private fire: THREE.WebGLRenderTarget;
  private calm: THREE.WebGLRenderTarget;
  /** Size of that canvas, for the shaders that paint on it */
  readonly fireSize = new THREE.Vector2(1, 1);
  private mips: THREE.WebGLRenderTarget[] = [];
  private quad = new FullScreenQuad();
  private dof: THREE.ShaderMaterial;
  private join: THREE.ShaderMaterial;
  private even: THREE.ShaderMaterial;
  private lay: THREE.ShaderMaterial;
  private down: THREE.ShaderMaterial;
  private up: THREE.ShaderMaterial;
  private final: THREE.ShaderMaterial;

  constructor(private renderer: THREE.WebGLRenderer, private high: boolean) {
    const rt = (samples = 0) =>
      new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthBuffer: samples > 0, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.scene = rt(high ? 4 : 2);
    this.scene.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.far = rt(high ? 4 : 2);
    this.far.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.half = rt();
    this.main = rt();
    this.fire = rt();
    this.calm = rt();
    for (let i = 0; i < LEVELS; i++) this.mips.push(rt());

    this.focus = { uFocus: { value: 10 }, uAperture: { value: 0.5 }, uNear: { value: 0.1 }, uFar: { value: 900 } };
    const coc = /* glsl */ `
      uniform sampler2D tDepth; uniform float uFocus,uAperture,uNear,uFar;
      float coc(vec2 uv){ float z=texture2D(tDepth,uv).x; float d=uNear*uFar/(uFar-z*(uFar-uNear)); return clamp(abs(d-uFocus)/max(d,.2)*uAperture,0.,1.); }`;
    this.dof = mat(
      /* glsl */ `varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx; ${coc}
      void main(){ float c0=coc(vUv); vec3 acc=min(texture2D(tMap,vUv).rgb,vec3(12.)); float w=1.;
        for(int i=1;i<26;i++){ float f=float(i); float r=sqrt(f/26.)*13.; float a=f*2.39996;
          vec2 uv=vUv+vec2(cos(a),sin(a))*r*uPx; float c=coc(uv); float k=smoothstep(r-3.,r,max(c,c0*.6)*13.);
          acc+=min(texture2D(tMap,uv).rgb,vec3(12.))*k; w+=k; }
        gl_FragColor=vec4(acc/w,c0); }`,
      { tMap: { value: null }, tDepth: { value: null }, uPx: { value: new THREE.Vector2() }, ...this.focus },
    );
    this.join = mat(
      /* glsl */ `varying vec2 vUv; uniform sampler2D tMap,tBlur; ${coc}
      void main(){ vec3 a=texture2D(tMap,vUv).rgb; vec4 b=texture2D(tBlur,vUv); gl_FragColor=vec4(mix(a,b.rgb,smoothstep(.06,.34,max(coc(vUv),b.a))),1.); }`,
      { tMap: { value: null }, tBlur: { value: null }, tDepth: { value: null }, ...this.focus },
    );
    // where the picture jumps from near to far, only the fire at the same distance counts, so outlines stay sharp
    const same = /* glsl */ `varying vec2 vUv; uniform sampler2D tMap,tDepth; uniform vec2 uSize; uniform float uNear,uFar;
      float away(vec2 uv){ return uNear*uFar/(uFar-texture2D(tDepth,uv).x*(uFar-uNear)); }
      float near(vec2 at,float d){ return exp(-abs(away((at+.5)/uSize)-d)/d*30.)+1e-4; }`;
    const small = { uSize: { value: this.fireSize }, uNear: this.focus.uNear, uFar: this.focus.uFar };
    this.even = mat(
      /* glsl */ `${same}
      void main(){ vec2 i=floor(gl_FragCoord.xy); float d=away((i+.5)/uSize),w=0.; vec4 c=vec4(0.);
        for(int k=0;k<9;k++){ vec2 at=clamp(i+vec2(float(k%3)-1.,float(k/3)-1.),vec2(0.),uSize-1.); float g=near(at,d); c+=texelFetch(tMap,ivec2(at),0)*g; w+=g; }
        gl_FragColor=c/w; }`,
      { ...small, tMap: { value: null }, tDepth: { value: null } },
    );
    this.lay = mat(
      /* glsl */ `${same}
      void main(){ float d=away(vUv),w=0.; vec2 p=vUv*uSize-.5,i=floor(p),f=p-i; vec4 c=vec4(0.);
        for(int k=0;k<4;k++){ vec2 o=vec2(float(k&1),float(k>>1)),at=clamp(i+o,vec2(0.),uSize-1.),b=mix(1.-f,f,o); float g=(b.x*b.y+1e-3)*near(at,d); c+=texelFetch(tMap,ivec2(at),0)*g; w+=g; }
        gl_FragColor=c/w; }`,
      { ...small, tMap: { value: null }, tDepth: { value: null } },
      { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor },
    );
    this.down = mat(
      /* glsl */ `varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx; uniform float uFirst;
      vec3 s(vec2 o){ vec3 c=min(texture2D(tMap,vUv+o*uPx).rgb,vec3(30.)); if(uFirst>.5){ float l=max(c.r,max(c.g,c.b)); c*=max(l-.72,0.)/max(l,1e-4); c/=1.+l*.045; } return c; }
      void main(){ vec3 c=s(vec2(0))*.25; c+=(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125; c+=(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625; gl_FragColor=vec4(c,1.); }`,
      { tMap: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } },
    );
    this.up = mat(
      /* glsl */ `varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx; uniform float uGain;
      vec3 s(float x,float y){ return texture2D(tMap,vUv+vec2(x,y)*uPx).rgb; }
      void main(){ vec3 c=s(0.,0.)*4.+(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*2.+s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.); gl_FragColor=vec4(c/16.*uGain,1.); }`,
      { tMap: { value: null }, uPx: { value: new THREE.Vector2() }, uGain: { value: 1 } },
      { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true },
    );
    this.lens = {
      tMap: { value: null }, tBloom: { value: null }, uTime: { value: 0 }, uAspect: { value: 1 }, uPxY: { value: 1 / 900 },
      uExposure: { value: 1 }, uBloom: { value: 0.5 }, uFringe: { value: 0.0025 }, uWarp: { value: 0 }, uFlash: { value: 0 },
      uFlashColor: { value: new THREE.Color(1, 0.05, 0.02) }, uFade: { value: 0 }, uGrain: { value: 0.05 }, tRipple: { value: null }, uRipple: { value: 0 }, uRipplePx: { value: new THREE.Vector2() },
    };
    this.final = mat(
      /* glsl */ `varying vec2 vUv; uniform sampler2D tMap,tBloom,tRipple; uniform vec2 uRipplePx; uniform float uRipple,uTime,uAspect,uPxY,uExposure,uBloom,uFringe,uWarp,uFlash,uFade,uGrain; uniform vec3 uFlashColor;
      float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      vec3 tone(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      void main(){
        vec2 uv=vUv; vec2 c=uv-.5; vec2 w=vec2(0.);
        if(uRipple>.5){ w=vec2(texture2D(tRipple,vUv+vec2(uRipplePx.x,0.)).r-texture2D(tRipple,vUv-vec2(uRipplePx.x,0.)).r,texture2D(tRipple,vUv+vec2(0.,uRipplePx.y)).r-texture2D(tRipple,vUv-vec2(0.,uRipplePx.y)).r); w=w/(1.+length(w)*2.2); uv-=w*vec2(1./uAspect,1.)*.42; }
        if(uWarp>.001){ vec2 q=uv*vec2(uAspect,1.)*3.2; vec2 f=vec2(n(q+uTime*.5),n(q+9.7-uTime*.4))-.5; f+=(vec2(n(q*2.7-uTime*.8),n(q*2.7+4.1+uTime*.6))-.5)*.6; uv+=f*uWarp*.16; uv=mix(uv,.5+(uv-.5)*.94,uWarp); }
        float r2=dot(c*vec2(uAspect,1.),c*vec2(uAspect,1.)); vec2 o=c*(uFringe*(.35+min(r2,.7)*2.6)+uWarp*.012)-w*.09;
        vec3 col=vec3(texture2D(tMap,uv+o).r,texture2D(tMap,uv).g,texture2D(tMap,uv-o).b);
        vec3 b=vec3(texture2D(tBloom,uv+o*1.6).r,texture2D(tBloom,uv).g,texture2D(tBloom,uv-o*1.6).b);
        col+=b*uBloom; col=mix(col,uFlashColor*(1.4+b*.4),uFlash);
        if(uRipple>.5){ float g=dot(normalize(vec3(-w*7.,1.)),normalize(vec3(-.5,.75,.62))); float sp=pow(clamp(g,0.,1.),22.); col=col*(1.+clamp(w.y-w.x,-.35,.35)*1.7)+(col*1.6+b*.35+vec3(.09,.075,.08))*sp; }
        col*=uExposure*(1.-smoothstep(.25,1.25,r2)*.62);
        col=tone(col); col=pow(col,vec3(1./2.2));
        float g=h(floor(vUv/uPxY*vec2(uAspect,1.)/1.25)+fract(uTime*7.13)*311.)-.5; col+=g*uGrain*(1.15-dot(col,vec3(.33)));
        col*=1.-uFade; gl_FragColor=vec4(col,1.); }`,
      this.lens,
    );
  }

  resize(w: number, h: number) {
    this.scene.setSize(w, h);
    this.far.setSize(w, h);
    this.main.setSize(w, h);
    this.half.setSize(w >> 1, h >> 1);
    const k = Math.min(1, Math.max(0.5, 560 / h));
    this.fireSize.set(Math.round(w * k), Math.round(h * k));
    this.fire.setSize(this.fireSize.x, this.fireSize.y);
    this.calm.setSize(this.fireSize.x, this.fireSize.y);
    let mw = w >> 1, mh = h >> 1;
    this.mips.forEach((m) => { m.setSize(Math.max(2, mw), Math.max(2, mh)); mw >>= 1; mh >>= 1; });
    this.dof.uniforms.uPx.value.set(1 / w, 1 / h).multiplyScalar(h / 900);
    this.lens.uAspect.value = w / h;
  }

  private pass(m: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    this.renderer.setRenderTarget(target);
    this.quad.render(this.renderer);
  }

  get depth() { return this.scene.depthTexture; }
  get beyond() { return this.far; }

  /** Draws what can be seen through the portal */
  renderBeyond(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.renderer.autoClear = true;
    this.renderer.setRenderTarget(this.far);
    this.renderer.render(scene, camera);
  }

  /** `flames` and `air` are drawn after the depth of field: fire stays crisp and small bright motes keep their own round bokeh. */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, air?: THREE.Scene, flames?: THREE.Object3D) {
    const r = this.renderer;
    this.focus.uNear.value = camera.near;
    this.focus.uFar.value = camera.far;
    r.autoClear = true;
    r.setRenderTarget(this.scene);
    r.render(scene, camera);
    r.autoClear = false;
    const sharp = this.scene.texture, blur = this.high && this.focus.uAperture.value > 0.01;
    if (blur) {
      this.dof.uniforms.tMap.value = sharp;
      this.dof.uniforms.tDepth.value = this.scene.depthTexture;
      this.pass(this.dof, this.half);
    }
    this.join.uniforms.tMap.value = sharp;
    this.join.uniforms.tBlur.value = blur ? this.half.texture : sharp;
    this.join.uniforms.tDepth.value = this.scene.depthTexture;
    this.pass(this.join, this.main);
    if (flames?.visible) {
      r.setRenderTarget(this.fire);
      r.setClearColor(0x000000, 0);
      r.clear();
      r.render(flames, camera);
      r.setClearColor(0x000000, 1);
      this.even.uniforms.tMap.value = this.fire.texture;
      this.lay.uniforms.tMap.value = this.calm.texture;
      this.even.uniforms.tDepth.value = this.lay.uniforms.tDepth.value = this.scene.depthTexture;
      this.pass(this.even, this.calm);
      this.pass(this.lay, this.main);
    }
    if (air) { r.setRenderTarget(this.main); r.render(air, camera); }
    const src = this.main.texture;
    let from = src;
    this.mips.forEach((m, i) => {
      this.down.uniforms.tMap.value = from;
      this.down.uniforms.uFirst.value = i === 0 ? 1 : 0;
      this.down.uniforms.uPx.value.set(0.5 / m.width, 0.5 / m.height);
      this.pass(this.down, m);
      from = m.texture;
    });
    for (let i = LEVELS - 1; i > 0; i--) {
      this.up.uniforms.tMap.value = this.mips[i].texture;
      this.up.uniforms.uPx.value.set(1 / this.mips[i].width, 1 / this.mips[i].height);
      this.up.uniforms.uGain.value = 0.92;
      this.pass(this.up, this.mips[i - 1]);
    }
    this.lens.tMap.value = src;
    this.lens.tBloom.value = this.mips[0].texture;
    this.pass(this.final, null);
  }

  dispose() {
    [this.scene, this.far, this.half, this.main, this.fire, this.calm, ...this.mips].forEach((t) => t.dispose());
    this.scene.depthTexture?.dispose();
    this.far.depthTexture?.dispose();
    [this.dof, this.join, this.even, this.lay, this.down, this.up, this.final].forEach((m) => m.dispose());
    this.quad.dispose();
  }
}
