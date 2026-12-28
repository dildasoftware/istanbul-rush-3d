// İstanbul hissi: sahil hayatı nesneleri (bank, simitçi, balıkçı, çay bahçesi, çöp kutusu, kediler),
// Boğaz kıyısında ahşap yalılar, balık ekmek teknesi ve dükkân tabelaları.
// Çoğu nesne köşe renkli tek malzemeyle birleştirilir: az çizim çağrısı, yüksek FPS.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as M from './map.js';
import { mtx, compact } from './geom.js';
import { mulberry32, clamp } from './util.js';

// ---------- köşe renkli birleştirici ----------
const _c = new THREE.Color();
export class VC {
  constructor() { this.geos = []; }
  add(geo, m, hex) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (m) g.applyMatrix4(m);
    _c.set(hex);
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.geos.push(g);
  }
  build(mat, parent, cast = true) {
    if (!this.geos.length) return null;
    const merged = mergeGeometries(this.geos, false);
    this.geos.forEach((g) => g.dispose()); this.geos = [];
    merged.computeBoundingSphere(); compact(merged, !!(mat.map || mat.normalMap || mat.emissiveMap));
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = cast; mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}
// Yerel matrisi ebeveyn matrisiyle birleştir
const mul = (P, m) => P.clone().multiply(m);

// ---------- dokular ----------
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function signBoard(text, bg, fg, w = 512, h = 128, sub = '') {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = Math.floor(h * (sub ? 0.46 : 0.6));
    g.font = `900 ${fs}px "Arial Black", Arial, sans-serif`;
    while (g.measureText(text).width > w * 0.9 && fs > 10) { fs -= 2; g.font = `900 ${fs}px "Arial Black", Arial, sans-serif`; }
    g.fillText(text, w / 2, sub ? h * 0.4 : h / 2 + 2);
    if (sub) { g.font = `700 ${Math.floor(h * 0.2)}px Arial, sans-serif`; g.fillText(sub, w / 2, h * 0.78); }
  });
}
// Dükkân tabelası atlası (marka yok, sadece meslek adları)
export const SHOP_NAMES = [
  ['BAKKAL', '#1d4e89', '#fff'], ['ECZANE', '#fff', '#d0101c'], ['FIRIN', '#7a3b12', '#ffe8b0'], ['LOKANTA', '#9e1b1b', '#fff'],
  ['KUAFÖR', '#5b2a86', '#fff'], ['BERBER', '#f4f1ea', '#1d3557'], ['PASTANE', '#f7c6d0', '#7a1f3d'], ['KURUYEMİŞ', '#e9a400', '#3a2000'],
  ['DÖNERCİ', '#c1121f', '#ffd166'], ['BALIKÇI', '#0b6e99', '#fff'], ['ÇAY OCAĞI', '#2d6a4f', '#fff'], ['KİTAPÇI', '#283618', '#fefae0'],
  ['ÇİÇEKÇİ', '#e5f3e5', '#2d6a4f'], ['BÖREKÇİ', '#d97706', '#fff'], ['MANAV', '#2b9348', '#fff'], ['KASAP', '#7f1d1d', '#fff'],
  ['TUHAFİYE', '#6d597a', '#fff'], ['NALBUR', '#374151', '#facc15'], ['KIRTASİYE', '#2563eb', '#fff'], ['KAHVECİ', '#3b2416', '#f5deb3'],
  ['TERZİ', '#111827', '#e5e7eb'], ['SAATÇİ', '#0f172a', '#fbbf24'], ['LOKUMCU', '#be185d', '#fff'], ['ŞARKÜTERİ', '#9a3412', '#fff7ed'],
  ['KUYUMCU', '#1c1917', '#eab308'], ['MUHALLEBİCİ', '#f8fafc', '#b91c1c'], ['KÖFTECİ', '#78350f', '#fde68a'], ['DONDURMA', '#38bdf8', '#fff'],
  ['SİMİTÇİ', '#b45309', '#fff'], ['OPTİK', '#0e7490', '#fff'], ['MOBİLYA', '#57534e', '#fff'], ['TATLICI', '#9d174d', '#fde68a'],
];
export function makeShopAtlas() {
  const cw = 256, chh = 64, cols = 4, rows = 8;
  const draw = (g, glow) => {
    SHOP_NAMES.forEach(([t, bg, fg], i) => {
      const x = (i % cols) * cw, y = Math.floor(i / cols) * chh;
      g.fillStyle = glow ? '#000' : bg; g.fillRect(x, y, cw, chh);
      if (!glow) { g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x, y + chh - 6, cw, 6); }
      g.fillStyle = glow ? '#fff' : fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      let fs = 34; g.font = `900 ${fs}px "Arial Black", Arial, sans-serif`;
      while (g.measureText(t).width > cw * 0.86 && fs > 10) { fs -= 2; g.font = `900 ${fs}px "Arial Black", Arial, sans-serif`; }
      g.fillText(t, x + cw / 2, y + chh / 2 + 1);
      if (glow) { g.globalAlpha = 0.28; g.fillStyle = bg; g.fillRect(x, y, cw, chh); g.globalAlpha = 1; }
    });
  };
  const map = canvasTex(cw * cols, chh * rows, (g) => draw(g, false));
  const em = canvasTex(cw * cols, chh * rows, (g) => draw(g, true));
  return { map, em, cols, rows, count: SHOP_NAMES.length };
}
// Yalı cephesi: yatay ahşap kaplama, beyaz çerçeveli çok bölmeli pencereler, panjurlar
function yaliFacade(base) {
  const w = 512, h = 256;
  const draw = (g, glow) => {
    g.fillStyle = glow ? '#000' : base; g.fillRect(0, 0, w, h);
    if (!glow) {
      for (let y = 0; y < h; y += 6) { g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, y, w, 1); g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(0, y + 1, w, 1); }
      // köşe pilastrları
      g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h);
    }
    // 4 pencere sütunu x 2 kat (doku bir kat yüksekliği 128 px)
    for (let fl = 0; fl < 2; fl++) for (let i = 0; i < 4; i++) {
      const x = 34 + i * 120, y = fl * 128 + 26, ww = 64, hh = 84;
      if (glow) {
        const lit = ((i * 7 + fl * 3) % 5) < 3;
        g.fillStyle = lit ? 'rgba(255,196,120,0.95)' : 'rgba(40,30,20,0.4)'; g.fillRect(x + 4, y + 4, ww - 8, hh - 8);
        continue;
      }
      g.fillStyle = '#f4efe6'; g.fillRect(x - 5, y - 6, ww + 10, hh + 12); // çerçeve
      g.fillStyle = '#28323c'; g.fillRect(x, y, ww, hh);
      g.fillStyle = 'rgba(170,200,220,0.35)'; g.fillRect(x + 2, y + 2, ww / 2 - 3, hh / 2 - 3);
      g.fillStyle = '#f4efe6'; g.fillRect(x + ww / 2 - 2, y, 4, hh); g.fillRect(x, y + hh / 2 - 2, ww, 4); g.fillRect(x, y + hh * 0.25 - 1, ww, 2); g.fillRect(x, y + hh * 0.75 - 1, ww, 2);
      // panjurlar
      g.fillStyle = 'rgba(30,60,40,0.85)';
      g.fillRect(x - 22, y - 2, 16, hh + 4); g.fillRect(x + ww + 6, y - 2, 16, hh + 4);
      g.fillStyle = 'rgba(255,255,255,0.12)'; for (let k = 0; k < hh; k += 6) { g.fillRect(x - 22, y + k, 16, 2); g.fillRect(x + ww + 6, y + k, 16, 2); }
      // pencere altı silme
      g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(x - 10, y + hh + 6, ww + 20, 6);
    }
    if (!glow) { g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(0, 124, w, 6); }
  };
  const map = canvasTex(w, h, (g) => draw(g, false));
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const em = canvasTex(w, h, (g) => draw(g, true));
  em.wrapS = em.wrapT = THREE.RepeatWrapping;
  return { map, em };
}
function stripeTex(a, b, n = 8) {
  const t = canvasTex(256, 32, (g, w, h) => { for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect((i * w) / n, 0, w / n + 1, h); } });
  return t;
}

