import * as THREE from 'three';
import { loadAll, areaAt, AREAS, HALF, gap, beside } from './data.js';
import { pace, tick, Queue, photo } from './stream.js';
import { localShops, lotAtlas, buildShops, inside, paved } from './shops.js';
import { localPlaces, placeNames, buildPlaces } from './places.js';
import { Terrain } from './terrain.js';
import { Roads } from './roads.js';
import { Town, detailTexture, canvas } from './town.js';
import { Car, carModel } from './car.js';
import { COURSE } from './course.js';
import { loadLook, makeSky, SkyLight, Finish, U } from './look.js';

const $ = i => document.getElementById(i), clamp = (v, a, b) => v < a ? a : v > b ? b : v, touch = matchMedia('(pointer:coarse)').matches, mobile = touch || Math.min(innerWidth, innerHeight) < 500, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('taketa.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('taketa.' + k, JSON.stringify(v)); } catch { } } };
// name, note, x, z (shared frame), preferred heading (x east, z south)
const STARTS = [
  ['竹田駅から南部小学校へ', '道案内つき、国道57号で約3.6km', -462, 28, -.57, .82, 6, COURSE],
  ['玉来から荻へ', '県道135号で、荻まで約9km', -2140, 2310, 0, 1, 4],
  ['玉来の大型店通り', 'ベスト電器・しまむら・ホームワイド', -1655, 1600, -1, .4, 2],
  ['国道57号の店めぐり', 'シグナルからコスモスまで約3km', -3372, 2117, 1, -.16, 2],
  ['玉来駅前', '玉来の町と豊肥本線', -1740, 2512, 0, -1, 4],
  ['荻の町', '台地の町並みを南へ', -9390, 5060, .1, 1, 4],
  ['豊後竹田駅前', '竹田橋を渡って城下町へ', -262, -10, .7, .7],
  ['城下町', '但馬屋老舗のそば、細い町並み', -97, 526, .3, -1],
  ['岡城跡の入口', '城の西側、ふもとの道', 729, 554, -1, .2],
  ['竹田IC', '国道57号・中九州横断道路', 60, -780, .2, -1]];
// az/el sun direction, sun colour and strength, haze colour and density, exposure, sun position in the sky photograph
const TIMES = {
  朝: { az: 98, el: 14, sun: [1, .70, .42], si: 3.6, fog: [.50, .47, .43], dens: 5.2e-5, gnd: [.10, .095, .07], ex: 1.02, gain: 1.0, u: .6073, glare: .05, night: 0 },
  昼: { az: 205, el: 47.9, sun: [1, .955, .87], si: 4.3, fog: [.40, .47, .57], dens: 3.4e-5, gnd: [.17, .17, .11], ex: 1.02, gain: .88, u: .5951, glare: .035, night: 0 },
  夕: { az: 262, el: 9, sun: [1, .52, .22], si: 3.6, fog: [.62, .50, .38], dens: 5.2e-5, gnd: [.09, .075, .055], ex: 1.05, gain: .95, u: .6, glare: .06, night: .45 },
  夜: { az: 140, el: 42, sun: [.62, .74, 1], si: .085, fog: [.012, .016, .027], dens: 7e-5, gnd: [.006, .007, .009], ex: 3.0, gain: 1, u: .6, glare: .09, night: 1 } };

let S = { fine: store.get('fine', !mobile), view: store.get('view', touch ? 2 : 0), time: store.get('time', '昼'), sound: store.get('sound', true), labels: store.get('labels', true) }, started = false, renderer, scene, camera, terrain, roads, town, car, model, sun, lamp, sky, skies, skyLight, finish, D, elapsed = 0, detail, area = 'town', busy = false, mapMode = 'near', overview, mapImg, light, inTun = 0;
if (!TIMES[S.time]) S.time = '昼';
const hot = window.claude?.hot; hot?.snapshot(() => started ? { x: car.x + AREAS[area].x, y: car.y, z: car.z + AREAS[area].z, th: car.th, area, S } : {}); const boot = d => init(d || {}).catch(e => { console.error(e); $('load').innerHTML = ''; const p = document.createElement('p'); p.textContent = '読み込めませんでした。WebGLに対応したブラウザで、もう一度開いてください。（' + e.message + '）'; $('load').append(p); });
hot?.ready ? hot.ready(boot) : boot(hot?.data);

async function init(saved) {
  Object.assign(S, saved.S || {});
  renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' }); renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2)); renderer.toneMapping = THREE.CustomToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0xffffff, 4e-5); camera = new THREE.PerspectiveCamera(60, 1, .25, 60000); camera.position.set(-160, 330, 60);
  sun = new THREE.DirectionalLight(); sun.castShadow = true; sun.shadow.mapSize.setScalar(mobile ? 1536 : 4096); const sc = sun.shadow.camera; const sr = mobile ? 70 : 115; sc.left = sc.bottom = -sr; sc.right = sc.top = sr; sc.near = 1; sc.far = 420; sun.shadow.bias = -.0004; sun.shadow.normalBias = .05; lamp = new THREE.SpotLight(0xfff1d6, 0, 130, .72, .75, 1.35); sun.layers.enable(5); lamp.layers.enable(5); scene.add(sun, sun.target, lamp, lamp.target); $('msg').textContent = '景色の素材を読み込んでいます'; skies = await loadLook(renderer, mobile, v => { const p = Math.round(v * 100); $('bar').style.width = p + '%'; $('pct').textContent = p + '%'; }); sky = makeSky(skies); scene.add(sky); skyLight = new SkyLight(renderer, sky); finish = new Finish(renderer);
  const fonts = document.fonts.load('700 40px "Zen Maru Gothic"', '&.1ACHIJKLMNOPSTadnors々あいおかげしたちっとどのぱほまむもやよらわんァアイェエォガグコサザシジスセソタチッツトドナネパヒビフブベホボマミムメモヤョヨラリルレロワン・ー一下九伏会伝但便内出分剤力加医口司合和品商器城堂変大天妙子宮察寺局屋山岡岩州市師庁店廣建役後御所扇支月来東森正水油泉法洲消清温満瀬火焼玉田病益県真矢石社神稲竹精総署老肉舎舗花英荷荻菓薬藤行西見設調警豊跡近部郵酒野銀開防阿院雄電馬駅').catch(() => { }); detail = detailTexture(); model = carModel(); scene.add(model.root);
  car = new Car(); setTime(S.time); const w = await build(area = AREAS[saved.area] ? saved.area : 'town', (t, p) => { $('msg').textContent = t; $('bar').style.width = p + '%'; $('pct').textContent = p + '%'; }, Promise.race([fonts, new Promise(r => setTimeout(r, 2500))])); await w.Q.drain(); scene.add(w.group); use(w); open(); $('bar').style.width = $('pct').textContent = '100%'; ui(); resize(); addEventListener('resize', resize);
  const a = AREAS[area]; if (saved.x !== undefined) car.place(saved.x - a.x, saved.z - a.z, saved.y, saved.th); else car.spawn(roads.nearest(-262 - a.x, -10 - a.z), .7, .7);
  terrain.update(car.x, car.z, 999); terrain.update(car.x, car.z, 999); $('load').hidden = true; $('start').hidden = false; if (saved.x !== undefined) begin(); pace.urgent = false; renderer.setAnimationLoop(frame);
  window.__game = { guide, car, camera, renderer, scene, S, setTime, go, begin, draw, finish, setFine, STARTS, travel, border, step: d => { for (let t = 0; t < d; t += 1 / 120) car.step(1 / 120, inp); }, inp, frame, model, get roads() { return roads; }, get terrain() { return terrain; }, get town() { return town; }, get area() { return area; }, get busy() { return busy; }, get near() { return near; }, get coming() { return coming; }, get crossed() { return crossed; }, get cur() { return cur; }, pace, gap, beside, stats };
}

// ---- the ground is cut into 4 km squares. The one the car is in and its nearest neighbour are both shown; each point is drawn by exactly one of them,
// so crossing over only changes which square is the origin of the coordinates.
const LOAD = mobile ? 800 : 1300, DROP = mobile ? 1250 : 1900, others = () => near ? [cur, near] : [cur];
async function build(id, say, wait) {
  const a = AREAS[id], Q = new Queue(renderer), group = new THREE.Group(), pt = say; let w_; group.visible = false; const D = await loadAll(id, v => pt('データを読み込んでいます', Math.round(v * 88)), tick); await wait;
  say('地形を組み立てています', 89); const big = renderer.capabilities.maxTextureSize >= 4096 && !mobile, ot = await photo(D.ortho, big ? 4096 : 2048, Q), T = new Terrain(group, id), w = { id, D, group, terrain: T, Q, ot }; if (coming?.id === id) coming.Q = Q; await T.init(D, group, ot, detail, mobile, tick);
  const sb = await createImageBitmap(D.ortho, { resizeWidth: 512, resizeHeight: 512 }), pc = canvas(512, 512, g => g.drawImage(sb, 0, 0)).getContext('2d').getImageData(0, 0, 512, 512).data, tint = (x, z) => { const k = (clamp((z + HALF) / 8 | 0, 0, 511) * 512 + clamp((x + HALF) / 8 | 0, 0, 511)) * 4, f = (v, a) => clamp(.55 + .45 * v / a, .75, 1.22); return [f(pc[k], 84), f(pc[k + 1], 92), f(pc[k + 2], 74)]; }, at = (x, z) => (clamp((z + HALF) / 8 | 0, 0, 511) * 512 + clamp((x + HALF) / 8 | 0, 0, 511)) * 4, green = (x, z) => { const k = at(x, z), m = (pc[k] + pc[k + 1] + pc[k + 2]) / 3 + 4; return clamp((pc[k + 1] - Math.max(pc[k], pc[k + 2])) / m * 7 + .45, 0, 1); }, dry = (x, z) => { const k = at(x, z); return clamp((pc[k] - pc[k + 2]) / (pc[k + 1] + 8) * 1.6, 0, 1); };
  if (w_ = tick()) await w_; say('道路とトンネルを敷いています', 93); const L = localShops(D.shops, a), PL = localPlaces(D.shops, a), P = D.props; if (L) { P.cross.push(...L.cross); P.sig.push(...L.sig); P.poles = P.poles.map(c => c.filter(p => !L.clear.some(e => Math.hypot(p[0] - e[0], p[1] - e[1]) < 6) && !L.lots.some(l => inside(l, p[0], p[1])) && !L.stores.some(s => inside(s.poly, p[0], p[1])))); }
  const R = w.roads = new Roads(id); await R.init(D, group, T, detail, tick); say('町並みを建てています', 95);
  const skip = L && (b => { let x = 0, z = 0, n = (b.length - 6) / 2; for (let i = 6; i < b.length; i += 2) { x += b[i] / 10 / n; z += b[i + 1] / 10 / n; } return L.stores.some(s => inside(s.poly, x, z)) || PL.places.some(p => p.clear && p.clear.some(c => Math.hypot(c[0] - x, c[1] - z) < 1.6)) || PL.holy.some(h => h.clear && Math.hypot(h.clear[0] - x, h.clear[1] - z) < (h.cr || 1.6)); }), C = w.town = new Town(id);
  await C.init(D, group, T, { mobile, tint, skip, green, dry, roads: R }, tick);
  if (L) {
    const mine = { sites: L.sites.filter(s => [0, 2].some(i => [1, 3].some(j => gap(id, s.rect[i], s.rect[j]) > -10))) }, mx = renderer.capabilities.maxTextureSize; if (mine.sites.length) { const A = await (mobile || mx < 8192 ? lotAtlas(mine, 7, 4096, 4096, Q, tick) : lotAtlas(mine, 13, 8192, 4096, Q, tick)); T.uni.uLot.value = A.t; T.uni.uLotR.value = A.R4; T.uni.uLotA.value = A.A4; }
    const mid = s => [0, 1].map(k => s.poly.reduce((a, p) => a + p[k], 0) / s.poly.length); P.places = P.places.filter(p => !L.stores.some(s => s.text && s.text === p[0] && Math.hypot(mid(s)[0] - p[1], mid(s)[1] - p[2]) < 60)); for (const s of L.stores) if (s.text) P.places.push([s.text, ...mid(s)]); C.paved = (x, z) => paved(L, x, z); const nm = placeNames(PL); P.places = P.places.filter(p => !nm.some(q => Math.hypot(q[1] - p[1], q[2] - p[2]) < 130 && (q[0] === p[0] || q[0].slice(0, 3) === p[0].slice(0, 3)))); P.places.push(...nm); await buildShops(L, group, T, R, C, mobile, tick); await buildPlaces(PL, group, T, C, mobile, tick);
  }
  w.map = await drawMap(D, R, tick); D.ortho = D.mid = D.far = null; dress(w); say('準備ができました', 97); return w;
}
// ready a finished square for the first frame it appears in: shaders, buffers and the ground and trees around the car
const wcam = new THREE.PerspectiveCamera(), wrt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); wcam.layers.set(5);
const onSide = f => { const rt = renderer.getRenderTarget(); renderer.setRenderTarget(S.fine ? wrt : rt); try { f(); } finally { renderer.setRenderTarget(rt); } };
function warm(list, g) { // draw into a corner pixel so that the buffers reach the GPU
  if (busy && !S.fine) return; // the picture on screen must not be touched while it stands still
  const fc = list.map(m => { const v = [m.frustumCulled, m.visible]; m.frustumCulled = false; m.visible = true; m.layers.enable(5); return v; }), sh = renderer.shadowMap.autoUpdate, vis = g.visible, vp = renderer.getViewport(new THREE.Vector4()), sc = renderer.getScissor(new THREE.Vector4()), st = renderer.getScissorTest(); renderer.shadowMap.autoUpdate = false; g.visible = true;
  onSide(() => { if (!S.fine) { renderer.setViewport(0, 0, 1, 1); renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(true); } renderer.render(scene, wcam); if (!S.fine) { renderer.setViewport(vp); renderer.setScissor(sc); renderer.setScissorTest(st); } });
  renderer.shadowMap.autoUpdate = sh; g.visible = vis; list.forEach((m, i) => { m.layers.disable(5); [m.frustumCulled, m.visible] = fc[i]; });
}
async function ready(w) {
  const l = () => { const a = AREAS[area], b = AREAS[w.id]; return [car.x + a.x - b.x, car.z + a.z - b.z]; }; let e;
  await w.town.prime(...l(), tick); if (!pace.urgent) { do { if (e = tick()) await e; else await new Promise(r => requestAnimationFrame(r)); } while (w.terrain.update(...l(), 1) && !pace.urgent); }
  if (!pace.urgent) {
    const mats = new Map(), pr = [], all = []; w.group.traverse(o => { if (o.material) { all.push(o); if (!mats.has(o.material)) mats.set(o.material, o); } }); for (const m of mats.values()) w.Q.add(() => onSide(() => pr.push(renderer.compileAsync(m, camera, scene)))); await w.Q.drain(); if (!pace.urgent) await Promise.all(pr);
    if (!pace.urgent) { let b = [], n = 0; const go = b => w.Q.add(() => warm(b, w.group)); for (const m of all) { b.push(m); n += (m.geometry.attributes.position?.count || 0) * 40; if (n > 1.5e6 || b.length > 24) { go(b); b = []; n = 0; } } if (b.length) go(b); }
  }
  await w.Q.drain();
}
async function scrap(w) { // free a square that is far behind
  scene.remove(w.group); const T = new Set([w.ot, w.terrain.uni.uWat.value, w.terrain.uni.uLot.value]), all = []; w.group.traverse(o => all.push(o)); let e; for (const o of all) { if (e = tick()) await e; o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { if (m.userData.keep) continue; for (const k of ['map', 'emissiveMap']) if (m[k]) T.add(m[k]); m.userData.tex?.forEach(t => T.add(t)); m.dispose(); } o.customDepthMaterial?.dispose(); if (o.isInstancedMesh) o.dispose(); } for (const t of T) if (t && !t.userData.keep) t.dispose(); w.map.width = w.map.height = 0;
}
const mod = v => ((v % 1000) + 1000) % 1000;
function place() { const a = AREAS[area]; U.uOrg.value.set(mod(a.x), mod(a.z)); for (const w of others()) { const b = AREAS[w.id], x = b.x - a.x, z = b.z - a.z; w.group.position.set(x, 0, z); w.terrain.uni.uPos.value.set(x, z); w.town.uPos.value.set(x, 0, z); w.terrain.back.forEach(m => m.visible = w === cur); w.group.visible = true; } }
function use(w) { cur = w; ({ D, terrain, roads, town } = w); area = w.id; mapImg = w.map; Object.assign(car, { T: terrain, R: roads, W: town }); place(); }
const open = () => { const ids = others().map(w => w.id); for (const w of others()) w.terrain.cut(ids); };
function cross() { // the car has driven over the border: move the origin, keep everything else
  const a = AREAS[area], w = near, b = AREAS[w.id], dx = a.x - b.x, dz = a.z - b.z; near = cur; car.x += dx; car.z += dz; for (const v of [camera.position, cp, ct]) { v.x += dx; v.z += dz; } use(w); crossed++;
}
let cur, near = null, coming = null, retry = 0, crossed = 0;
function fetchNear(id, say = () => { }) { // resolves when the square is shown
  if (coming) return coming.id === id ? coming.p : coming.p.catch(() => { }).then(() => near?.id === id ? 0 : fetchNear(id, say)); const old = near; if (old) { near = null; open(); scrap(old); }
  const c = coming = { id, say }; c.p = (async () => { const w = await build(id, (...a) => c.say(...a)); scene.add(w.group); await ready(w); near = w; w.group.visible = true; open(); place(); })().finally(() => { coming = null; }); c.p.catch(() => { }); return c.p;
}
async function wait(id, text) { // behind the loading panel
  if (near?.id === id) return; busy = true; pace.urgent = true; $('swap').hidden = false; const say = (t, p) => { $('swmsg').textContent = text; $('swbar').style.width = p + '%'; }; say('', 0); if (coming) coming.say = say; try { await fetchNear(id, say); } finally { busy = false; pace.urgent = false; $('swap').hidden = true; last = performance.now(); }
}
// move to a road near a point given in the shared frame
async function travel(gx, gz, hx, hz, keep, ok = r => r.c < 8 && r.k === 0) {
  if (busy) return false; const id = gap(area, gx - AREAS[area].x, gz - AREAS[area].z) >= 0 ? area : beside(area, gx - AREAS[area].x, gz - AREAS[area].z).id; let n;
  try { if (id !== area) { await wait(id, AREAS[id].name + 'へ'); const [x, z] = [gx - AREAS[id].x, gz - AREAS[id].z]; n = near.roads.nearest(x, z, 300, ok); if (n) { const w = near; near = cur; use(w); } } else n = roads.nearest(gx - AREAS[id].x, gz - AREAS[id].z, 300, ok);
    if (!n) { note('近くに道路がありません'); return false; } car.spawn(n, hx, hz); const b = beside(area, car.x, car.z); if (b.d < 500) await wait(b.id, 'まわりの景色を用意しています').catch(e => console.error(e)); } catch (e) { console.error(e); note('地図を読み込めませんでした'); return false; }
  camInit = true; for (let i = 0; i < 2; i++) for (const w of others()) w.terrain.update(car.x + AREAS[area].x - AREAS[w.id].x, car.z + AREAS[area].z - AREAS[w.id].z, 400); last = performance.now(); return true;
}
function border() { // called while driving
  const g = gap(area, car.x, car.z), t = performance.now(); pace.near = 1e9;
  if (g < -10) { const id = beside(area, car.x, car.z).id; if (near?.id === id) return cross(); if (t > retry) { retry = t + 15000; wait(id, AREAS[id].name + 'へ').then(() => { retry = 0; }).catch(e => { console.error(e); car.u = 0; note('この先の地図を読み込めませんでした'); }); } return; }
  const b = beside(area, car.x, car.z); if (coming) { pace.near = b.d; if (car.edge) note('ここから先はまだ作っていません'); return; } if (near && near.id !== b.id) { const n = AREAS[near.id], a = AREAS[area], d = (Math.max(Math.abs(car.x + a.x - n.x), Math.abs(car.z + a.z - n.z)) - Math.max(Math.abs(car.x), Math.abs(car.z))) / 2; if (d > DROP || b.d < LOAD && b.d + 150 < d) { const o = near; near = null; open(); scrap(o); } } else if (near && b.d > DROP) { const o = near; near = null; open(); scrap(o); }
  if (!near && b.d < LOAD && t > retry) fetchNear(b.id).catch(e => { console.error(e); retry = performance.now() + 20000; }); if (car.edge) note('ここから先はまだ作っていません');
}

