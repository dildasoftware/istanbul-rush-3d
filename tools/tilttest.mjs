// Eğerek sürüş testi: yön, tutuş açısı, süreklilik, titreme, gecikme ve titrek elle iki tur sürüş
import { tiltDegrees, tiltCurve, tiltFilter, fixAngle, TILT } from '../src/tilt.js';
import * as M from '../src/map.js';
import { Vehicle } from '../src/vehicle.js';
import { CAR_DEFS } from '../src/carmodel.js';
import { racerControl } from '../src/traffic.js';
import { mulberry32 } from '../src/util.js';
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'OK  ' : 'HATA'} ${n} ${x}`); };
const D = Math.PI / 180;
// Bağımsız model: telefon ekran ekseninde. pitch = yataydan kaldırma, roll = ekran düzleminde saat yönüne çevirme.
// Yukarı vektöründen W3C beta/gamma üretilir.
function pose(pitch, roll, ang) {
  const s = [-Math.sin(roll * D) * Math.sin(pitch * D), Math.cos(roll * D) * Math.sin(pitch * D), Math.cos(pitch * D)];
  const a = ang * D, x = s[0] * Math.cos(a) + s[1] * Math.sin(a), y = -s[0] * Math.sin(a) + s[1] * Math.cos(a), z = s[2];
  let beta = Math.asin(Math.max(-1, Math.min(1, y))) / D, gamma = Math.atan2(-x, z) / D;
  if (z < 0) { beta = (y >= 0 ? 180 : -180) - beta; gamma = Math.atan2(x, -z) / D; }
  return [beta, gamma];
}
for (const ang of [0, 90, 180, 270, -90]) {
  let sign = true, level = 0, jump = 0;
  for (let p = 20; p <= 110; p += 5) {
    let prev = null;
    for (let r = -40; r <= 40; r += 1) {
      const d = tiltDegrees(...pose(p, r, ang), ang);
      if (r === 0) level = Math.max(level, Math.abs(d)); else if (Math.sign(d) !== Math.sign(r)) sign = false;
      if (prev != null) jump = Math.max(jump, Math.abs(d - prev)); prev = d;
    }
  }
  ok(`ekran açısı ${ang}: sağ=sağ, sol=sol`, sign && level < 1e-6 && jump < 1.3, `(düzken ${level.toFixed(3)}°, 1° harekette en büyük değişim ${jump.toFixed(2)}°)`);
}
ok('ekran açısı yanlış 0 bildirilse de yan tutuş doğru', [90, 270].every((a) => [-30, -10, 10, 30].every((r) => { const [b, g] = pose(50, r, a); return Math.sign(tiltDegrees(b, g, fixAngle(b, g, 0, true))) === Math.sign(r); })));
ok('masada yatık, sağ kenar aşağı → sağ', tiltDegrees(0, 20, 0) > 19.9 && tiltDegrees(0, -20, 0) < -19.9);
for (const s of [0.6, 1, 1.6]) console.log(`     hassasiyet ${s}: ` + [2, 5, 10, 15, 20, 30, 45].map((d) => `${d}°→%${Math.round(tiltCurve(d, s) * 100)}`).join('  '));
ok('ölü bölgede sıfır, kenarında sıçrama yok', tiltCurve(TILT.dead) === 0 && tiltCurve(TILT.dead + 0.1) < 0.01 && tiltCurve(-TILT.full) === -1);
const R = mulberry32(5), dt = 1 / 60; let f = 0, mx = 0;
for (let i = 0; i < 600; i++) { f = tiltFilter(f, (R() - 0.5) * 3, dt); mx = Math.max(mx, Math.abs(tiltCurve(f))); }
ok('±1,5° el titremesi direksiyonu oynatmaz', mx === 0, `(en çok ${mx})`);
f = 0; let t = 0; while (f < 18) { f = tiltFilter(f, 20, dt); t += dt; } ok('ani 20° eğmeye tepki', t < 0.16, `(%90'a ${(t * 1000).toFixed(0)} ms)`);
// Titrek, gecikmeli bir insan eli: istenen direksiyonu açıya çevirip telefonu en çok 140°/sn döndürür
const inv = (s) => Math.sign(s) * (Math.pow(Math.abs(s), 1 / TILT.curve) * (TILT.full - TILT.dead) + (s ? TILT.dead : 0));
for (const id of ['bogaz', 'yarimada']) { M.paths.tracks || M.buildMap(); M.setTrack(id); const P = M.paths.race;
  for (const def of CAR_DEFS) {
    const v = new Vehicle(def), s0 = M.samplePath(P, 0); v.reset(s0.x, s0.z, Math.atan2(s0.dx, s0.dz));
    let hint = 0, prevS = 0, lap = 0, half = false, T = 0, hand = 0, filt = 0, n = 0, hard = 0, steer = 0, ph = v.h; const q = Array(12).fill(0);
    while (lap < 2 && T < 600) {
      const pr = M.projectOnPath(P, v.x, v.z, hint, 30); hint = pr.s;
      if (pr.s > P.len * 0.45 && pr.s < P.len * 0.55) half = true;
      if (half && prevS > P.len * 0.8 && pr.s < P.len * 0.2) { lap++; half = false; } prevS = pr.s;
      // insan gibi 0,3 sn ileriye bakar ve biraz temkinli sürer (bakmazsa eğme olmadan da duvara çarpıyor)
      const yaw = Math.atan2(Math.sin(v.h - ph), Math.cos(v.h - ph)) * 120, L = 0.3, K = 0.75; ph = v.h;
      const g = Object.create(v, { x: { value: v.x + v.vx * L }, z: { value: v.z + v.vz * L }, h: { value: v.h + yaw * L } });
      const gs = M.projectOnPath(P, g.x, g.z, hint, 30).s;
      const c = racerControl(g, P, gs, 0, []), pace = racerControl(Object.create(g, { vf: { value: v.vf / K } }), P, gs, 0, []);
      q.push(c.steer); const want = inv(q.shift()); // 100 ms insan gecikmesi
      hand += Math.max(-140 / 120, Math.min(140 / 120, want - hand));
      if (n++ % 2 === 0) { filt = tiltFilter(filt, tiltDegrees(...pose(50, 0, 90), 90) + hand + (R() - 0.5) * 2, 1 / 60); steer = tiltCurve(filt); }
      v.step(1 / 120, { throttle: pace.thr, brake: pace.brk, steer }); if (v.collide() > 10) hard++; T += 1 / 120;
    }
    ok(`${id} ${def.name}: titrek elle 2 tur`, lap >= 2 && hard === 0, `(${T.toFixed(0)} sn, sert çarpma ${hard})`);
  } }
process.exit(bad ? 1 : 0);
