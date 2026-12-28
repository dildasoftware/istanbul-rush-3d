// İstanbul haritası (veri katmanı): Boğaz, sahil yolları, köprüler, sokak ızgarası,
// bina/ağaç/lamba yerleşimi, çarpışma ızgarası (SDF), bölgeler, yarış rotası, trafik yolları.
// Burada THREE yok; sadece sayılar. 1 hücre = 1 metre.
import { mulberry32, valueNoise, clamp } from './util.js';

export const W = 520;           // dünya yarı boyutu (m)
export const N = 1040;          // ızgara hücre sayısı (her eksende)
export const WATER_Y = -7;      // su yüzeyi yüksekliği
export const DECK_HALF = 8;     // köprü tabliyesi yarı genişliği

// ---- Boğaz geometrisi ----
export function xc(z) { return 28 * Math.sin(z / 150) + 9 * Math.sin(z / 57 + 0.7); }
function softplus(z) { const a = (z - 200) / 40; return a > 20 ? 40 * a : 40 * Math.log1p(Math.exp(a)); }
// Güneye (Marmara) doğru genişleyen boğaz
export function hw(z) { const d = softplus(z); return 90 + 6 * Math.sin(z / 47 + 1.3) + 0.6 * d + 0.0015 * d * d; }
export const shoreW = (z) => xc(z) - hw(z);
export const shoreE = (z) => xc(z) + hw(z);
export const SAHIL_OFF = 15;
export const sahilW = (z) => shoreW(z) - SAHIL_OFF;
export const sahilE = (z) => shoreE(z) + SAHIL_OFF;
export const isWaterXZ = (x, z) => x > shoreW(z) && x < shoreE(z);

// Oyun alanı dışında Boğaz'dan yükselen tepeler (sadece görüntü)
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function terrainY(x, z) {
  const m = Math.max(Math.abs(x), Math.abs(z));
  if (m < 516) return -0.35;
  const sd = x < xc(z) ? shoreW(z) - x : x - shoreE(z);
  if (sd < 0) return WATER_Y - 4;
  const k = sstep(516, 860, m) * sstep(0, 170, sd);
  const far = sstep(800, 1500, m);
  return -0.35 + k * (62 + valueNoise(x / 260, z / 260) * 60 + valueNoise(x / 90, z / 90) * 14) + far * 40;
}

export const BRIDGES = [
  { z: -300, name: 'Fatih Sultan Mehmet Köprüsü' },
  { z: -40, name: '15 Temmuz Şehitler Köprüsü' },
];
export function onDeck(x, z) {
  for (const b of BRIDGES) {
    if (Math.abs(z - b.z) <= DECK_HALF && x > shoreW(b.z) - 25 && x < shoreE(b.z) + 25) return b;
  }
  return null;
}

const HZ = [-500, -415, -300, -210, -125, -40, 45, 130, 215, 300, 390, 505];
const VXW = [-505, -420, -340, -260, -185];
const VXE = [185, 260, 340, 420, 505];
const STREET_NAMES_W = ['Kuzey Çevre Yolu', 'Maslak Caddesi', 'Büyükdere Caddesi', 'Levent Caddesi', 'Nispetiye Caddesi', 'Barbaros Bulvarı', 'Çırağan Caddesi', 'Yıldız Caddesi', 'İstiklal Caddesi', 'Kemeraltı Caddesi', 'Divanyolu Caddesi', 'Kennedy Caddesi'];
const STREET_NAMES_E = ['Beykoz Yolu', 'Kavacık Caddesi', 'Ümraniye Caddesi', 'Kandilli Yolu', 'Çengelköy Caddesi', 'Beylerbeyi Caddesi', 'Üsküdar Caddesi', 'Selimiye Caddesi', 'Harem Caddesi', 'Bağdat Caddesi', 'Moda Caddesi', 'Fenerbahçe Caddesi'];

// ---------------- IZGARA ----------------
export const grid = {
  solid: new Uint8Array(N * N),
  road: new Uint8Array(N * N),
  cover: new Uint8Array(N * N),
  occ: new Uint8Array(N * N),
  roadDist: null,
  sdf: null,
};
export const toCell = (v) => Math.floor(v + W);
export const inGrid = (ix, iz) => ix >= 0 && iz >= 0 && ix < N && iz < N;
const cellCenter = (i) => i - W + 0.5;

// Chamfer mesafe dönüşümü (özellik hücreleri 0)
function distanceTransform(feature) {
  const d = new Float32Array(N * N);
  const INF = 1e9, D2 = Math.SQRT2;
  for (let i = 0; i < N * N; i++) d[i] = feature[i] ? 0 : INF;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const i = z * N + x; let v = d[i];
    if (v === 0) continue;
    if (x > 0) v = Math.min(v, d[i - 1] + 1);
    if (z > 0) {
      v = Math.min(v, d[i - N] + 1);
      if (x > 0) v = Math.min(v, d[i - N - 1] + D2);
      if (x < N - 1) v = Math.min(v, d[i - N + 1] + D2);
    }
    d[i] = v;
  }
  for (let z = N - 1; z >= 0; z--) for (let x = N - 1; x >= 0; x--) {
    const i = z * N + x; let v = d[i];
    if (v === 0) continue;
    if (x < N - 1) v = Math.min(v, d[i + 1] + 1);
    if (z < N - 1) {
      v = Math.min(v, d[i + N] + 1);
      if (x < N - 1) v = Math.min(v, d[i + N + 1] + D2);
      if (x > 0) v = Math.min(v, d[i + N - 1] + D2);
    }
    d[i] = v;
  }
  return d;
}

export function buildSDF() {
  const out = distanceTransform(grid.solid);
  const inv = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) inv[i] = grid.solid[i] ? 0 : 1;
  const inn = distanceTransform(inv);
  const sdf = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) sdf[i] = grid.solid[i] ? -(inn[i] - 0.5) : out[i] - 0.5;
  grid.sdf = sdf;
}

// İşaretli mesafe (pozitif = boş alan), çift doğrusal örnekleme
export function sdfAt(x, z) {
  const fx = x + W - 0.5, fz = z + W - 0.5;
  let ix = Math.floor(fx), iz = Math.floor(fz);
  if (ix < 0 || iz < 0 || ix >= N - 1 || iz >= N - 1) return -1;
  const tx = fx - ix, tz = fz - iz, s = grid.sdf, i = iz * N + ix;
  return (s[i] * (1 - tx) + s[i + 1] * tx) * (1 - tz) + (s[i + N] * (1 - tx) + s[i + N + 1] * tx) * tz;
}
export function sdfGrad(x, z) {
  const h = 0.75;
  const gx = sdfAt(x + h, z) - sdfAt(x - h, z);
  const gz = sdfAt(x, z + h) - sdfAt(x, z - h);
  const l = Math.hypot(gx, gz) || 1;
  return [gx / l, gz / l];
}
export function roadDistAt(x, z) {
  const ix = toCell(x), iz = toCell(z);
  if (!inGrid(ix, iz)) return 99;
  return grid.roadDist[iz * N + ix];
}

// Döndürülmüş dikdörtgeni ızgaraya bas; cb(i) her hücre için
function forRect(cx, cz, hx, hz, ang, cb) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const R = Math.abs(hx * c) + Math.abs(hz * s), R2 = Math.abs(hx * s) + Math.abs(hz * c);
  const x0 = toCell(cx - R), x1 = toCell(cx + R), z0 = toCell(cz - R2), z1 = toCell(cz + R2);
  for (let iz = Math.max(0, z0); iz <= Math.min(N - 1, z1); iz++) {
    for (let ix = Math.max(0, x0); ix <= Math.min(N - 1, x1); ix++) {
      const px = cellCenter(ix) - cx, pz = cellCenter(iz) - cz;
      const lx = px * c - pz * s, lz = px * s + pz * c;
      if (Math.abs(lx) <= hx && Math.abs(lz) <= hz) { if (cb(iz * N + ix) === false) return false; }
    }
  }
  return true;
}
function forCircle(cx, cz, r, cb) {
  for (let iz = Math.max(0, toCell(cz - r)); iz <= Math.min(N - 1, toCell(cz + r)); iz++) {
    for (let ix = Math.max(0, toCell(cx - r)); ix <= Math.min(N - 1, toCell(cx + r)); ix++) {
      const px = cellCenter(ix) - cx, pz = cellCenter(iz) - cz;
      if (px * px + pz * pz <= r * r) cb(iz * N + ix);
    }
  }
}

