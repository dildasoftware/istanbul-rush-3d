// Arcade-simülasyon araç fiziği (bisiklet modeli + yanal tutuş + drift durumu)
// Konvansiyon: ileri = (sin h, cos h), sağ = (-cos h, sin h). Sağa dönüş h'yi azaltır.
import { clamp, damp, lerp } from './util.js';
import { sdfAt, sdfGrad } from './map.js';

const GEARS = [0, 0.16, 0.3, 0.45, 0.6, 0.78, 1.02];

// Elle viteste çekiş: x = hızın o vitesin tepe hızına oranı. Düşük devirde zayıf, %90 civarında en güçlü, kesicide sıfır.
export function gearPull(x, gear) {
  if (gear < 6 && x >= 1) return 0;
  if (x < 0.55) return gear === 1 ? 1 : lerp(0.3, 1, x / 0.55);
  if (x < 0.9) return lerp(1, 1.12, (x - 0.55) / 0.35);
  return lerp(1.12, 1, Math.min(1, (x - 0.9) / 0.1));
}

export class Vehicle {
  static groundAt = null; // (x, z) → zemin yüksekliği (rampalar); null = düz
  constructor(def) {
    this.def = def;
    this.s = def.stats;
    this.L = def.L; this.W = def.Wd;
    this.radius = def.Wd / 2 + 0.05;
    this.damage = 0; // 0..1, yeniden doğmada sıfırlanmaz (tamir gerekir)
    this.reset(0, 0, 0);
  }
  reset(x, z, h) {
    this.x = x; this.z = z; this.h = h;
    this.vx = 0; this.vz = 0; this.yaw = 0;
    this.steerA = 0; this.vf = 0; this.vs = 0;
    this.gear = 1; this.rpm = 900; this.nitro = 1;
    this.drift = 0; this.skid = 0; this.impact = 0; this.impactN = [0, 0];
    this.pitch = 0; this.roll = 0; this.accLong = 0; this.accLat = 0;
    this.nitroOn = false; this.reversing = false; this.braking = false;
    this.wheelSpin = 0; this.rearSpin = 0; this.gripMul = 1;
    this.shiftT = 0; this.gearX = 0; this.rough = 0;
    this.y = 0; this.vy = 0; this.air = false; this.climb = 0; this.slope = 0; this.landV = 0; this.airT = 0;
  }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get kmh() { return Math.abs(this.vf) * 3.6; }

  // Elle vites etkin mi? (tek vitesli elektrikli ve skuterde vites yok)
  get manual() { return !!(this.assist && this.assist.manual) && !this.def.noGear; }
  // Vites değiştir: dir +1 / -1. 'perfect' | 'ok' | 'high' (devir çok yüksek) | null
  shift(dir) {
    if (!this.manual || this.gear < 1) return null;
    const g = this.gear + dir; if (g < 1 || g > 6) return null;
    const r = Math.abs(this.vf) / this.s.maxSpeed;
    if (dir < 0 && r > GEARS[g] * 1.04) return 'high';
    const x = r / GEARS[this.gear], perfect = dir > 0 && x > 0.9 && x < 1;
    this.gear = g; this.shiftT = perfect ? 0.05 : 0.14; // debriyaj arası: çekiş kesilir
    return perfect ? 'perfect' : 'ok';
  }