function setTime(k) {
  S.time = k; store.set('time', k); const t = TIMES[k], u = sky.material.uniforms, ra = Math.PI / 180, C = v => new THREE.Color(...v); light = new THREE.Vector3(Math.sin(t.az * ra) * Math.cos(t.el * ra), Math.sin(t.el * ra), -Math.cos(t.az * ra) * Math.cos(t.el * ra)); sun.color.copy(C(t.sun)); sun.intensity = t.si; scene.fog.color.copy(C(t.fog)); scene.fog.density = t.dens; renderer.toneMappingExposure = t.ex; U.uSunD.value.copy(light); U.uSunC.value.copy(C(t.sun)).multiplyScalar(t.si / Math.PI);
  if (skies[k]) u.sky.value = skies[k]; u.off.value = t.u - Math.atan2(light.z, light.x) / (Math.PI * 2); u.gain.value = t.gain; u.night.value = t.night === 1 ? 1 : 0; u.gnd.value.copy(C(t.gnd)); u.hor.value.copy(C(t.fog)); u.sunC.value.copy(C(t.sun)); u.sunD.value.copy(light); skyLight.bake(scene); scene.environmentIntensity = 1;
  others().forEach(w => w && dress(w)); model.lights = t.night > .3 ? 1 : 0; $('b-time').querySelector('b').textContent = k;
}
function dress({ roads, town }) { // light that belongs to one square
  const k = S.time, t = TIMES[k], C = v => new THREE.Color(...v), dim = { 朝: .8, 昼: 1.15, 夕: .55, 夜: .03 }[k]; roads.porMat.color.copy(C(t.sun)).multiplyScalar(dim); roads.tunMat.color.setScalar(.8 / t.ex); roads.uni.uTun.value.setRGB(1.0, .88, .68).multiplyScalar(.8 / t.ex); for (const m of town.lit) m.emissiveIntensity = t.night * (m.userData.shop ? .5 : .32); town.glow.visible = t.night > .3; town.pool.visible = t.night > .3; town.pool.material.color.setRGB(.030, .034, .038).multiplyScalar(k === '夜' ? 1 : .8); town.glow.material.opacity = t.night * (k === '夜' ? .5 : .8);
}

