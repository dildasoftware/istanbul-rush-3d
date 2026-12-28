// Görsel efektler: lastik izleri, duman/kıvılcım parçacıkları, nitro alevi
import * as THREE from 'three';
import * as T from './textures.js';

// Lastik izi dokusu: kenarı yumuşak, uzunlamasına diş kanalları ve taşa sürtünme beneği
function treadTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'), im = g.createImageData(64, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {
    const u = x / 63, e = Math.min(1, Math.min(u, 1 - u) * 9), rib = 0.62 + 0.38 * Math.min(1, Math.abs(Math.sin(u * Math.PI * 4)) * 2.2), n = Math.random();
    const i = (y * 64 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = 255 * e * rib * (n > 0.86 ? 0.45 : 0.8 + n * 0.2);
  }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

export class Skidmarks {
  constructor(scene, max = 3000) {
    this.max = max; this.n = 0; this.head = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 4 * 3);
    this.col = new Float32Array(max * 4 * 4);
    const idx = new Uint32Array(max * 6);
    for (let i = 0; i < max; i++) { const v = i * 4; idx.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6); }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    this.uv = new Float32Array(max * 4 * 2); g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: treadTexture(), vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.last = new Map();
  }
  // id: tekerlek kimliği, (x,z) konum, (dx,dz) yön, a: yoğunluk 0..1
  add(id, x, z, dx, dz, a, w = 0.26) {
    const prev = this.last.get(id);
    if (a < 0.08) { this.last.delete(id); return; }
    if (!prev) { this.last.set(id, { x, z, a, v: 0 }); return; }
    const L = Math.hypot(x - prev.x, z - prev.z);
    if (L < 0.35) return;
    if (L > 9) { this.last.set(id, { x, z, a, v: 0 }); return; }
    const nx = -(z - prev.z) / L * w / 2, nz = (x - prev.x) / L * w / 2;
    const i = this.head; this.head = (this.head + 1) % this.max; this.n = Math.min(this.n + 1, this.max);
    const y = 0.06;
    this.pos.set([prev.x - nx, y, prev.z - nz, prev.x + nx, y, prev.z + nz, x + nx, y, z + nz, x - nx, y, z - nz], i * 12);
    const c = 0.022, v1 = prev.v + L * 1.6, fade = prev.v === 0 ? 0 : prev.a; // iz yumuşak başlar
    this.uv.set([0, prev.v, 1, prev.v, 1, v1, 0, v1], i * 8); this.mesh.geometry.attributes.uv.needsUpdate = true;
    this.col.set([c, c, c, fade * 0.72, c, c, c, fade * 0.72, c, c, c, a * 0.72, c, c, c, a * 0.72], i * 16);
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.color.needsUpdate = true;
    this.last.set(id, { x, z, a, v: v1 });
  }
  clear() { this.pos.fill(0); this.col.fill(0); this.mesh.geometry.attributes.position.needsUpdate = true; this.last.clear(); }
}

// Boyutu ve rengi değişen nokta parçacıkları (duman, kıvılcım, su sıçraması)
export class Particles {
  constructor(scene, max = 500) {
    this.max = max; this.i = 0;
    const g = new THREE.BufferGeometry();
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max).fill(1);
    this.size = new Float32Array(max); this.grow = new Float32Array(max);
    this.col = new Float32Array(max * 4);
    this.kind = new Uint8Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 4));
    const tex = T.makeSmoke();
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, scale: { value: 600 } },
      vertexShader: `attribute float size; attribute vec4 pcolor; varying vec4 vC;
        uniform float scale;
        void main(){ vC = pcolor; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = min(size * scale / -mv.z, scale * 0.9); vC.a *= smoothstep(0.8, 3.5, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec4 vC;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC.rgb, vC.a * t.a * 3.0); if(gl_FragColor.a < 0.01) discard; }`,
      transparent: true, depthWrite: false,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life, size, grow, r, g, b, a, kind = 0) {
    const i = this.i; this.i = (this.i + 1) % this.max;
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3);
    this.life[i] = life; this.maxLife[i] = life; this.size[i] = size; this.grow[i] = grow;
    this.col.set([r, g, b, a], i * 4); this.kind[i] = kind;
    this.baseA = this.baseA || new Float32Array(this.max); this.baseA[i] = a;
  }
  update(dt, viewportH) {
    this.mat.uniforms.scale.value = viewportH * 0.55;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.col[i * 4 + 3] = 0; continue; }
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.maxLife[i]);
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      if (this.kind[i] === 1) { this.v[i * 3 + 1] -= 9.8 * dt; if (this.p[i * 3 + 1] < 0.05) { this.p[i * 3 + 1] = 0.05; this.v[i * 3 + 1] *= -0.3; } }
      else { this.v[i * 3] *= 1 - dt * 1.5; this.v[i * 3 + 2] *= 1 - dt * 1.5; }
      this.size[i] += this.grow[i] * dt;
      this.col[i * 4 + 3] = this.baseA[i] * k * (this.kind[i] === 1 ? 1 : Math.min(1, (1 - k) * 6));
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.size.needsUpdate = true; g.attributes.pcolor.needsUpdate = true;
  }
}

// Egzoz nitro alevi
export function makeFlame() {
  const g = new THREE.ConeGeometry(0.07, 0.6, 10, 1, true);
  g.rotateX(-Math.PI / 2); g.translate(0, 0, -0.3);
  const inner = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const outer = new THREE.MeshBasicMaterial({ color: 0x3a6dff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const grp = new THREE.Group();
  const a = new THREE.Mesh(g, inner), b = new THREE.Mesh(g, outer);
  b.scale.set(1.6, 1.6, 1.4);
  grp.add(a, b);
  return grp;
}