// ---------------- YOLLAR ----------------
export const roads = [];
export const segments = [];
function addRoad(pts, w, kind, name, extra = {}) {
  const r = { id: roads.length, pts, w, kind, name, ...extra };
  let L = 0; r.cum = [0];
  for (let i = 1; i < pts.length; i++) { L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); r.cum.push(L); }
  r.len = L;
  roads.push(r);
  for (let i = 1; i < pts.length; i++) segments.push({ ax: pts[i - 1][0], az: pts[i - 1][1], bx: pts[i][0], bz: pts[i][1], road: r });
  return r;
}
function findCross(f, z0, z1) {
  // f(z) işaret değiştirdiği yeri ikiye bölmeyle bul
  let a = z0, b = z1;
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (f(a) * f(m) <= 0) b = m; else a = m; }
  return (a + b) / 2;
}
function sahilPts(side, z0, z1, step = 5) {
  const out = [], f = side < 0 ? sahilW : sahilE;
  const n = Math.max(1, Math.round(Math.abs(z1 - z0) / step));
  for (let i = 0; i <= n; i++) { const z = z0 + (z1 - z0) * (i / n); out.push([f(z), z]); }
  return out;
}

export let sahilWRoad, sahilERoad;
function buildRoads() {
  sahilWRoad = addRoad(sahilPts(-1, -505, 505), 14, 'sahil', 'Avrupa Sahil Yolu');
  sahilERoad = addRoad(sahilPts(1, -505, 505), 14, 'sahil', 'Anadolu Sahil Yolu');
  for (const b of BRIDGES) {
    const pts = [];
    const x0 = sahilW(b.z), x1 = sahilE(b.z);
    for (let i = 0; i <= 24; i++) pts.push([x0 + (x1 - x0) * i / 24, b.z]);
    b.road = addRoad(pts, 16, 'bridge', b.name, { bridge: b });
  }
  HZ.forEach((z, k) => {
    const isB = BRIDGES.some((b) => b.z === z);
    addRoad([[-505, z], [sahilW(z), z]], isB ? 14 : 10, isB ? 'avenue' : 'street', STREET_NAMES_W[k]);
    addRoad([[sahilE(z), z], [505, z]], isB ? 14 : 10, isB ? 'avenue' : 'street', STREET_NAMES_E[k]);
  });
  for (const x of VXW) {
    const f = (z) => sahilW(z) - x; // > 0 iç kısım
    let z1 = 505;
    for (let z = -500; z <= 505; z += 1) if (f(z) < 0) { z1 = findCross(f, z - 1, z); break; }
    addRoad([[x, -500], [x, z1]], 10, 'street', x === -505 ? 'Batı Çevre Yolu' : 'Ara Sokak');
  }
  for (const x of VXE) {
    const f = (z) => x - sahilE(z);
    let z1 = 505;
    for (let z = -500; z <= 505; z += 1) if (f(z) < 0) { z1 = findCross(f, z - 1, z); break; }
    addRoad([[x, -500], [x, z1]], 10, 'street', x === 505 ? 'Doğu Çevre Yolu' : 'Ara Sokak');
  }
}

function rasterRoads() {
  const last = new Int16Array(N * N).fill(-1);
  for (const s of segments) {
    const r = s.road, hwid = r.w / 2, ext = hwid + 2.5;
    const minx = Math.min(s.ax, s.bx) - ext, maxx = Math.max(s.ax, s.bx) + ext;
    const minz = Math.min(s.az, s.bz) - ext, maxz = Math.max(s.az, s.bz) + ext;
    const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz || 1;
    for (let iz = Math.max(0, toCell(minz)); iz <= Math.min(N - 1, toCell(maxz)); iz++) {
      for (let ix = Math.max(0, toCell(minx)); ix <= Math.min(N - 1, toCell(maxx)); ix++) {
        const px = cellCenter(ix), pz = cellCenter(iz);
        const t = clamp(((px - s.ax) * dx + (pz - s.az) * dz) / L2, 0, 1);
        const d = Math.hypot(px - (s.ax + dx * t), pz - (s.az + dz * t));
        const i = iz * N + ix;
        if (d <= hwid) grid.road[i] = 1;
        if (d <= ext && last[i] !== r.id) { last[i] = r.id; grid.cover[i]++; }
      }
    }
  }
  grid.roadDist = distanceTransform(grid.road);
}

// Yol üzerindeki en yakın nokta
export function nearestRoadPoint(x, z, filter) {
  let best = null, bd = Infinity;
  for (const s of segments) {
    if (filter && !filter(s.road)) continue;
    const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz || 1;
    const t = clamp(((x - s.ax) * dx + (z - s.az) * dz) / L2, 0, 1);
    const px = s.ax + dx * t, pz = s.az + dz * t;
    const d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bd) { bd = d; best = { x: px, z: pz, dirx: dx / Math.sqrt(L2), dirz: dz / Math.sqrt(L2), road: s.road, dist: Math.sqrt(d) }; }
  }
  return best;
}

// ---------------- SİMGE YAPILAR ----------------
export const landmarks = {};
function areaClear(cx, cz, hx, hz, ang, margin, minRoad = 0) {
  return forRect(cx, cz, hx + margin, hz + margin, ang, (i) => {
    if (grid.road[i] || grid.occ[i] || grid.solid[i]) return false;
    if (minRoad > 0 && grid.roadDist[i] < minRoad) return false;
  });
}
function findSpot(cx, cz, hx, hz, margin, maxR = 90) {
  for (let r = 0; r <= maxR; r += 3) {
    const steps = Math.max(1, Math.round((r * 2 * Math.PI) / 3));
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (areaClear(x, z, hx, hz, 0, margin)) return [x, z];
    }
  }
  return null;
}
function reserve(cx, cz, hx, hz, ang = 0, solid = true) {
  forRect(cx, cz, hx, hz, ang, (i) => { grid.occ[i] = 1; if (solid) grid.solid[i] = 1; });
}
function reserveFree(cx, cz, hx, hz) { forRect(cx, cz, hx, hz, 0, (i) => { grid.occ[i] = 1; }); }

function placeLandmarks() {
  // Avrupa: büyük cami (Sultanahmet benzeri)
  let p = findSpot(-300, 345, 21, 36, 3);
  if (p) {
    landmarks.mosqueEU = { x: p[0], z: p[1], name: 'Sultanahmet Camii', minarets: 6 };
    reserveFree(p[0], p[1], 23, 38); // avlu çevresi
    reserve(p[0], p[1] + 12, 19, 19); // ana ibadet alanı (katı)
    reserve(p[0], p[1] - 22, 17, 13); // avlu duvarları içi katı (basit)
  }
  // Ayasofya: Sultanahmet Camii'nin kuzeydoğusunda (gerçekte de meydanın karşı yakası); uzun ekseni doğu-batı
  p = findSpot(-298, 262, 33, 28, 1, 45);
  if (p) {
    landmarks.ayasofya = { x: p[0], z: p[1], name: 'Ayasofya' };
    reserveFree(p[0], p[1], 33.5, 28.5);
    reserve(p[0], p[1], 30.5, 26.5); // ana yapı, apsis, narteks ve payandalar (katı)
  }
  // Galata benzeri kule
  p = findSpot(sahilW(175) - 50, 175, 11, 11, 3);
  if (p) { landmarks.tower = { x: p[0], z: p[1], name: 'Galata Kulesi' }; reserveFree(p[0], p[1], 13, 13); forCircle(p[0], p[1], 9.2, (i) => { grid.solid[i] = 1; grid.occ[i] = 1; }); }
  // Anadolu: büyük cami (Çamlıca benzeri)
  p = findSpot(380, 172, 20, 31, 2);
  if (p) {
    landmarks.mosqueAS = { x: p[0], z: p[1], name: 'Çamlıca Camii', minarets: 4, small: true };
    reserveFree(p[0], p[1], 21, 32);
    reserve(p[0], p[1] + 10, 17, 17);
    reserve(p[0], p[1] - 19, 15, 11);
  }
  // Köprü kablo ankrajları (karada, kablo uçları)
  landmarks.anchors = [];
  for (const b of BRIDGES) {
    for (const side of [-1, 1]) {
      const x = side < 0 ? sahilW(b.z) - 24 : sahilE(b.z) + 24;
      for (const dz of [-12.5, 12.5]) {
        reserve(x, b.z + dz, 3.2, 2.6);
        landmarks.anchors.push({ x, z: b.z + dz, bridgeZ: b.z, side });
      }
    }
  }
  // Dev bayrak direği
  p = findSpot(300, -10, 3, 3, 2);
  if (p) { landmarks.bigFlag = { x: p[0], z: p[1] }; reserve(p[0], p[1], 1.5, 1.5); }
  // Ortaköy camii: suyun içinde, köprünün hemen güneyinde bir platform üzerinde
  {
    const z = 4, x = shoreW(z) + 17;
    landmarks.ortakoy = { x, z, name: 'Ortaköy Camii' };
  }
  // Kız Kulesi
  { const z = 215; landmarks.kizKulesi = { x: shoreE(z) - 60, z, name: 'Kız Kulesi' }; }
  // Vapur iskeleleri (su içindeki platformlar; su zaten katı)
  landmarks.piers = [
    { side: -1, z: 100, name: 'Beşiktaş İskelesi' }, { side: 1, z: 100, name: 'Üsküdar İskelesi' },
    { side: -1, z: 268, name: 'Karaköy İskelesi' }, { side: 1, z: 285, name: 'Kadıköy İskelesi' },
    { side: -1, z: -170, name: 'Bebek İskelesi' }, { side: 1, z: -170, name: 'Kandilli İskelesi' },
  ].map((q) => ({ ...q, x: (q.side < 0 ? shoreW(q.z) + 8 : shoreE(q.z) - 8) }));
  landmarks.ferryRoutes = [[0, 1], [2, 3], [4, 5]];
  // Tepelerdeki camiler (siluet)
  const cand = [[-640, 200, true, 'Süleymaniye'], [-610, -230, false], [-620, 470, false], [-300, -650, false], [640, -330, false], [655, 70, true, 'Mihrimah'], [610, 400, false], [300, -660, false], [-660, -470, false]];
  landmarks.outerMosques = cand.filter(([x, z]) => !(x > shoreW(z) - 40 && x < shoreE(z) + 40)).map(([x, z, big, name]) => ({ x, z, big, name, y: terrainY(x, z) }));
}

