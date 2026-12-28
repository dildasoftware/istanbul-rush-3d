// Büyüyen haritanın yeni yapıları: Çamlıca Kulesi, stadyum, kara surları, iki deniz feneri ve harita sınırı korkuluğu
import * as THREE from 'three';
import * as M from './map.js';
import * as T from './textures.js';
import { mtx, Batch, GB, compact } from './geom.js';
import { lampLit } from './atmos.js';
import { valueNoise, mulberry32, clamp } from './util.js';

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
  buildWalls(root, world, mats, quality);
  buildLighthouses(root, world, mats, bt, glow, glowMat, white);
  // Orman girişindeki ahşap levhalar
  for (const q of L.forestSigns || []) {
    const t = q.side < 0 ? T.makeWoodSign(['Belgrad', 'Ormanı'], [['Bendler', '1,4 km'], ['Neşet Suyu', '3,2 km'], ['F. R. Atay', '4,5 km'], ['Kömürcü Bendi', '6,2 km']]) : T.makeWoodSign(['Polonezköy'], [['Tabiat Parkı', '1,2 km'], ['Köy Meydanı', '2,6 km'], ['Riva', '9,5 km']]);
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a2c1c, roughness: 0.85 }), m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }), a = q.side < 0 ? Math.PI / 2 : -Math.PI / 2;
    for (const f of [0, Math.PI]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.37), m); p.position.set(q.x + Math.sin(a + f) * 0.07, 1.95, q.z + Math.cos(a + f) * 0.07); p.rotation.y = a + f; root.add(p); }
    for (const s of [-1, 1]) bt.add(wood, new THREE.CylinderGeometry(0.09, 0.1, 3.3, 8), mtx(q.x, 1.6, q.z + s * 0.98)); bt.add(wood, new THREE.BoxGeometry(0.1, 2.5, 2.05), mtx(q.x, 1.95, q.z));
  }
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

