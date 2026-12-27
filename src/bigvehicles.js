// İstanbul'un büyük araçları: İETT belediye otobüsü (yeni kırmızı ve 2012'den beri kullanılan sarı-beyaz damalı tasarım)
// ve sarı damalı şeritli dolmuş. Gövde tek bir doku atlasıyla, ayrıntılar köşe renkli tek malzemeyle çizilir.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mtx } from './geom.js';

const _c = new THREE.Color();
function vcAdd(list, geo, m, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  g.applyMatrix4(m);
  _c.set(hex);
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  list.push(g);
}
const detailMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 });

// Kutu UV'lerini atlas bölgelerine eşle. BoxGeometry yüz sırası: +x, -x, +y, -y, +z, -z (her biri 4 köşe)
function atlasBox(L, H, W, regions) {
  const g = new THREE.BoxGeometry(W, H, L);
  const uv = g.attributes.uv;
  const order = ['left', 'right', 'roof', 'bottom', 'front', 'rear']; // yerel +x = sol taraf (Türkiye'de kapılar sağda)
  for (let f = 0; f < 6; f++) {
    const r = regions[order[f]];
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      let u = uv.getX(i), v = uv.getY(i);
      if (r.flip) u = 1 - u;
      uv.setXY(i, r.u0 + u * (r.u1 - r.u0), r.v0 + v * (r.v1 - r.v0));
    }
  }
  return g;
}
function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const checker = (g, x, y, w, h, s, a, b) => { for (let i = 0; i * s < w; i++) for (let j = 0; j * s < h; j++) { g.fillStyle = (i + j) % 2 ? a : b; g.fillRect(x + i * s, y + j * s, Math.min(s, w - i * s), Math.min(s, h - j * s)); } };

