// Sirkeci–Harem arabalı vapuru: iki ucu açık feribot, eğimli rampalı iki iskele, otomatik seferler ve oyuncunun biniş senaryosu.
// Araç vapurdayken fizik çalışmaz; konumu burada hesaplanan yol boyunca ilerler (yürüyen zemin ve çarpışma ızgarası karışmaz).
import * as THREE from 'three';
import * as M from './map.js';
import { mtx, Batch } from './geom.js';
import { lampLit } from './atmos.js';
import { CAR_DEFS, buildCar } from './carmodel.js';
import { makeCarShadow } from './textures.js';
import { clamp, lerp } from './util.js';

const RAMP = 18, HL = 27, HW = 7, DECK = M.WATER_Y + 2.8, DOCK_D = RAMP + HL + 0.4, WAIT = -5.6, SPEED = 17; // d: rıhtımdan suya doğru uzaklık
export const FARE = 25;
const smooth = (t) => t * t * t * (t * (6 * t - 15) + 10);
const heightAt = (d) => d < -1 ? 0 : d < 0 ? (d + 1) * 0.16 : d < RAMP ? lerp(0.16, DECK + 0.06, d / RAMP) : DECK;

export function createCarFerry(scene, quality) {
  const Q = M.landmarks.carFerry; if (!Q) return null;
  const docks = Q.map((q) => { const f = M.shoreFrame(q.side, q.z, 0); return { ...q, x: f.x, z: f.z, nx: f.nx, nz: f.nz, tx: f.tx, tz: f.tz, h: f.faceWater }; });
  const at = (k, d) => ({ x: docks[k].x + docks[k].nx * d, z: docks[k].z + docks[k].nz * d });
  // sefer yolu: iskelelere dik yanaşan kübik eğri
  const A = at(0, DOCK_D), B = at(1, DOCK_D), span = Math.hypot(A.x - B.x, A.z - B.z), kk = span * 0.42;
  const C1 = { x: A.x + docks[0].nx * kk, z: A.z + docks[0].nz * kk }, C2 = { x: B.x + docks[1].nx * kk, z: B.z + docks[1].nz * kk };
  const bez = (u, o) => { const w = 1 - u, a = w * w * w, b = 3 * w * w * u, c = 3 * w * u * u, d = u * u * u, a1 = 3 * w * w, b1 = 6 * w * u, c1 = 3 * u * u;
    o.x = A.x * a + C1.x * b + C2.x * c + B.x * d; o.z = A.z * a + C1.z * b + C2.z * c + B.z * d;
    o.h = Math.atan2((C1.x - A.x) * a1 + (C2.x - C1.x) * b1 + (B.x - C2.x) * c1, (C1.z - A.z) * a1 + (C2.z - C1.z) * b1 + (B.z - C2.z) * c1); return o; };
  let len = 0; { let p = bez(0, {}); for (let i = 1; i <= 40; i++) { const q = bez(i / 40, {}); len += Math.hypot(q.x - p.x, q.z - p.z); p = q; } }
  const DUR = len / SPEED * 1.25;

  // ---------- model ----------
  const std = (c, r = 0.55, m = 0.05) => lampLit(new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }));
  const mt = { white: std(0xe6e8e4, 0.42), hull: std(0x18324a, 0.5), red: std(0x8f2a22, 0.7), steel: std(0x59626a, 0.5, 0.4), concrete: std(0x9b9a94, 0.9), yellow: std(0xe0a21a, 0.5), black: std(0x141518, 0.6), orange: std(0xe8641b, 0.6), glass: new THREE.MeshStandardMaterial({ color: 0x1c2a33, roughness: 0.12, metalness: 0.5, emissive: 0xffd9a0, emissiveIntensity: 0 }) };
  const canvasTex = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const deckMat = lampLit(new THREE.MeshStandardMaterial({ roughness: 0.8, map: canvasTex(256, 1024, (g, w, h) => {
    g.fillStyle = '#3c4a44'; g.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '15,18,18' : '150,150,140'},${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 14, 1 + Math.random() * 3); }
    g.fillStyle = '#d8d6c8'; for (const x of [88, 168]) for (let y = 60; y < h - 60; y += 46) g.fillRect(x - 2, y, 4, 28); g.fillStyle = '#d9a21e'; for (const y of [10, h - 22]) for (let x = 0; x < w; x += 24) g.fillRect(x, y, 12, 12);
  }) }));
  const ship = new THREE.Group(); ship.rotation.order = 'YXZ'; scene.add(ship);
  const plan = (hw, hl, tip) => { const s = new THREE.Shape(); s.moveTo(-tip, -hl); s.lineTo(tip, -hl); s.quadraticCurveTo(hw, -hl * 0.93, hw, -hl * 0.66); s.lineTo(hw, hl * 0.66); s.quadraticCurveTo(hw, hl * 0.93, tip, hl); s.lineTo(-tip, hl); s.quadraticCurveTo(-hw, hl * 0.93, -hw, hl * 0.66); s.lineTo(-hw, -hl * 0.66); s.quadraticCurveTo(-hw, -hl * 0.93, -tip, -hl); return s; };
  const ext = (s, d) => { const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 8 }); g.rotateX(-Math.PI / 2); return g; };
  const b = new Batch(), gl = new Batch(), box = (m, w, h, d, x, y, z, ry = 0) => b.add(m, new THREE.BoxGeometry(w, h, d), mtx(x, y, z, ry));
  b.add(mt.red, ext(plan(HW - 0.15, HL - 0.5, 4.1), 1.6), mtx(0, -4.2, 0)); b.add(mt.hull, ext(plan(HW, HL, 4.4), 2.55), mtx(0, -2.62, 0));
  b.add(mt.white, ext(plan(HW + 0.05, HL + 0.02, 4.42), 0.22), mtx(0, -0.5, 0)); b.add(mt.black, ext(plan(HW + 0.16, HL + 0.05, 4.5), 0.28), mtx(0, -1.25, 0)); // usturmaça kuşağı
  { const g = new THREE.ShapeGeometry(plan(HW - 0.02, HL - 0.02, 4.4), 8), u = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / (HW * 2) + 0.5, p.getY(i) / (HL * 2) + 0.5); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, deckMat); m.position.y = 0.01; m.receiveShadow = true; ship.add(m); }
  for (const s of [-1, 1]) {
    box(mt.white, 1.35, 4.9, 34, s * 6.2, 2.45, 0); gl.add(mt.glass, new THREE.BoxGeometry(0.06, 0.95, 30), mtx(s * 6.89, 3.4, 0)); for (let k = -7; k <= 7; k++) box(mt.white, 0.1, 1, 0.35, s * 6.9, 3.4, k * 2.05);
    box(mt.steel, 0.1, 1.05, 33, s * 5.49, 0.55, 0); box(mt.yellow, 0.12, 0.16, 33, s * 5.47, 1.16, 0);
    for (const e of [-1, 1]) { // baş ve kıç küpeşteleri
      for (let k = 0; k < 5; k++) box(mt.white, 0.07, 1.1, 0.07, s * (6.75 - k * k * 0.12), 0.55, e * (17.8 + k * 2)); for (const y of [0.55, 1.08]) for (let k = 0; k < 4; k++) { const x0 = 6.75 - k * k * 0.12, x1 = 6.75 - (k + 1) * (k + 1) * 0.12, L = Math.hypot(x1 - x0, 2); box(mt.white, 0.06, 0.06, L, s * (x0 + x1) / 2, y, e * (18.8 + k * 2), Math.atan2(s * (x1 - x0), e * 2)); }
      box(mt.steel, 0.5, 0.5, 0.5, s * 5.0, 0.3, e * 24.6);
    }
    for (const z of [-13, -5, 5, 13]) { const t = new THREE.TorusGeometry(0.34, 0.09, 6, 14); t.rotateY(Math.PI / 2); b.add(mt.orange, t, mtx(s * 6.93, 2.1, z)); }
    b.add(mt.yellow, new THREE.CylinderGeometry(0.75, 0.85, 3.4, 14), mtx(s * 4.1, 9.4, 0)); b.add(mt.black, new THREE.CylinderGeometry(0.78, 0.78, 0.8, 14), mtx(s * 4.1, 11.2, 0));
    // üst güverte korkuluğu
    for (const y of [5.65, 6.2]) box(mt.white, 0.05, 0.05, 36, s * 6.95, y, 0); for (let k = -9; k <= 9; k++) box(mt.white, 0.05, 1.1, 0.05, s * 6.95, 5.7, k * 2); box(mt.white, 13.9, 0.05, 0.05, 0, 6.2, s * 18); box(mt.white, 13.9, 0.05, 0.05, 0, 5.65, s * 18);
    box(mt.white, 4.6, 2.3, 3.4, 0, 9.2, s * 8.6); gl.add(mt.glass, new THREE.BoxGeometry(4.66, 0.9, 3.46), mtx(0, 9.55, s * 8.6)); box(mt.white, 5.2, 0.14, 4.2, 0, 10.4, s * 8.6);
    for (let k = -2; k <= 2; k++) box(mt.orange, 0.5, 0.42, 2.3, s * 6.2, 5.55, k * 5); // oturma sıraları
  }
  box(mt.white, 14.1, 0.32, 36.4, 0, 5.0, 0); box(mt.steel, 13.4, 0.1, 35.6, 0, 4.8, 0); box(mt.white, 10.4, 2.7, 25, 0, 6.5, 0); gl.add(mt.glass, new THREE.BoxGeometry(10.46, 1.1, 23.6), mtx(0, 6.9, 0)); gl.add(mt.glass, new THREE.BoxGeometry(9, 1.1, 25.06), mtx(0, 6.9, 0)); for (let k = -5; k <= 5; k++) box(mt.white, 10.52, 1.15, 0.3, 0, 6.9, k * 2.2);
  box(mt.white, 11.6, 0.2, 26.4, 0, 7.95, 0); b.add(mt.steel, new THREE.CylinderGeometry(0.07, 0.12, 6.5, 6), mtx(0, 11.2, 0)); box(mt.steel, 2.4, 0.08, 0.08, 0, 13.2, 0); gl.add(mt.glass, new THREE.BoxGeometry(0.5, 0.06, 30), mtx(0, 4.72, 0));
  b.build(ship); gl.build(ship, { cast: false });
  { const s = canvasTex(1024, 96, (g, w, h) => { g.fillStyle = '#18324a'; g.fillRect(0, 0, w, h); g.fillStyle = '#f3f1e6'; g.font = '800 62px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('S İ R K E C İ   ·   H A R E M', w / 2, h / 2 + 3); }), m = lampLit(new THREE.MeshStandardMaterial({ map: s, roughness: 0.5 }));
    for (const k of [-1, 1]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(13, 1.2), m); q.position.set(k * 7.06, -1.9 + 3.65, 0); q.rotation.y = k * Math.PI / 2; q.position.y = 1.35; q.scale.set(1, 0.8, 1); q.position.x = k * 6.9; ship.add(q); } }
  const flaps = [-1, 1].map((e) => { const g = new THREE.Group(), fb = new Batch(); fb.add(mt.steel, new THREE.BoxGeometry(6.6, 0.16, 5.4), mtx(0, 0, 2.7)); for (let k = 0; k < 6; k++) fb.add(mt.black, new THREE.BoxGeometry(6, 0.05, 0.12), mtx(0, 0.1, 0.6 + k * 0.85)); fb.add(mt.yellow, new THREE.BoxGeometry(6.6, 0.18, 0.25), mtx(0, 0.01, 5.3)); fb.build(g); g.position.set(0, -0.08, e * (HL - 0.05)); g.rotation.y = e < 0 ? Math.PI : 0; const hinge = new THREE.Group(); for (const c of [...g.children]) hinge.add(c); g.add(hinge); ship.add(g); return hinge; });
  // köpük izi
  const wakeT = canvasTex(64, 256, (g, w, h) => { const im = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = y / h, c = Math.abs(x / w - 0.5) * 2, e = 0.25 + v * 0.75, a = Math.max(0, 1 - c / e) ** 0.6 * (1 - v) ** 1.6 * (0.45 + 0.55 * Math.random()) * Math.min(1, v * 9 + 0.35), i = (y * w + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 240; im.data[i + 3] = a * 255; } g.putImageData(im, 0, 0); });
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(26, 70).rotateX(-Math.PI / 2).translate(0, 0, -35), new THREE.MeshStandardMaterial({ map: wakeT, transparent: true, depthWrite: false, roughness: 0.9, opacity: 0 })); wake.renderOrder = 2; scene.add(wake); wakeT.flipY = true;
  // güvertedeki araçlar (yan şeritler; orta şerit oyuncuya kalır)
  const cargo = new THREE.Group(); ship.add(cargo);
  const blobG = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), blobM = new THREE.MeshBasicMaterial({ map: makeCarShadow(), transparent: true, depthWrite: false });
  { const defs = CAR_DEFS.filter((d) => !d.bike), cols = ['#c9ccd1', '#1f3a5f', '#7a1f22', '#e8e6df', '#2b2d31', '#5b6b52'];
    [[-3.9, -12], [-3.9, -4.4], [-3.9, 5], [3.9, -8.6], [3.9, 1.4], [3.9, 11]].slice(0, quality === 'low' ? 3 : 6).forEach(([x, z], k) => { const d = defs[(k * 3 + 1) % defs.length], c = buildCar(d, { detail: 'low', paint: cols[k] }); if (c.optimize) c.optimize(); c.group.position.set(x, 0.02, z); c.group.traverse((o) => { if (o.isMesh) o.castShadow = false; }); const bl = new THREE.Mesh(blobG, blobM); bl.scale.set(d.Wd * 1.42, 1, d.L * 1.2); bl.position.y = 0.03; c.group.add(bl); cargo.add(c.group); }); }

  // ---------- iskeleler ----------
  const qb = new Batch(), marks = [];
  docks.forEach((D, k) => {
    const P = (d, s, y) => [D.x + D.nx * d + D.tx * s, y, D.z + D.nz * d + D.tz * s], add = (m, w, h, l, d, s, y, rx = 0) => { const p = P(d, s, y); qb.add(m, new THREE.BoxGeometry(w, h, l), mtx(p[0], p[1], p[2], D.h, 1, 1, 1, rx)); };
    const pitch = Math.atan2(-(DECK - 0.1), RAMP), L = Math.hypot(RAMP, DECK) + 0.2;
    add(mt.steel, 7, 0.36, L, RAMP / 2, 0, DECK / 2 - 0.1, pitch); for (let j = 1; j < 20; j++) { const t = j / 20; add(mt.black, 6, 0.05, 0.12, RAMP * t, 0, lerp(0.1, DECK + 0.1, t), pitch); }
    for (const s of [-1, 1]) {
      add(mt.yellow, 0.16, 0.9, L, RAMP / 2, s * 3.45, DECK / 2 + 0.55, pitch); for (const d of [RAMP + 1, RAMP + 12]) { const p = P(d, s * 8.6, M.WATER_Y + 1); qb.add(mt.concrete, new THREE.CylinderGeometry(0.75, 0.85, 9, 12), mtx(...p)); const c = P(d, s * 8.6, M.WATER_Y + 5.6); qb.add(mt.yellow, new THREE.CylinderGeometry(0.95, 0.95, 0.35, 12), mtx(...c)); const f = P(d, s * 7.7, M.WATER_Y + 2); qb.add(mt.black, new THREE.CylinderGeometry(0.28, 0.28, 3, 8), mtx(...f)); }
      const c = P(-1.4, s * 4.4, 2.7); qb.add(mt.steel, new THREE.CylinderGeometry(0.13, 0.16, 5.4, 8), mtx(...c));
      add(mt.white, 0.14, 0.02, 7.4, -5.2, s * 2.1, 0.09); }
    add(mt.white, 4.2, 0.02, 0.35, -1.7, 0, 0.09); add(mt.steel, 9, 0.22, 0.22, -1.4, 0, 5.4);
    const other = docks[1 - k].name, tx = canvasTex(1024, 192, (g, w, h) => { g.fillStyle = '#0d3b66'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = '800 74px Arial'; g.fillText(`ARABALI VAPUR  ➜  ${other.toLocaleUpperCase('tr-TR')}`, w / 2, 74, w - 60); g.fillStyle = '#ffc531'; g.font = '700 44px Arial'; g.fillText(`Sarı alanda dur · ₺${FARE}`, w / 2, 142); });
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 1.55), lampLit(new THREE.MeshStandardMaterial({ map: tx, roughness: 0.5, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.12 }))), sp = P(-1.56, 0, 4.55); sg.position.set(...sp); sg.rotation.y = D.h + Math.PI; scene.add(sg); marks.push(sg);
    const zn = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 6.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc531, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })), zp = P(WAIT, 0, 0.1); zn.position.set(...zp); zn.rotation.y = D.h; scene.add(zn); marks.push(zn); D.zone = zn; D.wx = zp[0]; D.wz = zp[2];
  });
  qb.build(scene);

  // ---------- sefer ----------
  const W0 = mt.white.color.clone(), Y0 = mt.yellow.color.clone(); deckMat.emissiveMap = deckMat.map;
  const F = { ship, docks, u: 0, to: 0, k0: 0, t: 1, flap: 1, moving: false, pose: bez(0, {}), len, DUR, DECK, spd: 0 };
  const place = (time) => {
    bez(F.u, F.pose); const bob = Math.sin(time * 1.1) * 0.07;
    ship.position.set(F.pose.x, DECK + bob, F.pose.z); ship.rotation.y = F.pose.h; ship.rotation.z = Math.sin(time * 0.8) * 0.006; ship.rotation.x = Math.sin(time * 0.63) * 0.003;
    const rest = Math.atan2(DECK, RAMP), up = -1.25, atA = F.u < 0.001, atB = F.u > 0.999; flaps[0].rotation.x = lerp(up, rest, atA ? F.flap : 0); flaps[1].rotation.x = lerp(up, rest, atB ? F.flap : 0);
    const dir = F.to ? 1 : -1; wake.visible = F.spd > 0.5; if (wake.visible) { wake.material.opacity = clamp(F.spd / 14, 0, 1) * 0.7; wake.position.set(F.pose.x - Math.sin(F.pose.h) * HL * 0.8 * dir, M.WATER_Y + 0.16, F.pose.z - Math.cos(F.pose.h) * HL * 0.8 * dir); wake.rotation.y = F.pose.h + (dir > 0 ? 0 : Math.PI); }
  };
  F.docked = (k) => F.t >= 1 && F.to === k;
  F.go = (k) => { if (F.to === k) return; F.to = k; F.t = 0; F.wait = 1.6; };
  F.snap = (k) => { F.to = k; F.u = k; F.t = 1; F.flap = 1; F.spd = 0; };
  F.eta = () => Math.ceil((1 - F.t) * DUR + (F.wait || 0));
  // vapur, binen yokken oyuncunun yakasına gider; uzaktaysa beklemeden orada belirir
  F.update = (dt, time, v, riding) => {
    if (!riding && v) { const k = M.sideOf(v.x, v.z) < 0 ? 0 : 1; if (F.to !== k && F.t >= 1) { const far = Math.min(...docks.map((d) => Math.hypot(d.x - v.x, d.z - v.z))) > 420; if (far) F.snap(k); else F.go(k); } }
    if (F.t < 1) {
      if (F.wait > 0) { F.wait -= dt; F.flap = Math.max(0, F.flap - dt * 0.8); F.spd = 0; }
      else { const o = F.u; F.t = Math.min(1, F.t + dt / DUR); const s = smooth(F.t); F.u = F.to ? s : 1 - s; F.spd = dt > 0 ? Math.abs(F.u - o) * len / dt : 0; }
    } else { F.spd = 0; F.flap = Math.min(1, F.flap + dt * 0.8); }
    place(time); const nk = Math.min(1, F.night || 0); if (nk !== F.nk) { F.nk = nk; mt.glass.emissiveIntensity = nk * 0.8; mt.white.color.copy(W0).multiplyScalar(1 - nk * 0.62); mt.white.emissive.setRGB(0.062 * nk, 0.052 * nk, 0.040 * nk); mt.yellow.color.copy(Y0).multiplyScalar(1 - nk * 0.5); deckMat.emissive.setRGB(0.30 * nk, 0.27 * nk, 0.22 * nk); } // gece: far altında beyaz boya patlamasın, güverte lambaları içeriyi aydınlatsın const near = v && Math.hypot(F.pose.x - v.x, F.pose.z - v.z) < 300; cargo.visible = !!near;
    const pulse = 0.22 + 0.16 * (0.5 + 0.5 * Math.sin(time * 4)); for (const d of docks) d.zone.material.opacity = pulse;
  };
  F.zoneAt = (x, z) => docks.findIndex((d) => { const dx = x - d.wx, dz = z - d.wz, a = dx * d.nx + dz * d.nz, s = dx * d.tx + dz * d.tz; return Math.abs(a) < 3.6 && Math.abs(s) < 2.6; });
  F.near = (x, z) => docks.findIndex((d) => Math.hypot(x - d.x, z - d.z) < 55);

  // ---------- oyuncunun yolculuğu ----------
  F.begin = (k) => ({ from: k, to: 1 - k, ph: 'board', d: WAIT, v: 0, t: 0, view: 0 });
  // araç konumunu ve hızını ilerletir; biten aşamada olay döner: 'aboard' | 'arrived' | 'done'
  F.ride = (R, dt, veh, time) => {
    R.t += dt; let ev = null; const half = veh.L * 0.34;
    if (R.ph === 'board' || R.ph === 'leave') {
      const out = R.ph === 'leave', goal = out ? WAIT - 1.2 : DOCK_D, rem = Math.abs(goal - R.d); R.v = Math.min(R.v + 2.6 * dt, 6, Math.sqrt(2 * 2.2 * rem) + 0.15);
      R.d += Math.sign(goal - R.d) * Math.min(rem, R.v * dt); const D = docks[out ? R.to : R.from], sg = out ? -1 : 1;
      const yf = heightAt(R.d + half * sg), yr = heightAt(R.d - half * sg); veh.x = D.x + D.nx * R.d; veh.z = D.z + D.nz * R.d; veh.y = (yf + yr) / 2 + (R.d > RAMP ? ship.position.y - DECK : 0); veh.slope = Math.atan2(yf - yr, half * 2); veh.h = D.h + (out ? Math.PI : 0);
      if (rem < 0.06) { if (out) ev = 'done'; else { R.ph = 'sail'; R.v = 0; F.go(R.to); ev = 'aboard'; } }
    } else {
      R.v = 0; veh.x = F.pose.x; veh.z = F.pose.z; veh.y = ship.position.y; veh.slope = 0; veh.h = F.pose.h + (R.to ? 0 : Math.PI);
      if (F.docked(R.to) && F.flap >= 1) { R.ph = 'leave'; R.d = DOCK_D; ev = 'arrived'; }
    }
    veh.vf = R.v; veh.vs = 0; veh.vx = Math.sin(veh.h) * R.v; veh.vz = Math.cos(veh.h) * R.v; veh.accLong = veh.accLat = veh.yaw = veh.steerA = veh.impact = veh.skid = veh.drift = 0; veh.air = false; veh.vy = 0; veh.nitroOn = false; veh.gear = 1; veh.rpm = 900 + R.v * 260; return ev;
  };
  // Boğaz'ı güneyden gören kamera: köprü, Kız Kulesi ve iki yakanın silueti arkada
  const cp = new THREE.Vector3(), cl = new THREE.Vector3();
  F.camera = (portrait) => { const a = lerp(0.95, -0.95, F.u), r = portrait ? 74 : 56; cp.set(F.pose.x + Math.sin(a) * r, M.WATER_Y + 13 + Math.sin(F.u * Math.PI) * 5, F.pose.z + Math.cos(a) * r); cl.set(F.pose.x, M.WATER_Y + 7, F.pose.z); return { pos: cp, look: cl, fov: portrait ? 66 : 50 }; };
  F.finish = (R) => { F.snap(R.to); R.ph = 'leave'; R.d = DOCK_D; R.v = 0; }; // "geç" düğmesi
  F.update(0, 0, null, true); return F;
}
