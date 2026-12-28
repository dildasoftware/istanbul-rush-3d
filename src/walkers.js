// Sahil yürüyüşçüleri: promenatta iki yönde yürüyen insanlar (kışlık montlar, yağmurda şemsiye).
// Oyuncunun çevresinde dolaşan sabit sayıda yaya; uzaklaşan yaya görüş dışında yeniden doğar.
// İki adım pozu dönüşümlü çizilir (4 örnekli çizim çağrısı); araç yaklaşınca kenara kaçarlar.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as M from './map.js';

const COATS = [0x1f2a44, 0x3b3f45, 0x8a6a4a, 0x6b1f2a, 0x22262b, 0x4b5530, 0x5c4a6e, 0x9a9a96, 0x2f4f5f, 0x7a3b1d];
const UMB = [0x1b1b1b, 0x1d3557, 0x8d1b1b, 0x2a5934, 0x4a4a4a, 0x6b2d5c];

function box(w, h, d, x, y, z, rx = 0, pivotY = null) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (pivotY != null) { g.translate(0, -h / 2, 0); g.rotateX(rx); g.translate(x, pivotY, z); }
  else g.translate(x, y, z);
  return g;
}
function colorize(g, hex) {
  const c = hex.isColor ? hex : new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
// Yürüyüş döngüsü: PH fazda ayrı geometri (diz ve dirsek kırılır, gövde yuvarlatılmış, boyun, burun, ayak bileği)
const PH = 6;
const limbG = (a, b, r0, r1, seg = 7) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B), g = new THREE.CapsuleGeometry(1, 1, 2, seg);
  // kapsülü konik uzuv yap: üst yarıçap r0, alt yarıçap r1
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), t = Math.min(1, Math.max(0, y + 0.5)), r = r1 + (r0 - r1) * t; p.setXYZ(i, p.getX(i) * r, y > 0.5 ? L / 2 + (y - 0.5) * r0 : y < -0.5 ? -L / 2 + (y + 0.5) * r1 : y * L, p.getZ(i) * r); }
  g.computeVertexNormals(); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), A.clone().sub(B).normalize())); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); return g;
};
const lathe = (pts, sz, y = 0) => { const g = new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), 12); g.scale(1, 1, sz); g.translate(0, y, 0); g.computeVertexNormals(); return g; };
function poseGeos(ph, woman) {
  const a = ph / PH * Math.PI * 2, fixed = [], coat = [];
  const ID = (k) => new THREE.Color(k / 8, woman ? 1 : 0, 0), skin = ID(1), pant = ID(0); // renk yerine parça kodu: tonu gölgelendirici seçer
  for (const s of [-1, 1]) {
    const q = a + (s > 0 ? Math.PI : 0), th = Math.sin(q) * 0.46, kn = Math.max(0, Math.cos(q)) * 0.85 + 0.06; // kalça ve diz açısı
    const hip = [s * 0.085, 0.9, 0], knee = [s * 0.085, 0.9 - Math.cos(th) * 0.43, Math.sin(th) * 0.43], an = [s * 0.085, knee[1] - Math.cos(th - kn) * 0.41, knee[2] + Math.sin(th - kn) * 0.41];
    fixed.push(colorize(limbG(hip, knee, 0.088, 0.062), pant), colorize(limbG(knee, an, 0.06, 0.042), pant));
    const sh = new THREE.SphereGeometry(1, 8, 6); sh.scale(0.05, 0.045, 0.125); sh.rotateX(Math.max(0, kn - 0.2) * 0.6); sh.translate(an[0], Math.max(0.045, an[1] - 0.03), an[2] + 0.055); fixed.push(colorize(sh, ID(2)));
    const ar = -Math.sin(q) * 0.4, sho = [s * 0.172, 1.405, 0], el = [s * 0.232, 1.405 - Math.cos(ar) * 0.28, Math.sin(ar) * 0.28], ha = [s * 0.222, el[1] - Math.cos(ar + 0.42) * 0.25, el[2] + Math.sin(ar + 0.42) * 0.25];
    coat.push(limbG(sho, el, 0.066, 0.052, 9), limbG(el, ha, 0.052, 0.04, 9));
    fixed.push(colorize(new THREE.SphereGeometry(0.042, 7, 6).translate(ha[0], ha[1] - 0.03, ha[2] + 0.01), skin));
  }
  // gövde / mont
  coat.push(woman ? lathe([[0.001, 0.72], [0.2, 0.72], [0.185, 0.9], [0.15, 1.12], [0.175, 1.3], [0.17, 1.42], [0.075, 1.5], [0.001, 1.5]], 0.68) : lathe([[0.001, 0.82], [0.175, 0.82], [0.18, 0.95], [0.178, 1.15], [0.2, 1.33], [0.185, 1.43], [0.08, 1.51], [0.001, 1.51]], 0.64));
  fixed.push(colorize(new THREE.CylinderGeometry(0.052, 0.06, 0.12, 8).translate(0, 1.53, 0), skin));
  const head = new THREE.SphereGeometry(0.1, 12, 10); head.scale(0.88, 1.16, 1); head.translate(0, 1.66, 0.012); fixed.push(colorize(head, skin));
  fixed.push(colorize(new THREE.ConeGeometry(0.018, 0.045, 5).rotateX(Math.PI / 2).translate(0, 1.655, 0.118), skin));
  const hair = new THREE.SphereGeometry(0.108, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56); hair.scale(0.92, 1.12, 1.02); hair.rotateX(-0.42); hair.translate(0, 1.675, -0.004); fixed.push(colorize(hair, ID(3)));
  if (woman) { const b = new THREE.SphereGeometry(0.1, 10, 8); b.scale(0.86, 1.5, 0.55); b.translate(0, 1.56, -0.075); fixed.push(colorize(b, ID(3))); const bag = new THREE.BoxGeometry(0.09, 0.2, 0.26, 1, 1, 1); bag.translate(0.29, 0.98, 0); fixed.push(colorize(bag, ID(4))); }
  else fixed.push(colorize(new THREE.TorusGeometry(0.072, 0.03, 6, 12).rotateX(Math.PI / 2).translate(0, 1.5, 0), ID(5))); // atkı
  const flat = (l) => mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)));
  for (const g of [...fixed, ...coat]) g.deleteAttribute('uv');
  return [flat(fixed), flat(coat)];
}
// Şehir kaldırımlarında yürüyenler için yol boyu konum
function roadFrame(w) {
  const p = M.pointAt(w.road, w.s), o = w.sd * (w.road.w / 2 + w.off);
  return { x: p.x + p.nx * o, z: p.z + p.nz * o, tx: p.nz, tz: -p.nx };
}