// ---------- OTOBÜS ----------
// Atlas: 1024x1024, 4 satır x 256 px: sağ yan (kapılı), sol yan, ön+arka, tavan
function busAtlas(style, glow) {
  return canvas(1024, 1024, (g) => {
    const L = 12, H = 3.1, px = 1024 / L, py = 256 / H;
    const Y = (m, row) => row * 256 + (256 - m * py); // metre (alttan) → piksel
    const body = style === 'red' ? '#c8102e' : '#f5f2e8';
    for (let row = 0; row < 2; row++) {
      const doors = row === 0;
      g.fillStyle = glow ? '#000' : body; g.fillRect(0, row * 256, 1024, 256);
      if (!glow) {
        if (style === 'red') { g.fillStyle = '#f5f2e8'; g.fillRect(0, Y(0.42, row), 1024, 0.42 * py); g.fillStyle = '#8f0b20'; g.fillRect(0, Y(0.47, row), 1024, 0.05 * py); }
        else { g.fillStyle = '#f2b705'; g.fillRect(0, Y(1.0, row), 1024, 0.62 * py); checker(g, 0, Y(1.0, row), 1024, 0.3 * py, 0.3 * py, '#f2b705', '#ffffff'); g.fillStyle = '#f2b705'; g.fillRect(0, Y(3.1, row), 1024, 0.4 * py); }
        g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, Y(0.12, row), 1024, 0.12 * py);
      }
      // pencere bandı
      const wy0 = 1.05, wy1 = 2.6;
      for (let x = 0.4; x < L - 0.4; x += 1.45) {
        const isDoor = doors && [2.3, 6.5, 11.0].some((d) => Math.abs(x - d) < 0.8);
        if (isDoor) continue;
        g.fillStyle = glow ? 'rgba(255,236,200,0.55)' : '#1b232c'; g.fillRect(x * px, Y(wy1, row), 1.32 * px, (wy1 - wy0) * py);
        if (!glow) { g.fillStyle = 'rgba(160,190,210,0.25)'; g.fillRect(x * px + 4, Y(wy1, row) + 4, 0.6 * px, (wy1 - wy0) * py * 0.45); }
      }
      if (doors) for (const d of [2.3, 6.5, 11.0]) {
        g.fillStyle = glow ? 'rgba(255,236,200,0.45)' : '#151b22'; g.fillRect((d - 0.6) * px, Y(2.65, row), 1.2 * px, 2.45 * py);
        if (!glow) { g.fillStyle = '#9aa3ab'; g.fillRect((d - 0.6) * px, Y(2.65, row), 1.2 * px, 4); g.fillRect((d - 0.02) * px, Y(2.65, row), 3, 2.45 * py); }
      }
      if (!glow) { g.fillStyle = '#ffd24a'; g.font = '900 22px Arial'; g.textAlign = 'left'; g.fillText('34 İSTANBUL', 3.4 * px, Y(0.72, row)); }
    }
    // Ön (sol yarı) ve arka (sağ yarı): 512x256, genişlik 2.55 m
    const fx = 512 / 2.55, fY = (m) => 2 * 256 + (256 - m * py);
    g.fillStyle = glow ? '#000' : body; g.fillRect(0, 512, 1024, 256);
    if (!glow) { if (style !== 'red') { g.fillStyle = '#f2b705'; g.fillRect(0, fY(1.0), 1024, 0.62 * py); } else { g.fillStyle = '#f5f2e8'; g.fillRect(0, fY(0.42), 1024, 0.42 * py); } }
    g.fillStyle = glow ? 'rgba(255,240,210,0.35)' : '#18212a'; g.fillRect(0.12 * fx, fY(2.72), 2.31 * fx, 1.75 * py); // ön cam
    g.fillStyle = '#050505'; g.fillRect(0.3 * fx, fY(3.03), 1.95 * fx, 0.27 * py); // LED tabela
    g.fillStyle = glow ? '#ffb020' : '#ff9a1f'; g.font = '900 30px Arial'; g.textAlign = 'center'; g.fillText('BOĞAZ HATTI', 256, fY(2.8));
    g.fillStyle = glow ? '#fff8e0' : '#f4f4f0'; g.fillRect(0.12 * fx, fY(0.75), 0.42 * fx, 0.2 * py); g.fillRect(1.99 * fx, fY(0.75), 0.42 * fx, 0.2 * py); // farlar
    if (!glow) { g.fillStyle = '#2b2b2b'; g.fillRect(0, fY(0.32), 512, 0.32 * py); }
    // arka
    g.fillStyle = glow ? 'rgba(255,240,210,0.25)' : '#18212a'; g.fillRect(512 + 0.4 * fx, fY(2.7), 1.75 * fx, 0.9 * py);
    if (!glow) { g.fillStyle = '#3a3f45'; for (let i = 0; i < 6; i++) g.fillRect(512 + 0.5 * fx, fY(1.6 - i * 0.12), 1.55 * fx, 0.05 * py); }
    g.fillStyle = glow ? '#ff2a2a' : '#b3121b'; g.fillRect(512 + 0.1 * fx, fY(1.3), 0.25 * fx, 0.6 * py); g.fillRect(512 + 2.2 * fx, fY(1.3), 0.25 * fx, 0.6 * py);
    // tavan
    g.fillStyle = glow ? '#000' : (style === 'red' ? '#d9d9d9' : '#e8e4da'); g.fillRect(0, 768, 1024, 256);
  });
}
const busTpl = {};
function busTemplate(style) {
  if (busTpl[style]) return busTpl[style];
  const L = 12, H = 3.1, W = 2.55, R = 0.5;
  const map = busAtlas(style, false), em = busAtlas(style, true);
  const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.45, metalness: 0.15 });
  const q = 1 / 4;
  const body = atlasBox(L, H - 0.25, W, {
    right: { u0: 0, u1: 1, v0: 1 - q, v1: 1, flip: false }, left: { u0: 0, u1: 1, v0: 1 - 2 * q, v1: 1 - q, flip: false },
    front: { u0: 0, u1: 0.5, v0: 1 - 3 * q, v1: 1 - 2 * q }, rear: { u0: 0.5, u1: 1, v0: 1 - 3 * q, v1: 1 - 2 * q },
    roof: { u0: 0, u1: 1, v0: 0, v1: q }, bottom: { u0: 0, u1: 0.05, v0: 0, v1: 0.05 },
  });
  // Atlas satırları alttan değil üstten çizildi: v ekseni ters, düzelt
  body.translate(0, (H - 0.25) / 2 + 0.25, 0);
  const det = [];
  for (const z of [L / 2 - 2.5, -L / 2 + 3.2]) for (const s of [-1, 1]) {
    vcAdd(det, new THREE.CylinderGeometry(R, R, 0.34, 18), mtx(s * (W / 2 - 0.12), R, z, 0, 1, 1, 1, 0, Math.PI / 2), '#141414');
    vcAdd(det, new THREE.CylinderGeometry(R * 0.55, R * 0.55, 0.36, 12), mtx(s * (W / 2 - 0.11), R, z, 0, 1, 1, 1, 0, Math.PI / 2), '#9aa0a6');
  }
  vcAdd(det, new THREE.BoxGeometry(1.9, 0.32, 3.4), mtx(0, H + 0.16, -1.5), '#cfd3d6'); // klima
  vcAdd(det, new THREE.BoxGeometry(W + 0.04, 0.3, 0.12), mtx(0, 0.4, L / 2 + 0.02), '#2b2b2b'); // tampon
  vcAdd(det, new THREE.BoxGeometry(W + 0.04, 0.3, 0.12), mtx(0, 0.4, -L / 2 - 0.02), '#2b2b2b');
  for (const s of [-1, 1]) vcAdd(det, new THREE.BoxGeometry(0.06, 0.4, 0.22), mtx(s * (W / 2 + 0.25), 2.3, L / 2 - 0.3), '#1a1a1a'); // aynalar
  const detGeo = mergeGeometries(det, false);
  busTpl[style] = { body, mat, detGeo, L, W, R };
  return busTpl[style];
}
export function buildBus(style = 'red') {
  const t = busTemplate(style);
  const group = new THREE.Group();
  const b = new THREE.Mesh(t.body, t.mat), d = new THREE.Mesh(t.detGeo, detailMat);
  group.add(b, d);
  return { group, visual: group, wheels: [], dims: { R: t.R }, L: t.L, W: t.W, mats: [t.mat], kind: 'bus' };
}

