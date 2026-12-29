// Kurye ve drift kuralları: Node'da, oyunsuz. Kurye için basit bir sürücü hedefe gider.
import * as M from '../src/map.js';
import { createShift, SHIFT } from '../src/courier.js';
import { createCup, cornerZones, CUP_TIME } from '../src/driftcup.js';
import { mulberry32 } from '../src/util.js';
M.buildMap(); let bad = 0; const ok = (n, c, v = '') => { if (!c) bad++; console.log(c ? 'OK  ' : 'HATA', n, v); };
const rnd = mulberry32(7); let worst = 0, cross = 0, pts = 0, minEnd = 1e9, maxEnd = 0, sumD = 0;
for (let k = 0; k < 60; k++) {
  const sp = M.routeSpawn(M.ROUTES[k % M.ROUTES.length].id), S = createShift(sp.x, sp.z, rnd), v = { x: sp.x, z: sp.z, vf: 0 }; let guard = 0;
  while (!S.over && guard++ < 200000) {
    const T = S.target, dx = T.x - v.x, dz = T.z - v.z, d = Math.hypot(dx, dz), dt = 0.05; if (S.phase !== S._p || S.i !== S._i || T !== S._t) { S._p = S.phase; S._i = S.i; S._t = T; pts++; worst = Math.max(worst, d); if (M.sideOf(T.x, T.z) !== M.sideOf(sp.x, sp.z)) cross++; if (M.sdfAt(T.x, T.z) < 0.5) cross += 100; }
    const step = Math.min(d, 11 / 1.25 * dt); v.x += dx / (d || 1) * step; v.z += dz / (d || 1) * step; v.vf = d < 7.5 ? 0 : 11; S.update(dt, v, 0);
  }
  minEnd = Math.min(minEnd, S.t); maxEnd = Math.max(maxEnd, S.t); sumD += S.done;
}
ok('Kurye: 60 vardiya, hedefler aynı yakada ve erişilebilir', cross === 0, `${pts} hedef, en uzak ${worst | 0} m`);
ok('Kurye: vardiya 2,5 ile 15 dakika arasında biter', minEnd >= SHIFT && maxEnd < 900, `${minEnd | 0}-${maxEnd | 0} sn, ortalama ${(sumD / 60).toFixed(1)} teslimat`);
{ const S = createShift(-94, 25, rnd), at = (t) => ({ x: t.x, z: t.z, vf: 0 }); S.update(0.1, at(S.target)); const e0 = S.earned; S.update(0.1, { x: 9999, z: 0, vf: 0 }, 12); ok('Kurye: çarpma paketi bozar', S.quality < 70 && S.quality > 50, S.quality.toFixed(0)); S.timer = -1; S.update(0.1, at(S.target)); ok('Kurye: geç teslim yarı ücret, seri sıfır', S.streak === 0 && S.earned > e0 && S.late === 1, S.earned); S.update(0.1, at(S.target)); for (let i = 0; i < 5; i++) S.update(0.1, { x: 9999, z: 0, vf: 0 }, 40); ok('Kurye: paket dağılınca yeni sipariş', S.spoiled === 1 && S.phase === 'shop'); }
for (const id of Object.keys(M.paths.tracks)) { const P = M.paths.tracks[id].path, Z = cornerZones(P); ok('Drift virajları: ' + id, Z.length >= 2 && Z.every(([a, b]) => b > a), Z.length + ' viraj, ' + Math.round(Z.reduce((s, [a, b]) => s + b - a, 0) / P.len * 100) + '%'); }
{ const P = M.paths.tracks.bogaz.path, R = [{ name: 'a' }, { name: 'b' }, { name: 'c' }], run = (f) => { const C = createCup(P, R, 5); let t = 0; while (!C.over) { C.update(1 / 60, f(t), t * 15 % P.len, 2); t += 1 / 60; } return C; }, S = { drift: 0.7 };
  const none = run(() => ({ drift: 0, speed: 20, impact: 0, s: S })), mid = run((t) => ({ drift: t % 8 < 3 ? 0.6 : 0, speed: 16, impact: 0, s: S })), crash = run((t) => ({ drift: t % 8 < 3 ? 0.6 : 0, speed: 16, impact: t % 8 > 2.5 && t % 8 < 2.6 ? 9 : 0, s: S }));
  ok('Drift: kaymayan 0 puan, süre 90 sn', none.score === 0 && none.table()[3].me && CUP_TIME === 90); ok('Drift: orta sürücü rakiplerin arasında', mid.score > 4000 && mid.score < 22000, mid.score); ok('Drift: çarpınca puan yanar', crash.score < mid.score * 0.4 && crash.lost > 5, crash.score); }
process.exit(bad ? 1 : 0);