// Giysi, yüz ve saç ayrıntısı dokusuz, gövde uzayında hesaplanır: göz, kaş, ağız, sakal, kot dikişi, fermuar, cep, dikişli mont
function personMat(coat) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: !coat, roughness: coat ? 0.85 : 0.75 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vBP; varying vec3 vSd;\n' + sh.vertexShader.replace('#include <color_vertex>', coat ? '#include <color_vertex>\n vBP = position; vSd = instanceColor;' : 'vColor.rgb = color; vBP = position; vSd = instanceColor;');
    sh.fragmentShader = `varying vec3 vBP; varying vec3 vSd;
      float pn(vec3 p){ return fract(sin(dot(floor(p), vec3(12.99, 78.23, 37.72))) * 43758.55); }
      float ell(vec2 p, vec2 c, vec2 r){ p = (p - c) / r; return smoothstep(1.25, 0.75, length(p)); }\n` + sh.fragmentShader.replace('#include <color_fragment>', coat ? `#include <color_fragment>
        { vec3 p = vBP; float k = fract(dot(vSd, vec3(37.1, 91.7, 53.3))), fr = step(0.0, p.z), body = step(abs(p.x), 0.165); vec3 c = diffuseColor.rgb;
          if (k < 0.4) { float q = abs(sin(p.y * 42.0)); c *= 0.62 + 0.42 * sqrt(q); }                                   // dikişli mont
          else if (k < 0.7) { c *= 0.9 + 0.2 * pn(p * 260.0); c *= 1.0 - 0.22 * smoothstep(0.93, 1.0, sin(p.y * 260.0)); } // örgü ve yün
          else c *= 0.92 + 0.12 * sin(p.y * 31.0 + sin(p.x * 23.0) * 2.0);                                                 // kumaş kıvrımı
          float zp = smoothstep(0.009, 0.004, abs(p.x)) * fr * body; c = mix(c, k < 0.5 ? vec3(0.35) : c * 0.35, zp);
          float bt = k > 0.5 ? smoothstep(0.013, 0.009, length(vec2(p.x - 0.03, mod(p.y, 0.11) - 0.055))) * fr * step(p.y, 1.42) * body : 0.0; c = mix(c, vec3(0.03), bt);
          float pk = smoothstep(0.006, 0.003, abs(p.y - 1.0 - (abs(p.x) - 0.1) * 0.7)) * step(0.06, abs(p.x)) * step(abs(p.x), 0.14) * fr; c *= 1.0 - 0.55 * pk;
          c *= mix(0.72, 1.0, smoothstep(0.72, 0.9, p.y)) * (1.0 - 0.3 * smoothstep(1.435, 1.47, p.y)); diffuseColor.rgb = c; }` : `
        { vec3 p = vBP, s = vSd; float id = floor(vColor.r * 8.0 + 0.5), wo = vColor.g; vec3 c;
          vec3 hair = s.y < 0.45 ? vec3(0.018, 0.012, 0.010) : s.y < 0.75 ? vec3(0.07, 0.035, 0.018) : s.y < 0.88 ? vec3(0.22, 0.12, 0.05) : vec3(0.36, 0.35, 0.34);
          if (id < 0.5) { c = s.z < 0.4 ? vec3(0.045, 0.075, 0.15) : s.z < 0.7 ? vec3(0.022, 0.023, 0.028) : s.z < 0.85 ? vec3(0.24, 0.18, 0.115) : vec3(0.10, 0.105, 0.115); c *= 0.8 + 0.35 * pn(p * 180.0) * step(s.z, 0.4) + 0.12 * sin(p.y * 38.0 + p.x * 20.0); }
          else if (id < 1.5) { c = mix(vec3(0.62, 0.37, 0.25), vec3(0.26, 0.135, 0.075), s.x * s.x);
            if (p.y > 1.56 && p.z > 0.035) { float ax = abs(p.x); vec2 e = vec2(ax, p.y);
              c = mix(c, c * vec3(1.12, 0.78, 0.74), ell(e, vec2(0.047, 1.632), vec2(0.022, 0.018)) * 0.6);
              c = mix(c, c * 0.62, ell(e, vec2(0.034, 1.676), vec2(0.022, 0.014)) * 0.7); c = mix(c, vec3(0.75), ell(e, vec2(0.034, 1.674), vec2(0.0135, 0.0065))); c = mix(c, vec3(0.03, 0.018, 0.012), ell(e, vec2(0.034, 1.674), vec2(0.0062, 0.0066)));
              c = mix(c, hair, ell(e, vec2(0.036, 1.694 ), vec2(0.021, 0.0045)) * 0.85); c = mix(c, vec3(0.36, 0.10, 0.085), ell(p.xy, vec2(0.0, 1.598), vec2(0.026, 0.0065)) * (wo > 0.5 ? 0.95 : 0.6));
              if (wo < 0.5 && s.z > 0.5) c = mix(c, hair * 1.3, 0.75 * smoothstep(1.628, 1.605, p.y - ax * 0.25) * (1.0 - ell(p.xy, vec2(0.0, 1.598), vec2(0.026, 0.0065)))); } }
          else if (id < 2.5) { c = s.x < 0.35 ? vec3(0.55) : s.x < 0.7 ? vec3(0.02) : vec3(0.13, 0.065, 0.03); if (p.y < 0.022) c = s.x < 0.35 ? vec3(0.7) : vec3(0.015); }
          else if (id < 3.5) c = hair * (0.7 + 0.6 * pn(vec3(atan(p.x, p.z) * 26.0, 0.0, 0.0)));
          else if (id < 4.5) c = s.x < 0.4 ? vec3(0.16, 0.06, 0.03) : s.x < 0.7 ? vec3(0.02) : vec3(0.42, 0.33, 0.22);
          else { c = s.y < 0.4 ? vec3(0.26, 0.03, 0.03) : s.y < 0.7 ? vec3(0.06, 0.08, 0.14) : vec3(0.4, 0.37, 0.32); c *= 0.75 + 0.4 * step(0.5, fract(atan(p.x, p.z) * 5.0)); }
          diffuseColor.rgb = c; }`);
  };
  m.customProgramCacheKey = () => 'person' + coat; return m;
}