// ---------------- BİNALAR, AĞAÇLAR, LAMBALAR ----------------
export const buildings = [];
export const trees = [];
export const lamps = [];
export const signs = [];
export const props = [];

const PALETTE_APT = [[0.93, 0.88, 0.78], [0.95, 0.86, 0.8], [0.86, 0.88, 0.9], [0.92, 0.82, 0.66], [0.97, 0.95, 0.9], [0.84, 0.78, 0.7], [0.9, 0.8, 0.76], [0.8, 0.84, 0.78], [0.95, 0.9, 0.72]];
const PALETTE_OLD = [[0.85, 0.35, 0.3], [0.96, 0.75, 0.35], [0.45, 0.62, 0.78], [0.55, 0.72, 0.5], [0.92, 0.6, 0.55], [0.75, 0.55, 0.78], [0.98, 0.88, 0.6], [0.6, 0.45, 0.35], [0.95, 0.95, 0.92]];

function shoreTangentAngle(side, z) {
  const f = side < 0 ? shoreW : shoreE;
  const dxdz = (f(z + 1) - f(z - 1)) / 2;
  return Math.atan2(dxdz, 1);
}
export function sideOf(x, z) { return x < xc(z) ? -1 : 1; }
function inlandDist(x, z) { return sideOf(x, z) < 0 ? shoreW(z) - x : x - shoreE(z); }

function styleFor(x, z, rnd, front) {
  const side = sideOf(x, z), dist = inlandDist(x, z);
  const historic = (side < 0 && z > 150) || (side > 0 && z > 170);
  if (dist < 70 || (historic && rnd() < 0.5)) {
    const fl = 2 + Math.floor(rnd() * 3);
    return { style: 'old', h: fl * 3.2, roof: 'pitched', color: PALETTE_OLD[Math.floor(rnd() * PALETTE_OLD.length)] };
  }
  const fl = historic ? 3 + Math.floor(rnd() * 4) : (front ? 5 : 4) + Math.floor(Math.pow(rnd(), 1.5) * 6);
  return { style: 'apt', h: fl * 3, roof: rnd() < (fl <= 6 ? 0.5 : 0.32) ? 'pitched' : 'flat', color: PALETTE_APT[Math.floor(rnd() * PALETTE_APT.length)] };
}

function pushBuilding(rnd, x, z, w, d, ang, st, front, extra = {}) {
  reserve(x, z, w / 2, d / 2, ang, true);
  buildings.push({ x, z, w, d, ang, front, facade: Math.floor(rnd() * 2), seed: rnd(), y0: 0, ...st, ...extra });
}

function placeBuildings(rnd) {
  // a) Levent gökdelenleri
  for (let gz = -470; gz <= -160; gz += 28) for (let gx = -505; gx <= -295; gx += 28) {
    if (rnd() < 0.25) continue;
    const x = gx + (rnd() - 0.5) * 8, z = gz + (rnd() - 0.5) * 8;
    const w = 18 + rnd() * 9, d = 18 + rnd() * 9;
    if (!areaClear(x, z, w / 2, d / 2, 0, 1, 4)) continue;
    pushBuilding(rnd, x, z, w, d, 0, { style: 'glass', h: 55 + Math.pow(rnd(), 1.4) * 125, roof: 'flat', color: [0.85 + rnd() * 0.15, 0.92 + rnd() * 0.08, 1] }, 0);
  }
  // b) Sokak duvarları: binalar yola dizilir, bitişik nizam
  for (const r of roads) {
    if (r.kind === 'bridge') continue;
    for (const sd of [-1, 1]) {
      let s = 3 + rnd() * 4;
      while (s < r.len - 3) {
        const w0 = 9 + rnd() * 7;
        const p = pointAt(r, s + w0 / 2);
        const nx = p.nx * sd, nz = p.nz * sd;
        const towardWater = r.kind === 'sahil' && Math.abs(p.x + nx * 10 - xc(p.z)) < Math.abs(p.x - xc(p.z));
        if (towardWater || valueNoise(p.x / 85 + 7, p.z / 85 + 3) > 0.7) { s += w0; continue; }
        const setback = r.w / 2 + 3.6;
        const ang = Math.atan2(-p.dz, p.dx);
        const front = sd > 0 ? -1 : 1; // binanın yerel z ekseninde ön yüz
        let ok = false, w = w0, d = 11 + rnd() * 7;
        for (let t = 0; t < 3 && !ok; t++) {
          const cx = p.x + nx * (setback + d / 2), cz = p.z + nz * (setback + d / 2);
          if (areaClear(cx, cz, w / 2, d / 2, ang, 0.25, 3.2)) {
            const st = styleFor(cx, cz, rnd, true);
            if (st.style === 'old') { w = Math.min(w, 8 + rnd() * 4); }
            pushBuilding(rnd, cx, cz, w, d, ang, st, front);
            ok = true;
          } else { d *= 0.72; if (t === 1) w *= 0.75; }
        }
        s += w + (rnd() < 0.12 ? 2 + rnd() * 3 : 0.35);
      }
    }
  }
  // c) Ada içleri: kalan boşluklara daha alçak binalar
  const step = 13;
  for (let gz = -510; gz <= 510; gz += step) {
    for (let gx = -510; gx <= 510; gx += step) {
      const x = gx + (rnd() - 0.5) * 4, z = gz + (rnd() - 0.5) * 4;
      if (isWaterXZ(x, z) || inlandDist(x, z) < 24) continue;
      if (valueNoise(x / 85 + 7, z / 85 + 3) > 0.7) continue;
      let w = 10 + rnd() * 6, d = 9 + rnd() * 6;
      const near = nearestRoadPoint(x, z);
      const ang = near ? Math.atan2(-near.dirz, near.dirx) : 0;
      let ok = false;
      for (let t = 0; t < 2 && !ok; t++) {
        if (areaClear(x, z, w / 2, d / 2, ang, 0.6, 3.2)) ok = true; else { w *= 0.75; d *= 0.75; }
      }
      if (!ok || w < 6 || d < 6) continue;
      const st = styleFor(x, z, rnd, false);
      // ön yüz: yola bakan taraf
      let front = 0;
      if (near) { const lz = (near.x - x) * Math.sin(ang) + (near.z - z) * Math.cos(ang); front = lz < 0 ? -1 : 1; }
      pushBuilding(rnd, x, z, w, d, ang, st, front);
    }
  }
  // d) Oyun alanı dışı: tepelere tırmanan şehir (çarpışmasız)
  const mq = landmarks.outerMosques || [];
  for (let gz = -740; gz <= 740; gz += 19) {
    for (let gx = -740; gx <= 740; gx += 19) {
      if (Math.max(Math.abs(gx), Math.abs(gz)) < 532) continue;
      const x = gx + (rnd() - 0.5) * 4, z = gz + (rnd() - 0.5) * 4;
      if (x > shoreW(z) - 22 && x < shoreE(z) + 22) continue;
      if (mq.some((m) => Math.hypot(m.x - x, m.z - z) < (m.big ? 52 : 36))) continue;
      const w = 10 + rnd() * 5, d = 9 + rnd() * 5;
      const ys = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => terrainY(x + a, z + b));
      const y0 = Math.min(...ys) - 0.5, rise = Math.max(...ys) - y0;
      const st = styleFor(x, z, rnd, false);
      buildings.push({ x, z, w, d, ang: 0, front: 0, facade: Math.floor(rnd() * 2), seed: rnd(), y0, ...st, h: st.h + rise, outer: true });
    }
  }
}

