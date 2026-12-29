// Drift yarışması kuralları (THREE'siz, Node'da test edilir): açı, hız ve zincire göre puan; virajlarda çift puan; çarpınca zincir yanar.
import * as M from './map.js';
import { clamp, wrapAngle, mulberry32 } from './util.js';

export const CUP_TIME = 90;
// Pistin virajları: [başlangıç, bitiş] metre
export function cornerZones(P) {
  const ds = 6, n = Math.floor(P.len / ds), on = [];
  for (let i = 0; i < n; i++) { const a = M.samplePath(P, i * ds - 8), b = M.samplePath(P, i * ds + 8); on.push(Math.abs(wrapAngle(Math.atan2(b.dx, b.dz) - Math.atan2(a.dx, a.dz))) > 0.16); }
  const Z = []; let s = null;
  for (let i = 0; i <= n; i++) { if (i < n && on[i]) { if (s == null) s = i * ds; } else if (s != null) { const l = Z[Z.length - 1], a = Math.max(0, s - 14), b = Math.min(P.len, i * ds + 14); if (l && a - l[1] < 18) l[1] = b; else Z.push([a, b]); s = null; } }
  return Z.filter(([a, b]) => b - a > 24);
}
export function createCup(P, rivals, seed = Date.now()) {
  const rnd = mulberry32(seed >>> 0), zones = cornerZones(P);
  const C = { left: CUP_TIME, score: 0, chain: 0, ct: 0, idle: 0, best: 0, lost: 0, mult: 1, zone: false, over: false, zones,
    rivals: rivals.map((r, i) => ({ name: r.name, color: r.hex, final: Math.round([4200, 8200, 13500][i] * (0.88 + rnd() * 0.24) / 10) * 10, score: 0, w: 0.8 + rnd() * 0.5 })) };
  C.bank = () => { const c = Math.round(C.chain); C.score += c; C.best = Math.max(C.best, c); C.chain = 0; C.ct = 0; C.mult = 1; return c; };
  // v: {drift, speed, impact, s:{drift}}, s: pist üzerindeki konum, dist: pistten uzaklık
  C.update = (dt, v, s, dist) => {
    const ev = []; if (C.over) return ev;
    C.left = Math.max(0, C.left - dt); C.zone = dist < 14 && zones.some(([a, b]) => s >= a && s <= b);
    const ang = clamp(v.drift / Math.max(0.35, v.s.drift), 0, 1);
    if (v.impact > 4 && C.chain > 0) { ev.push({ type: 'lost', pts: Math.round(C.chain) }); C.chain = 0; C.ct = 0; C.mult = 1; C.lost++; }
    else if (ang > 0.35 && v.speed > 8 && !v.air) { C.ct += dt; C.idle = 0; C.mult = Math.min(5, 1 + Math.floor(C.ct / 1.5) * 0.5); C.chain += dt * Math.min(45, v.speed) * ang * 9 * C.mult * (C.zone ? 2 : 1); }
    else if (C.chain > 0) { C.idle += dt; if (C.idle > 1) { const p = C.bank(); if (p >= 100) ev.push({ type: 'bank', pts: p }); } }
    const k = 1 - C.left / CUP_TIME; for (const r of C.rivals) r.score = Math.round(r.final * Math.pow(k, r.w) / 10) * 10;
    if (C.left <= 0) { C.bank(); for (const r of C.rivals) r.score = r.final; C.over = true; ev.push({ type: 'over' }); }
    return ev;
  };
  C.table = () => [{ name: 'Sen', me: true, p: C.score + Math.round(C.chain) }, ...C.rivals.map((r) => ({ name: r.name, c: r.color, p: r.score }))].sort((a, b) => b.p - a.p);
  return C;
}
