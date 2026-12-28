// Garajda açılan parçalar: ön kapılar, kaput, bagaj ve içeride koltuklar, torpido, motor.
// Gövde tek parça bir kabuk; kapı/kaput/bagaj bu kabuktan gerçek kesimle ayrılır (üçgenler kesim çizgisinde bölünür),
// bu yüzden kapalıyken araç eskisiyle aynı görünür. Yalnızca garaj aracında kurulur, yarışa yük bindirmez.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, lerp } from './util.js';

const ST = 9; // konum3 normal3 uv2 bayrak1

export function toSoup(geo, flags = null) {
  const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv, I = geo.index;
  const n = I ? I.count : P.count, out = [];
  for (let k = 0; k < n; k++) {
    const i = I ? I.getX(k) : k;
    out.push(P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i), U ? U.getX(i) : 0, U ? U.getY(i) : 0, flags ? flags[i] : 0);
  }
  return out;
}
// f(x,y,z) >= 0 olan taraf ile diğer tarafı ayırır
function split(soup, f) {
  const yes = [], no = [];
  const v = [0, 1, 2].map(() => new Array(ST)), d = [0, 0, 0];
  for (let i = 0; i < soup.length; i += ST * 3) {
    for (let a = 0; a < 3; a++) { for (let k = 0; k < ST; k++) v[a][k] = soup[i + a * ST + k]; d[a] = f(v[a][0], v[a][1], v[a][2]); if (Math.abs(d[a]) < 1e-6) d[a] = 1e-6; }
    if (d[0] > 0 && d[1] > 0 && d[2] > 0) { yes.push(...v[0], ...v[1], ...v[2]); continue; }
    if (d[0] < 0 && d[1] < 0 && d[2] < 0) { no.push(...v[0], ...v[1], ...v[2]); continue; }
    const A = [], B = [];
    for (let a = 0; a < 3; a++) {
      const b = (a + 1) % 3;
      (d[a] > 0 ? A : B).push([...v[a]]);
      if ((d[a] > 0) !== (d[b] > 0)) {
        const t = d[a] / (d[a] - d[b]), m = v[a].map((q, k) => q + (v[b][k] - q) * t);
        m[8] = t < 0.5 ? v[a][8] : v[b][8];
        A.push([...m]); B.push([...m]);
      }
    }
    for (const [poly, dst] of [[A, yes], [B, no]]) for (let k = 2; k < poly.length; k++) dst.push(...poly[0], ...poly[k - 1], ...poly[k]);
  }
  return [yes, no];
}
export function carve(soup, fs) {
  let cur = soup; const rest = [];
  for (const f of fs) { const [y, n] = split(cur, f); cur = y; for (let i = 0; i < n.length; i++) rest.push(n[i]); }
  return [cur, rest];
}
export function toGeo(soup, off, colors) {
  const n = soup.length / ST, p = new Float32Array(n * 3), nn = new Float32Array(n * 3), u = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const o = i * ST;
    p[i * 3] = soup[o] - off.x; p[i * 3 + 1] = soup[o + 1] - off.y; p[i * 3 + 2] = soup[o + 2] - off.z;
    nn[i * 3] = soup[o + 3]; nn[i * 3 + 1] = soup[o + 4]; nn[i * 3 + 2] = soup[o + 5];
    u[i * 2] = soup[o + 6]; u[i * 2 + 1] = soup[o + 7];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
  if (colors) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.computeBoundingSphere();
  return g;
}
// Tek üçgene ait kenarlar = kesim çizgisi
function rimEdges(soup) {
  const m = new Map(), key = (o) => `${Math.round(soup[o] * 5000)},${Math.round(soup[o + 1] * 5000)},${Math.round(soup[o + 2] * 5000)}`;
  for (let i = 0; i < soup.length; i += ST * 3) for (let a = 0; a < 3; a++) {
    const o1 = i + a * ST, o2 = i + ((a + 1) % 3) * ST, k1 = key(o1), k2 = key(o2);
    if (k1 === k2) continue;
    const k = k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1, e = m.get(k);
    if (e) e.c++; else m.set(k, { c: 1, o1, o2 });
  }
  return [...m.values()].filter((e) => e.c === 1).map((e) => [soup.slice(e.o1, e.o1 + 6), soup.slice(e.o2, e.o2 + 6)]);
}
function quads(list) { // [a,b,c,d] köşe listesi, düz normaller
  const p = [];
  for (const [a, b, c, d] of list) p.push(...a, ...b, ...c, ...a, ...c, ...d);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.length / 3 * 2), 2));
  g.computeVertexNormals(); return g;
}
const rimGeo = (edges, d, off) => quads(edges.map(([a, b]) => {
  const A = [a[0] - off.x, a[1] - off.y, a[2] - off.z], B = [b[0] - off.x, b[1] - off.y, b[2] - off.z];
  return [A, B, [B[0] + d[0], B[1] + d[1], B[2] + d[2]], [A[0] + d[0], A[1] + d[1], A[2] + d[2]]];
}));
// Kapalıyken görünen ince birleşim çizgisi
function seamGeo(edges, w = 0.0042) {
  const e = new THREE.Vector3(), n = new THREE.Vector3(), s = new THREE.Vector3(), out = [];
  for (const [a, b] of edges) {
    e.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); n.set(a[3] + b[3], a[4] + b[4], a[5] + b[5]).normalize();
    s.crossVectors(n, e).multiplyScalar(w); n.multiplyScalar(0.0048);
    const q = (p, k) => [p[0] + s.x * k + n.x, p[1] + s.y * k + n.y, p[2] + s.z * k + n.z];
    out.push([q(a, 1), q(b, 1), q(b, -1), q(a, -1)]);
  }
  return quads(out);
}

