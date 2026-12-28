// Prosedürel 3D araç modelleri.
// Gövde: kesitlerden "loft" (süper-elips kesitler), çamurluklarda gerçek kemer boşlukları.
// Farlar, stoplar, plakalar, şeritler: gövde yüzeyine ışın atılarak (raycast) yapıştırılır.
import * as THREE from 'three';
import { GB, Batch, mtx } from './geom.js';
import { curve, lerp, clamp } from './util.js';
import * as T from './textures.js';
import { buildOpenings } from './carparts.js';
import { lampLit } from './atmos.js';

export const CAR_DEFS = [
  {
    id: 'gt', name: 'Boğaz GT', tag: 'Süper spor', desc: 'Alçak ve geniş. Yüksek hız, güçlü fren, virajda yapışır.',
    L: 4.55, Wd: 1.98, wheelR: 0.35, wheelW: 0.29, axF: 0.2, axR: 0.79,
    paints: ['#b3121b', '#eef0f2', '#0f2a5c', '#f2b705', '#1b1d22', '#11806a'],
    body: {
      top: [[0, 0.52], [0.03, 0.62], [0.08, 0.73], [0.17, 0.87], [0.23, 0.88], [0.3, 0.84], [0.4, 0.88], [0.62, 0.9], [0.75, 0.95], [0.86, 0.95], [0.95, 0.9], [1, 0.78]],
      width: [[0, 0.62], [0.02, 0.8], [0.06, 0.9], [0.16, 0.99], [0.22, 1], [0.36, 0.94], [0.55, 0.94], [0.74, 1], [0.84, 0.99], [0.94, 0.92], [1, 0.8]],
      bottom: 0.19, n: 3.2,
    },
    cabin: { a: 0.3, b: 0.87, ws: 0.25, rw: 0.36, roof: 1.25, wBot: 0.84, wTop: 0.58, n: 3.0 },
    head: { type: 'slim', xs: [0.52, 0.78], y: 0.69, h: 0.075 },
    tail: { type: 'bar', x: 0.86, y: 0.82, h: 0.06 },
    grille: { y: 0.33, w: 0.72, h: 0.14 }, plateY: 0.44, plateRY: 0.56,
    rim: 'spokes', rimColor: 0x2a2c30, caliper: 0xd62828, exhaust: 'quad',
    extras: ['spoiler', 'splitter', 'diffuser', 'drl'],
    stats: { maxSpeed: 76, accel: 11.5, grip: 9.5, brake: 18, steer: 0.5, mass: 1350, wb: 2.68, drift: 0.85 },
  },
  {
    id: 'taxi', name: 'Sarı Taksi', tag: 'İstanbul klasiği', desc: 'Şehrin ritmi. Dengeli, çevik ve dayanıklı. Taksi görevlerinin yıldızı.',
    L: 4.6, Wd: 1.82, wheelR: 0.32, wheelW: 0.24, axF: 0.19, axR: 0.78,
    paints: ['#f6c800', '#f5f5f5', '#2b2d42', '#8d99ae', '#9e2a2b', '#1d3557'],
    body: {
      top: [[0, 0.64], [0.03, 0.74], [0.08, 0.8], [0.2, 0.86], [0.3, 0.88], [0.36, 0.91], [0.7, 0.95], [0.8, 0.97], [0.9, 0.97], [0.97, 0.93], [1, 0.82]],
      width: [[0, 0.74], [0.03, 0.88], [0.1, 0.97], [0.2, 1], [0.8, 1], [0.92, 0.97], [0.98, 0.9], [1, 0.82]],
      bottom: 0.22, n: 4.2,
    },
    cabin: { a: 0.31, b: 0.79, ws: 0.17, rw: 0.15, roof: 1.47, wBot: 0.9, wTop: 0.7, n: 3.6, pillar: 0.56 },
    head: { type: 'rect', xs: [0.5, 0.8], y: 0.7, h: 0.13 },
    tail: { type: 'rect', xs: [0.55, 0.86], y: 0.82, h: 0.12 },
    grille: { y: 0.55, w: 0.7, h: 0.14 }, plateY: 0.42, plateRY: 0.58,
    rim: 'five', rimColor: 0xb9bec4, caliper: 0x333333, exhaust: 'single',
    extras: ['taxi', 'drl'],
    stats: { maxSpeed: 54, accel: 6.5, grip: 8, brake: 13, steer: 0.6, mass: 1300, wb: 2.68, drift: 0.7 },
  },
  {
    id: 'suv', name: 'Kartal SUV', tag: 'Arazi canavarı', desc: 'Ağır ve sağlam. Çarpışmalarda üstün, yağmurda ve karda güvenli.',
    L: 4.85, Wd: 2.0, wheelR: 0.41, wheelW: 0.3, axF: 0.19, axR: 0.8,
    paints: ['#1b1d22', '#e9ecef', '#3a5a40', '#6c757d', '#7f1d1d', '#355070'],
    body: {
      top: [[0, 0.86], [0.03, 0.97], [0.08, 1.05], [0.2, 1.11], [0.32, 1.13], [0.85, 1.16], [0.95, 1.14], [1, 1.0]],
      width: [[0, 0.8], [0.03, 0.92], [0.1, 0.99], [0.2, 1], [0.85, 1], [0.95, 0.97], [1, 0.88]],
      bottom: 0.34, n: 5,
    },
    cabin: { a: 0.32, b: 0.965, ws: 0.15, rw: 0.06, roof: 1.8, wBot: 0.92, wTop: 0.8, n: 4.4, pillar: 0.6 },
    head: { type: 'rect', xs: [0.52, 0.86], y: 0.96, h: 0.13 },
    tail: { type: 'vert', x: 0.86, y: 1.1, h: 0.3, w: 0.12 },
    grille: { y: 0.82, w: 0.92, h: 0.26 }, plateY: 0.6, plateRY: 0.75,
    rim: 'offroad', rimColor: 0x3d4045, caliper: 0x444444, exhaust: 'dual',
    extras: ['rails', 'cladding'],
    stats: { maxSpeed: 55, accel: 6.8, grip: 7.6, brake: 12.5, steer: 0.52, mass: 2100, wb: 2.9, drift: 0.55 },
  },
  {
    id: 'classic', name: 'Anadolu 74', tag: 'Nostalji', desc: "70'lerin İstanbul sokaklarından. Krom tamponlar, yuvarlak farlar, bol drift.",
    L: 4.3, Wd: 1.7, wheelR: 0.31, wheelW: 0.2, axF: 0.2, axR: 0.78,
    paints: ['#e9d8a6', '#94d2bd', '#ae2012', '#005f73', '#ee9b00', '#f8f9fa'],
    body: {
      top: [[0, 0.72], [0.02, 0.8], [0.06, 0.84], [0.3, 0.86], [0.34, 0.88], [0.72, 0.9], [0.94, 0.9], [0.98, 0.86], [1, 0.78]],
      width: [[0, 0.88], [0.02, 0.96], [0.06, 1], [0.94, 1], [0.98, 0.96], [1, 0.9]],
      bottom: 0.24, n: 6,
    },
    cabin: { a: 0.34, b: 0.76, ws: 0.13, rw: 0.11, roof: 1.4, wBot: 0.9, wTop: 0.78, n: 4.8, pillar: 0.55 },
    head: { type: 'round', xs: [0.62, 0.8], y: 0.7, r: 0.075 },
    tail: { type: 'rect', xs: [0.6, 0.88], y: 0.76, h: 0.1 },
    grille: { y: 0.7, w: 0.95, h: 0.16 }, plateY: 0.48, plateRY: 0.5,
    rim: 'classic', rimColor: 0xd9dde2, caliper: 0x444444, exhaust: 'single',
    extras: ['chrome'],
    stats: { maxSpeed: 46, accel: 5.2, grip: 6.4, brake: 10.5, steer: 0.62, mass: 1050, wb: 2.5, drift: 1.0 },
  },
  {
    id: 'hatch', name: 'Turbo Hatch', tag: 'Sıcak hatchback', desc: 'Hafif ve çevik. Dar sokaklarda bıçak gibi, drift için ideal.',
    L: 4.1, Wd: 1.82, wheelR: 0.32, wheelW: 0.25, axF: 0.17, axR: 0.82,
    paints: ['#1f6feb', '#e63946', '#f1faee', '#ffb703', '#2b2d42', '#8338ec'],
    body: {
      top: [[0, 0.62], [0.03, 0.72], [0.08, 0.8], [0.2, 0.86], [0.3, 0.9], [0.36, 0.93], [0.9, 0.98], [0.96, 0.97], [1, 0.9]],
      width: [[0, 0.72], [0.03, 0.88], [0.1, 0.98], [0.18, 1], [0.82, 1], [0.94, 0.97], [1, 0.88]],
      bottom: 0.2, n: 4,
    },
    cabin: { a: 0.33, b: 0.975, ws: 0.21, rw: 0.07, roof: 1.44, wBot: 0.9, wTop: 0.7, n: 3.6, roofBlack: true },
    head: { type: 'rect', xs: [0.48, 0.82], y: 0.72, h: 0.11 },
    tail: { type: 'vert', x: 0.84, y: 0.98, h: 0.18, w: 0.16 },
    grille: { y: 0.38, w: 1.0, h: 0.2 }, plateY: 0.52, plateRY: 0.62,
    rim: 'spokes', rimColor: 0x1d1f22, caliper: 0x1f6feb, exhaust: 'dual',
    extras: ['roofSpoiler', 'drl'],
    stats: { maxSpeed: 63, accel: 8.6, grip: 8.8, brake: 15, steer: 0.64, mass: 1150, wb: 2.55, drift: 0.95 },
  },
  {
    id: 'ev', name: 'Rüzgar EV', tag: 'Elektrikli', desc: 'Sessiz ama ani. Elektrik motoru ilk metreden tam tork verir. Kariyerde Üsküdar kulübünü yen.',
    L: 4.6, Wd: 1.92, wheelR: 0.35, wheelW: 0.26, axF: 0.18, axR: 0.8, unlock: 'uskudar',
    paints: ['#e8eef2', '#2a9d8f', '#0b3d91', '#ff6b35', '#1b1d22', '#c0c7cf'],
    body: {
      top: [[0, 0.6], [0.03, 0.72], [0.08, 0.8], [0.2, 0.87], [0.3, 0.9], [0.4, 0.93], [0.75, 0.96], [0.9, 0.95], [0.97, 0.9], [1, 0.8]],
      width: [[0, 0.7], [0.03, 0.88], [0.1, 0.98], [0.2, 1], [0.8, 1], [0.93, 0.96], [1, 0.86]],
      bottom: 0.24, n: 3.6,
    },
    cabin: { a: 0.3, b: 0.93, ws: 0.24, rw: 0.22, roof: 1.5, wBot: 0.9, wTop: 0.66, n: 3.4, roofBlack: true },
    head: { type: 'slim', xs: [0.45, 0.82], y: 0.74, h: 0.05 },
    tail: { type: 'bar', x: 0.84, y: 0.9, h: 0.05 },
    grille: { y: 0.42, w: 0.5, h: 0.06 }, plateY: 0.48, plateRY: 0.62,
    rim: 'spokes', rimColor: 0x2b2e33, caliper: 0x2a9d8f, exhaust: 'none',
    extras: ['drl'],
    stats: { maxSpeed: 66, accel: 10.5, grip: 9.0, brake: 16, steer: 0.58, mass: 1750, wb: 2.8, drift: 0.7 },
  },
  {
    id: 'dolmus', name: 'Sarı Dolmuş', tag: 'Efsane', desc: 'İstanbul’un efsane sarı dolmuşu. Ağır, uzun ama bir o kadar eğlenceli. Kariyerde Beşiktaş kulübünü yen.',
    L: 5.4, Wd: 2.0, wheelR: 0.36, wheelW: 0.26, axF: 0.15, axR: 0.82, unlock: 'besiktas', doorR: 0.42,
    paints: ['#f5c400', '#f4f4f0', '#2b6e4f', '#1d3557', '#c8102e', '#f5c400'],
    body: {
      top: [[0, 0.74], [0.03, 0.86], [0.08, 0.98], [0.13, 1.06], [0.2, 1.08], [0.9, 1.1], [0.97, 1.08], [1, 1.0]],
      width: [[0, 0.84], [0.03, 0.94], [0.1, 1], [0.92, 1], [0.98, 0.97], [1, 0.92]],
      bottom: 0.3, n: 5.5,
    },
    cabin: { a: 0.12, b: 0.985, ws: 0.12, rw: 0.03, roof: 2.25, wBot: 0.96, wTop: 0.9, n: 5.5, pillar: 0.6 },
    head: { type: 'rect', xs: [0.55, 0.85], y: 0.8, h: 0.12 },
    tail: { type: 'vert', x: 0.88, y: 1.0, h: 0.32, w: 0.1 },
    grille: { y: 0.62, w: 0.8, h: 0.18 }, plateY: 0.45, plateRY: 0.6,
    rim: 'five', rimColor: 0xc4c8cc, caliper: 0x333333, exhaust: 'single',
    extras: ['dolmus'],
    stats: { maxSpeed: 47, accel: 5.8, grip: 7.0, brake: 11.5, steer: 0.52, mass: 2300, wb: 3.2, drift: 0.6 },
  },
  {
    id: 'v12', name: 'Sultan V12', tag: 'Hiper otomobil', desc: 'Boğaz’ın en hızlısı. 12 silindir, karbon gövde. Kariyerde Fatih kulübünü yen.',
    L: 4.75, Wd: 2.06, wheelR: 0.36, wheelW: 0.31, axF: 0.19, axR: 0.8, unlock: 'fatih',
    paints: ['#0d0d0f', '#d4a017', '#7a0019', '#e5e5e5', '#123c69', '#ff5f00'],
    body: {
      top: [[0, 0.46], [0.03, 0.56], [0.1, 0.68], [0.18, 0.8], [0.25, 0.82], [0.35, 0.78], [0.5, 0.8], [0.7, 0.88], [0.86, 0.9], [0.95, 0.86], [1, 0.74]],
      width: [[0, 0.6], [0.02, 0.8], [0.07, 0.92], [0.16, 1], [0.24, 1], [0.38, 0.9], [0.55, 0.92], [0.74, 1], [0.86, 0.99], [0.95, 0.92], [1, 0.8]],
      bottom: 0.17, n: 3.0,
    },
    cabin: { a: 0.32, b: 0.82, ws: 0.24, rw: 0.28, roof: 1.13, wBot: 0.8, wTop: 0.55, n: 2.8 },
    head: { type: 'slim', xs: [0.55, 0.82], y: 0.62, h: 0.06 },
    tail: { type: 'bar', x: 0.88, y: 0.8, h: 0.05 },
    grille: { y: 0.3, w: 0.8, h: 0.16 }, plateY: 0.4, plateRY: 0.52,
    rim: 'spokes', rimColor: 0xd4a017, caliper: 0xd4a017, exhaust: 'quad',
    extras: ['spoiler', 'splitter', 'diffuser', 'drl'],
    stats: { maxSpeed: 86, accel: 13.5, grip: 10.6, brake: 20, steer: 0.48, mass: 1400, wb: 2.76, drift: 0.8 },
  },
];

