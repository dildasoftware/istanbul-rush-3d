// Sahil yürüyüşçüleri: promenatta iki yönde yürüyen insanlar (kışlık montlar, yağmurda şemsiye).
// Oyuncunun çevresinde dolaşan sabit sayıda yaya; uzaklaşan yaya görüş dışında yeniden doğar.
// İki adım pozu dönüşümlü çizilir (4 örnekli çizim çağrısı); araç yaklaşınca kenara kaçarlar.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as M from './map.js';

const COATS = [0x1f2a44, 0x3b3f45, 0x8a6a4a, 0x6b1f2a, 0x22262b, 0x4b5530, 0x5c4a6e, 0x9a9a96, 0x2f4f5f, 0x7a3b1d];
const UMB = [0x1b1b1b, 0x1d3557, 0x8d1b1b, 0x2a5934, 0x4a4a4a, 0x6b2d5c];

function box(w, h, d, x, y, z, rx = 0, pivotY = null) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (pivotY != null) { g.translate(0, -h / 2, 0); g.rotateX(rx); g.translate(x, pivotY, z); }
  else g.translate(x, y, z);
  return g;
}
function colorize(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
// Pozlar: s = +1 ya da -1 (hangi bacak önde)
function poseGeos(s) {
  const legA = 0.34 * s, armA = -0.3 * s;
  const fixed = mergeGeometries([
    colorize(box(0.15, 0.86, 0.16, -0.1, 0, 0, legA, 0.92), 0x2b2d31), // pantolon
    colorize(box(0.15, 0.86, 0.16, 0.1, 0, 0, -legA, 0.92), 0x2b2d31),
    colorize(box(0.16, 0.08, 0.26, -0.1, 0.04, 0.05 - Math.sin(legA) * 0.86), 0x111111), // ayakkabı
    colorize(box(0.16, 0.08, 0.26, 0.1, 0.04, 0.05 + Math.sin(legA) * 0.86), 0x111111),
    colorize(new THREE.SphereGeometry(0.115, 10, 8).translate(0, 1.64, 0), 0xd8a47e), // baş
    colorize(new THREE.SphereGeometry(0.12, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(0, 1.66, -0.01), 0x2a1d15), // saç
    colorize(new THREE.SphereGeometry(0.05, 6, 5).translate(-0.27, 0.86 + 0.6 * (1 - Math.cos(armA)), -Math.sin(armA) * 0.62), 0xd8a47e), // eller
    colorize(new THREE.SphereGeometry(0.05, 6, 5).translate(0.27, 0.86 + 0.6 * (1 - Math.cos(armA)), Math.sin(armA) * 0.62), 0xd8a47e),
  ].map((g) => (g.index ? g.toNonIndexed() : g)));
  const coat = mergeGeometries([
    box(0.42, 0.7, 0.25, 0, 1.17, 0), // mont
    box(0.1, 0.62, 0.11, -0.27, 0, 0, armA, 1.48), // kollar
    box(0.1, 0.62, 0.11, 0.27, 0, 0, -armA, 1.48),
    box(0.2, 0.08, 0.2, 0, 1.53, 0), // yaka / atkı
  ].map((g) => (g.index ? g.toNonIndexed() : g)));
  return [fixed, coat];
}

export function createWalkers(scene, world, quality) {
  const W = { list: [] };
  const N = quality === 'low' ? 22 : quality === 'high' ? 64 : 44;
  if (!M.promenade.length) { W.update = () => {}; return W; }
  const fixedMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const coatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  const meshes = [];
  for (const s of [1, -1]) {
    const [fg, cg] = poseGeos(s);
    const mf = new THREE.InstancedMesh(fg, fixedMat, N), mc = new THREE.InstancedMesh(cg, coatMat, N);
    for (const m of [mf, mc]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = quality !== 'low'; scene.add(m); }
    meshes.push([mf, mc]);
  }
  const ug = mergeGeometries([
    new THREE.ConeGeometry(0.55, 0.28, 10, 1, true).translate(0, 2.12, 0).toNonIndexed(),
    new THREE.CylinderGeometry(0.012, 0.012, 0.75, 4).translate(0.04, 1.75, 0.05).toNonIndexed(),
  ]);
  const umb = new THREE.InstancedMesh(ug, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide }), N);
  umb.frustumCulled = false; umb.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(umb);
  const col = new THREE.Color();
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < N; i++) {
    col.setHex(COATS[i % COATS.length]).offsetHSL(0, 0, (Math.random() - 0.5) * 0.08);
    meshes[0][1].setColorAt(i, col); meshes[1][1].setColorAt(i, col);
    umb.setColorAt(i, col.setHex(UMB[i % UMB.length]));
    W.list.push({ side: 1, z: 0, dir: 1, u: 3, sp: 1.2, ph: Math.random(), sc: 0.92 + Math.random() * 0.14, iv: null, alive: false, scare: 0, du: 0 });
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), vp = new THREE.Vector3(), vs = new THREE.Vector3();
  const near = (focus) => M.promenade.filter((iv) => {
    const zc = Math.max(iv.z0, Math.min(iv.z1, focus.z));
    if (Math.abs(zc - focus.z) > 140) return false;
    const fr = M.shoreFrame(iv.side, zc, 3);
    return Math.abs(fr.x - focus.x) < 200;
  });
  const spawn = (w, focus, ivs, first) => {
    w.alive = false;
    for (let k = 0; k < 10; k++) {
      const iv = ivs[Math.floor(Math.random() * ivs.length)];
      // yoğunluk sınırı: her ~9 m'ye en fazla bir yaya (kuyruk gibi dizilmesinler)
      let cnt = 0; for (const o of W.list) if (o.alive && o.iv === iv) cnt++;
      if (cnt >= Math.max(1, Math.floor((iv.z1 - iv.z0) / 9))) continue;
      const off = first ? (Math.random() - 0.5) * 240 : (Math.random() < 0.5 ? -1 : 1) * (55 + Math.random() * 75);
      const z = focus.z + off;
      if (z < iv.z0 || z > iv.z1) continue;
      w.iv = iv; w.side = iv.side; w.z = z; w.dir = Math.random() < 0.5 ? 1 : -1;
      w.jit = (Math.random() - 0.5) * 0.7;
      w.u = (w.dir > 0 ? 2.9 : 3.7) + w.jit; w.u0 = w.u; w.sp = 1.0 + Math.random() * 0.6; w.alive = true; w.scare = 0;
      return true;
    }
    return false;
  };
  let ivCache = [], ivT = 0, first = true;
  W.update = (dt, focus, car) => {
    if (!focus) return;
    ivT -= dt;
    if (ivT <= 0) { ivCache = near(focus); ivT = 0.5; }
    const wx = world.weather, night = world.nightAmt || 0;
    const active = Math.round(N * (wx === 'rain' || wx === 'snow' ? 0.6 : 1) * (1 - night * 0.55));
    const rain = wx === 'rain';
    for (let i = 0; i < N; i++) {
      const w = W.list[i];
      if (i >= active || !ivCache.length) { w.alive = false; }
      else if (!w.alive || Math.abs(w.z - focus.z) > 150 || !ivCache.includes(w.iv)) spawn(w, focus, ivCache, first);
      if (!w.alive) { for (const p of meshes) { p[0].setMatrixAt(i, hidden); p[1].setMatrixAt(i, hidden); } umb.setMatrixAt(i, hidden); continue; }
      // arabadan kaç
      let fr = M.shoreFrame(w.side, w.z, w.u);
      if (car && car.speed > 1.5) {
        // aracın önümüzdeki ~1,3 sn'lik yoluna yakın mıyız? (hızlı gelen araca da zamanında kaçsınlar)
        const rx = fr.x - car.x, rz = fr.z - car.z, v2 = car.vx * car.vx + car.vz * car.vz;
        const tc = Math.max(0, Math.min(1.3, (rx * car.vx + rz * car.vz) / Math.max(v2, 1e-3)));
        const cx = car.x + car.vx * tc, cz = car.z + car.vz * tc;
        const ox = fr.x - cx, oz = fr.z - cz, d = Math.hypot(ox, oz);
        if (d < 3.2 || Math.hypot(rx, rz) < 6) {
          w.scare = 1.2;
          // kıyıya dik eksende aracın yolundan uzaklaş (u: kıyıdan içeri mesafe; n suya bakar)
          const side = -(ox * fr.nx + oz * fr.nz); // + ise yaya aracın yolunun kara tarafında
          w.du = Math.abs(side) > 0.2 ? Math.sign(side) : (w.u > 4.3 ? -1 : 1);
        }
      }
      if (w.scare > 0) {
        w.scare -= dt;
        w.u = Math.max(1.0, Math.min(7.6, w.u + w.du * 6 * dt));
      } else {
        w.u += (w.u0 - w.u) * Math.min(1, dt * 0.8);
        w.z += w.dir * w.sp * dt * fr.tz;
        if (w.z < w.iv.z0 || w.z > w.iv.z1) { w.dir = -w.dir; w.u0 = (w.dir > 0 ? 2.9 : 3.7) + (w.jit || 0); w.z = Math.max(w.iv.z0, Math.min(w.iv.z1, w.z)); }
        w.ph += dt * w.sp * 1.7;
      }
      fr = M.shoreFrame(w.side, w.z, w.u);
      const hx = fr.tx * w.dir, hz = fr.tz * w.dir;
      q.setFromAxisAngle(up, Math.atan2(hx, hz));
      const bob = Math.abs(Math.sin(w.ph * Math.PI)) * 0.03;
      vp.set(fr.x, bob, fr.z); vs.setScalar(w.sc);
      m4.compose(vp, q, vs);
      const pose = (Math.floor(w.ph * 2) % 2 === 0 || w.scare > 0) ? 0 : 1;
      meshes[pose][0].setMatrixAt(i, m4); meshes[pose][1].setMatrixAt(i, m4);
      meshes[1 - pose][0].setMatrixAt(i, hidden); meshes[1 - pose][1].setMatrixAt(i, hidden);
      umb.setMatrixAt(i, rain && i % 4 !== 3 ? m4 : hidden);
    }
    first = false;
    for (const p of meshes) { p[0].instanceMatrix.needsUpdate = true; p[1].instanceMatrix.needsUpdate = true; }
    umb.instanceMatrix.needsUpdate = true;
  };
  return W;
}
