// Büyüyen haritanın yeni yapıları: Çamlıca Kulesi, stadyum, kara surları, iki deniz feneri ve harita sınırı korkuluğu
import * as THREE from 'three';
import * as M from './map.js';
import { mtx, Batch } from './geom.js';

const lathe = (pts, n) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);

export function buildNewlands(root, world, mats, quality) {
  const low = quality === 'low', L = M.landmarks, blink = [];
  const bt = new Batch(), glass = new Batch(), glow = new Batch();
  const white = new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.45, metalness: 0.15 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x9fb6c4, roughness: 0.3, emissive: 0xffd9a0, emissiveIntensity: 0 });
  world.updaters.push(() => { const k = (world.nightAmt || 0) * 1.3; if (glowMat.emissiveIntensity !== k) glowMat.emissiveIntensity = k; });

  if (L.tvTower) { // incelen beton gövde, iki seyir katı, anten
    const { x, z } = L.tvTower, n = low ? 16 : 28;
    bt.add(white, lathe([[9, 0], [8.6, 4], [6.2, 14], [4.6, 40], [4.2, 84], [7.4, 92], [9.4, 100], [9.0, 104], [5.2, 107], [4.0, 110], [3.8, 122], [6.4, 128], [7.6, 134], [6.8, 137], [2.6, 141], [1.5, 146]], n), mtx(x, 0, z));
    for (const [r, y, h] of [[9.55, 98, 3], [9.55, 102, 1.6], [7.7, 132, 2.6]]) glow.add(glowMat, new THREE.CylinderGeometry(r, r, h, n, 1, true), mtx(x, y, z));
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; bt.add(mats.steel, new THREE.BoxGeometry(0.5, 84, 0.5), mtx(x + Math.sin(a) * 4.7, 42, z + Math.cos(a) * 4.7, a)); }
    bt.add(mats.red, new THREE.CylinderGeometry(0.5, 1.1, 14, 10), mtx(x, 153, z)); bt.add(white, new THREE.CylinderGeometry(0.28, 0.5, 14, 8), mtx(x, 167, z));
    bt.add(mats.concrete, new THREE.CylinderGeometry(14, 14.6, 0.5, 32), mtx(x, 0.2, z));
    blink.push([x, 174.5, z], [x + 9.8, 105, z], [x - 9.8, 105, z]);
  }
  if (L.stadium) { // dışa açılan kolonlu tribün, halka çatı, dört ışık kulesi
    const { x, z } = L.stadium, n = low ? 28 : 48;
    bt.add(mats.concrete, lathe([[31, 0], [31, 5], [32.6, 5.2], [33, 14], [31.5, 14.4], [15, 3], [15, 0.4], [0.01, 0.4]], n), mtx(x, 0, z));
    bt.add(white, lathe([[34.6, 17.2], [34.9, 18], [19.5, 20.6], [19.5, 20.1], [34.6, 17.2]], n), mtx(x, 0, z));
    glow.add(glowMat, new THREE.CylinderGeometry(31.25, 31.25, 2.6, n, 1, true), mtx(x, 2.6, z));
    for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; bt.add(k % 6 ? white : mats.red, new THREE.BoxGeometry(0.45, 17.4, 1.7), mtx(x + Math.sin(a) * 33.6, 8.7, z + Math.cos(a) * 33.6, a)); }
    bt.add(mats.concrete, new THREE.CylinderGeometry(37, 37.4, 0.3, n), mtx(x, 0.05, z));
    for (let k = 0; k < 4; k++) { const a = (k + 0.5) / 4 * Math.PI * 2, px = x + Math.sin(a) * 31, pz = z + Math.cos(a) * 31; bt.add(mats.pole, new THREE.CylinderGeometry(0.35, 0.6, 22, 8), mtx(px, 28, pz)); glow.add(glowMat, new THREE.BoxGeometry(6, 3.4, 0.5), mtx(px, 39.5, pz, a)); }
  }
  // Kara surları: taş ve tuğla hatıllı duvar, mazgallar, kare burçlar
  for (const w of L.walls || []) {
    const len = w.z1 - w.z0, zc = (w.z0 + w.z1) / 2;
    bt.add(mats.stone, new THREE.BoxGeometry(3.6, 8.6, len), mtx(w.x, 4.3, zc));
    for (const y of [2.4, 4.9, 7.2]) bt.add(mats.brick, new THREE.BoxGeometry(3.7, 0.45, len), mtx(w.x, y, zc));
    for (let z = w.z0 + 1; z < w.z1 - 0.5; z += 2.2) for (const s of [-1, 1]) bt.add(mats.stone, new THREE.BoxGeometry(0.6, 1.1, 1.2), mtx(w.x + s * 1.5, 9.1, z));
    for (const z of w.tw) {
      bt.add(mats.stone, new THREE.BoxGeometry(8, 13, 8), mtx(w.x, 6.5, z));
      for (const y of [3, 6.4, 9.8]) bt.add(mats.brick, new THREE.BoxGeometry(8.12, 0.55, 8.12), mtx(w.x, y, z));
      for (let k = -1; k <= 1; k++) for (const s of [-1, 1]) { bt.add(mats.stone, new THREE.BoxGeometry(1.3, 1.2, 0.7), mtx(w.x + k * 3.2, 13.6, z + s * 3.6)); bt.add(mats.stone, new THREE.BoxGeometry(0.7, 1.2, 1.3), mtx(w.x + s * 3.6, 13.6, z + k * 2.1)); }
      for (const s of [-1, 1]) bt.add(mats.black, new THREE.BoxGeometry(0.5, 1.7, 0.1), mtx(w.x + s * 4.05, 8.2, z, Math.PI / 2));
    }
  }
  // Rumeli ve Anadolu Feneri
  const beams = [];
  for (const f of L.lighthouses || []) {
    bt.add(white, new THREE.CylinderGeometry(1.35, 2.2, 15, 16), mtx(f.x, 7.5, f.z)); bt.add(mats.red, new THREE.CylinderGeometry(1.62, 1.78, 2.6, 16), mtx(f.x, 8.6, f.z));
    bt.add(mats.concrete, new THREE.CylinderGeometry(2.1, 1.5, 0.6, 16), mtx(f.x, 15.2, f.z)); glow.add(glowMat, new THREE.CylinderGeometry(0.95, 0.95, 1.9, 12), mtx(f.x, 16.4, f.z)); bt.add(mats.red, new THREE.ConeGeometry(1.35, 1.4, 14), mtx(f.x, 18, f.z));
    const g = new THREE.ConeGeometry(5, 90, 14, 1, true); g.translate(0, -45, 0); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffe9b8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    m.position.set(f.x, 16.4, f.z); m.visible = false; root.add(m); beams.push(m);
  }
  world.updaters.push((dt, t) => beams.forEach((m, i) => { m.visible = (world.nightAmt || 0) > 0.3; m.rotation.y = t * 0.7 + i * 2; m.material.opacity = 0.07 * (world.nightAmt || 0); }));
  // Harita sınırı: çift dalgalı çelik korkuluk
  const E = M.W - 6.2, seg = [];
  const land = (x, z) => !M.isWaterXZ(x, z);
  for (let q = -E; q < E - 1; q += 4) { for (const x of [-E, E]) if (land(x, q + 2)) seg.push([x, q + 2, 0]); for (const z of [-E, E]) if (land(q + 2, z)) seg.push([q + 2, z, Math.PI / 2]); }
  const rail = new THREE.BoxGeometry(0.09, 0.34, 4.02); rail.translate(0, 0.62, 0);
  const post = new THREE.BoxGeometry(0.12, 0.8, 0.12); post.translate(0, 0.4, 0);
  for (const g of [rail, post]) { const im = new THREE.InstancedMesh(g, mats.steel, seg.length); seg.forEach(([x, z, a], i) => im.setMatrixAt(i, mtx(x, 0, z, a))); im.receiveShadow = true; root.add(im); }
  bt.build(root, { cast: !low }); glass.build(root); glow.build(root, { cast: false });
  // uçak ikaz ışıkları
  if (blink.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(blink.flat(), 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xff2418, size: 5, sizeAttenuation: false, transparent: true, fog: false, toneMapped: false })); root.add(p);
    world.updaters.push((dt, t) => { p.material.opacity = Math.sin(t * 3) > 0 ? 0.3 + 0.7 * (world.nightAmt || 0) : 0.05; });
  }
}
