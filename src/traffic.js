// Trafik araçları (yol şeritlerini izler) ve yarış rakipleri (fizikli yapay zekâ)
import * as THREE from 'three';
import { CAR_DEFS, trafficCar, paintMaterial, buildCar } from './carmodel.js';
import { paths, samplePath, projectOnPath } from './map.js';
import { Vehicle } from './vehicle.js';
import { buildBus, buildDolmus, bigVehicleMats } from './bigvehicles.js';
import { makeCarShadow } from './textures.js';
import { clamp, damp, wrapAngle, mulberry32 } from './util.js';

const COLORS = ['#e9ecef', '#1b1d22', '#6c757d', '#9e2a2b', '#355070', '#adb5bd', '#2a9d8f', '#8d6e63', '#0b3d91', '#f1f3f5'];
const V_UP = new THREE.Vector3(0, 1, 0);
const matCache = new Map();
const paintFor = (hex) => { if (!matCache.has(hex)) matCache.set(hex, paintMaterial(hex)); return matCache.get(hex); };

const FAR = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? 270 : 380;
export class Traffic {
  constructor(scene, quality) {
    this.scene = scene; this.cars = [];
    const rnd = mulberry32(77);
    const defs = Object.fromEntries(CAR_DEFS.map((d) => [d.id, d]));
    let k = 0;
    for (const lane of paths.traffic) {
      const n = quality === 'low' ? Math.max(1, Math.floor(lane.n / 2)) : quality === 'high' ? Math.ceil(lane.n * 1.5) : lane.n; // yüksek kalitede daha yoğun İstanbul trafiği
      for (let i = 0; i < n; i++) {
        k++;
        const r = rnd();
        const s0 = (i / n) * lane.path.len + rnd() * 20;
        // İstanbul trafiği: İETT otobüsleri, sarı dolmuşlar, bolca sarı taksi
        if (r < 0.1 || (r < 0.2 && quality !== 'low')) {
          const big = r < 0.1 ? buildBus(rnd() < 0.6 ? 'red' : 'yellow') : buildDolmus();
          scene.add(big.group);
          const isBus = big.kind === 'bus';
          this.cars.push({
            lane, s: s0, speed: lane.speed, mesh: big, def: null, L: isBus ? 15.3 : 5.9, len: big.L, radius: isBus ? 1.35 : 1.05,
            x: 0, z: 0, h: 0, vx: 0, vz: 0, bx: 0, bz: 0, hornT: 0, cruise: lane.speed * (isBus ? 0.72 : 0.95 + rnd() * 0.2), big: big.kind,
          });
          continue;
        }
        const def = r < 0.42 ? defs.taxi : r < 0.52 ? defs.suv : r < 0.63 ? defs.hatch : r < 0.77 ? defs.bozkir : r < 0.86 ? defs.pasa : r < 0.91 ? defs.classic : r < 0.96 ? defs.tosbaga : defs.gt;
        const hex = def.id === 'taxi' ? def.paints[0] : COLORS[Math.floor(rnd() * COLORS.length)];
        const car = trafficCar(def, paintFor(hex), hex);
        scene.add(car.group);
        this.cars.push({
          lane, s: s0, speed: lane.speed, mesh: car, def, L: def.L, len: def.L, radius: def.Wd / 2 + 0.05,
          x: 0, z: 0, h: 0, vx: 0, vz: 0, bx: 0, bz: 0, hornT: 0, cruise: lane.speed * (0.85 + rnd() * 0.3),
        });
      }
    }
    // Motorlar: geniş yollarda iki şeridin arasından süzülür; kuryeler, gezginler
    const BK = [['marti', 3, 0xc8202a, '#e9e3d2'], ['karayel', 1, null, '#2b3a4d'], ['marti', 0, 0x1f7a4a, '#16181c'], ['efe', 2, null, '#7a1420'], ['poyraz', 0, null, '#123c9c'], ['marti', 1, null, '#7fb7b2']];
    let bi = 0; const groups = new Map();
    for (const lane of paths.traffic) { if (!groups.has(lane.path)) groups.set(lane.path, []); groups.get(lane.path).push(lane); }
    for (const [path, ls] of groups) {
      const wide = ls.length > 1 && Math.abs(ls[0].lane - ls[1].lane) > 3, nB = quality === 'low' ? (wide ? 1 : 0) : wide ? 3 : 1;
      if (!nB) continue;
      const bl = { path, lane: wide ? (ls[0].lane + ls[1].lane) / 2 : ls[0].lane + 1.15, speed: ls[0].speed };
      for (let i = 0; i < nB; i++) {
        const [id, look, bxc, hex] = BK[bi++ % BK.length], def = defs[id], car = trafficCar(def, paintFor(hex), hex, look, bxc);
        scene.add(car.group);
        this.cars.push({ lane: bl, s: ((i + 0.35) / nB) * path.len + rnd() * 30, speed: bl.speed, mesh: car, def, L: def.L, len: def.L, radius: def.Wd / 2, x: 0, z: 0, h: 0, vx: 0, vz: 0, bx: 0, bz: 0, hornT: 0, cruise: bl.speed * (1.02 + rnd() * 0.25), bike: true, lean: 0 });
      }
    }
    // Şerit gruplarına göre sırala (önündeki aracı bulmak için)
    this.byLane = new Map();
    for (const c of this.cars) { if (!this.byLane.has(c.lane)) this.byLane.set(c.lane, []); this.byLane.get(c.lane).push(c); }
    // araçların altında yumuşak temas gölgesi (tek çizim)
    const sg = new THREE.PlaneGeometry(1, 1); sg.rotateX(-Math.PI / 2);
    this.blob = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ map: makeCarShadow(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), this.cars.length);
    this.blob.frustumCulled = false; this.blob.renderOrder = 1; this.m4 = new THREE.Matrix4(); this.q4 = new THREE.Quaternion(); this.v4 = new THREE.Vector3(); this.s4 = new THREE.Vector3(); scene.add(this.blob);
    this.update(0, []);
  }
  // trafiksiz modlar (drift yarışması, iki kişilik yarış): araçlar listeden çıkar, hiçbir sistem onları görmez
  setEnabled(on) {
    if (on === !this.parked) return;
    if (!on) { this.parked = { cars: this.cars, byLane: this.byLane }; this.setVisible(false); this.cars = []; this.byLane = new Map(); }
    else { Object.assign(this, this.parked); this.parked = null; this.setVisible(true); }
  }
  setVisible(v) { this.shown = v; this.blob.visible = v; for (const c of this.cars) c.mesh.group.visible = v; }
  update(dt, obstacles) {
    if (this.night !== this._night) { this._night = this.night; for (const m of bigVehicleMats()) m.emissiveIntensity = (this.night || 0) * 1.2; }
    for (const [lane, arr] of this.byLane) {
      arr.sort((a, b) => a.s - b.s);
      const L = lane.path.len;
      for (let i = 0; i < arr.length; i++) {
        const c = arr[i];
        let target = c.cruise, near = false;
        if (arr.length > 1) {
          const ahead = arr[(i + 1) % arr.length];
          let gap = (ahead.s - c.s + L) % L - (ahead.len + c.len) / 2 + 4.4;
          if (gap < 14) target = Math.min(target, Math.max(0, (gap - 6) * 1.2));
        }
        const fx = Math.sin(c.h), fz = Math.cos(c.h);
        for (const o of obstacles) {
          const dx = o.x - c.x, dz = o.z - c.z;
          const along = dx * fx + dz * fz, side = Math.abs(-dx * fz + dz * fx);
          if (along > 0 && along < 20 + c.len / 2 && side < (c.bike ? 1.5 : 2.8) + (c.big === 'bus' ? 0.4 : 0)) { target = Math.min(target, Math.max(0, (along - 6) * 0.9)); c.hornT = Math.max(c.hornT, along < 9 ? 1 : 0); if (along < 9 && c.speed < 1) near = true; }
        }
        if (this.stopAhead) { const d = this.stopAhead(c.x, c.z, fx, fz); if (d != null) target = Math.min(target, Math.max(0, (d - 1) * 0.9)); }
        // burun buruna kalınca sonsuza kadar beklemez: 1,6 sn sonra korna çalıp geri çekilir, sonra yanından geçer
        c.block = near ? (c.block || 0) + dt : Math.max(0, (c.block || 0) - dt * 0.5);
        if (c.block > 1.6 && !(c.back > 0)) { const bh = arr[(i - 1 + arr.length) % arr.length]; c.back = arr.length > 1 && bh !== c && (c.s - bh.s + L) % L < 12 ? 0.01 : 2.2; c.hornT = 1; c.block = 0; if (c.back < 1) c.slip = 5; }
        if (c.slip > 0) { c.slip -= dt; c.bx += Math.cos(c.h) * -5 * dt; c.bz += Math.sin(c.h) * 5 * dt; target = Math.max(target, 3); }
        if (c.back > 0) { c.back -= dt; target = -3.4; if (c.back <= 0) c.slip = 4; }
        const a = target > c.speed ? 3 : 9;
        c.speed = Math.max(c.back > 0 ? -3.4 : 0, c.speed + clamp(target - c.speed, -a * dt, a * dt));
        c.s = (c.s + c.speed * dt + L) % L;
        const p = samplePath(lane.path, c.s, lane.lane);
        const p2 = samplePath(lane.path, c.s + (c.big === 'bus' ? 5 : 2.5), lane.lane);
        c.bx = damp(c.bx, 0, 1.5, dt); c.bz = damp(c.bz, 0, 1.5, dt);
        const nx = p.x + c.bx, nz = p.z + c.bz;
        if (dt > 0) { c.vx = (nx - c.x) / dt; c.vz = (nz - c.z) / dt; }
        c.x = nx; c.z = nz;
        const h0 = c.h; c.h = Math.atan2(p2.x - p.x, p2.z - p.z);
        const g = c.mesh.group, F = this.focus;
        if (F && this.shown !== false) g.visible = Math.abs(F.x - c.x) < FAR && Math.abs(F.z - c.z) < FAR; // çok uzaktaki araç çizilmez
        const gy = this.groundAt ? this.groundAt(c.x, c.z) : 0;
        g.position.set(c.x, gy, c.z); g.rotation.y = c.h;
        if (c.bike && dt > 0) { c.lean = damp(c.lean, clamp(-wrapAngle(c.h - h0) / dt * c.speed / 9.81, -0.6, 0.6), 5, dt); g.rotation.z = c.lean; }
        for (const w of c.mesh.wheels) {
          w.spin.rotation.x += (c.speed / c.mesh.dims.R) * dt * (w.side > 0 ? 1 : -1);
        }
        c.hornT = Math.max(0, c.hornT - dt);
      }
    }
    const up = V_UP; this.cars.forEach((c, i) => { this.q4.setFromAxisAngle(up, c.h); this.blob.setMatrixAt(i, this.m4.compose(this.v4.set(c.x, 0.055, c.z), this.q4, this.s4.set(c.radius * 2 * (c.bike ? 1.5 : 1.38), 1, c.len * (c.big === 'bus' ? 0.88 : 1.2)))); });
    this.blob.instanceMatrix.needsUpdate = true;
  }
}