function tryTree(x, z, type, rnd, s = 1) {
  if (isWaterXZ(x, z) || onDeck(x, z)) return false;
  const ix = toCell(x), iz = toCell(z);
  if (!inGrid(ix, iz) || Math.abs(x) > 512 || Math.abs(z) > 512) return false;
  const i = iz * N + ix;
  if (grid.roadDist[i] < 1.2 || grid.occ[i]) return false;
  // Yakında bina varsa koyma
  if (grid.occ[i + 1] || grid.occ[i - 1] || grid.occ[i + N] || grid.occ[i - N]) return false;
  grid.occ[i] = 1; grid.solid[i] = 1;
  trees.push({ x, z, type, s: s * (0.8 + rnd() * 0.45), r: rnd() * 6.28, tint: rnd() });
  return true;
}

function placeStreetside(rnd) {
  for (const r of roads) {
    if (r.kind === 'bridge') {
      // Köprü lambaları: tabliye kenarlarında
      for (let s = 6; s < r.len - 6; s += 18) {
        const p = pointAt(r, s);
        for (const sd of [-1, 1]) lamps.push({ x: p.x + p.nx * sd * 7.4, z: p.z + p.nz * sd * 7.4, ang: Math.atan2(-p.nx * sd, -p.nz * sd), bridge: true });
      }
      continue;
    }
    const isSahil = r.kind === 'sahil';
    for (let s = 5; s < r.len; s += 14) {
      const p = pointAt(r, s);
      const treeHere = Math.round(s / 14) % 3 !== 1; // her üç noktadan ikisine ağaç
      for (const sd of [-1, 1]) {
        // sahil: su tarafını belirle
        const ox = p.x + p.nx * sd * (r.w / 2 + 1.7), oz = p.z + p.nz * sd * (r.w / 2 + 1.7);
        const towardWater = isSahil && Math.abs(ox - xc(oz)) < Math.abs(p.x - xc(p.z));
        if (towardWater) {
          // Sahil yürüyüş yolu (promenad): lamba ve ağaç
          if (Math.round(s / 14) % 2 === 0) {
            const lx = p.x + p.nx * sd * 9.5, lz = p.z + p.nz * sd * 9.5;
            if (!isWaterXZ(lx, lz) && roadDistAt(lx, lz) > 1.5) {
              const i = toCell(lz) * N + toCell(lx);
              if (!grid.occ[i]) { grid.occ[i] = 1; grid.solid[i] = 1; lamps.push({ x: lx, z: lz, ang: Math.atan2(-p.nx * sd, -p.nz * sd) }); }
            }
          } else {
            tryTree(p.x + p.nx * sd * 11.5, p.z + p.nz * sd * 11.5, rnd() < 0.5 ? 0 : 2, rnd, 0.9);
          }
          continue;
        }
        if (treeHere) tryTree(ox, oz, rnd() < 0.78 ? 0 : 1, rnd);
      }
      // Lamba: her 2 adımda bir, dönüşümlü taraf
      if (Math.round(s / 14) % 2 === 1) {
        const sd = Math.round(s / 28) % 2 ? 1 : -1;
        const lx = p.x + p.nx * sd * (r.w / 2 + 1.0), lz = p.z + p.nz * sd * (r.w / 2 + 1.0);
        const towardWater = isSahil && Math.abs(lx - xc(lz)) < Math.abs(p.x - xc(p.z));
        if (towardWater) continue;
        const ix = toCell(lx), iz = toCell(lz);
        if (!inGrid(ix, iz)) continue;
        const i = iz * N + ix;
        if (isWaterXZ(lx, lz) || grid.occ[i] || grid.cover[i] >= 2) continue;
        grid.occ[i] = 1; grid.solid[i] = 1;
        lamps.push({ x: lx, z: lz, ang: Math.atan2(-p.nx * sd, -p.nz * sd) });
      }
    }
  }
  // Park ağaçları
  for (let z = -508; z <= 508; z += 11) for (let x = -508; x <= 508; x += 11) {
    const jx = x + (rnd() - 0.5) * 5, jz = z + (rnd() - 0.5) * 5;
    if (valueNoise(jx / 85 + 7, jz / 85 + 3) > 0.7 && inlandDist(jx, jz) > 22) {
      tryTree(jx, jz, rnd() < 0.7 ? 0 : 1, rnd, 1.1);
    }
  }
}

// Yol üzerinde s yay uzunluğundaki nokta + normal
export function pointAt(r, s) {
  const cum = r.cum;
  s = clamp(s, 0, r.len);
  let i = 1;
  while (i < cum.length - 1 && cum[i] < s) i++;
  const a = r.pts[i - 1], b = r.pts[i];
  const segL = cum[i] - cum[i - 1] || 1;
  const t = (s - cum[i - 1]) / segL;
  const dx = (b[0] - a[0]) / segL, dz = (b[1] - a[1]) / segL;
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx, dz, nx: -dz, nz: dx };
}

// ---------------- TABELALAR ----------------
function placeSigns() {
  const defs = [
    { road: sahilWRoad, z: -120, dir: -1, lines: [{ text: 'Sarıyer', arrow: 0 }, { text: 'FSM Köprüsü', arrow: 0 }] },
    { road: sahilWRoad, z: 70, dir: -1, lines: [{ text: '15 Temmuz Köp.', arrow: 0 }, { text: 'Ortaköy', arrow: 0 }] },
    { road: sahilWRoad, z: 30, dir: 1, lines: [{ text: 'Karaköy', arrow: 0 }, { text: 'Sultanahmet', arrow: 0 }] },
    { road: sahilERoad, z: -120, dir: -1, lines: [{ text: 'Beykoz', arrow: 0 }, { text: 'FSM Köprüsü', arrow: 0 }] },
    { road: sahilERoad, z: 40, dir: 1, lines: [{ text: 'Üsküdar', arrow: 0 }, { text: 'Kadıköy', arrow: 0 }] },
    { road: sahilERoad, z: -200, dir: 1, lines: [{ text: '15 Temmuz Köp.', arrow: 0 }, { text: 'Beylerbeyi', arrow: 0 }] },
  ];
  for (const d of defs) {
    const x = d.road === sahilWRoad ? sahilW(d.z) : sahilE(d.z);
    const f = d.road === sahilWRoad ? sahilW : sahilE;
    const dxdz = (f(d.z + 1) - f(d.z - 1)) / 2;
    let dx = dxdz * d.dir, dz = d.dir; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
    const nx = -dz, nz = dx; // sağ taraf normali
    const half = d.road.w / 2 + 2.4; // direkler banketin dışında
    const poles = [[x + nx * half, d.z + nz * half], [x - nx * half, d.z - nz * half]];
    for (const [px, pz] of poles) { const i = toCell(pz) * N + toCell(px); grid.solid[i] = 1; grid.occ[i] = 1; }
    // Tabela: yönün tersine bakar (sürücü görsün)
    signs.push({ x, z: d.z, ang: Math.atan2(-dx, -dz), half, lines: d.lines, dir: [dx, dz] });
  }
}