// ---------------- KARA SURLARI ----------------
// Gerçek kesit: içte ~12 m iç sur ve ~19 m burçlar, önde alçak dış sur, onun önünde hendeğin yerini alan bostanlar.
function buildWalls(root, world, mats, quality) {
  const low = quality === 'low', phone = matchMedia('(pointer: coarse)').matches, W = M.landmarks.walls || []; if (!W.length) return;
  const tx = T.makeTheodosian(low || phone ? 512 : 1024), K = 6.4;
  const mat = lampLit(new THREE.MeshStandardMaterial({ map: tx.map, normalMap: tx.normalMap, normalScale: new THREE.Vector2(1.5, 1.5), roughness: 0.95, vertexColors: true }), {});
  const mb = T.makeMarble(low ? 256 : 512), marble = lampLit(new THREE.MeshStandardMaterial({ map: mb.map, normalMap: mb.normalMap, roughness: 0.7, vertexColors: true }), {});
  const cap = lampLit(new THREE.MeshStandardMaterial({ color: 0xa8573c, roughness: 0.9 }), {}), soil = new THREE.MeshStandardMaterial({ color: 0x5b4330, roughness: 1 });
  const caps = new Batch();
  // Dikey yüz: a→b, üst kenarı top(t) ile değişir. Dibe doğru koyulaşır
  const face = (gb, ax, az, bx, bz, y0, top, nx, nz, step = 1.1) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / step)); let pv = null;
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y1 = top(x, z), u = (Math.abs(nx) > 0.5 ? z : x) / K, sh = 0.86 + valueNoise(x * 0.3 + 5, z * 0.21) * 0.22, col = [];
      for (const y of [y0, Math.min(y0 + 1.6, y1), y1]) { const s = (y === y0 ? 0.5 : 1) * sh; col.push(gb.v(x, y, z, nx, 0, nz, u, y / K, Math.min(1, s), Math.min(1, s), Math.min(1, s))); }
      if (pv) for (let q = 0; q < 2; q++) gb.quad(pv[q], col[q], col[q + 1], pv[q + 1], nx, 0, nz);
      pv = col;
    }
  };
  const lid = (gb, x0, x1, z0, z1, top, step = 1.1) => { const n = Math.max(1, Math.ceil((z1 - z0) / step)); let pv = null; for (let k = 0; k <= n; k++) { const z = z0 + (z1 - z0) * k / n, a = gb.v(x0, top(x0, z), z, 0, 1, 0, x0 / K, z / K, 0.8, 0.8, 0.8), b = gb.v(x1, top(x1, z), z, 0, 1, 0, x1 / K, z / K, 0.8, 0.8, 0.8); if (pv) gb.quad(pv[0], pv[1], b, a, 0, 1, 0); pv = [a, b]; } };
  const box = (gb, x0, x1, z0, z1, y0, top, st) => { const f = typeof top === 'function' ? top : () => top; face(gb, x0, z0, x0, z1, y0, f, -1, 0, st); face(gb, x1, z0, x1, z1, y0, f, 1, 0, st); face(gb, x0, z0, x1, z0, y0, f, 0, -1, st); face(gb, x0, z1, x1, z1, y0, f, 0, 1, st); lid(gb, x0, x1, z0, z1, f, st); };
  const bush = [], crop = [];
  for (const [wi, w] of W.entries()) {
    const gb = new GB(), rnd = mulberry32(410 + wi), zc = (w.z0 + w.z1) / 2;
    const ruin = (z) => clamp((valueNoise(z / 17 + 31, 4.2) - 0.52) * 3.2, 0, 1); // yer yer yıkık
    const cut = w.gate ? [[w.z0, w.gate - 17], [w.gate + 17, w.z1]] : [[w.z0, w.z1]];
    const top = (x, z) => 10.8 - ruin(z) * (2.4 + valueNoise(z * 0.9, x * 0.7) * 3.4);
    for (const [a, b] of cut) {
      box(gb, w.x - 1.9, w.x + 1.9, a, b, -0.4, top);
      for (let z = a + 0.6; z < b - 1.6; z += 2.5) if (ruin(z + 0.7) < 0.03) box(gb, w.x - 1.9, w.x - 1.15, z, z + 1.45, 10.7, 12.1, 2); // mazgal dişleri
      for (let z = a + 6; z < b - 4; z += 5.2) if (!w.tw.some((q) => Math.abs(q - z) < 6)) caps.add(mats.black, new THREE.BoxGeometry(0.12, 1.1, 0.42), mtx(w.x - 1.92, 6.4, z)); // mazgal delikleri
    }
    for (const z of w.tw) { // burçlar: kimi sağlam, kimi yarı yıkık
      const br = valueNoise(z * 0.37, 9.1) > 0.55 ? 1 : 0, h = br ? 13.5 : 17.2, side = rnd() < 0.5 ? 1 : -1;
      const tf = (x, q) => h - br * (clamp((q - z) * side / 4 + 0.4, 0, 1.4) * 4.2 + valueNoise(x * 0.8, q * 0.8) * 2.2);
      box(gb, w.x - 5.2, w.x + 3.2, z - 4.4, z + 4.4, -0.4, tf, 1);
      if (!br) for (let k = 0; k < 4; k++) { const o = -4.4 + k * 2.45; for (const s of [0, 1]) { box(gb, w.x - 5.2, w.x - 4.5, z + o, z + o + 1.4, h - 0.1, h + 1.3, 2); box(gb, w.x - 5.2 + k * 2.2, w.x - 5.2 + k * 2.2 + 1.3, s ? z + 3.7 : z - 4.4, s ? z + 4.4 : z - 3.7, h - 0.1, h + 1.3, 2); } }
      for (const s of [-1, 1]) caps.add(mats.black, new THREE.BoxGeometry(0.12, 2.0, 1.0), mtx(w.x - 5.22, 9.6, z + s * 1.7)), caps.add(cap, new THREE.TorusGeometry(0.62, 0.14, 5, 10, Math.PI), mtx(w.x - 5.24, 10.55, z + s * 1.7, Math.PI / 2));
    }
    // dış sur ve tuğla başlıkları
    const ox = w.x - 16; box(gb, ox - 0.55, ox + 0.55, w.z0 + 1, w.z1 - 1, -0.3, (x, z) => 2.5 - ruin(z + 40) * 1.1);
    for (let z = w.z0 + 2; z < w.z1 - 3; z += 3.1) if (ruin(z + 41) < 0.2) { box(gb, ox - 0.55, ox + 0.55, z, z + 2.3, 2.4, 3.3, 2.4); const g = new THREE.CylinderGeometry(0.42, 0.72, 0.34, 4, 1); g.rotateY(Math.PI / 4); caps.add(cap, g, mtx(ox, 3.45, z + 1.15, 0, 1.05, 1, 2.35)); }
    if (w.gate) goldenGate(root, world, gb, marble, mats, w, box, face);
    // bostan sıraları (marul, lahana, roka)
    const p = new THREE.Mesh(new THREE.PlaneGeometry(13, w.z1 - w.z0 - 8), soil); p.rotation.x = -Math.PI / 2; p.position.set(w.x - 25.5, 0.03, zc); p.receiveShadow = true; root.add(p); world.lodAt(p, w.x, zc, 320);
    for (let x = w.x - 31; x <= w.x - 19.5; x += 1.15) for (let z = w.z0 + 5; z < w.z1 - 5; z += low ? 1.9 : 1.05) { const bed = Math.floor((z - w.z0) / 9); if (((z - w.z0) % 9) < 0.9) continue; crop.push([x + (rnd() - 0.5) * 0.12, z + (rnd() - 0.5) * 0.2, rnd() * 6.28, 0.75 + rnd() * 0.5, bed % 3, zc]); }
    for (let k = 0; k < (low ? 8 : 20); k++) { const z = w.z0 + 3 + rnd() * (w.z1 - w.z0 - 6), nearT = w.tw.some((q) => Math.abs(q - z) < 5.5); if (w.gate && Math.abs(z - w.gate) < 20) continue; bush.push([w.x - (nearT ? 6 : 2.9), 0, z, 0.24 + rnd() * 0.3, rnd()]); if (rnd() < 0.5) bush.push([w.x - 1, top(w.x, z) - 0.35, z, 0.1 + rnd() * 0.12, rnd()]); }
    const m = new THREE.Mesh(compact(gb.build(true)), mat); m.castShadow = !low; m.receiveShadow = true; root.add(m); world.lodAt(m, w.x, zc, 900);
  }
  for (const m of caps.build(root, { cast: false })) world.lodAt(m, W[0].x, 400, 480);
  // sur dibindeki incir, sarmaşık ve üstte biten otlar
  if (bush.length && world.crownGeo) { const im = new THREE.InstancedMesh(world.crownGeo, mats.leaf, bush.length), c = new THREE.Color(); bush.forEach(([x, y, z, s, t], i) => { im.setMatrixAt(i, mtx(x, y - s * 2.6, z, t * 6, s, s, s)); im.setColorAt(i, c.setHSL(0.21 + t * 0.07, 0.36, 0.34 + t * 0.12)); }); im.receiveShadow = true; root.add(im); world.lodAt(im, W[0].x, 400, 400, 300); }
  if (crop.length) {
    const P = [], N = [], U = [], C = []; for (let k = 0; k < 3; k++) { const a = k * 1.047, cx = Math.cos(a) * 0.42, cz = Math.sin(a) * 0.42; for (const [s, t] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { P.push(cx * s, t * 0.46 - 0.03, cz * s); N.push(0, 1, 0); U.push((s + 1) / 2, 0.2 + t * 0.6); C.push(0.55 + t * 0.45, 0.55 + t * 0.45, 0.5 + t * 0.4); } }
    const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['color', C, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    const c = new THREE.Color(), H = [0.27, 0.23, 0.34];
    for (const w of W) { const zc = (w.z0 + w.z1) / 2, q = crop.filter((o) => o[5] === zc), im = new THREE.InstancedMesh(g, mats.leaf, q.length); q.forEach(([x, z, r, s, b], i) => { im.setMatrixAt(i, mtx(x, 0.03, z, r, s, s, s)); im.setColorAt(i, c.setHSL(H[b], 0.42, 0.36 + (i % 5) * 0.02)); }); im.receiveShadow = true; root.add(im); world.lodAt(im, w.x, zc, 190); }
  }
}
// Altın Kapı: iki mermer kule arasında, sonradan örülmüş üç kemer (Yedikule)
function goldenGate(root, world, gb, marble, mats, w, box, face) {
  const mg = new GB(), zc = w.gate, x = w.x;
  for (const s of [-1, 1]) { box(mg, x - 6.4, x + 3.4, zc + s * 13 - 4.6, zc + s * 13 + 4.6, -0.4, 15.5, 2.2); box(mg, x - 6.8, x + 3.8, zc + s * 13 - 5, zc + s * 13 + 5, 13.9, 14.7, 5); }
  const m = new THREE.Mesh(compact(mg.build(true)), marble); m.castShadow = true; m.receiveShadow = true; root.add(m); world.lodAt(m, x, zc, 900);
  const sh = new THREE.Shape(); sh.moveTo(-8.6, -0.4); sh.lineTo(8.6, -0.4); sh.lineTo(8.6, 13); sh.lineTo(-8.6, 13); sh.closePath();
  const arch = (c, r, h) => { const p = new THREE.Path(); p.moveTo(c - r, 0); p.lineTo(c - r, h); p.absarc(c, h, r, Math.PI, 0, true); p.lineTo(c + r, 0); p.closePath(); return p; };
  for (const [c, r, h] of [[-5.8, 1.7, 5], [0, 2.9, 6.3], [5.8, 1.7, 5]]) sh.holes.push(arch(c, r, h));
  const g = new THREE.ExtrudeGeometry(sh, { depth: 2.6, bevelEnabled: false, curveSegments: 14 }); { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / 6.4, u.getY(i) / 6.4); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(u.count * 3).fill(0.96), 3)); }
  g.rotateY(-Math.PI / 2); const f = new THREE.Mesh(g, marble); f.position.set(x - 1.2, 0, zc); f.castShadow = true; f.receiveShadow = true; root.add(f); world.lodAt(f, x, zc, 900);
  box(gb, x - 2.2, x + 1.4, zc - 8.5, zc + 8.5, -0.4, 11.5, 2); // kemerlerin içine örülen tuğla-taş duvar
}

