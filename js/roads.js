import * as THREE from 'three';
import { enrich, solidMat, LAY } from './look.js';
import { gap } from './data.js';
import { once } from './stream.js';
const RU = { uDet: { value: null }, uTun: { value: new THREE.Color(1.0, .88, .68) } };
const edgeLine = h => Math.max(Math.min(h - .25, 3.25), h - 3.2), ease = t => (t = t < 0 ? 0 : t > 1 ? 1 : t, t * t * (3 - 2 * t));
export const CL = ['motorway', 'motorway_link', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'service', 'track', 'rail'];

// growable geometry
export class Geo {
  constructor(extra = {}) { this.p = []; this.n = []; this.c = []; this.u = []; this.i = []; this.x = extra; for (const k in extra) this[k] = []; }
  get count() { return this.p.length / 3; }
  quad(a, b, c, d, n, col, uv) { // a,b,c,d counter-clockwise seen from the side n points to
    const k = this.count; this.p.push(...a, ...b, ...c, ...d); for (let q = 0; q < 4; q++) { this.n.push(...n); if (col) this.c.push(...col); }
    if (uv) this.u.push(...uv);
    const e = b[0] - a[0], f = b[1] - a[1], g = b[2] - a[2], p = c[0] - a[0], q = c[1] - a[1], r = c[2] - a[2]; // keep winding consistent with the stated normal
    if ((f * r - g * q) * n[0] + (g * p - e * r) * n[1] + (e * q - f * p) * n[2] >= 0) this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); else this.i.push(k, k + 2, k + 1, k, k + 3, k + 2);
  }
  box(cx, y0, y1, cz, hx, hz, ang, col) { // ang turns local x toward world z
    const c = Math.cos(ang), s = Math.sin(ang), P = (x, z, y) => [cx + x * c - z * s, y, cz + x * s + z * c], A = [[-hx, hz], [hx, hz], [hx, -hz], [-hx, -hz]], N = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    for (let q = 0; q < 4; q++) { const a = A[q], b = A[(q + 1) % 4], m = N[q]; this.quad(P(...a, y0), P(...b, y0), P(...b, y1), P(...a, y1), [m[0] * c - m[1] * s, 0, m[0] * s + m[1] * c], col); }
    this.quad(P(...A[0], y1), P(...A[1], y1), P(...A[2], y1), P(...A[3], y1), [0, 1, 0], col);
  }
  build() {
    const G = new THREE.BufferGeometry(), f = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
    G.setAttribute('position', f(this.p, 3)); G.setAttribute('normal', f(this.n, 3)); if (this.c.length) G.setAttribute('color', f(this.c, 3)); if (this.u.length) G.setAttribute('uv', f(this.u, 2));
    for (const k in this.x) G.setAttribute(k, f(this[k], this.x[k])); G.setIndex(this.i.length && this.count > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : this.i); G.computeBoundingSphere(); return G;
  }
}
export const col = (h, k = 1) => { const c = new THREE.Color(h); return [c.r * k, c.g * k, c.b * k]; };