// ---------------- BÖLGE İSİMLERİ ----------------
export function zoneAt(x, z) {
  if (isWaterXZ(x, z)) {
    const b = onDeck(x, z);
    return b ? b.name : 'İstanbul Boğazı';
  }
  if (sideOf(x, z) < 0) {
    if (x < -290 && z < -150 && z > -460) return 'Levent';
    if (z < -220) return 'Sarıyer';
    if (z < -100) return 'Bebek';
    if (z < 15) return 'Ortaköy';
    if (z < 130) return 'Beşiktaş';
    if (z < 240) return 'Karaköy · Galata';
    return 'Sultanahmet';
  }
  if (z < -220) return 'Beykoz';
  if (z < -100) return 'Kandilli';
  if (z < 20) return 'Beylerbeyi';
  if (z < 160) return x > 300 ? 'Çamlıca' : 'Üsküdar';
  if (z < 250) return 'Salacak';
  return 'Kadıköy';
}

// ---------------- ROTALAR ----------------
function chaikin(pts, iters = 2, closed = true) {
  let p = pts;
  for (let k = 0; k < iters; k++) {
    const out = [];
    const n = p.length;
    const lim = closed ? n : n - 1;
    if (!closed) out.push(p[0]);
    for (let i = 0; i < lim; i++) {
      const a = p[i], b = p[(i + 1) % n];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    if (!closed) out.push(p[n - 1]);
    p = out;
  }
  return p;
}
function resample(pts, step, closed) {
  const out = [];
  const all = closed ? [...pts, pts[0]] : pts;
  let carry = 0;
  out.push(all[0]);
  for (let i = 1; i < all.length; i++) {
    const a = all[i - 1], b = all[i];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let s = step - carry;
    while (s <= L) { out.push([a[0] + (b[0] - a[0]) * s / L, a[1] + (b[1] - a[1]) * s / L]); s += step; }
    carry = L - (s - step);
  }
  if (closed && out.length > 1) {
    const f = out[0], l = out[out.length - 1];
    if (Math.hypot(f[0] - l[0], f[1] - l[1]) < step * 0.5) out.pop();
  }
  return out;
}
// Kapalı yol: noktalar + kümülatif uzunluk
export function makePath(pts, closed = true) {
  const cum = [0];
  const n = pts.length;
  for (let i = 1; i < (closed ? n + 1 : n); i++) {
    const a = pts[i - 1], b = pts[i % n];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return { pts, cum, len: cum[cum.length - 1], closed };
}
export function samplePath(path, s, lateral = 0) {
  const { pts, cum, len } = path;
  s = ((s % len) + len) % len;
  // ikili arama
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const a = pts[lo % pts.length], b = pts[hi % pts.length];
  const L = cum[hi] - cum[lo] || 1;
  const t = (s - cum[lo]) / L;
  const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
  // sağ normal (yukarı y, ileri (dx,dz) için sağ = (-dz, dx))
  return { x: a[0] + (b[0] - a[0]) * t + (-dz) * lateral, z: a[1] + (b[1] - a[1]) * t + dx * lateral, dx, dz };
}
// Bir noktanın yol üzerindeki yaklaşık s değeri (ipucu etrafında ara)
export function projectOnPath(path, x, z, hint = null, window = 80) {
  const { pts, cum } = path;
  let best = 0, bd = Infinity;
  const n = pts.length;
  let i0 = 0, i1 = n;
  if (hint != null) {
    let lo = 0, hi = cum.length - 1;
    const s = ((hint % path.len) + path.len) % path.len;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    i0 = lo - window; i1 = lo + window;
  }
  for (let k = i0; k < i1; k++) {
    const i = ((k % n) + n) % n, j = (i + 1) % n;
    if (!path.closed && j === 0) continue;
    const a = pts[i], b = pts[j];
    const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
    const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / L2, 0, 1);
    const d = (a[0] + dx * t - x) ** 2 + (a[1] + dz * t - z) ** 2;
    if (d < bd) { bd = d; best = cum[i] + t * Math.sqrt(L2); }
  }
  return { s: best, dist: Math.sqrt(bd) };
}

export const paths = { traffic: [], race: null };
function buildPaths() {
  const loopA = [...sahilPts(-1, -300, -40, 6), ...sahilPts(1, -40, -300, 6)];
  const loopB = [...sahilPts(-1, -40, 300, 6), [-340, 300], [-340, -40]];
  const loopC = [...sahilPts(1, 300, -40, 6), [340, -40], [340, 300]];
  const loopD = [[-420, -415], [-185, -415], [-185, -125], [-420, -125]];
  const loopE = [[420, -415], [420, -125], [185, -125], [185, -415]];
  // Tarihi Yarımada: Ayasofya ve Sultanahmet Camii'nin çevresinden, Divanyolu'nda tramvayın yanından geçen döngü
  const loopF = [[-420, 215], [-260, 215], [-260, 390], [-420, 390]];
  const defs = [
    { pts: loopA, lanes: [1.9, 5.2], n: 3, speed: 15, big: true },
    { pts: loopB, lanes: [1.9, 3.6], n: 1, speed: 13 },
    { pts: loopC, lanes: [1.9, 3.6], n: 1, speed: 13 },
    { pts: loopD, lanes: [2.6], n: 1, speed: 11 },
    { pts: loopE, lanes: [2.6], n: 1, speed: 11 },
    { pts: loopF, lanes: [2.6], n: 2, speed: 10 },
  ];
  for (const d of defs) {
    const fwd = resample(chaikin(resample(d.pts, 9, true), 3, true), 3, true);
    const rev = [...fwd].reverse();
    for (const pts of [fwd, rev]) {
      const path = makePath(pts, true);
      for (const lane of d.lanes) paths.traffic.push({ path, lane, n: d.n, speed: d.speed + (lane > 3 ? 2 : 0), big: !!d.big });
    }
  }
  // Yarış: Boğaz Turu
  // Aynı yolu ters yönde iki kez kullanmayan döngü (konum izleme karışmasın)
  const race = [
    ...sahilPts(-1, 200, -300, 6),
    ...sahilPts(1, -300, 130, 6),
    [260, 130], [260, -40],
    [sahilE(-40), -40], [sahilW(-40), -40],
    [-185, -40], [-185, 215],
    [sahilW(215), 215],
  ];
  paths.race = makePath(resample(chaikin(resample(race, 10, true), 3, true), 3, true), true);
  // Tarihi Yarımada: Karaköy'den sahil boyunca güneye, Divanyolu'ndan batıya (Alman Çeşmesi, Dikilitaş),
  // Sultanahmet Camii'nin batısından kuzeye, Ayasofya'nın kuzeyinden sahile dönen kısa, virajlı şehir pisti
  const yar = [
    ...sahilPts(-1, 215, 390, 6),
    [-340, 390], [-340, 300], [-420, 300], [-420, 215],
  ];
  paths.tracks = {
    bogaz: { id: 'bogaz', name: 'Boğaz Turu', path: paths.race },
    yarimada: { id: 'yarimada', name: 'Tarihi Yarımada', path: makePath(resample(chaikin(resample(yar, 10, true), 3, true), 3, true), true) },
  };
  // İki Köprü: iki yakayı iki köprüyle bağlayan hızlı tur. Anadolu Yakası: Üsküdar–Kadıköy sahili ve arka caddeler
  paths.tracks.kopru = { id: 'kopru', name: 'İki Köprü', path: makePath(resample(chaikin(resample(loopA, 10, true), 3, true), 3, true), true) };
  paths.tracks.anadolu = { id: 'anadolu', name: 'Anadolu Yakası', path: makePath(resample(chaikin(resample(loopC, 10, true), 3, true), 3, true), true) };
  paths.trackId = 'bogaz';
}
// Serbest sürüş, taksi ve polis modunda çıkış yolu
export const ROUTES = [
  { id: 'sahil', name: 'Boğaz Sahili', tag: 'Ortaköy · Beşiktaş', desc: 'Köprünün altından, deniz kenarından.' },
  { id: 'kopru', name: 'Boğaz Köprüsü', tag: '15 Temmuz Şehitler', desc: 'Avrupa’dan Asya’ya, suyun üstünden.' },
  { id: 'yarimada', name: 'Tarihi Yarımada', tag: 'Karaköy · Sultanahmet', desc: 'Ayasofya, Sultanahmet ve tramvay.' },
  { id: 'uskudar', name: 'Üsküdar Sahili', tag: 'Kız Kulesi manzarası', desc: 'Kız Kulesi’ne bakan sahil yolu.' },
  { id: 'levent', name: 'Levent', tag: 'Gökdelenler', desc: 'Kulelerin arasındaki geniş caddeler.' },
];
export function setTrack(id) {
  const t = paths.tracks[id] || paths.tracks.bogaz;
  paths.race = t.path; paths.trackId = t.id;
  return t;
}

// ---------------- TAKSİ DURAKLARI ----------------
export const destinations = [];
function buildDestinations() {
  const anchors = [
    ['Galata Kulesi', landmarks.tower], ['Sultanahmet Camii', landmarks.mosqueEU], ['Ayasofya', landmarks.ayasofya],
    ['Kapalıçarşı', (tram.monuments || []).find((m) => m.type === 'gate')], ['Çemberlitaş', (tram.monuments || []).find((m) => m.type === 'column')], ['Çamlıca Camii', landmarks.mosqueAS],
    ['Ortaköy', { x: sahilW(-2), z: -2 }], ['Beşiktaş İskelesi', { x: sahilW(100), z: 108 }], ['Bebek', { x: sahilW(-160), z: -160 }],
    ['Sarıyer', { x: sahilW(-440), z: -440 }], ['Levent', { x: -380, z: -300 }], ['Üsküdar İskelesi', { x: sahilE(100), z: 112 }],
    ['Kız Kulesi Manzarası', { x: sahilE(215), z: 215 }], ['Kadıköy İskelesi', { x: sahilE(285), z: 296 }], ['Beylerbeyi Sarayı', { x: sahilE(-20), z: -20 }],
    ['Beykoz', { x: sahilE(-430), z: -430 }], ['Kandilli', { x: sahilE(-160), z: -160 }], ['Karaköy', { x: sahilW(250), z: 250 }],
  ];
  for (const [name, a] of anchors) {
    if (!a) continue;
    const p = nearestRoadPoint(a.x, a.z, (r) => r.kind !== 'bridge');
    if (p) destinations.push({ name, x: p.x, z: p.z, dirx: p.dirx, dirz: p.dirz, w: p.road.w });
  }
}

// ---------------- DIŞ ÇEPER ----------------
function rasterStatic() {
  for (let iz = 0; iz < N; iz++) {
    const z = cellCenter(iz);
    const sw = shoreW(z), se = shoreE(z);
    for (let ix = 0; ix < N; ix++) {
      const x = cellCenter(ix);
      const i = iz * N + ix;
      if (Math.abs(x) > 514 || Math.abs(z) > 514) { grid.solid[i] = 1; continue; }
      if (x > sw && x < se && !onDeck(x, z)) grid.solid[i] = 1;
    }
  }
}

// ---------------- KURULUM ----------------
export function buildMap(progress = () => {}) {
  const rnd = mulberry32(1453);
  buildRoads();
  rasterStatic();
  rasterRoads();
  progress(0.15);
  placeLandmarks();
  placeSigns();
  placeStations();
  placeTram();
  placeBuildings(rnd);
  progress(0.3);
  placeStreetside(rnd);
  placeSahilLife(mulberry32(1923));
  buildSDF();
  buildPaths();
  placeRamps(mulberry32(777));
  placeSignals(mulberry32(1071));
  buildDestinations();
  progress(0.4);
}

// ---------------- SAHİL HAYATI (İstanbul hissi) ----------------
// Rıhtım boyunca: banklar, balıkçılar, simitçiler, çay bahçeleri, çöp kutuları, kediler; suyun kıyısında yalılar.
// Her nesne props dizisine yazılır; çarpışacak olanlar ızgarada katı işaretlenir (SDF'den önce).
export function shoreFrame(side, z, u) {
  const f = side < 0 ? shoreW : shoreE;
  const dxdz = (f(z + 1) - f(z - 1)) / 2;
  let nx = 1, nz = -dxdz; const l = Math.hypot(nx, nz); nx /= l; nz /= l;
  if (side > 0) { nx = -nx; nz = -nz; }
  // n: suya bakan normal (karadan suya). Kara içi = -n
  const sx = f(z), x = sx - nx * u, zz = z - nz * u;
  return { x, z: zz, nx, nz, tx: dxdz / Math.hypot(dxdz, 1), tz: 1 / Math.hypot(dxdz, 1), faceWater: Math.atan2(nx, nz) };
}
export const yaliZones = [
  { side: -1, z0: -282, z1: -206 }, { side: -1, z0: -150, z1: -62 },
  { side: 1, z0: -284, z1: -196 }, { side: 1, z0: -146, z1: -64 }, { side: 1, z0: 150, z1: 196 },
];
function placeSahilLife(rnd) {
  const nearBridge = (z, m) => BRIDGES.some((b) => Math.abs(z - b.z) < DECK_HALF + m);
  const nearPier = (side, z, m) => landmarks.piers.some((p) => p.side === side && Math.abs(z - p.z) < m);
  const inYali = (side, z) => yaliZones.some((y) => y.side === side && z > y.z0 - 3 && z < y.z1 + 3);
  const nearOrtakoy = (side, z) => side < 0 && Math.abs(z - 4) < 26;
  const blocked = (side, z) => Math.abs(z) > 500 || nearBridge(z, 4) || nearPier(side, z, 12) || nearOrtakoy(side, z);
  const free = (x, z) => { const ix = toCell(x), iz = toCell(z); if (!inGrid(ix, iz)) return false; const i = iz * N + ix; return !grid.occ[i] && !isWaterXZ(x, z); };
  const PALET = ['#7a1f1f', '#e9e2d0', '#d9b98c', '#8fa9b8', '#c96f4a', '#efe6c8', '#5b6e5a'];
  // Yalılar
  for (const yz of yaliZones) {
    let z = yz.z0 + 4;
    while (z < yz.z1 - 10) {
      const len = 15 + rnd() * 8;
      if (z + len > yz.z1) break;
      const zc = z + len / 2;
      if (!nearPier(yz.side, zc, 22) && !nearBridge(zc, 12)) {
        const fr = shoreFrame(yz.side, zc, 0);
        const floors = 2 + (rnd() < 0.55 ? 1 : 0);
        props.push({ type: 'yali', x: fr.x, z: fr.z, ang: fr.faceWater, len, depth: 11 + rnd() * 3, floors, color: PALET[Math.floor(rnd() * PALET.length)], seed: rnd(), side: yz.side });
        // kara tarafı yarım metre katı (su zaten katı)
        const q = shoreFrame(yz.side, zc, 0.6);
        reserve(q.x, q.z, len / 2, 0.7, fr.faceWater);
      }
      z += len + 3 + rnd() * 7;
    }
  }
  // Çay bahçeleri (sabit, bilinen sahil noktaları)
  const gardens = [{ side: -1, z: 150, name: 'Beşiktaş' }, { side: -1, z: -180 + 60, name: 'Bebek' }, { side: 1, z: 40, name: 'Üsküdar' }, { side: 1, z: 245, name: 'Moda' }];
  const gardenAt = [];
  for (const gd of gardens) {
    if (blocked(gd.side, gd.z) || inYali(gd.side, gd.z)) continue;
    const fr = shoreFrame(gd.side, gd.z, 4.6);
    props.push({ type: 'tea', x: fr.x, z: fr.z, ang: fr.faceWater, len: 26, name: gd.name, side: gd.side, seed: rnd() });
    gardenAt.push(gd);
    // masa alanı ve saksılar katı; yaya şeridi (rıhtım ile bahçe arası) açık kalır
    reserve(fr.x, fr.z, 13.2, 2.9, fr.faceWater);
  }
  const inGarden = (side, z) => gardenAt.some((g) => g.side === side && Math.abs(z - g.z) < 16);
  for (const side of [-1, 1]) {
    let lastBench = -999, lastCart = -999, lastBin = -999;
    for (let z = -500; z <= 500; z += 3) {
      if (blocked(side, z) || inYali(side, z) || inGarden(side, z)) continue;
      // Balıkçılar: köprü ve iskele yakınında kalabalık, başka yerlerde seyrek
      const hot = BRIDGES.some((b) => Math.abs(z - b.z) > DECK_HALF + 6 && Math.abs(z - b.z) < 60) || landmarks.piers.some((p) => p.side === side && Math.abs(z - p.z) > 14 && Math.abs(z - p.z) < 42);
      if (rnd() < (hot ? 0.55 : 0.05)) {
        const fr = shoreFrame(side, z + (rnd() - 0.5), 0.8);
        if (free(fr.x, fr.z)) {
          props.push({ type: 'fisher', x: fr.x, z: fr.z, ang: fr.faceWater + (rnd() - 0.5) * 0.4, seed: rnd(), sit: rnd() < 0.5 });
          reserve(fr.x, fr.z, 0.35, 0.35);
          if (rnd() < 0.35) props.push({ type: 'cat', x: fr.x - fr.nx * 1.3 + fr.tx * 0.8, z: fr.z - fr.nz * 1.3 + fr.tz * 0.8, ang: rnd() * 6.28, seed: rnd() });
        }
        continue;
      }
      if (z - lastBench >= 24) {
        const fr = shoreFrame(side, z, 1.9);
        if (free(fr.x, fr.z)) { props.push({ type: 'bench', x: fr.x, z: fr.z, ang: fr.faceWater, seed: rnd() }); reserve(fr.x, fr.z, 0.95, 0.35, fr.faceWater); lastBench = z; }
      }
      if (z - lastCart >= 75 + rnd() * 50) {
        const fr = shoreFrame(side, z, 5.0);
        if (free(fr.x, fr.z)) { props.push({ type: 'cart', x: fr.x, z: fr.z, ang: fr.faceWater + Math.PI / 2 * (rnd() < 0.5 ? 1 : -1), seed: rnd() }); reserve(fr.x, fr.z, 0.6, 1.0, fr.faceWater + Math.PI / 2); lastCart = z; }
      }
      if (z - lastBin >= 46) {
        const fr = shoreFrame(side, z + 1.5, 7.2);
        if (free(fr.x, fr.z)) { props.push({ type: 'bin', x: fr.x, z: fr.z, ang: fr.faceWater }); reserve(fr.x, fr.z, 0.3, 0.3); lastBin = z; }
      }
      if (rnd() < 0.05) {
        const fr = shoreFrame(side, z, 2.6 + rnd() * 3.4);
        if (free(fr.x, fr.z)) props.push({ type: 'cat', x: fr.x, z: fr.z, ang: rnd() * 6.28, seed: rnd() });
      }
    }
  }
  // Yürüyüş şeritleri: banklar (u≈1.9) ile tezgâhlar (u≈5) arası boş; iskele, köprü, yalı ve çay bahçesi hariç
  for (const side of [-1, 1]) {
    let z0 = null;
    for (let z = -500; z <= 503; z += 3) {
      const ok = z <= 500 && !blocked(side, z) && !inYali(side, z) && !inGarden(side, z);
      if (ok && z0 == null) z0 = z;
      if (!ok && z0 != null) { if (z - 3 - z0 >= 24) promenade.push({ side, z0: z0 + 2, z1: z - 5 }); z0 = null; }
    }
  }
  // Çay bahçesi kedileri
  for (const g of gardenAt) for (let k = 0; k < 3; k++) {
    const fr = shoreFrame(g.side, g.z + (rnd() - 0.5) * 24, 1.0 + rnd() * 0.6);
    props.push({ type: 'cat', x: fr.x, z: fr.z, ang: rnd() * 6.28, seed: rnd() });
  }
  // Balık ekmek teknesi (Karaköy iskelesi yanı)
  { const fr = shoreFrame(-1, 247, -3.6); props.push({ type: 'balikEkmek', x: fr.x, z: fr.z, ang: Math.atan2(fr.tx, fr.tz), seed: rnd() }); }
}

// ---------------- RAMPALAR (serbest sürüş) ----------------
// Düz sokaklarda, kavşaktan uzak, önünde 80 m boş yol olan noktalar. Trafik döngülerinden uzak.
export const ramps = [];
function placeRamps(rnd) {
  const cand = roads.filter((r) => (r.kind === 'street' || r.kind === 'avenue') && r.pts.length === 2 && r.len > 160);
  const trafficPts = [];
  for (const tl of paths.traffic) for (let s = 0; s < tl.path.len; s += 6) { const p = samplePath(tl.path, s); trafficPts.push(p.x, p.z); }
  const nearTraffic = (x, z) => { for (let i = 0; i < trafficPts.length; i += 2) if (Math.abs(trafficPts[i] - x) < 14 && Math.abs(trafficPts[i + 1] - z) < 14) return true; return false; };
  const coverAt = (x, z) => { const ix = toCell(x), iz = toCell(z); return inGrid(ix, iz) ? grid.cover[iz * N + ix] : 9; };
  for (let tries = 0; tries < 1500 && ramps.length < 7; tries++) {
    const r = cand[Math.floor(rnd() * cand.length)];
    const dir = rnd() < 0.5 ? 1 : -1;
    const s = 50 + rnd() * (r.len - 160);
    const p = pointAt(r, dir > 0 ? s : r.len - s);
    const dx = p.dx * dir, dz = p.dz * dir;
    let ok = true;
    for (let d = -22; d <= 62 && ok; d += 2) {
      const x = p.x + dx * d, z = p.z + dz * d;
      if (Math.abs(x) > 500 || Math.abs(z) > 500 || (Math.abs(d) < 12 && coverAt(x, z) >= 2) || sdfAt(x, z) < r.w / 2 - 0.5 || isWaterXZ(x, z) || nearTraffic(x, z)) ok = false;
    }
    if (!ok || ramps.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 110)) continue;
    // sağ şeride kaydır
    const off = r.w / 4;
    const x = p.x + (-dz) * off * -1, z = p.z + dx * off * -1;
    ramps.push({ id: 'j' + ramps.length, x, z, dx, dz, ang: Math.atan2(dx, dz), len: 8, w: 4.6, h: 1.45, road: r.name, rw: r.w });
  }
}