// ---------- küçük modeller ----------
const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl6: new THREE.CylinderGeometry(1, 1, 1, 6),
  cyl10: new THREE.CylinderGeometry(1, 1, 1, 10),
  cyl16: new THREE.CylinderGeometry(1, 1, 1, 16),
  sph: new THREE.SphereGeometry(1, 10, 8),
  sphLo: new THREE.SphereGeometry(1, 7, 5),
  cone8: new THREE.ConeGeometry(1, 1, 8),
  cone12: new THREE.ConeGeometry(1, 1, 12, 1, true),
  torus: new THREE.TorusGeometry(1, 0.38, 5, 10),
  ico: new THREE.IcosahedronGeometry(1, 1),
};
const B = (x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) => mtx(x, y, z, ry, sx, sy, sz, rx, rz);

const SKIN = ['#e8b890', '#c98f65', '#a8734f', '#f0c8a5'];
const CLOTH = ['#2b3a55', '#5a4a3a', '#3f4f3a', '#6b2d2d', '#4a4f57', '#1f2937', '#7c5c3b', '#334155'];
// İnsan: ayakta veya taburede oturan, kollar öne uzanmış (olta tutar)
export function person(vc, P, rnd, { sit = false, arms = 'front', cap = rnd() < 0.6 } = {}) {
  const skin = SKIN[Math.floor(rnd() * SKIN.length)], jacket = CLOTH[Math.floor(rnd() * CLOTH.length)], pants = rnd() < 0.5 ? '#22252b' : '#3b3a36';
  const hip = sit ? 0.46 : 0.86;
  if (sit) {
    for (const s of [-1, 1]) {
      vc.add(G.box, mul(P, B(s * 0.1, hip, 0.18, 0.14, 0.14, 0.4)), pants); // uyluk
      vc.add(G.box, mul(P, B(s * 0.1, hip / 2, 0.36, 0.12, hip, 0.13)), pants); // baldır
      vc.add(G.box, mul(P, B(s * 0.1, 0.04, 0.42, 0.12, 0.08, 0.24)), '#1a1a1a'); // ayakkabı
    }
    // tabure
    vc.add(G.box, mul(P, B(0, hip - 0.1, -0.02, 0.32, 0.05, 0.32)), '#6b4a2b');
    for (const [a, b2] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) vc.add(G.box, mul(P, B(a * 0.13, (hip - 0.12) / 2, -0.02 + b2 * 0.13, 0.03, hip - 0.12, 0.03)), '#4a3220');
  } else {
    for (const s of [-1, 1]) {
      vc.add(G.box, mul(P, B(s * 0.1, hip / 2, 0, 0.14, hip, 0.16)), pants);
      vc.add(G.box, mul(P, B(s * 0.1, 0.04, 0.05, 0.12, 0.08, 0.26)), '#1a1a1a');
    }
  }
  const ty = hip + 0.3;
  vc.add(G.box, mul(P, B(0, ty, 0, 0.42, 0.62, 0.24)), jacket);
  vc.add(G.box, mul(P, B(0, ty + 0.3, 0, 0.36, 0.08, 0.22)), jacket); // omuz
  vc.add(G.cyl6, mul(P, B(0, ty + 0.38, 0, 0.06, 0.08, 0.06)), skin); // boyun
  vc.add(G.sph, mul(P, B(0, ty + 0.52, 0.01, 0.115, 0.13, 0.12)), skin); // baş
  if (cap) {
    vc.add(G.cyl10, mul(P, B(0, ty + 0.61, 0.0, 0.125, 0.06, 0.13)), rnd() < 0.5 ? '#3a3a3a' : '#5a4632'); // kasket
    vc.add(G.box, mul(P, B(0, ty + 0.585, 0.12, 0.2, 0.02, 0.1)), '#3a3a3a');
  } else vc.add(G.sph, mul(P, B(0, ty + 0.58, -0.01, 0.118, 0.08, 0.12)), rnd() < 0.5 ? '#2a2018' : '#b9b4aa'); // saç
  // kollar
  for (const s of [-1, 1]) {
    if (arms === 'front') {
      vc.add(G.box, mul(P, B(s * 0.24, ty + 0.18, 0.12, 0.1, 0.1, 0.36, 0, -0.5)), jacket);
      vc.add(G.box, mul(P, B(s * 0.12, ty + 0.06, 0.34, 0.09, 0.09, 0.26, 0, 0.2)), jacket);
      vc.add(G.sph, mul(P, B(s * 0.05, ty + 0.03, 0.46, 0.05, 0.05, 0.05)), skin);
    } else {
      vc.add(G.box, mul(P, B(s * 0.26, ty - 0.04, 0, 0.1, 0.56, 0.12)), jacket);
      vc.add(G.sph, mul(P, B(s * 0.26, ty - 0.35, 0, 0.05, 0.05, 0.05)), skin);
    }
  }
  return { handY: ty + 0.03, handZ: 0.46 };
}

