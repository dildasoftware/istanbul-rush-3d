// Kaza yönetimi: motordan düşme (sürücü savrulur, takla atıp kayar), arabada takla, ağır çekim ve kaza kamerası.
import * as THREE from 'three';
import * as M from './map.js';
import { clamp, damp, lerp } from './util.js';

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
// Kaza hassasiyeti: engele DİK çarpma hızı eşikleri (m/s). Sürtünme ve küçük çarpmalar yalnız hasar verir.
// 0 kapalı · 1 hafif (hiç ölünmez) · 2 dengeli · 3 gerçekçi
export const CRASH = [
  { fall: Infinity, bikeDead: Infinity, roll: Infinity, carDead: Infinity, own: 0, dmg: 0.7 },
  { fall: 21, bikeDead: Infinity, roll: 36, carDead: Infinity, own: 0.7, dmg: 0.45 },
  { fall: 15, bikeDead: 27, roll: 26, carDead: 38, own: 0.6, dmg: 0.7 },
  { fall: 8.5, bikeDead: 18, roll: 16, carDead: 27, own: 0, dmg: 1 },
];
// speed: oyuncunun çarpmadan önceki kendi hızı (dururken çarpılan araç takla atmaz). null: yalnız hasar
export function crashKind(level, bike, impact, speed, total = false) {
  const C = CRASH[level] || CRASH[2]; if (!level) return null;
  const need = bike ? C.fall : C.roll, dead = bike ? C.bikeDead : C.carDead;
  if (bike && total) return level === 1 ? 'fall' : 'dead';
  if (impact < need || speed < need * C.own) return null;
  return impact >= dead ? 'dead' : 'fall';
}

