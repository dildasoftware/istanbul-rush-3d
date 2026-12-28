// Direksiyon hissi ölçümü: komuttan dönüşe kadar geçen süre, şerit değiştirme, küçük düzeltme hassasiyeti
import * as M from '../src/map.js';
import { Vehicle } from '../src/vehicle.js';
import { CAR_DEFS } from '../src/carmodel.js';
import { tiltCurve, tiltFilter, TILT } from '../src/tilt.js';
import { digitalSteer, laneAssist } from '../src/steer.js';
M.buildMap();
const dt = 1 / 120, F = 1 / 60;
const mk = (def, kmh) => { const v = new Vehicle(def); v.reset(0, 0, 0); v.vz = kmh / 3.6; v.vf = v.vz; for (let i = 0; i < 20; i++) v.step(dt, { throttle: 0.4, brake: 0, steer: 0 }); return v; };
const run = (v, T, f) => { const out = []; for (let t = 0; t < T; t += F) { const s = f(t); for (let k = 0; k < 2; k++) v.step(dt, { throttle: 0.4, brake: 0, steer: s }); out.push([t + F, Math.abs(v.yaw), v.x, v.h]); } return out; };
const at = (o, frac) => { const m = o[o.length - 1][1]; const q = o.find((p) => p[1] >= m * frac); return q ? q[0] * 1000 : NaN; };
const ids = process.argv[2] ? process.argv[2].split(',') : ['gt', 'taxi', 'poyraz'];
for (const def of CAR_DEFS.filter((d) => ids.includes(d.id) || ids[0] === 'hepsi')) for (const kmh of [50, 100, 150]) {
  if (kmh / 3.6 > def.stats.maxSpeed) continue;
  let s = 0; const key = run(mk(def, kmh), 1.2, () => (s = digitalSteer(s, 1, F, 1, kmh)));
  let d = 0; const full = TILT.full, tilt = run(mk(def, kmh), 1.2, (t) => { d = tiltFilter(d, Math.min(full, t * 160), F); return tiltCurve(d, 1); });
  // bırakınca toparlanma: tam dönüşten sonra dönüş hızının %10'a inmesi
  s = 0; const v = mk(def, kmh); run(v, 0.8, () => (s = digitalSteer(s, 1, F, 1, kmh))); const y0 = Math.abs(v.yaw), rel = run(v, 1.2, () => (s = digitalSteer(s, 0, F, 1))), r10 = rel.find((p) => p[1] < y0 * 0.1);
  // kısa dokunuş (80 ms): küçük düzeltmenin derecesi
  s = 0; const tap = run(mk(def, kmh), 1, (t) => (s = digitalSteer(s, t < 0.08 ? 1 : 0, F, 1, kmh))), deg = Math.abs(tap[tap.length - 1][3]) * 57.3;
  const small = run(mk(def, kmh), 1.5, () => tiltCurve(4, 1)), s4 = small[small.length - 1][1] * 57.3, big = tilt[tilt.length - 1][1] * 57.3;
  console.log(`${def.name.padEnd(12)} ${String(kmh).padStart(3)} km/s  tuş %50/%90: ${at(key, .5).toFixed(0)}/${at(key, .9).toFixed(0)} ms  eğme: ${at(tilt, .5).toFixed(0)}/${at(tilt, .9).toFixed(0)} ms  bırakınca: ${r10 ? (r10[0] * 1000).toFixed(0) : '>1200'} ms  dokunuş: ${deg.toFixed(1)}°  4° eğim: ${s4.toFixed(1)}°/sn  tam: ${big.toFixed(0)}°/sn`);
}

// Şerit yardımı: yola 6° sapmış ve direksiyon boşta bırakılmış araç düzelmeli, sağ ve solda aynı davranmalı
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(`${c ? 'OK  ' : 'HATA'} ${n} ${x}`); };
const R = { w: 14 }, def0 = CAR_DEFS.find((d) => d.id === 'gt');
for (const [name, off, dev] of [['sağa sapmış', 0, -6], ['sola sapmış', 0, 6], ['sağ kenarda', 6.2, 0], ['sol kenarda', -6.2, 0]]) for (const amt of [0, 0.5]) {
  const v = mk(def0, 90); v.x = -off; v.z = 0; v.h = dev / 57.3; v.vx = Math.sin(v.h) * 25; v.vz = Math.cos(v.h) * 25; let far = 0;
  for (let t = 0; t < 3; t += dt) { const s = laneAssist(v, 0, { x: 0, z: v.z, dirx: 0, dirz: 1, dist: Math.abs(v.x), road: R }, amt); v.step(dt, { throttle: 0.3, brake: 0, steer: s }); far = Math.max(far, Math.abs(v.x)); }
  if (amt) ok(`şerit yardımı, ${name}`, Math.abs(v.h * 57.3) < 2 && far < 6.9, `(son açı ${(v.h * 57.3).toFixed(1)}°, yoldan en çok ${far.toFixed(1)} m)`); else console.log(`     yardımsız, ${name}: son açı ${(v.h * 57.3).toFixed(1)}°, ${far.toFixed(1)} m`);
}
ok('dönüşte karışmaz', laneAssist(Object.assign(mk(def0, 90), { h: 0.1 }), 0.6, { x: 0, z: 0, dirx: 0, dirz: 1, dist: 0, road: R }, 1) === 0.6, '');
if (bad) process.exitCode = 1;
