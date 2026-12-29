// Loads the prepared town data. All coordinates are metres: x = east, z = south, y = elevation (T.P.).
export const HALF = 2048, N = 2049;
const FILES = { 'terrain.png': 5.8e6, 'ortho.jpg': 3.5e6, 'roads.json': 6.4e5, 'buildings.json': 5.3e5, 'props.json': 1e5, 'mid_h.png': 1.1e5, 'far_h.png': 1.2e5, 'mid.jpg': 3e5, 'far.jpg': 3.5e5 };

// Four overlapping 4 km squares in one shared frame (metres from the centre of the castle-town square).
export const AREAS = { town: { name: '竹田', dir: '', x: 0, z: 0 }, tamarai: { name: '玉来', dir: 'tamarai/', x: -2300, z: 2900 }, naka: { name: '馬背野・恵良原', dir: 'naka/', x: -6000, z: 3900 }, ogi: { name: '荻', dir: 'ogi/', x: -9700, z: 4700 } };
export function areaAt(gx, gz, not, margin = 60) { // the square in which this point lies deepest
  let best = null, bm = margin; for (const id in AREAS) { if (id === not) continue; const a = AREAS[id], m = HALF - Math.max(Math.abs(gx - a.x), Math.abs(gz - a.z)); if (m > bm) { bm = m; best = id; } } return best;
}

// every point belongs to exactly one square (the one whose centre is nearest, measured along the axes). gap > 0: local point (x, z) belongs to `id`; about twice the distance to the border line
const off = (a, x, z) => Math.max(Math.abs(x - a.x), Math.abs(z - a.z));
export function gap(id, x, z) { const a = AREAS[id], X = x + a.x, Z = z + a.z, m = off(a, X, Z); let g = 1e9; for (const k in AREAS) if (k !== id) g = Math.min(g, off(AREAS[k], X, Z) - m); return g; }
export function beside(id, x, z) { // the neighbouring square whose border is closest, and how far away that border is
  const a = AREAS[id], X = x + a.x, Z = z + a.z, m = off(a, X, Z); let b = null, d = 1e9; for (const k in AREAS) if (k !== id) { const e = (off(AREAS[k], X, Z) - m) / 2; if (e < d) { d = e; b = k; } } return { id: b, d };
}

let shopsJ; // the strip is shared by the squares it lies in
export async function loadAll(id, onProgress, tick) {
  const total = Object.values(FILES).reduce((a, b) => a + b), got = {};
  const get = async f => {
    const r = await fetch('data/' + AREAS[id].dir + f);
    if (!r.ok) throw new Error(f + ' (' + r.status + ')');
    const rd = r.body.getReader(), parts = []; let n = 0;
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      parts.push(value); n += value.length; got[f] = Math.min(n, FILES[f]);
      onProgress(Object.values(got).reduce((a, b) => a + b, 0) / total);
    }
    got[f] = FILES[f]; onProgress(Object.values(got).reduce((a, b) => a + b, 0) / total);
    return new Blob(parts);
  };
  const names = Object.keys(FILES), blobs = await Promise.all(names.map(get)), B = Object.fromEntries(names.map((n, i) => [n, blobs[i]]));
  const [roads, buildings, props] = await Promise.all(['roads.json', 'buildings.json', 'props.json'].map(async f => { const s = await B[f].text(), w = tick(); if (w) await w; return JSON.parse(s); }));
  const [t, mh, fh] = await Promise.all(['terrain.png', 'mid_h.png', 'far_h.png'].map(f => png(B[f], tick)));
  const H = new Float32Array(N * N), F = new Uint8Array(N * N);
  for (let i = 0, p = 0; i < N * N; i++, p += 3) { if (!(i & 32767)) { const w = tick(); if (w) await w; } H[i] = 200 + (t.d[p] * 256 + t.d[p + 1]) / 100; F[i] = t.d[p + 2]; }
  const grid = g => { const h = new Float32Array(g.w * g.h); for (let i = 0, p = 0; i < h.length; i++, p += 3) h[i] = (g.d[p] * 256 + g.d[p + 1]) / 10; return h; };
  const shops = await (shopsJ ||= fetch('data/shops.json').then(r => { if (!r.ok) throw new Error('shops.json (' + r.status + ')'); return r.json(); }).catch(e => { shopsJ = null; throw e; }));
  return { shops, H, F, midH: grid(mh), farH: grid(fh), roads, buildings, props, ortho: B['ortho.jpg'], mid: B['mid.jpg'], far: B['far.jpg'] };
}

// Minimal 8-bit RGB PNG reader. A canvas may alter pixel values (colour management, anti-fingerprinting);
// these pixels are elevations, so they must come through bit-exact.
async function png(blob, tick) {
  const b = new Uint8Array(await blob.arrayBuffer()), v = new DataView(b.buffer); let p = 8, w, h; const idat = [];
  while (p < b.length) {
    const n = v.getUint32(p), t = String.fromCharCode(...b.subarray(p + 4, p + 8));
    if (t === 'IHDR') { w = v.getUint32(p + 8); h = v.getUint32(p + 12); }
    if (t === 'IDAT') idat.push(b.subarray(p + 8, p + 8 + n));
    p += 12 + n;
  }
  const raw = new Uint8Array(await new Response(new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const s = w * 3, d = new Uint8Array(s * h);
  for (let y = 0, q = 0; y < h; y++) {
    if (!(y & 15)) { const e = tick(); if (e) await e; } const f = raw[q++], o = y * s, u = o - s;
    for (let x = 0; x < s; x++) {
      const a = x > 2 ? d[o + x - 3] : 0, up = y ? d[u + x] : 0, c = x > 2 && y ? d[u + x - 3] : 0; let r = 0;
      if (f === 1) r = a; else if (f === 2) r = up; else if (f === 3) r = (a + up) >> 1;
      else if (f === 4) { const e = a + up - c, pa = Math.abs(e - a), pb = Math.abs(e - up), pc = Math.abs(e - c); r = pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      d[o + x] = raw[q++] + r;
    }
  }
  return { w, h, d };
}
