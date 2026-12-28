// T1 tramvayı (Kabataş – Bağcılar hattının Divanyolu bölümü): rayları, katener telleri, durak sundurmaları
// ve duraklarda bekleyip kavşakta ışığa uyan, önündeki araca karşı fren yapıp zil çalan 3 modüllü tramvay.
import * as THREE from 'three';
import * as M from './map.js';
import { mtx } from './geom.js';
import { VC, person, bench } from './istanbul.js';
import { mulberry32, clamp } from './util.js';

const MOD_L = 10.6, GAP = 0.45, HALF = 1.5 * MOD_L + GAP + 0.75; // ~16.6 m
const W = 2.65, FLOOR = 0.32, H = 3.05;
const GAUGE = 1.435;

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// Modül yan yüzü: beyaz gövde, koyu cam bandı, kapılar, kırmızı şerit, T1 rozeti. (u: boy, v: yükseklik)
function sideTextures() {
  const S = 1024, Hh = 300;
  const [c, g] = canvas(S, Hh), [e, ge] = canvas(S, Hh);
  const px = (m) => (m / MOD_L) * S, py = (m) => Hh - (m / H) * Hh;
  const grd = g.createLinearGradient(0, 0, 0, Hh); grd.addColorStop(0, '#fbfbfa'); grd.addColorStop(0.75, '#eceeed'); grd.addColorStop(1, '#d9dcdb');
  g.fillStyle = grd; g.fillRect(0, 0, S, Hh);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, S, Hh);
  g.fillStyle = '#3a3f44'; g.fillRect(0, py(0.28), S, Hh - py(0.28)); // etek
  g.fillStyle = '#c8102e'; g.fillRect(0, py(0.62), S, py(0.5) - py(0.62)); // kırmızı şerit
  g.fillStyle = '#1b2a6b'; g.fillRect(0, py(0.68), S, 3);
  const doors = [2.35, 8.25];
  // pencere bandı
  const wy0 = py(2.72), wy1 = py(1.12);
  g.fillStyle = '#16212a'; g.fillRect(0, wy0, S, wy1 - wy0);
  const glass = g.createLinearGradient(0, wy0, 0, wy1); glass.addColorStop(0, '#2c4150'); glass.addColorStop(0.5, '#1a2832'); glass.addColorStop(1, '#22343f');
  let xm = 0.25;
  while (xm < MOD_L - 0.4) {
    const ww = 1.25;
    if (!doors.some((d) => Math.abs(xm + ww / 2 - d) < 1.0)) {
      g.fillStyle = glass; roundRect(g, px(xm), wy0 + 4, px(ww) - 6, wy1 - wy0 - 8, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(px(xm) + 6, wy0 + 8, px(ww) * 0.35, 3);
      ge.fillStyle = '#ffe2b0'; roundRect(ge, px(xm) + 3, wy0 + 7, px(ww) - 12, wy1 - wy0 - 14, 6); ge.fill();
    }
    xm += ww;
  }
  // kapılar (çift kanat, camlı)
  for (const d of doors) {
    const x0 = px(d - 0.66), x1 = px(d + 0.66), y0 = py(2.55), y1 = py(0.22);
    g.fillStyle = '#c9cdcf'; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.fillStyle = '#20303a';
    for (const k of [0, 1]) { const xa = k ? (x0 + x1) / 2 + 5 : x0 + 6; roundRect(g, xa, y0 + 8, (x1 - x0) / 2 - 11, (y1 - y0) * 0.72, 5); g.fill(); }
    g.fillStyle = '#7c8388'; g.fillRect((x0 + x1) / 2 - 1.5, y0, 3, y1 - y0);
    g.fillStyle = '#2fbf4a'; g.fillRect(x0 + 6, y0 - 9, 10, 5); // kapı ışığı
    ge.fillStyle = '#ffe2b0'; for (const k of [0, 1]) { const xa = k ? (x0 + x1) / 2 + 7 : x0 + 8; ge.fillRect(xa, y0 + 10, (x1 - x0) / 2 - 15, (y1 - y0) * 0.68); }
  }
  // T1 rozeti
  const bx = px(5.3), by = py(1.35);
  g.fillStyle = '#c8102e'; g.beginPath(); g.arc(bx, by + 2, 17, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.font = '900 19px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('T1', bx, by + 3);
  g.fillStyle = '#1b2a6b'; g.font = 'italic 800 18px system-ui, sans-serif'; g.textAlign = 'left'; g.fillText('İSTANBUL TRAMVAY', bx + 26, by + 3);
  // panel derzleri
  g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 2;
  for (const xj of [0.12, MOD_L / 2, MOD_L - 0.12]) { g.beginPath(); g.moveTo(px(xj), py(2.9)); g.lineTo(px(xj), py(0.3)); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const te = new THREE.CanvasTexture(e); te.colorSpace = THREE.SRGBColorSpace;
  return [t, te];
}
// Kabin burnu ön yüzü: büyük ön cam, hedef tabelası yeri, farlar, kırmızı şerit
function frontTexture() {
  const [c, g] = canvas(256, 300);
  g.fillStyle = '#eef0ef'; g.fillRect(0, 0, 256, 300);
  g.fillStyle = '#3a3f44'; g.fillRect(0, 272, 256, 28);
  g.fillStyle = '#c8102e'; g.fillRect(0, 232, 256, 12);
  g.fillStyle = '#16212a'; roundRect(g, 14, 22, 228, 170, 18); g.fill(); // ön cam + tabela
  const gl = g.createLinearGradient(0, 50, 0, 190); gl.addColorStop(0, '#36505f'); gl.addColorStop(1, '#1a2a34');
  g.fillStyle = gl; roundRect(g, 22, 58, 212, 128, 12); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.15)'; g.beginPath(); g.moveTo(40, 64); g.lineTo(110, 64); g.lineTo(60, 180); g.lineTo(30, 180); g.fill();
  g.fillStyle = '#d7dbdc'; for (const x of [22, 196]) { roundRect(g, x, 204, 38, 18, 8); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function destTexture() {
  const [c, g] = canvas(256, 40);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.draw = (text) => {
    g.fillStyle = '#080808'; g.fillRect(0, 0, 256, 40);
    g.fillStyle = '#ffb21e'; g.font = '800 24px system-ui, sans-serif'; g.textBaseline = 'middle';
    g.fillText('T1', 10, 21); g.fillText(text, 54, 21);
    t.needsUpdate = true;
  };
  return t;
}
function signTexture(name) {
  const [c, g] = canvas(512, 96);
  g.fillStyle = '#16306b'; g.fillRect(0, 0, 512, 96);
  g.fillStyle = '#c8102e'; g.beginPath(); g.arc(48, 48, 32, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.font = '900 30px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('T1', 48, 50);
  g.textAlign = 'left'; g.font = `800 ${name.length > 16 ? 32 : 40}px system-ui, sans-serif`; g.fillText(name, 96, 50);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function settsTexture() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#6c6a66'; g.fillRect(0, 0, 256, 256);
  let a = 7; const rnd = () => ((a = (a * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < 256; y += 21) for (let x = (y / 21) % 2 ? -14 : 0; x < 256; x += 28) {
    const v = 92 + Math.floor(rnd() * 40); g.fillStyle = `rgb(${v},${v - 3},${v - 7})`; roundRect(g, x + 1.5, y + 1.5, 25, 18, 4); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Kemer açıklığından görünen çarşı içi: derinleşen ışıklı koridor, tavandan sarkan lambalar
function corridorTexture() {
  const [c, g] = canvas(256, 432);
  const gr = g.createRadialGradient(128, 250, 10, 128, 250, 230); gr.addColorStop(0, '#f7c97a'); gr.addColorStop(0.45, '#9a5a24'); gr.addColorStop(1, '#1b0f07');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 432);
  // uzaktaki kemerler (iç içe, küçülen)
  for (const [w, h, a] of [[150, 300, 0.35], [96, 210, 0.5], [56, 140, 0.7]]) {
    g.strokeStyle = `rgba(40,22,10,${a})`; g.lineWidth = 6;
    g.beginPath(); g.moveTo(128 - w / 2, 432); g.lineTo(128 - w / 2, 432 - h * 0.62); g.quadraticCurveTo(128 - w / 2, 432 - h * 0.92, 128, 432 - h); g.quadraticCurveTo(128 + w / 2, 432 - h * 0.92, 128 + w / 2, 432 - h * 0.62); g.lineTo(128 + w / 2, 432); g.stroke();
  }
  // sarkan lambalar ve dükkân ışıkları
  for (const [x, y, r] of [[128, 150, 9], [128, 215, 6], [128, 262, 4]]) { g.fillStyle = '#fff3cf'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(40,22,10,0.6)'; g.fillRect(x - 1, y - 60, 2, 60 - r); }
  for (const sd of [-1, 1]) for (let k = 0; k < 4; k++) { g.fillStyle = `rgba(255,${200 - k * 20},120,${0.5 - k * 0.08})`; g.fillRect(128 + sd * (70 - k * 14) - 8, 300 + k * 18, 16, 40 - k * 6); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(1 / 4.2, 1 / 7.1); t.offset.set(0.5, 0); // ShapeGeometry UV'si şekil koordinatı (m)
  return t;
}
function plateTexture(text) {
  const [c, g] = canvas(512, 84);
  g.fillStyle = '#173d2a'; g.fillRect(0, 0, 512, 84);
  g.strokeStyle = '#d8b04a'; g.lineWidth = 4; g.strokeRect(5, 5, 502, 74);
  g.fillStyle = '#e8c45a'; g.font = '800 46px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 46);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function glyphTexture() {
  // pembe granit üstünde kazınmış, soyut sembol sütunları (her yüzde aynı desen)
  const [c, g] = canvas(256, 1024);
  const grd = g.createLinearGradient(0, 0, 256, 0); grd.addColorStop(0, '#a87e70'); grd.addColorStop(0.5, '#bb9384'); grd.addColorStop(1, '#a87e70');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 1024);
  let a = 330; const rnd = () => ((a = (a * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '60,40,35' : '230,210,200'},${(0.05 + rnd() * 0.08).toFixed(2)})`; g.fillRect(rnd() * 256, rnd() * 1024, 2, 2); }
  g.strokeStyle = 'rgba(70,45,38,0.55)'; g.fillStyle = 'rgba(70,45,38,0.5)'; g.lineWidth = 2.2;
  for (let face = 0; face < 4; face++) {
    const x0 = face * 64 + 22;
    g.beginPath(); g.moveTo(x0 - 6, 40); g.lineTo(x0 - 6, 1000); g.moveTo(x0 + 26, 40); g.lineTo(x0 + 26, 1000); g.stroke();
    for (let y = 52; y < 990; y += 22 + rnd() * 8) {
      const t = Math.floor(rnd() * 6), cx = x0 + 10;
      g.beginPath();
      if (t === 0) { g.arc(cx, y + 7, 6, 0, Math.PI * 2); g.stroke(); }
      else if (t === 1) { g.moveTo(cx - 8, y + 13); g.lineTo(cx, y); g.lineTo(cx + 8, y + 13); g.stroke(); }
      else if (t === 2) { g.fillRect(cx - 8, y + 4, 16, 5); }
      else if (t === 3) { g.moveTo(cx - 7, y); g.quadraticCurveTo(cx + 10, y + 7, cx - 7, y + 14); g.stroke(); }
      else if (t === 4) { g.moveTo(cx, y); g.lineTo(cx, y + 14); g.moveTo(cx - 6, y + 4); g.lineTo(cx + 6, y + 4); g.stroke(); }
      else { g.ellipse(cx, y + 7, 9, 4, 0, 0, Math.PI * 2); g.stroke(); g.fillRect(cx - 1, y + 5, 3, 3); }
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function createTram(scene, world, quality) {
  const R = { ok: false, bodies: [], markers: [] };
  if (!M.tram.ok) return R;
  R.ok = true;
  const z = M.tram.z, X0 = M.tram.x0, X1 = M.tram.x1;
  const low = quality === 'low';

  // ---------- RAYLAR VE YATAK ----------
  const xs = X0 - 8, xe = X1 + 22, len = xe - xs, xm = (xs + xe) / 2;
  const setts = settsTexture(); setts.repeat.set(len / 3, 1);
  const bedMat = new THREE.MeshStandardMaterial({ map: setts, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(len, 3.0), bedMat);
  bed.rotation.x = -Math.PI / 2; bed.position.set(xm, 0.05, z); bed.receiveShadow = true; scene.add(bed);
  const railMat = new THREE.MeshStandardMaterial({ color: 0xa4a8ad, metalness: 0.9, roughness: 0.3 });
  const grooveMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.9 });
  for (const sd of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(len, 0.03, 0.075), railMat); r.position.set(xm, 0.064, z + sd * GAUGE / 2); r.receiveShadow = true; scene.add(r);
    const gr = new THREE.Mesh(new THREE.BoxGeometry(len, 0.012, 0.04), grooveMat); gr.position.set(xm, 0.056, z + sd * (GAUGE / 2 - 0.065)); scene.add(gr);
  }
  // ---------- KATENER ----------
  const cat = new VC();
  const POLE = 0x6c7378, WIRE = 0x2a2d30;
  cat.add(new THREE.BoxGeometry(len, 0.03, 0.03), mtx(xm, 5.6, z), WIRE); // kontak teli
  cat.add(new THREE.BoxGeometry(len, 0.022, 0.022), mtx(xm, 6.35, z), WIRE); // taşıyıcı tel
  for (const px of M.tram.poles) {
    for (const sd of [-1, 1]) {
      const pz = z + sd * (M.tram.hw + 0.55);
      cat.add(new THREE.CylinderGeometry(0.1, 0.14, 7.3, 10), mtx(px, 3.65, pz), POLE);
      cat.add(new THREE.CylinderGeometry(0.22, 0.26, 0.5, 10), mtx(px, 0.25, pz), POLE);
      cat.add(new THREE.SphereGeometry(0.13, 8, 6), mtx(px, 7.32, pz), POLE);
    }
    const span = (M.tram.hw + 0.55) * 2;
    cat.add(new THREE.BoxGeometry(0.025, 0.025, span), mtx(px, 6.75, z), WIRE); // enine germe teli
    cat.add(new THREE.BoxGeometry(0.02, 1.15, 0.02), mtx(px, 6.15, z), WIRE); // askı
    for (let k = -2; k <= 2; k++) if (k) cat.add(new THREE.BoxGeometry(0.012, 0.75, 0.012), mtx(px + k * 6.8, 5.97, z), WIRE); // ara askılar
  }
  const catMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.5 });
  cat.build(catMat, scene, true);

  // ---------- DURAKLAR ----------
  const stop = new VC(), stopGlass = new VC();
  const rnd = mulberry32(1871);
  const signMats = [];
  for (const sh of M.tram.shelters) {
    const sd = sh.side, back = sd * 0.62;
    const P = mtx(sh.x, 0, sh.z);
    stop.add(new THREE.BoxGeometry(6.8, 0.14, 1.7), mtx(sh.x, 0.07, sh.z), 0xb9b5ac);
    stop.add(new THREE.BoxGeometry(6.8, 0.03, 0.12), mtx(sh.x, 0.15, sh.z - sd * 0.8), 0xe8d23a); // hissedilir uyarı şeridi
    for (const ex of [-3.2, 3.2]) for (const ez of [back, -sd * 0.45]) stop.add(new THREE.BoxGeometry(0.09, 2.6, 0.09), mtx(sh.x + ex, 1.37, sh.z + ez), 0x4a5258);
    stop.add(new THREE.BoxGeometry(7.0, 0.12, 1.9), mtx(sh.x, 2.7, sh.z + sd * 0.1), 0x3b4247);
    stop.add(new THREE.BoxGeometry(7.0, 0.06, 0.08), mtx(sh.x, 2.62, sh.z - sd * 0.82), 0xc8102e);
    stopGlass.add(new THREE.BoxGeometry(6.3, 2.2, 0.04), mtx(sh.x, 1.3, sh.z + back), 0xffffff);
    stopGlass.add(new THREE.BoxGeometry(0.04, 2.2, 1.0), mtx(sh.x - 3.2, 1.3, sh.z + back * 0.2), 0xffffff);
    bench(stop, mul(P, mtx(-1.2, 0.14, back - sd * 0.35, sd > 0 ? Math.PI : 0)), rnd);
    // durak tabelası (sundurma önünde, iki yüz)
    const sm = new THREE.MeshStandardMaterial({ map: signTexture(sh.name), emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0, roughness: 0.5 });
    sm.emissiveMap = sm.map; signMats.push(sm);
    for (const dz of [1, -1]) { // tabelanın iki yüzü: biri +z'ye, biri -z'ye bakar
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.64), sm);
      m.position.set(sh.x + 1.4, 3.15, sh.z - sd * 0.8 + dz * 0.02); m.rotation.y = dz > 0 ? 0 : Math.PI; scene.add(m);
    }
    stop.add(new THREE.BoxGeometry(3.5, 0.72, 0.03), mtx(sh.x + 1.4, 3.15, sh.z - sd * 0.8), 0x16306b);
    for (const ex of [-0.2, 3.0]) stop.add(new THREE.BoxGeometry(0.05, 0.45, 0.05), mtx(sh.x + ex, 2.88, sh.z - sd * 0.8), 0x4a5258);
    // bekleyen yolcular
    if (!low) for (let k = 0; k < 2 + Math.floor(rnd() * 3); k++) {
      const ox = -2.6 + rnd() * 5.2;
      person(stop, mul(P, mtx(ox, 0.14, -sd * (0.1 + rnd() * 0.55), sd > 0 ? Math.PI + (rnd() - 0.5) * 0.8 : (rnd() - 0.5) * 0.8)), rnd, { arms: rnd() < 0.5 ? 'front' : 'side' });
    }
  }
  const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.05 });
  const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xdfeff7, roughness: 0.05, transparent: true, opacity: 0.22, depthWrite: false });
  stop.build(propMat, scene, true); stopGlass.build(glassMat, scene, false);

  // ---------- TARİHİ ANITLAR ----------
  const mon = new VC(), warm = new VC();
  const corr = corridorTexture();
  const warmMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x000000, emissive: 0xffffff, emissiveMap: corr, emissiveIntensity: 0.8, roughness: 0.9 });
  world.updaters.push(() => { warmMat.emissiveIntensity = 0.75 + (world.nightAmt || 0) * 0.45; });
  const glyphMat = new THREE.MeshStandardMaterial({ map: glyphTexture(), roughness: 0.6 });
  for (const mo of M.tram.monuments || []) {
    const x = mo.x, zz = mo.z;
    const STONE = 0xcfc5b2, MARBLE = 0xddd6c8;
    // basamaklı kaide
    mon.add(new THREE.BoxGeometry(7.0, 0.3, 7.0), mtx(x, 0.15, zz), 0xb3aa98);
    mon.add(new THREE.BoxGeometry(6.0, 0.3, 6.0), mtx(x, 0.45, zz), 0xbdb4a2);
    if (mo.type === 'column') {
      // Çemberlitaş: taş kaide üstünde demir çemberli porfir tamburlar, en üstte örme taş bölüm
      mon.add(new THREE.BoxGeometry(4.6, 3.4, 4.6), mtx(x, 2.3, zz), STONE);
      mon.add(new THREE.BoxGeometry(4.9, 0.35, 4.9), mtx(x, 4.15, zz), MARBLE);
      mon.add(new THREE.CylinderGeometry(1.75, 1.9, 0.9, 20), mtx(x, 4.75, zz), MARBLE);
      let y = 5.2;
      for (let k = 0; k < 7; k++) {
        mon.add(new THREE.CylinderGeometry(1.48, 1.5, 3.3, 20), mtx(x, y + 1.65, zz), k % 2 ? 0x6e3d40 : 0x744245);
        mon.add(new THREE.CylinderGeometry(1.6, 1.6, 0.36, 20), mtx(x, y + 3.3, zz), 0x3d3a36); // demir çember
        y += 3.48;
      }
      mon.add(new THREE.CylinderGeometry(1.42, 1.46, 4.2, 18), mtx(x, y + 2.1, zz), 0xb5a88f);
      mon.add(new THREE.BoxGeometry(3.2, 0.5, 3.2), mtx(x, y + 4.45, zz), 0xa99c84);
    } else if (mo.type === 'gate') {
      // Kapalıçarşı Beyazıt Kapısı: sivri kemerli taş portal, alacalı kemer taşları, yeşil-altın madalyon,
      // arkada kurşun kubbecikli çarşı bloğu; kemerin içinden çarşının sıcak ışığı görünür
      const fz = zz + 6.2; // ön yüz (caddeye bakan)
      mon.add(new THREE.BoxGeometry(20, 6.2, 11), mtx(x, 3.1, zz - 0.8), 0xcbb894);
      mon.add(new THREE.BoxGeometry(20.4, 0.35, 11.4), mtx(x, 6.3, zz - 0.8), 0xb9a682);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
        const dx = x - 7.2 + i * 4.8, dz = zz - 3.3 + j * 5;
        mon.add(new THREE.CylinderGeometry(1.55, 1.65, 0.7, 12), mtx(dx, 6.8, dz), 0xb9a682);
        mon.add(new THREE.SphereGeometry(1.6, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mtx(dx, 7.15, dz, 0, 1, 0.75, 1), 0x66717c);
      }
      mon.add(new THREE.BoxGeometry(9.2, 9.6, 1.8), mtx(x, 4.8, fz - 0.9), 0xdcd0b8); // portal
      mon.add(new THREE.BoxGeometry(9.8, 0.45, 2.1), mtx(x, 9.8, fz - 0.9), 0xc9bb9f); // korniş
      for (let k = -4; k <= 4; k++) mon.add(new THREE.BoxGeometry(0.7, 0.5, 0.5), mtx(x + k * 1.05, 10.25, fz - 0.2), 0xc9bb9f); // mazgallı parapet
      // sivri kemer açıklığı
      const arch = new THREE.Shape();
      arch.moveTo(-2.1, 0); arch.lineTo(-2.1, 4.2); arch.quadraticCurveTo(-2.1, 6.3, 0, 7.1); arch.quadraticCurveTo(2.1, 6.3, 2.1, 4.2); arch.lineTo(2.1, 0); arch.closePath();
      const ag = new THREE.ShapeGeometry(arch, 10);
      warm.add(ag, mtx(x, 0.6, fz + 0.012), 0xffffff); // açıklık: çarşının sıcak ışığı
      // alacalı kemer taşları (kırmızı-beyaz): sövelerde ve kemer eğrisi boyunca
      let n = 0;
      for (const sd of [-1, 1]) {
        for (let y = 0.9; y < 4.2; y += 0.62) mon.add(new THREE.BoxGeometry(0.5, 0.56, 0.12), mtx(x + sd * 2.42, 0.6 + y, fz + 0.03), (n++ % 2) ? 0xa8443a : 0xefe6d2);
        const P0 = [2.1 * sd, 4.2], P1 = [2.1 * sd, 6.3], P2 = [0, 7.1];
        for (let k = 0; k < 6; k++) {
          const t = (k + 0.5) / 6, u = 1 - t;
          const bx = u * u * P0[0] + 2 * u * t * P1[0] + t * t * P2[0], by = u * u * P0[1] + 2 * u * t * P1[1] + t * t * P2[1];
          // dışa doğru yön: kemerin iç merkezinden (0, 4.2) bu noktaya
          const rx = bx, ry = by - 4.2, rl = Math.hypot(rx, ry) || 1;
          const px = x + bx + (rx / rl) * 0.32, py = 0.6 + by + (ry / rl) * 0.32;
          mon.add(new THREE.BoxGeometry(0.5, 0.56, 0.12), mtx(px, py, fz + 0.03, 0, 1, 1, 1, 0, Math.atan2(ry, rx) - Math.PI / 2), (n++ % 2) ? 0xa8443a : 0xefe6d2);
        }
      }
      // madalyon ve tabela
      mon.add(new THREE.CylinderGeometry(1.0, 1.0, 0.12, 24), mtx(x, 8.55, fz + 0.06, 0, 1, 1, 1, Math.PI / 2), 0x1f5a3c);
      mon.add(new THREE.TorusGeometry(1.0, 0.07, 6, 24), mtx(x, 8.55, fz + 0.12), 0xd8b04a);
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.75), new THREE.MeshStandardMaterial({ map: plateTexture('KAPALIÇARŞI'), roughness: 0.5, metalness: 0.2 }));
      plate.position.set(x, 7.45, fz + 0.03); scene.add(plate);
      // yan pencereler
      for (const sd of [-1, 1]) mon.add(new THREE.BoxGeometry(0.9, 1.6, 0.1), mtx(x + sd * 3.3, 3.2, fz + 0.01), 0x2a1d12);
    } else if (mo.type === 'fountain') {
      // Alman Çeşmesi: sekizgen, porfir sütunlu, yeşil bronz kubbeli neo-Bizans çeşme
      mon.add(new THREE.CylinderGeometry(3.3, 3.4, 0.35, 8), mtx(x, 0.75, zz, Math.PI / 8), 0xd8d0c0);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
        const cx = x + Math.sin(a) * 2.45, cz2 = zz + Math.cos(a) * 2.45;
        mon.add(new THREE.CylinderGeometry(0.17, 0.2, 3.1, 10), mtx(cx, 2.48, cz2), 0x5e2a2a);
        mon.add(new THREE.BoxGeometry(0.5, 0.3, 0.5), mtx(cx, 4.15, cz2, a), 0xc9a64a);
        mon.add(new THREE.BoxGeometry(0.5, 0.2, 0.5), mtx(cx, 1.0, cz2, a), 0xd8d0c0);
      }
      mon.add(new THREE.CylinderGeometry(2.85, 2.85, 1.0, 8, 1, true), mtx(x, 4.8, zz, Math.PI / 8), 0xe8dfcf);
      mon.add(new THREE.CylinderGeometry(2.95, 2.95, 0.2, 8), mtx(x, 5.35, zz, Math.PI / 8), 0xd2c7b2);
      mon.add(new THREE.SphereGeometry(2.7, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), mtx(x, 5.4, zz, 0, 1, 0.85, 1), 0x5f8a6f);
      mon.add(new THREE.CylinderGeometry(0.5, 0.55, 0.35, 10), mtx(x, 7.75, zz), 0x5f8a6f);
      mon.add(new THREE.SphereGeometry(0.22, 8, 6), mtx(x, 8.1, zz), 0xd8b04a);
      mon.add(new THREE.CylinderGeometry(0.04, 0.06, 0.8, 6), mtx(x, 8.6, zz), 0xd8b04a);
      // havuz ve bronz musluk taşı
      mon.add(new THREE.CylinderGeometry(1.3, 1.4, 0.55, 16), mtx(x, 1.2, zz), 0xcfc6b4);
      mon.add(new THREE.CylinderGeometry(1.1, 1.1, 0.04, 16), mtx(x, 1.46, zz), 0x3c6f8a);
      mon.add(new THREE.CylinderGeometry(0.28, 0.4, 1.4, 8), mtx(x, 2.1, zz), 0x6b5a34);
      mon.add(new THREE.SphereGeometry(0.3, 8, 6), mtx(x, 2.9, zz), 0x6b5a34);
    } else {
      // Dikilitaş: mermer kaide, köşelerde bronz küpler, hiyeroglifli pembe granit gövde
      mon.add(new THREE.BoxGeometry(3.9, 3.0, 3.9), mtx(x, 2.1, zz), MARBLE);
      mon.add(new THREE.BoxGeometry(4.2, 0.3, 4.2), mtx(x, 3.75, zz), 0xd2cab9);
      mon.add(new THREE.BoxGeometry(3.0, 1.4, 3.0), mtx(x, 4.6, zz), 0xd6cfc0);
      for (const ex of [-1.1, 1.1]) for (const ez of [-1.1, 1.1]) mon.add(new THREE.BoxGeometry(0.55, 0.5, 0.55), mtx(x + ex, 5.55, zz + ez), 0x7a5a2e);
      // alçak demir çit
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2;
        mon.add(new THREE.BoxGeometry(6.4, 0.06, 0.06), mtx(x + Math.sin(a) * 3.2, 1.25, zz + Math.cos(a) * 3.2, a + Math.PI / 2), 0x2e3134);
        for (let j = -3; j <= 3; j++) mon.add(new THREE.BoxGeometry(0.05, 0.9, 0.05), mtx(x + Math.sin(a) * 3.2 + Math.cos(a) * j, 0.95, zz + Math.cos(a) * 3.2 - Math.sin(a) * j), 0x2e3134);
      }
      const shaft = new THREE.CylinderGeometry(0.62 * Math.SQRT2, 1.0 * Math.SQRT2, 18.6, 4, 1, true);
      shaft.rotateY(Math.PI / 4);
      const sm = new THREE.Mesh(shaft, glyphMat); sm.position.set(x, 5.8 + 9.3, zz); sm.castShadow = true; scene.add(sm);
      const pyr = new THREE.ConeGeometry(0.62 * Math.SQRT2, 1.25, 4); pyr.rotateY(Math.PI / 4);
      mon.add(pyr, mtx(x, 5.8 + 18.6 + 0.62, zz), 0xb48a7a);
    }
  }
  const monMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, emissive: 0xffc58a, emissiveIntensity: 0 });
  world.updaters.push(() => { monMat.emissiveIntensity = (world.nightAmt || 0) * 0.16; }); // gece projektör aydınlatması
  mon.build(monMat, scene, true);
  warm.build(warmMat, scene, false);
  R.monuments = M.tram.monuments || [];

  // ---------- TRAMVAY ----------
  const [sideT, sideE] = sideTextures();
  const bodyMat = new THREE.MeshStandardMaterial({ map: sideT, emissiveMap: sideE, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.32, metalness: 0.15, envMapIntensity: 0.9 });
  const white = new THREE.MeshStandardMaterial({ color: 0xeef0ef, roughness: 0.35, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2e32, roughness: 0.8 });
  const grey = new THREE.MeshStandardMaterial({ color: 0x8d9398, roughness: 0.5, metalness: 0.4 });
  const frontMat = new THREE.MeshStandardMaterial({ map: frontTexture(), roughness: 0.25, metalness: 0.1 });
  const head = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4dc, emissiveIntensity: 0.5 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1a10, emissiveIntensity: 0 });
  const dests = [destTexture(), destTexture()];
  const destMats = dests.map((t) => new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  const tram = new THREE.Group();
  // gövde modülleri: yan yüzlere doku, üst/alt/uçlara düz malzeme
  const mods = [-(MOD_L + GAP), 0, MOD_L + GAP];
  for (const ox of mods) {
    const g = new THREE.BoxGeometry(MOD_L, H, W);
    const body = new THREE.Mesh(g, [white, white, white, dark, bodyMat, bodyMat]);
    // BoxGeometry yüz sırası: +x, -x, +y, -y, +z, -z → yan yüzler ±z
    body.position.set(ox, FLOOR + H / 2, 0); body.castShadow = true; body.receiveShadow = true; tram.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(MOD_L - 0.3, 0.16, W - 0.5), white); roof.position.set(ox, FLOOR + H + 0.08, 0); tram.add(roof);
    const eq = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.36, 1.6), grey); eq.position.set(ox + (ox ? 0 : -2.2), FLOOR + H + 0.32, 0); eq.castShadow = true; tram.add(eq);
    const bogie = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.42, 2.0), dark); bogie.position.set(ox, 0.3, 0); tram.add(bogie);
  }
  for (const s of [-1, 1]) { // körükler
    const b = new THREE.Mesh(new THREE.BoxGeometry(GAP + 0.1, H - 0.4, W - 0.25), dark); b.position.set(s * (MOD_L + GAP) / 2, FLOOR + H / 2 - 0.05, 0); tram.add(b);
  }
  // kabin burunları (eğik ön cam)
  const ends = [];
  for (const s of [-1, 1]) {
    const ng = new THREE.BoxGeometry(0.85, H, W - 0.08);
    const p = ng.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const front = p.getX(i) > 0, top = p.getY(i) > 0;
      if (front && top) p.setX(i, p.getX(i) - 0.42);
      if (front) p.setZ(i, p.getZ(i) * 0.9);
    }
    ng.computeVertexNormals();
    const nose = new THREE.Mesh(ng, [frontMat, white, white, dark, white, white]);
    nose.rotation.y = s > 0 ? 0 : Math.PI; nose.position.set(s * (1.5 * MOD_L + GAP + 0.42), FLOOR + H / 2, 0); nose.castShadow = true; tram.add(nose);
    // eğik ön yüzün, tabandan y kadar yukarıdaki noktasının x'i
    const faceX = (y) => 1.5 * MOD_L + GAP + 0.85 - 0.42 * y / H + 0.012;
    const dest = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.27), destMats[s > 0 ? 1 : 0]);
    dest.position.set(s * faceX(H - 0.4), FLOOR + H - 0.4, 0); dest.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
    tram.add(dest);
    const lamps = [];
    for (const zz of [-0.92, 0.92]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.3), head); l.position.set(s * faceX(0.86), FLOOR + 0.86, zz); tram.add(l);
      const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.16), tail); t2.position.set(s * faceX(1.06), FLOOR + 1.06, zz * 1.04); tram.add(t2);
      lamps.push(l, t2);
    }
    ends.push({ s, lamps });
  }
  // pantograf (orta modül)
  const panto = new THREE.Group();
  const arm = (x0, y0, x1, y1) => { const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy); const m = new THREE.Mesh(new THREE.BoxGeometry(L, 0.05, 0.05), grey); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0); m.rotation.z = Math.atan2(dy, dx); panto.add(m); };
  const top = FLOOR + H + 0.16, wireY = 5.6 - 0.03;
  arm(-0.6, top + 0.1, 0.5, (top + wireY) / 2); arm(0.5, (top + wireY) / 2, -0.1, wireY - 0.05);
  const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 1.7), grey); shoe.position.set(-0.1, wireY - 0.03, 0); panto.add(shoe);
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.12, 1.1), dark); base.position.set(-0.3, top + 0.06, 0); panto.add(base);
  panto.position.x = 1.6; tram.add(panto);
  scene.add(tram);

  // ---------- HAREKET ----------
  const stops = M.tram.stops.map((s) => s.x);
  const S = { x: stops[0], dir: 1, v: 0, idx: 0, target: 1, state: 'dwell', t: 5, bellCd: 0 };
  R.state = S;
  const setDest = () => { const txt = S.dir > 0 ? 'KABATAŞ' : 'BAĞCILAR'; dests[0].draw(txt); dests[1].draw(txt); };
  setDest();
  for (let i = 0; i < 7; i++) R.bodies.push({ x: 0, z, h: Math.PI / 2, L: 4.7, radius: 1.38, vx: 0, vz: 0, tram: true });
  const placeBodies = () => {
    for (let i = 0; i < 7; i++) { const b = R.bodies[i]; b.x = S.x + (i - 3) * 4.72; b.vx = S.dir * S.v; }
  };
  placeBodies();
  R.x = S.x; R.z = z;

  // park: yarımada yarışında tramvay batı uç durağında bekler
  R.setHold = (on) => {
    R.hold = on;
    if (on) { S.x = stops[0]; S.idx = 0; S.state = 'dwell'; S.t = 1e9; S.dir = 1; S.v = 0; setDest(); placeBodies(); tram.position.set(S.x, 0.02, z); R.x = S.x; }
    else if (S.t > 1e8) S.t = 4;
  };
  // trafik için: araç önünde tramvay varsa duracağı mesafe
  R.stopAhead = (x, zz, fx, fz) => {
    if (Math.abs(zz - z) > 30 || x < X0 - 40 || x > X1 + 40) return null;
    let best = null;
    for (const b of R.bodies) {
      const dx = b.x - x, dz = b.z - zz;
      const along = dx * fx + dz * fz, lat = Math.abs(-dx * fz + dz * fx);
      if (along < 0 || along > 26) continue;
      const need = Math.abs(fx) > 0.7 ? 2.2 : 2.9; // boylamasına şeritteki araç tramvayın yanından geçer
      if (lat > need) continue;
      const d = along - 4.2;
      if (best == null || d < best) best = d;
    }
    return best;
  };

  // ctx: { vehicles: [{x,z,L}], signalStop(x,z,fx,fz), player }
  R.update = (dt, ctx) => {
    S.bellCd -= dt;
    const front = S.x + S.dir * HALF;
    if (S.state === 'dwell') {
      S.v = 0; S.t -= dt;
      if (S.t <= 0) {
        if (S.idx === 0) S.dir = 1; else if (S.idx === stops.length - 1) S.dir = -1;
        S.target = S.idx + S.dir; S.state = 'run'; setDest();
        if (R.onBell) R.onBell(S.x, z, false);
      }
    } else {
      const toStop = (stops[S.target] - S.x) * S.dir;
      let vlim = Math.sqrt(2 * 1.25 * Math.max(0, toStop - 0.2));
      // önündeki engel (oyuncu, trafik, rakip, polis)
      let free = 99, blocker = null;
      for (const o of ctx.vehicles) {
        if (Math.abs(o.z - z) > 2.5) continue;
        const ahead = (o.x - front) * S.dir - 2.3;
        if (ahead > -1.5 && ahead < free) { free = ahead; blocker = o; }
      }
      const sig = ctx.signalStop ? ctx.signalStop(front, z, S.dir, 0) : null;
      if (sig != null && sig < free) { free = sig; blocker = null; }
      vlim = Math.min(vlim, Math.sqrt(2 * 2.2 * Math.max(0, free - 2)));
      const vt = Math.min(8.5, vlim);
      S.v = vt > S.v ? Math.min(vt, S.v + 1.1 * dt) : Math.max(vt, S.v - 3.5 * dt);
      if (blocker && blocker === ctx.player && free < 14 && S.bellCd <= 0) { S.bellCd = 3.5; if (R.onBell) R.onBell(S.x, z, true); }
      S.x += S.dir * S.v * dt;
      if (toStop < 0.35 && S.v < 0.4) { S.idx = S.target; S.state = 'dwell'; S.t = S.idx === 0 || S.idx === stops.length - 1 ? 11 : 7; S.v = 0; }
    }
    tram.position.set(S.x, 0.02, z);
    placeBodies();
    R.x = S.x;
    // ışıklar: öndeki kabinde beyaz far, arkada kırmızı stop
    const n = world.nightAmt || 0, dim = world.weather !== 'clear' ? 0.6 : 0;
    const lit = Math.max(n, dim);
    bodyMat.emissiveIntensity = n * 0.9;
    for (const e of ends) {
      const isFront = e.s === S.dir;
      e.lamps.forEach((l, i) => { l.visible = (i % 2 === 0) ? isFront : !isFront; });
    }
    head.emissiveIntensity = 0.6 + lit * 4;
    tail.emissiveIntensity = 0.6 + lit * 2.5;
    for (const m of signMats) m.emissiveIntensity = n * 0.8;
  };
  return R;
}
const mul = (P, m) => P.clone().multiply(m);
