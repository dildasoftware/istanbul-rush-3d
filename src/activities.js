// Açık dünya etkinlikleri: hız radarları, drift bölgeleri, nazar boncukları ve polis kovalamacası
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as M from './map.js';
import { CAR_DEFS, buildCar } from './carmodel.js';
import { Vehicle } from './vehicle.js';
import { clamp, mulberry32, wrapAngle } from './util.js';
import * as T from './textures.js';

// Bir yol polyline'ı üzerinde (x,z) noktasının s değeri ve yanal uzaklığı
function roadProject(r, x, z) {
  let best = { s: 0, d: Infinity };
  for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1], b = r.pts[i];
    const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
    const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / L2, 0, 1);
    const d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
    if (d < best.d) best = { s: r.cum[i - 1] + t * Math.sqrt(L2), d };
  }
  return best;
}

function signTexture(title, value, sub, color = '#ff8a00') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = '#0d1117'; g.fillRect(0, 0, 256, 160);
  g.strokeStyle = color; g.lineWidth = 8; g.strokeRect(6, 6, 244, 148);
  g.fillStyle = color; g.font = 'bold 26px Arial'; g.textAlign = 'center'; g.fillText(title, 128, 42);
  g.fillStyle = '#fff'; g.font = 'bold 54px Arial'; g.fillText(value, 128, 104);
  g.fillStyle = '#a6abb8'; g.font = 'bold 20px Arial'; g.fillText(sub, 128, 138);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createActivities(scene, records, save, ui, audio) {
  const A = { radars: [], zones: [], nazars: [], enabled: true };
  if (!records.radar) records.radar = {};
  if (!records.drift) records.drift = {};
  if (!records.nazar) records.nazar = [];

  // ---------------- HIZ RADARLARI ----------------
  const radarDefs = [
    { name: 'Bebek Radarı', road: M.sahilWRoad, z: -200 },
    { name: 'Kandilli Radarı', road: M.sahilERoad, z: -205 },
    { name: '15 Temmuz Köprüsü', road: M.BRIDGES[1].road, z: M.BRIDGES[1].z, mid: true },
    { name: 'FSM Köprüsü', road: M.BRIDGES[0].road, z: M.BRIDGES[0].z, mid: true },
    { name: 'Beşiktaş Radarı', road: M.sahilWRoad, z: 145 },
    { name: 'Üsküdar Radarı', road: M.sahilERoad, z: 120 },
    { name: 'Üçüncü Köprü', road: M.BRIDGES[2].road, z: M.BRIDGES[2].z, mid: true },
    { name: 'Tarabya Radarı', road: M.sahilWRoad, z: -530 },
    { name: 'Bostancı Radarı', road: M.sahilERoad, z: 545 },
  ];
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ab, metalness: 0.6, roughness: 0.4 });
  const camMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.4 });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xff8a00, transparent: true, opacity: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 });
  radarDefs.forEach((d, i) => {
    const r = d.road;
    let p;
    if (d.mid) p = M.pointAt(r, r.len / 2);
    else { const pr = roadProject(r, (r === M.sahilWRoad ? M.sahilW : M.sahilE)(d.z), d.z); p = M.pointAt(r, pr.s); }
    const id = 'r' + i;
    const g = new THREE.Group();
    const side = d.mid ? 1 : (r === M.sahilWRoad ? -1 : 1);
    const off = r.w / 2 + (d.mid ? -0.6 : 1.4);
    const px = p.x + p.nx * side * off, pz = p.z + p.nz * side * off;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 5.5, 8), poleMat); pole.position.set(0, 2.75, 0); g.add(pole);
    const cam = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.35, 0.7), camMat); cam.position.set(0, 5.4, 0); g.add(cam);
    const tex = signTexture('HIZ RADARI', records.radar[id] ? `${records.radar[id]}` : '---', 'EN İYİ KM/S');
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.2), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35 }));
    board.position.set(0, 4.3, 0.06); g.add(board);
    const back = board.clone(); back.rotation.y = Math.PI; back.position.z = -0.06; g.add(back);
    g.position.set(px, 0, pz); g.rotation.y = Math.atan2(p.nx, p.nz);
    scene.add(g);
    // yol üzerinde çizgi
    const line = new THREE.Mesh(new THREE.PlaneGeometry(r.w, 0.6), lineMat);
    line.rotation.x = -Math.PI / 2; line.rotation.z = Math.atan2(p.dx, p.dz) - Math.PI / 2;
    line.position.set(p.x, 0.07, p.z); scene.add(line);
    A.radars.push({ id, name: d.name, x: p.x, z: p.z, dx: p.dx, dz: p.dz, w: r.w, prev: null, board, back, group: g, line });
  });

  // ---------------- DRIFT BÖLGELERİ ----------------
  const zoneDefs = [
    { name: 'Bebek Virajları', road: M.sahilWRoad, z0: -235, z1: -95 },
    { name: 'Üsküdar Sahili', road: M.sahilERoad, z0: 30, z1: 185 },
    { name: 'Moda Sahili', road: M.sahilERoad, z0: 230, z1: 400 },
    { name: 'Orman Virajları', road: M.roads.find((r) => r.name === 'Belgrad Ormanı Yolu'), whole: true },
    { name: 'Yedikule Sahili', road: M.sahilWRoad, z0: 440, z1: 640 },
  ];
  const gateMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.4, 2.4), toneMapped: false, transparent: true, opacity: 0.85 });
  const zoneGate = (x, z, h, w) => {
    const g = new THREE.Group();
    for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 4.5, 8), gateMat); p.position.set(sd * w / 2, 2.25, 0); g.add(p); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, 0.15), gateMat); top.position.y = 4.5; g.add(top);
    g.position.set(x, 0, z); g.rotation.y = h; scene.add(g);
    return g;
  };
  zoneDefs.forEach((d, i) => {
    const r = d.road, f = r === M.sahilWRoad ? M.sahilW : M.sahilE;
    const s0 = d.whole ? 40 : roadProject(r, f(d.z0), d.z0).s, s1 = d.whole ? r.len - 40 : roadProject(r, f(d.z1), d.z1).s;
    const a = M.pointAt(r, Math.min(s0, s1)), b = M.pointAt(r, Math.max(s0, s1));
    const g1 = zoneGate(a.x, a.z, Math.atan2(a.dx, a.dz), r.w + 2);
    const g2 = zoneGate(b.x, b.z, Math.atan2(b.dx, b.dz), r.w + 2);
    A.zones.push({ id: 'd' + i, name: d.name, road: r, s0: Math.min(s0, s1), s1: Math.max(s0, s1), active: false, score: 0, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, gates: [g1, g2] });
  });

  // ---------------- NAZAR BONCUKLARI ----------------
  const nz = new THREE.Group();
  const discs = [[0.62, 0x0b3c91], [0.44, 0xf4f8ff], [0.31, 0x58b7ff], [0.15, 0x060608]];
  discs.forEach(([r, c], k) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.12 + k * 0.02, 28), new THREE.MeshStandardMaterial({ color: c, roughness: 0.08, metalness: 0.1, emissive: c, emissiveIntensity: k === 0 ? 0.35 : 0.15 }));
    m.rotation.x = Math.PI / 2; m.position.z = k * 0.012; nz.add(m);
  });
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.makeRadial('rgba(90,170,255,0.9)', 'rgba(40,110,255,0)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  halo.scale.setScalar(3.2); nz.add(halo);
  const rnd = mulberry32(2023);
  const spots = [];
  for (let tries = 0; tries < 4000 && spots.length < 34; tries++) {
    const r = M.roads[Math.floor(rnd() * M.roads.length)];
    if (r.kind === 'bridge') continue;
    const p = M.pointAt(r, rnd() * r.len);
    const sd = rnd() < 0.5 ? -1 : 1;
    const x = p.x + p.nx * sd * (r.w / 2 + 1.6), z = p.z + p.nz * sd * (r.w / 2 + 1.6);
    if (M.sdfAt(x, z) < 1.6 || M.isWaterXZ(x, z)) continue;
    if (spots.some((q) => Math.hypot(q[0] - x, q[1] - z) < 130)) continue;
    spots.push([x, z]);
  }
  spots.forEach(([x, z], i) => {
    const g = nz.clone(); g.position.set(x, 1.5, z);
    const got = records.nazar.includes(i);
    g.visible = !got;
    scene.add(g);
    A.nazars.push({ i, x, z, g, got });
  });

  // ---------------- RAMPALAR + TEHLİKE İŞARETLERİ ----------------
  if (!records.jump) records.jump = {};
  A.ramps = [];
  {
    const hz = (g, x, y, w, h) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = '#f2c200'; g.fillRect(x, y, w, h); g.fillStyle = '#111'; for (let k = -h; k < w + h; k += 36) { g.beginPath(); g.moveTo(x + k, y + h); g.lineTo(x + k + 18, y + h); g.lineTo(x + k + 18 + h, y); g.lineTo(x + k + h, y); g.closePath(); g.fill(); } g.restore(); };
    const c = document.createElement('canvas'); c.width = 256; c.height = 512;
    const g = c.getContext('2d');
    // üst yüzey (v 0.5..1 = tuvalin üst yarısı): koyu çelik + kenar şeritleri + oklar
    g.fillStyle = '#3a3d42'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`; g.fillRect(Math.random() * 256, Math.random() * 256, 3, 1); }
    for (let y = 8; y < 256; y += 16) for (let x = 8; x < 256; x += 16) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, y, 6, 2); }
    hz(g, 0, 0, 28, 256); hz(g, 228, 0, 28, 256);
    g.fillStyle = '#f4f4f0';
    for (const yy of [60, 140, 220]) { g.beginPath(); g.moveTo(128, yy - 34); g.lineTo(158, yy); g.lineTo(140, yy); g.lineTo(140, yy + 18); g.lineTo(116, yy + 18); g.lineTo(116, yy); g.lineTo(98, yy); g.closePath(); g.fill(); }
    // yan yüzler (alt yarı): sarı-siyah şerit
    hz(g, 0, 256, 256, 256);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const rampMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.35, side: THREE.DoubleSide });
    // uyarı levhası
    const sc = document.createElement('canvas'); sc.width = 256; sc.height = 320;
    const sg = sc.getContext('2d');
    sg.fillStyle = '#c8102e'; sg.beginPath(); sg.moveTo(128, 8); sg.lineTo(250, 220); sg.lineTo(6, 220); sg.closePath(); sg.fill();
    sg.fillStyle = '#fff'; sg.beginPath(); sg.moveTo(128, 40); sg.lineTo(222, 204); sg.lineTo(34, 204); sg.closePath(); sg.fill();
    sg.fillStyle = '#111'; sg.beginPath(); sg.moveTo(70, 190); sg.lineTo(170, 190); sg.lineTo(170, 150); sg.closePath(); sg.fill();
    sg.lineWidth = 7; sg.strokeStyle = '#111'; sg.beginPath(); sg.arc(150, 160, 48, Math.PI * 1.08, Math.PI * 1.55); sg.stroke();
    sg.fillStyle = '#111'; sg.fillRect(112, 104, 34, 14); sg.beginPath(); sg.arc(118, 120, 6, 0, 7); sg.arc(140, 120, 6, 0, 7); sg.fill();
    sg.fillStyle = '#f2c200'; sg.fillRect(20, 240, 216, 70); sg.strokeStyle = '#111'; sg.lineWidth = 6; sg.strokeRect(23, 243, 210, 64);
    sg.fillStyle = '#111'; sg.font = '900 40px Arial'; sg.textAlign = 'center'; sg.fillText('RAMPA', 128, 290);
    const stex = new THREE.CanvasTexture(sc); stex.colorSpace = THREE.SRGBColorSpace;
    const signMat = new THREE.MeshStandardMaterial({ map: stex, roughness: 0.5, side: THREE.DoubleSide, alphaTest: 0.5, transparent: false });
    const rampGeo = (L, W, H) => {
      const pos = [], uv = [], N = 10, prof = (t) => H * Math.pow(t, 1.35);
      const push = (p, u) => { pos.push(...p); uv.push(...u); };
      for (let i = 0; i < N; i++) {
        const t0 = i / N, t1 = (i + 1) / N, z0 = t0 * L, z1 = t1 * L, y0 = prof(t0), y1 = prof(t1);
        const v0 = 0.5 + t0 * 0.5, v1 = 0.5 + t1 * 0.5;
        // üst
        push([-W / 2, y0, z0], [0, v0]); push([W / 2, y0, z0], [1, v0]); push([W / 2, y1, z1], [1, v1]);
        push([-W / 2, y0, z0], [0, v0]); push([W / 2, y1, z1], [1, v1]); push([-W / 2, y1, z1], [0, v1]);
        // yanlar
        for (const sx of [-1, 1]) {
          const x = sx * W / 2, a = [x, 0, z0], b = [x, 0, z1], cc = [x, y1, z1], d = [x, y0, z0];
          const ua = [t0, 0], ub = [t1, 0], uc = [t1, y1 / H * 0.5], ud = [t0, y0 / H * 0.5];
          if (sx > 0) { push(a, ua); push(b, ub); push(cc, uc); push(a, ua); push(cc, uc); push(d, ud); }
          else { push(a, ua); push(cc, uc); push(b, ub); push(a, ua); push(d, ud); push(cc, uc); }
        }
      }
      // arka duvar
      const y = prof(1);
      push([-W / 2, 0, L], [0, 0]); push([-W / 2, y, L], [0, 0.5]); push([W / 2, y, L], [1, 0.5]);
      push([-W / 2, 0, L], [0, 0]); push([W / 2, y, L], [1, 0.5]); push([W / 2, 0, L], [1, 0]);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      return geo;
    };
    const signGeo = new THREE.PlaneGeometry(1.3, 1.62);
    for (const r of M.ramps) {
      const grp = new THREE.Group();
      const m = new THREE.Mesh(rampGeo(r.len, r.w, r.h), rampMat); m.castShadow = true; m.receiveShadow = true;
      grp.add(m);
      // destek ayakları
      for (const sx of [-1, 1]) for (const zz of [r.len * 0.55, r.len * 0.95]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1, 0.12), poleMat); leg.scale.y = r.h * Math.pow(zz / r.len, 1.35); leg.position.set(sx * (r.w / 2 - 0.2), leg.scale.y / 2, zz); grp.add(leg); }
      grp.position.set(r.x, 0, r.z); grp.rotation.y = r.ang;
      scene.add(grp);
      // 30 m önce uyarı levhası (sağ kaldırımda)
      const sgp = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8), poleMat); pole.position.y = 1.3; sgp.add(pole);
      const plate = new THREE.Mesh(signGeo, signMat); plate.position.set(0, 2.5, 0.05); sgp.add(plate);
      const rx = -r.dz, rz = r.dx, side = (r.rw || 10) / 4 + 1.8;
      sgp.position.set(r.x - r.dx * 30 - rx * side, 0, r.z - r.dz * 30 - rz * side);
      sgp.rotation.y = r.ang + Math.PI;
      scene.add(sgp);
      A.ramps.push({ ...r, group: grp, sign: sgp });
    }
  }
  // ---------------- KIRILABİLİRLER: yol çalışması konileri, bariyerler, manav kasaları ----------------
  if (!records.smash) records.smash = 0;
  A.breakables = [];
  {
    const rnd = (() => { let a = 99173; return () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296); })();
    const VC = (parts) => {
      const geos = parts.map(([geo, m, hex]) => { const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); g.applyMatrix4(m); const c = new THREE.Color(hex), n = g.attributes.position.count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g; });
      return mergeGeometries(geos, false);
    };
    const mk = (x, y, z, sx, sy, sz, rx = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), new THREE.Vector3(sx, sy, sz));
    const cone = VC([
      [new THREE.BoxGeometry(0.42, 0.04, 0.42), mk(0, 0.02, 0, 1, 1, 1), '#1a1a1a'],
      [new THREE.CylinderGeometry(0.03, 0.15, 0.68, 12), mk(0, 0.38, 0, 1, 1, 1), '#ff6a00'],
      [new THREE.CylinderGeometry(0.085, 0.107, 0.1, 12), mk(0, 0.42, 0, 1.03, 1, 1.03), '#f5f5f5'],
      [new THREE.CylinderGeometry(0.06, 0.075, 0.07, 12), mk(0, 0.56, 0, 1.03, 1, 1.03), '#f5f5f5'],
    ]);
    const barrier = VC([
      [new THREE.BoxGeometry(1.6, 0.32, 0.06), mk(0, 0.78, 0, 1, 1, 1), '#d61f1f'],
      [new THREE.BoxGeometry(0.36, 0.33, 0.065), mk(-0.4, 0.78, 0, 1, 1, 1), '#f5f5f5'],
      [new THREE.BoxGeometry(0.36, 0.33, 0.065), mk(0.4, 0.78, 0, 1, 1, 1), '#f5f5f5'],
      [new THREE.BoxGeometry(0.06, 0.9, 0.06), mk(-0.7, 0.45, 0, 1, 1, 1), '#e5e5e5'],
      [new THREE.BoxGeometry(0.06, 0.9, 0.06), mk(0.7, 0.45, 0, 1, 1, 1), '#e5e5e5'],
      [new THREE.BoxGeometry(0.5, 0.05, 0.4), mk(-0.7, 0.03, 0, 1, 1, 1), '#333'],
      [new THREE.BoxGeometry(0.5, 0.05, 0.4), mk(0.7, 0.03, 0, 1, 1, 1), '#333'],
    ]);
    const crate = (fruit) => {
      const parts = [[new THREE.BoxGeometry(0.6, 0.3, 0.4), mk(0, 0.15, 0, 1, 1, 1), '#a8743f']];
      for (const yy of [0.08, 0.22]) parts.push([new THREE.BoxGeometry(0.62, 0.03, 0.42), mk(0, yy, 0, 1, 1, 1), '#8b5a2b']);
      for (let i = 0; i < 6; i++) parts.push([new THREE.SphereGeometry(0.075, 8, 6), mk(-0.2 + (i % 3) * 0.2, 0.34, -0.09 + Math.floor(i / 3) * 0.18, 1, 1, 1), fruit]);
      return VC(parts);
    };
    const kinds = { cone: cone, barrier: barrier, orange: crate('#f28c18'), apple: crate('#c81e2a'), tomato: crate('#e2361e') };
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    const items = [];
    // yol çalışması bölgeleri: trafik döngülerinden uzak düz sokaklarda bir şeridi kapatan koniler
    const zones = M.ramps.length ? [] : [];
    const streets = M.roads.filter((r) => r.kind === 'street' && r.pts.length === 2 && r.len > 120);
    let made = 0;
    for (let tries = 0; tries < 700 && made < 10; tries++) {
      const r = streets[Math.floor(rnd() * streets.length)];
      const p = M.pointAt(r, 30 + rnd() * (r.len - 60));
      if (Math.abs(p.x) > M.W - 40 || Math.abs(p.z) > M.W - 40 || M.ramps.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 60) || zones.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 120)) continue;
      if (M.sdfAt(p.x, p.z) < r.w / 2 - 0.5) continue;
      const nx = -p.dz, nz = p.dx, off = r.w / 4;
      zones.push({ x: p.x, z: p.z });
      for (let i = 0; i < 9; i++) {
        const d = -14 + i * 3.5, lat = off + (i === 0 || i === 8 ? 0.4 : -0.9 + Math.sin(i) * 0.15);
        items.push({ kind: 'cone', x: p.x + p.dx * d + nx * lat, z: p.z + p.dz * d + nz * lat, h: rnd() * 6 });
      }
      for (const d of [-18, 18]) items.push({ kind: 'barrier', x: p.x + p.dx * d + nx * off, z: p.z + p.dz * d + nz * off, h: Math.atan2(p.dx, p.dz) + Math.PI / 2 });
      made++;
    }
    A.workZones = zones;
    // manav kasaları: kaldırım kenarında
    let crates = 0;
    for (let tries = 0; tries < 1100 && crates < 26; tries++) {
      const r = streets[Math.floor(rnd() * streets.length)];
      const p = M.pointAt(r, 20 + rnd() * (r.len - 40));
      const side = rnd() < 0.5 ? -1 : 1, nx = -p.dz * side, nz = p.dx * side, o = r.w / 2 + 1.4;
      const x = p.x + nx * o, z = p.z + nz * o;
      if (Math.abs(x) > M.W - 40 || Math.abs(z) > M.W - 40 || M.sdfAt(x, z) < 0.9 || M.isWaterXZ(x, z)) continue;
      const f = ['orange', 'apple', 'tomato'];
      for (let k = 0; k < 3; k++) items.push({ kind: f[(crates + k) % 3], x: x + p.dx * (k - 1) * 0.7, z: z + p.dz * (k - 1) * 0.7, h: Math.atan2(p.dx, p.dz) });
      crates++;
    }
    const meshes = {};
    for (const k of Object.keys(kinds)) {
      const list = items.filter((it) => it.kind === k);
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(kinds[k], mat, list.length);
      im.castShadow = true; im.receiveShadow = true;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      list.forEach((it, i) => { it.im = im; it.idx = i; });
      meshes[k] = im; scene.add(im);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const place = (it) => { e.set(it.rx || 0, it.h, it.rz || 0, 'YXZ'); q.setFromEuler(e); v3.set(it.x, it.y || 0, it.z); m4.compose(v3, q, one); it.im.setMatrixAt(it.idx, m4); it.im.instanceMatrix.needsUpdate = true; };
    for (const it of items) { it.x0 = it.x; it.z0 = it.z; it.h0 = it.h; it.y = 0; it.vx = it.vz = it.vy = 0; it.hit = 0; place(it); }
    A.breakables = items; A.breakMeshes = meshes;
    A.updateBreakables = (dt, veh) => {
      let smashed = 0;
      const sp = Math.hypot(veh.vx, veh.vz);
      for (const it of items) {
        if (it.hit > 0) {
          it.hit += dt;
          if (it.hit < 4) {
            it.vy -= 9.81 * dt; it.x += it.vx * dt; it.z += it.vz * dt; it.y += it.vy * dt;
            it.rx = (it.rx || 0) + it.wx * dt; it.rz = (it.rz || 0) + it.wz * dt;
            if (it.y < 0) { it.y = 0; it.vy *= -0.3; it.vx *= 0.6; it.vz *= 0.6; it.wx *= 0.6; it.wz *= 0.6; if (Math.abs(it.vy) < 0.6) it.vy = 0; }
            place(it);
          } else if (it.hit > 30 && Math.hypot(veh.x - it.x0, veh.z - it.z0) > 60) {
            Object.assign(it, { x: it.x0, z: it.z0, h: it.h0, y: 0, rx: 0, rz: 0, hit: 0 }); place(it);
          }
          continue;
        }
        if (Math.abs(it.x - veh.x) > 3 || Math.abs(it.z - veh.z) > 3 || sp < 3) continue;
        if (Math.hypot(it.x - veh.x, it.z - veh.z) < 1.5 + (it.kind === 'barrier' ? 0.5 : 0)) {
          it.hit = 0.001;
          const k = 0.7 + Math.random() * 0.4;
          it.vx = veh.vx * k + (Math.random() - 0.5) * 3; it.vz = veh.vz * k + (Math.random() - 0.5) * 3; it.vy = 2.5 + Math.min(7, sp * 0.18) * Math.random();
          it.wx = (Math.random() - 0.5) * 14; it.wz = (Math.random() - 0.5) * 14;
          veh.vx *= it.kind === 'barrier' ? 0.94 : 0.985; veh.vz *= it.kind === 'barrier' ? 0.94 : 0.985;
          smashed++;
        }
      }
      if (smashed) {
        records.smash += smashed;
        audio.impact(4 + smashed * 2);
        if (A.onScore) A.onScore('smash', smashed);
      }
      return smashed;
    };
    A.setBreakVisible = (v) => { for (const k in meshes) meshes[k].visible = v; };
  }
  // ---------------- SOKAK REKORLARI ----------------
  // Adı olan düz caddelerde baştan sona süre: girişte başlar, yoldan çıkınca iptal, sonda rekor
  if (!records.street) records.street = {};
  A.streets = M.roads.filter((r) => r.pts.length === 2 && r.len >= 200 && (r.kind === 'avenue' || r.kind === 'street') && r.name && r.name !== 'Ara Sokak').map((r) => {
    const [a, b] = r.pts, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { id: r.name, name: r.name, ax: a[0], az: a[1], dx: (b[0] - a[0]) / L, dz: (b[1] - a[1]) / L, L, w: r.w };
  });
  A.streetRun = null;
  A.updateStreets = (dt, veh) => {
    const run = A.streetRun;
    const proj = (st) => { const ox = veh.x - st.ax, oz = veh.z - st.az; return { t: ox * st.dx + oz * st.dz, lat: Math.abs(-ox * st.dz + oz * st.dx) }; };
    if (run) {
      run.time += dt;
      const p = proj(run.st);
      const along = run.dir > 0 ? p.t : run.st.L - p.t;
      if (p.lat > run.st.w / 2 + 3.5 || along < run.last - 6 || run.time > 90) { A.streetRun = null; return { cancel: run.st.name }; }
      run.last = Math.max(run.last, along);
      if (along >= run.st.L - 8) {
        A.streetRun = null;
        const prev = records.street[run.st.id];
        const t = Math.round(run.time * 100) / 100;
        const best = prev == null || t < prev;
        if (best) records.street[run.st.id] = t;
        save();
        return { done: run.st.name, t, prev, best, reward: best ? (prev == null ? 60 : 40) : 0 };
      }
      return { active: run.st.name, t: run.time, frac: along / run.st.L, best: records.street[run.st.id] };
    }
    const sp = Math.hypot(veh.vx, veh.vz);
    let res = null;
    for (const st of A.streets) {
      const p = proj(st);
      const prev = st.prevT; st.prevT = p.lat <= st.w / 2 + 1.5 ? p.t : null;
      if (res || prev == null || st.prevT == null || sp < 6) continue;
      const fwd = (veh.vx * st.dx + veh.vz * st.dz) / sp;
      // başlangıç çizgisini (uçtan 8 m) geçince başla; kare hızından bağımsız
      if (prev < 8 && p.t >= 8 && fwd > 0.85) { A.streetRun = { st, dir: 1, time: 0, last: p.t }; res = { start: st.name }; }
      else if (prev > st.L - 8 && p.t <= st.L - 8 && fwd < -0.85) { A.streetRun = { st, dir: -1, time: 0, last: st.L - p.t }; res = { start: st.name }; }
    }
    return res;
  };
  A.groundAt = (x, z) => {
    for (const r of A.ramps) {
      const ox = x - r.x, oz = z - r.z;
      if (Math.abs(ox) > 10 || Math.abs(oz) > 10) continue;
      const lz = ox * r.dx + oz * r.dz, lx = ox * -r.dz + oz * r.dx;
      if (lz >= 0 && lz <= r.len && Math.abs(lx) <= r.w / 2) return r.h * Math.pow(lz / r.len, 1.35);
    }
    return 0;
  };
  // İniş: uçuş mesafesine göre yıldız ve ödül
  A.onLand = (land, x0, z0) => {
    let best = null, bd = 18;
    for (const r of A.ramps) { const d = Math.hypot(r.x + r.dx * r.len - x0, r.z + r.dz * r.len - z0); if (d < bd) { bd = d; best = r; } }
    const dist = Math.round(land.dist);
    if (!best) { if (land.t > 0.7) ui.toast(`Uçuş ${dist} m · ${land.t.toFixed(1)} sn`, 1400); return 0; }
    const prev = records.jump[best.id] || 0;
    const st = (d) => (d >= 60 ? 3 : d >= 40 ? 2 : d >= 20 ? 1 : 0);
    const stars = st(dist), reward = Math.max(0, stars - st(prev)) * 80;
    if (dist > prev) records.jump[best.id] = dist;
    if (A.onScore) { A.onScore('jump', dist); if (dist >= 30) A.onScore('jump30', 1); }
    ui.flash(`UÇUŞ ${dist} m`, `${best.road} rampası ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)} · ${land.t.toFixed(1)} sn${dist > prev ? ' · REKOR' : ''}${reward ? ` · +₺${reward}` : ''}`, 2200);
    audio.chime(); save();
    return reward;
  };

  A.setVisible = (v) => {
    for (const r of A.radars) { r.group.visible = v; r.line.visible = v; }
    for (const n of A.nazars) n.g.visible = v && !n.got;
    for (const z of A.zones) z.gates.forEach((g) => (g.visible = v));
    for (const r of A.ramps) { r.group.visible = v; r.sign.visible = v; }
    if (A.setBreakVisible) A.setBreakVisible(v);
  };

  // ---------------- GÜNCELLEME (serbest sürüş) ----------------
  A.update = (dt, t, veh, driftDelta) => {
    const out = { money: 0 };
    // uzaktaki tabela, kapı, rampa ve boncuklar çizilmez (büyük haritada çizim sayısı artmasın)
    { const nr = (o) => Math.abs(o.x - veh.x) < 300 && Math.abs(o.z - veh.z) < 300;
      for (const r of A.radars) r.group.visible = r.line.visible = nr(r);
      for (const n of A.nazars) n.g.visible = !n.got && nr(n);
      for (const z of A.zones) for (const g of z.gates) g.visible = nr(g.position);
      for (const r of A.ramps) r.group.visible = r.sign.visible = nr(r); }
    // radarlar
    for (const r of A.radars) {
      const d = (veh.x - r.x) * r.dx + (veh.z - r.z) * r.dz;
      const lat = Math.abs(-(veh.x - r.x) * r.dz + (veh.z - r.z) * r.dx);
      if (r.prev != null && Math.sign(d) !== Math.sign(r.prev) && lat < r.w / 2 + 3) {
        const kmh = Math.round(veh.kmh);
        if (A.onScore && kmh >= 150) A.onScore('radar150', 1);
        const best = records.radar[r.id] || 0;
        const stars = kmh >= 220 ? 3 : kmh >= 170 ? 2 : kmh >= 120 ? 1 : 0;
        const oldStars = best >= 220 ? 3 : best >= 170 ? 2 : best >= 120 ? 1 : 0;
        let reward = 0;
        if (stars > oldStars) reward = (stars - oldStars) * 100;
        if (kmh > best) {
          records.radar[r.id] = kmh;
          const tex = signTexture('HIZ RADARI', `${kmh}`, 'EN İYİ KM/S');
          r.board.material.map = tex; r.board.material.emissiveMap = tex; r.board.material.needsUpdate = true;
          r.back.material = r.board.material;
        }
        ui.flash(`${kmh} km/s`, `${r.name} ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}${kmh > best ? ' · YENİ REKOR' : ''}${reward ? ` · +₺${reward}` : ''}`, 2000);
        audio.chime();
        out.money += reward;
        save();
      }
      r.prev = d;
    }
    // drift bölgeleri
    for (const z of A.zones) {
      const pr = roadProject(z.road, veh.x, veh.z);
      const inside = pr.d < z.road.w / 2 + 5 && pr.s > z.s0 && pr.s < z.s1;
      if (inside && !z.active) { z.active = true; z.score = 0; ui.toast(`DRIFT BÖLGESİ: ${z.name}`, 1500); }
      if (z.active) {
        if (inside) z.score += driftDelta;
        else {
          z.active = false;
          const sc = Math.round(z.score), best = records.drift[z.id] || 0;
          const stars = sc >= 9000 ? 3 : sc >= 4500 ? 2 : sc >= 1500 ? 1 : 0;
          const oldStars = best >= 9000 ? 3 : best >= 4500 ? 2 : best >= 1500 ? 1 : 0;
          const reward = stars > oldStars ? (stars - oldStars) * 120 : 0;
          if (sc > best) records.drift[z.id] = sc;
          if (A.onScore && sc > 0) A.onScore('drift', sc);
          ui.flash(`DRIFT ${sc.toLocaleString('tr-TR')}`, `${z.name} ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}${sc > best ? ' · REKOR' : ''}${reward ? ` · +₺${reward}` : ''}`, 2200);
          out.money += reward; save();
        }
      }
    }
    // nazar boncukları
    for (const n of A.nazars) {
      if (n.got) continue;
      n.g.rotation.y = t * 1.6 + n.i;
      n.g.position.y = 1.5 + Math.sin(t * 2 + n.i) * 0.15;
      const nd = Math.hypot(veh.x - n.x, veh.z - n.z);
      if (nd < 55 && !n.hinted) { n.hinted = true; ui.toast(`🧿 Yakında bir nazar boncuğu var (${Math.round(nd)} m)`, 2200); }
      if (nd < 3.6) {
        n.got = true; n.g.visible = false; records.nazar.push(n.i);
        if (A.onScore) A.onScore('nazar', 1);
        out.money += 100; save();
        ui.flash('🧿 Nazar boncuğu!', `${records.nazar.length}/${A.nazars.length} bulundu · +₺100`, 1800);
        audio.cash();
      }
    }
    return out;
  };
  A.markers = (veh) => {
    const m = [];
    for (const r of A.radars) m.push({ x: r.x, z: r.z, color: '#ff8a00', r: 2.6 });
    for (const z of A.zones) m.push({ x: z.x, z: z.z, color: '#c04bff', r: 3 });
    for (const r of A.ramps) m.push({ x: r.x, z: r.z, color: '#facc15', r: 2.8 });
    for (const n of A.nazars) if (!n.got && Math.hypot(n.x - veh.x, n.z - veh.z) < 160) m.push({ x: n.x, z: n.z, color: '#58b7ff', r: 2.2 });
    return m;
  };
  return A;
}

// ---------------- POLİS KOVALAMACASI ----------------
const POLICE_DEF = (() => {
  const base = CAR_DEFS.find((d) => d.id === 'taxi');
  return { ...base, id: 'police', name: 'Polis', paints: ['#f4f6f8'], extras: ['police', 'drl'], stats: { ...base.stats } };
})();

export class PoliceChase {
  constructor(scene, audio) { this.scene = scene; this.audio = audio; this.cops = []; this.active = false; }
  start(player) {
    this.stop();
    this.active = true; this.heat = 1; this.t = 0; this.bust = 0; this.evade = 0; this.result = null;
    this.playerStats = player.s;
    this.spawnT = 2.5; this.blockT = 14;
  }
  stop() {
    for (const c of this.cops) this.scene.remove(c.car.group);
    for (const b of this.blocks || []) for (const c of b.cars) this.scene.remove(c.car.group);
    this.cops = []; this.blocks = []; this.active = false; this.audio.siren(0);
  }
  // Kaçış eşiği: aranma seviyesi yükseldikçe izi kaybettirmek uzar
  get evadeNeed() { return 6 + this.heat * 1.6; }
  // Barikat: oyuncunun önünde, yolun üzerinde çapraz park etmiş iki polis aracı
  spawnBlock(pv) {
    const sp = Math.hypot(pv.vx, pv.vz);
    if (sp < 8) return;
    const fx = pv.vx / sp, fz = pv.vz / sp;
    for (const ahead of [190, 160, 220, 140]) {
      const p = M.nearestRoadPoint(pv.x + fx * ahead, pv.z + fz * ahead);
      if (!p || M.sdfAt(p.x, p.z) < 4 || Math.hypot(p.x - pv.x, p.z - pv.z) < 110) continue;
      const nx = -p.dirz, nz = p.dirx; // yola dik
      const cars = [];
      for (const s of [-1, 1]) {
        const car = buildCar(POLICE_DEF, { detail: 'low', paint: '#f4f6f8' });
        car.optimize([]);
        const x = p.x + nx * s * 2.6, z = p.z + nz * s * 2.6;
        const h = Math.atan2(nx, nz) + (s > 0 ? 0.35 : Math.PI - 0.35);
        car.group.position.set(x, 0, z); car.group.rotation.y = h;
        this.scene.add(car.group);
        cars.push({ car, x, z, h, L: POLICE_DEF.L, radius: POLICE_DEF.Wd / 2 + 0.05, vx: 0, vz: 0 });
      }
      this.blocks.push({ cars, t: 0, x: p.x, z: p.z });
      return true;
    }
    return false;
  }
  spawn(pv) {
    const car = buildCar(POLICE_DEF, { detail: 'low', paint: '#f4f6f8' });
    car.optimize([]);
    car.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(car.group);
    const veh = new Vehicle(POLICE_DEF);
    const ps = this.playerStats;
    veh.s = { ...POLICE_DEF.stats, maxSpeed: ps.maxSpeed * (0.97 + this.heat * 0.025), accel: ps.accel * (0.95 + this.heat * 0.04), grip: Math.max(ps.grip, 8.5), brake: 18, steer: 0.62, wb: 2.68, drift: 0.4, mass: 1700 };
    // oyuncunun arkasında, yol üzerinde doğ
    const back = 70 + Math.random() * 30;
    let placed = false;
    for (let k = 0; k < 12 && !placed; k++) {
      const a = pv.h + Math.PI + (k - 6) * 0.25;
      const x = pv.x + Math.sin(a) * back, z = pv.z + Math.cos(a) * back;
      const p = M.nearestRoadPoint(x, z);
      if (!p || M.sdfAt(p.x, p.z) < 2.5) continue;
      let dx = p.dirx, dz = p.dirz;
      if ((pv.x - p.x) * dx + (pv.z - p.z) * dz < 0) { dx = -dx; dz = -dz; }
      veh.reset(p.x, p.z, Math.atan2(dx, dz));
      placed = true;
    }
    if (!placed) veh.reset(pv.x - Math.sin(pv.h) * 60, pv.z - Math.cos(pv.h) * 60, pv.h);
    this.cops.push({ car, veh, stuck: 0, input: { throttle: 0, brake: 0, steer: 0 } });
  }
  drive(c, pv, dt) {
    const v = c.veh;
    const dx = pv.x - v.x, dz = pv.z - v.z, dist = Math.hypot(dx, dz);
    // görüş hattı: SDF boyunca örnekle
    let clear = true;
    const n = Math.min(30, Math.ceil(dist / 4));
    for (let i = 1; i < n; i++) { if (M.sdfAt(v.x + dx * i / n, v.z + dz * i / n) < 1.2) { clear = false; break; } }
    let tx, tz;
    if (clear || dist < 25) {
      const lead = Math.min(1.2, dist / 40);
      tx = pv.x + pv.vx * lead; tz = pv.z + pv.vz * lead;
    } else {
      // yolu takip et: en yakın yolda oyuncuya yaklaşan yöne 18 m ilerle
      const p = M.nearestRoadPoint(v.x, v.z);
      let ddx = p.dirx, ddz = p.dirz;
      if (dx * ddx + dz * ddz < 0) { ddx = -ddx; ddz = -ddz; }
      tx = p.x + ddx * 18; tz = p.z + ddz * 18;
    }
    const desired = Math.atan2(tx - v.x, tz - v.z);
    const err = wrapAngle(desired - v.h);
    const sp = Math.abs(v.vf);
    let thr = 1, brk = 0;
    if (Math.abs(err) > 1.2 && sp > 12) { thr = 0.2; brk = 0.6; }
    if (dist < 10 && sp > Math.hypot(pv.vx, pv.vz) + 3) { thr = 0; brk = 0.4; }
    c.input = { throttle: thr, brake: brk, steer: clamp(-err * 2.4, -1, 1), handbrake: Math.abs(err) > 1.4 && sp > 15, nitro: dist > 60 && Math.abs(err) < 0.15 };
    // takılırsa arkada yeniden doğ
    if (sp < 1.5) c.stuck += dt; else c.stuck = Math.max(0, c.stuck - dt);
    if (c.stuck > 3 || dist > 320) {
      this.scene.remove(c.car.group);
      this.cops.splice(this.cops.indexOf(c), 1);
      this.spawn(pv);
    }
  }
  update(dt, pv, t) {
    if (!this.active || this.result) return null;
    this.t += dt;
    if (this.spawnT > 0) { this.spawnT -= dt; if (this.spawnT <= 0) this.spawn(pv); return null; }
    const want = Math.min(5, 1 + Math.floor(this.t / 35));
    if (want > this.heat) { this.heat = want; this.onHeat && this.onHeat(this.heat); }
    const copsWanted = [1, 2, 3, 3, 4][this.heat - 1];
    if (this.cops.length < copsWanted) this.spawn(pv);
    // barikatlar (3 yıldız ve üstü)
    if (this.heat >= 3) {
      this.blockT -= dt;
      if (this.blockT <= 0) { this.blockT = this.heat >= 5 ? 18 : 26; if (this.spawnBlock(pv)) this.onBlock && this.onBlock(); }
    }
    for (const b of [...this.blocks]) {
      b.t += dt;
      if (b.t > 70 || Math.hypot(b.x - pv.x, b.z - pv.z) > 320) { for (const c of b.cars) this.scene.remove(c.car.group); this.blocks.splice(this.blocks.indexOf(b), 1); }
    }
    let dmin = Infinity;
    for (const c of [...this.cops]) { this.drive(c, pv, dt); dmin = Math.min(dmin, Math.hypot(c.veh.x - pv.x, c.veh.z - pv.z)); }
    // yakalanma / kaçış ölçerleri
    if (dmin < 9 && Math.abs(pv.vf) < 3) this.bust += dt; else this.bust = Math.max(0, this.bust - dt * 0.6);
    if (dmin > 150) this.evade += dt; else this.evade = Math.max(0, this.evade - dt * 2.5);
    this.cooling = dmin > 150;
    // ışıklar ve siren
    const ph = Math.floor(t * 6) % 2;
    for (const c of [...this.cops, ...this.blocks.flatMap((b) => b.cars)]) {
      const L = c.car.lights.police;
      if (L) { L.red.emissiveIntensity = ph ? 6 : 0.2; L.blue.emissiveIntensity = ph ? 0.2 : 6; }
    }
    this.audio.siren(dmin < 260 ? clamp(1 - dmin / 260, 0.05, 1) : 0);
    this.dmin = dmin;
    if (this.bust > 3) { this.result = 'busted'; this.audio.siren(0); }
    else if (this.evade > this.evadeNeed) { this.result = 'escaped'; this.audio.siren(0); }
    return this.result;
  }
  // fizik alt adımı
  step(dt) {
    for (const c of this.cops) { c.veh.step(dt, c.input); c.veh.collide(); }
  }
  syncVisuals(dt) {
    for (const c of this.cops) {
      const v = c.veh;
      c.car.group.position.set(v.x, 0, v.z); c.car.group.rotation.y = v.h;
      for (const w of c.car.wheels) { if (w.front) w.pivot.rotation.y = -v.steerA; w.spin.rotation.x += (v.vf / POLICE_DEF.wheelR) * dt * w.side; }
    }
  }
}
