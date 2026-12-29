// Keeps the drive smooth while the next square is prepared: work is cut into short slices between frames, and GPU uploads are fed a little per frame.
import * as THREE from 'three';
export const pace = { urgent: true, slice: 5, max: 0, n: 0 };
let t0 = performance.now();
const rest = async () => { if (!pace.urgent) { pace.max = Math.max(pace.max, performance.now() - t0); pace.n++; } await new Promise(r => pace.urgent ? setTimeout(r, 0) : requestAnimationFrame(() => setTimeout(r, 0))); t0 = performance.now(); };
// inside a long loop: `const w = tick(); if (w) await w;`
export const tick = () => performance.now() - t0 < (pace.urgent ? 40 : pace.slice) ? null : rest();

const kept = new Map(); // materials and textures shared by every square: built once, never disposed
export const once = (k, f) => { let v = kept.get(k); if (!v) { v = f(); v.userData.keep = true; kept.set(k, v); } return v; };

export class Queue { // GPU work of one square
  constructor(renderer) { this.r = renderer; this.q = []; }
  add(f) { this.q.push(f); }
  pump(ms) { const s = performance.now(); while (this.q.length && performance.now() - s < ms) this.q.shift()(); }
  async drain() { while (this.q.length) { if (pace.urgent) { this.pump(40); await new Promise(r => setTimeout(r, 0)); } else await new Promise(r => requestAnimationFrame(r)); } }
  // a large texture sent in horizontal strips; mipmaps are made with the last one
  strips(t, n, src) {
    t.source.dataReady = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; this.add(() => { this.r.initTexture(t); t.generateMipmaps = false; });
    for (let i = 0; i < n; i++) this.add(() => { if (i === n - 1) t.generateMipmaps = true; const [s, box, y, done] = src(i); this.r.copyTextureToTexture(s, t, box, new THREE.Vector2(0, y)); done?.(); }); return t;
  }
}
export async function photo(blob, size, Q) { // aerial photo
  let b = await createImageBitmap(blob, { imageOrientation: 'flipY' }); if (b.width > size) { const s = await createImageBitmap(b, { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' }); b.close(); b = s; }
  const S = b.width, n = 8, h = S / n, part = await Promise.all(Array.from({ length: n }, (_, i) => createImageBitmap(b, 0, i * h, S, h))); b.close();
  const t = new THREE.DataTexture(null, S, S); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Q.r.capabilities.getMaxAnisotropy(); return Q.strips(t, n, i => [new THREE.Texture(part[i]), null, i * h, () => part[i].close()]);
}
