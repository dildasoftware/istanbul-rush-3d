// Prosedürel 3D motosikletler: spor, sokak, klasik ve skuter; üstünde pozu motora uyan sürücü.
// Tasarımlar özgündür, gerçek bir markanın modeli değildir. Ön = +z, motorun solu = +x, teker teması y = 0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toSoup, carve, toGeo } from './carparts.js';
import { Batch } from './geom.js';
import { clamp, lerp } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const O = V(0, 0, 0);
const se = (a, n) => { const c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.pow(Math.abs(c), 2 / n), Math.sign(s) * Math.pow(Math.abs(s), 2 / n)]; };
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

// Kesitlerden pürüzsüz gövde. keys: [z, yAlt, yÜst, yarıGenişlik, köşelilik]
function shell(keys, { seg = 40, M = 32, close = true } = {}) {
  const K = keys, n = K.length, P = [], idx = [];
  const at = (u) => { const i = Math.min(n - 2, Math.floor(u)), t = u - i, k = [K[Math.max(0, i - 1)], K[i], K[i + 1], K[Math.min(n - 1, i + 2)]]; return [0, 1, 2, 3, 4].map((q) => cr(k[0][q], k[1][q], k[2][q], k[3][q], t)); };
  for (let i = 0; i <= seg; i++) {
    const [z, y0, y1, w, e] = at(i / seg * (n - 1)), my = (y0 + y1) / 2, h = Math.max(0.002, (y1 - y0) / 2);
    for (let j = 0; j < M; j++) { const [cx, cy] = se(j / M * Math.PI * 2, Math.max(1.6, e)); P.push(cx * Math.max(0.002, w), my + cy * h, z); }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + (j + 1) % M, c = a + M, d = b + M; idx.push(a, c, b, b, c, d); }
  if (close) for (const [r, f] of [[0, 1], [seg, 0]]) { const c = P.length / 3, z = P[r * M * 3 + 2]; let y = 0; for (let j = 0; j < M; j++) y += P[(r * M + j) * 3 + 1]; P.push(0, y / M, z); for (let j = 0; j < M; j++) { const a = r * M + j, b = r * M + (j + 1) % M; f ? idx.push(c, a, b) : idx.push(c, b, a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(idx);
  // sarma yönü: normaller dışarı baksın
  g.computeVertexNormals(); const N = g.attributes.normal; if (N.getX(Math.floor(seg / 2) * M) < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2));
  return g;
}
// Uçları yuvarlak konik uzuv (r0: a ucu, r1: b ucu)
export function limb(a, b, r0, r1, seg = 12) {
  const L = a.distanceTo(b), pts = [];
  for (let i = 0; i <= 5; i++) { const t = -Math.PI / 2 + i / 5 * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.0005, Math.cos(t) * r1), Math.sin(t) * r1)); }
  for (let i = 0; i <= 5; i++) { const t = i / 5 * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.0005, Math.cos(t) * r0), L + Math.sin(t) * r0)); }
  const g = new THREE.LatheGeometry(pts, seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), a.clone().sub(b).normalize())); g.translate(b.x, b.y, b.z); return g;
}
const rod = (a, b, r, seg = 10, r2 = r) => { const L = a.distanceTo(b), g = new THREE.CylinderGeometry(r2, r, L, seg); g.translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize())); g.translate(a.x, a.y, a.z); return g; };
const tube = (pts, r, seg = 24, rs = 10) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), seg, r, rs, false);
const cylX = (r, w, seg = 24, r2 = r) => { const g = new THREE.CylinderGeometry(r2, r, w, seg); g.rotateZ(-Math.PI / 2); return g; };

let BM = null;
function bikeMats(S) {
  if (BM) return BM;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  BM = {
    tire: std({ color: 0x232327, roughness: 0.72 }), rubber: std({ color: 0x1a1a1c, roughness: 0.75 }), black: std({ color: 0x101113, roughness: 0.38, metalness: 0.35 }), matte: std({ color: 0x1b1c1f, roughness: 0.78 }),
    alu: std({ color: 0x9a9ea3, roughness: 0.4, metalness: 0.88, envMapIntensity: 0.8 }), cast: std({ color: 0x5a5d62, roughness: 0.5, metalness: 0.75 }), dark: std({ color: 0x2b2d31, roughness: 0.48, metalness: 0.7 }),
    gold: std({ color: 0xc79a3a, roughness: 0.26, metalness: 0.95 }), chrome: std({ color: 0xf2f4f6, roughness: 0.07, metalness: 1 }), steel: std({ color: 0x8e9297, roughness: 0.32, metalness: 0.92, envMapIntensity: 0.8 }), titan: std({ color: 0x8f8478, roughness: 0.3, metalness: 0.95 }),
    seat: std({ color: 0x18181a, roughness: 0.88 }), brown: std({ color: 0x5a3420, roughness: 0.62 }), white: std({ color: 0xeceef0, roughness: 0.35 }), amber: std({ color: 0xff8a1a, emissive: 0xff7a10, emissiveIntensity: 0.25, roughness: 0.3 }),
    spring: std({ color: 0xb3201f, roughness: 0.35, metalness: 0.4 }), mirror: std({ color: 0xaab6c2, roughness: 0.05, metalness: 1 }), liner: std({ color: 0x0e0f11, roughness: 0.9, side: THREE.BackSide }),
    screen: std({ color: 0x0c1a26, emissive: 0x7fc4ff, emissiveIntensity: 0.55, roughness: 0.25 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x2a3036, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.42, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }),
  };
  return BM;
}