// ---- controls
const key = {}, inp = { gas: 0, brake: 0, steer: 0, hand: false, analog: false }, tc = { gas: 0, brake: 0, steer: 0, on: false }, look = { x: 0, y: 0, d: false, t: 0 };
addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey || !car) return; if (!$('map').hidden) { if (e.code === 'Escape' || e.code === 'KeyM') { e.preventDefault(); toggleMap(); } return; } if (!started) return; const k = e.code; key[k] = true; if (/^(Arrow|Space)/.test(k)) e.preventDefault(); if (e.repeat) return; ({ KeyC: nextView, KeyT: nextTime, KeyM: toggleMap, KeyR: rescue, KeyN: toggleSound, KeyL: () => { S.labels = !S.labels; store.set('labels', S.labels); $('lab').checked = S.labels; } })[k]?.(); });
addEventListener('keyup', e => { key[e.code] = false; }); addEventListener('blur', () => { for (const k in key) key[k] = false; });
function read() {
  const K = (...a) => a.some(k => key[k]) ? 1 : 0; inp.gas = Math.max(K('ArrowUp', 'KeyW'), tc.gas); inp.brake = Math.max(K('ArrowDown', 'KeyS'), tc.brake); inp.hand = !!key.Space; inp.steer = K('ArrowRight', 'KeyD') - K('ArrowLeft', 'KeyA'); inp.analog = false; if (tc.on) { inp.steer = tc.steer; inp.analog = true; }
  for (const p of navigator.getGamepads?.() || []) if (p && p.connected && p.axes.length) { const a = Math.abs(p.axes[0]) > .08 ? p.axes[0] : 0, g = p.buttons[7]?.value || 0, b = p.buttons[6]?.value || 0; if (a || g || b) { if (a) { inp.steer = Math.sign(a) * a * a; inp.analog = true; } inp.gas = Math.max(inp.gas, g); inp.brake = Math.max(inp.brake, b); inp.hand ||= p.buttons[0]?.pressed; } break; }
}
const VIEWS = ['運転席', 'ボンネット', '後ろから', '上空'];
function nextView() { S.view = (S.view + 1) % 4; store.set('view', S.view); $('b-view').querySelector('b').textContent = VIEWS[S.view]; camInit = true; }
function nextTime() { const k = Object.keys(TIMES); setTime(k[(k.indexOf(S.time) + 1) % k.length]); }
function rescue() { const n = roads.nearest(car.x, car.z, 400); if (n) { car.spawn(n, Math.cos(car.th), Math.sin(car.th)); camInit = true; note('道路に戻しました'); } }
const go = i => { const [, , x, z, hx, hz, c = 7, w] = STARTS[i]; guide.set(w); return travel(x, z, hx, hz, false, r => r.c <= c && r.k === 0); };
function begin() { started = true; $('start').hidden = true; $('hud').hidden = false; document.body.classList.toggle('touch', touch); audio(); camInit = true; $('gl').focus(); if (!touch) note('↑ アクセル　↓ ブレーキ・バック　← → ハンドル　C 視点', 7000); }
// route guidance along a prepared course
const guide = { c: null, i: 0, set(c) { this.c = c || null; this.i = 0; $('guide').hidden = !c; },
  tick() { const c = this.c; if (!c) return; const P = c.p, x = car.x + AREAS[area].x, z = car.z + AREAS[area].z, D = i => Math.hypot(P[i][0] - x, P[i][1] - z), best = (a, b) => { let k = a; for (let i = a; i < b; i++) if (D(i) < D(k)) k = i; return k; };
    let k = best(Math.max(0, this.i - 6), Math.min(P.length, this.i + 30)); if (D(k) > 45) k = best(0, P.length); this.i = k; const s = P[k][2], left = P[P.length - 1][2] - s, far = D(k); if (far > 400) { note('コースから離れたので道案内を終わります', 4000); return this.set(null); } if (left < 22 && far < 25) { note(c.goal + 'に着きました', 6000); return this.set(null); }
    const t = c.turns.find(q => q[0] > s + 4), m = t ? t[0] - s : left, R = m < 100 ? Math.max(10, Math.round(m / 10) * 10) + 'm' : m < 1000 ? Math.round(m / 50) * 50 + 'm' : (m / 1000).toFixed(1) + 'km'; $('gturn').textContent = far > 60 ? 'コースから外れています' : t ? `${R}先を${t[1]}` : `${R}先が${c.goal}`; $('gleft').textContent = `${far > 60 ? '地図の青い線へ' : t?.[2] ? t[2] + 'へ' : c.goal + 'まで'}　残り ${(left / 1000).toFixed(1)}km`; },
  line(g, f, w) { if (!this.c) return; g.save(); g.lineCap = g.lineJoin = 'round'; g.setLineDash([]); for (const [c, k] of [['#ffffff', 1.6], ['#1763e6', 1]]) { g.strokeStyle = c; g.lineWidth = w * k; g.beginPath(); for (const p of this.c.p) g.lineTo(...f(p)); g.stroke(); } g.restore(); } };
