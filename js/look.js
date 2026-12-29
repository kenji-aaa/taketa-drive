// The photographic layer: scanned surfaces and photographed skies (Poly Haven, CC0), sky lighting, and the finishing passes.
import * as THREE from 'three';
export const LAYERS = ['asphalt', 'crack', 'grass', 'forest', 'gravel', 'concrete', 'plaster', 'paver', 'roof', 'metal', 'rock'], LAY = Object.fromEntries(LAYERS.map((n, i) => [n, i]));
export const U = { uM: { value: null }, uSunD: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() }, uT: { value: 0 }, uPl: { value: null }, uPn: { value: null }, uOrg: { value: new THREE.Vector2() } };

const bitmap = async (u, n, flip) => { const r = await fetch('tex/' + u); if (!r.ok) throw new Error(u + ' (' + r.status + ')'); const o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; if (flip) o.imageOrientation = 'flipY'; if (n) { o.resizeWidth = n; o.resizeHeight = n; o.resizeQuality = 'high'; } return createImageBitmap(await r.blob(), o); };
export async function loadLook(renderer, mobile, step) {
  const n = mobile ? 512 : 1024, L = LAYERS.length, data = new Uint8Array(n * n * 4 * L * 2), c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }); let done = 0; const tot = L * 2 + 5, tick = () => step?.(++done / tot);
  const sky = {}, jobs = [...LAYERS.flatMap((k, i) => ['c', 'n'].map((e, j) => async () => { const b = await bitmap(`${k}_${e}.webp`, n); g.drawImage(b, 0, 0); data.set(g.getImageData(0, 0, n, n).data, (i * 2 + j) * n * n * 4); b.close(); })), ...[['朝', 'morning'], ['昼', 'day'], ['夕', 'evening']].map(([k, f]) => async () => { const t = new THREE.Texture(await bitmap(`sky_${f}.webp`, 0, true)); t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; sky[k] = t; }), ...[['uPl', 'plants'], ['uPn', 'plants_n']].map(([k, f]) => async () => { const t = new THREE.Texture(await bitmap(f + '.webp', mobile ? 1024 : 2048, true)); t.flipY = false; t.premultiplyAlpha = false; t.anisotropy = 4; t.needsUpdate = true; U[k].value = t; })];
  await Promise.all(jobs.map(j => j().then(tick)));
  const t = new THREE.DataArrayTexture(data, n, n, L * 2); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(mobile ? 4 : 12, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; U.uM.value = t; return sky;
}

// ---- shader helpers. mC = colour detail around 1, mN = (normal x, normal y, roughness)
export const GLSL = `
  uniform highp sampler2DArray uM; uniform vec3 uSunD,uSunC; uniform float uT; uniform vec2 uOrg;
  vec3 mC(vec2 p,float l){ vec3 t=texture(uM,vec3(p,l*2.)).rgb; return t*t*4.; }
  vec3 mN(vec2 p,float l){ vec3 t=texture(uM,vec3(p,l*2.+1.)).rgb; return vec3(t.xy*2.-1.,t.z); }
  float gRough=.9,gMetal=0.; vec3 gBump=vec3(0.);
  vec3 bumpUv(vec2 p,vec3 P,vec3 N,vec2 b){ vec3 a=dFdx(P),c=dFdy(P); vec2 e=dFdx(p),f=dFdy(p); vec3 q=cross(c,N),r=cross(N,a); vec3 T=q*e.x+r*f.x,B=q*e.y+r*f.y; float m=max(dot(T,T),dot(B,B)); return m<=0.?vec3(0.):(T*b.x-B*b.y)*inversesqrt(m); }`;
