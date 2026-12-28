// Elle vites ve kademeli gaz testi
import * as M from '../src/map.js';
import { Vehicle } from '../src/vehicle.js';
import { CAR_DEFS } from '../src/carmodel.js';
M.buildMap(); const dt = 1 / 120; let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'OK  ' : 'HATA'} ${n} ${x}`); };
const run = (def, man, up, T = 25) => { const v = new Vehicle(def); v.assist = { manual: man }; let t100 = 0, dist = 0, t400 = 0, n = 0; for (let t = 0; t < T; t += dt) { v.step(dt, { throttle: 1, brake: 0, steer: 0 }); dist += v.vf * dt; if (up && v.gearX > up && v.gear < 6 && v.shift(1)) n++; if (!t100 && v.kmh >= 100) t100 = t; if (!t400 && dist >= 400) t400 = t; } return { t100, t400, top: v.kmh, gear: v.gear, n }; };
const f = (r) => `400 m ${r.t400.toFixed(1)} sn, son hız ${r.top.toFixed(0)}, vites ${r.gear}`;
for (const def of CAR_DEFS) {
  const a = run(def, false), p = run(def, true, 0.95), e = run(def, true, 0.6), k = run(def, true, 0);
  if (def.noGear) { ok(`${def.name}: vitessiz, elle ayarda aynı`, a.t400 === p.t400); continue; }
  ok(def.name.padEnd(12), p.t400 < a.t400 * 1.01 && p.t400 > a.t400 * 0.85 && e.t400 > p.t400 && Math.abs(p.top - a.top) < a.top * 0.03 && k.gear === 1 && k.top < a.top * 0.2, `otomatik ${f(a)} | iyi vites ${f(p)} | erken ${f(e)} | hiç değiştirmeden ${k.top.toFixed(0)} km/s`);
}
const gt = CAR_DEFS[0], v = new Vehicle(gt); v.assist = { manual: true }; v.vz = v.vf = gt.stats.maxSpeed * 0.7; v.gear = 5;
ok('çok hızlıyken 2. vitese inmez', v.shift(-1) === 'high' && v.gear === 5);
const slow = (g) => { const q = new Vehicle(gt); q.assist = { manual: g > 0 }; q.vz = q.vf = 25; q.gear = g || 1; for (let i = 0; i < 240; i++) q.step(dt, { throttle: 0, brake: 0, steer: 0 }); return 25 - q.vf; };
ok('motor freni düşük viteste daha güçlü', slow(3) > slow(5) && slow(5) > slow(0), `(2 sn'de 3. vites ${slow(3).toFixed(1)}, 5. vites ${slow(5).toFixed(1)}, otomatik ${slow(0).toFixed(1)} m/sn yavaşlar)`);
const hold = (th) => { const q = new Vehicle(gt); for (let i = 0; i < 60 * 120; i++) q.step(dt, { throttle: th, brake: 0, steer: 0 }); return q.kmh; }, H = [0.12, 0.3, 0.5, 0.75, 1].map(hold);
ok('gaz azaldıkça sabit hız düşer', H.every((h, i) => !i || h > H[i - 1] + 5), H.map((h) => h.toFixed(0)).join(' < ') + ' km/s');
{ const q = new Vehicle(gt); q.assist = { manual: true }; q.vz = q.vf = 20; q.gear = 4; for (let i = 0; i < 600; i++) q.step(dt, { throttle: 0, brake: q.vf > 0.2 ? 1 : 0, steer: 0 }); ok('durunca birinci vites', q.gear === 1); for (let i = 0; i < 120; i++) q.step(dt, { throttle: 0, brake: 1, steer: 0 }); ok('elle viteste geri gider', q.vf < -1 && q.gear === -1); }
if (bad) process.exitCode = 1;