let nt; function note(t, ms = 2200) { const e = $('note'); e.textContent = t; e.classList.add('on'); clearTimeout(nt); nt = setTimeout(() => e.classList.remove('on'), ms); }

function ui() {
  $('fine').checked = S.fine; $('fine').onchange = e => { finish.ao = true; setFine(e.target.checked, true); }; $('list').innerHTML = STARTS.map((s, i) => `<button id="s${i}" data-i="${i}"><b>${s[0]}</b><span>${s[1]}</span></button>`).join(''); $('list').onclick = e => { const b = e.target.closest('button'); if (b && !busy) go(+b.dataset.i).then(k => k && begin()); };
  $('b-view').querySelector('b').textContent = VIEWS[S.view]; $('b-view').onclick = nextView; $('b-time').onclick = nextTime; $('b-map').onclick = toggleMap; $('mini').onclick = toggleMap; $('b-back').onclick = rescue; $('b-snd').onclick = toggleSound; $('b-snd').querySelector('b').textContent = S.sound ? '入' : '切'; $('close').onclick = toggleMap; $('lab').checked = S.labels; $('lab').onchange = e => { S.labels = e.target.checked; store.set('labels', S.labels); };
  document.querySelectorAll('#hud button').forEach(b => b.addEventListener('pointerup', () => b.blur()));
  const ped = (id, k) => { const e = $(id), f = v => ev => { ev.preventDefault(); tc[k] = v; e.classList.toggle('on', !!v); }; e.addEventListener('pointerdown', ev => { e.setPointerCapture(ev.pointerId); f(1)(ev); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(n, f(0)); }; ped('gas', 'gas'); ped('brk', 'brake');
  const w = $('wheel'), knob = $('knob'); let x0 = 0; const mv = e => { const m = w.clientWidth * .36, d = clamp((e.clientX - x0) / m, -1, 1); tc.steer = Math.sign(d) * Math.abs(d) ** 1.4; knob.style.transform = `translateX(${d * m}px) rotate(${d * 80}deg)`; }; w.addEventListener('pointerdown', e => { e.preventDefault(); w.setPointerCapture(e.pointerId); const r = w.getBoundingClientRect(); x0 = clamp(e.clientX, r.left + r.width * .3, r.right - r.width * .3); tc.on = true; mv(e); }); w.addEventListener('pointermove', e => tc.on && mv(e)); for (const n of ['pointerup', 'pointercancel']) w.addEventListener(n, () => { tc.on = false; tc.steer = 0; knob.style.transform = ''; });
  const g = $('gl'); let px, py; g.addEventListener('pointerdown', e => { look.d = true; px = e.clientX; py = e.clientY; }); addEventListener('pointermove', e => { if (!look.d) return; look.x = clamp(look.x + (e.clientX - px) * .005, -3, 3); look.y = clamp(look.y + (e.clientY - py) * .004, -.6, .8); px = e.clientX; py = e.clientY; look.t = elapsed; }); addEventListener('pointerup', () => { look.d = false; look.t = elapsed; });
  $('big').onclick = e => { const r = $('big').getBoundingClientRect(), a = AREAS[area], u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height, x = mapMode === 'near' ? u * 4096 - HALF + a.x : OV.x + u * OV.w, z = mapMode === 'near' ? v * 4096 - HALF + a.z : OV.z + v * OV.h; if (!areaAt(x, z, '', 0)) return note('そこはまだ作っていません'); toggleMap(); guide.i = 0; travel(x, z, Math.cos(car.th), Math.sin(car.th), false, q => q.c < 9 && q.k === 0); };
  $('t-near').onclick = () => showMap('near'); $('t-all').onclick = () => showMap('all');
}

// ---- maps
async function drawMap(D, roads, tick) {
  let w; const g = canvas(2048, 2048, () => { }).getContext('2d'), c = g.canvas; {
    g.fillStyle = '#dfe3d2'; g.fillRect(0, 0, 2048, 2048); const F = D.F, H = D.H; for (let y = 0; y < 2048; y += 64) { if (w = tick()) await w; const id = g.createImageData(2048, 64); for (let j = y; j < y + 64; j++) for (let i = 0; i < 2048; i++) { const q = j * 2049 + i, k = ((j - y) * 2048 + i) * 4, f = F[q], s = clamp((H[q + 1] - H[q] + H[q + 2049] - H[q]) * 9, -34, 34), c = f & 2 ? [122, 172, 206] : f & 4 ? [176, 200, 158] : [230, 229, 214]; id.data[k] = c[0] - s; id.data[k + 1] = c[1] - s; id.data[k + 2] = c[2] - s; id.data[k + 3] = 255; } g.putImageData(id, 0, y); }
    g.fillStyle = '#b9afa4'; for (const b of D.buildings) { if (w = tick()) await w; g.beginPath(); for (let i = 6; i < b.length; i += 2) g.lineTo(b[i] / 20 + 1024, b[i + 1] / 20 + 1024); g.fill(); } g.lineCap = g.lineJoin = 'round';
    const ln = (r, w, c, d) => { g.strokeStyle = c; g.lineWidth = w; g.setLineDash(d || []); g.beginPath(); for (let i = 0; i < r.m; i++) g.lineTo(r.x[i] / 2 + 1024, r.z[i] / 2 + 1024); g.stroke(); }, sty = c => c < 2 ? ['#3d7a4e', 5] : c === 2 ? ['#e0662f', 5.5] : c < 5 ? ['#efb13c', 4.6] : c === 5 ? ['#f6dc7c', 4] : ['#ffffff', 3];
    for (const r of roads.R) if (r.c !== 10) { if (w = tick()) await w; ln(r, sty(r.c)[1] + 1.6, '#7d776c', r.k === 2 ? [5, 5] : 0); } for (let k = 9; k >= 0; k--) for (const r of roads.R) if (r.c === k) { if (w = tick()) await w; ln(r, sty(k)[1], sty(k)[0]); if (r.k === 2) ln(r, sty(k)[1], 'rgba(110,105,120,.55)'); } for (const r of roads.R) if (r.c === 10) { ln(r, 3, '#44474c'); ln(r, 1.8, '#fff', [7, 7]); }
  } return c;
}
function mini() {
  const c = $('mini'), s = c.width, g = c.getContext('2d'), k = s / 260; g.save(); g.clearRect(0, 0, s, s); g.beginPath(); g.roundRect(0, 0, s, s, s * .09); g.clip(); g.fillStyle = '#c9ccbf'; g.fillRect(0, 0, s, s); g.translate(s / 2, s * .62); g.rotate(-car.th - Math.PI / 2); g.scale(k * 1, k * 1); for (const w of others().reverse()) { const a = AREAS[area], b = AREAS[w.id]; g.drawImage(w.map, (b.x - a.x - car.x) / 2 - 1024, (b.z - a.z - car.z) / 2 - 1024); } guide.line(g, p => [(p[0] - AREAS[area].x - car.x) / 2, (p[1] - AREAS[area].z - car.z) / 2], 4.5); g.restore(); g.save(); g.translate(s / 2, s * .62); arrow(g, s * .055); g.restore();
  const a = -car.th - Math.PI / 2; g.save(); g.translate(s / 2 + Math.sin(a) * s * .41, s / 2 - Math.cos(a) * s * .41); g.fillStyle = '#17479e'; g.beginPath(); g.arc(0, 0, s * .055, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = `700 ${s * .07}px "Zen Maru Gothic",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('北', 0, s * .004); g.restore();
}
const arrow = (g, r) => { g.fillStyle = '#c8321e'; g.strokeStyle = '#fff'; g.lineWidth = r * .28; g.beginPath(); g.moveTo(0, -r * 1.25); g.lineTo(r, r); g.lineTo(0, r * .5); g.lineTo(-r, r); g.closePath(); g.stroke(); g.fill(); };
const OV = { x: -11748, z: -2048, w: 13796, h: 8796 }, OVP = [['豊後竹田駅', -452, 53], ['岡城跡', 1245, 222], ['竹田IC', 144, -923], ['玉来駅', -1689, 2577], ['馬背野', -5043, 4383], ['恵良原', -6528, 5146], ['豊後荻駅', -9061, 4910], ['荻小学校', -9255, 5410], ['荻神社', -9642, 3749]];
function toggleMap() { const m = $('map'); if (busy) return; m.hidden = !m.hidden; for (const k in key) key[k] = false; if (m.hidden) { $('gl').focus(); return; } showMap(mapMode); $('close').focus(); }
async function showMap(mode) {
  mapMode = mode; const all = mode === 'all', c = $('big'), g = c.getContext('2d'), a = AREAS[area];
  if (all && !overview) { try { overview = await createImageBitmap(await (await fetch('data/overview.jpg')).blob()); } catch { note('全体図を読み込めませんでした'); return showMap('near'); } if (mapMode !== mode) return; }
  $('map').classList.toggle('all', all); $('t-near').setAttribute('aria-pressed', !all); $('t-all').setAttribute('aria-pressed', all); $('t-near').textContent = a.name + '付近';
  c.width = all ? 2300 : 1500; c.height = all ? 1466 : 1500; g.drawImage(all ? overview : mapImg, 0, 0, c.width, c.height);
  const q = c.width / (all ? OV.w : 4096), X0 = all ? OV.x : a.x - HALF, Z0 = all ? OV.z : a.z - HALF, fs = clamp(13 * c.width / (c.clientWidth || 800), 22, 74), used = []; g.font = `700 ${fs}px "Zen Maru Gothic",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [n, x, z] of all ? OVP : D.props.places.map(p => [p[0], p[1] + a.x, p[2] + a.z])) { const X = (x - X0) * q, Y = (z - Z0) * q, w = g.measureText(n).width; if (['但馬屋老舗', '竹田市立歴史資料館', '竹田警察署', '竹田市立図書館', '竹田郵便局', '旧竹田荘'].includes(n)) continue; const L = clamp(X, w / 2 + 14, c.width - w / 2 - 14); if (used.some(u => Math.abs(u[0] - L) < (u[2] + w) / 2 + 20 && Math.abs(u[1] - Y) < fs * 1.5)) continue; used.push([L, Y, w]); g.fillStyle = '#17479e'; g.beginPath(); g.roundRect(L - w / 2 - 9, Y - fs * .7, w + 18, fs * 1.4, 8); g.fill(); g.fillStyle = '#fff'; g.fillText(n, L, Y + 1); }
  guide.line(g, p => [(p[0] - X0) * q, (p[1] - Z0) * q], fs * .32); g.save(); g.translate((car.x + a.x - X0) * q, (car.z + a.z - Z0) * q); g.rotate(car.th + Math.PI / 2); arrow(g, fs * .85); g.restore();
}

// ---- HUD
let lastRoad; function hud() {
  $('kmh').textContent = Math.round(Math.abs(car.u) * 3.6); $('gear').textContent = car.rev ? 'R' : 'D'; $('gear').classList.toggle('r', car.rev); const g = Math.tan(car.gp) * 100; $('grade').textContent = Math.abs(g) < 1.5 ? '平坦' : (g > 0 ? '上り ' : '下り ') + Math.abs(g).toFixed(0) + '%'; $('alt').textContent = '標高 ' + Math.round(car.y) + 'm'; $('odo').textContent = (car.odo / 1000).toFixed(1) + 'km';
  const r = car.on?.r, id = r ? r.n + r.r + r.c + r.k + r.w : 'x'; if (id !== lastRoad) { lastRoad = id; const nat = r && r.c === 2 && r.r, pre = r && (r.c === 3 || r.c === 4) && r.r; $('shield').innerHTML = nat ? `<svg viewBox="0 0 60 54"><path d="M8 3h44c5 0 7 5 5 9L36 48c-3 5-9 5-12 0L3 12C1 8 3 3 8 3z" fill="#1d55b5" stroke="#fff" stroke-width="3"/><text x="30" y="15" font-size="9">国道</text><text x="30" y="31" font-size="${r.r.length > 2 ? 16 : 19}">${+r.r || ''}</text></svg>` : pre ? `<svg viewBox="0 0 60 54"><path d="M17 3h26l14 24-14 24H17L3 27z" fill="#1d55b5" stroke="#fff" stroke-width="3"/><text x="30" y="17" font-size="9">県道</text><text x="30" y="35" font-size="17">${+r.r || ''}</text><text x="30" y="46" font-size="8">大分</text></svg>` : ''; $('shield').hidden = !(nat || pre); $('road').textContent = !r ? (town.paved?.(car.x, car.z) ? '駐車場' : '道路の外') : r.n || (r.c === 10 ? 'JR豊肥本線' : r.c === 9 ? '農道・林道' : r.c === 8 ? '構内・取付道路' : r.c < 7 ? '市道など' : '生活道路'); $('sub').textContent = !r ? 'R で道路に戻る' : (r.k === 2 ? 'トンネル　' : r.k === 1 ? '橋　' : '') + '幅 ' + r.w.toFixed(1) + 'm'; }
  guide.tick(); mini(); if (S.view === 0) { model.gauge(car); if (!model.nav.map) { const t = model.nav.map = new THREE.CanvasTexture($('mini')); t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(.94, .55); t.offset.set(.03, .22); model.nav.needsUpdate = true; } model.nav.map.needsUpdate = true; }
}

// ---- sound
let ac, en; function audio() { if (ac || !S.sound) return; try { ac = new (window.AudioContext || webkitAudioContext)(); const g = ac.createGain(); g.gain.value = 0; const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; const o = [1, 1.5, .5].map((k, i) => { const q = ac.createOscillator(); q.type = i ? 'triangle' : 'sawtooth'; q.frequency.value = 40 * k; const v = ac.createGain(); v.gain.value = [.35, .3, .5][i]; q.connect(v).connect(lp); q.start(); return [q, k]; }); lp.connect(g).connect(ac.destination); const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const n = ac.createBufferSource(); n.buffer = b; n.loop = true; const nf = ac.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 500; nf.Q.value = .5; const ng = ac.createGain(); ng.gain.value = 0; n.connect(nf).connect(ng).connect(ac.destination); n.start(); en = { g, o, lp, ng, nf }; } catch { ac = null; } }
function toggleSound() { S.sound = !S.sound; store.set('sound', S.sound); $('b-snd').querySelector('b').textContent = S.sound ? '入' : '切'; if (S.sound) { audio(); ac?.resume(); } else ac?.suspend(); }
function sound() { if (!en || !S.sound) return; const v = Math.abs(car.u), rpm = 900 + Math.max(v * 82 % 100000 * .55, 0) + car.thr * 1500 * (1 - Math.exp(-v)) + car.thr * 500, f = rpm / 60 * 1.5, t = ac.currentTime; en.o.forEach(([o, k]) => o.frequency.setTargetAtTime(f * k, t, .08)); en.g.gain.setTargetAtTime(.035 + car.thr * .06, t, .08); en.lp.frequency.setTargetAtTime(300 + car.thr * 500 + v * 10, t, .1); en.ng.gain.setTargetAtTime(Math.min(.12, v * .0032) * (car.on ? 1 : 2) + (car.slip > .16 && v > 5 ? .1 : 0), t, .05); en.nf.frequency.setTargetAtTime(car.slip > .16 && v > 5 ? 1300 : 380 + v * 14 + (car.tunnel ? 250 : 0), t, .05); }

// ---- camera and main loop
const stats = { pump: 0 }; let camInit = true, cp = new THREE.Vector3(), ct = new THREE.Vector3(), cth = 0, last = 0, acc = 0, hudT = 0, ft = 16, slow = 0, prevU = 0; const v3 = new THREE.Vector3();
function cam(dt) {
  const v = S.view, c = Math.cos(car.th), s = Math.sin(car.th); if (!look.d && elapsed - look.t > 1.2) { const k = Math.exp(-dt * 3); look.x *= k; look.y *= k; }
  if (!started) { const a = calm ? .8 : elapsed * .035 + .6; camera.fov = 50; camera.position.set(-60 + Math.cos(a) * 330, 395, 330 + Math.sin(a) * 330); camera.lookAt(-60, 235, 330); camera.updateProjectionMatrix(); return; }
  if (v < 2) { model.root.updateMatrixWorld(true); const b = model.root.children[0], sh = Math.min(1, Math.abs(car.u) / 25) * .0035; v ? v3.set(.75, 1.32, 0) : v3.set(-.06, 1.245, .36); v3.y += Math.sin(elapsed * 31) * sh; b.localToWorld(v3); camera.position.copy(v3); const lx = look.x - (v ? 0 : car.st * .35); ct.set(-.06 + 20 * Math.cos(lx) , 1.245 - 20 * (.035 + look.y), .36 - 20 * Math.sin(lx)); if (v) ct.set(.75 + 20 * Math.cos(lx), 1.32 - 20 * (.05 + look.y), -20 * Math.sin(lx)); b.localToWorld(ct); const up = v3.set(0, 1, 0).transformDirection(b.matrixWorld); camera.up.copy(up).lerp(new THREE.Vector3(0, 1, 0), .4).normalize(); camera.lookAt(ct); camera.up.set(0, 1, 0); camera.fov = innerWidth < innerHeight ? 78 : 62; }
  else { const far = v === 3, dist = far ? 26 : 6.4, h = far ? 30 : 2.35; let d = car.th - cth; d = Math.atan2(Math.sin(d), Math.cos(d)); cth = camInit ? car.th : cth + d * (1 - Math.exp(-dt * 4.2)); const a = cth - look.x * 1.2, x = car.x - Math.cos(a) * dist, z = car.z - Math.sin(a) * dist; let y = car.y + h + look.y * dist * .8; const gp = car.gp * dist * .8; if (!far) y -= Math.cos(a - car.th) * gp; if (!car.tunnel && !far) { const q = car.surf(x, z, car.y - gp); y = Math.max(y, q.y + 1); if (!q.r || q.r.k !== 2) y = Math.max(y, Math.min(terrain.height(x, z) + 1, car.y + 6)); } if (car.tunnel) y = Math.min(y, car.y + 2.9); cp.y = camInit ? y : cp.y + (y - cp.y) * (1 - Math.exp(-dt * 9)); camera.position.set(x, cp.y, z); camera.lookAt(car.x + c * (far ? 6 : 2.5), car.y + (far ? 0 : 1.15), car.z + s * (far ? 6 : 2.5)); camera.fov = (innerWidth < innerHeight ? 68 : 54) + Math.min(9, Math.abs(car.u) * .3); }
  camInit = false; camera.updateProjectionMatrix();
}
function draw() { if (S.view === 0 && started && !model.nav.map) hud(); if (S.fine) finish.render(scene, camera, TIMES[S.time].glare, elapsed); else { renderer.setRenderTarget(null); renderer.render(scene, camera); } }
function setFine(v, keep) { S.fine = v; if (keep) store.set('fine', v); $('fine').checked = v; if (!v) finish.free(), finish.w = 0; }
function frame(now, fixed) {
  if (busy) { last = now; return; }
  let dt = fixed || Math.min(.1, (now - last) / 1000 || .016); last = now; elapsed += dt;
  if (started && !busy && $('map').hidden) { read(); acc += dt; while (acc > 1 / 120) { car.step(1 / 120, inp); acc -= 1 / 120; } if (car.hit > 3) { if (en && S.sound) { en.ng.gain.setValueAtTime(Math.min(.5, car.hit * .04), ac.currentTime); } } car.hit = 0; border(); }
  inTun += ((car.tunnel ? 1 : 0) - inTun) * Math.min(1, dt * 6); const T = TIMES[S.time]; car.braking = inp.brake > .1 && !car.rev; model.sync(car, started && S.view === 0, 1 - inTun * .6); model.root.visible = started && !(S.view === 1); cam(dt);
  const f = started ? car : { x: -60, y: 240, z: 330 }; sun.target.position.set(f.x, f.y, f.z); sun.position.copy(light).multiplyScalar(200).add(sun.target.position); sky.position.copy(camera.position); sky.material.uniforms.time.value = U.uT.value = elapsed;
  const c = Math.cos(car.th), s = Math.sin(car.th), on = started && T.night > .3 ? 1 : 0; lamp.intensity = on * 260; lamp.position.set(car.x + c * 1.9, car.y + .85, car.z + s * 1.9); lamp.target.position.set(car.x + c * 20, car.y + Math.tan(car.gp) * 20 - .4, car.z + s * 20);
  for (const w of others()) { v3.copy(camera.position).sub(w.group.position); w.terrain.update(v3.x, v3.z, w === cur ? 3 : 1); w.town.update(v3, elapsed, S.labels); }
  pace.slice = Math.max(5, Math.min(30, ft * .25)) * (pace.near < 250 ? 2.5 : pace.near < 500 ? 1.5 : 1); if (coming?.Q) { const s = performance.now(); coming.Q.pump(pace.slice * .6); stats.pump = Math.max(stats.pump, performance.now() - s); } draw(); if ((hudT += dt) > .08 && started) { hudT = 0; hud(); sound(); }
  if (!fixed) { ft += (dt * 1000 - ft) * .04; if (ft > 30 && (slow += dt) > 2.5) { slow = 0; ft = 20; const p = renderer.getPixelRatio(); if (S.fine && finish.ao) finish.ao = false; else if (S.fine && p <= 1) setFine(false); else if (p > .75) { renderer.setPixelRatio(Math.max(.7, p * .8)); resize(); } else if (sun.castShadow) sun.castShadow = false; } else if (ft < 26) slow = 0; }
}
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