export function createWalkers(scene, world, quality) {
  const W = { list: [] };
  // ilk NS kişi sahilde, kalanı şehir kaldırımlarında
  const NS = quality === 'low' ? 20 : quality === 'high' ? 56 : 40, N = NS + (quality === 'low' ? 14 : quality === 'high' ? 60 : 40);
  if (!M.promenade.length) { W.update = () => {}; return W; }
  const fixedMat = personMat(false), coatMat = personMat(true);
  const meshes = [];
  for (let ph = 0; ph < PH * 2; ph++) { // önce erkek, sonra kadın pozları
    const [fg, cg] = poseGeos(ph % PH, ph >= PH);
    const mf = new THREE.InstancedMesh(fg, fixedMat, N), mc = new THREE.InstancedMesh(cg, coatMat, N);
    for (const m of [mf, mc]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = quality === 'high'; scene.add(m); }
    meshes.push([mf, mc]);
  }
  const ug = mergeGeometries([
    new THREE.ConeGeometry(0.55, 0.28, 10, 1, true).translate(0, 2.12, 0).toNonIndexed(),
    new THREE.CylinderGeometry(0.012, 0.012, 0.75, 4).translate(0.04, 1.75, 0.05).toNonIndexed(),
  ]);
  const umb = new THREE.InstancedMesh(ug, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide }), N);
  umb.frustumCulled = false; umb.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(umb);
  const col = new THREE.Color();
  for (let i = 0; i < N; i++) {
    col.setHex(COATS[i % COATS.length]).offsetHSL(0, 0, (Math.random() - 0.5) * 0.08);
    for (const p of meshes) { p[1].setColorAt(i, col); p[0].setColorAt(i, col); }
    const wc = col.clone();
    umb.setColorAt(i, col.setHex(UMB[i % UMB.length]));
    W.list.push({ side: 1, z: 0, dir: 1, u: 3, sp: 1.2, ph: Math.random(), sc: 0.92 + Math.random() * 0.14, iv: null, seed: new THREE.Color(Math.random(), Math.random(), Math.random()), alive: false, scare: 0, du: 0, col: wc, ucol: new THREE.Color(UMB[i % UMB.length]) });
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), vp = new THREE.Vector3(), vs = new THREE.Vector3();
  const near = (focus) => M.promenade.filter((iv) => {
    const zc = Math.max(iv.z0, Math.min(iv.z1, focus.z));
    if (Math.abs(zc - focus.z) > 140) return false;
    const fr = M.shoreFrame(iv.side, zc, 3);
    return Math.abs(fr.x - focus.x) < 200;
  });
  const walkRoads = M.roads.filter((r) => r.kind !== 'bridge' && r.len > 60);
  const free = (x, z) => { const ix = M.toCell(x), iz = M.toCell(z); return M.inGrid(ix, iz) && !M.grid.solid[iz * M.N + ix] && !M.grid.cover[iz * M.N + ix]; };
  let roadCache = [];
  const spawnRoad = (w, focus, first) => {
    w.alive = false;
    for (let k = 0; k < 24 && roadCache.length; k++) {
      const c = roadCache[Math.floor(Math.random() * roadCache.length)];
      w.road = c.r; w.sd = Math.random() < 0.5 ? 1 : -1; w.off = 1.7 + Math.random() * 1.5;
      w.s = c.s + (Math.random() - 0.5) * 16; if (w.s < 1 || w.s > c.r.len - 1) continue;
      const f = roadFrame(w), d = Math.hypot(f.x - focus.x, f.z - focus.z);
      if (d > 120 || (!first && d < 45) || !free(f.x, f.z)) continue;
      w.dir = Math.random() < 0.5 ? 1 : -1; w.sp = 1.0 + Math.random() * 0.6; w.alive = true; w.scare = 0; w.wait = 0; return true;
    }
    return false;
  };
  const spawn = (w, focus, ivs, first) => {
    w.alive = false;
    for (let k = 0; k < 10; k++) {
      const iv = ivs[Math.floor(Math.random() * ivs.length)];
      // yoğunluk sınırı: her ~9 m'ye en fazla bir yaya (kuyruk gibi dizilmesinler)
      let cnt = 0; for (const o of W.list) if (o.alive && o.iv === iv) cnt++;
      if (cnt >= Math.max(1, Math.floor((iv.z1 - iv.z0) / 9))) continue;
      const off = first ? (Math.random() - 0.5) * 240 : (Math.random() < 0.5 ? -1 : 1) * (55 + Math.random() * 75);
      const z = focus.z + off;
      if (z < iv.z0 || z > iv.z1) continue;
      w.iv = iv; w.side = iv.side; w.z = z; w.dir = Math.random() < 0.5 ? 1 : -1;
      w.jit = (Math.random() - 0.5) * 0.7;
      w.u = (w.dir > 0 ? 2.9 : 3.7) + w.jit; w.u0 = w.u; w.sp = 1.0 + Math.random() * 0.6; w.alive = true; w.scare = 0;
      return true;
    }
    return false;
  };
  const put = (w, i, x, z, hx, hz, rain) => {
    // yumuşak dönüş
    const h = Math.atan2(hx, hz); w.yaw = w.yaw == null ? h : w.yaw + Math.atan2(Math.sin(h - w.yaw), Math.cos(h - w.yaw)) * 0.12;
    q.setFromAxisAngle(up, w.yaw);
    const c = w.ph - Math.floor(w.ph);
    vp.set(x, Math.abs(Math.sin(c * Math.PI * 2)) * -0.028 + 0.01, z); vs.setScalar(w.sc); m4.compose(vp, q, vs);
    const k = Math.floor(c * PH) % PH + (i % 5 < 2 ? PH : 0);
    // yalnızca görünen kişiler çizilir: her poz kendi sayacıyla dolar
    const n = cnt[k]++; meshes[k][0].setMatrixAt(n, m4); meshes[k][1].setMatrixAt(n, m4); meshes[k][1].setColorAt(n, w.col); meshes[k][0].setColorAt(n, w.seed);
    if (rain && i % 4 !== 3) { umb.setMatrixAt(nU, m4); umb.setColorAt(nU++, w.ucol); }
  };
  const cnt = new Int32Array(PH * 2); let nU = 0;
  let ivCache = [], ivT = 0, first = true;
  W.update = (dt, focus, car) => {
    if (!focus) return;
    ivT -= dt;
    cnt.fill(0); nU = 0;
    if (ivT <= 0) {
      ivCache = near(focus); ivT = 0.6; roadCache = [];
      for (const r of walkRoads) for (let s = 8; s < r.len; s += 16) { const p = M.pointAt(r, s); if (Math.hypot(p.x - focus.x, p.z - focus.z) < 112) roadCache.push({ r, s }); }
    }
    const wx = world.weather, night = world.nightAmt || 0;
    const rate = (wx === 'rain' || wx === 'snow' || wx === 'storm' ? 0.6 : 1) * (1 - night * 0.5), nA = Math.round(NS * rate), nB = NS + Math.round((N - NS) * rate);
    const rain = wx === 'rain' || wx === 'storm';
    for (let i = 0; i < N; i++) {
      const w = W.list[i];
      const city = i >= NS;
      if (city) {
        if (i >= nB || !roadCache.length) w.alive = false;
        else if (!w.alive || Math.hypot(w.px - focus.x, w.pz - focus.z) > 135) spawnRoad(w, focus, first);
      } else if (i >= nA || !ivCache.length) { w.alive = false; }
      else if (!w.alive || Math.abs(w.z - focus.z) > 150 || !ivCache.includes(w.iv)) spawn(w, focus, ivCache, first);
      if (!w.alive) continue;
      if (city) {
        let f = roadFrame(w);
        const dc = car ? Math.hypot(f.x - car.x, f.z - car.z) : 99;
        if (car && car.speed > 2 && dc < 7) w.scare = 1; // araç kaldırıma yaklaşınca duvar dibine kaçar
        if (w.scare > 0) { w.scare -= dt; w.off = Math.min(3.8, w.off + dt * 4); }
        const ns = w.s + w.dir * w.sp * (w.scare > 0 ? 2.2 : 1) * dt, os = w.s; w.s = ns;
        const g = ns > 1 && ns < w.road.len - 1 ? roadFrame(w) : null;
        if (!g || !free(g.x, g.z)) { w.s = os; w.dir = -w.dir; if ((w.turn = (w.turn || 0) + 1) > 6) { w.alive = false; w.turn = 0; } } else { f = g; w.turn = 0; }
        w.ph += dt * w.sp * 0.95 * (w.scare > 0 ? 2 : 1);
        w.px = f.x; w.pz = f.z;
        put(w, i, f.x, f.z, f.tx * w.dir, f.tz * w.dir, rain);
        continue;
      }
      // arabadan kaç
      let fr = M.shoreFrame(w.side, w.z, w.u);
      if (car && car.speed > 1.5) {
        // aracın önümüzdeki ~1,3 sn'lik yoluna yakın mıyız? (hızlı gelen araca da zamanında kaçsınlar)
        const rx = fr.x - car.x, rz = fr.z - car.z, v2 = car.vx * car.vx + car.vz * car.vz;
        const tc = Math.max(0, Math.min(1.3, (rx * car.vx + rz * car.vz) / Math.max(v2, 1e-3)));
        const cx = car.x + car.vx * tc, cz = car.z + car.vz * tc;
        const ox = fr.x - cx, oz = fr.z - cz, d = Math.hypot(ox, oz);
        if (d < 3.2 || Math.hypot(rx, rz) < 6) {
          w.scare = 1.2;
          // kıyıya dik eksende aracın yolundan uzaklaş (u: kıyıdan içeri mesafe; n suya bakar)
          const side = -(ox * fr.nx + oz * fr.nz); // + ise yaya aracın yolunun kara tarafında
          w.du = Math.abs(side) > 0.2 ? Math.sign(side) : (w.u > 4.3 ? -1 : 1);
        }
      }
      if (w.scare > 0) {
        w.scare -= dt;
        w.u = Math.max(1.0, Math.min(7.6, w.u + w.du * 6 * dt));
      } else {
        w.u += (w.u0 - w.u) * Math.min(1, dt * 0.8);
        w.z += w.dir * w.sp * dt * fr.tz;
        if (w.z < w.iv.z0 || w.z > w.iv.z1) { w.dir = -w.dir; w.u0 = (w.dir > 0 ? 2.9 : 3.7) + (w.jit || 0); w.z = Math.max(w.iv.z0, Math.min(w.iv.z1, w.z)); }
        w.ph += dt * w.sp * 0.95;
      }
      fr = M.shoreFrame(w.side, w.z, w.u);
      const hx = fr.tx * w.dir, hz = fr.tz * w.dir;
      if (w.scare > 0) w.ph += dt * 2.4;
      put(w, i, fr.x, fr.z, hx, hz, rain);
    }
    first = false;
    meshes.forEach((p, k) => { for (const m of p) { m.count = cnt[k]; m.visible = cnt[k] > 0; m.instanceMatrix.needsUpdate = true; } p[1].instanceColor.needsUpdate = true; p[0].instanceColor.needsUpdate = true; });
    umb.count = nU; umb.visible = nU > 0; umb.instanceMatrix.needsUpdate = true; umb.instanceColor.needsUpdate = true;
  };
  return W;
}