export function createCrash(scene, parts) {
  const holder = new THREE.Group(); scene.add(holder);
  const pos = new THREE.Vector3(), vel = new THREE.Vector3(), axis = new THREE.Vector3(), q = new THREE.Quaternion(), lie = new THREE.Quaternion(), camP = new THREE.Vector3(), look = new THREE.Vector3();
  let c = null;
  const spray = (n, x, y, z, vx, vz, col, k) => { for (let i = 0; i < n; i++) parts.emit(x, y, z, vx * 0.3 + (Math.random() - 0.5) * k, 1 + Math.random() * k * 0.6, vz * 0.3 + (Math.random() - 0.5) * k, 0.6 + Math.random() * 0.9, 0.07 + Math.random() * 0.07, -0.02, ...col, 0.9, 1); };
  const infl = (car, w) => { for (const m of car.rider.children) if (m.isMesh && m.morphTargetInfluences) for (let i = 0; i < 4; i++) m.morphTargetInfluences[i] = w[i]; const h = car.rider.children.find((o) => o.userData.head), hs = car.rider.userData.heads; if (h && hs) { h.visible = true; h.rotation.set(0, 0, 0); h.position.copy(car.rider.userData.headPos); for (let i = 0; i < 4; i++) h.position.addScaledVector(hs[i], w[i]); } };
  return {
    get on() { return !!c; }, get state() { return c; },
    // v: araç fiziği, impact: dik çarpma hızı, pre: çarpmadan önceki hız vektörü
    start(player, impact, dead, pre) {
      const v = player.veh, car = player.car, bike = !!car.bike, sp = Math.hypot(pre.x, pre.z);
      c = { t: 0, real: 0, bike, dead, car, v, sp, side: Math.random() < 0.5 ? 1 : -1, yaw0: v.h, spin: 0, h0: Math.atan2(pre.x, pre.z), dust: 0 };
      if (bike) {
        car.group.updateMatrixWorld(true); car.rider.position.set(0, 0, 0);
        pos.set(0, 0.95, -0.1).applyMatrix4(car.visual.matrixWorld);
        q.setFromEuler(new THREE.Euler(car.visual.rotation.x, v.h, car.visual.rotation.z, 'YXZ'));
        // sürücü eylemsizlikle ileri uçar; duvarın içine değil, yüzey boyunca ve hafif geri
        const n = v.impactN || [0, 0], into = pre.x * n[0] + pre.z * n[1];
        vel.set(pre.x * 0.72 - n[0] * into * 1.0, 2.6 + Math.min(3.2, impact * 0.16), pre.z * 0.72 - n[1] * into * 1.0);
        axis.set(Math.cos(c.h0), 0, -Math.sin(c.h0)).addScaledVector(Y, (Math.random() - 0.5) * 0.7).normalize(); c.w = 3 + Math.min(9, sp * 0.33);
        holder.add(car.rider); car.rider.position.set(0, -0.95, 0.1); holder.visible = true;
        v.vx = pre.x * 0.5 - n[0] * into * 0.75; v.vz = pre.z * 0.5 - n[1] * into * 0.75; c.spin = c.side * (1.4 + Math.random() * 1.6);
        spray(14, pos.x, 0.8, pos.z, pre.x, pre.z, [0.75, 0.85, 0.9], 6);
      } else { for (const w of car.wheels) car.visual.add(w.pivot); // tekerlekler gövdeyle birlikte döner
        c.hop = 0; c.vy = 3.4 + Math.min(2.2, impact * 0.08); c.turns = dead ? 1.5 : 1; c.dur = 2 * c.vy / 9.81 + 0.35; spray(34, v.x, 0.9, v.z, pre.x, pre.z, [0.75, 0.85, 0.9], 8); }
      look.set(v.x, 0.9, v.z);
      camP.set(v.x - Math.sin(c.h0) * 6 + Math.cos(c.h0) * 3.4 * c.side, 1.7, v.z - Math.cos(c.h0) * 6 - Math.sin(c.h0) * 3.4 * c.side);
      return c;
    },
    scale() { return !c ? 1 : c.real < 0.12 ? 1 : c.real < 1.5 ? 0.32 : Math.min(1, 0.32 + (c.real - 1.5) * 1.6); },
    update(dt, raw) {
      if (!c) return; c.t += dt; c.real += raw;
      const { v, car } = c, slow = Math.exp(-(c.bike ? 0.95 : 1.1) * dt); v.vx *= slow; v.vz *= slow;
      const vis = car.visual;
      if (c.bike) {
        c.spin *= Math.exp(-0.9 * dt); v.h += c.spin * dt;
        vis.rotation.z = damp(vis.rotation.z, c.side * 1.42, 7, dt); vis.rotation.x = damp(vis.rotation.x, 0, 6, dt); vis.position.y = damp(vis.position.y, 0.24, 7, dt);
        const s = Math.hypot(v.vx, v.vz);
        if (s > 2 && Math.random() < dt * 60) parts.emit(v.x, 0.12, v.z, v.vx * 0.5 + (Math.random() - 0.5) * 3, 1 + Math.random() * 2.4, v.vz * 0.5 + (Math.random() - 0.5) * 3, 0.5, 0.09, -0.05, 1, 0.72, 0.28, 1, 1);
        // sürücü: katı cisim gibi uçar, sekerek ve sürtünerek durur
        vel.y -= 9.81 * dt; pos.addScaledVector(vel, dt);
        const R = 0.24, hs = Math.hypot(vel.x, vel.z);
        if (M.sdfAt(pos.x, pos.z) < 0.35) { const [nx, nz] = M.sdfGrad(pos.x, pos.z), d = 0.35 - M.sdfAt(pos.x, pos.z), vn = vel.x * nx + vel.z * nz; pos.x += nx * d; pos.z += nz * d; if (vn < 0) { vel.x -= nx * vn * 1.25; vel.z -= nz * vn * 1.25; c.w *= 0.6; } }
        if (pos.y < R) {
          pos.y = R; if (vel.y < -1.2) { spray(5, pos.x, 0.1, pos.z, vel.x, vel.z, [0.5, 0.47, 0.42], 2.4); c.thud = -vel.y; vel.y *= -0.26; c.w *= 0.62; } else vel.y = 0;
          const f = Math.max(0, hs - 6.4 * dt) / (hs || 1); vel.x *= f; vel.z *= f; c.w = Math.min(c.w, hs * 1.4);
          if (hs > 2 && (c.dust -= dt) < 0) { c.dust = 0.05; parts.emit(pos.x, 0.15, pos.z, vel.x * 0.2, 0.5, vel.z * 0.2, 0.8, 0.35, 1.1, 0.55, 0.52, 0.48, 0.1); }
        }
        if (c.w > 1.1) q.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, c.w * dt));
        else { // durunca sırtüstü yere yatar
          const up = Y.clone().applyQuaternion(q); up.y = 0; const h = up.lengthSq() > 0.01 ? Math.atan2(up.x, up.z) : c.h0; lie.setFromAxisAngle(Y, h + Math.PI).multiply(new THREE.Quaternion().setFromAxisAngle(X, -Math.PI / 2)); q.slerp(lie, 1 - Math.exp(-6 * dt)); pos.y = Math.max(0.2, pos.y - dt * 0.2);
        }
        holder.position.copy(pos); holder.quaternion.copy(q);
        const fl = clamp(c.t * 5, 0, 1), wob = Math.sin(c.t * 9) * 0.35 * clamp(c.w / 6, 0, 1); infl(car, [Math.max(0, wob), Math.max(0, -wob), 0, fl * (1 - Math.abs(wob) * 0.6)]);
        look.set(pos.x, Math.max(0.5, pos.y), pos.z);
      } else {
        const k = clamp(c.t / c.dur, 0, 1); c.hop = Math.max(0, c.vy * c.t - 4.905 * c.t * c.t);
        const a = c.side * c.turns * Math.PI * 2 * (k < 1 ? k * (1.35 - 0.35 * k) : 1), hw = car.dims.W / 2, hh = 0.68; vis.rotation.z = a; vis.rotation.x = Math.sin(k * Math.PI) * 0.18;
        // gövde merkezi etrafında dönsün ve köşesi yerin altına girmesin
        const ext = Math.abs(Math.sin(a)) * hw + Math.abs(Math.cos(a)) * hh; vis.position.set(Math.sin(a) * hh, Math.max(hh + c.hop * 0.75, ext) - Math.cos(a) * hh, 0);
        if (k < 1 && c.hop < 0.25 && Math.random() < dt * 70) parts.emit(v.x + (Math.random() - 0.5) * 2, 0.15, v.z + (Math.random() - 0.5) * 2, v.vx * 0.5 + (Math.random() - 0.5) * 5, 1.5 + Math.random() * 3, v.vz * 0.5 + (Math.random() - 0.5) * 5, 0.6, 0.1, -0.05, 1, 0.72, 0.28, 1, 1);
        if (!c.landed && k > 0.8) { c.landed = true; c.thud = 9; spray(22, v.x, 0.4, v.z, v.vx, v.vz, [0.6, 0.65, 0.7], 6); }
        look.set(v.x, 0.9 + c.hop * 0.4, v.z);
      }
    },
    thud() { const t = c && c.thud; if (c) c.thud = 0; return t || 0; },
    camera(cam, dt) {
      if (!c) return false;
      // açık tarafı seç: kameradan araca kadar engelsiz ve karada olan, şimdiki açıya en yakın yön
      const d = c.bike ? 4.6 : 7.4, a0 = Math.atan2(camP.x - look.x, camP.z - look.z), free = (a) => { let ok = 0; for (const f of [0.35, 0.6, 0.8, 1]) if (M.sdfAt(look.x + Math.sin(a) * d * f, look.z + Math.cos(a) * d * f) > 0.6) ok++; return ok; };
      if (c.camA == null) { let bs = -1e9; for (let k = 0; k < 24; k++) { const a = k / 24 * 6.2832, df = Math.abs(Math.atan2(Math.sin(a - a0), Math.cos(a - a0))), sc = free(a) * 1.5 - df; if (sc > bs) { bs = sc; c.camA = a; } } c.camS = free(c.camA + 0.6) >= free(c.camA - 0.6) ? 1 : -1; }
      if (free(c.camA + 0.12 * c.camS) >= 3) c.camA += dt * 0.3 * c.camS;
      const a = a0 + Math.atan2(Math.sin(c.camA - a0), Math.cos(c.camA - a0)) * (1 - Math.exp(-5 * dt)), L = Math.hypot(camP.x - look.x, camP.z - look.z), r = Math.max(d * 0.62, lerp(L, d, 1 - Math.exp(-2.6 * dt)));
      const x = look.x + Math.sin(a) * r, z = look.z + Math.cos(a) * r;
      camP.set(x, damp(camP.y, c.bike ? 1.75 : 2.5, 3, dt), z); cam.position.copy(camP); cam.up.set(0, 1, 0); c.low = damp(c.low || 0, c.dead && c.real > 3 ? (c.bike ? 0.95 : 1.3) : 0, 3, dt); cam.lookAt(look.x, look.y - c.low, look.z); cam.near = 0.3; cam.fov = damp(cam.fov, cam.aspect < 1 ? 62 : 46, 4, dt); cam.updateProjectionMatrix(); return true;
    },
    end() {
      if (!c) return; const { car } = c, bike = c.bike; c = null;
      car.visual.position.set(0, 0, 0); car.visual.rotation.set(0, 0, 0);
      if (!bike) for (const w of car.wheels) car.group.add(w.pivot);
      if (bike) { car.visual.add(car.rider); car.rider.position.set(0, 0, 0); infl(car, [0, 0, 0, 0]); car.lean = 0; car.mi = null; }
    },
  };
}