export class Roads {
  constructor(id) { this.id = id; this.uni = RU; }
  async init(D, scene, terrain, detail, tick) {
    RU.uDet.value = detail; let w_; this.R = D.roads; this.terrain = terrain; this.hash = new Map();
    for (const [ri, r] of this.R.entries()) { if (w_ = tick()) await w_;
      const n = r.p.length / 5; Object.assign(r, { m: n, x: new Float32Array(n), z: new Float32Array(n), y: new Float32Array(n), f: new Uint8Array(n), d: new Float32Array(n), s: new Float32Array(n), tx: new Float32Array(n), tz: new Float32Array(n), hw: r.w / 2 });
      for (let i = 0; i < n; i++) { r.x[i] = r.p[i * 5] / 100; r.z[i] = r.p[i * 5 + 1] / 100; r.y[i] = r.p[i * 5 + 2] / 100; r.f[i] = r.p[i * 5 + 3]; r.d[i] = r.p[i * 5 + 4] / 10; if (i) r.s[i] = r.s[i - 1] + Math.hypot(r.x[i] - r.x[i - 1], r.z[i] - r.z[i - 1]); }
      for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = r.x[b] - r.x[a], dz = r.z[b] - r.z[a], l = Math.hypot(dx, dz) || 1; r.tx[i] = dx / l; r.tz[i] = dz / l; }
      this.smooth(r); delete r.p;
      for (let i = 0; i < r.m - 1; i++) { const m = r.hw + 3, a = Math.floor((Math.min(r.x[i], r.x[i + 1]) - m) / 32), b = Math.floor((Math.max(r.x[i], r.x[i + 1]) + m) / 32), c = Math.floor((Math.min(r.z[i], r.z[i + 1]) - m) / 32), d = Math.floor((Math.max(r.z[i], r.z[i + 1]) + m) / 32); for (let u = a; u <= b; u++) for (let v = c; v <= d; v++) { const k = u * 4096 + v; let h = this.hash.get(k); if (!h) this.hash.set(k, h = []); h.push(ri, i); } }
    }
    await this.mesh(D, scene, tick);
  }
  smooth(r) { // ease the kinks of the surveyed polyline, then add points where it still turns
    const n = r.m; if (n < 3) return; for (let e = 0; e < 3; e++) { const X = r.x.slice(), Z = r.z.slice(); for (let i = 1; i < n - 1; i++) { const a = r.s[i] - r.s[i - 1], b = r.s[i + 1] - r.s[i], w = Math.min(a, b) < 1 ? 0 : .5, t = a / (a + b); let dx = (X[i - 1] + (X[i + 1] - X[i - 1]) * t - X[i]) * w, dz = (Z[i - 1] + (Z[i + 1] - Z[i - 1]) * t - Z[i]) * w; const l = Math.hypot(dx, dz), m = .16; if (l > m) { dx *= m / l; dz *= m / l; } r.x[i] += dx; r.z[i] += dz; } }
    const tan = () => { for (let i = 0; i < r.m; i++) { const a = Math.max(0, i - 1), b = Math.min(r.m - 1, i + 1), dx = r.x[b] - r.x[a], dz = r.z[b] - r.z[a], l = Math.hypot(dx, dz) || 1; r.tx[i] = dx / l; r.tz[i] = dz / l; } }; tan();
    const o = { x: [], z: [], y: [], f: [], d: [] }, H = (a, b, ma, mb, t) => { const u = t * t, v = u * t; return (2 * v - 3 * u + 1) * a + (v - 2 * u + t) * ma + (3 * u - 2 * v) * b + (v - u) * mb; }; for (let i = 0; i < n - 1; i++) { const L = Math.hypot(r.x[i + 1] - r.x[i], r.z[i + 1] - r.z[i]), A = Math.acos(Math.min(1, Math.max(-1, r.tx[i] * r.tx[i + 1] + r.tz[i] * r.tz[i + 1]))), k = L < 1.2 ? 1 : Math.max(1, Math.min(4, Math.ceil(A / .055))); for (let q = 0; q < k; q++) { const t = q / k; o.x.push(H(r.x[i], r.x[i + 1], r.tx[i] * L, r.tx[i + 1] * L, t)); o.z.push(H(r.z[i], r.z[i + 1], r.tz[i] * L, r.tz[i + 1] * L, t)); o.y.push(r.y[i] + (r.y[i + 1] - r.y[i]) * t); o.f.push(q ? r.f[i] & r.f[i + 1] : r.f[i]); o.d.push(r.d[i] + (r.d[i + 1] - r.d[i]) * t); } } for (const k of ['x', 'z', 'y', 'f', 'd']) o[k].push(r[k][n - 1]);
    const m = r.m = o.x.length; r.x = Float32Array.from(o.x); r.z = Float32Array.from(o.z); r.y = Float32Array.from(o.y); r.d = Float32Array.from(o.d); r.f = Uint8Array.from(o.f); r.s = new Float32Array(m); r.tx = new Float32Array(m); r.tz = new Float32Array(m); for (let i = 1; i < m; i++) r.s[i] = r.s[i - 1] + Math.hypot(r.x[i] - r.x[i - 1], r.z[i] - r.z[i - 1]); tan();
  }
  kerb(r, d) { return r.walk ? .13 * ease((d - .6) / 2.2) : 0; }
  lift(o) { return o && o.r && o.r.walk ? this.kerb(o.r, o.r.d[o.i] + o.t * (o.r.d[o.i + 1] - o.r.d[o.i])) * ease((Math.abs(o.u) - o.r.walk + .3) / .6) : 0; }
  // all road surfaces under a point; fn(road, segment, t, lateral offset, y)
  at(x, z, fn, extra = .3) {
    const h = this.hash.get(Math.floor(x / 32) * 4096 + Math.floor(z / 32)); if (!h) return;
    for (let q = 0; q < h.length; q += 2) {
      const r = this.R[h[q]], i = h[q + 1], ax = r.x[i], az = r.z[i], dx = r.x[i + 1] - ax, dz = r.z[i + 1] - az, L2 = dx * dx + dz * dz || 1e-6; let t = ((x - ax) * dx + (z - az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - ax - t * dx, ez = z - az - t * dz, d = Math.hypot(ex, ez); if (d <= r.hw + extra) fn(r, i, t, (-dz * ex + dx * ez >= 0 ? d : -d), r.y[i] + t * (r.y[i + 1] - r.y[i]));
    }
  }
  nearest(x, z, max = 120, ok = r => r.c < 9) {
    let best = null; for (const r of this.R) if (ok(r)) for (let i = 0; i < r.m - 1; i++) {
      if (Math.abs(r.x[i] - x) > max + 10 || Math.abs(r.z[i] - z) > max + 10) continue; const dx = r.x[i + 1] - r.x[i], dz = r.z[i + 1] - r.z[i], t = Math.min(1, Math.max(0, ((x - r.x[i]) * dx + (z - r.z[i]) * dz) / (dx * dx + dz * dz || 1e-6))), px = r.x[i] + t * dx, pz = r.z[i] + t * dz, d = Math.hypot(px - x, pz - z);
      if (d < max && (!best || d < best.d)) best = { r, i, t, d, x: px, z: pz, y: r.y[i] + t * (r.y[i + 1] - r.y[i]), dx: dx / Math.hypot(dx, dz), dz: dz / Math.hypot(dx, dz) };
    } return best;
  }
  own(x, z) { return gap(this.id, x, z) > -8; }
  async mesh(D, scene, tick) {
    const tiles = new Map(), solid = new Map(), tun = new Geo(), por = this.por = new Geo(), tile = (M, x, z, mk) => { const k = Math.floor(x / 512) + ',' + Math.floor(z / 512); let g = M.get(k); if (!g) M.set(k, g = mk()); return g; };
    const mk = () => new Geo({ aR: 4, aM: 2 }), ends = new Map(); for (const r of this.R) if (r.k === 2) for (const e of [r.a, r.b]) ends.set(e, (ends.get(e) || 0) + 1);
    const conc = col(0xa9a79f), steel = col(0xd8dadb), post = col(0xb9bcbd), T = this.terrain;
    let w_; for (const r of this.R) { if (w_ = tick()) await w_;
      // aR = lateral m, along m, half width, style   style: 0 plain 1 dashed centre 2 solid yellow centre 3 edge lines only 4 gravel 5 rail ; +8 in tunnel
      const rail = r.c === 10, style = (rail ? 5 : r.c === 9 ? 4 : r.o && r.c < 2 ? 3 : (r.c <= 5 && r.w >= 5.4) || (r.c === 6 && r.w >= 6) || r.c < 2 ? (r.c === 2 || r.k ? 2 : 1) : 0) + (r.k === 2 ? 8 : 0), lift = rail ? .02 : .012 * (10 - r.c) * .5, ks = edgeLine(r.hw) + .55; r.walk = style > .5 && style < 3 && r.hw - ks > .75 ? ks : 0; const H_ = r.hw, prof = r.walk ? [[-H_, -1], [-H_, 1], [-ks - .025, 1], [-ks, 0], [ks, 0], [ks + .025, 1], [H_, 1], [H_, -1]] : [[-H_, -1], [-H_, 0], [H_, 0], [H_, -1]], np = prof.length;
      for (let i = 0; i < r.m - 1; i++) { if (!this.own((r.x[i] + r.x[i + 1]) / 2, (r.z[i] + r.z[i + 1]) / 2)) continue;
        const g = tile(tiles, r.x[i], r.z[i], mk), h = r.hw, drop = r.k === 1 ? .9 : .5, k = g.count;
        for (const q of [i, i + 1]) {
          const nx = -r.tz[q], nz = r.tx[q], y = r.y[q] + lift; // nx,nz point right of travel
          const kb = r.walk ? this.kerb(r, r.d[q]) : 0; for (const [u, w] of prof) { g.p.push(r.x[q] + nx * u, y + (w < 0 ? -drop : w * kb), r.z[q] + nz * u); g.n.push(0, 1, 0); g.aR.push(u, r.s[q], h, style); g.aM.push(w < 0 ? -9 : r.d[q], w < 0 ? 1 : 0); }
        }
        for (let e = 0; e < np - 1; e++) { const a = k + e, b = a + 1, c = a + np, d = c + 1; g.i.push(a, b, d, a, d, c); }
        // bridge underside, parapets, guard rails, piers
        const S = tile(solid, r.x[i], r.z[i], () => new Geo()), A = q => [r.x[q], r.y[q], r.z[q], -r.tz[q], r.tx[q]], a = A(i), b = A(i + 1), P = (e, u, dy) => [e[0] + e[3] * u, e[1] + dy, e[2] + e[4] * u];
        if (r.k === 1) {
          S.quad(P(a, -h, -.9), P(b, -h, -.9), P(b, h, -.9), P(a, h, -.9), [0, -1, 0], conc);
          if ((i % 4) === 2) { const gy = T.height(r.x[i], r.z[i]); if (r.y[i] - gy > 4) S.box(r.x[i], gy - 1, r.y[i] - .8, r.z[i], h * .72, .7, Math.atan2(r.tx[i], -r.tz[i]), conc); }
        }
        const len = r.s[i + 1] - r.s[i];
        for (const [bit, sg] of [[1, -1], [2, 1]]) if (r.f[i] & bit && r.f[i + 1] & bit && len > .5) {
          const u = sg * (h + .12), n = [a[3] * -sg, 0, a[4] * -sg], strip = (y0, y1, c, uu = u) => { S.quad(P(a, uu, y0), P(b, uu, y0), P(b, uu, y1), P(a, uu, y1), n, c); S.quad(P(b, uu + sg * .06, y0), P(a, uu + sg * .06, y0), P(a, uu + sg * .06, y1), P(b, uu + sg * .06, y1), n.map(v => -v), c); };
          if (r.k === 1) { strip(-.3, .32, conc); const rl = r.pk ? [.5, .1, .16] : steel; strip(.92, 1.02, rl); strip(.6, r.pk ? .72 : .66, rl); if (r.pk) strip(.36, .46, rl); } else strip(.42, .77, steel);
          const m = Math.max(1, Math.round(len / 3)); for (let q = 0; q < m; q++) { const t = q / m, e = a.map((v, w) => v + (b[w] - v) * t); S.box(e[0] + e[3] * (u + sg * .1), e[1] - .5, e[1] + (r.k === 1 ? 1 : .7), e[2] + e[4] * (u + sg * .1), r.pk ? .09 : .05, r.pk ? .09 : .05, 0, r.pk ? [.5, .1, .16] : post); }
        }
      }
      if (r.k === 2) this.tunnel(r, tun, ends);
    }
    for (const [x, z, y, rad, k] of D.props.J) { if (!this.own(x, z)) continue; const g = tile(tiles, x, z, mk), c = g.count, st = k === 2 ? 8 : 0; g.p.push(x, y + .008, z); g.n.push(0, 1, 0); g.aR.push(0, 0, rad, st); g.aM.push(-9, 0); for (let q = 0; q <= 14; q++) { const a = q / 14 * Math.PI * 2; g.p.push(x + Math.cos(a) * rad, y + .008, z + Math.sin(a) * rad); g.n.push(0, 1, 0); g.aR.push(0, q, rad, st); g.aM.push(-9, 0); if (q) g.i.push(c, c + q + 1, c + q); } }
    const mat = once('road', () => enrich(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), { uni: this.uni, vert: 'attribute vec4 aR; attribute vec2 aM; varying vec4 vR; varying vec2 vM;', vmain: 'vR=aR; vM=aM;', head: `varying vec4 vR; varying vec2 vM; uniform sampler2D uDet; uniform vec3 uTun; float tunK=0.;
        float band(float d,float w){ float a=fwidth(d)+.004; return (1.-smoothstep(w*.5-a*.5,w*.5+a*.5,abs(d)))*min(1.,w/a); } float hs(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }`, paint: `
        float st=floor(vR.w+.5), tn=step(7.5,st); st-=tn*8.; tunK=tn; float u=vR.x,v=vR.y,h=vR.z, au=abs(u), D=distance(vW,cameraPosition), fd=1.-smoothstep(25.,160.,D), on=step(0.,vM.x);
        vec2 q=vG.xz; float n2=texture2D(uDet,q*.043).r,n3=texture2D(uDet,q*.17).r,n4=texture2D(uDet,q*.009).r;
        vec3 a1=mC(q*.46,AS), a2=mC(q.yx*.131+.3,AS), an=mN(q*.46,AS); vec3 c=vec3(.092,.092,.093)*a1*mix(vec3(1.),a2,.6)*(.80+.4*n2)*(.9+.2*n4); if(st<.5) c*=1.18; vec2 nb=an.xy*.75; gRough=clamp(an.z,.7,1.);
        float ck=smoothstep(.58,.70,n4*.6+n2*.4+(st<.5?.05:0.))*fd*.85; vec3 cr=mC(vec2(u,v)*.31+n4,CR); c*=mix(vec3(1.),min(cr,vec3(1.3)),ck*.9); nb+=mN(vec2(u,v)*.31+n4,CR).xy*ck*.5;
        { vec2 id=vec2(floor(v/17.),floor(h*7.)); float r1=hs(id),r2=hs(id+3.1),r3=hs(id+7.7); if(r1>.72&&st<2.5){ float x0=(r2*2.-1.)*h*.7,hw=.45+r3*1.1,y0=17.*(.2+.5*r3),y1=y0+1.5+r2*6.; vec2 e=vec2(abs(u-x0)-hw,abs(v-id.x*17.-(y0+y1)*.5)-(y1-y0)*.5); float m=max(e.x,e.y); float in_=1.-smoothstep(-.01,.02,m); c=mix(c,vec3(.050,.050,.053)*a1,in_*.8); c=mix(c,vec3(.022),band(m,.05)*.8*fd); gRough=mix(gRough,.82,in_); } }
        if(st<.5&&h>1.3){ float g=h-au; float gut=step(1.75,h); float gt=1.-smoothstep(.34,.36,g); vec3 cc=vec3(.235,.23,.215)*mC(vec2(v,u)*.5,CO)*(.75+.5*n3); cc*=1.-.65*fd*(band(fract(v/.5+.5)-.5,.03)+band(g-.35,.02)+band(g-.03,.05)); c=mix(c,cc,gt*gut); float ed=smoothstep(.30,.0,g-n3*.22)*(1.-gut); c=mix(c,vec3(.12,.10,.06)*mC(q*.36,SO),ed); }
        float wr=smoothstep(.10,.42,a1.g*.42+n3*.45-ck*.12); vec3 W=vec3(.60,.60,.585)*(.9+.2*n2), Y=vec3(.60,.32,.030);
        if(st>.5&&st<3.5){ float le=max(min(h-.25,3.25),h-3.2); if(st>2.5) le=h-.45; float tk=abs(abs(u)-le*.52); c*=1.+.16*smoothstep(.5,.1,abs(tk-.72))-.13*smoothstep(.45,.0,tk); gRough-=.08*smoothstep(.5,.1,abs(tk-.72));
          float P=0.; vec3 pc=W; float b1=band(au-le,.15)*on; P=b1; if(st<1.5) P=max(P,band(u,.15)*on*step(.5,fract(v/10.))); else if(st<2.5){ float y=band(u,.15)*on; pc=mix(W,Y,step(b1,y)*step(.001,y)); P=max(P,y); } P*=mix(1.,wr,.85); c=mix(c,pc*(.8+.2*a1),P); gRough=mix(gRough,.55,P); nb*=1.-P*.6;
          float ks=le+.55; if(h-le>1.3&&tn<.5){ float hz=step(0.,vM.x+1.); float s=smoothstep(ks+.18,ks+.19,au)*hz; vec2 pq=vec2(v,u)*.42; vec3 t=vec3(.27,.262,.248)*mC(pq,PV)*(.72+.55*n3)*mix(vec3(1.),a2,.4); c=mix(c,t,s); nb=mix(nb,vec2(0.),s); gBump+=bumpUv(pq,vW,wN,mN(pq,PV).xy)*s*fd; gRough=mix(gRough,.88,s);
            float kt=(smoothstep(ks-.02,ks-.01,au)-smoothstep(ks+.18,ks+.19,au))*hz; vec3 kc=vec3(.34,.335,.32)*mC(vec2(v,vW.y*2.+au)*.5,CO)*(.8+.4*n3)*(1.-.6*fd*band(fract(v/.6+.5)-.5,.03)); kc*=mix(.6,1.,smoothstep(ks,ks+.05,au)); c=mix(c,kc,kt); float gt=(smoothstep(ks-.42,ks-.41,au)-smoothstep(ks-.02,ks-.01,au))*hz; c=mix(c,vec3(.21,.205,.19)*mC(vec2(v,u)*.5,CO)*(.7+.5*n3),gt*.85); nb*=1.-max(kt,gt)*.8; } }
        if(st>3.5&&st<4.5){ float mid=smoothstep(.35,.1,au/h)+smoothstep(.82,.97,au/h); vec3 gs=vec3(.20,.165,.115)*mC(q*.36,SO)*mix(vec3(1.),mC(q.yx*.12,SO),.5); float gg=smoothstep(.45,.65,mid*.55+n3*.5); c=mix(gs,vec3(.085,.10,.035)*mC(q*.45,GR),gg); nb=mix(mN(q*.36,SO).xy,mN(q*.45,GR).xy,gg); gRough=.95; }
        if(st>4.5){ c=vec3(.17,.145,.12)*mC(q*.9,SO)*mC(q*2.1,SO); nb=mN(q*.9,SO).xy*1.4; float sl=step(fract(v/.62),.36)*step(au,1.05); c=mix(c,vec3(.12,.10,.085)*mC(vec2(u,v)*.5,CO),sl*fd); float rl=band(au-.5335,.07); c=mix(c,vec3(.45,.38,.33),rl); gMetal=rl*.8; gRough=mix(.95,.3,rl); }
        if(vM.y>.02){ c=vec3(.25,.245,.23)*mC(vec2(v,vW.y)*.4,CO)*(.7+.5*n3); nb=vec2(0.); }
        gBump+=vec3(nb.x,0.,-nb.y)*(1.-smoothstep(20.,150.,D)); diffuseColor.rgb=c;`.replace(/\b(AS|CR|CO|SO|PV|GR)\b/g, k => LAY[{ AS: 'asphalt', CR: 'crack', CO: 'concrete', SO: 'gravel', PV: 'paver', GR: 'grass' }[k]] + '.'), end: 'float pool=.55+.75*pow(.5+.5*cos(vR.y*.5236),2.); outgoingLight=mix(outgoingLight,diffuseColor.rgb*uTun*pool*2.4,tunK);' }));
    for (const g of tiles.values()) { if (w_ = tick()) await w_; const m = new THREE.Mesh(g.build(), mat); m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m); }
    const sm = once('solid', () => solidMat({ vertexColors: true })); for (const g of solid.values()) if (g.count) { if (w_ = tick()) await w_; const m = new THREE.Mesh(g.build(), sm); m.receiveShadow = m.castShadow = true; m.matrixAutoUpdate = false; scene.add(m); }
    this.tunMat = once('tun', () => new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); const tm = new THREE.Mesh(tun.build(), this.tunMat); tm.matrixAutoUpdate = false; scene.add(tm);
    this.porMat = once('por', () => new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); const pm = new THREE.Mesh(por.build(), this.porMat); pm.matrixAutoUpdate = false; scene.add(pm);
    this.decals(D, scene); this.mat = mat;
  }
  tunnel(r, g, ends) {
    const w = r.hw + .3, H = r.w > 6 ? 5.3 : 4.3, wall = H * .55, prof = [[-w, -.6], [-w, wall]]; for (let q = 1; q < 8; q++) { const a = Math.PI * (1 - q / 8); prof.push([Math.cos(a) * w, wall + Math.sin(a) * (H - wall)]); } prof.push([w, wall], [w, -.6]);
    const old = r.w < 6, base = old ? [.34, .29, .22] : [.44, .42, .37], wmat = [.2, .16, .1];
    const L = r.s[r.m - 1], S = []; for (let s = 0; s < L; s += 3) S.push(s); S.push(L); let i = 0;
    const at = s => { while (i < r.m - 2 && r.s[i + 1] < s) i++; const t = (s - r.s[i]) / (r.s[i + 1] - r.s[i] || 1), l = k => r[k][i] + t * (r[k][i + 1] - r[k][i]); return [l('x'), l('y'), l('z'), -l('tz'), l('tx')]; };
    let prev = null; for (const s of S) {
      const e = at(s); if (!this.own(e[0], e[2])) { prev = null; continue; } const k = g.count, pool = .55 + .75 * (.5 + .5 * Math.cos(s * .5236)) ** 2;
      prof.forEach(([u, y], q) => { g.p.push(e[0] + e[3] * u, e[1] + y, e[2] + e[4] * u); g.n.push(0, 1, 0); const b = pool * (.45 + .55 * y / H + .1), dirt = old ? .8 + .35 * Math.sin(s * 1.7 + q * 2.3) * Math.sin(s * .6 + q) : 1; g.c.push(base[0] * b * dirt, base[1] * b * dirt, base[2] * b * dirt); });
      if (prev !== null) for (let q = 0; q < prof.length - 1; q++) g.i.push(prev + q, k + q, prev + q + 1, prev + q + 1, k + q, k + q + 1); prev = k;
    }
    for (let s = 6; s < L - 2; s += 12) { const e = at((i = 0, s)); if (!this.own(e[0], e[2])) continue; const a = Math.atan2(e[4], e[3]); for (const sg of old ? [0] : [-1, 1]) g.box(e[0] + e[3] * sg * w * .62, e[1] + H * (old ? .955 : .86) - .1, e[1] + H * (old ? .955 : .86), e[2] + e[4] * sg * w * .62, .12, .6, a, old ? [1.6, 1.1, .5] : [1.7, 1.5, 1.1]); }
    // portals (own material: they sit outside, so they follow the time of day)
    g = this.por;
    for (const [end, s, dir] of [[r.a, 0, -1], [r.b, L, 1]]) if (ends.get(end) === 1) {
      const e = at((i = 0, s)); if (gap(this.id, e[0], e[2]) < 0) continue; const X = (u, y, o) => [e[0] + e[3] * u + e[4] * dir * o, e[1] + y, e[2] + e[4] * u - e[3] * dir * o];
      const W = w + (old ? 2.6 : 3.8), top = H + (old ? 1.8 : 2.6), c0 = old ? [.2, .2, .15] : [.36, .35, .32], c = c0;
      const O = prof.slice(1, -1), out = O.map(([u, y]) => { const k = Math.max(Math.abs(u) / W, y / top); return [Math.abs(u) >= w * .999 ? Math.sign(u) * W : u / Math.max(Math.abs(u) / W, y / top, 1e-3) , Math.abs(u) >= w * .999 ? y : Math.min(top, y / Math.max(Math.abs(u) / W, y / top, 1e-3))]; });
      for (const [f, o] of [[1, .35], [1, -.45]]) { for (let q = 0; q < O.length - 1; q++) g.quad(X(...O[q], o), X(...O[q + 1], o), X(...out[q + 1], o), X(...out[q], o), [0, 0, 1], c); for (const sg of [-1, 1]) g.quad(X(sg * w, -1.5, o), X(sg * W, -1.5, o), X(sg * W, wall, o), X(sg * w, wall, o), [0, 0, 1], c.map(v => v * .85)); }
      for (let q = 0; q < O.length - 1; q++) g.quad(X(...O[q], .35), X(...O[q + 1], .35), X(...O[q + 1], -.45), X(...O[q], -.45), [0, 0, 1], c.map(v => v * .5));
      g.quad(X(-W - .2, top, .5), X(W + .2, top, .5), X(W + .2, top, -7), X(-W - .2, top, -7), [0, 1, 0], [.13, .15, .08]); g.quad(X(-W - .2, top - .5, .5), X(W + .2, top - .5, .5), X(W + .2, top, .5), X(-W - .2, top, .5), [0, 0, 1], c.map(v => v * 1.15));
      for (const sg of [-1, 1]) g.quad(X(sg * W, -2, .35), X(sg * W, -2, -7), X(sg * W, top, -7), X(sg * W, top, .35), [0, 0, 1], [.12, .13, .08]);
    }
  }
  decals(D, scene) { // zebra crossings and stop lines
    const g = new Geo(), w = [.62, .62, .6];
    for (const [x, z, y, a, W] of D.props.cross) { if (gap(this.id, x, z) < 0) continue; const fx = Math.sin(a), fz = Math.cos(a), nx = -fz, nz = fx; for (let u = -W / 2 + .5; u < W / 2 - .3; u += .9) { const P = (s, t) => [x + nx * s + fx * t, y + .055, z + nz * s + fz * t]; g.quad(P(u, -1.5), P(u + .45, -1.5), P(u + .45, 1.5), P(u, 1.5), [0, 1, 0], w); } }
    if (!g.count) return; const m = new THREE.Mesh(g.build(), once('zebra', () => enrich(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, transparent: true }), { paint: `vec3 a=mC(vG.xz*.42,${LAY.asphalt}.); diffuseColor.a=smoothstep(.12,.45,a.g*.5+mC(vG.xz*.06,${LAY.gravel}.).g*.35); gRough=.6; gBump=vec3(0.);` }))); m.receiveShadow = true; scene.add(m);
  }
}