const TAIL = `\nnormal=normalize(normal+(viewMatrix*vec4(gBump,0.)).xyz);`;
// hook a standard material: `paint` runs where the map is applied and may set diffuseColor, gRough, gMetal and gBump (world space)
export function enrich(mat, { vert = '', vmain = '', head = '', paint = '', end = '', uni = {} }) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, uni);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWN;\n' + vert).replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz; vWN=mat3(modelMatrix)*mat3(instanceMatrix)*normal;\n#else\nvW=(modelMatrix*vec4(transformed,1.)).xyz; vWN=mat3(modelMatrix)*normal;\n#endif\n' + vmain);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWN;\n' + GLSL + head).replace('#include <map_fragment>', '#include <map_fragment>\nvec3 wN=normalize(vWN)*(gl_FrontFacing?1.:-1.); vec3 vG=vW+vec3(uOrg.x,0.,uOrg.y);\n#ifdef USE_COLOR\nvec3 vtx=vColor.rgb;\n#else\nvec3 vtx=vec3(1.);\n#endif\n' + paint).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(gRough,.04,1.);').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=gMetal;').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + TAIL).replace('#include <opaque_fragment>', end + '\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => paint + vmain + end + head; return mat;
}
// plain coloured parts (concrete, timber, steel) with a scanned surface projected from the side they face
export const solidMat = (o = {}, layer = LAY.concrete, scale = .4, rough = .85, metal = 0) => enrich(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o }), { paint: `{ vec3 a=abs(wN); vec2 q=(a.y>.6?vG.xz:a.x>a.z?vG.zy:vG.xy)*${scale.toFixed(3)}; vec3 n=mN(q,${layer}.),d=mC(q,${layer}.); diffuseColor.rgb*=mix(vec3(1.),d,.85)*(.86+.28*mC(q*.13+.2,${LAY.gravel}.).g*.5); gRough=clamp(${rough.toFixed(2)}+(n.z-.75)*.5,.05,1.); gMetal=${metal.toFixed(2)}; gBump=bumpUv(q,vW,wN,n.xy*.8); }` });

// ---- haze that takes blue first, and one film curve used on every path
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  { vec3 e=exp(-fogDensity*vFogDepth*vec3(.72,1.,1.42)); gl_FragColor.rgb=gl_FragColor.rgb*e+fogColor*(1.-e); }
#endif`;
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\(\s*vec3 color\s*\)\s*\{[^}]*\}/, `vec3 CustomToneMapping( vec3 color ) {
  color*=toneMappingExposure; float l=dot(color,vec3(.2126,.7152,.0722)); color=max(mix(vec3(l),color,1.06),0.);
  vec3 x=color*.62; vec3 c=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14); float m=max(c.r,max(c.g,c.b)); c=mix(c,vec3(dot(c,vec3(.3,.59,.11))),smoothstep(.75,1.15,m)*.35); return clamp(c,0.,1.); }`);

export function makeSky(tex) {
  const u = { sky: { value: tex['昼'] }, off: { value: 0 }, gain: { value: 1 }, night: { value: 0 }, env: { value: 0 }, gnd: { value: new THREE.Color(.1, .1, .08) }, hor: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sunD: { value: new THREE.Vector3() }, time: { value: 0 } };
  const m = new THREE.Mesh(new THREE.SphereGeometry(50000, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: u, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec3 d; uniform sampler2D sky; uniform vec3 gnd,hor,sunC,sunD; uniform float off,gain,night,env,time;
    float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
    float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.03+7.1; a*=.5; } return s; }
    void main(){ vec3 v=normalize(d); float s=max(dot(v,sunD),0.); vec3 c;
      if(night<.5){ vec2 q=vec2(atan(v.z,v.x)/6.2831853+off,clamp(asin(clamp(v.y,0.,1.))/1.5707963,.012,.995)); vec4 t=textureGrad(sky,q,vec2(.0003,0.),vec2(0.,.0008)); c=pow(t.rgb,vec3(2.6))*6.*gain; c=mix(hor,c,smoothstep(-.01,.10,v.y)*.8+.2*smoothstep(.0,.3,v.y)); c+=sunC*(pow(s,2600.)*14.+pow(s,220.)*.35+pow(s,14.)*.05)*(1.-env*.85); }
      else { float y=max(v.y,0.); c=mix(hor,vec3(.0035,.006,.015),1.-pow(1.-y,3.)); if(v.y>.015){ vec2 p=v.xz/(v.y+.12)*1.15+time*.002; float q=smoothstep(.46,.8,fb(p)); c=mix(c,hor*1.1,q*.6*smoothstep(.02,.25,v.y)); if(env<.5){ vec3 a=normalize(v)*220.; vec3 i=floor(a); float r=h(i.xy+i.z*7.3); c+=step(.9965,r)*smoothstep(.75,.1,length(fract(a)-.5))*(1.-q)*vec3(.8,.88,1.)*.5*h(i.yz)*smoothstep(.05,.35,v.y); c+=vec3(.9,.95,1.)*(smoothstep(.99992,.99996,s)*2.2+pow(s,900.)*.06+pow(s,60.)*.012); } } }
      if(env>.5){ if(v.y<0.) c=mix(hor*.7,gnd,smoothstep(0.,-.12,v.y)); c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,.62); }
      gl_FragColor=vec4(c+(h(gl_FragCoord.xy)-.5)*.003,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })); m.frustumCulled = false; m.renderOrder = -10; return m;
}
export class SkyLight { // image-based light from the same sky
  constructor(renderer, sky) { this.p = new THREE.PMREMGenerator(renderer); this.s = new THREE.Scene(); this.m = new THREE.Mesh(sky.geometry, sky.material); this.s.add(this.m); this.sky = sky; }
  bake(scene) { const u = this.sky.material.uniforms; u.env.value = 1; const t = this.p.fromScene(this.s, .02, 1, 60000); u.env.value = 0; this.rt?.dispose(); this.rt = t; scene.environment = t.texture; }
}