  step(dt, inp) {
    const s = this.s, man = this.manual;
    if (this.air) { this.airStep(dt, inp); return; }
    const fx = Math.sin(this.h), fz = Math.cos(this.h);
    const rx = -fz, rz = fx;
    let vf = this.vx * fx + this.vz * fz;
    let vs = this.vx * rx + this.vz * rz;
    const sp0 = Math.abs(vf), thr = clamp(inp.throttle, 0, 1), brk = clamp(inp.brake, 0, 1);
    this.nitroOn = !!inp.nitro && this.nitro > 0.02 && thr > 0.1 && vf > -1;
    // Hasar: %30'dan sonra motor gücü ve son hız düşer (en fazla %45)
    const dm = (1 - 0.45 * clamp((this.damage - 0.3) / 0.7, 0, 1)) * (this.limp ? 0.4 : 1);
    const vmax = s.maxSpeed * (this.nitroOn ? 1.18 : 1) * (0.55 + 0.45 * dm);
    let acc = 0;
    const gx = man && this.gear > 0 ? Math.max(0, vf) / s.maxSpeed / GEARS[this.gear] : 0;
    this.gearX = gx; this.shiftT = Math.max(0, this.shiftT - dt);
    // Otomatikte vites arası çekiş kısa süre düşer; her viteste tork orta devirde dolar (elektrikli ve skuterde kesinti yok)
    let pull = !man ? 1 : this.shiftT > 0 ? 0 : gearPull(gx, Math.max(1, this.gear));
    if (!man && !this.def.noGear && this.gear > 0) { const lo = GEARS[this.gear - 1], k = clamp((Math.max(0, vf) / s.maxSpeed - lo) / (GEARS[this.gear] - lo), 0, 1); pull = this.shiftT > 0 ? 0.3 : 1.03 - 0.16 * k * k; }
    this.braking = false; this.reversing = false;
    if (thr > 0) {
      if (vf >= -0.5) {
        // yarım gaz daha düşük bir hızda dengelenir, tam gaz eskisi gibi
        const r = Math.max(0, vf) / (vmax * (0.25 + 0.75 * thr));
        if (r > 1) acc -= Math.min(0.9, (r - 1) * 6);
        acc += thr * pull * s.accel * dm * (this.nitroOn ? 1.55 : 1) * Math.max(0, 1 - Math.pow(r, 2.4)) * (vf < 6 ? 0.85 + vf / 40 : 1);
      } else { acc += thr * s.brake; this.braking = true; }
    }
    if (brk > 0) {
      if (vf > 0.6) { acc -= brk * s.brake; this.braking = true; }
      else if (vf > -s.maxSpeed * 0.22) { acc -= brk * s.accel * 0.55; this.reversing = true; }
    }
    if (thr === 0 && brk === 0) acc -= Math.sign(vf) * Math.min(Math.abs(vf) / dt, man || this.def.noGear ? 0.9 : 0.9 + 1.0 * clamp(Math.abs(vf) / 30, 0, 1)); // motor freni
    if (this.rough > 0 && sp0 > 1) acc -= Math.sign(vf) * this.rough * (0.6 + sp0 * 0.05); // kaldırım, çimen: yuvarlanma direnci
    // motor freni: elle viteste devir yüksekken gaz kesilince ya da kesiciye girince araç yavaşlar
    if (man && vf > 2 && this.shiftT <= 0) acc -= gx > 1.01 ? Math.min(4, (gx - 1) * 30) : (1 - thr) * 2.6 * gx;
    acc -= 0.00055 * vf * Math.abs(vf);
    if (inp.handbrake) acc -= Math.sign(vf) * Math.min(Math.abs(vf) / dt, 5.5);
    const prevVf = vf;
    vf += acc * dt;
    if (this.braking && Math.sign(vf) !== Math.sign(prevVf) && brk > 0 && prevVf > 0) vf = 0;
    if (inp.handbrake && Math.sign(vf) !== Math.sign(prevVf)) vf = 0;

    // Drift durumu
    const sp = Math.abs(vf);
    const slipAng = Math.atan2(Math.abs(vs), Math.max(2, sp));
    let target = 0;
    if (sp > 9) {
      if (inp.handbrake) target = 1;
      else if (slipAng > 0.22 && thr > 0.5) target = 1;
      else if (slipAng > 0.3) target = 0.7;
      // güçlü arkadan itişte virajda tam gaz arkayı hafif kaydırır (denge kontrolü açıkken olmaz)
      else if (!this.def.bike && s.accel > 10 && thr > 0.92 && sp < 27 && Math.abs(inp.steer) > 0.7 && !(this.assist && this.assist.esc) && this.assist) target = 0.22;
    }
    this.drift = damp(this.drift, target * s.drift, target > this.drift ? 6 : 2.2, dt);
    // Yanal tutuş
    let grip = s.grip * this.gripMul * (this.rough > 0 ? 1 - 0.16 * this.rough : 1);
    grip *= lerp(1, 0.32, this.drift);
    if (inp.handbrake) grip *= 0.55;
    if (slipAng > 0.8) grip *= 1.8; // aşırı kaymada toparla (spin önleme)
    const A = this.assist || {};
    if (A.esc && !inp.handbrake && slipAng > 0.32) grip *= 1.3; // denge kontrolü: istenmeyen kaymayı toparla
    if (A.abs && brk > 0.5 && sp > 8) grip *= 1.15; // ABS: frende direksiyon hâkimiyeti
    // Dış kuvvet (lodos yan rüzgârı): yanal ve boyuna bileşen
    if (this.ext) { vs += (this.ext.x * rx + this.ext.z * rz) * dt; vf += (this.ext.x * fx + this.ext.z * fz) * dt * 0.35; }
    vs *= Math.exp(-grip * dt);

    // Direksiyon
    // Hıza duyarlı direksiyon: yanal ivme sınırını aşmayacak en büyük açı
    // yük aktarımı: frende ön lastiklere yük biner (araç viraja döner), gazda ön hafifler; hız arttıkça hava bastırır
    const load = 1 + clamp(-this.accLong, -12, 16) * 0.0065, aero = 1 + 0.07 * Math.min(1, (sp / 70) ** 2);
    const aLat = s.grip * 1.65 * this.gripMul * load * aero * (this.rough > 0 ? 1 - 0.14 * this.rough : 1);
    let maxSteer = Math.min(s.steer, Math.atan((aLat * s.wb) / Math.max(sp * sp, 1)));
    maxSteer = lerp(maxSteer, s.steer * 0.8, this.drift * 0.6); // driftte karşı direksiyon payı
    let steerIn = inp.steer;
    // Drift yardımı: kayma yönüne otomatik karşı direksiyon
    if (A.drift && this.drift > 0.1 && sp > 8) steerIn = clamp(steerIn + Math.sign(vs) * Math.min(0.5, slipAng) * 0.6 * Math.sign(vf), -1, 1);
    const agile = clamp(1.25 - (s.mass - 200) / 4200, 0.72, 1.25); // hafif araç daha çevik
    this.steerA = damp(this.steerA, steerIn * maxSteer, lerp(20, 13, Math.min(1, sp / 60)), dt); // hızlandıkça direksiyon ağırlaşır
    let yawT = -(vf / s.wb) * Math.tan(this.steerA);
    if (this.drift > 0.05) {
      // Drift: gaz ve direksiyonla açıyı yönet
      yawT *= 1 + 0.55 * this.drift;
      yawT += -inp.steer * 0.6 * this.drift * Math.sign(vf) * Math.min(1, sp / 15);
    }
    if (inp.handbrake && sp > 6) yawT *= 1.35;
    if (A.esc && !inp.handbrake && this.drift < 0.3) yawT = lerp(yawT, -(vf / s.wb) * Math.tan(this.steerA), 0.5);
    const resp = lerp(15 * agile, 3.2, this.drift) * this.gripMul;
    this.yaw = damp(this.yaw, yawT, resp, dt);
    this.h += this.yaw * dt;

    this.vx = fx * vf + rx * vs;
    this.vz = fz * vf + rz * vs;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.vf = vf; this.vs = vs;
    // Zemin yüksekliği (rampalar): rampa bitince tırmanma hızı kalkış hızı olur
    {
      const gh = Vehicle.groundAt ? Vehicle.groundAt(this.x, this.z) : 0;
      if (gh < this.y - 0.06 && this.climb > 1.2) {
        this.air = true; this.vy = this.climb * 0.8; this.airT = 0; this.takeoffX = this.x; this.takeoffZ = this.z;
      } else {
        const rate = (gh - this.y) / dt;
        this.climb = gh > 0.02 ? rate : 0;
        this.slope = gh > 0.02 ? Math.atan2(rate, Math.max(1, Math.abs(vf))) : 0;
        this.y = gh;
      }
    }

    // Nitro
    const nk = s.nitroK || 1;
    if (this.nitroOn) this.nitro = Math.max(0, this.nitro - dt * 0.28 / nk);
    else this.nitro = Math.min(1, this.nitro + dt * (0.035 + this.drift * 0.16) * nk);

    // İvmeler (görsel yalpalama için)
    this.accLong = damp(this.accLong, acc, 6, dt);
    this.accLat = damp(this.accLat, vf * this.yaw, 6, dt);
    // Kayma/iz miktarı
    const hardBrake = this.braking && brk > 0.8 && sp > 14 ? 0.6 : 0;
    const burnout = thr > 0.9 && sp < 4.5 && s.accel > 8 ? 0.5 : 0;
    this.skid = clamp(Math.max((Math.abs(vs) - 1.8) / 4, this.drift, hardBrake, burnout, inp.handbrake && sp > 4 ? 0.8 : 0), 0, 1);
    this.rearSpin = burnout ? 1 : 0;

    // Vites ve devir
    const r = Math.abs(vf) / s.maxSpeed;
    if (this.reversing && vf < 0) this.gear = -1;
    else {
      if (this.gear < 1) this.gear = 1;
      if (man) { if (sp < 1 && thr === 0) this.gear = 1; } // durunca birinci vitese iner
      else {
      while (this.gear < 6 && r > GEARS[this.gear]) { this.gear++; if (thr > 0.3) this.shiftT = 0.1; }
      while (this.gear > 1 && r < GEARS[this.gear - 1] * 0.85) this.gear--;
      }
    }
    let rpmT;
    if (this.gear === -1) rpmT = 900 + (Math.abs(vf) / (s.maxSpeed * 0.22)) * 4000;
    else {
      const lo = GEARS[this.gear - 1], hi = GEARS[this.gear];
      const k = clamp((r - lo) / (hi - lo), 0, 1);
      rpmT = this.gear === 1 ? 900 + k * 6300 : 2600 + k * 4600;
      if (man) { const x = r / hi; rpmT = Math.max(900, x * 7200); if (x > 0.995 && this.gear < 6 && thr > 0.2) rpmT = 7250 - 350 * ((this.limT = ((this.limT || 0) + dt * 9) % 1)); }
      if (sp < 1.5) rpmT = 900 + thr * 3800;
      if (this.drift > 0.3 && thr > 0.5) rpmT = Math.max(rpmT, 5200 + this.drift * 1500);
    }
    if (burnout) rpmT = 6800;
    this.rpm = damp(this.rpm, rpmT, 12, dt);
  }