function wheel(o, m, rimMat) { // o: {R,w,rim,style,disc,discR,sides,sprocket}
  const b = new Batch(), { R, w } = o, rr = o.rim;
  const prof = []; // motosiklet lastiği: yuvarlak taç
  for (let i = 0; i <= 14; i++) { const t = -1 + i / 7, a = t * 1.25; prof.push(new THREE.Vector2(lerp(rr, R, 0.42) + Math.cos(a) * (R - lerp(rr, R, 0.42)), Math.sin(a) / Math.sin(1.25) * w / 2)); }
  prof.unshift(new THREE.Vector2(rr, -w * 0.38)); prof.push(new THREE.Vector2(rr, w * 0.38));
  const tg = new THREE.LatheGeometry(prof, 48); tg.rotateZ(-Math.PI / 2); b.add(m.tire, tg);
  // sırt oluğu
  for (let k = 0; k < 26; k++) for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(w * 0.3, 0.004, 0.008); g.rotateY(s * 0.7); g.translate(s * w * 0.2, R - 0.0045 - (0.04 * w), 0); g.rotateX((k + (s > 0 ? 0.5 : 0)) / 26 * Math.PI * 2); b.add(m.black, g); }
  const rim = new THREE.LatheGeometry([[rr - 0.028, -w * 0.36], [rr - 0.004, -w * 0.4], [rr + 0.006, -w * 0.4], [rr - 0.012, -w * 0.3], [rr - 0.02, 0], [rr - 0.012, w * 0.3], [rr + 0.006, w * 0.4], [rr - 0.004, w * 0.4], [rr - 0.028, w * 0.36], [rr - 0.034, 0], [rr - 0.028, -w * 0.36]].map((q) => new THREE.Vector2(...q)), 48); rim.rotateZ(-Math.PI / 2); b.add(rimMat, rim);
  b.add(rimMat, cylX(0.034, w * 0.95 + 0.02)); b.add(m.steel, cylX(0.014, w + 0.07, 12));
  if (o.style === 'spoke') for (let k = 0; k < 36; k++) { const a = k / 36 * Math.PI * 2, s = k % 2 ? 1 : -1, d = (k % 4 < 2 ? 0.32 : -0.32); b.add(m.chrome, rod(V(s * w * 0.36, Math.cos(a + d) * 0.036, Math.sin(a + d) * 0.036), V(s * 0.006, Math.cos(a) * (rr - 0.024), Math.sin(a) * (rr - 0.024)), 0.0022, 5)); }
  else for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; for (const s of [-1, 1]) { const a2 = a + s * (o.style === 'scoot' ? 0.001 : 0.2); const p = V(0, Math.cos(a) * 0.03, Math.sin(a) * 0.03), q = V(0, Math.cos(a2) * (rr - 0.02), Math.sin(a2) * (rr - 0.02)); const g = rod(O, V(0, p.distanceTo(q), 0), o.style === 'scoot' ? 0.03 : 0.017, 8, 0.012); g.scale(o.style === 'scoot' ? 0.6 : 0.8, 1, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), q.clone().sub(p).normalize())); g.translate(p.x, p.y, p.z); b.add(rimMat, g); if (o.style === 'scoot') break; } }
  for (const s of o.sides) { // delikli fren diski
    const x = s * (w * 0.5 + 0.012), ri = o.discR * 0.68, sh = new THREE.Shape(); sh.absarc(0, 0, o.discR, 0, Math.PI * 2); const h = new THREE.Path(); h.absarc(0, 0, ri, 0, Math.PI * 2, true); sh.holes.push(h);
    for (let k = 0; k < 18; k++) for (const [f, d] of [[0.76, 0], [0.88, 0.17]]) { const a = k / 18 * Math.PI * 2 + d, hh = new THREE.Path(); hh.absarc(Math.cos(a) * o.discR * f, Math.sin(a) * o.discR * f, 0.0052, 0, Math.PI * 2, true); sh.holes.push(hh); }
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.005, bevelEnabled: false, curveSegments: 16 }); g.rotateY(Math.PI / 2); g.translate(x - 0.0025, 0, 0); b.add(m.steel, g);
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; b.add(m.black, rod(V(x, Math.cos(a) * 0.03, Math.sin(a) * 0.03), V(x, Math.cos(a + 0.35) * ri * 1.03, Math.sin(a + 0.35) * ri * 1.03), 0.007, 6)); }
  }
  if (o.sprocket) { const g = new THREE.RingGeometry(0.05, 0.098, 40); g.rotateY(Math.PI / 2); g.translate(w / 2 + 0.024, 0, 0); b.add(m.steel, g); const g2 = g.clone(); g2.index.array.reverse(); b.add(m.steel, g2); }
  const spin = new THREE.Group(); b.build(spin); return spin;
}
// Ön çatal: tekeri, çamurluğu ve gidonu taşıyan, eğik eksende dönen grup
function steering(head, rake) {
  const T = new THREE.Group(), pivot = new THREE.Group(), U = new THREE.Group();
  T.position.copy(head); T.rotation.x = -rake; U.rotation.x = rake; U.position.copy(head).negate().applyEuler(new THREE.Euler(rake, 0, 0));
  T.add(pivot); pivot.add(U); T.userData.flatten = false; pivot.userData.flatten = false;
  return { T, pivot, U };
}
const mud = (R, w, a0, a1, th = 0.006, drop = 0.035) => { // teker çevresini saran çamurluk
  const P = [], I = [], nA = 22, nB = 9; for (let i = 0; i <= nA; i++) { const a = lerp(a0, a1, i / nA), tp = 0.72 + 0.28 * Math.sin(i / nA * Math.PI); for (let j = 0; j <= nB; j++) { const u = -1 + 2 * j / nB, r = R + 0.022 - Math.pow(Math.abs(u), 2.6) * drop; P.push(u * w / 2 * tp, Math.sin(a) * r, Math.cos(a) * r); } }
  for (let i = 0; i < nA; i++) for (let j = 0; j < nB; j++) { const a = i * (nB + 1) + j; I.push(a, a + 1, a + nB + 1, a + 1, a + nB + 2, a + nB + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); void th;
  const h = g.clone(); const ix = h.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } h.computeVertexNormals(); return mergeGeometries([g, h]);
};
// Yüzeye yapışık parça: dört köşeyi (ön/yan izdüşüm) gövdeye ışınla oturtur
// Işınlar hep x ya da z eksenine paralel: üçgenler o eksene izdüşürülür, genel ışın testinden çok daha hızlı
function skinRay(mesh, d, quad) {
  const ax = Math.abs(d.x) > 0.5 ? 0 : 2, bx = ax ? 0 : 2, sg = ax ? d.z : d.x, g = mesh.geometry, pa = g.attributes.position, ix = g.index, M = mesh.matrixWorld, n = pa.count, W = new Float64Array(n * 3), t = V(), two = mesh.material.side === THREE.DoubleSide, back = mesh.material.side === THREE.BackSide, T = [];
  for (let i = 0; i < n; i++) { t.fromBufferAttribute(pa, i).applyMatrix4(M); W[i * 3] = t.x; W[i * 3 + 1] = t.y; W[i * 3 + 2] = t.z; }
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const q of quad) { const p = q.getComponent(bx); u0 = Math.min(u0, p); u1 = Math.max(u1, p); v0 = Math.min(v0, q.y); v1 = Math.max(v1, q.y); }
  const m = ix ? ix.count : n; for (let k = 0; k < m; k += 3) {
    const a = (ix ? ix.getX(k) : k) * 3, b = (ix ? ix.getX(k + 1) : k + 1) * 3, c = (ix ? ix.getX(k + 2) : k + 2) * 3, au = W[a + bx], av = W[a + 1], bu = W[b + bx], bv = W[b + 1], cu = W[c + bx], cv = W[c + 1];
    if (Math.max(au, bu, cu) < u0 || Math.min(au, bu, cu) > u1 || Math.max(av, bv, cv) < v0 || Math.min(av, bv, cv) > v1) continue; const D = (bu - au) * (cv - av) - (cu - au) * (bv - av); if (D === 0) continue;
    const nz = (ax ? 1 : -1) * D * sg; if (!two && (back ? nz < 0 : nz > 0)) continue; T.push([a, b, c, au, av, bu, bv, cu, cv, D]);
  }
  const e1 = V(), e2 = V(); return (p) => { const pu = p.getComponent(bx), pv = p.y, o = p.getComponent(ax) - 2 * sg; let best = 1e9, bt = null;
    for (const q of T) { const w1 = ((pu - q[3]) * (q[8] - q[4]) - (q[7] - q[3]) * (pv - q[4])) / q[9], w2 = ((q[5] - q[3]) * (pv - q[4]) - (pu - q[3]) * (q[6] - q[4])) / q[9]; if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue; const h = W[q[0] + ax] * (1 - w1 - w2) + W[q[1] + ax] * w1 + W[q[2] + ax] * w2, r = (h - o) * sg; if (r >= 0 && r < best) { best = r; bt = q; } }
    if (!bt) return null; const [a, b, c] = bt; e1.set(W[b] - W[a], W[b + 1] - W[a + 1], W[b + 2] - W[a + 2]); e2.set(W[c] - W[a], W[c + 1] - W[a + 1], W[c + 2] - W[a + 2]); const N = e1.clone().cross(e2).normalize(), pt = p.clone(); pt.setComponent(ax, o + best * sg); return { point: pt, normal: N }; };
}
function onSkin(mesh, dir, quad, nu, nv, off) {
  const P = [], N = [], I = [], d = V(...dir); mesh.updateMatrixWorld();
  const [A, B, C, D] = quad.map((q) => V(...q)), ray = skinRay(mesh, d, [A, B, C, D]); let ok = true;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const u = i / nu, v = j / nv, p = A.clone().lerp(B, u).lerp(D.clone().lerp(C, u), v); const h = ray(p); if (!h) { ok = false; P.push(p.x, p.y, p.z); N.push(-d.x, -d.y, -d.z); continue; }
    const n = h.normal; if (n.dot(d) > 0) n.negate(); P.push(h.point.x + n.x * off, h.point.y + n.y * off, h.point.z + n.z * off); N.push(n.x, n.y, n.z);
  }
  void ok; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j; I.push(a, a + 1, a + nv + 1, a + 1, a + nv + 2, a + nv + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(P.flatMap((_, k) => (k % 3 ? [] : [Math.floor(k / 3 / (nv + 1)) / nu, (k / 3 % (nv + 1)) / nv])), 2)); g.setIndex(I);
  // sarma yönünü normale uydur
  const a = V(P[0], P[1], P[2]), e1 = V(P[3], P[4], P[5]).sub(a), e2 = V(P[(nv + 1) * 3], P[(nv + 1) * 3 + 1], P[(nv + 1) * 3 + 2]).sub(a); if (e1.cross(e2).dot(V(N[0], N[1], N[2])) < 0) { for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; } g.setIndex(I); }
  return g;
}