// Yarış rakibi: oyuncu ile aynı fizik, yolu izleyen sürücü
// Yarış yapay zekâsı: yol çizgisini izle, ileride virajlar için fren mesafesine göre hız seç.
// (Oyun içindeki rakipler ve tools/autopilot.mjs aynı kodu kullanır.)
export function racerControl(v, P, s, lateral, others, rubber = 1) {
  const sp = Math.abs(v.vf);
  let lat = lateral;
  for (const o of others) {
    if (o === v) continue;
    const dx = o.x - v.x, dz = o.z - v.z;
    const fx = Math.sin(v.h), fz = Math.cos(v.h);
    const along = dx * fx + dz * fz, side = -dx * fz + dz * fx;
    if (along > 0 && along < 16 && Math.abs(side) < 2.6) lat += side > 0 ? -2.2 : 2.2;
  }
  lat = clamp(lat, -4.5, 4.5);
  // Geometrik takip (pure pursuit): hedef noktaya giden yayın eğriliğini direksiyon açısına çevir
  const tp = samplePath(P, s + Math.max(7, sp * 0.5), lat);
  const tx = tp.x - v.x, tz = tp.z - v.z;
  const err = wrapAngle(Math.atan2(tx, tz) - v.h);
  const kappa = (2 * Math.sin(err)) / Math.max(4, Math.hypot(tx, tz));
  const aMax = v.s.grip * 1.65 * (v.gripMul || 1);
  const maxSteer = Math.min(v.s.steer, Math.atan((aMax * v.s.wb) / Math.max(sp * sp, 1)));
  const steer = clamp(-Math.atan(kappa * v.s.wb) / maxSteer, -1, 1);
  // İzin verilen hız: her ileri noktadaki viraj hızına fren mesafesiyle ulaşılabilmeli
  const aLat = Math.min(13, v.s.grip * 1.65 * 0.85), decel = v.s.brake * 0.65;
  let target = v.s.maxSpeed * rubber;
  for (let d = 0; d <= 110; d += 8) {
    const a = samplePath(P, s + d), b = samplePath(P, s + d + 10);
    const c = Math.abs(wrapAngle(Math.atan2(b.dx, b.dz) - Math.atan2(a.dx, a.dz))) / 10;
    const vC = Math.sqrt(aLat / Math.max(c, 0.0015));
    target = Math.min(target, Math.sqrt(vC * vC + 2 * decel * Math.max(0, d - 6)));
  }
  return { steer, thr: sp < target ? 1 : 0, brk: sp > target + 3 ? 1 : 0, err, target };
}