// ---- finishing: contact shade from depth, glare, film curve, slight grain
const FS = `varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }`;
export class Finish {
  constructor(renderer) {
    this.r = renderer; const q = this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); q.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(q); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.ao = true;
    const M = (f, u) => new THREE.ShaderMaterial({ vertexShader: FS, fragmentShader: 'varying vec2 v;' + f, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false }), T = () => ({ value: null }), V = () => ({ value: new THREE.Vector2() });
    const D = `uniform sampler2D tD; uniform mat4 iP; uniform float nr,fr; float vz(vec2 p){ float d=texture2D(tD,p).r; return nr*fr/(fr-d*(fr-nr)); }`;
    this.mAo = M(D + `uniform vec2 px,foc; uniform float seed; 
      vec3 pos(vec2 p){ float z=vz(p); return vec3((p*2.-1.)/foc*z,z); }
      void main(){ vec3 P=pos(v); if(P.z>140.){ gl_FragColor=vec4(1.); return; } vec3 a=pos(v+vec2(px.x,0.))-P,a2=P-pos(v-vec2(px.x,0.)),b=pos(v+vec2(0.,px.y))-P,b2=P-pos(v-vec2(0.,px.y)); if(abs(a2.z)<abs(a.z)) a=a2; if(abs(b2.z)<abs(b.z)) b=b2; vec3 N=normalize(cross(b,a)); if(dot(N,P)>0.) N=-N;
        float R=mix(.55,2.6,smoothstep(2.,50.,P.z)),ph=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))*6.2831853,o=0.; vec2 rs=min(R*foc/P.z*.5,vec2(.22));
        for(int i=0;i<12;i++){ float f=(float(i)+.5)/12.; float t=ph+float(i)*2.3999632; vec2 q=v+vec2(cos(t),sin(t))*sqrt(f)*rs; vec3 d=pos(q)-P; float l=length(d); o+=max(dot(d,N)/(l+1e-4)-.12,0.)*smoothstep(R*1.6,R*.3,l); }
        gl_FragColor=vec4(vec3(mix(clamp(1.-o/12.*1.75,0.,1.),1.,smoothstep(60.,140.,P.z))),1.); }`, { tD: T(), px: V(), foc: V(), nr: { value: .25 }, fr: { value: 6e4 }, seed: { value: 0 } });
    this.mBl = M(D + `uniform sampler2D t; uniform vec2 px; void main(){ float z=vz(v),s=0.,w=0.; for(int j=-2;j<2;j++) for(int i=-2;i<2;i++){ vec2 q=v+(vec2(i,j)+.5)*px; float k=exp(-abs(vz(q)-z)/(z*.02+.02)); s+=texture2D(t,q).r*k; w+=k; } gl_FragColor=vec4(vec3(w>0.?s/w:1.),1.); }`, { tD: T(), t: T(), px: V(), nr: { value: .25 }, fr: { value: 6e4 } });
    this.mDn = M(`uniform sampler2D t; uniform vec2 px; uniform float first; vec3 g(vec2 o){ vec3 c=min(texture2D(t,v+o*px).rgb,vec3(24.)); return first>.5?c/(1.+max(c.r,max(c.g,c.b))*.08):c; } void main(){ gl_FragColor=vec4(g(vec2(0.))*.25+(g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.,1.)))*.125+(g(vec2(-2.,0.))+g(vec2(2.,0.))+g(vec2(0.,-2.))+g(vec2(0.,2.)))*.0625,1.); }`, { t: T(), px: V(), first: { value: 0 } });
    this.mUp = M(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=vec3(0.); for(int j=-1;j<2;j++) for(int i=-1;i<2;i++) c+=texture2D(t,v+vec2(i,j)*px).rgb*(i==0?2.:1.)*(j==0?2.:1.); gl_FragColor=vec4(c/16.*.72,1.); }`, { t: T(), px: V() }); this.mUp.blending = THREE.AdditiveBlending; this.mUp.transparent = true;
    this.mOut = new THREE.ShaderMaterial({ vertexShader: FS, depthTest: false, depthWrite: false, uniforms: { t: T(), tA: T(), tB: T(), px: V(), glare: { value: .045 }, useA: { value: 1 }, tm: { value: 0 } }, fragmentShader: `varying vec2 v; uniform sampler2D t,tA,tB; uniform vec2 px; uniform float glare,useA,tm;
      void main(){ vec3 c=texture2D(t,v).rgb; vec3 b=(texture2D(t,v+vec2(px.x,0.)).rgb+texture2D(t,v-vec2(px.x,0.)).rgb+texture2D(t,v+vec2(0.,px.y)).rgb+texture2D(t,v-vec2(0.,px.y)).rgb)*.25; vec3 sh=c-b; c=max(c+clamp(sh,-.25*c-.01,.25*c+.01)*.35,0.);
        if(useA>.5){ float a=texture2D(tA,v).r; c*=mix(vec3(a),vec3(1.),vec3(.06,.03,.0)*(1.-a)); } c+=texture2D(tB,v).rgb*glare; vec2 e=v-.5; c*=1.-dot(e,e)*.42; gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(fract(sin(dot(gl_FragCoord.xy+tm,vec2(12.9898,78.233)))*43758.5453)-.5)*.014; }` });
  }
  size(w, h) { if (this.w === w && this.h === h) return; this.w = w; this.h = h; this.free(); const o = { type: THREE.HalfFloatType, depthBuffer: false }, H = [w >> 1 || 1, h >> 1 || 1]; this.main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }); this.a = new THREE.WebGLRenderTarget(...H, { depthBuffer: false }); this.b = new THREE.WebGLRenderTarget(...H, { depthBuffer: false }); this.m = []; let [x, y] = H; for (let i = 0; i < 6 && Math.min(x, y) > 6; i++) { this.m.push(new THREE.WebGLRenderTarget(x, y, o)); x >>= 1; y >>= 1; } }
  free() { for (const t of [this.main, this.a, this.b, ...(this.m || [])]) { t?.depthTexture?.dispose(); t?.dispose(); } }
  pass(m, to, clear = true) { this.quad.material = m; this.r.setRenderTarget(to); const a = this.r.autoClear; this.r.autoClear = clear; this.r.render(this.scene, this.cam); this.r.autoClear = a; }
  render(scene, cam, glare, time) {
    const r = this.r, s = r.getDrawingBufferSize(new THREE.Vector2()); this.size(s.x, s.y); r.setRenderTarget(this.main); r.render(scene, cam); const sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; const D = this.main.depthTexture, { a, b, m } = this;
    if (this.ao) { const u = this.mAo.uniforms; u.tD.value = D; u.px.value.set(1 / this.w, 1 / this.h); u.foc.value.set(cam.projectionMatrix.elements[0], cam.projectionMatrix.elements[5]); this.pass(this.mAo, a); const q = this.mBl.uniforms; q.tD.value = D; q.t.value = a.texture; q.px.value.set(1 / a.width, 1 / a.height); this.pass(this.mBl, b); }
    m.forEach((t, i) => { const u = this.mDn.uniforms, f = i ? m[i - 1] : this.main; u.t.value = f.texture; u.px.value.set(1 / f.width, 1 / f.height); u.first.value = i ? 0 : 1; this.pass(this.mDn, t); });
    for (let i = m.length - 1; i > 0; i--) { const u = this.mUp.uniforms; u.t.value = m[i].texture; u.px.value.set(1 / m[i].width, 1 / m[i].height); this.pass(this.mUp, m[i - 1], false); }
    const o = this.mOut.uniforms; o.t.value = this.main.texture; o.tA.value = b.texture; o.tB.value = m[0].texture; o.px.value.set(1 / this.w, 1 / this.h); o.useA.value = this.ao ? 1 : 0; o.glare.value = glare; o.tm.value = time % 7; this.pass(this.mOut, null); r.shadowMap.autoUpdate = sh;
  }
}