  // Havada: çekiş yok, yerçekimi, hafif hava direnci; inişte darbe hızı landV
  airStep(dt, inp) {
    this.vy -= 9.81 * dt;
    this.y += this.vy * dt;
    this.airT += dt;
    const k = Math.exp(-0.05 * dt);
    this.vx *= k; this.vz *= k;
    this.yaw *= Math.exp(-2 * dt);
    this.h += this.yaw * dt;
    this.x += this.vx * dt; this.z += this.vz * dt;
    const fx = Math.sin(this.h), fz = Math.cos(this.h);
    this.vf = this.vx * fx + this.vz * fz; this.vs = this.vx * -fz + this.vz * fx;
    this.slope = Math.atan2(this.vy, Math.max(1, Math.abs(this.vf))) * 0.6;
    this.steerA = damp(this.steerA, (inp.steer || 0) * 0.2, 6, dt);
    this.rpm = damp(this.rpm, 1500 + (inp.throttle || 0) * 6000, 8, dt);
    this.skid = 0; this.drift = damp(this.drift, 0, 3, dt);
    this.nitroOn = false;
    const gh = Vehicle.groundAt ? Vehicle.groundAt(this.x, this.z) : 0;
    if (this.y <= gh) {
      this.landV = -this.vy; this.y = gh; this.vy = 0; this.air = false; this.climb = 0;
      this.landed = { dist: Math.hypot(this.x - this.takeoffX, this.z - this.takeoffZ), t: this.airT, v: this.landV };
    }
  }

