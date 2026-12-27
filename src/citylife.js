// Şehir düzeni: trafik ışıkları (trafik onlara uyar, kırmızıda geçene EDS cezası) ve benzin istasyonları (yakıt + tamir).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as M from './map.js';
import { mtx } from './geom.js';

const _c = new THREE.Color();
function vcAdd(list, geo, m, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  g.applyMatrix4(m);
  _c.set(hex);
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  list.push(g);
}
const B = (x, y, z, sx, sy, sz, ry = 0) => mtx(x, y, z, ry, sx, sy, sz);
const box = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(1, 1, 1, 10);

function signTex(lines, bg, fg, w = 512, h = 256) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach(([t, size, y]) => { g.font = `900 ${size}px "Arial Black", Arial, sans-serif`; g.fillText(t, w / 2, y); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function createCityLife(scene, world, quality) {
  const C = { t: 0, signals: M.signals, stations: M.stations };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 });
  // ---------- TRAFİK IŞIKLARI ----------
  const parts = [];
  const lamps = []; // { sg, axis, color, x, y, z }
  for (const sg of M.signals) {
    for (const h of sg.heads) {
      const P = mtx(h.x, 0, h.z, h.ang);
      vcAdd(parts, cyl, P.clone().multiply(B(0, 1.9, 0, 0.07, 3.8, 0.07)), '#2a2d31');
      vcAdd(parts, box, P.clone().multiply(B(0, 3.25, 0.05, 0.36, 1.05, 0.26)), '#151618');
      vcAdd(parts, box, P.clone().multiply(B(0, 3.25, -0.12, 0.5, 1.2, 0.04)), '#0d0e10');
      for (let k = 0; k < 3; k++) vcAdd(parts, box, P.clone().multiply(B(0, 3.6 - k * 0.33, 0.2, 0.3, 0.05, 0.12)), '#151618'); // siperlik
      for (let k = 0; k < 3; k++) {
        const p = new THREE.Vector3(0, 3.55 - k * 0.33, 0.19).applyMatrix4(P);
        lamps.push({ sg, axis: h.axis, col: ['r', 'y', 'g'][k], x: p.x, y: p.y, z: p.z });
      }
      // yaya butonu kutusu
      vcAdd(parts, box, P.clone().multiply(B(0, 1.15, 0.09, 0.12, 0.2, 0.08)), '#e0b000');
    }
  }
  if (parts.length) { const m = new THREE.Mesh(mergeGeometries(parts, false), mat); m.castShadow = quality !== 'low'; scene.add(m); parts.forEach((g) => g.dispose()); }
  const lampMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.115, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), Math.max(1, lamps.length));
  const m4 = new THREE.Matrix4();
  lamps.forEach((l, i) => { m4.makeTranslation(l.x, l.y, l.z); lampMesh.setMatrixAt(i, m4); lampMesh.setColorAt(i, new THREE.Color(0, 0, 0)); });
  lampMesh.count = lamps.length;
  scene.add(lampMesh);
  const ON = { r: new THREE.Color(3.2, 0.12, 0.08), y: new THREE.Color(3.0, 1.6, 0.05), g: new THREE.Color(0.15, 2.7, 0.45) };
  const OFF = { r: new THREE.Color(0.12, 0.02, 0.02), y: new THREE.Color(0.12, 0.08, 0.01), g: new THREE.Color(0.01, 0.1, 0.05) };
  const lastState = lamps.map(() => '');
  C.state = (sg, axis) => M.signalState(sg, axis, C.t);

  // Trafik için: (x,z) konumunda h yönüne giden araç için önündeki ışık kırmızıysa duracağı mesafe
  C.stopAhead = (x, z, fx, fz) => {
    for (const sg of M.signals) {
      const dx = sg.x - x, dz = sg.z - z;
      if (Math.abs(dx) > 34 || Math.abs(dz) > 34) continue;
      const along = dx * fx + dz * fz, lat = Math.abs(-dx * fz + dz * fx);
      const axis = Math.abs(fx) > Math.abs(fz) ? 'H' : 'V';
      const stopD = (axis === 'H' ? sg.vw : sg.hw) + 2.6;
      if (lat > 9 || along < stopD - 0.5 || along > stopD + 28) continue;
      const st = C.state(sg, axis);
      if (st === 'g') continue;
      if (st === 'y' && along - stopD < 5) continue; // sarıda çok yakınsa geç
      return along - stopD;
    }
    return null;
  };

  // ---------- BENZİN İSTASYONLARI ----------
  {
    const P2 = [];
    const glass = [];
    for (const st of M.stations) {
      const P = mtx(st.x, 0, st.z, 0);
      const A = (geo, m, hex) => vcAdd(P2, geo, P.clone().multiply(m), hex);
      A(box, B(0, 0.03, 0, 24.6, 0.06, 16.8), '#7d8084'); // beton avlu
      // tente
      A(box, B(0, 5.0, -1.2, 19.5, 0.55, 8.6), '#f4f4f0');
      A(box, B(0, 4.7, -1.2, 19.7, 0.12, 8.8), '#c8102e');
      for (const [ax, az] of [[-8.5, -4.2], [8.5, -4.2], [-8.5, 1.8], [8.5, 1.8]]) A(cyl, B(ax, 2.4, az, 0.22, 4.8, 0.22), '#d9dcdf');
      // pompa adaları ve pompalar
      for (const px of [-4.5, 4.5]) {
        A(box, B(px, 0.12, -1.2, 3.2, 0.24, 1.1), '#c8c9cb');
        for (const dz of [-0.9, 0.9]) {
          A(box, B(px, 0.95, -1.2 + dz * 0.0, 0.8, 1.5, 0.5, 0), '#e9eaec');
        }
        A(box, B(px, 1.45, -1.2, 0.84, 0.35, 0.54), '#c8102e');
        A(box, B(px - 0.45, 0.9, -1.2, 0.08, 0.5, 0.2), '#111');
        A(box, B(px + 0.45, 0.9, -1.2, 0.08, 0.5, 0.2), '#111');
      }
      // market binası
      A(box, B(0, 1.8, 5.2, 13, 3.6, 5.6), '#ecebe6');
      A(box, B(0, 3.75, 5.2, 13.4, 0.3, 6.0), '#c8102e');
      vcAdd(glass, box, P.clone().multiply(B(0, 1.5, 2.38, 9, 2.4, 0.05)), '#28323c');
      A(box, B(-4.2, 1.2, 2.39, 1.1, 2.4, 0.06), '#5a6068'); // kapı
      // totem (yol kenarı fiyat panosu)
      A(box, B(-11.2, 3.2, -7.4, 1.6, 6.4, 0.5), '#1b1d22');
    }
    if (P2.length) { const m = new THREE.Mesh(mergeGeometries(P2, false), mat); m.castShadow = quality !== 'low'; m.receiveShadow = true; scene.add(m); }
    if (glass.length) { const m = new THREE.Mesh(mergeGeometries(glass, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.6, emissive: 0xfff0d0, emissiveIntensity: 0 })); scene.add(m); C.shopGlass = m.material; }
    // tabelalar
    C.signMats = [];
    for (const st of M.stations) {
      const t1 = signTex([[st.name.toLocaleUpperCase('tr-TR'), 72, 128]], '#c8102e', '#fff', 1024, 256);
      const m1 = new THREE.MeshStandardMaterial({ map: t1, emissiveMap: t1, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.4 });
      C.signMats.push(m1);
      for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(10, 0.5), m1); p.position.set(st.x, 5.0, st.z - 1.2 + s * 4.32); if (s < 0) p.rotation.y = Math.PI; scene.add(p); }
      const t2 = signTex([['⛽ AKARYAKIT', 54, 60], ['BENZİN · DİZEL', 44, 140], ['LPG · MARKET', 44, 210]], '#1b1d22', '#ffd24a', 512, 256);
      const m2 = new THREE.MeshStandardMaterial({ map: t2, emissiveMap: t2, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.4 });
      C.signMats.push(m2);
      for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3.0), m2); p.position.set(st.x - 11.2, 4.6, st.z - 7.4 + s * 0.26); if (s < 0) p.rotation.y = Math.PI; scene.add(p); }
      const t3 = signTex([['MARKET', 90, 128]], '#ecebe6', '#c8102e', 512, 256);
      const m3 = new THREE.MeshStandardMaterial({ map: t3, roughness: 0.5 });
      const p3 = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.0), m3); p3.position.set(st.x + 2, 3.1, st.z + 2.38); p3.rotation.y = Math.PI; scene.add(p3);
      // tente altı ışığı (gece)
      const lp = new THREE.Mesh(new THREE.PlaneGeometry(18, 7.6), new THREE.MeshBasicMaterial({ color: 0xfff3dd, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      lp.rotation.x = Math.PI / 2; lp.position.set(st.x, 4.42, st.z - 1.2); scene.add(lp); st.lightPanel = lp;
    }
  }

  // Oyuncu benzin istasyonunda mı (avluda ve durmuş)
  C.stationAt = (x, z) => M.stations.find((s) => Math.abs(x - s.x) < 11 && z > s.z - 7.5 && z < s.z + 2.5) || null;

  C.update = (dt) => {
    C.t += dt;
    for (let i = 0; i < lamps.length; i++) {
      const l = lamps[i];
      const st = C.state(l.sg, l.axis);
      const key = st === l.col ? 'on' : 'off';
      if (lastState[i] !== key) { lastState[i] = key; lampMesh.setColorAt(i, key === 'on' ? ON[l.col] : OFF[l.col]); lampMesh.instanceColor.needsUpdate = true; }
    }
    const n = world.nightAmt || 0;
    for (const m of C.signMats) m.emissiveIntensity = 0.15 + n * 0.8;
    if (C.shopGlass) C.shopGlass.emissiveIntensity = n * 0.7;
    for (const s of M.stations) if (s.lightPanel) s.lightPanel.material.opacity = n * 0.55;
  };
  C.markers = () => M.stations.map((s) => ({ x: s.x, z: s.z, color: '#22c55e', r: 3.2 }));
  return C;
}