// ---------------- RUMELİ FENERİ (30 m, iki kademeli sekizgen) ve ANADOLU FENERİ (19 m, silindir) ----------------
function buildLighthouses(root, world, mats, bt, glow, glowMat, white) {
  const plaster = lampLit(new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.78 }), {}), flat = (g) => { g = g.toNonIndexed(); g.computeVertexNormals(); return g; }, beams = [], metal = new THREE.MeshStandardMaterial({ color: 0x8b9398, roughness: 0.5, metalness: 0.6 });
  const rail = (x, y, z, r, n) => { for (const h of [0.5, 1.0]) bt.add(metal, new THREE.TorusGeometry(r, 0.035, 4, 24), mtx(x, y + h, z, 0, 1, 1, 1, Math.PI / 2)); for (let k = 0; k < n; k++) { const a = k / n * 6.283; bt.add(metal, new THREE.CylinderGeometry(0.03, 0.03, 1, 5), mtx(x + Math.sin(a) * r, y + 0.5, z + Math.cos(a) * r)); } };
  for (const f of M.landmarks.lighthouses || []) {
    const { x, z } = f; let ly;
    if (f.side < 0) {
      bt.add(mats.stone, flat(new THREE.CylinderGeometry(3.3, 3.5, 0.9, 8)), mtx(x, 0.4, z));
      bt.add(plaster, flat(new THREE.CylinderGeometry(2.75, 3.1, 12.6, 8)), mtx(x, 7.1, z)); bt.add(plaster, flat(new THREE.CylinderGeometry(2.95, 2.8, 0.5, 8)), mtx(x, 13.6, z)); bt.add(plaster, flat(new THREE.CylinderGeometry(2.1, 2.9, 0.7, 8)), mtx(x, 14.2, z));
      bt.add(plaster, flat(new THREE.CylinderGeometry(1.85, 2.15, 11, 8)), mtx(x, 20, z)); bt.add(plaster, flat(new THREE.CylinderGeometry(2.45, 1.9, 0.7, 8)), mtx(x, 25.8, z)); rail(x, 26.1, z, 2.3, 16);
      for (const [y, r] of [[4.5, 2.96], [9, 2.84], [17.5, 2.02], [21.5, 1.92]]) for (const a of [f.ang, f.ang + Math.PI]) bt.add(mats.black, new THREE.BoxGeometry(0.5, 0.95, 0.12), mtx(x + Math.sin(a) * r * 0.925, y, z + Math.cos(a) * r * 0.925, a));
      ly = 27.4; bt.add(metal, new THREE.CylinderGeometry(1.1, 1.1, 0.5, 14), mtx(x, 26.4, z)); bt.add(metal, new THREE.SphereGeometry(1.12, 14, 7, 0, 6.3, 0, Math.PI / 2), mtx(x, 28.5, z)); bt.add(metal, new THREE.CylinderGeometry(0.05, 0.05, 1.8, 5), mtx(x, 30.3, z));
    } else {
      bt.add(mats.stone, new THREE.CylinderGeometry(3.4, 3.6, 1.6, 20), mtx(x, 0.7, z));
      bt.add(plaster, new THREE.CylinderGeometry(1.95, 2.55, 13.4, 28), mtx(x, 8.1, z)); bt.add(plaster, new THREE.CylinderGeometry(2.6, 1.95, 0.9, 28), mtx(x, 15.2, z)); bt.add(plaster, new THREE.CylinderGeometry(2.65, 2.65, 0.3, 28), mtx(x, 15.8, z)); rail(x, 15.95, z, 2.5, 18);
      for (const y of [5, 9.5]) for (const a of [f.ang, f.ang + Math.PI]) bt.add(mats.black, new THREE.BoxGeometry(0.4, 0.8, 0.12), mtx(x + Math.sin(a) * (2.62 - y * 0.045), y, z + Math.cos(a) * (2.62 - y * 0.045), a));
      ly = 17.3; bt.add(plaster, flat(new THREE.CylinderGeometry(1.15, 1.15, 0.6, 8)), mtx(x, 16.2, z)); bt.add(plaster, flat(new THREE.CylinderGeometry(0.2, 1.3, 0.8, 8)), mtx(x, 18.6, z));
    }
    glow.add(glowMat, new THREE.CylinderGeometry(0.95, 0.95, 1.7, 12), mtx(x, ly, z));
    const g = new THREE.ConeGeometry(5, 90, 14, 1, true); g.translate(0, -45, 0); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffe9b8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    m.position.set(x, ly, z); m.visible = false; root.add(m); beams.push(m);
  }
  world.updaters.push((dt, t) => beams.forEach((m, i) => { m.visible = (world.nightAmt || 0) > 0.3; m.rotation.y = t * 0.7 + i * 2; m.material.opacity = 0.07 * (world.nightAmt || 0); }));
}