// ---------------- BENZİN İSTASYONLARI ----------------
// Bloğun köşesinde, yatay bir sokağın kuzeyinde: ön avlu sürülebilir, market ve pompalar katı.
export const stations = [];
function placeStations() {
  const cands = [[-400, -125], [-240, 215], [280, -210], [360, 300], [-320, 390], [300, 45]];
  for (const [x, z0] of cands) {
    if (stations.length >= 4) break;
    const cx = x, cz = z0 + 5.6 + 8.4;
    if (!areaClear(cx, cz, 12, 8.2, 0, 0.5)) continue;
    reserveFree(cx, cz, 12.5, 8.6);
    reserve(cx, cz + 5.2, 6.5, 2.8); // market binası (arka)
    for (const px of [-4.5, 4.5]) reserve(cx + px, cz - 1.2, 1.6, 0.55); // pompa adaları
    for (const [ax, az] of [[-8.5, -4.2], [8.5, -4.2], [-8.5, 1.8], [8.5, 1.8]]) reserve(cx + ax, cz + az, 0.3, 0.3); // tente direkleri
    stations.push({ x: cx, z: cz, name: ['Boğaz Petrol', 'Galata Akaryakıt', 'Anadolu Enerji', 'Marmara Petrol'][stations.length] });
  }
}

