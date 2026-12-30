// Named places (signs and shopfronts on existing buildings), temples, shrines, a filling station and the substation.
// Positions: GSI map symbols, building outlines and published addresses. Fronts, signs and temple / shrine forms are guesses in a typical local style.
import * as THREE from 'three';
import { Geo, col } from './roads.js';
import { canvas } from './town.js';
import { once } from './stream.js';
import { enrich, solidMat, LAY } from './look.js';
import { facade } from './shops.js';
import { landmark } from './land.js';
const V = (p, y) => [p[0], y, p[1]];

export function localPlaces(J, area) {
  const o = p => [p[0] - area.x, p[1] - area.z, ...p.slice(2)], inn = p => Math.abs(p[0] - area.x) < 2044 && Math.abs(p[1] - area.z) < 2044;
  return { places: (J.places || []).filter(p => inn(p.a)).map(p => ({ ...p, a: o(p.a), b: o(p.b), clear: p.clear && p.clear.map(o) })), holy: (J.holy || []).filter(h => inn(h.c)).map(h => ({ ...h, c: o(h.c), clear: h.clear && o(h.clear), torii: h.torii && o(h.torii) })),
    yard: (J.yard || []).filter(y => inn(y.poly[0])).map(y => ({ ...y, poly: y.poly.map(o) })), pump: (J.pump || []).filter(p => inn(p.c)).map(p => ({ ...p, c: o(p.c) })), names: (J.names || []).map(n => [n[0], n[1] - area.x, n[2] - area.z]).filter(n => Math.abs(n[1]) < 2044 && Math.abs(n[2]) < 2044) };
}
export const placeNames = P => [...P.places.filter(p => p.text).map(p => [p.text, (p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2]), ...P.holy.filter(h => h.name).map(h => [h.name, ...h.c]), ...P.yard.map(y => [y.name, ...y.poly[0]]), ...P.pump.map(p => [p.name, ...p.c]), ...P.names];

export async function buildPlaces(P, scene, terrain, town, mobile, tick) {
  let w_; const S = new Geo(), W = new Geo(), K = new Geo(), H = (x, z) => terrain.height(x, z);
  const sign = async (s, a, b, y0, h, fac) => { // a textured panel in front of a wall
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], [map, em, gl] = fac(L, h), g = new Geo(), o = (p, m) => [p[0] + n[0] * m, p[1] + n[1] * m], A = o(a, .16), B = o(b, .16);
    g.quad(V(A, y0), V(B, y0), V(B, y0 + h), V(A, y0 + h), [n[0], 0, n[1]], [1, 1, 1], [0, 0, 1, 0, 1, 1, 0, 1]);
    const mt = enrich(new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0, side: THREE.DoubleSide }), { uni: { uG: { value: gl } }, head: 'uniform sampler2D uG;', paint: `{ float g=texture2D(uG,vMapUv).r; float lm=dot(diffuseColor.rgb,vec3(.33)); float cu=smoothstep(.12,.3,lm); diffuseColor.rgb=mix(diffuseColor.rgb*(.86+.14*mC(vG.xy*vec2(.4,.05)+vG.z*.4,${LAY.gravel}.).g),mix(vec3(.15,.17,.18),diffuseColor.rgb*.7,cu),g); gRough=mix(.55,.05,g); gMetal=g*mix(.8,.15,cu); }` });
    mt.userData.tex = [gl]; mt.userData.shop = 1; town.lit.push(mt); const m = new THREE.Mesh(g.build(), mt); m.receiveShadow = true; scene.add(m); return { L, n, o, u: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] };
  };
  const foot = (s, x, z, L) => { const g = H(x - (s.b[1] - s.a[1]) / L * 1.5, z + (s.b[0] - s.a[0]) / L * 1.5) + .08; return g > s.base + 1 ? g : Math.max(Math.min(s.base, g), s.base - .5); }; // a floor below the street gets its front at street level
  for (const [i, s] of P.places.entries()) {
    const mx = (s.a[0] + s.b[0]) / 2, mz = (s.a[1] + s.b[1]) / 2; if (!town.mine(mx, mz)) continue; if (w_ = tick()) await w_;
    const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), at = t => [s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t], bg = col(s.bg);
    if (s.kind === 'm') { await landmark(s, { S, W, K, sign, H, town, texs, plate, tick, scene }); continue; }
    if (s.kind === 'h') { await hospital(s, S, sign, H); continue; }
    if (s.kind === 'o') { // public building: name plate high on the wall and a glazed porch
      const h = Math.min(1.5, Math.max(.9, L * .07)), w = Math.min(L * .86, h * .98 * s.text.length + h * (s.cross ? 1.6 : .6)), t = w / L / 2, y = s.top - h - .35; const q = await sign(s, at(.5 - t), at(.5 + t), y, h, (l, hh) => plate(s, l, hh)); const { n, u, o } = q;
      const pw = Math.min(6.5, L * .45), py = foot(s, mx, mz, L), c = at(.5), e = m => [c[0] + u[0] * m, c[1] + u[1] * m]; await sign(s, e(-pw / 2 + .4), e(pw / 2 - .4), py, 2.75, (l, hh) => doors(l, hh));
      const a0 = o(e(-pw / 2), .02), b0 = o(e(pw / 2), .02), a1 = o(e(-pw / 2), 3), b1 = o(e(pw / 2), 3), cc = col(0xd9d6cc); slab(S, a0, b0, b1, a1, py + 2.95, .32, cc); for (const m of [-pw / 2 + .25, pw / 2 - .25]) { const p = o(e(m), 2.7); S.box(p[0], H(...p) - .3, py + 2.95, p[1], .17, .17, 0, cc); }
      continue;
    }
    const show = s.kind === 'd', h = show ? Math.max(4.9, Math.min(s.top - s.base, 5.6)) : 4.25, y0 = foot(s, mx, mz, L); const { n, o } = await sign(s, s.a, s.b, y0, h, (l, hh) => facade({ text: s.text, sub: s.sub, kind: show ? undefined : 's', bg: s.bg, fg: s.fg, wall: show ? '#e9e8e3' : '#d8cfbd', edge: null }, l, hh, i + 40, mobile));
    const a = o(s.a, .15), b = o(s.b, .15), a2 = o(s.a, -.25), b2 = o(s.b, -.25), wc = col(0xb9b2a2), y1 = y0 + h; slab(S, a, b, b2, a2, y1 + .02, h - 2.9, wc);
    if (!show) { const c0 = o(s.a, 1.15), c1 = o(s.b, 1.15), y = y0 + 2.72, aw = bg.map(v => v * .8 + .03); S.quad(V(a, y + .2), V(b, y + .2), V(c1, y - .12), V(c0, y - .12), [n[0] * .3, .95, n[1] * .3], aw); S.quad(V(a, y + .19), V(b, y + .19), V(c1, y - .13), V(c0, y - .13), [0, -1, 0], aw.map(v => v * .5)); S.quad(V(c0, y - .34), V(c1, y - .34), V(c1, y - .12), V(c0, y - .12), [n[0], 0, n[1]], aw); }
    else { const c0 = o(s.a, 1.3), c1 = o(s.b, 1.3); slab(S, a, b, c1, c0, y0 + 3.4, .2, col(0xd5d6d3)); }
  }
  if (w_ = tick()) await w_; for (const p of P.pump) if (town.mine(...p.c)) pump(p, S, H, town);
  for (const y of P.yard) if (town.mine(...y.poly[0])) substation(y, S, H, town);
  for (const [i, h] of P.holy.entries()) { if (!town.mine(...h.c)) continue; if (w_ = tick()) await w_; hall(h, i, S, W, K, H, town); }
  const add = (g, key, mk) => { if (!g.count) return; const m = new THREE.Mesh(g.build(), once(key, mk)); m.castShadow = m.receiveShadow = true; scene.add(m); };
  add(S, 'shop', () => solidMat({ vertexColors: true }, LAY.plaster, .35, .8)); add(W, 'wood', () => solidMat({ vertexColors: true }, LAY.plaster, 1.4, .7)); if (w_ = tick()) await w_;
  add(K, 'kawara', () => enrich(new THREE.MeshStandardMaterial({ map: once('white1', () => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; }), vertexColors: true, side: THREE.DoubleSide }), { paint: `{ vec2 q=vMapUv*vec2(.48,.48); vec3 d=mC(q,${LAY.roof}.),n=mN(q,${LAY.roof}.); diffuseColor.rgb*=mix(1.,dot(d,vec3(.333)),.85)*(.75+.4*mC(vG.xz*.05,${LAY.gravel}.).g); gRough=.6; gBump=bumpUv(q,vW,wN,n.xy*1.25)*(1.-smoothstep(60.,220.,distance(vW,cameraPosition))); }` }));
}
function slab(S, a, b, c, d, y, t, k) { S.quad(V(a, y), V(b, y), V(c, y), V(d, y), [0, 1, 0], k); S.quad(V(a, y - t), V(b, y - t), V(c, y - t), V(d, y - t), [0, -1, 0], k.map(v => v * .7)); const q = [a, b, c, d], cx = (a[0] + c[0]) / 2, cz = (a[1] + c[1]) / 2; q.forEach((p, i) => { const e = q[(i + 1) % 4], l = Math.hypot(e[0] - p[0], e[1] - p[1]) || 1; let n = [(e[1] - p[1]) / l, 0, -(e[0] - p[0]) / l]; if (((p[0] + e[0]) / 2 - cx) * n[0] + ((p[1] + e[1]) / 2 - cz) * n[2] < 0) n = n.map(v => -v); S.quad(V(p, y - t), V(e, y - t), V(e, y), V(p, y), n, k.map(v => v * .92)); }); }
const texs = cs => cs.map(c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.onUpdate = () => { t.onUpdate = null; c.width = c.height = 0; }; return t; });
function plate(s, L, h) { const k = Math.min(110, 1400 / L), w = Math.round(L * k), H = Math.round(h * k), d = (q, bg) => { q.fillStyle = bg; q.fillRect(0, 0, w, H); let x0 = 0; if (s.cross) { q.fillStyle = s.cross; const c = H * .5, a = H * .34, b = H * .12; q.fillRect(c - a + H * .1, c - b, a * 2, b * 2); q.fillRect(c - b + H * .1, c - a, b * 2, a * 2); x0 = H; } q.fillStyle = s.fg; q.textAlign = 'center'; q.textBaseline = 'middle'; let f = H * .74; const F = () => q.font = `700 ${f}px "Zen Maru Gothic","Hiragino Maru Gothic ProN",sans-serif`; F(); const tw = q.measureText(s.text).width; if (tw > (w - x0) * .94) { f *= (w - x0) * .94 / tw; F(); } q.fillText(s.text, x0 + (w - x0) / 2, H * .53); };
  return texs([canvas(w, H, g => d(g, s.bg)), canvas(w, H, g => { d(g, s.bg); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, w, H); }), canvas(4, 4, g => { g.fillStyle = '#000'; g.fillRect(0, 0, 4, 4); })]); }