// ---------------- YAVUZ SULTAN SELİM KÖPRÜSÜ KULESİ ----------------
// Tepede birbirine yaklaşan iki üçgen kesitli beton bacak, aralarında koyu çelik kiriş, beyaz eğik askılar.
export const stayZ = (y, H) => 15.2 - (15.2 - 2.9) * clamp((y - M.WATER_Y) / (H - M.WATER_Y), 0, 1.06); // bacağın y yüksekliğindeki eksen uzaklığı
export function buildStayTower(bt, mats, x, z, H, toMid, L, low) {
  const Y0 = M.WATER_Y - 2, N = 18;
  for (const s of [-1, 1]) {
    const gb = new GB(), R = (y) => 3.5 - 1.5 * clamp((y - Y0) / (H - Y0), 0, 1);
    const ring = (y, dy = [0, 0, 0]) => { const r = R(y), c = z + s * stayZ(y, H); return [[x, y + dy[0], c + s * r * 1.05], [x + r * 0.95, y + dy[1], c - s * r * 0.55], [x - r * 0.95, y + dy[2], c - s * r * 0.55]]; };
    const F = [[0, 1], [1, 2], [2, 0]];
    for (let k = 0; k < N; k++) {
      const y0 = Y0 + (H - Y0) * k / N, y1 = Y0 + (H - Y0) * (k + 1) / N, A = ring(y0), B = ring(y1, k === N - 1 ? [5.5, 0, 0] : undefined);
      for (const [i, j] of F) {
        const mx = (A[i][0] + A[j][0]) / 2 - x, mz = (A[i][2] + A[j][2]) / 2 - (z + s * stayZ(y0, H)), l = Math.hypot(mx, mz) || 1, w = Math.hypot(A[i][0] - A[j][0], A[i][2] - A[j][2]) / 8, n = [mx / l, 0, mz / l];
        const v = [[A[i], 0], [A[j], w], [B[j], w], [B[i], 0]].map(([p, u]) => gb.v(p[0], p[1], p[2], n[0], n[1], n[2], u, p[1] / 9)); gb.quad(...v, n[0], n[1], n[2]);
      }
      if (k === N - 1) { const v = B.map((p) => gb.v(p[0], p[1], p[2], 0, 1, 0, p[0] / 8, p[2] / 8)); gb.tri(v[0], v[1], v[2], 0, 1, 0); }
    }
    bt.add(mats.pylon, gb.build(false));
    bt.add(mats.concrete, new THREE.CylinderGeometry(6, 7.4, 3.4, 20), mtx(x, M.WATER_Y + 0.6, z + s * 15.2));
  }
  { // iki bacağı bağlayan çelik gövde, altı ters V
    const y1 = H - 4, y0 = H - 27, a = stayZ(y1, H) + 0.4, b = stayZ(y0, H) + 0.4, sh = new THREE.Shape(); sh.moveTo(-a, y1); sh.lineTo(a, y1); sh.lineTo(b, y0); sh.lineTo(b - 1.4, y0); sh.lineTo(0, y0 + 9); sh.lineTo(-b + 1.4, y0); sh.lineTo(-b, y0); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 3, bevelEnabled: false }); g.translate(0, 0, -1.5); g.rotateY(Math.PI / 2); bt.add(mats.pylonSteel, g, mtx(x, 0, z));
  }
  // eğik askılar: her düzlemde on birer çift; tabliyede kenar kirişine, kulede üst üste bağlanır
  const n = low ? 7 : 11, tube = (p, q, r) => { const d = new THREE.Vector3().subVectors(q, p), g = new THREE.CylinderGeometry(r, r, d.length(), 6, 1, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); bt.add(mats.stay, g, mtx((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2)); };
  const side = low ? [6, 10, 14, 40, 44, 48, 52] : [5, 8, 11, 14, 38, 40.5, 43, 45.5, 48, 50.5, 53];
  for (const s of [-1, 1]) for (let k = 0; k < n; k++) {
    const yT = H - 27 + 21 * (k + 0.5) / n, zt = z + s * (stayZ(yT, H) - 0.9);
    const inner = 9 + k * (L * 0.40 - 9) / (n - 1);
    for (const [dx, zd] of [[toMid * inner, 10], [-toMid * side[k], side[k] > 20 ? 10.6 : 10]]) {
      tube(new THREE.Vector3(x + dx, 0.4, z + s * zd), new THREE.Vector3(x + Math.sign(dx) * 1.2, yT, zt), 0.15);
      bt.add(mats.stay, new THREE.BoxGeometry(1.1, 0.9, 0.7), mtx(x + dx, 0.5, z + s * zd)); // ankraj kutusu
      if (dx * toMid > 0) { const d = Math.hypot(inner, yT), e = 2.6; bt.add(mats.steel, new THREE.CylinderGeometry(0.27, 0.27, 2.4, 8), mtx(x + dx - toMid * inner / d * e * 0.5 * 1.6, 0.4 + yT / d * e * 0.8, z + s * zd, 0, 1, 1, 1, 0, toMid * Math.atan2(inner, yT))); }
    }
  }
}