// ---------- DOLMUŞ ----------
function dolmusAtlas(glow) {
  return canvas(1024, 512, (g) => {
    const L = 5.9, H = 2.35, px = 1024 / L, py = 128 / H;
    for (let row = 0; row < 2; row++) {
      const Y = (m) => row * 128 + (128 - m * py);
      g.fillStyle = glow ? '#000' : '#f5c400'; g.fillRect(0, row * 128, 1024, 128);
      if (!glow) checker(g, 0, Y(1.05), 1024, 0.2 * py, 0.1 * py, '#111', '#fff');
      for (let x = 0.5; x < L - 0.3; x += 1.1) {
        if (row === 0 && Math.abs(x - 2.7) < 0.3) continue;
        g.fillStyle = glow ? 'rgba(255,236,200,0.4)' : '#1b232c'; g.fillRect(x * px, Y(2.05), 0.95 * px, 0.85 * py);
      }
      if (row === 0) { g.fillStyle = glow ? 'rgba(255,236,200,0.3)' : '#161c22'; g.fillRect(2.35 * px, Y(2.1), 1.0 * px, 1.95 * py); }
      if (!glow) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, Y(0.12), 1024, 0.12 * py); }
    }
    // ön + arka (alt satırlar)
    const fx = 512 / 2.0, fY = (m) => 256 + (128 - m * py);
    g.fillStyle = glow ? '#000' : '#f5c400'; g.fillRect(0, 256, 1024, 256);
    g.fillStyle = glow ? 'rgba(255,240,210,0.3)' : '#18212a'; g.fillRect(0.1 * fx, fY(2.15), 1.8 * fx, 0.85 * py);
    g.fillStyle = glow ? 'rgba(255,240,210,0.2)' : '#18212a'; g.fillRect(512 + 0.2 * fx, fY(2.1), 1.6 * fx, 0.8 * py);
    g.fillStyle = glow ? '#ff2a2a' : '#b3121b'; g.fillRect(512 + 0.05 * fx, fY(1.2), 0.15 * fx, 0.5 * py); g.fillRect(512 + 1.8 * fx, fY(1.2), 0.15 * fx, 0.5 * py);
    if (!glow) checker(g, 0, fY(1.05), 1024, 0.2 * py, 0.1 * py, '#111', '#fff');
    // tavan (en alt satır)
    g.fillStyle = glow ? '#000' : '#f5c400'; g.fillRect(0, 384, 1024, 128);
  });
}
let dolTpl = null;
function dolmusTemplate() {
  if (dolTpl) return dolTpl;
  const L = 5.9, H = 2.35, W = 2.0, R = 0.36;
  const map = dolmusAtlas(false), em = dolmusAtlas(true);
  const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.4, metalness: 0.2 });
  const q = 1 / 4;
  const bodyL = L - 0.75;
  const body = atlasBox(bodyL, H - 0.25, W, {
    right: { u0: 0, u1: 1, v0: 1 - q, v1: 1 }, left: { u0: 0, u1: 1, v0: 1 - 2 * q, v1: 1 - q },
    front: { u0: 0, u1: 0.5, v0: 1 - 3 * q, v1: 1 - 2 * q }, rear: { u0: 0.5, u1: 1, v0: 1 - 3 * q, v1: 1 - 2 * q },
    roof: { u0: 0, u1: 1, v0: 0, v1: q }, bottom: { u0: 0, u1: 0.02, v0: 0, v1: 0.02 },
  });
  body.translate(0, (H - 0.25) / 2 + 0.25, -0.375);
  const det = [];
  vcAdd(det, new THREE.BoxGeometry(W - 0.06, 0.95, 0.9), mtx(0, 0.72, L / 2 - 0.45), '#f5c400'); // kaput
  vcAdd(det, new THREE.BoxGeometry(W - 0.3, 0.6, 0.5), mtx(0, 1.25, L / 2 - 0.8, 0, 1, 1, 1, -0.6), '#1b232c'); // eğimli ön cam
  vcAdd(det, new THREE.BoxGeometry(1.3, 0.25, 0.05), mtx(0, 0.62, L / 2 + 0.01), '#222'); // ızgara
  for (const s of [-1, 1]) vcAdd(det, new THREE.BoxGeometry(0.32, 0.14, 0.05), mtx(s * 0.75, 0.86, L / 2 + 0.01), '#f4f4f0'); // far
  vcAdd(det, new THREE.BoxGeometry(W + 0.04, 0.22, 0.12), mtx(0, 0.38, L / 2 + 0.03), '#2b2b2b');
  vcAdd(det, new THREE.BoxGeometry(W + 0.04, 0.22, 0.12), mtx(0, 0.38, -L / 2 + 0.03), '#2b2b2b');
  vcAdd(det, new THREE.BoxGeometry(0.9, 0.22, 0.32), mtx(0, H + 0.12, 0.6), '#111'); // tavan tabelası
  for (const z of [L / 2 - 0.95, -L / 2 + 1.0]) for (const s of [-1, 1]) {
    vcAdd(det, new THREE.CylinderGeometry(R, R, 0.24, 16), mtx(s * (W / 2 - 0.1), R, z, 0, 1, 1, 1, 0, Math.PI / 2), '#141414');
    vcAdd(det, new THREE.CylinderGeometry(R * 0.55, R * 0.55, 0.26, 10), mtx(s * (W / 2 - 0.09), R, z, 0, 1, 1, 1, 0, Math.PI / 2), '#a0a6ac');
  }
  for (const s of [-1, 1]) vcAdd(det, new THREE.BoxGeometry(0.05, 0.25, 0.16), mtx(s * (W / 2 + 0.16), 1.55, L / 2 - 1.0), '#1a1a1a');
  dolTpl = { body, mat, detGeo: mergeGeometries(det, false), L, W, R };
  return dolTpl;
}
export function buildDolmus() {
  const t = dolmusTemplate();
  const group = new THREE.Group();
  group.add(new THREE.Mesh(t.body, t.mat), new THREE.Mesh(t.detGeo, detailMat));
  return { group, visual: group, wheels: [], dims: { R: t.R }, L: t.L, W: t.W, mats: [t.mat], kind: 'dolmus' };
}
export function bigVehicleMats() {
  const out = [];
  for (const k in busTpl) out.push(busTpl[k].mat);
  if (dolTpl) out.push(dolTpl.mat);
  return out;
}