function doors(L, h) { const k = 48, w = Math.round(L * k), H = Math.round(h * k), d = (q, f, bar) => { q.fillStyle = bar; q.fillRect(0, 0, w, H); q.fillStyle = f; const n = Math.max(2, Math.round(L / 1.1)); for (let i = 0; i < n; i++) q.fillRect(w * i / n + 3, 5, w / n - 6, H - 9); }; return texs([canvas(w, H, g => d(g, '#5a6b73', '#b9bdbd')), canvas(w, H, g => d(g, '#ffeccb', '#000')), canvas(w, H, g => d(g, '#fff', '#000'))]); }

async function hospital(s, S, sign, H) { // five-storey ward blocks; storeys, bays, colours and sign place follow the hospital's own published picture, sizes are estimates
  const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), u = [(s.b[0] - s.a[0]) / L, (s.b[1] - s.a[1]) / L], n = [-u[1], u[0]], P = (a, t) => [s.a[0] + u[0] * a + n[0] * t, s.a[1] + u[1] * a + n[1] * t], an = Math.atan2(u[1], u[0]), fh = (s.top - s.base) / s.fl, wh = col(0xe9e8e2), gr = col(0x9a9288), ht = s.top - s.base;
  const box = (a0, a1, t0, t1, y0, y1, c) => { const p = P((a0 + a1) / 2, (t0 + t1) / 2); S.box(p[0], y0, y1, p[1], Math.abs(a1 - a0) / 2, Math.abs(t1 - t0) / 2, an, c); };
  for (const [a0, t0, a1, t1, st, m] of s.faces) {
    const l = Math.hypot(a1 - a0, t1 - t0); await sign(s, P(a0, t0), P(a1, t1), s.base, ht, (w, h) => wards(st, m, s.fl, w, h));
    if (st !== 'balcony' && st !== 'piloti') continue; const dp = st === 'balcony' ? 1.15 : .7;
    for (let f = 1; f <= s.fl; f++) { const y = s.base + f * fh; box(a0, a1, t0, t0 + dp, y - .28, y + (f < s.fl ? .12 : .3), wh); if (f < s.fl && !(st === 'piloti' && f === s.fl - 1)) box(a0, a1, t0 + dp - .05, t0 + dp, y + .95, y + 1.02, gr); }
    for (let i = 0; i <= m; i++) { const x = a0 + .25 + (l - .5) * i / m, y0 = Math.min(H(...P(x, t0 + dp)), s.base) - .3; box(x - .25, x + .25, t0 + .1, t0 + dp - .08, y0, st === 'piloti' ? s.top - fh : s.top, wh); }
  }
  for (const [a0, a1, t0, t1, h, c] of s.roof) box(a0, a1, t0, t1, s.top - .5, s.top + h, col(c));
  for (const [a, t, r, y, h] of s.tank) { const c = P(a, t), k = col(0xb9bec0), N = 14, q = (i, R) => [c[0] + Math.cos(i / N * 6.2832) * R, c[1] + Math.sin(i / N * 6.2832) * R], y0 = s.top + y, y1 = y0 + h; for (let i = 0; i < N; i++) { const p = q(i, r), e = q(i + 1, r), m = q(i + .5, 1); S.quad(V(p, y0), V(e, y0), V(e, y1), V(p, y1), [m[0] - c[0], 0, m[1] - c[1]], k); S.quad(V(p, y1), V(e, y1), V(c, y1 + .5), V(c, y1 + .5), [0, 1, 0], k); } }
  const [a0, a1, t] = s.name; await sign(s, P(a0, t + .62), P(a1, t + .62), s.top - .62, 1.35, (w, h) => plate(s, w, h));
}
function wards(st, m, fl, L, h) { // wall texture: colour, lit rooms at night, glass mask
  const k = Math.min(40, 1300 / L), w = Math.round(L * k), HH = Math.round(h * k), F = HH / fl, gls = [], c = canvas(w, HH, g => {
    const r = (x, y, a, b, f) => { g.fillStyle = f; g.fillRect(x, y, a, b); }, win = (x, y, a, b) => { r(x - 2, y - 2, a + 4, b + 4, '#c9cbc8'); r(x, y, a, b, '#39444a'); r(x + a / 2 - 1, y, 2, b, '#aeb3b3'); gls.push([x, y, a, b]); }, white = '#ecebe5', grey = '#8f877c';
    r(0, 0, w, HH, st === 'grey' ? grey : white); const B = w / m;
    for (let f = 0; f < fl; f++) { const y = f * F, last = f === fl - 1; // f = 0 is the top storey
      if (st === 'grey') { if (!last && m > 1) win(w * .3, y + F * .3, w * .16, F * .3); continue; }
      if (st === 'rows') { r(0, y + F - 3, w, 3, '#c4c2ba'); for (let i = 0; i < m; i++) if (!f) { if (i % 5 !== 4) win(B * i + B * .34, y + F * .4, B * .3, F * .3); } else win(B * i + B * .12, y + F * .22, B * .76, F * .6); continue; }
      if (st === 'ribbon') { win(w * .06, y + F * .34, w * .5, F * .36); win(w * .68, y + F * .34, w * .24, F * .36); r(0, y + F - 2, w, 2, '#cfcec7'); continue; }
      if (st === 'piloti' && last) { r(0, y, w, F, '#3c3d3d'); for (let i = 0; i < m; i++) if (i % 2) win(B * i + 8, y + F * .3, B - 16, F * .62); continue; }
      if (st === 'balcony' && last) { r(0, y, w, F, '#a9a296'); for (let i = 0; i < m * 2; i++) win(w * (i + .25) / m / 2, y + F * .3, w / m / 4, F * .4); continue; }
      if (st === 'piloti' && !f) { win(w * .05, y + F * .4, w * .03, F * .25); win(w * .16, y + F * .4, w * .03, F * .25); win(w * .24, y + F * .3, w * .72, F * .5); continue; }
      for (let i = 0; i < m; i++) if (st === 'balcony' && i === 1) r(B * i, y, B, F, white); else { r(B * i, y, B, F, '#6d6961'); win(B * i + B * .08, y + F * .16, B * .84, F * .78); }
    } });
  const lit = canvas(w, HH, g => { g.fillStyle = '#000'; g.fillRect(0, 0, w, HH); gls.forEach(([x, y, a, b], i) => { if ((i * 7 + 3) % 5 < 3) { g.fillStyle = i % 4 ? '#e8ecdf' : '#ffe2b0'; g.fillRect(x, y, a, b); } }); }), mask = canvas(w, HH, g => { g.fillStyle = '#000'; g.fillRect(0, 0, w, HH); g.fillStyle = '#fff'; for (const q of gls) g.fillRect(...q); });
  return texs([c, lit, mask]);
}