// ---------------- sürücü ----------------
// pose: { hip, sh (omuz ortası), hand (sol el), foot (sol ayak), lean başın eğimi }
let LTEX = null;
function leather() { // ince deri dokusu (kabartma)
  if (LTEX) return LTEX;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#888'; g.fillRect(0, 0, 128, 128);
  let q = 11; const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 1500; k++) { const v = 90 + r() * 120 | 0; g.strokeStyle = `rgba(${v},${v},${v},.5)`; g.lineWidth = 0.6 + r(); g.beginPath(); const x = r() * 128, y = r() * 128; g.moveTo(x, y); g.lineTo(x + r() * 7 - 3.5, y + r() * 7 - 3.5); g.stroke(); }
  LTEX = new THREE.CanvasTexture(c); LTEX.wrapS = LTEX.wrapT = THREE.RepeatWrapping; LTEX.repeat.set(5, 7); return LTEX;
}
// Tek bir pozun geometrisi. Bütün pozlar aynı köşe sırasını üretir, böylece aralarında yumuşak geçiş yapılabilir.
function riderPose(pose, M, k) { // k: { dx, sx, dy, dz, kl, kr } duruş farkları
  const g = new THREE.Group(), b = new Batch(), m = BM, { jac, pant, glove, boot, acc, pad } = M;
  const hip = V(k.dx || 0, pose.hip[1] - (k.hy || 0), pose.hip[2] - (k.hz || 0)), sh = V(k.sx || 0, pose.sh[1] - (k.dy || 0), pose.sh[2] + (k.dz || 0)), hand = pose.hand, foot = pose.foot;
  const up = sh.clone().sub(hip), L = up.length(), dir = up.clone().normalize(), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir), back = V(0, 0, -1).applyQuaternion(q);
  const torso = new THREE.LatheGeometry([[0.001, -0.1], [0.12, -0.08], [0.158, 0], [0.142, 0.1], [0.15, L * 0.42], [0.178, L * 0.68], [0.192, L * 0.84], [0.165, L * 0.98], [0.085, L + 0.045], [0.001, L + 0.055]].map((e) => new THREE.Vector2(...e)), 28);
  torso.scale(1, 1, 0.7); const tp = torso.attributes.position; for (let i = 0; i < tp.count; i++) { const t = clamp(tp.getY(i) / L, 0, 1); tp.setZ(i, tp.getZ(i) - Math.sin(t * Math.PI) * 0.05); } torso.computeVertexNormals(); torso.applyQuaternion(q); torso.translate(hip.x, hip.y, hip.z); b.add(jac, torso);
  const on = (t, o, x = 0) => hip.clone().addScaledVector(dir, L * t).addScaledVector(back, o).add(V(x, 0, 0));
  // sırt: omurga koruyucu, aerodinamik kambur, yan paneller, kemer, yaka
  const hump = new THREE.SphereGeometry(1, 16, 12); hump.scale(0.075, 0.15, 0.06); hump.applyQuaternion(q); { const c = on(0.86, 0.13); hump.translate(c.x, c.y, c.z); } b.add(M.sport ? jac : pad, hump);
  if (M.sport) { b.add(acc, limb(on(0.8, 0.172), on(0.3, 0.155), 0.034, 0.02, 10)); for (const s of [1, -1]) b.add(acc, limb(on(0.74, 0.03, s * 0.158), on(0.16, 0.03, s * 0.13), 0.03, 0.022, 10)); }
  else for (const s of [1, -1]) b.add(pad, limb(on(0.7, 0.14, s * 0.07), on(0.34, 0.15, s * 0.06), 0.022, 0.018, 8));
  const belt = new THREE.TorusGeometry(0.147, 0.016, 8, 28); belt.rotateX(Math.PI / 2); belt.scale(1, 1, 0.75); belt.applyQuaternion(q); { const c = on(0.1, 0.018); belt.translate(c.x, c.y, c.z); } b.add(pad, belt);
  const pel = new THREE.SphereGeometry(0.168, 20, 14); pel.scale(1.04, 0.78, 1.0); pel.translate(hip.x, hip.y - 0.015, hip.z + 0.015); b.add(pant, pel);
  const ik = (a, c, l1, l2, hint) => { const d = c.clone().sub(a), D = Math.min(d.length(), l1 + l2 - 0.005); d.normalize(); const x = (l1 * l1 - l2 * l2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), u = hint.clone().addScaledVector(d, -hint.dot(d)).normalize(); return a.clone().addScaledVector(d, x).addScaledVector(u, h); };
  for (const s of [1, -1]) {
    const S0 = sh.clone().add(V(s * 0.178, -0.025, 0)), Hn = V(s * hand[0], hand[1], hand[2]), E = ik(S0, Hn, 0.29, 0.27, V(s * 0.42, -0.85, -0.2));
    b.add(jac, limb(S0, E, 0.07, 0.05, 14)); b.add(jac, limb(E, Hn, 0.052, 0.034, 14)); const out = V(s * 0.012, 0.014, -0.004);
    const sc = new THREE.SphereGeometry(0.076, 14, 10); sc.scale(1, 0.82, 1); sc.translate(S0.x + s * 0.008, S0.y + 0.012, S0.z); b.add(M.sport ? acc : pad, sc); const ec = new THREE.SphereGeometry(0.052, 12, 8); ec.translate(E.x + s * 0.006, E.y - 0.004, E.z - 0.01); b.add(pad, ec);
    b.add(acc, limb(S0.clone().lerp(E, 0.35).add(out), S0.clone().lerp(E, 0.82).add(out), 0.05, 0.042, 10));
    const gl = new THREE.SphereGeometry(0.045, 14, 10); gl.scale(1.15, 0.85, 1); gl.translate(Hn.x, Hn.y + 0.008, Hn.z); b.add(glove, gl); b.add(glove, limb(Hn, Hn.clone().lerp(E, 0.3), 0.04, 0.048, 12)); b.add(acc, limb(Hn.clone().lerp(E, 0.29), Hn.clone().lerp(E, 0.33), 0.0485, 0.0485, 12));
    for (let f = 0; f < 4; f++) b.add(glove, limb(Hn.clone().add(V((f - 1.5) * 0.021, 0.012, 0.035)), Hn.clone().add(V((f - 1.5) * 0.021, -0.022, 0.04)), 0.0115, 0.0105, 6));
    const kn = s > 0 ? (k.kl ?? pose.kneeOut ?? 0.35) : (k.kr ?? pose.kneeOut ?? 0.35), H0 = hip.clone().add(V(s * 0.095, -0.035, 0.03)), F = V(s * foot[0], foot[1], foot[2]), An = F.clone().add(V(0, 0.09, -0.04)), Kn = ik(H0, An, 0.43, 0.42, V(s * kn, 0.45, 1));
    b.add(pant, limb(H0, Kn, 0.094, 0.062, 16)); b.add(pant, limb(Kn, An, 0.06, 0.044, 14)); const ot = V(s * 0.016, 0.006, 0);
    b.add(M.sport ? acc : pad, limb(H0.clone().lerp(Kn, 0.3).add(ot.clone().multiplyScalar(1.3)), H0.clone().lerp(Kn, 0.78).add(ot), 0.07, 0.056, 10));
    const calf = Kn.clone().lerp(An, 0.42); b.add(boot, limb(calf, An, 0.06, 0.05, 14)); b.add(acc, limb(calf.clone().add(V(0, 0.004, 0)), calf.clone().lerp(An, 0.07), 0.0615, 0.0605, 14)); b.add(pad, limb(calf.clone().add(V(0, 0, 0.022)), An.clone().add(V(0, 0.02, 0.03)), 0.04, 0.034, 10));
    const bt = new THREE.SphereGeometry(1, 16, 12); bt.scale(0.047, 0.046, 0.135); bt.translate(F.x, F.y + 0.036, F.z + 0.03); b.add(boot, bt); const so = new THREE.BoxGeometry(0.084, 0.02, 0.25); so.translate(F.x, F.y + 0.006, F.z + 0.03); b.add(m.black, so); const hl = new THREE.BoxGeometry(0.066, 0.03, 0.06); hl.translate(F.x, F.y + 0.004, F.z - 0.07); b.add(m.black, hl);
    const kp = new THREE.SphereGeometry(0.06, 14, 10); kp.scale(0.88, 1.1, 0.72); kp.translate(Kn.x, Kn.y, Kn.z + 0.022); b.add(pad, kp); const ks = new THREE.SphereGeometry(0.042, 12, 8); ks.scale(0.45, 1, 1); ks.translate(Kn.x + s * 0.055, Kn.y + 0.004, Kn.z + 0.002); b.add(M.sport ? acc : pad, ks);
  }
  const nk = sh.clone().addScaledVector(dir, 0.05), hc = nk.clone().add(V((k.sx || 0) * 0.25, 0.15 - (k.hd || 0), 0.055 + (k.hd || 0) * 0.5));
  b.add(jac, limb(nk, hc, 0.066, 0.06, 14));
  b.build(g); g.userData.headPos = hc; return g;
}
export function buildRider(pose, col, S, dyn = false) {
  const m = BM, mk = (c, r = 0.75, t = false) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...(t ? { bumpMap: leather(), bumpScale: 0.6 } : {}) });
  const M = { sport: !!col.sport, jac: mk(col.jacket, 0.5, true), pant: mk(col.pants, 0.62, true), glove: mk(0x1b1c1f, 0.6, true), boot: mk(0x1d1e21, 0.42), acc: mk(col.accent, 0.42), pad: mk(0x2a2c31, 0.38) };
  const g = riderPose(pose, M, {});
  if (dyn) { // viraj ve hız pozları: sola sark, sağa sark, depoya yat
    const a = pose.move ?? 0.5, ko = pose.kneeOut ?? 0.35;
    const T = [{ dx: 0.1 * a, sx: 0.15 * a, dy: 0.05 * a, kl: ko + 1.7 * a, kr: ko * 0.3 }, { dx: -0.1 * a, sx: -0.15 * a, dy: 0.05 * a, kr: ko + 1.7 * a, kl: ko * 0.3 }, { dy: 0.11 * a, dz: 0.07 * a, hz: 0.05 * a, hd: 0.05 * a }].map((k) => riderPose(pose, M, k));
    T.push(riderPose({ hip: [0, 0.93, 0], sh: [0, 1.4, 0], hand: [0.6, 1.62, 0.12], foot: [0.27, 0.12, 0.05], kneeOut: 0.5 }, M, {})); // yere savrulmuş
    g.children.forEach((c, i) => {
      if (!c.isMesh) return;
      c.geometry.morphAttributes.position = T.map((t) => t.children[i].geometry.attributes.position); c.geometry.morphAttributes.normal = T.map((t) => t.children[i].geometry.attributes.normal); c.updateMorphTargets(); c.frustumCulled = false;
    });
    g.userData.heads = T.map((t) => t.userData.headPos.clone().sub(g.userData.headPos));
  }
  // kask
  const helm = new THREE.MeshPhysicalMaterial({ color: col.helmet, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 }), acc = M.acc;
  const hd = new THREE.Group(); hd.userData.head = true; hd.userData.flatten = false; const hb = new Batch(), hc = g.userData.headPos;
  const he = new THREE.SphereGeometry(0.142, 36, 26); he.scale(0.9, 1.0, 1.1); const hp = he.attributes.position; for (let i = 0; i < hp.count; i++) { const y = hp.getY(i), z = hp.getZ(i); if (y < 0 && z > 0) hp.setZ(i, z + (-y) * 0.32); if (z < 0 && y > 0.02) hp.setZ(i, z * (1 + 0.1 * y / 0.142)); if (y < -0.09) hp.setY(i, -0.09 - (-(y + 0.09)) * 0.35); } he.computeVertexNormals(); hb.add(helm, he);
  const vi = new THREE.SphereGeometry(0.1455, 28, 10, Math.PI * 0.5 - 1.02, 2.04, Math.PI * 0.36, Math.PI * 0.2); vi.scale(0.9, 1, 1.1); hb.add(m.visor || (m.visor = new THREE.MeshPhysicalMaterial({ color: 0x0b0d12, roughness: 0.06, metalness: 0.5, clearcoat: 1 })), vi);
  for (const s of [-1, 1]) {
    const st = new THREE.SphereGeometry(0.1435, 24, 14, s > 0 ? 0.15 : Math.PI - 0.65, 0.5, 0.15, 0.9); st.scale(0.9, 1, 1.12); hb.add(acc, st);
    const pv = cylX(0.02, 0.012, 16); pv.translate(s * 0.129, 0.012, 0.03); hb.add(m.black, pv);
  }
  if (col.sport) { const sp = new THREE.SphereGeometry(1, 16, 8); sp.scale(0.07, 0.02, 0.055); sp.rotateX(0.5); sp.translate(0, 0.085, -0.13); hb.add(helm, sp); } // rüzgârlık
  const vt = new THREE.BoxGeometry(0.045, 0.012, 0.03); vt.rotateX(0.45); vt.translate(0, 0.132, 0.055); hb.add(m.black, vt); const cb = new THREE.TorusGeometry(0.098, 0.014, 8, 24); cb.rotateX(Math.PI / 2); cb.scale(0.95, 1, 1.12); cb.translate(0, -0.107, 0.012); hb.add(m.black, cb);
  hb.build(hd); hd.position.copy(hc); hd.rotation.x = pose.head ?? 0; g.add(hd);
  void S; return g;
}
const LOOKS = [
  { jacket: 0x2b2e36, pants: 0x2b2e36, helmet: 0xd61f26, accent: 0xc81c24, sport: true }, { jacket: 0xaeb3b9, pants: 0x2d3340, helmet: 0x15171b, accent: 0x2f6fd0 },
  { jacket: 0x5a3a24, pants: 0x2b3550, helmet: 0xe9e4d8, accent: 0x3c2517 }, { jacket: 0xe06a12, pants: 0x2a2d35, helmet: 0x1d1f24, accent: 0xffffff },
];