  // Çevre ile çarpışma (SDF): 3 daire
  collide() {
    const fx = Math.sin(this.h), fz = Math.cos(this.h);
    const r = this.radius;
    let impact = 0;
    for (const off of [this.L * 0.3, 0, -this.L * 0.3]) {
      for (let it = 0; it < 2; it++) {
        const cx = this.x + fx * off, cz = this.z + fz * off;
        const d = sdfAt(cx, cz);
        if (d >= r) break;
        const [nx, nz] = sdfGrad(cx, cz);
        const pen = r - d;
        this.x += nx * pen; this.z += nz * pen;
        const vn = this.vx * nx + this.vz * nz;
        if (vn < 0) {
          this.vx -= 1.25 * vn * nx; this.vz -= 1.25 * vn * nz;
          // teğetsel sürtünme
          const tx = -nz, tz = nx, vt = this.vx * tx + this.vz * tz;
          this.vx -= tx * vt * 0.08; this.vz -= tz * vt * 0.08;
          // kafa vuruşunda dönme
          const cross = fx * off * nz - fz * off * nx;
          this.yaw += cross * -vn * 0.05;
          if (-vn > impact) { impact = -vn; this.impactN = [nx, nz]; }
        }
      }
    }
    // Aynı karedeki alt adımlarda en sert vuruş korunur (oyun döngüsü karede bir sıfırlar)
    if (impact > this.impact) this.impact = impact;
    return impact;
  }