export class Racer {
  constructor(scene, def, hex, lateral, skill, name) {
    this.def = def; this.name = name;
    this.veh = new Vehicle(def);
    this.veh.s = { ...def.stats, maxSpeed: def.stats.maxSpeed * skill, accel: def.stats.accel * (0.92 + skill * 0.08) };
    this.car = buildCar(def, { detail: 'low', paint: hex });
    this.car.optimize();
    this.car.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(this.car.group);
    this.lateral = lateral; this.skill = skill; this.sHint = 0; this.lap = 0; this.progress = 0; this.finished = false;
    this.path = paths.race; this.stuckT = 0; this.color = hex;
  }
  place(s, lat) {
    const p = samplePath(this.path, s, lat);
    this.veh.reset(p.x, p.z, Math.atan2(p.dx, p.dz));
    this.sHint = s; this.prevS = ((s % this.path.len) + this.path.len) % this.path.len; this.lap = s < 0 ? -1 : 0;
  }
  drive(dt, rubber, others) {
    const v = this.veh, P = this.path;
    const pr = projectOnPath(P, v.x, v.z, this.sHint, 30);
    // tur sayımı
    if (this.prevS > P.len * 0.8 && pr.s < P.len * 0.2) this.lap++;
    if (this.prevS < P.len * 0.2 && pr.s > P.len * 0.8) this.lap--;
    this.prevS = pr.s; this.sHint = pr.s;
    this.progress = this.lap * P.len + pr.s;
    const { steer, thr, brk, err } = racerControl(v, P, pr.s, this.lateral, others, rubber);
    const sp = Math.abs(v.vf);
    let throttle = thr, brake = brk;
    // takılma kurtarma
    if (sp < 2 && !this.finished) this.stuckT += dt; else this.stuckT = Math.max(0, this.stuckT - dt);
    if (this.stuckT > 2.5) { this.place(pr.s + 4, 0); this.stuckT = 0; }
    if (this.finished) { throttle = 0; brake = sp > 1 ? 0.5 : 0; }
    this.input = { throttle, brake, steer, handbrake: false, nitro: rubber > 1.03 && sp > 20 && Math.abs(err) < 0.1 };
  }
  get x() { return this.veh.x; } get z() { return this.veh.z; } get h() { return this.veh.h; }
  get L() { return this.veh.L; } get radius() { return this.veh.radius; } get vx() { return this.veh.vx; } get vz() { return this.veh.vz; }
}