// ---------------- motorlar ----------------
export function buildBike(def, opts, S, makePaint) {
  const m = bikeMats(S), paint = opts.paintMat || makePaint(opts.paint || def.paints[0]);
  const paintHex = opts.paint || def.paints[0], B = def.bike, R = def.wheelR, zF = B.wb / 2, zR = -B.wb / 2;
  const group = new THREE.Group(), visual = new THREE.Group(); group.add(visual);
  const rimM = new THREE.MeshStandardMaterial({ color: def.rimColor, roughness: B.type === 'classic' ? 0.12 : 0.36, metalness: 0.85 });
  const jam = new THREE.MeshStandardMaterial({ color: paintHex, roughness: 0.5, side: THREE.BackSide }); void jam;
  const lights = { head: [], tail: [], exhaust: [] };
  const add = (mat, g, par = visual) => { const x = new THREE.Mesh(g, mat); par.add(x); return x; };
  const box = (w, h, d, x, y, z, rx = 0, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; };
  const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => { const g = new THREE.SphereGeometry(r, 18, 12); g.scale(sx, sy, sz); g.translate(x, y, z); return g; };
  const cx = (r, w, x, y, z, seg = 24, r2 = r) => { const g = cylX(r, w, seg, r2); g.translate(x, y, z); return g; };
  const plateAt = (par, x, y, z, rx) => { const g = new THREE.PlaneGeometry(0.2, 0.13); g.rotateY(Math.PI); g.rotateX(rx); g.translate(x, y, z); add(S.plate, g, par); add(m.black, box(0.215, 0.145, 0.006, x, y, z + 0.007, rx), par); };
  const spring = (a, b, r, n, mat, par = visual) => { const pts = [], d = b.clone().sub(a), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize()), L = d.length(); for (let i = 0; i <= n * 10; i++) { const t = i / (n * 10); pts.push(V(Math.cos(t * n * 6.283) * r, t * L, Math.sin(t * n * 6.283) * r).applyQuaternion(q).add(a)); } add(mat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 14, 0.0055, 6), par); };
  const mirrorAt = (par, s, bx, by, bz, x, y, z) => { add(m.black, tube([[s * bx, by, bz], [s * lerp(bx, x, 0.6), lerp(by, y, 0.75), lerp(bz, z, 0.5)], [s * x, y, z]], 0.008, 10, 6), par); const g = new THREE.SphereGeometry(1, 16, 10); g.scale(0.075, 0.045, 0.028); g.rotateY(s * 0.12); g.translate(s * x, y + 0.012, z); add(m.black, g, par); const mg = new THREE.CircleGeometry(1, 20); mg.scale(0.066, 0.037, 1); mg.rotateY(Math.PI + s * 0.12); mg.translate(s * x, y + 0.012, z - 0.029); add(m.mirror, mg, par); };
  const signal = (par, s, x, y, z, front) => { add(m.black, rod(V(s * (x - 0.07), y, z), V(s * x, y, z), 0.007, 6), par); add(m.amber, ball(0.022, s * (x + 0.012), y, z, 1.25, 0.75, front ? 1 : 1), par); };
  const grips = (par, x0, x1, y0, y1, z0, z1) => { for (const s of [1, -1]) { const a = V(s * x0, y0, z0), b = V(s * x1, y1, z1); add(m.alu, rod(a, b, 0.011, 10), par); const g0 = a.clone().lerp(b, 0.42); add(m.rubber, rod(g0, b, 0.0175, 14), par); add(m.steel, rod(b, b.clone().add(b.clone().sub(a).normalize().multiplyScalar(0.018)), 0.016, 12), par); const c = a.clone().lerp(b, 0.34); add(m.black, box(0.045, 0.04, 0.045, c.x, c.y, c.z), par); add(m.steel, tube([[c.x, c.y, c.z + 0.03], [lerp(c.x, b.x, 0.5), lerp(c.y, b.y, 0.5) - 0.004, lerp(c.z, b.z, 0.5) + 0.062], [b.x, b.y - 0.006, b.z + 0.05]], 0.0055, 8, 6), par); if (s < 0) { add(m.white, cx(0.021, 0.034, c.x, c.y + 0.04, c.z + 0.02, 14).rotateZ ? new THREE.CylinderGeometry(0.02, 0.018, 0.035, 14).translate(c.x, c.y + 0.045, c.z + 0.02) : null, par); } } };
  const head = V(0, B.head[0], B.head[1]), rake = Math.atan2(zF - B.head[1] - B.off, B.head[0] - R), st = steering(head, rake); visual.add(st.T);
  const U = st.U;
  const wF = wheel({ R, w: B.wF, rim: B.rim, style: B.style, discR: B.discF, sides: B.type === 'sport' || B.type === 'naked' ? [1, -1] : [1] }, m, rimM);
  const wR = wheel({ R: B.Rr || R, w: B.wR, rim: B.rim, style: B.style, discR: B.discR, sides: B.type === 'scooter' ? [] : [-1], sprocket: B.type !== 'scooter' }, m, rimM);
  const pF = new THREE.Group(), pR = new THREE.Group(); pF.position.set(0, R, zF); pR.position.set(0, B.Rr || R, zR); pF.add(wF); pR.add(wR); pF.userData.flatten = pR.userData.flatten = false; U.add(pF); visual.add(pR);
  const Rr = B.Rr || R, ax = V(0, sinK(rake), cosK(rake)); void ax;
  const legDir = V(0, Math.cos(rake), -Math.sin(rake)); // teker ekseninden gidona doğru
  const along = (x, d, dz = 0) => V(x, R, zF + dz).addScaledVector(legDir, d);
  const caliper = (par, x, y, z, rx) => { add(m.gold, box(0.035, 0.1, 0.05, x, y, z, rx), par); add(m.black, cx(0.014, 0.045, x, y + 0.025, z, 10), par); add(m.black, cx(0.014, 0.045, x, y - 0.025, z, 10), par); };

  // --- ön takım ---
  const Lf = head.y - R + 0.02;
  const T = B.type;
  if (T === 'sport' || T === 'naked') {
    for (const s of [1, -1]) {
      add(m.steel, rod(along(s * 0.1, 0.02, 0.0), along(s * 0.1, 0.34, 0.0), 0.0205, 16), U); add(m.gold, rod(along(s * 0.1, 0.3), along(s * 0.1, Lf / Math.cos(rake) + 0.02), 0.027, 18), U);
      add(m.cast, box(0.035, 0.15, 0.06, s * 0.1, R + 0.0, zF - 0.006, -rake), U); caliper(U, s * (B.wF / 2 + 0.028), R + 0.07, zF - B.discF * 0.72, 0.5);
      add(m.gold, cylV(0.02, 0.018, along(s * 0.1, Lf / Math.cos(rake) + 0.03), legDir), U);
    }
    for (const d of [Lf / Math.cos(rake) - 0.02, Lf / Math.cos(rake) - 0.2]) { const c = along(0, d); add(m.cast, box(0.27, 0.026, 0.07, c.x, c.y, c.z, -rake), U); }
    const f = mud(R, B.wF + 0.05, 0.55, 2.35); f.translate(0, R, zF); add(T === 'naked' ? m.black : paint, f, U);
  } else if (T === 'classic') {
    for (const s of [1, -1]) {
      add(m.alu, rod(along(s * 0.095, 0), along(s * 0.095, 0.36), 0.028, 16), U); add(m.chrome, rod(along(s * 0.095, 0.34), along(s * 0.095, Lf / Math.cos(rake) + 0.03), 0.0195, 14), U);
      const gz = along(s * 0.095, 0.36), gz2 = along(s * 0.095, 0.46); for (let k = 0; k < 7; k++) { const p = gz.clone().lerp(gz2, k / 6); const t = new THREE.TorusGeometry(0.024 + (k % 2) * 0.005, 0.009, 6, 16); t.rotateX(Math.PI / 2 - rake); t.translate(p.x, p.y, p.z); add(m.rubber, t, U); }
    }
    for (const d of [Lf / Math.cos(rake), Lf / Math.cos(rake) - 0.2]) { const c = along(0, d); add(m.black, box(0.25, 0.024, 0.065, c.x, c.y, c.z, -rake), U); }
    const f = mud(R, B.wF + 0.05, 0.35, 2.75, 0.006, 0.05); f.translate(0, R, zF); add(paint, f, U); caliper(U, B.wF / 2 + 0.026, R + 0.075, zF - B.discF * 0.7, 0.5);
    for (const s of [1, -1]) add(m.chrome, tube([[s * 0.075, R + 0.01, zF], [s * 0.07, R + 0.2, zF + 0.1], [s * 0.05, R + R * 0.96, zF + 0.05]], 0.006, 10, 6), U);
  } else {
    for (const s of [1, -1]) add(m.dark, rod(along(s * 0.07, 0), along(s * 0.07, 0.36), 0.024, 14), U);
    const f = mud(R, B.wF + 0.07, 0.35, 2.7, 0.006, 0.06); f.translate(0, R, zF); add(m.matte, f, U); caliper(U, B.wF / 2 + 0.026, R + 0.05, zF - B.discF * 0.7, 0.5);
  }

  // --- salıncak + arka amortisör ---
  const piv = V(0, B.pivot[0], B.pivot[1]);
  if (T !== 'scooter') {
    for (const s of [1, -1]) { const g = new THREE.BoxGeometry(0.028, 0.062, 1); const a = V(s * (B.wR / 2 + 0.052), piv.y, piv.z), b = V(s * (B.wR / 2 + 0.052), Rr, zR + 0.0), L = a.distanceTo(b); g.scale(1, 1, L); g.rotateX(Math.atan2(b.y - a.y, a.z - b.z)); g.translate(a.x, (a.y + b.y) / 2, (a.z + b.z) / 2); add(T === 'classic' ? m.black : m.alu, g); add(m.steel, cx(0.021, 0.03, s * (B.wR / 2 + 0.07), Rr, zR, 6)); add(m.alu, box(0.024, 0.05, 0.1, s * (B.wR / 2 + 0.056), Rr, zR - 0.01)); }
    add(m.alu, box(B.wR + 0.1, 0.07, 0.07, 0, piv.y, piv.z - 0.05));
    // zincir: üst ve alt kol, sol yanda
    const zx = B.wR / 2 + 0.024; for (const [y0, y1] of [[0.045, 0.094], [-0.04, -0.094]]) { const a = V(zx, piv.y + y0, piv.z + 0.09), b = V(zx, Rr + y1, zR), n = 34; for (let k = 0; k < n; k++) { const p = a.clone().lerp(b, (k + 0.5) / n); add(k % 2 ? m.dark : m.steel, box(0.013, 0.013, a.distanceTo(b) / n * 0.86, p.x, p.y, p.z, Math.atan2(b.y - a.y, a.z - b.z))); } }
    add(m.black, box(0.02, 0.05, 0.3, zx + 0.002, (piv.y + Rr) / 2 + 0.105, (piv.z + zR) / 2, Math.atan2(Rr - piv.y, piv.z - zR)));
    caliper(visual, -(B.wR / 2 + 0.028), Rr + 0.085, zR + 0.05, -0.5);
  }

  const place = (g, mat, carveFs = null, par = visual, liner = true) => { // kabuk + isteğe bağlı kesim + iç astar
    let gg = g; if (carveFs) { let s = toSoup(g); for (const fs of carveFs) s = carve(s, fs)[1]; gg = toGeo(s, O); }
    const x = add(mat, gg, par); if (liner) add(m.liner, gg.clone(), par); return x;
  };

  if (T === 'sport' || T === 'naked') {
    const naked = T === 'naked';
    // çift kollu alüminyum şasi
    for (const s of [1, -1]) { const g = shell([[head.z + 0.02, 0.86, 0.95, 0.018, 3.5], [0.26, 0.74, 0.9, 0.022, 4], [0.08, 0.62, 0.8, 0.024, 4], [-0.1, 0.46, 0.68, 0.024, 4], [-0.2, 0.38, 0.56, 0.022, 3.5]], { seg: 20, M: 16 }); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + s * lerp(0.085, 0.145, clamp((head.z - p.getZ(i)) / 0.36, 0, 1))); g.computeVertexNormals(); add(naked ? m.dark : m.alu, g); }
    // motor bloğu
    add(m.cast, shell([[0.33, 0.3, 0.5, 0.13, 4], [0.24, 0.24, 0.55, 0.16, 5], [0.05, 0.23, 0.56, 0.165, 5], [-0.12, 0.25, 0.52, 0.15, 4], [-0.2, 0.3, 0.46, 0.12, 4]], { seg: 16, M: 20 }));
    add(m.dark, box(0.3, 0.26, 0.17, 0, 0.62, 0.2, 0.42)); for (let k = 0; k < 6; k++) add(m.cast, box(0.315, 0.006, 0.185, 0, 0.55 + k * 0.024, 0.17 + k * 0.011, 0.42)); add(m.black, box(0.29, 0.06, 0.19, 0, 0.755, 0.26, 0.42));
    for (const [s, z, r] of [[1, 0.16, 0.085], [-1, 0.13, 0.095], [-1, -0.02, 0.07], [1, -0.03, 0.055]]) { add(m.dark, cx(r, 0.045, s * 0.17, 0.4, z, 32, r * 0.88)); add(m.alu, cx(r * 0.62, 0.012, s * 0.196, 0.4, z, 28)); for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; add(m.steel, cx(0.006, 0.012, s * 0.192, 0.4 + Math.cos(a) * r * 0.86, z + Math.sin(a) * r * 0.86, 6)); } }
    // radyatör
    add(m.black, box(0.3, 0.3, 0.035, 0, 0.6, 0.4, 0.16)); for (let k = 0; k < 13; k++) add(m.cast, box(0.27, 0.005, 0.038, 0, 0.475 + k * 0.021, 0.4 + (0.6 - (0.475 + k * 0.021)) * -0.16, 0.16));
    // egzoz: dört boru, orta susturucu
    for (let k = 0; k < 4; k++) { const x = -0.1 + k * 0.066; add(m.titan, tube([[x, 0.6, 0.31], [x * 1.05, 0.52, 0.39], [x * 0.95, 0.32, 0.36], [x * 0.55, 0.2, 0.2], [-0.02 + x * 0.25, 0.185, 0.0]], 0.0185, 26, 10)); }
    add(m.titan, tube([[-0.02, 0.185, 0.03], [-0.05, 0.19, -0.12], [-0.12, 0.24, -0.27], [-0.15, 0.31, -0.36]], 0.03, 18, 14));
    { const a = V(-0.15, 0.3, -0.34), b = V(-0.185, 0.43, -0.62); add(m.black, rod(a, b, 0.05, 28, 0.056)); add(m.steel, rod(a.clone().lerp(b, 0.06), a.clone().lerp(b, 0.1), 0.053, 28)); const e = b.clone().add(b.clone().sub(a).normalize().multiplyScalar(0.03)); add(m.titan, rod(b, e, 0.054, 28, 0.036)); add(m.liner, rod(b, e.clone().add(b.clone().sub(a).normalize().multiplyScalar(0.003)), 0.03, 20, 0.03)); const c = new THREE.CircleGeometry(0.031, 20); c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), b.clone().sub(a).normalize())); c.translate(e.x, e.y, e.z); add(S.well, c); lights.exhaust.push(e); }
    // depo
    const tank = shell([[0.31, 0.93, 0.965, 0.05, 2.4], [0.26, 0.84, 1.03, 0.115, 2.6], [0.14, 0.78, 1.085, 0.158, 2.7], [0.0, 0.76, 1.07, 0.162, 2.7], [-0.12, 0.76, 0.985, 0.118, 2.6], [-0.2, 0.78, 0.905, 0.08, 2.5]], { seg: 34, M: 36 });
    { const p = tank.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i), k = Math.exp(-(((z + 0.1) / 0.1) ** 2)) * clamp((1.0 - y) / 0.15, 0, 1); p.setX(i, p.getX(i) * (1 - 0.16 * k)); } tank.computeVertexNormals(); } // diz oyuğu
    const tankM = add(paint, tank); add(m.steel, new THREE.CylinderGeometry(0.036, 0.038, 0.012, 28).translate(0, 1.084, 0.1)); add(m.black, new THREE.CylinderGeometry(0.02, 0.02, 0.014, 20).translate(0, 1.086, 0.1));
    for (const s of [1, -1]) add(m.white, onSkin(tankM, [-s, 0, 0], [[0, 0.93, 0.22], [0, 0.985, -0.04], [0, 0.97, -0.05], [0, 0.915, 0.21]], 14, 1, 0.0015));
    add(m.rubber, onSkin(tankM, [0, 0, 1], [[-0.03, 1.02, 0], [0.03, 1.02, 0], [0.018, 0.93, 0], [-0.018, 0.93, 0]], 4, 6, 0.0018));
    // sele ve kuyruk
    add(m.seat, shell([[-0.13, 0.78, 0.865, 0.085, 3], [-0.24, 0.79, 0.855, 0.135, 3.2], [-0.38, 0.81, 0.865, 0.15, 3.4], [-0.48, 0.84, 0.91, 0.13, 3]], { seg: 18, M: 24 }));
    const tail = shell([[-0.2, 0.7, 0.8, 0.12, 3], [-0.36, 0.74, 0.85, 0.135, 3], [-0.52, 0.8, 0.94, 0.12, 2.8], [-0.7, 0.88, 0.985, 0.085, 2.6], [-0.84, 0.945, 0.99, 0.045, 2.4]], { seg: 24, M: 26 }); const tailMesh = place(tail, paint, [[(x, y, z) => (0.79 + (-z - 0.2) * 0.22) - y, (x, y, z) => z + 0.42]]);
    add(m.seat, shell([[-0.5, 0.915, 0.95, 0.085, 3], [-0.6, 0.94, 0.985, 0.098, 3.2], [-0.72, 0.965, 1.005, 0.075, 3]], { seg: 12, M: 20 }));
    const tl = add(S.tail, onSkin(tailMesh, [0, 0, 1], [[-0.052, 0.988, 0], [0.052, 0.988, 0], [0.044, 0.948, 0], [-0.044, 0.948, 0]], 10, 5, 0.004)); lights.tail.push(tl);
    // arka çamurluk ve plaka askısı
    const h = mud(Rr, B.wR + 0.03, 1.35, 2.3); h.translate(0, Rr, zR); add(m.black, h);
    add(m.black, rod(V(0, 0.9, -0.74), V(0, 0.68, -0.93), 0.013, 8)); plateAt(visual, 0, 0.66, -0.955, 0.42); for (const s of [1, -1]) signal(visual, s, 0.12, 0.76, -0.88, false);
    // ayaklıklar
    for (const s of [1, -1]) { add(m.alu, box(0.012, 0.15, 0.09, s * 0.165, 0.42, -0.21, -0.3)); add(m.steel, rod(V(s * 0.17, 0.39, -0.24), V(s * 0.27, 0.392, -0.24), 0.012, 10)); add(m.steel, tube([[s * 0.185, 0.385, -0.2], [s * 0.2, 0.36, -0.1], [s * 0.215, 0.375, -0.07]], 0.006, 8, 6)); }
    if (opts.rider === false) { add(m.black, tube([[0.1, 0.27, -0.05], [0.17, 0.12, -0.1], [0.24, 0.025, -0.13]], 0.011, 10, 8)); add(m.black, box(0.06, 0.012, 0.04, 0.25, 0.012, -0.13)); } // yan ayak: yalnızca park hâlinde
    if (!naked) {
      // grenaj: burundan karına tek akıcı kabuk; motoru gösteren kesimlerle
      const fair = shell([[0.83, 0.845, 0.872, 0.026, 2.2], [0.77, 0.77, 0.94, 0.1, 2.5], [0.66, 0.7, 1.015, 0.165, 2.7], [0.52, 0.56, 1.055, 0.208, 2.9], [0.36, 0.26, 1.03, 0.232, 3], [0.16, 0.165, 0.9, 0.236, 3.1], [-0.06, 0.16, 0.62, 0.205, 3], [-0.24, 0.19, 0.4, 0.15, 2.8], [-0.36, 0.235, 0.3, 0.1, 2.6]], { seg: 54, M: 44 });
      const line = (z0, y0, z1, y1) => (x, y, z) => (z1 - z0) * (y - y0) - (y1 - y0) * (z - z0); // çizginin üstü (z azalırken)
      const top = (x, y, z) => y - (1.0 - Math.max(0, z - 0.4) * 0.62), back = (x, y, z) => 0.5 - z;
      const mesh = place(fair, paint, [
        [top, (x, y, z) => 0.6 - z], // gidon ve göstergeye açılan üst kısım
        [(x, y, z) => y - (0.78 + (0.36 - Math.abs(z - 0.0)) * 0.1), (x, y, z) => 0.27 - z], // deponun altı
        [(x, y, z) => 0.13 - z - (y - 0.45) * -0.45, (x, y, z) => y - (0.37 + (0.13 - z) * -0.12), (x, y, z) => 0.8 - y], // motor penceresi
        [(x, y, z) => z - 0.39 - Math.max(0, 0.46 - y) * 0.12, (x, y, z) => (0.66 + (z - 0.4) * 0.26) - y], // ön teker boşluğu
        [(x) => 0.03 - Math.abs(x), (x, y, z) => 0.55 - y, (x, y, z) => z - 0.25],
      ]); void line; void back;
      for (const s of [1, -1]) {
        add(m.black, onSkin(mesh, [-s, 0, 0], [[0, 0.33, 0.3], [0, 0.29, -0.2], [0, 0.235, -0.24], [0, 0.22, 0.27]], 22, 5, 0.002)); // koyu alt bant
        add(m.white, onSkin(mesh, [-s, 0, 0], [[0, 0.9, 0.56], [0, 0.55, 0.19], [0, 0.515, 0.2], [0, 0.875, 0.57]], 20, 2, 0.0022)); // çapraz şerit
        add(m.liner.clone(), onSkin(mesh, [-s, 0, 0], [[0, 0.77, 0.5], [0, 0.66, 0.36], [0, 0.6, 0.38], [0, 0.72, 0.52]], 8, 4, 0.0024)).material.side = THREE.FrontSide; // hava kanalı
        // farlar: dar, eğik, içinde mercek ve gündüz ışığı
        const q = [[s * 0.135, 0.955, 0], [s * 0.022, 0.86, 0], [s * 0.03, 0.835, 0], [s * 0.142, 0.89, 0]];
        add(S.housing, onSkin(mesh, [0, 0, -1], q, 12, 5, 0.003)); const c = q.reduce((a, k) => [a[0] + k[0] / 4, a[1] + k[1] / 4], [0, 0]), q2 = q.map((k) => [c[0] + (k[0] - c[0]) * 0.72, c[1] + (k[1] - c[1]) * 0.6, 0]);
        lights.head.push(add(S.head, onSkin(mesh, [0, 0, -1], q2, 10, 4, 0.006))); add(S.drl, onSkin(mesh, [0, 0, -1], [q[0], q[1], [q[1][0], q[1][1] - 0.005, 0], [q[0][0], q[0][1] - 0.008, 0]], 12, 1, 0.0065));
        signal(visual, s, 0.27, 0.82, 0.5, true); mirrorAt(visual, s, 0.13, 1.03, 0.52, 0.31, 1.13, 0.46);
      }
      add(m.black, onSkin(mesh, [0, 0, -1], [[-0.05, 0.825, 0], [0.05, 0.825, 0], [0.035, 0.785, 0], [-0.035, 0.785, 0]], 6, 3, 0.003));
      // ön cam
      { const P = [], I = [], nu = 18, nv = 14; for (let j = 0; j <= nv; j++) { const v = j / nv; for (let i = 0; i <= nu; i++) { const u = -1 + 2 * i / nu, w = lerp(0.15, 0.115, v) * Math.sin(Math.acos(clamp(v - 0.25, 0, 1) * 0.95)); P.push(u * w, lerp(0.985, 1.225, Math.sin(v * 1.45)) - u * u * 0.055 * (1 - v * 0.4), lerp(0.65, 0.35, v) - u * u * 0.13); } } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; I.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const w = add(m.glass, g); w.userData.keep = true; }
      grips(U, 0.115, 0.345, 0.985, 0.945, 0.365, 0.255);
      add(m.black, box(0.17, 0.085, 0.022, 0, 1.03, 0.47, -0.6)); { const g = new THREE.PlaneGeometry(0.15, 0.068); g.rotateY(Math.PI); g.rotateX(0.62); g.translate(0, 1.037, 0.4585); add(m.screen, g); }
    } else {
      // sokak motoru: çıplak motor, far maskesi, geniş gidon, karın altlığı
      const nose = shell([[0.6, 0.86, 0.9, 0.03, 2.4], [0.56, 0.8, 0.97, 0.085, 2.7], [0.48, 0.78, 1.02, 0.105, 2.8], [0.4, 0.82, 1.03, 0.09, 2.6]], { seg: 20, M: 28 }); const ns = add(paint, nose, U);
      add(S.housing, onSkin(ns, [0, 0, -1], [[-0.075, 0.935, 0], [0.075, 0.935, 0], [0.05, 0.815, 0], [-0.05, 0.815, 0]], 10, 8, 0.003), U);
      lights.head.push(add(S.head, onSkin(ns, [0, 0, -1], [[-0.055, 0.895, 0], [0.055, 0.895, 0], [0.04, 0.835, 0], [-0.04, 0.835, 0]], 8, 4, 0.006), U)); for (const s of [1, -1]) add(S.drl, onSkin(ns, [0, 0, -1], [[s * 0.08, 0.955, 0], [s * 0.025, 0.925, 0], [s * 0.025, 0.915, 0], [s * 0.082, 0.942, 0]], 8, 1, 0.006), U);
      for (const s of [1, -1]) { add(paint, (() => { const g = shell([[0.4, 0.72, 0.9, 0.014, 3], [0.28, 0.68, 0.92, 0.022, 3], [0.14, 0.74, 0.88, 0.012, 3]], { seg: 14, M: 16 }); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + s * 0.185); g.computeVertexNormals(); return g; })()); signal(U, s, 0.2, 0.83, 0.43, true); mirrorAt(U, s, 0.26, 1.09, 0.3, 0.35, 1.25, 0.27); }
      place(shell([[0.34, 0.3, 0.42, 0.12, 3], [0.2, 0.17, 0.33, 0.15, 3], [-0.05, 0.15, 0.28, 0.13, 3], [-0.24, 0.2, 0.27, 0.08, 3]], { seg: 20, M: 24 }), paint, [[(x, y, z) => y - 0.3, (x, y, z) => 0.15 - Math.abs(x)]]);
      add(m.black, tube([[-0.13, 1.03, 0.33], [-0.05, 1.03, 0.345], [0.05, 1.03, 0.345], [0.13, 1.03, 0.33]], 0.014, 14, 10), U); grips(U, 0.13, 0.385, 1.03, 1.085, 0.33, 0.235);
      add(m.black, box(0.12, 0.075, 0.02, 0, 1.075, 0.4, -0.75), U); { const g = new THREE.PlaneGeometry(0.105, 0.06); g.rotateY(Math.PI); g.rotateX(0.78); g.translate(0, 1.084, 0.391); add(m.screen, g, U); }
    }
  } else if (T === 'classic') {
    // beşik şasi
    for (const s of [1, -1]) { add(m.black, tube([[s * 0.03, 0.9, 0.36], [s * 0.1, 0.62, 0.36], [s * 0.13, 0.27, 0.27], [s * 0.13, 0.225, 0.05], [s * 0.13, 0.27, -0.2], [s * 0.12, 0.5, -0.27], [s * 0.115, 0.74, -0.3]], 0.0165, 34, 10)); add(m.black, tube([[s * 0.03, 0.92, 0.34], [s * 0.07, 0.78, 0.0], [s * 0.115, 0.73, -0.3], [s * 0.115, 0.735, -0.66]], 0.0165, 26, 10)); spring(V(s * 0.14, Rr + 0.05, zR + 0.01), V(s * 0.135, 0.7, -0.46), 0.03, 8, m.chrome); add(m.black, rod(V(s * 0.14, Rr + 0.02, zR), V(s * 0.135, 0.72, -0.46), 0.011, 8)); }
    // dikey çift silindir, hava soğutmalı kanatçıklar
    add(m.alu, shell([[0.27, 0.28, 0.44, 0.12, 4], [0.18, 0.24, 0.49, 0.15, 5], [-0.04, 0.24, 0.48, 0.15, 5], [-0.2, 0.28, 0.42, 0.11, 4]], { seg: 16, M: 20 })); for (let k = 0; k < 11; k++) { const g = new THREE.BoxGeometry(0.27, 0.0075, 0.2 - (k > 7 ? (k - 7) * 0.012 : 0)); g.rotateX(0.12); g.translate(0, 0.485 + k * 0.0195, 0.09 + k * 0.0022); add(k % 1 ? m.dark : m.cast, g); } add(m.dark, box(0.2, 0.22, 0.14, 0, 0.58, 0.095, 0.12)); add(m.chrome, shell([[0.2, 0.7, 0.75, 0.1, 4], [0.1, 0.7, 0.765, 0.13, 4], [0.0, 0.7, 0.75, 0.1, 4]], { seg: 10, M: 20 }));
    for (const [s, z, r] of [[1, 0.14, 0.095], [-1, 0.12, 0.105], [-1, -0.08, 0.06], [1, -0.07, 0.07]]) { add(m.chrome, cx(r, 0.04, s * 0.165, 0.37, z, 36, r * 0.86)); add(m.alu, cx(r * 0.6, 0.01, s * 0.188, 0.37, z, 28)); }
    for (const s of [1, -1]) { add(m.chrome, tube([[s * 0.075, 0.6, 0.18], [s * 0.095, 0.57, 0.31], [s * 0.13, 0.36, 0.33], [s * 0.165, 0.235, 0.2], [s * 0.175, 0.215, -0.1], [s * 0.178, 0.22, -0.3]], 0.0205, 34, 12)); const a = V(s * 0.178, 0.22, -0.28), b = V(s * 0.19, 0.29, -0.86); add(m.chrome, rod(a, a.clone().lerp(b, 0.25), 0.022, 22, 0.043)); add(m.chrome, rod(a.clone().lerp(b, 0.25), a.clone().lerp(b, 0.85), 0.043, 24)); add(m.chrome, rod(a.clone().lerp(b, 0.85), b, 0.043, 24, 0.026)); const c = new THREE.CircleGeometry(0.02, 16); c.rotateY(Math.PI); c.translate(b.x, b.y + 0.001, b.z - 0.002); add(S.well, c); lights.exhaust.push(b); }
    // karbüratör ve yan kapak
    for (const s of [1, -1]) { add(m.alu, cx(0.03, 0.05, s * 0.07, 0.62, -0.04, 14)); add(m.black, cx(0.036, 0.07, s * 0.07, 0.63, -0.1, 16)); const g = shell([[-0.12, 0.54, 0.7, 0.012, 2.6], [-0.22, 0.5, 0.72, 0.024, 2.8], [-0.34, 0.56, 0.7, 0.012, 2.6]], { seg: 14, M: 18 }); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + s * 0.135); g.computeVertexNormals(); add(paint, g); }
    // damla depo, krom yanaklı
    const tank = shell([[0.33, 0.85, 0.905, 0.045, 2.2], [0.27, 0.8, 0.975, 0.105, 2.3], [0.14, 0.775, 1.01, 0.142, 2.4], [-0.02, 0.77, 0.985, 0.13, 2.4], [-0.14, 0.775, 0.905, 0.09, 2.3], [-0.2, 0.79, 0.85, 0.05, 2.2]], { seg: 34, M: 36 }), tm = add(paint, tank);
    for (const s of [1, -1]) { const E = []; for (let k = 0; k <= 24; k++) E.push(k / 24 * 6.283); const el = (r) => { const P = [], I = []; const rc = new THREE.Raycaster(); tm.updateMatrixWorld(); for (let k = 0; k <= 30; k++) for (let j = 0; j <= 5; j++) { const a = k / 30 * 6.283, q = r * j / 5; rc.set(V(s * 2, 0.875 + Math.sin(a) * 0.055 * q, 0.09 + Math.cos(a) * 0.135 * q), V(-s, 0, 0)); const h = rc.intersectObject(tm, false)[0], p = h ? h.point : V(s * 0.1, 0.875, 0.1); P.push(p.x + s * (0.002 + (1 - r) * 0.0016), p.y, p.z); } for (let k = 0; k < 30; k++) for (let j = 0; j < 5; j++) { const a = k * 6 + j; s > 0 ? I.push(a, a + 1, a + 6, a + 1, a + 7, a + 6) : I.push(a, a + 6, a + 1, a + 1, a + 6, a + 7); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const N = g.attributes.normal; if (N.getX(8) * s < 0) { const x = g.index.array; for (let i = 0; i < x.length; i += 3) { const t = x[i]; x[i] = x[i + 1]; x[i + 1] = t; } g.computeVertexNormals(); } return g; }; add(m.chrome, el(1)); add(m.rubber, el(0.72)); }
    add(m.chrome, new THREE.CylinderGeometry(0.034, 0.036, 0.016, 28).translate(0, 1.013, 0.13));
    // düz dikişli sele
    const seatG = shell([[-0.14, 0.77, 0.835, 0.095, 3.2], [-0.24, 0.765, 0.845, 0.125, 3.6], [-0.5, 0.765, 0.85, 0.13, 3.6], [-0.74, 0.77, 0.86, 0.115, 3.4], [-0.8, 0.785, 0.84, 0.08, 3]], { seg: 90, M: 26 }); { const p = seatG.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i); if (y > 0.81) p.setY(i, y - 0.007 * Math.pow(Math.abs(Math.cos(z * 58)), 8)); } seatG.computeVertexNormals(); } add(m.brown, seatG); add(m.chrome, tube([[0.125, 0.768, -0.2], [0.133, 0.766, -0.5], [0.1, 0.77, -0.78], [0, 0.775, -0.82], [-0.1, 0.77, -0.78], [-0.133, 0.766, -0.5], [-0.125, 0.768, -0.2]], 0.006, 40, 6));
    // arka çamurluk, stop, plaka
    { const h = mud(Rr, B.wR + 0.055, 0.75, 2.85, 0.006, 0.055); h.translate(0, Rr, zR); add(paint, h); for (const s of [1, -1]) add(m.chrome, tube([[s * 0.115, 0.72, -0.5], [s * 0.1, 0.71, -0.85], [s * 0.07, 0.66, -0.99]], 0.007, 12, 6)); add(m.black, box(0.08, 0.07, 0.05, 0, 0.685, -0.985, 0.3)); const t = new THREE.SphereGeometry(0.034, 18, 12); t.scale(1.05, 1, 0.7); t.translate(0, 0.69, -1.012); lights.tail.push(add(S.tail, t)); plateAt(visual, 0, 0.56, -1.02, 0.28); for (const s of [1, -1]) signal(visual, s, 0.13, 0.67, -0.97, false); }
    // yuvarlak far, çift gösterge, yüksek gidon
    { const c = along(0, Lf / Math.cos(rake) - 0.1, 0.1); const bw = new THREE.SphereGeometry(0.093, 28, 16, 0, 6.283, 0, Math.PI / 2); bw.rotateX(-Math.PI / 2); bw.scale(1, 1, 1.15); bw.translate(c.x, c.y, c.z + 0.02); add(m.black, bw, U); const r = new THREE.TorusGeometry(0.09, 0.009, 10, 40); r.translate(c.x, c.y, c.z + 0.024); add(m.chrome, r, U); const f = new THREE.SphereGeometry(0.15, 28, 10, 0, 6.283, 0, 0.62); f.rotateX(Math.PI / 2); f.translate(c.x, c.y, c.z + 0.024 - 0.122); lights.head.push(add(S.head, f, U)); for (const s of [1, -1]) { add(m.black, rod(V(s * 0.095, c.y, c.z), along(s * 0.095, Lf / Math.cos(rake) - 0.1), 0.01, 8), U); signal(U, s, 0.18, c.y - 0.02, c.z - 0.03, true); const k = V(s * 0.05, c.y + 0.115, c.z - 0.04); add(m.chrome, cylV(0.043, 0.05, k, V(0, 0.75, -0.66).normalize()), U); const d = new THREE.CircleGeometry(0.037, 24); d.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), V(0, 0.75, -0.66).normalize())); d.translate(k.x, k.y + 0.75 * 0.0265, k.z - 0.66 * 0.0265); add(m.screen, d, U); mirrorAt(U, s, 0.27, 1.05, 0.2, 0.38, 1.22, 0.2); } }
    add(m.chrome, tube([[-0.22, 1.045, 0.24], [-0.1, 1.0, 0.3], [0, 0.985, 0.31], [0.1, 1.0, 0.3], [0.22, 1.045, 0.24]], 0.0115, 24, 10), U); grips(U, 0.2, 0.385, 1.04, 1.045, 0.25, 0.15);
    for (const s of [1, -1]) add(m.rubber, rod(V(s * 0.14, 0.31, -0.03), V(s * 0.27, 0.312, -0.03), 0.016, 12)); if (opts.rider === false) add(m.black, tube([[0.12, 0.25, -0.05], [0.19, 0.12, -0.08], [0.26, 0.02, -0.1]], 0.011, 10, 8));
  } else { // ---------------- skuter ----------------
    // ön kalkan ve gövde önü
    const shd = shell([[0.52, 0.36, 0.5, 0.1, 2.6], [0.47, 0.32, 0.78, 0.165, 2.8], [0.4, 0.3, 0.93, 0.19, 3.2], [0.33, 0.29, 0.95, 0.185, 3.4], [0.27, 0.29, 0.9, 0.16, 3.2]], { seg: 30, M: 40 });
    const sm = place(shd, paint, [[(x, y, z) => z - 0.33, (x, y, z) => (0.5 + (0.52 - z) * 0.5) - y, (x) => 0.075 - Math.abs(x)]]);
    add(m.matte, shell([[0.3, 0.3, 0.9, 0.165, 3.6], [0.26, 0.3, 0.88, 0.16, 3.6], [0.235, 0.32, 0.84, 0.14, 3.4]], { seg: 8, M: 32 })); // iç kaplama
    add(m.black, box(0.12, 0.09, 0.01, 0.07, 0.72, 0.232)); add(m.steel, cx(0.013, 0.02, -0.08, 0.72, 0.232, 12).rotateY ? new THREE.CylinderGeometry(0.014, 0.014, 0.02, 14).rotateX(Math.PI / 2).translate(-0.08, 0.74, 0.232) : null);
    for (const s of [1, -1]) { // ön yüz: ince farlar + sinyal
      add(S.housing, onSkin(sm, [0, 0, -1], [[s * 0.135, 0.76, 0], [s * 0.02, 0.69, 0], [s * 0.02, 0.655, 0], [s * 0.145, 0.7, 0]], 12, 4, 0.003)); lights.head.push(add(S.head, onSkin(sm, [0, 0, -1], [[s * 0.12, 0.735, 0], [s * 0.035, 0.688, 0], [s * 0.035, 0.668, 0], [s * 0.125, 0.708, 0]], 10, 2, 0.006))); add(m.amber, onSkin(sm, [0, 0, -1], [[s * 0.15, 0.83, 0], [s * 0.1, 0.8, 0], [s * 0.1, 0.785, 0], [s * 0.155, 0.81, 0]], 6, 1, 0.004));
      add(m.matte, onSkin(sm, [0, 0, -1], [[s * 0.12, 0.6, 0], [s * 0.085, 0.6, 0], [s * 0.085, 0.42, 0], [s * 0.11, 0.42, 0]], 4, 8, 0.003));
    }
    // ayak tablası
    add(m.matte, shell([[0.34, 0.2, 0.32, 0.15, 5], [0.2, 0.19, 0.29, 0.165, 6], [0.0, 0.19, 0.285, 0.165, 6], [-0.14, 0.2, 0.33, 0.155, 5]], { seg: 16, M: 24 })); for (let k = 0; k < 5; k++) add(m.rubber, box(0.25, 0.006, 0.014, 0, 0.293, 0.17 - k * 0.055));
    for (const s of [1, -1]) add(paint, (() => { const g = shell([[0.36, 0.22, 0.32, 0.016, 3], [0.15, 0.205, 0.275, 0.02, 3], [-0.1, 0.205, 0.285, 0.02, 3], [-0.26, 0.23, 0.36, 0.012, 3]], { seg: 16, M: 14 }); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + s * 0.158); g.computeVertexNormals(); return g; })());
    // arka gövde: sele altı, yan paneller
    const rear = shell([[-0.12, 0.3, 0.66, 0.115, 3.2], [-0.2, 0.32, 0.72, 0.155, 3], [-0.38, 0.38, 0.735, 0.185, 2.8], [-0.6, 0.47, 0.745, 0.17, 2.6], [-0.8, 0.57, 0.75, 0.115, 2.4], [-0.9, 0.63, 0.73, 0.06, 2.3]], { seg: 36, M: 38 }); const rm = place(rear, paint, [[(x, y, z) => (Rr + 0.03 + Math.sqrt(Math.max(0, (Rr + 0.05) ** 2 - (z - zR) ** 2))) - y, (x) => 0.1 - Math.abs(x), (x, y, z) => -0.25 - z]]);
    for (const s of [1, -1]) { add(m.matte, onSkin(rm, [-s, 0, 0], [[0, 0.5, -0.2], [0, 0.6, -0.62], [0, 0.57, -0.63], [0, 0.45, -0.21]], 16, 2, 0.002)); lights.tail.push(add(S.tail, onSkin(rm, [0, 0, 1], [[s * 0.085, 0.725, 0], [s * 0.012, 0.715, 0], [s * 0.012, 0.69, 0], [s * 0.09, 0.685, 0]], 8, 3, 0.004))); add(m.amber, onSkin(rm, [0, 0, 1], [[s * 0.115, 0.7, 0], [s * 0.095, 0.7, 0], [s * 0.095, 0.675, 0], [s * 0.118, 0.67, 0]], 3, 2, 0.004)); }
    // iki kademeli sele + tutamak
    { const g = shell([[-0.1, 0.71, 0.76, 0.08, 2.8], [-0.18, 0.72, 0.795, 0.125, 3.2], [-0.4, 0.725, 0.79, 0.15, 3.4], [-0.47, 0.73, 0.835, 0.145, 3.4], [-0.7, 0.74, 0.845, 0.12, 3.2], [-0.8, 0.75, 0.815, 0.07, 2.8]], { seg: 34, M: 28 }); add(m.seat, g); add(m.alu, tube([[0.1, 0.755, -0.6], [0.125, 0.78, -0.78], [0.08, 0.8, -0.93], [0, 0.805, -0.95], [-0.08, 0.8, -0.93], [-0.125, 0.78, -0.78], [-0.1, 0.755, -0.6]], 0.011, 34, 8)); }
    // motor-şanzıman bloğu ve egzoz
    add(m.cast, (() => { const g = shell([[-0.2, 0.18, 0.33, 0.035, 4], [-0.35, 0.16, 0.34, 0.045, 5], [-0.6, 0.15, 0.33, 0.045, 5], [-0.72, 0.19, 0.29, 0.03, 4]], { seg: 16, M: 18 }); g.translate(0.115, 0, 0); return g; })()); add(m.alu, cx(0.05, 0.02, 0.165, 0.245, -0.34, 26)); add(m.alu, cx(0.06, 0.02, 0.165, 0.24, zR, 26)); add(m.dark, box(0.16, 0.14, 0.24, 0, 0.3, -0.25));
    { const a = V(-0.14, 0.2, -0.36), b = V(-0.16, 0.3, -0.8); add(m.titan, tube([[-0.03, 0.24, -0.16], [-0.09, 0.17, -0.22], [-0.14, 0.2, -0.38]], 0.016, 14, 8)); add(m.black, rod(a, b, 0.05, 24, 0.056)); add(m.alu, rod(a.clone().lerp(b, 0.15).add(V(-0.012, 0, 0)), a.clone().lerp(b, 0.8).add(V(-0.012, 0, 0)), 0.046, 20)); const c = new THREE.CircleGeometry(0.022, 14); c.rotateY(Math.PI); c.translate(b.x, b.y + 0.01, b.z - 0.004); add(m.steel, c); lights.exhaust.push(b); spring(V(0.13, 0.28, zR + 0.0), V(0.12, 0.58, -0.52), 0.026, 7, m.spring); }
    { const h = mud(Rr, B.wR + 0.03, 1.5, 2.5); h.translate(0, Rr, zR); add(m.matte, h); add(m.black, rod(V(0, 0.6, -0.86), V(0, 0.45, -0.95), 0.012, 8)); plateAt(visual, 0, 0.47, -0.965, 0.3); }
    // gidon kaputu, gösterge, kısa siperlik
    const cowl = shell([[0.42, 0.95, 1.0, 0.06, 2.6], [0.37, 0.92, 1.05, 0.12, 2.8], [0.3, 0.92, 1.07, 0.135, 3], [0.24, 0.94, 1.045, 0.11, 2.8]], { seg: 18, M: 28 }), cm = add(paint, cowl, U); add(m.black, onSkin(cm, [0, -1, 0], [[-0.07, 0, 0.34], [0.07, 0, 0.34], [0.07, 0, 0.255], [-0.07, 0, 0.255]], 8, 6, 0.003), U); add(m.screen, onSkin(cm, [0, -1, 0], [[-0.055, 0, 0.33], [0.055, 0, 0.33], [0.055, 0, 0.265], [-0.055, 0, 0.265]], 8, 6, 0.005), U); add(S.drl, onSkin(cm, [0, 0, -1], [[-0.07, 0.985, 0], [0.07, 0.985, 0], [0.07, 0.977, 0], [-0.07, 0.977, 0]], 10, 1, 0.004), U);
    grips(U, 0.1, 0.345, 0.995, 1.0, 0.285, 0.205); for (const s of [1, -1]) mirrorAt(U, s, 0.17, 1.02, 0.29, 0.31, 1.22, 0.28);
    { const P = [], I = [], nu = 14, nv = 8; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = -1 + 2 * i / nu, v = j / nv; P.push(u * lerp(0.115, 0.1, v), 1.02 + v * 0.17 - u ** 4 * 0.03 * v, 0.385 - v * 0.085 - u * u * 0.05); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; I.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); add(m.glass, g, U); }
    if (opts.box) { // kurye kutusu (trafik)
      const g = new THREE.BoxGeometry(0.42, 0.4, 0.42); g.translate(0, 1.05, -0.82); add(new THREE.MeshStandardMaterial({ color: opts.box, roughness: 0.6 }), g); add(m.white, box(0.425, 0.05, 0.425, 0, 1.17, -0.82)); add(m.black, box(0.3, 0.02, 0.3, 0, 0.84, -0.8));
    }
  }

  // sürücü
  let rider = null;
  if (opts.rider !== false) {
    rider = buildRider(B.pose, LOOKS[opts.look ?? B.look], S, opts.detail !== 'low'); rider.userData.flatten = opts.detail === 'low'; visual.add(rider);
  }
  const wheels = [
    { pivot: st.pivot, mount: pF, spin: wF, front: true, side: 1, baseY: R },
    { pivot: pR, mount: pR, spin: wR, front: false, side: 1, baseY: Rr },
  ];
  // malzemeye göre birleştir: her hareketli grup kendi içinde
  const merge = (g) => {
    g.updateMatrixWorld(true); const inv = g.matrixWorld.clone().invert(), bt = new Batch(), del = [], glassB = [];
    const visit = (o) => { for (const c of o.children) { if (c.isMesh) { const mx = new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld); if (c.material.transparent) glassB.push([c, mx]); else bt.add(c.material, c.geometry, mx); del.push(c); } else if (c.userData.flatten !== false) visit(c); } };
    visit(g); for (const c of del) c.parent.remove(c); bt.build(g, { cast: true, receive: false });
    for (const [c, mx] of glassB) { const n = new THREE.Mesh(c.geometry.clone().applyMatrix4(mx), c.material); n.castShadow = false; n.renderOrder = 4; g.add(n); }
  };
  group.userData = { def };
  return {
    optimize() { if (rider) rider.userData.flatten = false; merge(visual); merge(U); if (rider) { const h = rider.children.find((c) => c.userData.head); if (h) { h.userData.flatten = false; merge(h); } } merge(wF); merge(wR); },
    flattenAll() { group.traverse((o) => { o.userData.flatten = true; }); merge(group); for (const c of [...group.children]) if (!c.isMesh) group.remove(c); },
    group, visual, wheels, lights, bodyMesh: null, cabMesh: null, paint, open: null, rider, bike: true,
    headPos: rider ? rider.userData.headPos : V(0, 1.45, 0),
    setPaint(hex) { paint.color.set(hex); }, setTint() {}, setRim(hex) { rimM.color.set(hex ?? def.rimColor); },
    dims: { L: def.L, W: def.Wd, R, zF, zR },
  };
}
function sinK(a) { return Math.sin(a); } function cosK(a) { return Math.cos(a); }
function cylV(r, h, c, dir) { const g = new THREE.CylinderGeometry(r, r, h, 22); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir)); g.translate(c.x, c.y, c.z); return g; }