let IM = null;
function mats() {
  if (IM) return IM;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  IM = {
    liner: std({ color: 0x24262b, roughness: 0.92, side: THREE.BackSide }),
    lid: std({ color: 0x5a5d63, roughness: 0.85, side: THREE.BackSide }), // kaput ve bagaj kapağının altı
    trim: std({ color: 0x1c1d21, roughness: 0.8, side: THREE.DoubleSide }),
    seam: std({ color: 0x050506, roughness: 1, side: THREE.DoubleSide }),
    carpet: std({ color: 0x2c2d31, roughness: 1 }),
    dash: std({ color: 0x1f2024, roughness: 0.7 }),
    seat: std({ color: 0x2b2826, roughness: 0.6 }),
    metal: std({ color: 0x8d9298, roughness: 0.35, metalness: 0.85 }),
    block: std({ color: 0x3a3d42, roughness: 0.55, metalness: 0.6 }),
    hose: std({ color: 0x0c0c0d, roughness: 0.6 }),
    white: std({ color: 0xd9dbd6, roughness: 0.5 }),
    red: std({ color: 0xb71c22, roughness: 0.5 }),
    screen: std({ color: 0x0a1a2a, emissive: 0x2f8fd0, emissiveIntensity: 0.7, roughness: 0.3 }),
  };
  return IM;
}
const SEAT = { tosbaga: 0x9a3b2c, bozkir: 0x4a4e57, pasa: 0x7b5a3a,  gt: 0x8f1a1f, taxi: 0x3a3a3f, suv: 0x5a4632, classic: 0x7a4a2a, hatch: 0x23324d, ev: 0xb9b4a8, dolmus: 0x5b2f22, v12: 0x9a7420 };