  // Başka bir araçla daire-daire çarpışma (karşı aracı itme isteğe bağlı)
  collideWith(o, oMass = 1300, pushOther = null) {
    const fx = Math.sin(this.h), fz = Math.cos(this.h);
    const ofx = Math.sin(o.h), ofz = Math.cos(o.h);
    const r = this.radius, ro = o.radius || 1.0;
    let hit = 0;
    for (const a of [this.L * 0.3, 0, -this.L * 0.3]) {
      for (const b of [o.L * 0.3, 0, -o.L * 0.3]) {
        const ax = this.x + fx * a, az = this.z + fz * a;
        const bx = o.x + ofx * b, bz = o.z + ofz * b;
        const dx = ax - bx, dz = az - bz;
        const d = Math.hypot(dx, dz);
        const minD = r + ro;
        if (d >= minD || d < 1e-4) continue;
        const nx = dx / d, nz = dz / d, pen = minD - d;
        const myMass = this.s.mass, k = oMass / (myMass + oMass);
        this.x += nx * pen * k; this.z += nz * pen * k;
        if (pushOther) pushOther(-nx * pen * (1 - k), -nz * pen * (1 - k));
        const ovx = o.vx || 0, ovz = o.vz || 0;
        const rel = (this.vx - ovx) * nx + (this.vz - ovz) * nz;
        if (rel < 0) {
          const j = -1.3 * rel * k;
          this.vx += j * nx; this.vz += j * nz;
          if (-rel > hit && -rel > this.impact) this.impactN = [nx, nz];
          hit = Math.max(hit, -rel);
          this.yaw += (fx * a * nz - fz * a * nx) * -rel * 0.03;
        }
      }
    }
    if (hit > this.impact) this.impact = hit;
    return hit;
  }
}
