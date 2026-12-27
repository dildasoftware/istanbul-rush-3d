// Fizik ayar testi: 0-100, son hız, viraj yarıçapı, drift
import * as M from '../src/map.js';
import { Vehicle } from '../src/vehicle.js';
import { CAR_DEFS } from '../src/carmodel.js';
M.buildMap();
const dt = 1 / 120;
for (const def of CAR_DEFS) {
  const v = new Vehicle(def);
  // düz ve açık bir alan: köprü tabliyesi yerine SDF'yi atlamak için collide çağırmıyoruz
  v.reset(0, 0, 0);
  let t = 0, t100 = null;
  while (t < 40) { v.step(dt, { throttle: 1, brake: 0, steer: 0 }); t += dt; if (t100 == null && v.kmh >= 100) t100 = t; }
  const top = v.kmh;
  // fren 100->0
  v.reset(0, 0, 0); v.vz = 100 / 3.6; v.vf = v.vz;
  let d = 0; while (v.vf > 0.1) { const z0 = v.z; v.step(dt, { throttle: 0, brake: 1, steer: 0 }); d += v.z - z0; }
  // 60 km/s tam direksiyon dönüş yarıçapı
  v.reset(0, 0, 0); v.vz = 60 / 3.6;
  for (let i = 0; i < 600; i++) v.step(dt, { throttle: 0.35, brake: 0, steer: 1 });
  const R = v.speed / Math.max(1e-3, Math.abs(v.yaw));
  // el freni drifti
  v.reset(0, 0, 0); v.vz = 80 / 3.6; let maxDrift = 0, maxSlip = 0;
  for (let i = 0; i < 240; i++) { v.step(dt, { throttle: 1, brake: 0, steer: 1, handbrake: i < 60 }); maxDrift = Math.max(maxDrift, v.drift); maxSlip = Math.max(maxSlip, Math.abs(Math.atan2(v.vs, Math.abs(v.vf)))); }
  console.log(`${def.name.padEnd(14)} 0-100: ${t100 ? t100.toFixed(1) + 's' : '-'}  son hız: ${top.toFixed(0)} km/s  fren 100-0: ${d.toFixed(1)} m  60'ta viraj R: ${R.toFixed(1)} m  drift: ${maxDrift.toFixed(2)} kayma: ${(maxSlip * 57.3).toFixed(0)}°`);
}