// ctx: buildCar içindeki ölçüler ve parçalar
export function buildOpenings(ctx) {
  const { def, visual, S, paint, bodyMesh, cabMesh, bodyGeo, cabGeo, roofFlags, zOf, topY, halfW, cabTop, zF, zRr, archR, lights } = ctx;
  const I = mats(), C = def.cabin, B = def.body, L = def.L, R = def.wheelR;
  const seatM = I.seat.clone(); seatM.color.set(SEAT[def.id] ?? 0x2b2826);
  const jamb = new THREE.MeshStandardMaterial({ color: paint.color, roughness: 0.5, metalness: 0.2, side: THREE.DoubleSide });
  const O = new THREE.Vector3();
  const tOf = (z) => clamp((L / 2 - z) / L, 0, 1), cT = (z) => clamp(tOf(z), C.a, C.b);
  const yb = (t) => topY(t) - 0.04;
  // kabin yan yüzünün gövde omzuyla buluştuğu genişlik: içteki gizli yüzeyler bunun içinden kesilir
  const NCT = 40, contactT = [];
  for (let i = 0; i <= NCT; i++) {
    const t = lerp(C.a, C.b, i / NCT), wB = halfW(t) * C.wBot, h = cabTop(t) - yb(t), hw = halfW(t), hh = (topY(t) - B.bottom) / 2;
    let x = wB * 0.96;
    for (; x > wB * 0.4; x -= 0.01) {
      const k = (1 - Math.pow(Math.max(0, 1 - Math.pow(x / wB, C.n)), 1 / C.n)) / 2;
      if (yb(t) + k * h <= topY(t) - hh + hh * Math.pow(1 - Math.pow(Math.min(1, x / (hw * 0.97)), B.n * 1.3), 1 / (B.n * 1.3))) break;
    }
    contactT.push(x);
  }
  const contact = (z) => { const u = (cT(z) - C.a) / (C.b - C.a) * NCT, i = Math.min(NCT - 1, Math.floor(u)); return lerp(contactT[i], contactT[i + 1], u - i) - 0.03; };

  // ---- kesim bölgeleri ----
  const yBot = B.bottom + 0.16;
  const tDF = Math.max(C.a + 0.02, tOf(zF - archR) + 0.012);
  const tDR = def.doorR ?? C.pillar ?? C.a + (C.b - C.a) * 0.55;
  const zDF = zOf(tDF), zDR = zOf(tDR);
  const winK = (t) => lerp(0.62, 0.8, clamp((t - (C.a + C.ws * 0.85)) / (C.ws * 0.2), 0, 1));
  const regions = [];
  for (const sx of [1, -1]) {
    const zs = [(x, y, z) => zDF - z, (x, y, z) => z - zDR, (x) => sx * x - 0.05];
    regions.push({
      id: sx > 0 ? 'doorL' : 'doorR', kind: 'door', sx, zs,
      body: [...zs, (x, y) => y - yBot],
      cab: [...zs, (x, y, z) => { const t = cT(z); return yb(t) + winK(t) * (cabTop(t) - yb(t)) - y; }],
      hinge: new THREE.Vector3(sx * (halfW(tDF) - 0.02), def.id === 'v12' ? topY(tDF) - 0.12 : 0, zDF - 0.01), inward: [-sx * 0.075, 0, 0],
      whole: (c) => c.x * sx > halfW(tOf(c.z)) * 0.8 && c.z < zDF && c.z > zDR && c.y > yBot && c.y < topY(tOf(c.z)) + 0.2,
    });
  }
  const box = new THREE.Box3();
  // Kaput: farların arkasından ön cama
  if (C.a > 0.2) {
    let z1 = L / 2 - 0.3;
    for (const m of lights.head) { box.setFromObject(m); z1 = Math.min(z1, box.min.z - 0.03); }
    const z0 = zOf(C.a - 0.006);
    if (z1 - z0 > 0.45) regions.push({
      id: 'hood', kind: 'hood', z0, z1, inward: [0, -0.04, 0], hinge: new THREE.Vector3(0, topY(C.a) - 0.02, z0),
      body: [(x, y, z) => z - z0, (x, y, z) => z1 - z, (x, y, z) => 0.78 * halfW(tOf(z)) - x, (x, y, z) => 0.78 * halfW(tOf(z)) + x, (x, y, z) => y - (topY(tOf(z)) - 0.17)],
      whole: () => false,
    });
  }
  const TL = def.tail;
  if ((1 - C.b) * L > 0.55) {
    let z1 = -L / 2 + 0.14;
    for (const m of lights.tail) { box.setFromObject(m); if (box.max.z < -L / 2 + 0.4) z1 = Math.max(z1, box.max.z + 0.025); }
    const z0 = zOf(C.b + 0.008);
    regions.push({
      id: 'trunk', kind: 'trunk', z0, z1, inward: [0, -0.04, 0], hinge: new THREE.Vector3(0, topY(C.b) - 0.02, z0),
      body: [(x, y, z) => z0 - z, (x, y, z) => z - z1, (x, y, z) => 0.76 * halfW(tOf(z)) - x, (x, y, z) => 0.76 * halfW(tOf(z)) + x, (x, y, z) => y - (topY(tOf(z)) - 0.17)],
      whole: (c) => c.z < z0 && c.y > topY(tOf(c.z)) - 0.06 && c.y < topY(tOf(c.z)) + 0.35,
    });
  } else {
    const tg = C.b - C.rw * 0.95, zg = zOf(tg), z0 = zOf(C.b) + 0.03;
    const lim = TL.type === 'vert' ? TL.x - TL.w - 0.02 : 0.76 * halfW(0.96), yLow = def.plateRY - 0.1;
    const cw = (y, z) => { const t = cT(z), k = clamp((y - yb(t)) / Math.max(0.01, cabTop(t) - yb(t)), 0, 1); return Math.min(lim, 0.84 * halfW(t) * lerp(C.wBot, C.wTop, k)); };
    regions.push({
      id: 'trunk', kind: 'gate', z0: zg, z1: -L / 2, inward: [0, -0.02, 0.05], hinge: new THREE.Vector3(0, cabTop(tg) - 0.02, zg), lim, yLow,
      body: [(x, y, z) => z0 - z, (x) => lim - x, (x) => lim + x, (x, y) => y - yLow],
      cab: [(x, y, z) => zg - z, (x, y, z) => cw(y, z) - x, (x, y, z) => cw(y, z) + x],
      whole: (c) => c.z < zg && Math.abs(c.x) < 0.2 && c.y > topY(tOf(c.z)) + 0.1,
    });
  }

  // ---- kes ----
  let body = toSoup(bodyGeo), cab = toSoup(cabGeo, roofFlags);
  // kabinin altında kalan gizli yüzeyler (gövde üstü, kabin tabanı) kaldırılır: içerisi açılır
  const za = zOf(C.a + 0.015), zb = zOf(C.b - 0.015);
  body = carve(body, [(x, y, z) => za - z, (x, y, z) => z - zb, (x, y, z) => contact(z) - x, (x, y, z) => contact(z) + x, (x, y, z) => y - (topY(tOf(z)) - 0.13)])[1];
  cab = carve(cab, [(x, y, z) => contact(z) - x, (x, y, z) => contact(z) + x, (x, y, z) => { const t = cT(z); return yb(t) + 0.45 * (cabTop(t) - yb(t)) - y; }])[1];

  const add = (parent, geo, mat, pos = null) => { const m = new THREE.Mesh(geo, mat); if (pos) m.position.set(...pos); parent.add(m); return m; };
  const bx = (parent, w, h, d, mat, x, y, z, rx = 0) => { const mn = Math.min(w, h, d), m = add(parent, mn > 0.05 ? new RoundedBoxGeometry(w, h, d, 3, mn * (mat === seatM ? 0.42 : 0.22)) : new THREE.BoxGeometry(w, h, d), mat, [x, y, z]); m.rotation.x = rx; return m; };
  const cabMeshes = [], parts = [];
  const glassM = new THREE.MeshPhysicalMaterial({ color: 0x0c1216, roughness: 0.04, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false });
  const setTint = (l) => { glassM.opacity = [0.24, 0.42, 0.8][l] ?? 0.42; };
  const cabPiece = (parent, soup, off) => {
    if (!soup.length) return;
    // cam üçgenleri ayrı ve saydam: koltuklar ve torpido dışarıdan görünür
    const cam = [], op = [];
    for (let i = 0; i < soup.length; i += ST * 3) { const g0 = soup[i + 8] === 0 && soup[i + 8 + ST] === 0 && soup[i + 8 + ST * 2] === 0, d = g0 ? cam : op; for (let k = 0; k < ST * 3; k++) d.push(soup[i + k]); }
    if (cam.length) { const w = add(parent, toGeo(cam, off), glassM); w.renderOrder = 3; }
    soup = op; if (!soup.length) return;
    const flags = []; for (let i = 8; i < soup.length; i += ST) flags.push(soup[i]);
    const m = add(parent, toGeo(soup, off, true), S.glass);
    cabMeshes.push({ mesh: m, flags });
    add(parent, toGeo(soup, off), I.liner);
  };
  const strips = visual.children.filter((o) => o.userData.strip), wholes = visual.children.filter((o) => !o.userData.strip && o !== bodyMesh && o !== cabMesh);
  const cen = new THREE.Vector3();
  for (const r of regions) {
    const g = new THREE.Group(); g.position.copy(r.hinge); g.userData.flatten = false; g.userData.part = r.id;
    let bIn, cIn = [];
    [bIn, body] = carve(body, r.body);
    if (r.cab) [cIn, cab] = carve(cab, r.cab);
    add(g, toGeo(bIn, r.hinge), paint); add(g, toGeo(bIn, r.hinge), r.kind === 'door' ? I.liner : I.lid);
    cabPiece(g, cIn, r.hinge);
    const eB = rimEdges(bIn), eC = rimEdges(cIn), far = r.inward.map((v) => v * 1.4);
    add(g, rimGeo(eB, r.inward, r.hinge), jamb); add(visual, rimGeo(eB, far, O), jamb);
    if (eC.length) { add(g, rimGeo(eC, r.inward.map((v) => v * 0.45), r.hinge), I.trim); add(visual, rimGeo(eC, r.inward.map((v) => v * 0.6), O), I.trim); }
    add(visual, seamGeo([...eB, ...eC]), I.seam);
    // yüzeye yapışık şeritler (dama deseni, krom çizgi, stop) kesim çizgisinden bölünür
    for (const s of strips) {
      const dir = s.userData.strip;
      if (r.kind === 'door' ? dir !== (r.sx > 0 ? 'left' : 'right') : r.kind === 'hood' ? dir !== 'front' : dir !== 'rear') continue;
      const [sIn, sOut] = carve(toSoup(s.geometry), r.body);
      if (!sIn.length) continue;
      add(g, toGeo(sIn, r.hinge), s.material);
      s.geometry.dispose(); s.geometry = toGeo(sOut, O);
    }
    for (const o of wholes) {
      if (o.parent !== visual || !o.isMesh) continue;
      box.setFromObject(o).getCenter(cen);
      if (r.whole(cen)) { g.add(o); o.position.sub(r.hinge); }
    }
    visual.add(g);
    parts.push({ id: r.id, kind: r.kind, sx: r.sx, group: g, t: 0, target: 0, r });
  }
  bodyMesh.geometry = toGeo(body, O);
  add(visual, toGeo(body, O), I.liner);
  visual.remove(cabMesh);
  cabPiece(visual, cab, O);
  bodyGeo.dispose();

  // ---- kapı iç döşemesi ----
  for (const p of parts) if (p.kind === 'door') {
    const h = p.r.hinge, sx = p.sx, len = zDF - zDR - 0.05, zc = (zDF + zDR) / 2, yT = Math.min(topY(tDF), topY(tDR)) - 0.07, hh = yT - yBot - 0.02, yc = yBot + 0.01 + hh / 2;
    const xAt = (z) => halfW(tOf(z)), ang = Math.atan2(xAt(zDF) - xAt(zDR), zDF - zDR);
    const pan = new THREE.Group(); pan.position.set(sx * (xAt(zc) - 0.13) - h.x, yc - h.y, zc - h.z); pan.rotation.y = sx * ang; p.group.add(pan);
    bx(pan, 0.05, hh, len, I.trim, 0, 0, 0);
    bx(pan, 0.02, hh * 0.42, len * 0.8, seatM, -sx * 0.03, hh * 0.06, 0);
    bx(pan, 0.07, 0.035, len * 0.46, I.dash, -sx * 0.05, hh * 0.02, -len * 0.08); // kolçak
    bx(pan, 0.02, 0.025, 0.12, I.metal, -sx * 0.045, hh * 0.32, len * 0.24); // iç kol
    const spk = add(pan, new THREE.CylinderGeometry(0.075, 0.075, 0.02, 20), I.hose, [-sx * 0.035, -hh * 0.27, len * 0.27]); spk.rotation.z = Math.PI / 2;
    const ring = add(pan, new THREE.TorusGeometry(0.076, 0.006, 6, 24), I.metal, [-sx * 0.046, -hh * 0.27, len * 0.27]); ring.rotation.y = Math.PI / 2;
  }
  // ---- iç mekân ----
  const fl = B.bottom + 0.1, inW = (z) => contact(z) * 2;
  const eyeZ = zOf(C.a + C.ws) - 0.42, sX = Math.min(0.42, contact(eyeZ) * 0.56), seatW = Math.min(0.52, contact(eyeZ) * 0.8);
  const seatY = fl + (C.roof > 1.7 ? 0.36 : C.roof > 1.35 ? 0.24 : 0.14);
  const seat = (w, x, z, k = 1) => {
    const bh = Math.min(0.62, (C.roof - 0.3 - seatY)) * k;
    bx(visual, w, seatY - fl - 0.02, 0.42, I.dash, x, (fl + seatY) / 2 - 0.02, z + 0.18);
    bx(visual, w, 0.13, 0.5, seatM, x, seatY + 0.04, z + 0.2, -0.07);
    bx(visual, w * 0.96, bh, 0.12, seatM, x, seatY + 0.08 + bh / 2, z - 0.1, -0.2);
    for (const s of w > 0.8 ? [-1, 1] : [0]) {
      if (w <= 0.8) for (const q of [-1, 1]) { bx(visual, 0.07, 0.1, 0.46, I.trim, x + q * w * 0.46, seatY + 0.09, z + 0.2, -0.07); bx(visual, 0.07, bh * 0.75, 0.15, I.trim, x + q * w * 0.45, seatY + 0.08 + bh * 0.45, z - 0.07, -0.2); }
      if (seatY + bh + 0.2 < C.roof - 0.05) bx(visual, Math.min(0.27, w * 0.6), 0.15, 0.09, seatM, x + s * w * 0.27, seatY + bh + 0.13, z - 0.1 - bh * 0.2, -0.2);
    }
  };
  bx(visual, inW(eyeZ) * 1.12, 0.03, za - zb - 0.1, I.carpet, 0, fl + 0.03, (za + zb) / 2);
  seat(seatW, sX, eyeZ - 0.02); seat(seatW, -sX, eyeZ - 0.02);
  const zEnd = Math.max(zb + 0.35, zRr + archR + 0.12);
  if (C.pillar || def.id === 'hatch' || def.id === 'ev') for (let z = eyeZ - 0.86; z > zEnd - 0.05; z -= 0.88) seat(contact(z) * 1.7, 0, z, 0.9);
  // torpido, gösterge, direksiyon (sol)
  {
    const z = zOf(tDF) - 0.02, y = topY(tDF) - 0.13, w = inW(z) * 0.98;
    bx(visual, w, 0.2, 0.38, I.dash, 0, y, z - 0.1); bx(visual, w * 0.96, 0.03, 0.02, I.metal, 0, y - 0.02, z - 0.295);
    bx(visual, 0.3, 0.09, 0.12, I.dash, sX, y + 0.11, z - 0.2);
    bx(visual, 0.22, 0.05, 0.01, I.screen, sX, y + 0.115, z - 0.265);
    bx(visual, 0.22, 0.13, 0.015, I.screen, 0, y + 0.07, z - 0.3, 0.2);
    const wh = new THREE.Group(); wh.position.set(sX, Math.min(y + 0.08, seatY + 0.42), Math.max(eyeZ + 0.42, z - 0.48)); wh.rotation.x = 0.4;
    add(wh, new THREE.TorusGeometry(0.165, 0.017, 8, 32), I.hose); add(wh, new THREE.SphereGeometry(0.05, 12, 8), I.dash).scale.z = 0.5;
    for (const a of [0, Math.PI, -Math.PI / 2]) { const s = bx(wh, 0.13, 0.026, 0.014, I.metal, Math.cos(a) * 0.09, Math.sin(a) * 0.09, 0); s.rotation.z = a; }
    visual.add(wh);
    const cl = z - 0.3 - (eyeZ - 0.1); // orta konsol ve vites
    bx(visual, 0.17, 0.2, cl, I.dash, 0, fl + 0.14, eyeZ - 0.1 + cl / 2);
    const st = add(visual, new THREE.CylinderGeometry(0.01, 0.012, 0.12, 8), I.metal, [0, fl + 0.29, eyeZ + 0.36]); st.rotation.x = -0.2;
    add(visual, new THREE.SphereGeometry(0.028, 12, 8), I.metal, [0, fl + 0.36, eyeZ + 0.35]);
  }
  // ön bölme duvarı
  const wall = (z) => { const t = tOf(z), h = topY(t) - 0.09 - fl; bx(visual, halfW(t) * 1.6, h, 0.03, I.trim, 0, fl + h / 2, z); };
  wall(zOf(C.a - 0.012));
  const hood = regions.find((r) => r.kind === 'hood');
  if (hood) {
    const len = hood.z1 - hood.z0, zc = hood.z0 + len * 0.42, el = Math.min(0.66, len * 0.62), ef = zc + el / 2;
    const top = Math.min(topY(tOf(ef)), topY(tOf(zc))) - 0.075, bot = B.bottom + 0.12, w = Math.min(0.62, def.Wd - def.wheelW * 2 - 0.75);
    if (def.id === 'ev') { // elektriklide motor yok: ön bagaj
      const y = Math.max(bot + 0.05, top - 0.3);
      bx(visual, w + 0.2, 0.03, len * 0.8, I.carpet, 0, y, hood.z0 + len * 0.45);
      for (const s of [-1, 1]) bx(visual, 0.03, 0.24, len * 0.8, I.trim, s * (w / 2 + 0.1), y + 0.12, hood.z0 + len * 0.45);
      bx(visual, w + 0.2, 0.2, 0.03, I.trim, 0, y + 0.1, hood.z0 + len * 0.86);
      bx(visual, 0.3, 0.12, 0.2, I.red, 0.1, y + 0.08, zc); bx(visual, 0.1, 0.004, 0.03, I.white, 0.1, y + 0.142, zc); bx(visual, 0.03, 0.004, 0.1, I.white, 0.1, y + 0.142, zc);
    } else {
      const cover = new THREE.MeshStandardMaterial({ color: def.id === 'classic' ? 0x2f5f8a : def.caliper === 0x333333 || def.caliper === 0x444444 ? 0xa3161c : def.caliper, roughness: 0.4, metalness: 0.4 });
      bx(visual, w, top - bot - 0.08, el, I.block, 0, (top - 0.08 + bot) / 2, zc);
      const v = ['quad'].includes(def.exhaust);
      for (const s of v ? [-1, 1] : [0]) {
        const cw = v ? w * 0.3 : w * 0.46, x = s * w * 0.3;
        bx(visual, cw, 0.08, el * 0.92, cover, x, top - 0.05, zc);
        const n = def.id === 'v12' ? 6 : 4;
        for (let i = 0; i < n; i++) bx(visual, cw * 0.9, 0.014, 0.022, I.metal, x, top - 0.006, zc + (i / (n - 1) - 0.5) * el * 0.76);
      }
      const ix = v ? [0] : [w * 0.36];
      for (const x of ix) for (let i = 0; i < 4; i++) { const c = add(visual, new THREE.CylinderGeometry(0.022, 0.022, v ? w * 0.32 : 0.2, 10), I.metal, [x, top - 0.05, zc + (i / 3 - 0.5) * el * 0.66]); c.rotation.z = Math.PI / 2; }
      const sideX = w / 2 + 0.11, zs = hood.z0 + 0.2;
      bx(visual, 0.17, 0.16, 0.22, I.hose, sideX, top - 0.13, zs); bx(visual, 0.03, 0.02, 0.03, I.red, sideX - 0.05, top - 0.045, zs - 0.06); bx(visual, 0.03, 0.02, 0.03, I.metal, sideX + 0.05, top - 0.045, zs - 0.06); // akü
      bx(visual, 0.14, 0.14, 0.18, I.white, -sideX, top - 0.13, zs); add(visual, new THREE.CylinderGeometry(0.03, 0.03, 0.025, 12), I.hose, [-sideX, top - 0.05, zs]); // su deposu
      const pul = add(visual, new THREE.CylinderGeometry(0.075, 0.075, 0.05, 20), I.metal, [0, top - 0.17, ef + 0.03]); pul.rotation.x = Math.PI / 2;
    }
  }
  const tr = regions.find((r) => r.id === 'trunk');
  {
    const gate = tr.kind === 'gate', z0 = gate ? zRr + archR + 0.05 : tr.z0, z1 = -L / 2 + 0.1, y = gate ? tr.yLow + 0.01 : Math.max(B.bottom + 0.14, topY(tOf((tr.z0 + tr.z1) / 2)) - 0.36);
    if (!gate) wall(tr.z0 + 0.03);
    const d = z0 - z1, zc = (z0 + z1) / 2, w = halfW(0.95) * 1.5;
    bx(visual, w, 0.03, d, I.carpet, 0, y, zc);
    const kz = gate ? -L / 2 + 0.34 : (tr.z0 + tr.z1) / 2;
    bx(visual, 0.26, 0.13, 0.17, I.red, -0.25, y + 0.08, kz); bx(visual, 0.09, 0.004, 0.028, I.white, -0.25, y + 0.147, kz); bx(visual, 0.028, 0.004, 0.09, I.white, -0.25, y + 0.147, kz); // ilk yardım çantası
    const f = add(visual, new THREE.CylinderGeometry(0.045, 0.045, 0.24, 14), I.red, [0.22, y + 0.06, kz]); f.rotation.z = Math.PI / 2;
  }

  // ---- hareket ----
  const pose = (p) => {
    const e = p.t * p.t * (3 - 2 * p.t), g = p.group;
    if (p.kind === 'door') { if (def.id === 'v12') { g.rotation.set(e * 1.0, 0, 0); g.rotation.z = -p.sx * e * 0.12; } else g.rotation.y = -p.sx * e * 1.12; }
    else if (p.kind === 'hood') g.rotation.x = -e * 0.95;
    else if (p.kind === 'trunk') g.rotation.x = e * 1.0;
    else g.rotation.x = e * 1.25;
  };
  return {
    parts, cabMeshes, jamb, setTint,
    toggle(id, on) { const p = parts.find((q) => q.id === id); if (!p) return null; p.target = (on ?? !p.target) ? 1 : 0; return !!p.target; },
    isOpen: (id) => !!parts.find((q) => q.id === id)?.target,
    has: (id) => parts.some((q) => q.id === id),
    // kapanan parçaların kimliklerini döndürür (kapanma sesi için)
    update(dt) {
      const shut = [];
      for (const p of parts) if (p.t !== p.target) {
        const s = dt * (p.target ? 1.5 : 2.1);
        p.t = p.target ? Math.min(1, p.t + s) : Math.max(0, p.t - s); pose(p);
        if (p.t === 0) shut.push(p.id);
      }
      return shut;
    },
  };
}