function pump(p, S, H, town) { // filling station canopy with two islands
  const l = Math.hypot(...p.n), n = [p.n[0] / l, p.n[1] / l], u = [-n[1], n[0]], q = (a, b) => [p.c[0] + u[0] * a + n[0] * b, p.c[1] + u[1] * a + n[1] * b], y = H(...p.c), an = Math.atan2(u[1], u[0]), c = col(p.color), wh = col(0xe9eae8), w = p.w / 2, d = p.d / 2;
  slab(S, q(-w, -d), q(w, -d), q(w, d), q(-w, d), y + 5.3, .8, wh); slab(S, q(-w - .03, -d - .03), q(w + .03, -d - .03), q(w + .03, d + .03), q(-w - .03, d + .03), y + 5, .3, c);
  for (const s of [-1, 1]) { const o = q(s * w * .5, 0); S.box(o[0], y - .3, y + 4.6, o[1], .2, .2, an, wh); S.box(o[0], y - .2, y + .16, o[1], .55, d * .62, an, col(0xaaa79f)); for (const e of [-1.2, 1.2]) { const r = q(s * w * .5, e); S.box(r[0], y + .1, y + 1.75, r[1], .28, .42, an, e < 0 ? c : wh); town.edge(q(s * w * .5 - .5, e - .5), q(s * w * .5 + .5, e + .5), y, y + 1.7); } }
}
function substation(Y, S, H, town) { // fence, gantries, transformers
  const [a, b, c, d] = Y.poly, P = (u, v) => [0, 1].map(k => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v), an = Math.atan2(b[1] - a[1], b[0] - a[0]), y = Math.max(...Y.poly.map(p => H(...p))), st = col(0xa9adae), gr = col(0x8d9494), po = col(0x7a4632), dk = col(0x5d6262); S.quad(...Y.poly.map(p => V(p, y + .06)), [0, 1, 0], col(0x8f8c84));
  Y.poly.forEach((p, i) => { const e = Y.poly[(i + 1) % 4], L = Math.hypot(e[0] - p[0], e[1] - p[1]), m = Math.round(L / 2), t = Math.atan2(e[1] - p[1], e[0] - p[0]); for (let q = 0; q < m; q++) { const x = p[0] + (e[0] - p[0]) * q / m, z = p[1] + (e[1] - p[1]) * q / m; S.box(x, H(x, z) - .4, y + 2.1, z, .04, .04, 0, st); } for (const h of [.25, .7, 1.15, 1.6, 2.05]) S.box((p[0] + e[0]) / 2, y + h, y + h + .035, (p[1] + e[1]) / 2, L / 2, .02, t, st); town.edge(p, e, y - 2, y + 2.1); });
  for (const v of [.12, .36]) { for (const u of [.08, .36, .64, .92]) { const p = P(u, v); S.box(p[0], y, y + 8.6, p[1], .13, .13, an, st); } const m = P(.5, v); S.box(m[0], y + 8.3, y + 8.6, m[1], 9.8, .12, an, st); S.box(m[0], y + 6.2, y + 6.4, m[1], 9.8, .08, an, st); for (let q = 0; q < 9; q++) { const p = P(.12 + q * .095, v); S.box(p[0], y + 7.4, y + 8.3, p[1], .07, .07, 0, po); } }
  for (const v of [.6, .84]) for (const u of [.16, .39, .62, .85]) { const p = P(u, v); S.box(p[0], y + .15, y + 2.5, p[1], 1.25, .85, an, gr); S.box(p[0], y, y + .2, p[1], 1.6, 1.2, an, st); for (const e of [-1.45, 1.45]) S.box(p[0] + Math.cos(an) * e, y + .5, y + 2.2, p[1] + Math.sin(an) * e, .12, .7, an, dk); for (const e of [-.7, 0, .7]) S.box(p[0] + Math.cos(an) * e, y + 2.5, y + 3.35, p[1] + Math.sin(an) * e, .08, .08, 0, po); }
}

