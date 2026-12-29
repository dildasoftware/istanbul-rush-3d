// Kurye vardiyası kuralları (THREE'siz, Node'da test edilir). Oyun olayları update() dönüşüyle öğrenir.
// Vardiya süresi biter: vardiya kapanır. Her teslimat süreyi uzatır, geciken az uzatır.
import * as M from './map.js';
import { clamp } from './util.js';

export const SHIFT = 150;
const SHOPS = ['Mahalle Dönercisi', 'Usta Lahmacun', 'Köşe Börekçisi', 'Anne Eli Lokantası', 'Bizim Pideci', 'Sokağın Köftecisi', 'Çorbacı Dede', 'Tatlı Durağı', 'Fırın Sıcağı', 'Balıkçı Kaptan'];
const NAMES = ['Ayşe Hanım', 'Kadir Bey', 'Zeynep', 'Mehmet Amca', 'Elif', 'Hatice Teyze', 'Burak', 'Selin', 'Yusuf Bey', 'Nermin Hanım', 'Can', 'Fatma Teyze'];
const pick = (a, r) => a[Math.floor(r() * a.length)];

// Yol kenarında, aynı yakada, durulabilir bir nokta. Bulunamazsa aralık genişler, son çare en yakın yol.
export function roadside(x, z, dmin, dmax, rnd = Math.random) {
  const side = M.sideOf(x, z);
  for (let tries = 0; tries < 260; tries++) {
    const k = 1 + Math.floor(tries / 90) * 0.4, r = M.roads[Math.floor(rnd() * M.roads.length)];
    if (r.kind === 'bridge') continue;
    const p = M.pointAt(r, 8 + rnd() * Math.max(1, r.len - 16)), sd = rnd() < 0.5 ? -1 : 1, o = r.w / 2 + 1.6;
    const px = p.x + p.nx * sd * o, pz = p.z + p.nz * sd * o, d = Math.hypot(px - x, pz - z);
    if (d < dmin / k || d > dmax * k || M.sideOf(px, pz) !== side || M.inForest(px, pz) || M.isWaterXZ(px, pz) || M.sdfAt(px, pz) < 0.5 || M.sdfAt(p.x, p.z) < 2) continue;
    return { x: px, z: pz, rx: p.x, rz: p.z, d };
  }
  const q = M.nearestRoadPoint(x + dmin * 0.7, z, (r) => r.kind !== 'bridge'); return { x: q.x, z: q.z, rx: q.x, rz: q.z, d: Math.hypot(q.x - x, q.z - z) };
}

export function createShift(x, z, rnd = Math.random) {
  const C = { left: SHIFT, t: 0, phase: 'shop', shop: null, drops: [], i: 0, timer: 0, quality: 100, streak: 0, bestStreak: 0, flawless: 0, bestFlawless: 0, earned: 0, done: 0, late: 0, spoiled: 0, over: false };
  const limit = (d) => d * 1.25 / 9.5 + 14;
  const newShop = (px, pz) => { C.phase = 'shop'; C.shop = { ...roadside(px, pz, 90, 260, rnd), name: pick(SHOPS, rnd) }; C.drops = []; C.i = 0; C.quality = 100; };
  newShop(x, z);
  Object.defineProperty(C, 'target', { get: () => (C.phase === 'shop' ? C.shop : C.drops[C.i]) });
  // v: {x,z,vf}, impact: bu karedeki çarpma hızı (m/s)
  C.update = (dt, v, impact = 0) => {
    const ev = []; if (C.over) return ev;
    C.t += dt; C.left = Math.max(0, C.left - dt);
    if (C.phase === 'drop') {
      C.timer -= dt;
      if (impact > 3) { const q0 = C.quality; C.quality = Math.max(0, C.quality - Math.min(45, (impact - 3) * 4)); if (q0 > C.quality + 0.5) ev.push({ type: 'hit', quality: C.quality }); }
      if (C.quality <= 0) { C.spoiled++; C.streak = 0; C.flawless = 0; ev.push({ type: 'spoiled' }); newShop(v.x, v.z); ev.push({ type: 'target' }); }
    }
    const T = C.target;
    if (C.left > 0 && Math.hypot(v.x - T.x, v.z - T.z) < 8 && Math.abs(v.vf) < 4) {
      if (C.phase === 'shop') {
        const n = 1 + Math.min(2, Math.floor(C.done / 3)); let px = T.rx, pz = T.rz; C.drops = [];
        for (let k = 0; k < n; k++) { const q = roadside(px, pz, 130, 360, rnd); C.drops.push({ ...q, name: `${pick(NAMES, rnd)}, ${M.zoneAt(q.x, q.z)}` }); px = q.rx; pz = q.rz; }
        C.phase = 'drop'; C.i = 0; C.quality = 100; C.timer = limit(C.drops[0].d); ev.push({ type: 'loaded', n, to: C.drops[0].name });
      } else {
        const late = C.timer < 0, q = C.quality / 100; C.streak = late ? 0 : C.streak + 1; C.bestStreak = Math.max(C.bestStreak, C.streak);
        C.flawless = !late && C.quality >= 100 ? C.flawless + 1 : 0; C.bestFlawless = Math.max(C.bestFlawless, C.flawless);
        const mult = 1 + Math.min(10, Math.max(0, C.streak - 1)) * 0.1, base = 30 + T.d * 0.11, tip = late ? 0 : clamp(C.timer, 0, 40) * 1.2 * q;
        const pay = Math.round((late ? base * 0.5 : base * mult + tip) * (0.5 + q * 0.5)), add = Math.round(late ? 8 : Math.max(12, 26 - C.done * 0.6));
        C.earned += pay; C.done++; if (late) C.late++; C.left += add;
        ev.push({ type: 'delivered', pay, late, tip: Math.round(tip), add, streak: C.streak, mult });
        C.i++; if (C.i < C.drops.length) C.timer = limit(C.drops[C.i].d); else newShop(v.x, v.z);
      }
      ev.push({ type: 'target' });
    }
    if (C.left <= 0) { C.over = true; ev.push({ type: 'over' }); }
    return ev;
  };
  return C;
}
