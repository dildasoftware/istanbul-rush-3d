// Ortak geometri yardımcıları
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------- yardımcılar ----------------
const _q = new THREE.Quaternion(), _e = new THREE.Euler();
export function mtx(x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(sx, sy, sz));
}

// Birçok küçük geometriyi malzemeye göre birleştirir (az çizim çağrısı = yüksek FPS)
export class Batch {
  constructor() { this.parts = new Map(); }
  add(mat, geo, matrix) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (matrix) g.applyMatrix4(matrix);
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(g);
    return this;
  }
  build(parent, { cast = true, receive = true } = {}) {
    const meshes = [];
    for (const [mat, geos] of this.parts) {
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = cast; mesh.receiveShadow = receive;
      parent.add(mesh); meshes.push(mesh);
    }
    return meshes;
  }
}

// Ham dizilerden geometri kurucu (yollar, binalar)
// Durağan şehir örgüleri için sıkı köşe verisi: normal ve renk 32 bit yerine 8 bit (köşe başına 44 yerine 20-28 bayt)
export function compact(g, keepUV = true) {
  const pack = (name, A, k) => {
    const a = g.attributes[name]; if (!a || a.itemSize !== 3 || !(a.array instanceof Float32Array)) return;
    const src = a.array, n = a.count, out = new A(n * 4);
    for (let q = 0; q < src.length; q++) if (src[q] > 1.0001) return; // 1'den parlak renk varsa olduğu gibi kalsın
    for (let q = 0; q < n; q++) for (let c = 0; c < 3; c++) out[q * 4 + c] = Math.round(src[q * 3 + c] * k);
    g.setAttribute(name, new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(out, 4), 3, 0, true));
  };
  pack('normal', Int8Array, 127); pack('color', Uint8Array, 255);
  if (!keepUV) g.deleteAttribute('uv');
  return g;
}
const grow = (a, need) => { if (a.length >= need) return a; const b = new a.constructor(Math.max(need, a.length * 2)); b.set(a); return b; };
export class GB { // büyüyen tipli diziler: yükleme sırasında bellek tepe noktasını düşürür
  constructor() { this.nv = 0; this.ni = 0; this.p = new Float32Array(96); this.n = new Float32Array(96); this.u = new Float32Array(64); this.c = new Float32Array(96); this.i = new Uint32Array(96); }
  v(x, y, z, nx, ny, nz, u, v, r = 1, g = 1, b = 1) {
    const k = this.nv++, q = k * 3;
    if (q + 3 > this.p.length) { this.p = grow(this.p, q + 3); this.n = grow(this.n, q + 3); this.c = grow(this.c, q + 3); this.u = grow(this.u, k * 2 + 2); }
    this.p[q] = x; this.p[q + 1] = y; this.p[q + 2] = z; this.n[q] = nx; this.n[q + 1] = ny; this.n[q + 2] = nz;
    this.c[q] = r; this.c[q + 1] = g; this.c[q + 2] = b; this.u[k * 2] = u; this.u[k * 2 + 1] = v;
    return k;
  }
  ix(a, b, c) { const k = this.ni; if (k + 3 > this.i.length) this.i = grow(this.i, k + 3); this.i[k] = a; this.i[k + 1] = b; this.i[k + 2] = c; this.ni += 3; }
  // a,b,c,d dörtgeni; beklenen normal yönüne göre sarma sırasını ayarla
  quad(a, b, c, d, nx, ny, nz) {
    const P = this.p;
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az;
    const wx = P[c * 3] - ax, wy = P[c * 3 + 1] - ay, wz = P[c * 3 + 2] - az;
    const cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx;
    if (cx * nx + cy * ny + cz * nz >= 0) { this.ix(a, b, c); this.ix(a, c, d); }
    else { this.ix(a, c, b); this.ix(a, d, c); }
  }
  tri(a, b, c, nx, ny, nz) {
    const P = this.p;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const wx = P[c * 3] - P[a * 3], wy = P[c * 3 + 1] - P[a * 3 + 1], wz = P[c * 3 + 2] - P[a * 3 + 2];
    const cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx;
    if (cx * nx + cy * ny + cz * nz >= 0) this.ix(a, b, c); else this.ix(a, c, b);
  }
  get empty() { return this.ni === 0; }
  build(colors = true) {
    const g = new THREE.BufferGeometry();
    const B = (a, n, k) => new THREE.BufferAttribute(a.slice(0, n * k), k), n = this.nv;
    g.setAttribute('position', B(this.p, n, 3)); g.setAttribute('normal', B(this.n, n, 3)); g.setAttribute('uv', B(this.u, n, 2));
    if (colors) g.setAttribute('color', B(this.c, n, 3));
    g.setIndex(new THREE.BufferAttribute(n < 65536 ? Uint16Array.from(this.i.subarray(0, this.ni)) : this.i.slice(0, this.ni), 1));
    g.computeBoundingSphere();
this.p = this.n = this.c = this.u = this.i = null; // geçici diziler bellekte kalmasın
    return g;
  }
}