// Araç listesine eklenen motor tanımları (kabin/gövde yok; bike alanı ölçüleri taşır)
const POSE = {
  sport: { hip: [0, 0.93, -0.3], sh: [0, 1.27, 0.05], hand: [0.3, 0.955, 0.275], foot: [0.225, 0.39, -0.24], head: -0.12, kneeOut: 0.3, move: 1 },
  naked: { hip: [0, 0.93, -0.3], sh: [0, 1.36, -0.08], hand: [0.335, 1.08, 0.255], foot: [0.225, 0.39, -0.24], head: 0, kneeOut: 0.35, move: 0.75 },
  classic: { hip: [0, 0.92, -0.32], sh: [0, 1.4, -0.24], hand: [0.335, 1.045, 0.18], foot: [0.21, 0.315, -0.04], head: 0, kneeOut: 0.3 },
  scooter: { hip: [0, 0.88, -0.32], sh: [0, 1.37, -0.27], hand: [0.29, 1.0, 0.225], foot: [0.1, 0.285, 0.12], head: 0, kneeOut: 0.12 },
};
export const BIKE_DEFS = [
  { id: 'poyraz', name: 'Poyraz RS', tag: 'Spor motor', desc: 'Yere yapışık, sivri burunlu, çok hızlı. Virajda dizini yere değdirir.', L: 2.05, Wd: 0.74, wheelR: 0.305, wheelW: 0.12, rimColor: 0x8b9096, paints: ['#c4141c', '#f2f3f5', '#123c9c', '#16181c', '#f0b400', '#0f7a55'],
    bike: { type: 'sport', wb: 1.4, head: [0.95, 0.42], off: 0.03, wF: 0.12, wR: 0.18, rim: 0.218, style: 'y', discF: 0.155, discR: 0.11, pivot: [0.44, -0.2], pose: POSE.sport, look: 0 },
    stats: { maxSpeed: 80, accel: 13.8, grip: 9.4, brake: 17, steer: 0.42, mass: 280, wb: 1.4, drift: 0.32 } },
  { id: 'karayel', name: 'Karayel 700', tag: 'Sokak motoru', desc: 'Çıplak motor, geniş gidon. Şehir içinde çevik, gazı her viteste diri.', L: 2.05, Wd: 0.8, wheelR: 0.305, wheelW: 0.12, rimColor: 0x1b1c1f, paints: ['#2b3a4d', '#f0b400', '#c4141c', '#3c4046', '#e9ebee', '#1d6b4f'],
    bike: { type: 'naked', wb: 1.4, head: [0.95, 0.4], off: 0.03, wF: 0.12, wR: 0.18, rim: 0.218, style: 'y', discF: 0.15, discR: 0.11, pivot: [0.44, -0.2], pose: POSE.naked, look: 1 },
    stats: { maxSpeed: 66, accel: 12.0, grip: 9.2, brake: 16, steer: 0.5, mass: 270, wb: 1.4, drift: 0.38 } },
  { id: 'efe', name: 'Efe 500', tag: 'Klasik motor', desc: 'Damla depo, krom egzozlar, dikişli deri sele. Sahil turu için birebir.', L: 2.15, Wd: 0.8, wheelR: 0.32, wheelW: 0.1, rimColor: 0xe6e9ec, paints: ['#0e3b2e', '#7a1420', '#1d2733', '#d9cba8', '#16181c', '#24508f'],
    bike: { type: 'classic', wb: 1.44, head: [0.93, 0.4], off: 0.02, wF: 0.1, wR: 0.12, rim: 0.245, style: 'spoke', discF: 0.15, discR: 0.11, pivot: [0.4, -0.22], pose: POSE.classic, look: 2 },
    stats: { maxSpeed: 48, accel: 8.2, grip: 8.0, brake: 12.5, steer: 0.5, mass: 290, wb: 1.44, drift: 0.4 } },
  { id: 'marti', noGear: true, name: 'Martı 125', tag: 'Skuter', desc: 'Şehrin en pratik aracı. Dar sokakta, trafikte ve vapur kuyruğunda rahat.', L: 1.9, Wd: 0.72, wheelR: 0.235, wheelW: 0.11, rimColor: 0x8c9096, paints: ['#e9e3d2', '#7fb7b2', '#c4141c', '#2b3a4d', '#f0b400', '#16181c'],
    bike: { type: 'scooter', wb: 1.28, head: [0.86, 0.35], off: 0.05, wF: 0.11, wR: 0.12, rim: 0.155, style: 'scoot', discF: 0.11, discR: 0.1, pivot: [0.3, -0.25], pose: POSE.scooter, look: 3 },
    stats: { maxSpeed: 31, accel: 6.0, grip: 8.4, brake: 11.5, steer: 0.62, mass: 200, wb: 1.28, drift: 0.3 } },
];
