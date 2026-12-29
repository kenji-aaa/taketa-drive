import * as THREE from 'three';
import { HALF, N, AREAS, gap } from './data.js';
import { enrich, LAY } from './look.js';

export async function tex(blob, max) {
  let bmp = await createImageBitmap(blob, { imageOrientation: 'flipY' });
  if (bmp.width > max) bmp = await createImageBitmap(bmp, { resizeWidth: max, resizeHeight: max, resizeQuality: 'high' });
  const t = new THREE.Texture(bmp); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}

export class Terrain {
  constructor(scene, id) { this.id = id; this.group = new THREE.Group(); scene.add(this.group); }
  async init(D, scene, orthoTex, detail, mobile, tick) {
    let w_; this.H = D.H; this.F = D.F; this.split = mobile ? 1.25 : 1.9; this.nodes = new Map(); this.shown = [];
    // height pyramid. Coarse levels keep the road bed (flag 8) instead of averaging a hill over it.
    this.L = [{ n: N, h: D.H, f: D.F }];
    for (let l = 1; l < 5; l++) {
      const p = this.L[l - 1], n = (p.n + 1) / 2, h = new Float32Array(n * n), f = new Uint8Array(n * n);
      for (let j = 0; j < n; j++) { if (w_ = tick()) await w_; for (let i = 0; i < n; i++) {
        const c = 2 * j * p.n + 2 * i; let lo = 1e9, fl = p.f[c] & 6;
        for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
          const x = 2 * i + a, y = 2 * j + b; if (x < 0 || y < 0 || x >= p.n || y >= p.n) continue;
          const q = y * p.n + x; if (p.f[q] & 8) { fl |= 8; if (p.h[q] < lo) lo = p.h[q]; }
          if (a > -1 && b > -1 && a < 1 + 1 && b < 1 + 1 && x < 2 * i + 2 && y < 2 * j + 2) fl |= p.f[q] & 1;
        }
        h[j * n + i] = lo < 1e9 ? Math.min(lo, p.h[c]) : p.h[c]; f[j * n + i] = fl;
      } }
      this.L.push({ n, h, f });
    }
    this.index = this.makeIndex(null);
    // water mask
    if (w_ = tick()) await w_; const m = 1024, w = new Uint8Array(m * m * 4); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const f = D.F[2 * j * N + 2 * i]; const k = (j * m + i) * 4; w[k] = f & 2 ? 255 : 0; w[k + 1] = f & 4 ? 255 : 0; w[k + 2] = f & 16 ? 255 : 0; }
    const wt = new THREE.DataTexture(w, m, m); wt.magFilter = wt.minFilter = THREE.LinearFilter; wt.needsUpdate = true;
    this.uni = { uDet: { value: detail }, uWat: { value: wt }, uTime: { value: 0 }, uPos: { value: new THREE.Vector2() }, uLot: { value: null }, uLotR: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uLotA: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) } };
    this.mat = enrich(new THREE.MeshStandardMaterial({ map: orthoTex }), { uni: this.uni, head: 'uniform sampler2D uDet,uWat,uLot; uniform vec4 uLotR[8],uLotA[8]; uniform vec2 uPos;', paint: `
        float dist=distance(vW,cameraPosition); vec2 q=vG.xz,ql=vW.xz-uPos; vec3 o=diffuseColor.rgb, L=texture(map,vMapUv,3.2).rgb; float lum=dot(L,vec3(.3,.59,.11))+.004;
        vec4 mk=texture2D(uWat,ql/4096.+.5); float nz=texture2D(uDet,q*.021).r, nz2=texture2D(uDet,q*.11+.4).r, nearF=1.-smoothstep(30.,260.,dist), fine=1.-smoothstep(8.,70.,dist);
        float grass=smoothstep(-.06,.07,(L.g-max(L.r,L.b))/lum+(nz2-.5)*.10), dry=clamp((L.r-L.b)/lum*.9+(nz-.5)*.5,0.,1.), wood=smoothstep(.3,.7,mk.g+(nz2-.5)*.35);
        vec3 gc=mix(vec3(.060,.082,.026),vec3(.150,.128,.058),dry), bc=mix(vec3(.20,.19,.175),vec3(.20,.155,.10),smoothstep(.1,.45,(L.r-L.b)/lum));
        vec3 dG=mC(q*.45,GR)*mix(vec3(1.),mC(q.yx*.137+.3,GR),.6), dS=mC(q*.36,SO)*mix(vec3(1.),mC(q.yx*.083+.1,SO),.5), dF=mC(q*.31,FO)*mix(vec3(1.),mC(q.yx*.09,FO),.5);
        vec3 cn=mix(bc*dS,gc*dG,grass); cn=mix(cn,vec3(.062,.052,.026)*dF,wood); cn*=clamp(lum/dot(mix(bc,gc,grass),vec3(.3,.59,.11)),.55,1.7)*.55+.45; cn*=.8+.4*nz;
        vec3 fr=o*mix(vec3(1.),mix(dS,dG,grass),.35); vec3 c=mix(fr,cn,nearF*.88);
        vec3 bn=mix(mN(q*.36,SO),mN(q*.45,GR),grass); bn=mix(bn,mN(q*.31,FO),wood); gRough=mix(.95,clamp(bn.z+.1,.6,1.),fine); vec2 nb=bn.xy*nearF*.9;
        float pd=smoothstep(.42,.62,mk.b+(nz2-.5)*.12); if(pd>0.){ float fl=texture(map,vMapUv,5.).g, ln=.5+.5*sin((q.x*.36+q.y*.93)*20.9); vec3 rc=mix(vec3(.30,.212,.075),vec3(.235,.20,.072),smoothstep(.35,.75,texture2D(uDet,q*.0045).r))*mix(1.,clamp(lum/(fl+.02),.6,1.35),.45); rc*=mix(1.,.62+.38*ln,(1.-smoothstep(14.,55.,dist))*.8)*(.8+.4*nz2); c=mix(c,rc,pd*.93); gRough=mix(gRough,.95,pd); nb*=1.-pd*.5; }
        float st=smoothstep(.84,.60,wN.y+(nz2-.5)*.12); if(st>0.){ vec2 w=abs(wN.x)>abs(wN.z)?vG.zy:vG.xy; float rk=smoothstep(.52,.72,texture2D(uDet,w*.03).r+(.62-wN.y)*.35); vec3 b1=mix(gc*.8,vec3(.075,.062,.032),.5)*mC(w*.33,FO), b2=vec3(.17,.155,.125)*mC(w*.16,RK); float k=st*(1.-smoothstep(300.,900.,dist)); c=mix(c,mix(b1,b2,rk),k*.9); vec2 rn=mix(mN(w*.33,FO).xy,mN(w*.16,RK).xy,rk); gBump+=bumpUv(w,vW,wN,rn)*k*nearF; nb*=1.-k; }
        vec2 lgx=dFdx(ql),lgy=dFdy(ql); vec4 lR=vec4(0.),lA=vec4(0.); for(int i=0;i<8;i++){ vec4 r=uLotR[i]; if(ql.x>r.x&&ql.y>r.y&&ql.x<r.x+r.z&&ql.y<r.y+r.w){ lR=r; lA=uLotA[i]; } } if(lR.z>0.){ vec2 ls=lA.zw/lR.zw; vec2 lt=textureGrad(uLot,lA.xy+(ql-lR.xy)*ls,lgx*ls,lgy*ls).rg; vec4 lc=vec4(pow(lt.r,2.2)*vec3(1.02,1.,.95),lt.g); vec3 a1=mC(q*.4,AS),an=mN(q*.4,AS); float pt=smoothstep(.35,.6,lc.g), ck=smoothstep(.55,.75,nz); vec3 lcC=mix(lc.rgb*.82*a1*mix(vec3(1.),mC(q*.27,CR),ck),lc.rgb*mix(.55,1.,smoothstep(.55,1.05,a1.g+nz2*.5)),pt); c=mix(c,lcC,lc.a); nb=mix(nb,an.xy*.7*nearF,lc.a); gRough=mix(gRough,.9,lc.a); }
        gBump+=vec3(nb.x,0.,-nb.y);
        float wt=smoothstep(.45,.75,mk.r)*step(.86,wN.y); if(wt>0.){ vec2 f=vec2(uT*.035,uT*.05); vec2 r=(vec2(texture2D(uDet,q*.09+f).r-texture2D(uDet,q*.09+f+vec2(.02,0.)).r,texture2D(uDet,q*.13-f.yx).r-texture2D(uDet,q*.13-f.yx+vec2(0.,.02)).r)+.5*vec2(texture2D(uDet,q*.41+f*2.).r-.5,texture2D(uDet,q.yx*.37-f*2.).r-.5)*.4)*(1.-smoothstep(30.,300.,dist)*.7); c=mix(c,vec3(.012,.026,.018)+L*.12,wt); gRough=mix(gRough,.07,wt); gBump=mix(gBump,vec3(r.x,0.,r.y)*.22,wt); }
        diffuseColor.rgb=c;`.replace(/\b(GR|SO|FO|RK|AS|CR)\b/g, k => LAY[{ GR: 'grass', SO: 'gravel', FO: 'forest', RK: 'rock', AS: 'asphalt', CR: 'crack' }[k]] + '.') });
    if (w_ = tick()) await w_; await this.farMesh(D, scene, tick); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { if (w_ = tick()) await w_; this.keep(3, i, j); }
  }
  makeIndex(hole) { // 65×65 vertices, then a skirt ring of 4×65
    const I = [], n = 65;
    for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) { if (hole && hole(i, j)) continue; const a = j * n + i; I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    const s0 = n * n, side = [i => i, i => 64 * n + i, i => i * n, i => i * n + 64];
    side.forEach((f, k) => { for (let i = 0; i < 64; i++) { const a = f(i), b = f(i + 1), c = s0 + k * n + i, d = c + 1; (k === 0 || k === 3) ? I.push(a, b, c, b, d, c) : I.push(a, c, b, b, c, d); } });
    return new THREE.BufferAttribute(new Uint16Array(I), 1);
  }
  keep(l, i, j) { const m = this.build(l, i, j); this.nodes.set(l * 1e6 + j * 1e3 + i, m); if (m.isMesh) { this.group.add(m); m.visible = false; } return m; }
  build(l, i0, j0) { // node of 64 quads at level l, node index i0,j0
    const R = 64 << l, ow = gap(this.id, (i0 * 2 + 1) * R - HALF, (j0 * 2 + 1) * R - HALF); if (ow < -2 * R - 6) return { userData: { t: 0 } }; // all of it belongs to the next square
    const part = ow < 2 * R, g = this.L[l], st = 2 << l, n = 65, P = new Float32Array((n * n + 4 * n) * 3), Q = new Float32Array(P.length), U = new Float32Array((n * n + 4 * n) * 2); let hasHole = false, ymin = 1e9, ymax = -1e9;
    const ox = i0 * 64, oz = j0 * 64;
    const put = (k, i, j, drop) => {
      const gi = ox + i, gj = oz + j, c = gj * g.n + gi, h = g.h[c], x = gi * st - HALF, z = gj * st - HALF;
      P[k * 3] = x; P[k * 3 + 1] = h - drop; P[k * 3 + 2] = z; if (h < ymin) ymin = h; if (h > ymax) ymax = h;
      const a = g.h[gi ? c - 1 : c], b = g.h[gi < g.n - 1 ? c + 1 : c], d = g.h[gj ? c - g.n : c], e = g.h[gj < g.n - 1 ? c + g.n : c], nx = (a - b) / (2 * st), nz = (d - e) / (2 * st), q = 1 / Math.hypot(nx, 1, nz);
      Q[k * 3] = nx * q; Q[k * 3 + 1] = q; Q[k * 3 + 2] = nz * q; U[k * 2] = (x + HALF) / 4096; U[k * 2 + 1] = 1 - (z + HALF) / 4096; if (g.f[c] & 1) hasHole = true;
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) put(j * n + i, i, j, 0);
    const s0 = n * n, D = 3 + st * 1.5; for (let i = 0; i < n; i++) { put(s0 + i, i, 0, D); put(s0 + n + i, i, 64, D); put(s0 + 2 * n + i, 0, i, D); put(s0 + 3 * n + i, 64, i, D); }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); G.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    G.setIndex(hasHole && l < 3 || part ? this.makeIndex((i, j) => l < 3 && g.f[(oz + j) * g.n + ox + i] & 1 || part && gap(this.id, (ox + i + .5) * st - HALF, (oz + j + .5) * st - HALF) < -6 - st) : this.index);
    const c = new THREE.Vector3((ox + 32) * st - HALF, (ymin + ymax) / 2, (oz + 32) * st - HALF); G.boundingSphere = new THREE.Sphere(c, Math.hypot(32 * st * 1.42, (ymax - ymin) / 2 + 6));
    const m = new THREE.Mesh(G, this.mat); m.matrixAutoUpdate = false; m.receiveShadow = l < 2; m.userData.t = 0; return m;
  }
  update(x, z, budget = 2) {
    const show = []; let left = budget; const now = performance.now();
    const get = (l, i, j, must) => { const k = l * 1e6 + j * 1e3 + i; let m = this.nodes.get(k); if (!m && (must || left > 0)) { if (!must) left--; m = this.keep(l, i, j); } if (m) m.userData.t = now; return m; };
    const rec = (l, i, j) => {
      const s = 128 << l, x0 = i * s - HALF, z0 = j * s - HALF, dx = Math.max(x0 - x, 0, x - x0 - s), dz = Math.max(z0 - z, 0, z - z0 - s);
      if (l > 0 && Math.hypot(dx, dz) < s * this.split * .5) {
        const c = [get(l - 1, 2 * i, 2 * j), get(l - 1, 2 * i + 1, 2 * j), get(l - 1, 2 * i, 2 * j + 1), get(l - 1, 2 * i + 1, 2 * j + 1)];
        if (c.every(Boolean)) { rec(l - 1, 2 * i, 2 * j); rec(l - 1, 2 * i + 1, 2 * j); rec(l - 1, 2 * i, 2 * j + 1); rec(l - 1, 2 * i + 1, 2 * j + 1); return; }
      }
      const m = get(l, i, j, true); if (m.isMesh) show.push(m);
    };
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) rec(3, i, j);
    this.shown.forEach(m => m.visible = false); show.forEach(m => m.visible = true); this.shown = show;
    if (this.nodes.size > 260) for (const [k, m] of this.nodes) if (now - m.userData.t > 15000) { if (!m.isMesh) { this.nodes.delete(k); continue; } this.group.remove(m); if (m.geometry.index !== this.index) m.geometry.index = null; m.geometry.dispose(); this.nodes.delete(k); }
    return left < budget;
  }
  height(x, z) { // same triangle split as the mesh
    const u = Math.min(Math.max((x + HALF) / 2, 0), N - 1.001), v = Math.min(Math.max((z + HALF) / 2, 0), N - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, H = this.H, c = j * N + i;
    return a + b <= 1 ? H[c] + a * (H[c + 1] - H[c]) + b * (H[c + N] - H[c]) : H[c + N + 1] + (1 - a) * (H[c + N] - H[c + N + 1]) + (1 - b) * (H[c + 1] - H[c + N + 1]);
  }
  flag(x, z) { const i = Math.round((x + HALF) / 2), j = Math.round((z + HALF) / 2); return i < 0 || j < 0 || i >= N || j >= N ? 0 : this.F[j * N + i]; }
  async farMesh(D, scene, tick) { // real surrounding mountains: 16 km ring at 64 m, 65 km ring at 256 m
    for (const [h, half, inner, blob] of [[D.midH, 8192, 2048, D.mid], [D.farH, 32768, 8192, D.far]]) {
      const n = 257, st = half / 128, P = new Float32Array(n * n * 3), U = new Float32Array(n * n * 2), I = [];
      for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { const x = i * st - half, z = j * st - half, ins = inner === 8192 && Math.abs(x) < inner - 1 && Math.abs(z) < inner - 1; P.set([x, h[k] - (ins ? 60 : 0), z], k * 3); U.set([i / 256, 1 - j / 256], k * 2); }
      for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const x = Math.max(Math.abs((i + .5) * st - half), Math.abs((j + .5) * st - half)); if (inner === 8192 && x < inner - st) continue; const a = j * n + i; I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
      const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('uv', new THREE.BufferAttribute(U, 2)); G.setIndex(I); G.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({ color: 0x9fb09a, roughness: 1 }); tex(blob, 1024).then(t => { mat.map = t; mat.color.set(0xffffff); mat.needsUpdate = true; });
      const m = new THREE.Mesh(G, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; scene.add(m); (this.back ||= []).push(m); if (inner === 2048) this.mid = { m, h, n, st }; const w = tick(); if (w) await w;
    }
  }
  // the 64 m mountain ring opens up where detailed ground is shown
  cut(ids) {
    const { m, h, n, st } = this.mid, P = m.geometry.attributes.position, a = AREAS[this.id], inn = new Uint8Array(n * n), I = m.geometry.index.array;
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { const x = i * st - 8192, z = j * st - 8192; let drop = 0; for (const id of ids) { const b = AREAS[id], X = x + a.x - b.x, Z = z + a.z - b.z, d = HALF - Math.max(Math.abs(X), Math.abs(Z)); if (d <= 1) continue; const g = gap(id, X, Z); if (g > 0) { inn[k] = 1; drop = id === this.id && (g > 200 || ids.length > 1) ? 60 : 6; } } P.array[k * 3 + 1] = h[k] - drop; }
    let c = 0; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const q = j * n + i; if (inn[q] && inn[q + 1] && inn[q + n] && inn[q + n + 1]) continue; I[c++] = q; I[c++] = q + n; I[c++] = q + 1; I[c++] = q + 1; I[c++] = q + n; I[c++] = q + n + 1; }
    m.geometry.setDrawRange(0, c); m.geometry.index.needsUpdate = true; P.needsUpdate = true;
  }
}