export function bench(vc, P, rnd) {
  const iron = '#1f3b2d', wood = ['#8a5a33', '#7a4e2c', '#9a6a3f'][Math.floor(rnd() * 3)];
  for (const s of [-1, 1]) {
    vc.add(G.box, mul(P, B(s * 0.82, 0.22, 0.05, 0.06, 0.44, 0.06)), iron);
    vc.add(G.box, mul(P, B(s * 0.82, 0.22, -0.2, 0.06, 0.44, 0.06)), iron);
    vc.add(G.box, mul(P, B(s * 0.82, 0.43, -0.05, 0.06, 0.05, 0.5)), iron);
    vc.add(G.box, mul(P, B(s * 0.82, 0.66, -0.27, 0.06, 0.5, 0.05, 0, -0.22)), iron);
    vc.add(G.box, mul(P, B(s * 0.82, 0.62, 0.02, 0.07, 0.04, 0.42)), iron); // kolçak
  }
  for (let i = 0; i < 4; i++) vc.add(G.box, mul(P, B(0, 0.46, 0.13 - i * 0.1, 1.82, 0.035, 0.085)), wood);
  for (let i = 0; i < 3; i++) vc.add(G.box, mul(P, B(0, 0.6 + i * 0.13, -0.27 - i * 0.03, 1.82, 0.035, 0.09, 0, -0.22)), wood);
}
function bin(vc, P) {
  vc.add(G.cyl10, mul(P, B(0, 0.42, 0, 0.24, 0.8, 0.24)), '#264d3a');
  vc.add(G.cyl10, mul(P, B(0, 0.84, 0, 0.27, 0.07, 0.27)), '#9aa3a8');
  vc.add(G.cyl10, mul(P, B(0, 0.12, 0, 0.26, 0.06, 0.26)), '#9aa3a8');
}
// Simit arabası: kırmızı gövde, camlı vitrin, içinde simitler, şemsiye ve satıcı
function cart(vc, glassVc, P, rnd) {
  const red = '#b3121b';
  vc.add(G.box, mul(P, B(0, 0.62, 0, 0.74, 0.5, 1.5)), red);
  vc.add(G.box, mul(P, B(0, 0.88, 0, 0.8, 0.04, 1.56)), '#e8e2d6');
  vc.add(G.box, mul(P, B(0, 0.34, 0, 0.66, 0.04, 1.4)), '#6d1010');
  for (const s of [-1, 1]) {
    vc.add(G.cyl16, mul(P, B(s * 0.42, 0.28, -0.35, 0.28, 0.06, 0.28, 0, 0, Math.PI / 2)), '#1a1a1a');
    vc.add(G.cyl10, mul(P, B(s * 0.45, 0.28, -0.35, 0.1, 0.03, 0.1, 0, 0, Math.PI / 2)), '#c9c9c9');
    vc.add(G.box, mul(P, B(s * 0.3, 0.86, 0.95, 0.03, 0.03, 0.5, 0, 0.25)), '#c9c9c9'); // itme kolu
  }
  vc.add(G.box, mul(P, B(0, 0.98, 1.17, 0.64, 0.03, 0.03)), '#c9c9c9');
  vc.add(G.box, mul(P, B(0, 0.2, 0.55, 0.05, 0.4, 0.05)), '#555'); // ayak
  // vitrin çerçevesi
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) vc.add(G.box, mul(P, B(x * 0.36, 1.1, z * 0.66, 0.03, 0.42, 0.03)), '#e8e2d6');
  vc.add(G.box, mul(P, B(0, 1.32, 0, 0.76, 0.05, 1.38)), red);
  glassVc.add(G.box, mul(P, B(0, 1.1, 0, 0.7, 0.4, 1.3)), '#ffffff');
  // simitler: iki raf
  const sim = '#b8692a';
  for (let lay = 0; lay < 2; lay++) for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    vc.add(G.torus, mul(P, B((j - 0.5) * 0.3, 0.95 + lay * 0.17, (i - 1) * 0.36, 0.085, 0.085, 0.085, 0, Math.PI / 2 - 0.25)), sim);
  }
  // şemsiye
  vc.add(G.cyl6, mul(P, B(0.3, 1.75, -0.55, 0.02, 1.0, 0.02)), '#ccc');
  vc.add(G.cone8, mul(P, B(0.3, 2.3, -0.55, 0.95, 0.32, 0.95)), rnd() < 0.5 ? '#c1121f' : '#f1f1f1');
  // satıcı
  person(vc, mul(P, B(0.78, 0, 0.15, 1, 1, 1, -Math.PI / 2)), rnd, { arms: 'down', cap: rnd() < 0.4 });
}
// Kestaneci: kömür mangalında közlenen kestaneler, kâğıt külahlar, küçük baca (kış sokağının kokusu)
function cartBody(vc, P, col, trim) {
  vc.add(G.box, mul(P, B(0, 0.62, 0, 0.74, 0.5, 1.5)), col);
  vc.add(G.box, mul(P, B(0, 0.88, 0, 0.8, 0.04, 1.56)), trim);
  vc.add(G.box, mul(P, B(0, 0.34, 0, 0.66, 0.04, 1.4)), '#2a2a2a');
  for (const s of [-1, 1]) {
    vc.add(G.cyl16, mul(P, B(s * 0.42, 0.28, -0.35, 0.28, 0.06, 0.28, 0, 0, Math.PI / 2)), '#1a1a1a');
    vc.add(G.cyl10, mul(P, B(s * 0.45, 0.28, -0.35, 0.1, 0.03, 0.1, 0, 0, Math.PI / 2)), '#c9c9c9');
    vc.add(G.box, mul(P, B(s * 0.3, 0.86, 0.95, 0.03, 0.03, 0.5, 0, 0.25)), '#c9c9c9');
  }
  vc.add(G.box, mul(P, B(0, 0.98, 1.17, 0.64, 0.03, 0.03)), '#c9c9c9');
  vc.add(G.box, mul(P, B(0, 0.2, 0.55, 0.05, 0.4, 0.05)), '#555');
}
function kestaneCart(vc, coal, P, rnd, smoke) {
  cartBody(vc, P, '#8c1c13', '#f1e6cf');
  // mangal: siyah tava, ızgara teli, altında kor
  vc.add(G.cyl16, mul(P, B(0, 0.97, -0.25, 0.36, 0.12, 0.36)), '#1b1b1b');
  vc.add(G.cyl16, mul(P, B(0, 1.035, -0.25, 0.33, 0.01, 0.33)), '#3a3a3a');
  for (let k = 0; k < 7; k++) coal.add(G.sphLo, mul(P, B((rnd() - 0.5) * 0.4, 0.99, -0.25 + (rnd() - 0.5) * 0.4, 0.06, 0.03, 0.06)), rnd() < 0.5 ? '#ff6a1a' : '#ffb347');
  for (let k = 0; k < 22; k++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.27;
    vc.add(G.sphLo, mul(P, B(Math.cos(a) * r, 1.065, -0.25 + Math.sin(a) * r, 0.042, 0.03, 0.036, rnd() * 3)), rnd() < 0.3 ? '#3b1d0e' : '#6b3a1e');
  }
  // küçük baca + şapka
  vc.add(G.cyl10, mul(P, B(0.28, 1.35, -0.55, 0.045, 0.7, 0.045)), '#444');
  vc.add(G.cone8, mul(P, B(0.28, 1.74, -0.55, 0.1, 0.08, 0.1)), '#333');
  smoke.push(new THREE.Vector3(0.28, 1.8, -0.55).applyMatrix4(P), new THREE.Vector3(0, 1.15, -0.25).applyMatrix4(P));
  // kâğıt külah yığını ve terazi
  for (let k = 0; k < 6; k++) vc.add(G.cone8, mul(P, B(-0.18 + (k % 3) * 0.12, 1.0 + Math.floor(k / 3) * 0.05, 0.45, 0.05, 0.16, 0.05, 0, Math.PI)), '#f4efe2');
  vc.add(G.cyl16, mul(P, B(0.16, 0.95, 0.42, 0.12, 0.02, 0.12)), '#b9b9b9');
  // tente
  vc.add(G.box, mul(P, B(0, 1.95, 0, 0.9, 0.05, 1.7, 0, 0.08)), '#c1121f');
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) vc.add(G.box, mul(P, B(x * 0.4, 1.42, z * 0.78, 0.025, 1.05, 0.025)), '#c9c9c9');
  person(vc, mul(P, B(0.78, 0, 0.05, 1, 1, 1, -Math.PI / 2)), rnd, { arms: 'front', cap: true });
}
// Mısırcı: kaynayan kazanda haşlanmış, ızgarada közlenmiş mısır
function misirCart(vc, coal, P, rnd, smoke) {
  cartBody(vc, P, '#1f4e8c', '#f2c200');
  vc.add(G.cyl16, mul(P, B(0, 1.08, -0.35, 0.26, 0.38, 0.26)), '#c8ccd0'); // kazan
  vc.add(G.cyl16, mul(P, B(0, 1.27, -0.35, 0.24, 0.01, 0.24)), '#e7ecef');
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    vc.add(G.cyl10, mul(P, B(Math.cos(a) * 0.13, 1.32, -0.35 + Math.sin(a) * 0.13, 0.035, 0.12, 0.035, 0, Math.cos(a) * 0.25, -Math.sin(a) * 0.25)), '#f4c430');
  }
  smoke.push(new THREE.Vector3(0, 1.4, -0.35).applyMatrix4(P));
  // ızgara: közlenmiş mısırlar
  vc.add(G.box, mul(P, B(0, 0.95, 0.32, 0.6, 0.06, 0.55)), '#1b1b1b');
  for (let k = 0; k < 4; k++) coal.add(G.box, mul(P, B((k - 1.5) * 0.12, 0.985, 0.32, 0.08, 0.02, 0.4)), '#ff7a24');
  for (let k = 0; k < 5; k++) vc.add(G.cyl10, mul(P, B((k - 2) * 0.11, 1.02, 0.32, 0.034, 0.2, 0.034, 0, Math.PI / 2)), k % 2 ? '#d9a227' : '#b8801c');
  vc.add(G.box, mul(P, B(0, 1.95, 0, 0.9, 0.05, 1.7, 0, 0.08)), '#f2c200');
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) vc.add(G.box, mul(P, B(x * 0.4, 1.42, z * 0.78, 0.025, 1.05, 0.025)), '#c9c9c9');
  person(vc, mul(P, B(0.78, 0, 0.05, 1, 1, 1, -Math.PI / 2)), rnd, { arms: 'down', cap: rnd() < 0.5 });
}
// Balıkçı: rıhtım korkuluğuna dönük, olta suya uzanır
function fisher(vc, P, rnd, lines, sit) {
  const h = person(vc, P, rnd, { sit, arms: 'front' });
  const a = new THREE.Vector3(0, h.handY, h.handZ).applyMatrix4(P);
  const tip = new THREE.Vector3((rnd() - 0.5) * 0.6, h.handY + 1.6 + rnd() * 0.6, h.handZ + 2.9).applyMatrix4(P);
  const len = a.distanceTo(tip);
  const rod = new THREE.CylinderGeometry(0.006, 0.016, len, 5);
  rod.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip.clone().sub(a).normalize());
  vc.add(rod, new THREE.Matrix4().compose(a, q, new THREE.Vector3(1, 1, 1)), '#2b2b2b');
  lines.push(tip.x, tip.y, tip.z, tip.x, M.WATER_Y + 0.05, tip.z);
  // kova
  vc.add(G.cyl10, mul(P, B(0.42, 0.16, -0.05, 0.13, 0.3, 0.13)), rnd() < 0.5 ? '#2563eb' : '#e5e7eb');
}
// Çay bahçesi: saksılarla çevrili, masa-tabure-şemsiye, çay bardakları, ip ışıklar, çay ocağı
function teaGarden(vc, glowVc, P, rnd, p, signs) {
  const L = p.len;
  // saksılar: yol tarafı (-z) ve iki uç, ortada giriş boşluğu
  const planter = (x, z, len, ry) => {
    vc.add(G.box, mul(P, B(x, 0.28, z, len, 0.56, 0.5, ry)), '#8b5e3c');
    vc.add(G.box, mul(P, B(x, 0.58, z, len - 0.04, 0.04, 0.44, ry)), '#4a3426');
    const n = Math.max(1, Math.floor(len / 0.7));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5;
      const lx = x + (ry ? 0 : t * len), lz = z + (ry ? t * len : 0);
      vc.add(G.ico, mul(P, B(lx - 0.1, 0.72, lz, 0.2, 0.17, 0.19, i)), ['#4f8a3c', '#5e9a46', '#447a35'][i % 3]);
      vc.add(G.ico, mul(P, B(lx + 0.12, 0.7, lz + 0.05, 0.17, 0.14, 0.16, i * 2)), ['#5e9a46', '#447a35', '#6aa64f'][i % 3]);
      if (i % 2 === 0) vc.add(G.sphLo, mul(P, B(lx + 0.08, 0.95, lz, 0.06, 0.06, 0.06)), ['#e63946', '#f4a261', '#ffafcc', '#ffffff'][(i / 2) % 4 | 0]);
    }
  };
  planter(-L / 4 - 1.2, -2.7, L / 2 - 2.4, 0);
  planter(L / 4 + 1.2, -2.7, L / 2 - 2.4, 0);
  planter(-L / 2 + 0.25, -0.6, 4.2, Math.PI / 2);
  planter(L / 2 - 0.25, -0.6, 4.2, Math.PI / 2);
  // masalar
  const cols = 6, glass = '#c0461a';
  const poles = [];
  for (let c = 0; c < cols; c++) for (let r = 0; r < 2; r++) {
    const x = -L / 2 + 2.6 + c * ((L - 5.2) / (cols - 1)), z = -1.25 + r * 2.1;
    vc.add(G.box, mul(P, B(x, 0.52, z, 0.62, 0.04, 0.62)), '#a8743f');
    for (const [a, b2] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) vc.add(G.box, mul(P, B(x + a * 0.26, 0.26, z + b2 * 0.26, 0.035, 0.52, 0.035)), '#6b4a2b');
    for (let k = 0; k < 3; k++) {
      const ang = k * 2.1 + rnd();
      const sx = x + Math.cos(ang) * 0.55, sz = z + Math.sin(ang) * 0.55;
      vc.add(G.box, mul(P, B(sx, 0.36, sz, 0.3, 0.04, 0.3, ang)), rnd() < 0.5 ? '#2b6e4f' : '#8b2e2e');
      for (const [a, b2] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) vc.add(G.box, mul(P, B(sx + a * 0.12, 0.18, sz + b2 * 0.12, 0.025, 0.36, 0.025)), '#3a2a1a');
    }
    // ince belli çay bardakları + kırmızı tabaklar
    for (let k = 0; k < 2; k++) {
      const gx = x + (k ? 0.14 : -0.12), gz = z + (k ? -0.1 : 0.12);
      vc.add(G.cyl10, mul(P, B(gx, 0.548, gz, 0.06, 0.012, 0.06)), '#b91c1c');
      vc.add(G.cyl6, mul(P, B(gx, 0.6, gz, 0.026, 0.085, 0.026)), glass);
    }
    if ((c + r) % 2 === 0) {
      vc.add(G.cyl6, mul(P, B(x, 1.3, z, 0.03, 2.6, 0.03)), '#d9d4c8');
      vc.add(G.cone12, mul(P, B(x, 2.45, z, 1.35, 0.5, 1.35)), (c % 2) ? '#7a1f1f' : '#efe6d2');
      poles.push([x, z]);
    }
  }
  // ip ışıklar: direkler arası sarkan ampuller
  for (let i = 1; i < poles.length; i++) {
    const [ax, az] = poles[i - 1], [bx, bz] = poles[i];
    for (let k = 1; k < 6; k++) {
      const t = k / 6, sag = Math.sin(t * Math.PI) * 0.35;
      glowVc.add(G.sphLo, mul(P, B(ax + (bx - ax) * t, 2.55 - sag, az + (bz - az) * t, 0.045, 0.06, 0.045)), '#ffd58a');
    }
  }
  // çay ocağı kulübesi (bir uçta)
  const kx = L / 2 - 2.2;
  vc.add(G.box, mul(P, B(kx, 1.15, 1.4, 2.2, 2.3, 1.6)), '#f2ead8');
  vc.add(G.box, mul(P, B(kx, 2.42, 1.4, 2.6, 0.12, 2.0)), '#7a1f1f');
  vc.add(G.box, mul(P, B(kx, 0.95, 0.55, 2.0, 0.08, 0.4)), '#8b5e3c'); // tezgâh
  vc.add(G.cyl10, mul(P, B(kx - 0.5, 1.2, 0.62, 0.12, 0.42, 0.12)), '#c9c9c9'); // semaver
  vc.add(G.cyl10, mul(P, B(kx - 0.5, 1.48, 0.62, 0.07, 0.14, 0.07)), '#c9c9c9');
  signs.push({ P: mul(P, B(kx, 2.1, 0.58, 1.8, 0.42, 1, Math.PI)), text: 'ÇAY OCAĞI', bg: '#2d6a4f', fg: '#fff' });
  // giriş tabelası (yol tarafına bakar)
  vc.add(G.box, mul(P, B(-1.1, 1.3, -2.75, 0.08, 2.6, 0.08)), '#3a2a1a');
  vc.add(G.box, mul(P, B(1.1, 1.3, -2.75, 0.08, 2.6, 0.08)), '#3a2a1a');
  signs.push({ P: mul(P, B(0, 2.45, -2.8, 2.5, 0.55, 1, Math.PI)), text: `${p.name.toLocaleUpperCase('tr-TR')} ÇAY BAHÇESİ`, bg: '#7a1f1f', fg: '#ffe9b0' });
}
// Kayık gövdesi: kutu bölütlerini uçlarda sivrilt, uçları kaldır (baş ve kıç)
function hullGeo() {
  const g = new THREE.BoxGeometry(1, 1, 1, 2, 2, 12);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) * 2; // -1..1
    const taper = Math.pow(1 - Math.abs(z) ** 2.2, 0.55);
    const y = p.getY(i);
    const bottom = y < 0 ? 0.55 + 0.45 * taper : 1; // alt kısım daha dar (V)
    p.setX(i, p.getX(i) * Math.max(0.02, taper) * bottom);
    p.setY(i, y + (y > 0 ? 0.25 * z * z : 0.12 * z * z));
  }
  g.computeVertexNormals();
  return g;
}
const HULL = hullGeo();
// Balık ekmek teknesi: süslü kayık, tente, ızgara, tabela
function balikEkmek(vc, P, signs) {
  vc.add(HULL, mul(P, B(0, 0.35, 0, 2.6, 1.2, 8.2)), '#1e3a8a');
  vc.add(HULL, mul(P, B(0, 0.72, 0, 2.66, 0.18, 8.3)), '#d4a017');
  vc.add(G.box, mul(P, B(0, 0.95, 0, 2.5, 0.12, 7.0)), '#d4a017');
  vc.add(G.box, mul(P, B(0, 0.7, 0, 2.48, 0.22, 7.2)), '#b91c1c');
  vc.add(G.box, mul(P, B(0, 1.05, 0, 2.2, 0.1, 6.6)), '#8b5e3c');
  vc.add(G.box, mul(P, B(0, 1.6, -0.6, 1.4, 0.9, 2.0)), '#2b2b2b'); // ızgara
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) vc.add(G.box, mul(P, B(x * 1.05, 2.1, z * 2.6, 0.06, 2.0, 0.06)), '#d4a017');
  vc.add(G.box, mul(P, B(0, 3.12, 0, 2.5, 0.08, 5.6)), '#b91c1c');
  vc.add(G.box, mul(P, B(0, 3.18, 0, 2.3, 0.06, 5.4)), '#d4a017');
  signs.push({ P: mul(P, B(1.3, 2.85, 0, 1, 0.5, 3.2, Math.PI / 2)), text: 'BALIK EKMEK', bg: '#d4a017', fg: '#7a1010' });
  signs.push({ P: mul(P, B(-1.3, 2.85, 0, 1, 0.5, 3.2, -Math.PI / 2)), text: 'BALIK EKMEK', bg: '#d4a017', fg: '#7a1010' });
}
// Kalça çatı (sırt + dört eğimli yüz)
function hipRoofGeo(L, D, H) {
  const r = Math.max(0, (L - D) / 2);
  const v = [
    [-L / 2, 0, -D / 2], [L / 2, 0, -D / 2], [L / 2, 0, D / 2], [-L / 2, 0, D / 2], [-r, H, 0], [r, H, 0],
  ];
  const tri = [[0, 4, 5], [0, 5, 1], [1, 5, 2], [2, 5, 4], [2, 4, 3], [3, 4, 0]];
  const pos = [];
  for (const t of tri) for (const i of t) pos.push(...v[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // yüzler dışa baksın: sarma sırasını kontrol et
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(p, i), b = new THREE.Vector3().fromBufferAttribute(p, i + 1), c = new THREE.Vector3().fromBufferAttribute(p, i + 2);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    const cen = a.clone().add(b).add(c).multiplyScalar(1 / 3);
    if (n.dot(new THREE.Vector3(cen.x, cen.y - H * 0.3, cen.z)) < 0) { p.setXYZ(i + 1, c.x, c.y, c.z); p.setXYZ(i + 2, b.x, b.y, b.z); }
  }
  g.computeVertexNormals();
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / 3; uv[i * 2 + 1] = (p.getZ(i) + p.getY(i)) / 3; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// ======================================================================
export function buildIstanbul(root, world, mats, quality) {
  const low = quality === 'low';
  const rnd = mulberry32(34);
  const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.04 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xdfeff7, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.25, depthWrite: false, vertexColors: true });
  const glowMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, emissive: 0xffc068, emissiveIntensity: 0, roughness: 0.4 });
  const lineMat = new THREE.LineBasicMaterial({ color: 0xd9dde0, transparent: true, opacity: 0.45 });
  const chunks = new Map();
  const chunk = (x, z) => {
    const k = (x < M.xc(z) ? 'w' : 'e') + Math.floor((z + 520) / 260);
    if (!chunks.has(k)) chunks.set(k, { vc: new VC(), glass: new VC(), glow: new VC() });
    return chunks.get(k);
  };
  const lines = [];
  const signs = [];
  const coalVc = new VC(), smokeSrc = [];
  const cats = [];
  const yalis = [];
  for (const p of M.props) {
    const P = mtx(p.x, 0, p.z, p.ang);
    const r = mulberry32(Math.floor((p.seed || 0.5) * 1e6));
    if (p.type === 'yali') { yalis.push(p); continue; }
    if (p.type === 'cat') { cats.push(p); continue; }
    const ch = chunk(p.x, p.z);
    if (p.type === 'bench') bench(ch.vc, P, r);
    else if (p.type === 'bin') bin(ch.vc, P);
    else if (p.type === 'cart') {
      // tezgâh çeşidi: simit, kestane (kış), mısır — yerleşimi değiştirmeden, tohumdan seçilir
      const vsel = ((p.seed || 0.5) * 7919) % 1;
      const kind = vsel < 0.42 ? 'simit' : vsel < 0.74 ? 'kestane' : 'misir';
      const lab = { simit: ['SİMİT', '#b3121b', '#fff'], kestane: ['KESTANE', '#7a1f1f', '#ffe9b0'], misir: ['MISIR', '#f2c200', '#7a1010'] }[kind];
      if (kind === 'simit') cart(ch.vc, ch.glass, P, r);
      else if (kind === 'kestane') kestaneCart(ch.vc, coalVc, P, r, smokeSrc);
      else misirCart(ch.vc, coalVc, P, r, smokeSrc);
      signs.push({ P: mul(P, B(0.38, 0.62, 0, 1, 0.3, 1.0, Math.PI / 2)), text: lab[0], bg: lab[1], fg: lab[2] });
      signs.push({ P: mul(P, B(-0.38, 0.62, 0, 1, 0.3, 1.0, -Math.PI / 2)), text: lab[0], bg: lab[1], fg: lab[2] });
    } else if (p.type === 'fisher') { if (!low || r() < 0.5) fisher(ch.vc, P, r, lines, p.sit); }
    else if (p.type === 'tea') teaGarden(ch.vc, ch.glow, P, r, p, signs);
    else if (p.type === 'balikEkmek') balikEkmek(ch.vc, mtx(p.x, M.WATER_Y + 0.2, p.z, p.ang), signs);
  }
  // korlar: her zaman hafif parlar
  coalVc.build(new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xff5a10, emissiveIntensity: 1.4, roughness: 0.9 }), root, false);
  // kestane ve mısır dumanı: kameraya yakın tezgâhlardan yükselen yumuşak duman
  if (smokeSrc.length) {
    const NP = low ? 60 : 160;
    const pos = new Float32Array(NP * 3), life = new Float32Array(NP).fill(1), vel = new Float32Array(NP * 3);
    for (let i = 0; i < NP; i++) pos[i * 3 + 1] = -50;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aLife', new THREE.BufferAttribute(life, 1));
    const sm = new THREE.ShaderMaterial({
      uniforms: { uBright: { value: 1 } }, transparent: true, depthWrite: false,
      vertexShader: 'attribute float aLife; varying float vL; void main(){ vL = aLife; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = min(120.0, (0.35 + aLife * 1.4) * 520.0 / max(1.0, -mv.z)); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vL; uniform float uBright; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; if (r > 1.0) discard; float a = (1.0 - r * r) * (1.0 - vL) * 0.2 * smoothstep(0.0, 0.1, vL); gl_FragColor = vec4(vec3(0.78, 0.77, 0.75) * uBright, a); }',
    });
    const pts = new THREE.Points(geo, sm); pts.frustumCulled = false; root.add(pts);
    let nxt = 0, acc = 0;
    world.updaters.push((dt, t, focus) => {
      if (!focus) return;
      sm.uniforms.uBright.value = 0.35 + 0.65 * (1 - (world.nightAmt || 0));
      acc += dt;
      if (acc > 0.09) {
        acc = 0;
        for (const s of smokeSrc) {
          if (Math.abs(s.x - focus.x) > 90 || Math.abs(s.z - focus.z) > 90) continue;
          const i = nxt; nxt = (nxt + 1) % NP;
          pos[i * 3] = s.x + (Math.random() - 0.5) * 0.1; pos[i * 3 + 1] = s.y; pos[i * 3 + 2] = s.z + (Math.random() - 0.5) * 0.1;
          vel[i * 3] = (Math.random() - 0.5) * 0.25 + (world.wind ? world.wind.x * world.wind.g * 2.5 : 0); vel[i * 3 + 1] = 0.55 + Math.random() * 0.3; vel[i * 3 + 2] = (Math.random() - 0.5) * 0.25 + (world.wind ? world.wind.z * world.wind.g * 2.5 : 0);
          life[i] = 0;
        }
      }
      for (let i = 0; i < NP; i++) {
        if (life[i] >= 1) continue;
        life[i] = Math.min(1, life[i] + dt / 3.2);
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        vel[i * 3] += Math.sin(t * 1.3 + i) * dt * 0.08;
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.aLife.needsUpdate = true;
    });
  }
  for (const [k, ch] of chunks) {
    const z = (+k.slice(1) + 0.5) * 260 - 520, x = k[0] === 'w' ? M.shoreW(z) : M.shoreE(z);
    for (const m of [ch.vc.build(propMat, root, !low), ch.glass.build(glassMat, root, false), ch.glow.build(glowMat, root, false)]) world.lodAt(m, x, z, 460);
  }
  if (lines.length) {
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    root.add(new THREE.LineSegments(lg, lineMat));
  }
  // Tabelalar: aynı yazılar tek dokuyu paylaşır
  {
    const byText = new Map();
    for (const s of signs) { const k = s.text + s.bg; if (!byText.has(k)) byText.set(k, { s, list: [] }); byText.get(k).list.push(s.P); }
    const plane = new THREE.PlaneGeometry(1, 1);
    for (const { s, list } of byText.values()) {
      const tex = signBoard(s.text, s.bg, s.fg, 512, 128);
      const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6, side: THREE.DoubleSide });
      world.signMats = world.signMats || []; world.signMats.push(mat);
      const geos = list.map((P) => plane.clone().applyMatrix4(P));
      const m = new THREE.Mesh(mergeGeometries(geos, false), mat);
      geos.forEach((g) => g.dispose());
      root.add(m);
    }
  }
  // ---------- YALILAR ----------
  {
    const facCache = new Map();
    const facMat = (hex) => {
      if (!facCache.has(hex)) { const f = yaliFacade(hex); facCache.set(hex, new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.em, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85 })); }
      return facCache.get(hex);
    };
    const groups = new Map(); // malzeme → geometriler
    const addG = (mat, geo, m) => { const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(m); if (!groups.has(mat)) groups.set(mat, []); groups.get(mat).push(g); };
    const stone = mats.stone, tile = mats.tile || mats.roof;
    const vcY = new VC();
    // Kutu yüzleri: cephe dokusu ölçekli UV
    const facadeBox = (L, D, H) => {
      const g = new THREE.BoxGeometry(L, H, D);
      const uv = g.attributes.uv, pos = g.attributes.position, nor = g.attributes.normal;
      for (let i = 0; i < uv.count; i++) {
        const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i));
        const along = nx > 0.5 ? pos.getZ(i) : pos.getX(i);
        if (ny > 0.5) { uv.setXY(i, 0, 0); continue; }
        uv.setXY(i, (along + 50) / 7.2, (pos.getY(i) + H / 2) / 6.4); // 4 pencere = 7.2 m, 2 kat = 6.4 m
      }
      return g;
    };
    for (const y of yalis) {
      const r = mulberry32(Math.floor(y.seed * 1e6));
      const P = mtx(y.x, 0, y.z, y.ang);
      const L = y.len, D = y.depth, H = y.floors * 3.2;
      // taş temel: su seviyesinden rıhtım seviyesine (kayıkhane kemerleriyle)
      addG(stone, new THREE.BoxGeometry(L, -M.WATER_Y + 0.6, D), mul(P, B(0, (M.WATER_Y + 0.6) / 2 - 0.3 + 0.3, D / 2 - 0.6, 1, 1, 1)));
      const nArch = Math.max(2, Math.floor(L / 5));
      for (let i = 0; i < nArch; i++) {
        const sh = new THREE.Shape(); const w = 1.6;
        sh.moveTo(-w, 0); sh.lineTo(-w, 2.2); sh.absarc(0, 2.2, w, Math.PI, 0, true); sh.lineTo(w, 0); sh.closePath();
        const ag = new THREE.ShapeGeometry(sh, 8);
        vcY.add(ag, mul(P, B((i - (nArch - 1) / 2) * (L / nArch), M.WATER_Y - 0.4, D - 0.58, 1, 1, 1)), '#0d1014');
      }
      // ev gövdesi
      const fm = facMat(y.color);
      addG(fm, facadeBox(L, D - 0.6, H), mul(P, B(0, H / 2 + 0.3, D / 2 - 0.3, 1, 1, 1)));
      // su cephesinde cumba (üst katlar)
      const cw = Math.min(L * 0.38, 6.4), cd = 1.1, ch0 = 3.4;
      addG(fm, facadeBox(cw, cd, H - ch0 + 0.3), mul(P, B(0, ch0 + (H - ch0 + 0.3) / 2, D - 0.6 + cd / 2, 1, 1, 1)));
      for (const s of [-1, 1]) vcY.add(G.box, mul(P, B(s * (cw / 2 - 0.2), ch0 - 0.35, D - 0.6 + cd / 2, 0.18, 0.7, cd * 0.9, 0, 0.6 * -0)), '#f2ede2'); // konsollar
      // kat silmeleri ve saçak
      for (let f = 1; f < y.floors; f++) vcY.add(G.box, mul(P, B(0, 0.3 + f * 3.2, D / 2 - 0.3, L + 0.12, 0.14, D - 0.45)), '#f2ede2');
      vcY.add(G.box, mul(P, B(0, H + 0.38, D / 2 - 0.3, L + 1.6, 0.16, D + 1.0)), '#e8e2d4');
      // kalça çatı (geniş saçak)
      addG(tile, hipRoofGeo(L + 1.6, D + 1.0, 3.4 + r() * 0.8), mul(P, B(0, H + 0.46, D / 2 - 0.3, 1, 1, 1)));
      // bacalar
      for (const s of [-1, 1]) vcY.add(G.box, mul(P, B(s * L * 0.28, H + 2.2, D * 0.45, 0.5, 1.6, 0.5)), '#b45a3c');
      // su önünde taş iskele ve bağlı kayık
      vcY.add(G.box, mul(P, B(0, M.WATER_Y + 0.25, D + 1.2, L * 0.6, 0.5, 2.4)), '#9b968c');
      vcY.add(HULL, mul(P, B(L * 0.25, M.WATER_Y + 0.15, D + 3.4, 1.3, 0.55, 4.6, Math.PI / 2 + 0.1)), r() < 0.5 ? '#f1f1f1' : '#1e5aa8');
      // kara tarafı kapı ve saçak altı
      vcY.add(G.box, mul(P, B(0, 1.4, -0.62, 1.4, 2.4, 0.1)), '#5a3a22');
      vcY.add(G.box, mul(P, B(0, 2.75, -0.8, 2.0, 0.1, 0.6)), '#e8e2d4');
    }
    for (const [mat, geos] of groups) {
      const m = new THREE.Mesh(mergeGeometries(geos, false), mat);
      geos.forEach((g) => g.dispose());
      m.castShadow = !low; m.receiveShadow = true; root.add(m);
    }
    vcY.build(propMat, root, !low);
    world.yaliMats = [...facCache.values()];
  }
  // ---------- KEDİLER (yaklaşınca kaçar) ----------
  let catMesh = null;
  const catState = [];
  if (cats.length) {
    const vc = new VC();
    const I = new THREE.Matrix4();
    vc.add(G.sph, B(0, 0.15, -0.03, 0.11, 0.14, 0.17, 0, -0.5), '#ffffff'); // gövde (oturuş)
    vc.add(G.sph, B(0, 0.12, 0.08, 0.08, 0.1, 0.08), '#ffffff'); // göğüs
    vc.add(G.sph, B(0, 0.29, 0.1, 0.075, 0.068, 0.07), '#ffffff'); // baş
    vc.add(G.sph, B(0, 0.275, 0.165, 0.032, 0.026, 0.025), '#f3e8e0'); // ağız
    vc.add(G.sph, B(0, 0.283, 0.188, 0.008, 0.007, 0.006), '#d48a8a'); // burun
    for (const s of [-1, 1]) {
      vc.add(G.cone8, B(s * 0.04, 0.36, 0.09, 0.025, 0.05, 0.02, 0, 0, -s * 0.25), '#ffffff'); // kulak
      vc.add(G.sph, B(s * 0.03, 0.3, 0.163, 0.012, 0.012, 0.006), '#1b2b12'); // göz
      vc.add(G.box, B(s * 0.04, 0.05, 0.11, 0.03, 0.1, 0.03), '#ffffff'); // ön ayak
    }
    const tail = new THREE.TorusGeometry(0.11, 0.018, 5, 10, Math.PI * 1.2);
    vc.add(tail, B(0.0, 0.03, -0.12, 1, 1, 1, Math.PI / 2, Math.PI / 2), '#ffffff');
    const geo = mergeGeometries(vc.geos, false); vc.geos.forEach((g) => g.dispose());
    const catMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    catMesh = new THREE.InstancedMesh(geo, catMat, cats.length);
    catMesh.castShadow = false;
    const furs = ['#e08a3a', '#2a2a2a', '#d9d4cc', '#8a7a68', '#b8763a', '#f4f1ea', '#6b5f55', '#c9a27a'];
    cats.forEach((c, i) => {
      catMesh.setColorAt(i, new THREE.Color(furs[i % furs.length]));
      catState.push({ x: c.x, z: c.z, ang: c.ang, run: 0, vx: 0, vz: 0, bob: Math.random() * 6, s: 0.95 + (c.seed || 0.5) * 0.3 });
    });
    catMesh.instanceColor.needsUpdate = true;
    const m0 = new THREE.Matrix4(), q0 = new THREE.Quaternion();
    catState.forEach((c, i) => { q0.setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.ang); m0.compose(new THREE.Vector3(c.x, 0.02, c.z), q0, new THREE.Vector3(c.s, c.s, c.s)); catMesh.setMatrixAt(i, m0); });
    catMesh.instanceMatrix.needsUpdate = true;
    catMesh.computeBoundingSphere();
    root.add(catMesh);
    void I;
  }
  const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), pv = new THREE.Vector3();
  let catT = 0;
  world.updaters.push((dt, t, focus) => {
    const n = world.nightAmt || 0;
    glowMat.emissiveIntensity = n * 3.2;
    if (world.signMats) for (const m of world.signMats) m.emissiveIntensity = n * 0.55;
    if (world.yaliMats) for (const m of world.yaliMats) m.emissiveIntensity = n * 0.9;
    if (!catMesh || !focus) return;
    catT += dt;
    const fx = focus.x, fz = focus.z, fsp = Math.hypot(focus.vx || 0, focus.vz || 0);
    let dirty = false;
    for (let i = 0; i < catState.length; i++) {
      const c = catState[i];
      const dx = c.x - fx, dz = c.z - fz, d2 = dx * dx + dz * dz;
      if (d2 > 3600 && c.run <= 0) continue; // uzaktakiler durur
      if (c.run <= 0 && d2 < (fsp > 3 ? 100 : 16)) {
        // kaç: araçtan uzağa, biraz yana
        const d = Math.sqrt(d2) || 1;
        let ax = dx / d, az = dz / d; const side = (i % 2 ? 1 : -1) * 0.6;
        const rx = ax - az * side, rz = az + ax * side, l = Math.hypot(rx, rz);
        c.vx = rx / l * 6.5; c.vz = rz / l * 6.5; c.run = 1.3;
      }
      if (c.run > 0) {
        c.run -= dt;
        const nx = c.x + c.vx * dt, nz = c.z + c.vz * dt;
        if (M.sdfAt(nx, nz) < 0.25 || M.isWaterXZ(nx, nz)) { const t0 = c.vx; c.vx = -c.vz; c.vz = t0; c.run = Math.min(c.run, 0.3); }
        else { c.x = nx; c.z = nz; }
        if (M.isWaterXZ(c.x, c.z)) { c.x -= c.vx * dt * 2; c.z -= c.vz * dt * 2; }
        c.ang = Math.atan2(c.vx, c.vz);
        c.bob += dt * 18;
        dirty = true;
        c.was = true;
      } else if (c.was) { c.was = false; dirty = true; }
    }
    if (!dirty) return;
    for (let i = 0; i < catState.length; i++) {
      const c = catState[i];
      const running = c.run > 0;
      e.set(running ? 0.55 : 0, c.ang, 0, 'YXZ'); q.setFromEuler(e);
      sc.set(c.s, c.s * (running ? 0.8 : 1), c.s * (running ? 1.25 : 1));
      pv.set(c.x, (running ? Math.abs(Math.sin(c.bob)) * 0.08 : 0) + 0.02, c.z);
      mm.compose(pv, q, sc); catMesh.setMatrixAt(i, mm);
    }
    catMesh.instanceMatrix.needsUpdate = true;
  });
}

// Yalı bölgelerinde rıhtım korkuluğu olmasın
export function inYaliFootprint(side, z) {
  for (const p of M.props) if (p.type === 'yali' && p.side === side && Math.abs(z - p.z) < p.len / 2 + 0.5) return true;
  return false;
}