// ---------------- malzemeler ----------------
const shared = {};
function sharedMats() {
  if (shared.tire) return shared;
  shared.tire = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.88, side: THREE.DoubleSide });
  shared.black = new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.45, metalness: 0.3 });
  shared.plastic = new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.8 });
  shared.chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.08, metalness: 1 });
  shared.disc = new THREE.MeshStandardMaterial({ color: 0x7d7f82, roughness: 0.4, metalness: 0.85 });
  shared.well = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1 });
  shared.housing = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.2, metalness: 0.6 });
  shared.head = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3dc, emissiveIntensity: 0.9, roughness: 0.15 });
  shared.tail = new THREE.MeshStandardMaterial({ color: 0x3a0000, emissive: 0xff1208, emissiveIntensity: 0.7, roughness: 0.2 });
  shared.drl = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeef6ff, emissiveIntensity: 1.2, roughness: 0.2 });
  shared.policeBlue = new THREE.MeshStandardMaterial({ color: 0x1d4fb8, roughness: 0.35, metalness: 0.2 });
  shared.checker = new THREE.MeshStandardMaterial({ map: T.makeChecker(), roughness: 0.4 });
  shared.plate = new THREE.MeshStandardMaterial({ map: T.makePlate('34 IST 34'), roughness: 0.6, color: 0xc8c8c8 });
  const sign = T.makeTaxiSign();
  shared.taxiSign = new THREE.MeshStandardMaterial({ map: sign, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 0.5, roughness: 0.4 });
  const dsign = T.makeTaxiSign('DOLMUŞ');
  shared.dolmusSign = new THREE.MeshStandardMaterial({ map: dsign, emissive: 0xffffff, emissiveMap: dsign, emissiveIntensity: 0.5, roughness: 0.4 });
  shared.taxiBody = new THREE.MeshStandardMaterial({ color: 0xffd21a, emissive: 0xffc400, emissiveIntensity: 0.3, roughness: 0.4 });
  shared.glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, metalness: 0.2, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.3 });
  for (const k of ['tire', 'black', 'plastic', 'chrome', 'plate', 'checker', 'policeBlue']) lampLit(shared[k], { k: 0.8 });
  return shared;
}
// Metalik boya pulu: nesne uzayında sabit, bakış açısına göre parlayan küçük benekler (UV gerektirmez)
function addFlake(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFlakeP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlakeP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFlakeP;\nfloat flakeHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 cell = floor(vFlakeP * 160.0);
          float h = flakeHash(cell);
          float tw = flakeHash(cell + 7.31);
          vec3 vd = normalize(vViewPosition);
          float facing = pow(max(dot(normal, vd), 0.0), 3.0);
          float near = smoothstep(14.0, 4.0, length(vViewPosition));
          float glint = step(0.94, h) * smoothstep(0.7, 1.0, fract(tw + dot(vd, vec3(2.3, 1.7, 3.1)) * 0.6)) * near;
          totalEmissiveRadiance += diffuseColor.rgb * glint * facing * 0.16 + vec3(glint * facing * 0.03);
        }`);
  };
  m.customProgramCacheKey = () => 'paintFlake2';
  return m;
}
export function paintMaterial(hex) {
  return lampLit(addFlake(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(hex), metalness: 0.42, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.0 })), { k: 0.9 });
}
export function carMaterials() { return sharedMats(); }

// ---------------- loft ----------------
function se(phi, n) {
  const c = Math.cos(phi), s = Math.sin(phi);
  return [Math.sign(c) * Math.pow(Math.abs(c), 2 / n), Math.sign(s) * Math.pow(Math.abs(s), 2 / n)];
}

// Kesit fonksiyonu f(t) -> {z, ring:[[x,y],...]} ; uçlar yuvarlatılmış kapaklarla kapanır
function loft(stations, M, ringAt, endRound = 0.06) {
  const gb = new GB();
  const rings = [];
  const addRing = (z, pts, center) => rings.push({ z, pts, center });
  // Ön yuvarlama halkaları
  const first = ringAt(stations[0]), last = ringAt(stations[stations.length - 1]);
  const shrink = (r, k) => r.pts.map(([x, y]) => [r.center[0] + (x - r.center[0]) * k, r.center[1] + (y - r.center[1]) * k]);
  for (let k = 3; k >= 1; k--) {
    const a = (k / 4) * (Math.PI / 2);
    addRing(first.z + Math.sin(a) * endRound, shrink(first, Math.cos(a)), first.center);
  }
  for (const t of stations) { const r = ringAt(t); addRing(r.z, r.pts, r.center); }
  for (let k = 1; k <= 3; k++) {
    const a = (k / 4) * (Math.PI / 2);
    addRing(last.z - Math.sin(a) * endRound, shrink(last, Math.cos(a)), last.center);
  }
  const idx = rings.map((r) => r.pts.map(([x, y]) => gb.v(x, y, r.z, 0, 0, 0, 0, 0)));
  for (let k = 1; k < rings.length; k++) {
    const r = rings[k];
    for (let j = 0; j < M; j++) {
      const j2 = (j + 1) % M;
      const [x, y] = r.pts[j];
      gb.quad(idx[k - 1][j], idx[k - 1][j2], idx[k][j2], idx[k][j], x - r.center[0], y - r.center[1], 0);
    }
  }
  // kapaklar
  const fc = gb.v(rings[0].center[0], rings[0].center[1], rings[0].z + 0.002, 0, 0, 1, 0, 0);
  const lr = rings[rings.length - 1];
  const lc = gb.v(lr.center[0], lr.center[1], lr.z - 0.002, 0, 0, -1, 0, 0);
  for (let j = 0; j < M; j++) {
    const j2 = (j + 1) % M;
    gb.tri(fc, idx[0][j], idx[0][j2], 0, 0, 1);
    gb.tri(lc, idx[rings.length - 1][j], idx[rings.length - 1][j2], 0, 0, -1);
  }
  return { gb, rings, idx };
}

// ---------------- araç kurucu ----------------
// opts: { detail: 'high'|'low', paint: '#hex' }
export function buildCar(def, opts = {}) {
  const S = sharedMats();
  const high = opts.detail !== 'low';
  const M = high ? 44 : 20;
  const paintHex = opts.paint || def.paints[0];
  const paint = opts.paintMat || paintMaterial(paintHex);
  const L = def.L, HW = def.Wd / 2, R = def.wheelR;
  const zOf = (t) => L / 2 - t * L;
  const zF = zOf(def.axF), zRr = zOf(def.axR);
  const archR = R + 0.045;
  const B = def.body;
  const halfW = (t) => HW * curve(B.width, t);
  const topY = (t) => curve(B.top, t);
  const botY = (t) => {
    const z = zOf(t);
    let b = B.bottom + Math.max(0, 0.08 - Math.min(t, 1 - t)) * 1.2;
    for (const zw of [zF, zRr]) {
      const dz = z - zw;
      if (Math.abs(dz) < archR) b = Math.max(b, R + Math.sqrt(archR * archR - dz * dz));
    }
    return Math.min(b, topY(t) - 0.08);
  };
  // İstasyonlar: tekdüze + kemer kenarlarında yoğun
  const st = new Set();
  const NS = high ? 70 : 26;
  for (let i = 0; i <= NS; i++) st.add(+(i / NS).toFixed(5));
  for (const zw of [zF, zRr]) {
    const steps = high ? 22 : 8;
    for (let i = 0; i <= steps; i++) {
      const z = zw - archR - 0.01 + (i / steps) * (archR * 2 + 0.02);
      st.add(+((L / 2 - z) / L).toFixed(5));
      if (i === 0 || i === steps) { st.add(+((L / 2 - z - 0.012) / L).toFixed(5)); st.add(+((L / 2 - z + 0.012) / L).toFixed(5)); }
    }
  }
  const stations = [...st].filter((t) => t >= 0 && t <= 1).sort((a, b) => a - b);

  const bodyRing = (t) => {
    const hw = halfW(t), yt = topY(t), yb = botY(t);
    const mid = (yt + yb) / 2, hh = (yt - yb) / 2;
    const pts = [];
    for (let j = 0; j < M; j++) {
      const [cx, cy] = se((j / M) * Math.PI * 2, B.n);
      // alt kısım daha düz (taban)
      const yy = cy < 0 ? -Math.pow(-cy, 0.7) : cy;
      pts.push([cx * hw, mid + yy * hh]);
    }
    return { z: zOf(t), pts, center: [0, mid] };
  };
  const body = loft(stations, M, bodyRing, high ? 0.07 : 0.05);
  const bodyGeo = body.gb.build(false); bodyGeo.computeVertexNormals();

  // Kabin (cam + tavan)
  const C = def.cabin;
  const cabStations = [];
  const NC = high ? 48 : 16;
  for (let i = 0; i <= NC; i++) cabStations.push(C.a + (C.b - C.a) * (i / NC));
  const cabTop = (t) => {
    const base = topY(t) - 0.03;
    const u = (t - C.a);
    const span = C.b - C.a;
    let y;
    if (u < C.ws) y = base + (C.roof - base) * Math.sin((u / C.ws) * Math.PI / 2);
    else if (u > span - C.rw) { const v = (u - (span - C.rw)) / C.rw; y = C.roof - (C.roof - base) * (1 - Math.cos(v * Math.PI / 2)); }
    else { const m = (u - C.ws) / Math.max(0.001, span - C.ws - C.rw); y = C.roof - 0.025 * Math.pow(2 * m - 1, 2); }
    return Math.max(base + 0.001, y);
  };
  const cabColors = [];
  const roofFlags = [];
  const cabRing = (t) => {
    const yb = topY(t) - 0.04, yt = cabTop(t);
    const wB = halfW(t) * C.wBot, wT = halfW(t) * C.wTop;
    const pts = [];
    for (let j = 0; j < M; j++) {
      const [cx, cy] = se((j / M) * Math.PI * 2, C.n);
      const k = (cy + 1) / 2;
      pts.push([cx * lerp(wB, wT, k), yb + k * (yt - yb)]);
    }
    return { z: zOf(t), pts, center: [0, (yb + yt) / 2], t };
  };
  const cab = loft(cabStations, M, cabRing, 0.01);
  const cabGeo = cab.gb.build(true); cabGeo.computeVertexNormals();
  // Renkler: tavan = boya, cam = koyu, B direği
  {
    const col = cabGeo.attributes.color, pos = cabGeo.attributes.position;
    const roofT0 = C.a + C.ws * 0.75, roofT1 = C.b - C.rw * 0.55;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i), y = pos.getY(i);
      const t = (L / 2 - z) / L;
      const yt = cabTop(clamp(t, C.a, C.b)), yb = topY(clamp(t, 0, 1)) - 0.04;
      const k = (y - yb) / Math.max(0.001, yt - yb);
      const isRoof = k > 0.8 && t > roofT0 && t < roofT1;
      const isPillar = C.pillar && Math.abs(t - C.pillar) < 0.012 && k < 0.85;
      // A ve C direkleri: ön/arka cam rampasında köşe bölgesi
      const wAt = lerp(halfW(clamp(t, 0, 1)) * C.wBot, halfW(clamp(t, 0, 1)) * C.wTop, clamp(k, 0, 1));
      const cx = Math.abs(pos.getX(i)) / Math.max(0.01, wAt);
      const ramp = t < C.a + C.ws * 0.95 || t > C.b - C.rw * 0.95;
      const isAPillar = ramp && cx > 0.6 && cx < 0.97 && k > 0.3 && k < 0.97;
      const isSeal = k < 0.1;
      roofFlags.push(isRoof || isAPillar ? 1 : isPillar || isSeal ? 2 : 0);
    }
  }
  let tintLevel = opts.tint ?? 1;
  let cabParts = [{ mesh: { geometry: cabGeo }, flags: roofFlags }], open = null;
  const setCabColors = (hex) => {
    const c = new THREE.Color(hex);
    const roofC = C.roofBlack ? new THREE.Color(0x0e0f11) : c;
    const glass = new THREE.Color([0x1c262e, 0x07090b, 0x020203][tintLevel]);
    const seal = new THREE.Color(0x0a0a0a);
    for (const { mesh, flags } of cabParts) {
      const col = mesh.geometry.attributes.color;
      for (let i = 0; i < col.count; i++) {
        const f = flags[i];
        const cc = f === 1 ? roofC : f === 2 ? seal : glass;
        col.setXYZ(i, cc.r, cc.g, cc.b);
      }
      col.needsUpdate = true;
    }
  };
  setCabColors(paintHex);

  const group = new THREE.Group();
  const visual = new THREE.Group(); // gövde (yalpalama için ayrı)
  group.add(visual);
  const bodyMesh = new THREE.Mesh(bodyGeo, paint);
  const cabMesh = new THREE.Mesh(cabGeo, S.glass);
  bodyMesh.castShadow = cabMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  visual.add(bodyMesh, cabMesh);

  // ---- yüzey ışın atma ----
  const rc = new THREE.Raycaster();
  const rayMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const rayBody = new THREE.Mesh(bodyGeo, rayMat);
  const rayCab = new THREE.Mesh(cabGeo, rayMat);
  rayBody.updateMatrixWorld(); rayCab.updateMatrixWorld();
  const hit = (ox, oy, oz, dx, dy, dz, target = rayBody) => {
    rc.set(new THREE.Vector3(ox, oy, oz), new THREE.Vector3(dx, dy, dz).normalize());
    const h = rc.intersectObject(target, false)[0];
    if (!h) return null;
    const n = h.face.normal.clone();
    if (n.dot(rc.ray.direction) > 0) n.negate();
    return { p: h.point, n };
  };
  const decal = new Batch();
  // Izgara şeklinde yüzey şeridi: dir 'front' | 'rear' | 'left' | 'right'
  function strip(mat, dir, us, vs, off = 0.006, uvU = null) {
    const gb = new GB();
    const grid = [];
    for (const u of us) {
      const col = [];
      for (const v of (typeof vs === 'function' ? vs(u) : vs)) {
        let h;
        if (dir === 'front') h = hit(u, v, 6, 0, 0, -1);
        else if (dir === 'rear') h = hit(u, v, -6, 0, 0, 1);
        else if (dir === 'left') h = hit(6, v, u, -1, 0, 0);
        else h = hit(-6, v, u, 1, 0, 0);
        col.push(h);
      }
      grid.push(col);
    }
    const ids = grid.map((col, i) => col.map((h, j) => h ? gb.v(h.p.x + h.n.x * off, h.p.y + h.n.y * off, h.p.z + h.n.z * off, h.n.x, h.n.y, h.n.z, uvU ? uvU(us[i]) : i / (us.length - 1), j / Math.max(1, col.length - 1)) : -1));
    const nv = typeof vs === 'function' ? vs(us[0]).length : vs.length;
    for (let i = 1; i < us.length; i++) for (let j = 1; j < nv; j++) {
      const a = ids[i - 1][j - 1], b = ids[i][j - 1], c = ids[i][j], d = ids[i - 1][j];
      if (a < 0 || b < 0 || c < 0 || d < 0) continue;
      const h = grid[i][j];
      gb.quad(a, b, c, d, h.n.x, h.n.y, h.n.z);
    }
    if (gb.empty) return null;
    const m = new THREE.Mesh(gb.build(false), mat); m.userData.strip = dir;
    visual.add(m);
    return m;
  }
  const lin = (a, b, n) => [...Array(n)].map((_, i) => a + (b - a) * (i / (n - 1)));
  const lights = { head: [], tail: [] };

  // Farlar
  const H = def.head;
  if (H.type === 'round') {
    for (const sx of [-1, 1]) for (const x of H.xs) {
      const h = hit(sx * x, H.y, 6, 0, 0, -1);
      if (!h) continue;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(H.r, 18), S.head);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(H.r + 0.012, 0.013, 6, 20), S.chrome);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), h.n);
      for (const m of [disc, ring]) { m.position.copy(h.p).addScaledVector(h.n, 0.008); m.quaternion.copy(q); visual.add(m); }
      lights.head.push(disc);
    }
  } else {
    for (const sx of [-1, 1]) {
      const xs = lin(sx * H.xs[0], sx * H.xs[1], high ? 6 : 3);
      const hh = H.h, slant = H.type === 'slim' ? 0.035 : 0;
      strip(S.housing, 'front', lin(sx * (H.xs[0] - 0.02), sx * (H.xs[1] + 0.02), high ? 6 : 3), [H.y - hh / 2 - 0.02, H.y + hh / 2 + 0.02], 0.004);
      const m = strip(S.head, 'front', xs, [H.y - hh / 2 + slant, H.y + hh / 2], 0.009);
      if (m) lights.head.push(m);
      if (high) {
        for (const f of [0.3, 0.7]) {
          const px = sx * lerp(H.xs[0], H.xs[1], f);
          const h2 = hit(px, H.y + slant / 2, 6, 0, 0, -1);
          if (!h2) continue;
          const lens = new THREE.Mesh(new THREE.CircleGeometry(Math.min(0.045, hh * 0.42), 16), S.chrome);
          lens.position.copy(h2.p).addScaledVector(h2.n, 0.012);
          lens.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), h2.n);
          visual.add(lens);
        }
      }
      if (def.extras.includes('drl') && high) strip(S.drl, 'front', xs, [H.y - hh / 2 - 0.012, H.y - hh / 2 - 0.002], 0.011);
    }
  }
  // Stoplar
  const TL = def.tail;
  if (TL.type === 'bar') {
    const m = strip(S.tail, 'rear', lin(-TL.x, TL.x, high ? 14 : 5), [TL.y - TL.h / 2, TL.y + TL.h / 2], 0.008);
    if (m) lights.tail.push(m);
  } else if (TL.type === 'vert') {
    for (const sx of [-1, 1]) {
      const m = strip(S.tail, 'rear', lin(sx * (TL.x - TL.w), sx * TL.x, 3), [TL.y - TL.h / 2, TL.y + TL.h / 2], 0.008);
      if (m) lights.tail.push(m);
    }
  } else {
    for (const sx of [-1, 1]) {
      const m = strip(S.tail, 'rear', lin(sx * TL.xs[0], sx * TL.xs[1], high ? 5 : 3), [TL.y - TL.h / 2, TL.y + TL.h / 2], 0.008);
      if (m) lights.tail.push(m);
    }
  }
  // Izgara, plakalar
  const G = def.grille;
  strip(S.black, 'front', lin(-G.w / 2, G.w / 2, high ? 8 : 3), [G.y - G.h / 2, G.y + G.h / 2], 0.005);
  strip(S.plate, 'front', lin(-0.26, 0.26, 4), [def.plateY - 0.055, def.plateY + 0.055], 0.01);
  strip(S.plate, 'rear', lin(0.26, -0.26, 4), [def.plateRY - 0.055, def.plateRY + 0.055], 0.01);

  // Teker yuvaları (içeriden görünmesin)
  for (const zw of [zF, zRr]) {
    const ww = HW * 2 - def.wheelW * 2 - 0.1;
    // açılan parçalı araçta yuvalar iki yana ayrılır: ortada motor ve bagaj yeri kalır
    for (const sx of opts.openings ? [-1, 1] : [0]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx ? 0.24 : ww, archR + R - 0.15, archR * 2), S.well);
      m.position.set(sx * (ww / 2 - 0.12), 0.15 + (archR + R - 0.15) / 2, zw);
      visual.add(m);
    }
  }
  // Alt gövde
  {
    const m = new THREE.Mesh(new THREE.BoxGeometry(HW * 1.6, 0.12, (zF - zRr) - archR * 2), S.plastic);
    m.position.set(0, B.bottom + 0.04, (zF + zRr) / 2); visual.add(m);
  }

  // Marşpiyel (koyu alt şerit) ve cam altı fitil çizgisi
  for (const side of ['left', 'right']) {
    strip(S.plastic, side, lin(zF - archR - 0.04, zRr + archR + 0.04, high ? 10 : 4), [B.bottom + 0.04, B.bottom + 0.15], 0.004);
    if (high) strip(def.extras.includes('chrome') ? S.chrome : S.black, side, lin(zOf(C.a + 0.01), zOf(C.b - 0.01), 16), (z) => { const t = (L / 2 - z) / L; const y = topY(t); return [y - 0.055, y - 0.03]; }, 0.003);
  }
  // Ekstralar
  const X = def.extras;
  const rearDeckY = (z) => { const h = hit(0, 4, z, 0, -1, 0); return h ? h.p.y : topY((L / 2 - z) / L); };
  if (X.includes('spoiler')) {
    const z = -L / 2 + 0.28, y = rearDeckY(z);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.035, 0.3), S.black);
    wing.position.set(0, y + 0.2, z); wing.rotation.x = -0.08; visual.add(wing);
    for (const sx of [-1, 1]) {
      const st2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.12), S.black); st2.position.set(sx * 0.55, y + 0.1, z + 0.02); visual.add(st2);
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 0.34), S.black); ep.position.set(sx * 0.81, y + 0.22, z); visual.add(ep);
    }
  }
  if (X.includes('roofSpoiler')) {
    const z = zOf(C.b) + 0.12;
    const h = hit(0, 4, z + 0.1, 0, -1, 0, rayCab);
    const y = h ? h.p.y : C.roof;
    const sp = new THREE.Mesh(new THREE.BoxGeometry(halfW(C.b) * 1.35, 0.04, 0.32), S.black);
    sp.position.set(0, y - 0.01, z - 0.12); sp.rotation.x = 0.12; visual.add(sp);
  }
  if (X.includes('splitter')) {
    const z = L / 2 - 0.12;
    const sp = new THREE.Mesh(new THREE.BoxGeometry(HW * 1.5, 0.03, 0.3), S.black); sp.position.set(0, 0.18, z - 0.3); visual.add(sp);
    strip(S.black, 'front', lin(-0.75, 0.75, high ? 10 : 3), [0.24, 0.32], 0.004);
  }
  if (X.includes('diffuser')) strip(S.black, 'rear', lin(-0.7, 0.7, high ? 8 : 3), [0.2, 0.34], 0.004);
  if (X.includes('taxi')) {
    const z = zOf((C.a + C.ws + C.b - C.rw) / 2);
    const h = hit(0, 4, z, 0, -1, 0, rayCab);
    const y = h ? h.p.y : C.roof;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.17, 0.26), [S.taxiBody, S.taxiBody, S.taxiBody, S.black, S.taxiSign, S.taxiSign]);
    box.position.set(0, y + 0.1, z); visual.add(box);
    lights.taxi = box;
    for (const side of ['left', 'right']) strip(S.checker, side, lin(zOf(0.28), zOf(0.74), high ? 14 : 5), [0.64, 0.72], 0.006, (u) => -u * 3);
  }
  if (X.includes('dolmus')) {
    const z = zOf(C.a + C.ws + 0.06);
    const h = hit(0, 4, z, 0, -1, 0, rayCab);
    const y = h ? h.p.y : C.roof;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.2, 0.28), [S.taxiBody, S.taxiBody, S.taxiBody, S.black, S.dolmusSign, S.dolmusSign]);
    box.position.set(0, y + 0.11, z); visual.add(box);
    lights.taxi = box;
    for (const side of ['left', 'right']) strip(S.checker, side, lin(zOf(0.1), zOf(0.94), high ? 18 : 6), [0.92, 1.0], 0.006, (u) => -u * 4);
  }
  if (X.includes('police')) {
    const z = zOf((C.a + C.ws + C.b - C.rw) / 2);
    const h = hit(0, 4, z, 0, -1, 0, rayCab);
    const y = h ? h.p.y : C.roof;
    const bar = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.28), S.black); bar.add(base);
    const red = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.24), new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1010, emissiveIntensity: 0 }));
    const blue = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.24), new THREE.MeshStandardMaterial({ color: 0x000a40, emissive: 0x1a4dff, emissiveIntensity: 0 }));
    red.position.set(-0.28, 0.1, 0); blue.position.set(0.28, 0.1, 0); bar.add(red, blue);
    bar.position.set(0, y + 0.04, z); bar.userData.flatten = false; visual.add(bar);
    lights.police = { red: red.material, blue: blue.material };
    for (const side of ['left', 'right']) strip(S.policeBlue, side, lin(zOf(0.12), zOf(0.9), high ? 16 : 6), [0.55, 0.7], 0.006);
  }
  if (X.includes('rails')) {
    const z0 = zOf(C.a + C.ws + 0.02), z1 = zOf(C.b - 0.05);
    for (const sx of [-1, 1]) {
      const h = hit(sx * halfW(0.6) * C.wTop * 0.85, 4, (z0 + z1) / 2, 0, -1, 0, rayCab);
      const y = h ? h.p.y : C.roof;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, z0 - z1), S.chrome);
      rail.position.set(sx * halfW(0.6) * C.wTop * 0.85, y + 0.07, (z0 + z1) / 2); visual.add(rail);
    }
  }
  if (X.includes('cladding')) {
    for (const side of ['left', 'right']) strip(S.plastic, side, lin(zF - archR - 0.03, zRr + archR + 0.03, high ? 10 : 4), [0.36, 0.5], 0.005);
    strip(S.plastic, 'front', lin(-0.9, 0.9, high ? 10 : 4), [0.42, 0.58], 0.004);
    strip(S.plastic, 'rear', lin(-0.9, 0.9, high ? 10 : 4), [0.45, 0.55], 0.004);
  }
  if (X.includes('chrome')) {
    strip(S.chrome, 'front', lin(-0.82, 0.82, high ? 12 : 4), [0.46, 0.58], 0.012);
    strip(S.chrome, 'rear', lin(-0.82, 0.82, high ? 12 : 4), [0.5, 0.62], 0.012);
    for (const side of ['left', 'right']) strip(S.chrome, side, lin(zOf(0.06), zOf(0.95), high ? 18 : 5), [0.66, 0.685], 0.004);
  }
  // Yan aynalar: gövdeye bağlı sap + yuvarlatılmış kapak + ayna camı
  {
    const t = C.a + 0.035, z = zOf(t);
    const baseY = topY(t) - 0.02;
    for (const sx of [-1, 1]) {
      const h0 = hit(sx * 6, baseY, z, -sx, 0, 0);
      const bx = h0 ? h0.p.x : sx * halfW(t) * 0.95;
      const x = bx + sx * 0.1, y = baseY + 0.07;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), paint);
      cap.scale.set(0.075, 0.065, 0.11); cap.position.set(x, y, z); visual.add(cap);
      const glassM = new THREE.Mesh(new THREE.CircleGeometry(1, 14), S.chrome);
      glassM.scale.set(0.06, 0.05, 1); glassM.position.set(x, y, z - 0.085); glassM.rotation.y = Math.PI; visual.add(glassM);
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, 0.05), S.black);
      stalk.position.set(bx + sx * 0.045, y - 0.03, z + 0.01); visual.add(stalk);
    }
  }
  // Kapı çizgileri ve kolları (yüksek detay)
  if (high) {
    const seams = C.pillar ? [C.a + 0.02, C.pillar, C.b - C.rw * 0.4] : [C.a + 0.02, C.a + (C.b - C.a) * 0.55];
    for (const t of seams) for (const side of ['left', 'right']) {
      const z = zOf(t);
      strip(S.black, side, [z - 0.004, z + 0.004], lin(B.bottom + 0.12, topY(t) - 0.04, 6), 0.002);
    }
    for (const t of (C.pillar ? [C.pillar - 0.07, C.b - C.rw * 0.4 - 0.07] : [C.a + (C.b - C.a) * 0.45])) for (const [side, sx] of [['left', 1], ['right', -1]]) {
      const h = hit(sx * 6, topY(t) - 0.12, zOf(t), -sx, 0, 0);
      if (!h) continue;
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.16), S.chrome);
      m.position.copy(h.p).addScaledVector(h.n, 0.012); visual.add(m);
      void side;
    }
  }
  // Egzozlar
  {
    const ex = def.exhaust;
    const xs = ex === 'none' ? [] : ex === 'quad' ? [-0.62, -0.5, 0.5, 0.62] : ex === 'dual' ? [-0.55, 0.55] : [-0.5];
    for (const x of xs) {
      const z = -L / 2 + 0.04;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.22, 12, 1, true), S.chrome);
      p.rotation.x = Math.PI / 2; p.position.set(x, 0.27, z); visual.add(p);
      const inner = new THREE.Mesh(new THREE.CircleGeometry(0.04, 12), S.well); inner.position.set(x, 0.27, z - 0.1); inner.rotation.y = Math.PI; visual.add(inner);
    }
    lights.exhaust = xs.map((x) => new THREE.Vector3(x, 0.27, -L / 2 - 0.08));
  }

  // ---------------- tekerler ----------------
  const wheels = [];
  const track = HW - def.wheelW / 2 - 0.03;
  for (const [x, z, front] of [[track, zF, true], [-track, zF, true], [track, zRr, false], [-track, zRr, false]]) {
    const w = makeWheel(def, high, opts.uniqueWheels);
    w.pivot.userData.flatten = false;
    w.pivot.position.set(x, R, z);
    if (x < 0) w.mount.rotation.y = Math.PI;
    group.add(w.pivot);
    wheels.push({ ...w, front, side: x > 0 ? 1 : -1, baseY: R });
  }

  group.userData = { def };
  if (opts.openings) {
    open = buildOpenings({ def, visual, S, paint, bodyMesh, cabMesh, bodyGeo, cabGeo, roofFlags, zOf, topY, halfW, cabTop, zF, zRr, archR, lights });
    cabParts = open.cabMeshes; cabGeo.dispose(); setCabColors(paintHex);
  }
  // Gövde parçalarını birleştir (ışıklar kendi malzemesinde kalır), tekerlek içlerini birleştir
  const optimize = (keepList = []) => {
    const keep = (o) => o === cabMesh || keepList.includes(o) || (open && open.cabMeshes.some((c) => c.mesh === o));
    flattenInto(visual, { keep });
    if (open) for (const p of open.parts) flattenInto(p.group, { keep });
    for (const w of wheels) { w.spin.userData.flatten = true; flattenInto(w.spin); }
  };
  return {
    optimize, open,
    group, visual, wheels, lights, bodyMesh, cabMesh, paint,
    setPaint(hex) { paint.color.set(hex); if (open) open.jamb.color.set(hex); setCabColors(hex); this.paintHex = hex; },
    paintHex: paintHex,
    setTint(level) { tintLevel = level; setCabColors(this.paintHex); },
    setRim(hex) { const m = wheelMats.get(opts.uniqueWheels || def.id); if (m) m.rim.color.set(hex ?? def.rimColor); },
    dims: { L, W: def.Wd, R, zF, zR: zRr },
  };
}

const wheelMats = new Map();
function makeWheel(def, high, unique = null) {
  const S = sharedMats();
  const R = def.wheelR, w = def.wheelW, rr = R * 0.7;
  const pivot = new THREE.Group(), mount = new THREE.Group(), spin = new THREE.Group();
  pivot.add(mount); mount.add(spin);
  const cacheKey = unique ? unique : def.id;
  // Lastik profili
  const prof = [[rr, -w / 2], [R - 0.045, -w / 2], [R - 0.012, -w / 2 + 0.018], [R, -w / 2 + 0.05], [R, w / 2 - 0.05], [R - 0.012, w / 2 - 0.018], [R - 0.045, w / 2], [rr, w / 2]];
  const tireG = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), high ? 30 : 14);
  tireG.rotateZ(-Math.PI / 2);
  const tire = new THREE.Mesh(tireG, S.tire); tire.castShadow = true;
  spin.add(tire);
  if (!wheelMats.has(cacheKey)) wheelMats.set(cacheKey, {
    rim: new THREE.MeshStandardMaterial({ color: def.rimColor, metalness: 0.9, roughness: def.rim === 'classic' ? 0.12 : 0.3 }),
    barrel: new THREE.MeshStandardMaterial({ color: 0x2a2b2e, metalness: 0.7, roughness: 0.5, side: THREE.DoubleSide }),
    caliper: new THREE.MeshStandardMaterial({ color: def.caliper, roughness: 0.35, metalness: 0.3 }),
  });
  const WM = wheelMats.get(cacheKey);
  const rimMat = WM.rim;
  // Jant çanağı (içi)
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, w * 0.92, high ? 24 : 10, 1, true), WM.barrel);
  barrel.rotation.z = Math.PI / 2; spin.add(barrel);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rr - 0.008, 0.014, 6, high ? 32 : 12), rimMat);
  lip.rotation.y = Math.PI / 2; lip.position.x = w * 0.42; spin.add(lip);
  const faceX = w * 0.4;
  if (def.rim === 'classic') {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.92, rr * 0.92, 0.03, high ? 28 : 12), rimMat);
    cap.rotation.z = Math.PI / 2; cap.position.x = faceX; spin.add(cap);
    const hub = new THREE.Mesh(new THREE.SphereGeometry(rr * 0.35, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), rimMat);
    hub.rotation.z = -Math.PI / 2; hub.position.x = faceX + 0.01; hub.scale.set(1, 0.4, 1); spin.add(hub);
  } else {
    const n = def.rim === 'spokes' ? 10 : def.rim === 'offroad' ? 6 : 5;
    const thick = def.rim === 'offroad' ? 0.07 : def.rim === 'five' ? 0.06 : 0.032;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.03, rr * 0.86, thick), rimMat);
      sp.position.set(faceX, Math.cos(a) * rr * 0.47, Math.sin(a) * rr * 0.47);
      sp.rotation.x = -a;
      spin.add(sp);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.24, rr * 0.28, 0.05, 14), rimMat);
    hub.rotation.z = Math.PI / 2; hub.position.x = faceX; spin.add(hub);
    const logo = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.1, rr * 0.1, 0.055, 10), S.chrome);
    logo.rotation.z = Math.PI / 2; logo.position.x = faceX + 0.003; spin.add(logo);
  }
  // Fren diski + kaliper (dönmez)
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.82, rr * 0.82, 0.03, high ? 24 : 10), S.disc);
  disc.rotation.z = Math.PI / 2; disc.position.x = w * 0.1; spin.add(disc);
  const cal = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.2), WM.caliper);
  cal.position.set(w * 0.18, rr * 0.55, -rr * 0.35); cal.rotation.x = 0.55;
  mount.add(cal);
  return { pivot, mount, spin };
}

// ---------------- Çizim çağrısı azaltma ----------------
// Bir grubun altındaki meshleri malzemeye göre birleştirir. keep(o) true olanlar ayrı kalır.
// remap(mat) ile benzer malzemeler tek malzemede toplanabilir.
export function flattenInto(group, { keep = () => false, remap = (m) => m, recurse = true } = {}) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const batch = new Batch();
  const kept = [], removeList = [];
  const visit = (o) => {
    for (const c of [...o.children]) {
      if (c.isMesh) {
        if (keep(c) || Array.isArray(c.material)) { kept.push(c); continue; }
        batch.add(remap(c.material), c.geometry, new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld));
        removeList.push(c);
      } else if (recurse && c.isGroup && c.userData.flatten !== false) visit(c);
    }
  };
  visit(group);
  for (const c of removeList) c.parent.remove(c);
  // içi boşalan alt grupları temizle
  const clean = (o) => { for (const c of [...o.children]) { if (c.isGroup && c.userData.flatten !== false) { clean(c); if (c.children.length === 0) o.remove(c); } } };
  clean(group);
  batch.build(group, { cast: true, receive: false });
  return group;
}

// ---------------- Trafik için hafif kopya ----------------
const templateCache = new Map();
export function trafficCar(def, paintMat, paintHex) {
  let tpl = templateCache.get(def.id);
  if (!tpl) {
    tpl = buildCar(def, { detail: 'low', paint: def.paints[0] });
    const S = sharedMats();
    const dark = new Set([S.black, S.plastic, S.well, S.housing, S.tire]);
    const metal = new Set([S.chrome, S.disc]);
    const remap = (m) => (dark.has(m) || m.side === THREE.DoubleSide ? S.black : metal.has(m) || m.metalness > 0.8 ? S.chrome : m === S.drl ? S.head : m);
    // tekerlekler dahil hepsini birleştir (trafikte teker dönüşü önemsiz)
    tpl.group.children.forEach((c) => { c.userData.flatten = true; });
    flattenInto(tpl.group, { keep: (o) => o === tpl.cabMesh, remap });
    templateCache.set(def.id, tpl);
  }
  const g = tpl.group.clone(true);
  g.traverse((o) => {
    if (o.isMesh && o.material === tpl.paint) o.material = paintMat;
    if (o.isMesh && o.geometry === tpl.cabMesh.geometry) {
      o.geometry = o.geometry.clone();
      const col = o.geometry.attributes.color;
      const c = new THREE.Color(paintHex);
      const ref = tpl.cabMesh.geometry.attributes.color;
      for (let i = 0; i < col.count; i++) {
        const isGlass = ref.getX(i) < 0.05 && ref.getY(i) < 0.05;
        if (!isGlass) col.setXYZ(i, c.r, c.g, c.b);
      }
      col.needsUpdate = true;
    }
    if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; }
  });
  return { group: g, visual: g, wheels: [], dims: tpl.dims };
}