// ---------------- T1 TRAMVAYI (Divanyolu) ----------------
// Gerçek T1 hattı Sultanahmet'ten Çemberlitaş ve Beyazıt'a Divanyolu'ndan geçer. Haritadaki Divanyolu Caddesi'nin
// ortasına ray, kenarlarına katener direkleri, kaldırımlara durak sundurmaları yerleştirilir.
export const promenade = [];
export const tram = { ok: false, z: 0, x0: 0, x1: 0, stops: [], poles: [], shelters: [] };
function placeTram() {
  const r = roads.find((q) => q.name === 'Divanyolu Caddesi');
  if (!r) return;
  const z = r.pts[0][1], xa = Math.min(r.pts[0][0], r.pts[1][0]), xb = Math.max(r.pts[0][0], r.pts[1][0]);
  tram.z = z; tram.x0 = xa + 12; tram.x1 = xb - 24; tram.hw = r.w / 2;
  const half = 16.6; // 33 m'lik araç
  tram.stops = [
    { x: tram.x0 + half + 1, name: 'Beyazıt - Kapalıçarşı' },
    { x: -380, name: 'Çemberlitaş' },
    { x: tram.x1 - half - 1, name: 'Sultanahmet' },
  ];
  const crossX = VXW.filter((x) => x > xa && x < xb);
  const free = (cx, cz, hx, hz) => forRect(cx, cz, hx, hz, 0, (i) => (grid.occ[i] || grid.solid[i] ? false : undefined));
  // katener direkleri: kavşaklardan uzak, iki kenarda, ~34 m arayla
  for (let x = tram.x0 - 6; x <= tram.x1 + 18; x += 34) {
    if (crossX.some((c) => Math.abs(c - x) < 10)) continue;
    const pair = [];
    for (const sd of [-1, 1]) {
      const pz = z + sd * (tram.hw + 0.55);
      if (free(x, pz, 0.5, 0.5)) pair.push(pz);
    }
    if (pair.length === 2) { for (const pz of pair) reserve(x, pz, 0.5, 0.5); tram.poles.push(x); }
  }
  // durak sundurmaları: önce güney, olmazsa kuzey kaldırımı
  for (const st of tram.stops) {
    for (const sd of [1, -1]) {
      const cz = z + sd * (tram.hw + 1.7);
      if (!free(st.x, cz, 3.4, 0.9)) continue;
      reserveFree(st.x, cz, 3.4, 0.9);
      reserve(st.x, cz + sd * 0.6, 3.2, 0.25); // arka cam duvar
      tram.shelters.push({ x: st.x, z: cz, side: sd, name: st.name });
      break;
    }
  }
  // T1 duraklarının yanındaki tarihi anıtlar: Çemberlitaş Sütunu ve Dikilitaş (kuzey kaldırımının arkası)
  tram.monuments = [];
  const mons = [
    { type: 'column', near: tram.stops[1].x, name: 'Çemberlitaş Sütunu', info: 'MS 330 · Konstantin Sütunu', hx: 3.6, hz: 3.6, sx: 2.5, sz: 2.5 },
    { type: 'obelisk', near: tram.stops[2].x, name: 'Dikilitaş', info: 'MS 390 · Theodosius Dikilitaşı', hx: 3.6, hz: 3.6, sx: 2.5, sz: 2.5 },
    { type: 'gate', near: tram.stops[0].x, name: 'Kapalıçarşı', info: '15. yüzyıldan beri · Beyazıt Kapısı', hx: 10.5, hz: 7.5, sx: 10, sz: 7 },
    { type: 'fountain', near: tram.stops[2].x - 9, name: 'Alman Çeşmesi', info: '1901 · Sultanahmet Meydanı', hx: 3.6, hz: 3.6, sx: 2.6, sz: 2.6 },
  ];
  for (const mo of mons) {
    for (const off of [0, -9, 9, -18, 18, -27, 27]) {
      const x = mo.near + off, cz = z - (tram.hw + 1.2 + mo.hz);
      if (!free(x, cz, mo.hx, mo.hz)) continue;
      reserveFree(x, cz, mo.hx, mo.hz);
      reserve(x, cz + (mo.type === 'gate' ? 0.6 : 0), mo.sx, mo.type === 'gate' ? mo.sz - 0.6 : mo.sz); // kaide/duvar: araç çarparsa durur
      tram.monuments.push({ ...mo, x, z: cz });
      break;
    }
  }
  tram.ok = true;
}