function hall(h, i, S, W, K, H, town) { // raised timber hall under a curved hip-and-gable roof; shrines get a torii, lanterns and an offering box
  const [cx, cz] = h.c, n = h.n, u = [-n[1], n[0]], q = (a, b) => [cx + u[0] * a + n[0] * b, cz + u[1] * a + n[1] * b], an = Math.atan2(u[1], u[0]), temple = h.k === 't', tiny = h.w < 4, w = h.w / 2 * .84, d = h.d / 2 * .84, g = [[-w, -d], [w, -d], [w, d], [-w, d], [0, 0]].map(p => H(...q(...p))), lo = Math.min(...g) - .5, base = Math.max(...g) + .05, fl = base + (tiny ? .45 : .75), ht = tiny ? 1.7 : temple ? 3.6 : 2.9, top = fl + ht;
  const wood = col(h.inari ? 0xa8412a : temple ? 0x5b4330 : 0x6b4e36), wall = col(0xe2dccd), stone = col(0x8f8c84), dark = col(0x2c231c), B = (G, a, b, y0, y1, hw, hd, k) => { const p = q(a, b); G.box(p[0], y0, y1, p[1], hw, hd, an, k); };
  B(S, 0, 0, lo, base + .12, w + 1, d + 1, stone); B(W, 0, 0, fl - .18, fl, w + .75, d + .75, wood.map(v => v * .9)); for (const a of [-1, 1]) for (const b of [-1, 1]) B(W, a * (w + .6), b * (d + .6), base, fl, .1, .1, wood);
  B(S, 0, 0, fl, top, w - .08, d - .08, wall); const m = Math.max(tiny ? 1 : 2, Math.round(w / .95)), md = Math.max(1, Math.round(d / 1)); // posts, rails, lattice doors
  for (let a = 0; a <= m; a++) for (const b of [-1, 1]) B(W, -w + 2 * w * a / m, b * d, fl - .1, top, .11, .11, wood); for (let b = 1; b < md; b++) for (const a of [-1, 1]) B(W, a * w, -d + 2 * d * b / md, fl, top, .1, .1, wood); for (const y of [fl + .08, fl + ht * .62, top - .14]) { for (const b of [-1, 1]) B(W, 0, b * d, y, y + .16, w, .07, wood); for (const a of [-1, 1]) B(W, a * w, 0, y, y + .16, .07, d, wood); }
  for (let a = 0; a < m; a++) { const x = -w + 2 * w * (a + .5) / m, hw = w / m - .13; B(W, x, d - .02, fl + .24, fl + ht * .62, hw, .04, dark); for (let e = -2; e <= 2; e++) B(W, x + e * hw / 2.6, d + .03, fl + .24, fl + ht * .62, .025, .03, wood); for (let y = 1; y < 5; y++) B(W, x, d + .03, fl + .24 + (ht * .62 - .24) * y / 5, fl + .27 + (ht * .62 - .24) * y / 5, hw, .025, wood); }
  // roof: concave slopes, long eaves with lifted corners, gable set in above the hips
  const ov = tiny ? .7 : temple ? 1.9 : 1.5, W0 = w + ov, D0 = d + ov, rise = (tiny ? .55 : .62) * D0, rk = h.k === 's' && i % 3 ? col(0x6f8f7d) : col(0x5f6468), N = 6, hip = Math.min(D0 * .55, W0 * .5), prof = t => rise * (t * .62 + t * t * .38), lift = (t, e) => (1 - t) ** 2 * e * e * (tiny ? .12 : .34), wd = t => t < .52 ? W0 - hip * t / .52 : W0 - hip, y0 = top - .3;
  const pt = (sx, t, e) => V(q(sx * wd(t) * e, D0 * (1 - t)), y0 + prof(t) + lift(t, e)), pb = (sx, t, e) => V(q(sx * wd(t) * e, -D0 * (1 - t)), y0 + prof(t) + lift(t, e)), E = [0, .55, .85, 1];
  for (let a = 0; a < N; a++) { const t0 = a / N, t1 = (a + 1) / N, sl = (prof(t1) - prof(t0)) / (D0 / N), l = 1 / Math.hypot(1, sl); for (const s of [-1, 1]) for (let e = 0; e < 3; e++) for (const [f, b] of [[pt, 1], [pb, -1]]) { const x = [E[e] * wd(t0), E[e + 1] * wd(t0), E[e + 1] * wd(t1), E[e] * wd(t1)].map(v => s * v / 2.4), v = D0 * 1.2 / 2.4; K.quad(f(s, t0, E[e]), f(s, t0, E[e + 1]), f(s, t1, E[e + 1]), f(s, t1, E[e]), [n[0] * b * sl * l, l, n[1] * b * sl * l], rk, [x[0], t0 * v, x[1], t0 * v, x[2], t1 * v, x[3], t1 * v]); } }
  const tg = .52; for (const s of [-1, 1]) { for (let a = 0; a < 3; a++) { const t0 = tg * a / 3, t1 = tg * (a + 1) / 3, sl = (prof(t1) - prof(t0)) / ((wd(t0) - wd(t1)) || 1), l = 1 / Math.hypot(1, sl); for (let e = 0; e < 6; e++) { const F = (t, k) => V(q(s * wd(t), D0 * (1 - t) * (k / 3 - 1)), y0 + prof(t) + lift(t, 1) * (k / 3 - 1) ** 2), z = (t, k) => D0 * (1 - t) * (k / 3 - 1) / 2.4; K.quad(F(t0, e), F(t0, e + 1), F(t1, e + 1), F(t1, e), [u[0] * s * sl * l, l, u[1] * s * sl * l], rk, [z(t0, e), t0 * 2, z(t0, e + 1), t0 * 2, z(t1, e + 1), t1 * 2, z(t1, e), t1 * 2]); } }
    const gx = s * (wd(1) - .35), yb = y0 + prof(tg), hb = D0 * (1 - tg); W.quad(V(q(gx, -hb), yb - .1), V(q(gx, hb), yb - .1), V(q(gx, 0), y0 + rise), V(q(gx, 0), y0 + rise - .001), [u[0] * s, 0, u[1] * s], wall.map(v => v * .8)); B(W, gx + s * .05, 0, yb, y0 + rise - .1, .05, .1, wood); }
  const fas = rk.map(v => v * .5); for (const b of [-1, 1]) for (const s of [-1, 1]) for (let e = 0; e < 3; e++) { const f = b > 0 ? pt : pb, A = f(s, 0, E[e]), C = f(s, 0, E[e + 1]); W.quad([A[0], A[1] - .17, A[2]], [C[0], C[1] - .17, C[2]], C, A, [n[0] * b, 0, n[1] * b], fas); } for (const s of [-1, 1]) for (let e = 0; e < 6; e++) { const F = k => V(q(s * W0, D0 * (k / 3 - 1)), y0 + lift(0, 1) * (k / 3 - 1) ** 2), A = F(e), C = F(e + 1); W.quad([A[0], A[1] - .17, A[2]], [C[0], C[1] - .17, C[2]], C, A, [u[0] * s, 0, u[1] * s], fas); }
  slab(W, q(-W0 + .2, -D0 + .2), q(W0 - .2, -D0 + .2), q(W0 - .2, D0 - .2), q(-W0 + .2, D0 - .2), y0 + .03, .06, wood.map(v => v * .75)); const rh = tiny ? .16 : .34; B(S, 0, 0, y0 + rise - .08, y0 + rise + rh, W0 - hip + .12, tiny ? .1 : .19, rk.map(v => v * .72)); for (const s of [-1, 1]) B(S, s * (W0 - hip + .1), 0, y0 + rise - .1, y0 + rise + rh * 2, .1, tiny ? .14 : .28, rk.map(v => v * .6));
  if (!temple && !tiny) for (let a = -1; a <= 1; a++) B(W, a * (W0 - hip) * .6, 0, y0 + rise + rh, y0 + rise + rh + .22, .13, .75, wood); // billets on the ridge
  // steps, offering box, rope
  const sn = tiny ? 2 : 4; for (let a = 0; a < sn; a++) B(S, 0, d + .75 + .32 * (sn - a), lo, base + (fl - base) * (a + 1) / (sn + 1), tiny ? .7 : 1.5, .17, stone); if (!tiny) B(W, 0, d + .45, fl, fl + .6, .7, .28, wood.map(v => v * .8)); if (!temple) { B(W, 0, d + .16, top - .5, top - .3, Math.min(w * .8, 2), .09, col(0xc9b27a)); for (const a of [-.6, 0, .6]) B(W, a * Math.min(w * .8, 2), d + .16, top - .95, top - .5, .09, .02, col(0xf2f0e8)); }
  const C = [q(-w - 1, -d - 1), q(w + 1, -d - 1), q(w + 1, d + 1), q(-w - 1, d + 1)]; C.forEach((p, k) => town.edge(p, C[(k + 1) % 4], lo, top));
  const lantern = (x, z, s) => { const y = H(x, z); S.box(x, y - .2, y + .25 * s, z, .3 * s, .3 * s, an, stone); S.box(x, y, y + 1.15 * s, z, .11 * s, .11 * s, an, stone); S.box(x, y + 1.15 * s, y + 1.55 * s, z, .21 * s, .21 * s, an, stone); S.box(x, y + 1.55 * s, y + 1.72 * s, z, .36 * s, .36 * s, an, stone); S.box(x, y + 1.72 * s, y + 1.9 * s, z, .12 * s, .12 * s, an, stone); };
  if (!tiny) for (const a of [-1, 1]) { const p = q(a * (temple ? 3 : 2.5), d + 4); lantern(p[0], p[1], 1); }
  if (h.torii) { const [x, z] = h.torii, big = tiny ? .72 : 1, y = Math.min(H(x + u[0] * 1.8, z + u[1] * 1.8), H(x - u[0] * 1.8, z - u[1] * 1.8)), k = h.inari ? col(0xc23a1e) : col(0x9a978f), T = (a, y0, y1, hw, hd, c = k) => S.box(x + u[0] * a, y0, y1, z + u[1] * a, hw, hd, an, c); for (const a of [-1.7, 1.7]) { T(a * big, y - .4, y + 3.6 * big, .15 * big, .15 * big); T(a * big, y - .3, y + .3, .22 * big, .22 * big, h.inari ? dark : k); const p = [x + u[0] * a * big, z + u[1] * a * big]; town.edge([p[0] - .2, p[1] - .2], [p[0] + .2, p[1] + .2], y, y + 3); } T(0, y + 2.75 * big, y + 3 * big, 2.05 * big, .09 * big); T(0, y + 3.6 * big, y + 3.82 * big, 2.35 * big, .16 * big); T(0, y + 3.82 * big, y + 3.98 * big, 2.6 * big, .21 * big, h.inari ? dark : k); T(0, y + 3 * big, y + 3.6 * big, .12 * big, .06 * big); }
}
