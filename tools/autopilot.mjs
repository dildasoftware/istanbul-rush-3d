// Otomatik oyun testi (Node, render yok): her araçla yarış rotasını sür, takılma/duvardan geçme/NaN ara,
// duvara tam hızla çarpma testi yap, trafik yollarının açık olduğunu doğrula.
import * as M from '../src/map.js';
import { Vehicle } from '../src/vehicle.js';
import { CAR_DEFS } from '../src/carmodel.js';
import { racerControl } from '../src/traffic.js';
M.buildMap();
// kullanım: node tools/autopilot.mjs [bogaz|yarimada]
if (process.argv[2]) console.log('pist:', M.setTrack(process.argv[2]).name);
const P = M.paths.race, dt = 1 / 120;
let fail = 0;
for (const def of CAR_DEFS) {
  const v = new Vehicle(def);
  const s0 = M.samplePath(P, 0);
  v.reset(s0.x, s0.z, Math.atan2(s0.dx, s0.dz));
  let hint = 0, prevS = 0, lap = 0, half = false, where = '', t = 0, stuck = 0, maxStuck = 0, minSdf = 99, nan = false, impacts = 0, hard = 0;
  while (lap < 2 && t < 600) {
    const pr = M.projectOnPath(P, v.x, v.z, hint, 30); hint = pr.s;
    if (pr.s > P.len * 0.45 && pr.s < P.len * 0.55) half = true;
    if (half && prevS > P.len * 0.8 && pr.s < P.len * 0.2) { lap++; half = false; }
    prevS = pr.s;
    const sp = Math.abs(v.vf);
    const c = racerControl(v, P, pr.s, 0, []);
    v.step(dt, { throttle: c.thr, brake: c.brk, steer: c.steer });
    const imp = v.collide();
    if (imp > 3) impacts++; if (imp > 10) { hard++; if (process.env.V) console.log(`   sert çarpma ${def.id} s=${pr.s.toFixed(0)} (${v.x.toFixed(1)}, ${v.z.toFixed(1)}) imp=${imp.toFixed(1)} sdf=${M.sdfAt(v.x, v.z).toFixed(2)}`); }
    const sd = M.sdfAt(v.x, v.z); minSdf = Math.min(minSdf, sd);
    if (!Number.isFinite(v.x) || !Number.isFinite(v.z) || !Number.isFinite(v.h)) { nan = true; break; }
    if (sp < 1) { stuck += dt; maxStuck = Math.max(maxStuck, stuck); } else stuck = 0;
    if (stuck > 4) { where = ` takıldığı yer (${v.x.toFixed(0)}, ${v.z.toFixed(0)}) s=${pr.s.toFixed(0)}`; break; }
    t += dt;
  }
  const ok = lap >= 2 && !nan && maxStuck < 4 && minSdf > -0.6;
  if (!ok) fail++;
  console.log(`${ok ? 'OK  ' : 'HATA'} ${def.name.padEnd(13)} 2 tur: ${t.toFixed(1)} s, takılma maks ${maxStuck.toFixed(1)} s, min SDF ${minSdf.toFixed(2)}, çarpma ${impacts} (sert ${hard})${nan ? ' NaN!' : ''}${where}`);
}
// Duvara tam hızla çarpma: duvarın içinden geçmemeli
for (const def of CAR_DEFS) {
  const v = new Vehicle(def);
  // köprü tabliyesinin ortası, yanlamasına (korkuluğa) sür
  const b = M.BRIDGES[1], x = M.xc(b.z);
  v.reset(x, b.z, 0); v.vz = 150 / 3.6; v.vf = v.vz;
  let minSdf = 99, nan = false;
  for (let i = 0; i < 240; i++) { v.step(dt, { throttle: 1, brake: 0, steer: 0 }); v.collide(); minSdf = Math.min(minSdf, M.sdfAt(v.x, v.z)); if (!Number.isFinite(v.x)) nan = true; }
  const inWater = M.isWaterXZ(v.x, v.z) && !M.onDeck(v.x, v.z);
  const ok = !nan && !inWater && minSdf > -0.8;
  if (!ok) fail++;
  console.log(`${ok ? 'OK  ' : 'HATA'} ${def.name.padEnd(13)} köprü korkuluğuna 150 km/s: suya düşmedi=${!inWater}, min SDF ${minSdf.toFixed(2)}`);
}
// Trafik şeritleri açık mı
let bad = 0;
for (const tl of M.paths.traffic) for (let s = 0; s < tl.path.len; s += 4) { const p = M.samplePath(tl.path, s, tl.lane); if (M.sdfAt(p.x, p.z) < 0.6) bad++; }
console.log(`${bad ? 'UYARI' : 'OK  '} trafik şeritlerinde engelli örnek: ${bad}`);
process.exit(fail ? 1 : 0);