// ---------------- TRAFİK IŞIKLARI ----------------
// Yatay ve dikey düz yolların kesişimleri ile ara sokakların sahil yoluna bağlandığı T kavşaklar.
export const signals = [];
function placeSignals(rnd) {
  const hor = roads.filter((r) => r.pts.length === 2 && r.pts[0][1] === r.pts[1][1] && r.kind !== 'bridge');
  const ver = roads.filter((r) => r.pts.length === 2 && r.pts[0][0] === r.pts[1][0]);
  const trafficPts = [];
  for (const tl of paths.traffic) for (let s = 0; s < tl.path.len; s += 5) { const p = samplePath(tl.path, s); trafficPts.push([p.x, p.z]); }
  const busy = (x, z) => trafficPts.some((q) => Math.abs(q[0] - x) < 7 && Math.abs(q[1] - z) < 7);
  const cand = [];
  for (const h of hor) for (const v of ver) {
    const x = v.pts[0][0], z = h.pts[0][1];
    const hx0 = Math.min(h.pts[0][0], h.pts[1][0]), hx1 = Math.max(h.pts[0][0], h.pts[1][0]);
    const vz0 = Math.min(v.pts[0][1], v.pts[1][1]), vz1 = Math.max(v.pts[0][1], v.pts[1][1]);
    if (x <= hx0 + 3 || x >= hx1 - 3 || z <= vz0 + 3 || z >= vz1 - 3 || Math.abs(x) > 480 || Math.abs(z) > 480) continue;
    cand.push({ x, z, hw: h.w / 2, vw: v.w / 2, score: (busy(x, z) ? 2 : 0) + (h.kind === 'avenue' ? 1 : 0) + rnd() });
  }
  // sahil T kavşakları (ara sokağın sahil yoluna bağlandığı yer)
  for (const h of hor) {
    for (const end of h.pts) {
      const z = end[1];
      if (Math.abs(z) > 470 || BRIDGES.some((b) => Math.abs(b.z - z) < 30)) continue;
      const onW = Math.abs(end[0] - sahilW(z)) < 2, onE = Math.abs(end[0] - sahilE(z)) < 2;
      if (!onW && !onE) continue;
      cand.push({ x: end[0], z, hw: h.w / 2, vw: 7, sahil: onW ? -1 : 1, score: 2.5 + rnd() });
    }
  }
  cand.sort((a, b) => b.score - a.score);
  for (const c of cand) {
    if (signals.length >= 16) break;
    if (signals.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < 95)) continue;
    if (Math.hypot(c.x - sahilW(25), c.z - 25) < 40) continue; // başlangıç noktasının dibinde olmasın
    c.t0 = rnd() * 24;
    c.heads = [];
    const ox = c.vw + 1.3, oz = c.hw + 1.3;
    // [x, z, bakış açısı, eksen]: sağ ön köşe, yaklaşan sürücüye dönük
    for (const [hx, hz, ang, axis] of [[-ox, oz, Math.PI, 'V'], [ox, -oz, 0, 'V'], [ox, oz, -Math.PI / 2, 'H'], [-ox, -oz, Math.PI / 2, 'H']]) {
      const x = c.x + hx, z = c.z + hz;
      if (isWaterXZ(x, z) || (c.sahil && Math.sign(x - c.x) === -c.sahil * -1 && Math.abs(x - c.x) > 0 && (c.sahil < 0 ? x > c.x : x < c.x))) continue;
      const ix = toCell(x), iz = toCell(z);
      if (!inGrid(ix, iz) || grid.solid[iz * N + ix]) continue;
      reserve(x, z, 0.3, 0.3);
      c.heads.push({ x, z, ang, axis });
    }
    if (c.heads.length >= 2) signals.push(c);
  }
}
// Işık durumu: 24 sn döngü, yatay (H) önce
export function signalState(sg, axis, t) {
  const k = (((t + sg.t0) % 24) + 24) % 24;
  const ph = axis === 'H' ? k : (k + 12) % 24;
  return ph < 9 ? 'g' : ph < 11 ? 'y' : 'r';
}

// Oyuncu başlangıç noktaları
export function routeSpawn(id) {
  if (id === 'kopru') { const z = BRIDGES[1].z; return { x: shoreW(z) + 10, z: z + 3.5, heading: Math.PI / 2 }; }
  if (id === 'levent') {
    const p = nearestRoadPoint(-380, -300, (r) => r.kind !== 'bridge'), off = Math.min(3.5, p.road.w / 4);
    return { x: p.x - p.dirz * off, z: p.z + p.dirx * off, heading: Math.atan2(p.dirx, p.dirz) };
  }
  if (id === 'yarimada' || id === 'uskudar') { // yarımada: güneye, Üsküdar: kuzeye, ikisi de kendi sağ şeridinde
    const f = id === 'yarimada' ? sahilW : sahilE, z = id === 'yarimada' ? 236 : 282, d = id === 'yarimada' ? 1 : -1;
    const dx = (f(z + d) - f(z - d)) / 2, l = Math.hypot(dx, 1), tx = dx / l, tz = d / l;
    return { x: f(z) - tz * 3.5, z: z + tx * 3.5, heading: Math.atan2(tx, tz) };
  }
  return spawnPoint('free');
}
export function spawnPoint(kind = 'free') {
  if (kind === 'race') {
    const p = samplePath(paths.race, 0);
    return { x: p.x, z: p.z, heading: Math.atan2(p.dx, p.dz) };
  }
  const z = 25;
  const x = sahilW(z) + 3.5; // sağ şerit (kuzeye giderken sağ = doğu)
  const dxdz = (sahilW(z - 1) - sahilW(z + 1)) / 2;
  return { x, z, heading: Math.atan2(dxdz, -1) };
}
