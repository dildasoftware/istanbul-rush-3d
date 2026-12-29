// Prosedürel dokular: dış dosya indirmeden, canvas ile üretilir.
// Renk dokuları sRGB, normal/roughness haritaları doğrusal (linear) kalır.
import * as THREE from 'three';
import { mulberry32, valueNoise } from './util.js';

function makeCanvas(w, h, read = false) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  // piksel okunacak tuvallerde tarayıcıya önceden söyle (getImageData uyarısı ve yavaşlığı)
  return [c, c.getContext('2d', read ? { willReadFrequently: true } : undefined)];
}

function tex(canvas, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// Yükseklik dizisinden (0..1) normal haritası üret (kenarlar sarmalı)
function heightToNormal(h, w, hgt, strength) {
  const [c, g] = makeCanvas(w, hgt);
  const img = g.createImageData(w, hgt);
  for (let y = 0; y < hgt; y++) {
    for (let x = 0; x < w; x++) {
      const l = h[y * w + ((x - 1 + w) % w)], r = h[y * w + ((x + 1) % w)];
      const u = h[((y - 1 + hgt) % hgt) * w + x], d = h[((y + 1) % hgt) * w + x];
      let nx = (l - r) * strength, ny = (u - d) * strength, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      const i = (y * w + x) * 4;
      img.data[i] = (nx * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny * 0.5 + 0.5) * 255;
      img.data[i + 2] = (nz * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return tex(c, { srgb: false });
}

// Döşemeli (tileable) gürültü: kenarlarda tekrar eden fbm
function tileNoise(x, y, period, oct = 4) {
  let s = 0, a = 0.5, f = 1;
  for (let o = 0; o < oct; o++) {
    const p = period * f;
    // 4 köşeden karıştırarak döşemeli yap
    const fx = x * f, fy = y * f;
    const v00 = valueNoise(fx, fy), v10 = valueNoise(fx - p, fy), v01 = valueNoise(fx, fy - p), v11 = valueNoise(fx - p, fy - p);
    const tx = fx / p, ty = fy / p;
    s += a * ((v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty);
    a *= 0.5; f *= 2;
  }
  return s;
}

// ---------------- ASFALT ----------------
// Taş agregası tek tek yerleştirilir: her taşın kendi rengi, yüksekliği ve pürüzlülüğü var; aradaki bitüm koyu ve çukurda kalır.
export function makeAsphalt() {
  const S = 512, N = S * S, rnd = mulberry32(11);
  const height = new Float32Array(N), alb = new Float32Array(N).fill(80), rough = new Float32Array(N).fill(232), tint = new Float32Array(N);
  const stones = 15000;
  for (let k = 0; k < stones; k++) {
    const x0 = rnd() * S, y0 = rnd() * S, big = rnd(), r = 1.0 + big * big * 2.6, e = 0.7 + rnd() * 0.6, an = rnd() * 3.14, ca = Math.cos(an), sa = Math.sin(an);
    const lum = 88 + rnd() * 26 + (rnd() > 0.975 ? 26 : 0) - (rnd() > 0.93 ? 14 : 0), h = 0.45 + rnd() * 0.55, rg = 176 + rnd() * 50, wm = (rnd() - 0.4) * 9, R = Math.ceil(r * 1.4);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const u = (dx * ca + dy * sa) / (r * e), v = (-dx * sa + dy * ca) / r, d = u * u + v * v; if (d > 1) continue;
      const i = (((y0 + dy) | 0) + S) % S * S + (((x0 + dx) | 0) + S) % S, hh = h * Math.sqrt(1 - d * 0.85);
      if (hh > height[i]) { height[i] = hh; alb[i] = lum * (0.78 + 0.22 * (1 - d)); rough[i] = rg; tint[i] = wm; }
    }
  }
  const [c, g] = makeCanvas(S, S), img = g.createImageData(S, S), [rc, rg2] = makeCanvas(S, S), rimg = rg2.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const q = y * S + x, i = q * 4, n = tileNoise(x / 64, y / 64, S / 64, 2), v = alb[q] * (0.86 + n * 0.28) + (rnd() - 0.5) * 7;
    img.data[i] = v + tint[q]; img.data[i + 1] = v + tint[q] * 0.5; img.data[i + 2] = v - tint[q] * 0.4; img.data[i + 3] = 255;
    const r = rough[q] - (n > 0.6 ? 22 : 0); rimg.data[i] = rimg.data[i + 1] = rimg.data[i + 2] = r; rimg.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); rg2.putImageData(rimg, 0, 0);
  return { map: tex(c), normalMap: heightToNormal(height, S, S, 0.95), roughnessMap: tex(rc, { srgb: false }) };
}

// ---------------- PARKE TAŞI (kaldırım / meydan) ----------------
export function makePavement() {
  const S = 256;
  const rnd = mulberry32(21);
  const [c, g] = makeCanvas(S, S, true);
  g.fillStyle = '#6f6a62'; g.fillRect(0, 0, S, S);
  const height = new Float32Array(S * S);
  const cell = 16;
  for (let row = 0; row < S / cell; row++) {
    const off = (row % 2) * cell * 0.5;
    for (let col = -1; col < S / cell + 1; col++) {
      const x0 = col * cell + off, y0 = row * cell;
      const shade = 120 + rnd() * 50;
      const warm = rnd() * 14;
      g.fillStyle = `rgb(${shade + warm},${shade + warm * 0.6},${shade - 6})`;
      const r = 3;
      g.beginPath();
      g.roundRect(x0 + 1.2, y0 + 1.2, cell - 2.4, cell - 2.4, r);
      g.fill();
      for (let yy = 1; yy < cell - 1; yy++) for (let xx = 1; xx < cell - 1; xx++) {
        const px = ((Math.floor(x0 + xx) % S) + S) % S, py = y0 + yy;
        const edge = Math.min(xx, yy, cell - 1 - xx, cell - 1 - yy);
        height[py * S + px] = Math.min(1, edge / 3) * 0.8 + rnd() * 0.2;
      }
    }
  }
  // Hafif kir
  const img = g.getImageData(0, 0, S, S);
  for (let i = 0; i < S * S; i++) {
    const n = tileNoise((i % S) / 40, Math.floor(i / S) / 40, S / 40, 3);
    const k = 0.82 + n * 0.3;
    img.data[i * 4] *= k; img.data[i * 4 + 1] *= k; img.data[i * 4 + 2] *= k;
  }
  g.putImageData(img, 0, 0);
  return { map: tex(c), normalMap: heightToNormal(height, S, S, 1.6) };
}

// ---------------- ÇİMEN ----------------
export function makeGrass() {
  // tek tek ot yaprakları: koyu dipten açık uca, her kenarda döşenir
  const S = 512, rnd = mulberry32(31), [c, g] = makeCanvas(S, S); g.fillStyle = 'rgb(44,62,28)'; g.fillRect(0, 0, S, S);
  for (let k = 0; k < 900; k++) { const x = rnd() * S, y = rnd() * S, r = 10 + rnd() * 34; g.fillStyle = rnd() < 0.5 ? 'rgba(92,98,44,.10)' : 'rgba(30,48,20,.14)'; for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { g.beginPath(); g.arc(x + ox, y + oy, r, 0, 6.3); g.fill(); } }
  for (let k = 0; k < 15000; k++) {
    const x = rnd() * S, y = rnd() * S, a = rnd() * 6.283, L = 5 + rnd() * 11, t = k / 15000, h = rnd(), v = 0.55 + t * 0.6 + rnd() * 0.15, dx = Math.cos(a) * L, dy = Math.sin(a) * L;
    g.strokeStyle = h < 0.82 ? `rgb(${74 * v | 0},${104 * v | 0},${42 * v | 0})` : h < 0.95 ? `rgb(${112 * v | 0},${112 * v | 0},${56 * v | 0})` : `rgb(${128 * v | 0},${108 * v | 0},${68 * v | 0})`; g.lineWidth = 0.8 + rnd() * 0.9;
    for (const ox of x < 20 ? [0, S] : x > S - 20 ? [0, -S] : [0]) for (const oy of y < 20 ? [0, S] : y > S - 20 ? [0, -S] : [0]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + dx * 0.6 - dy * 0.15, y + oy + dy * 0.6 + dx * 0.15, x + ox + dx, y + oy + dy); g.stroke(); }
  }
  return { map: tex(c) };
}

// ---------------- CEPHE (apartman) ----------------
// 8 pencere aralığı x 16 kat. Alt sıra dükkan vitrinleri.
// map: duvar + cam, emissive: gece yanan pencereler, roughness: cam parlak
export function makeFacade(seed, style = 'apt') {
  const Wd = 512, H = 1024;
  const bays = 8, floors = 16;
  const bw = Wd / bays, fh = H / floors;
  const rnd = mulberry32(seed);
  const [c, g] = makeCanvas(Wd, H, true);
  const [ec, eg] = makeCanvas(Wd, H);
  const [rc, rg] = makeCanvas(Wd, H);
  const mod = style === 'new', blok = style === 'blok'; // new: 2010 sonrası gri-bej kaplama; blok: 1970-90 arası apartman
  // Duvar: hafif gürültülü açık renk (araç tarafında vertex rengiyle tonlanacak)
  g.fillStyle = '#e8e2d8'; g.fillRect(0, 0, Wd, H);
  if (mod) for (let b = 0; b < bays; b++) { g.fillStyle = b % 4 === 1 || b % 4 === 2 ? '#cfc4a4' : '#6f757c'; g.fillRect(b * bw, 0, bw, H); }
  if (blok) for (let y = 0; y < H; y += 4) for (let x = 0; x < Wd; x += 4) { const v = 205 + rnd() * 30; g.fillStyle = `rgb(${v},${v - 5},${v - 16})`; g.fillRect(x, y, 3.4, 3.4); } // cam mozaik ve BTB
  const im = g.getImageData(0, 0, Wd, H);
  for (let i = 0; i < Wd * H; i++) {
    const x = i % Wd, y = Math.floor(i / Wd);
    const n = valueNoise(x / 18, y / 18) * 0.6 + valueNoise(x / 4, y / 4) * 0.4;
    const k = 0.9 + n * 0.12;
    im.data[i * 4] *= k; im.data[i * 4 + 1] *= k; im.data[i * 4 + 2] *= k;
  }
  g.putImageData(im, 0, 0);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, Wd, H);
  rg.fillStyle = '#e6e6e6'; rg.fillRect(0, 0, Wd, H);
  const [hc, hg] = makeCanvas(Wd, H, true);
  hg.fillStyle = 'rgb(128,128,128)'; hg.fillRect(0, 0, Wd, H);
  // sıva dokusu
  const hi = hg.getImageData(0, 0, Wd, H);
  for (let i = 0; i < Wd * H; i++) { const v = 120 + valueNoise((i % Wd) / 3, Math.floor(i / Wd) / 3) * 18; hi.data[i * 4] = hi.data[i * 4 + 1] = hi.data[i * 4 + 2] = v; }
  hg.putImageData(hi, 0, 0);

  for (let f = 0; f < floors; f++) {
    const y0 = H - (f + 1) * fh; // f=0 zemin kat (dokunun altı)
    // Kat ayırıcı bant
    g.fillStyle = 'rgba(0,0,0,0.10)';
    g.fillRect(0, y0 + fh - 4, Wd, 4);
    hg.fillStyle = 'rgb(175,175,175)'; hg.fillRect(0, y0 + fh - 6, Wd, 6);
    if (style === 'old') { hg.fillStyle = 'rgba(90,90,90,0.5)'; for (let yy = y0 + 6; yy < y0 + fh - 6; yy += 7) hg.fillRect(0, yy, Wd, 1.5); }
    for (let b = 0; b < bays; b++) {
      const x0 = b * bw;
      if (f === 0) {
        // Dükkan vitrini + tente
        // zemin kat: vitrin, kapı ya da kapalı kepenk; vitrinin içi gündüz de görünür
        const kind = rnd(), warm = [235 + rnd() * 20, 190 + rnd() * 35, 130 + rnd() * 50], lit = kind < 0.82;
        g.fillStyle = ['#3a2f28', '#22303a', '#2d3a30', '#40302f', '#e4ded2'][Math.floor(rnd() * 5)]; g.fillRect(x0 + 2, y0 + 10, bw - 4, fh - 10);
        const vx = x0 + 6, vy = y0 + 17, vw = bw - 12, vh = fh - 25;
        if (lit) {
          const door = rnd() < 0.55, dw = door ? vw * 0.34 : 0, dx = rnd() < 0.5 ? vx : vx + vw - dw;
          for (const [q, k] of [[g, 0.5], [eg, 0.72]]) {
            const gr = q.createLinearGradient(0, vy, 0, vy + vh);
            gr.addColorStop(0, `rgb(${warm.map((v) => v * k | 0)})`); gr.addColorStop(0.55, `rgb(${warm.map((v) => v * k * 0.72 | 0)})`); gr.addColorStop(1, `rgb(${warm.map((v) => v * k * 0.4 | 0)})`);
            q.fillStyle = gr; q.fillRect(vx, vy, vw, vh);
          }
          const goods = ['#b23a2e', '#d9a441', '#3f7f5a', '#e8dfcf', '#49689a', '#8c5a34', '#c76b8f'];
          for (const yy of [vy + vh * 0.42, vy + vh * 0.7, vy + vh]) { // raflar ve ürünler
            for (let x = vx + 1; x < vx + vw - 3;) { const w = 2 + rnd() * 4, h = 3 + rnd() * 7, cl = goods[Math.floor(rnd() * goods.length)]; g.fillStyle = cl; g.fillRect(x, yy - h, w, h); eg.globalAlpha = 0.45; eg.fillStyle = cl; eg.fillRect(x, yy - h, w, h); eg.globalAlpha = 1; x += w + 0.6 + rnd() * 2; }
            g.fillStyle = 'rgba(30,20,12,.7)'; g.fillRect(vx, yy, vw, 1.5); eg.fillStyle = 'rgba(0,0,0,.6)'; eg.fillRect(vx, yy, vw, 1.5);
          }
          if (door) { for (const q of [g, eg]) { q.fillStyle = q === g ? '#2a241f' : '#000'; q.fillRect(dx, vy, dw, vh + 8); q.fillStyle = q === g ? '#8d7a5e' : `rgb(${warm.map((v) => v * 0.5 | 0)})`; q.fillRect(dx + 2.5, vy + 3, dw - 5, vh * 0.72); } }
          g.fillStyle = 'rgba(190,215,230,.13)'; g.beginPath(); g.moveTo(vx + vw * 0.15, vy); g.lineTo(vx + vw * 0.45, vy); g.lineTo(vx + vw * 0.2, vy + vh); g.lineTo(vx, vy + vh); g.lineTo(vx, vy + vh * 0.4); g.fill();
          g.fillStyle = '#1b1c1e'; g.fillRect(vx + vw / 2 - 0.8, vy, 1.6, vh); g.strokeStyle = '#1b1c1e'; g.lineWidth = 2; g.strokeRect(vx, vy, vw, vh);
        } else { // kepenk
          g.fillStyle = '#8b9094'; g.fillRect(vx, vy, vw, vh + 6); g.fillStyle = 'rgba(0,0,0,.28)'; for (let yy = vy; yy < vy + vh + 6; yy += 3) g.fillRect(vx, yy, vw, 1);
        }
        rg.fillStyle = lit ? '#3a3a3a' : '#5a5a5a'; rg.fillRect(x0 + 4, y0 + 16, bw - 8, fh - 20);
        hg.fillStyle = 'rgb(60,60,60)'; hg.fillRect(x0 + 4, y0 + 16, bw - 8, fh - 20);
        hg.fillStyle = 'rgb(200,200,200)'; hg.fillRect(x0 + 2, y0 + 6, bw - 4, 12);
        continue;
      }
      let wx, wy, ww, wh;
      if (style === 'old') { ww = bw * 0.42; wh = fh * 0.66; wx = x0 + (bw - ww) / 2; wy = y0 + fh * 0.14; }
      else if (mod) { ww = bw * 0.44; wh = fh * 0.5; wx = x0 + (bw - ww) / 2; wy = y0 + fh * 0.2; }
      else if (blok) { ww = bw * 0.74; wh = fh * 0.5; wx = x0 + (bw - ww) / 2; wy = y0 + fh * 0.2; }
      else { ww = bw * 0.56; wh = fh * 0.56; wx = x0 + (bw - ww) / 2; wy = y0 + fh * 0.18; }
      const balc = blok && (b % 4 === 1); // girintili balkon: boyalı yan duvar, demir korkuluk, çamaşır
      if (balc) { g.fillStyle = 'rgba(28,26,24,.72)'; g.fillRect(x0 + 2, y0 + 5, bw - 4, fh - 9); g.fillStyle = ['#a65a3c', '#5f7f5c', '#b89a4e', '#7f8790'][f % 4]; g.fillRect(x0 + 2, y0 + 5, 9, fh - 9); g.fillStyle = '#cfcabd'; g.fillRect(x0, y0 + fh - 8, bw, 8); }
      // Pencere çerçevesi
      const fr = mod ? 6 : 3; g.fillStyle = style === 'old' ? '#f4efe6' : mod || blok ? '#f2f2ee' : '#cfc9bf';
      g.fillRect(wx - fr, wy - fr, ww + fr * 2, wh + fr * 2);
      // Cam (gökyüzü yansıması gibi gradyan)
      const grd = g.createLinearGradient(0, wy, 0, wy + wh);
      grd.addColorStop(0, '#5d7286'); grd.addColorStop(1, '#1d2731');
      g.fillStyle = grd; g.fillRect(wx, wy, ww, wh);
      g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(wx, wy, ww * 0.45, wh);
      // Kayıt: kayıt kayıt pencere bölmesi
      g.fillStyle = style === 'old' ? '#f4efe6' : '#bdb7ad';
      g.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
      if (blok) { g.fillStyle = '#eeeeea'; g.fillRect(wx + ww * 0.25 - 1, wy, 2, wh); g.fillRect(wx + ww * 0.75 - 1, wy, 2, wh); g.fillRect(wx, wy + wh * 0.28, ww, 2); if (rnd() < 0.55) { g.fillStyle = 'rgba(236,230,216,.62)'; const q = ww * (0.2 + rnd() * 0.4); g.fillRect(rnd() < 0.5 ? wx : wx + ww - q, wy, q, wh); } }
      if (blok || mod) { // klima dış ünitesi ve çanak anten
        if (!balc && rnd() < (blok ? 0.34 : 0.16)) { const ax = x0 + bw * (0.12 + rnd() * 0.42), ay = wy + wh + 4; g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(ax + 2, ay + 3, 21, 12); g.fillStyle = '#e4e3dc'; g.fillRect(ax, ay, 21, 12); g.fillStyle = '#8b8d8c'; g.beginPath(); g.arc(ax + 7, ay + 6, 4.6, 0, 6.3); g.fill(); g.fillStyle = 'rgba(70,58,46,.3)'; g.fillRect(ax + 4, ay + 12, 2, 12); }
        if (blok && rnd() < 0.2) { const ax = x0 + bw * (rnd() < 0.5 ? 0.06 : 0.94), ay = wy + wh * 0.4; g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(ax + 2, ay + 3, 7, 8, 0.3, 0, 6.3); g.fill(); g.fillStyle = '#dcdcd6'; g.beginPath(); g.ellipse(ax, ay, 7, 8, 0.3, 0, 6.3); g.fill(); }
      }
      if (style === 'old') {
        // Ahşap panjur
        const sh = ['#3e6b4a', '#7a3b2e', '#2f4f6f', '#6d5a3a'][Math.floor(rnd() * 4)];
        g.fillStyle = sh; g.fillRect(wx - 12, wy - 2, 9, wh + 4); g.fillRect(wx + ww + 3, wy - 2, 9, wh + 4);
      } else if (balc || (!mod && rnd() < 0.35)) {
        // Balkon korkuluğu
        g.fillStyle = 'rgba(40,40,40,0.75)';
        g.fillRect(x0 + 6, wy + wh - 14, bw - 12, 3);
        for (let s = x0 + 8; s < x0 + bw - 8; s += 5) g.fillRect(s, wy + wh - 14, 1.5, 16);
      }
      // Pervaz gölgesi (sahte ambient occlusion)
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(wx - 3, wy + wh + 3, ww + 6, 3);
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(wx, wy, ww, 4); g.fillRect(wx, wy, 3, wh);
      // yükseklik: çerçeve çıkıntılı, cam içeride, denizlik çıkıntılı
      hg.fillStyle = 'rgb(205,205,205)'; hg.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
      hg.fillStyle = 'rgb(35,35,35)'; hg.fillRect(wx, wy, ww, wh);
      hg.fillStyle = 'rgb(225,225,225)'; hg.fillRect(wx - 6, wy + wh + 2, ww + 12, 5);
      hg.fillStyle = 'rgb(150,150,150)'; hg.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
      rg.fillStyle = '#141414'; rg.fillRect(wx, wy, ww, wh);
      const r = rnd();
      if (r < 0.38) {
        // Gece pencere ışığı: içeriden gelen sıcak/soğuk ışık, perde, kayıt çerçevesi
        const warm = rnd(), b = 0.55 + rnd() * 0.45;
        const col = warm < 0.72 ? [255 * b, (175 + rnd() * 45) * b, (95 + rnd() * 50) * b] : [(150 + rnd() * 40) * b, (180 + rnd() * 30) * b, 235 * b];
        const gr = eg.createLinearGradient(0, wy, 0, wy + wh);
        gr.addColorStop(0, `rgb(${col[0] * 0.55},${col[1] * 0.55},${col[2] * 0.55})`);
        gr.addColorStop(0.6, `rgb(${col[0]},${col[1]},${col[2]})`);
        gr.addColorStop(1, `rgb(${col[0] * 0.8},${col[1] * 0.8},${col[2] * 0.8})`);
        eg.fillStyle = gr; eg.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        if (rnd() < 0.6) { eg.fillStyle = 'rgba(0,0,0,0.6)'; const cw = ww * (0.2 + rnd() * 0.35); eg.fillRect(rnd() < 0.5 ? wx : wx + ww - cw, wy, cw, wh); }
        eg.fillStyle = '#000'; eg.fillRect(wx + ww / 2 - 2, wy, 4, wh); eg.fillRect(wx, wy + wh * 0.35, ww, 3);
      }
    }
  }
  // yıllanma: denizlik altı akıntı izleri, kat hizasında kir, yer yer dökülmüş boya
  for (let k = 0; k < 150; k++) {
    const b = Math.floor(rnd() * bays), f = 1 + Math.floor(rnd() * (floors - 1)), x = b * bw + bw * (0.2 + rnd() * 0.6), y = H - f * fh - fh * 0.24, L = 8 + rnd() * 26;
    const gr = g.createLinearGradient(0, y, 0, y + L); gr.addColorStop(0, `rgba(70,58,46,${0.08 + rnd() * 0.12})`); gr.addColorStop(1, 'rgba(70,58,46,0)'); g.fillStyle = gr; g.fillRect(x, y, 1.5 + rnd() * 5, L);
  }
  const hd = hg.getImageData(0, 0, Wd, H).data;
  const hArr = new Float32Array(Wd * H);
  for (let i = 0; i < Wd * H; i++) hArr[i] = hd[i * 4] / 255;
  // yükseklik, pürüzlülük dokusunun kırmızı kanalında taşınır (pencere derinliği için)
  { const ri = rg.getImageData(0, 0, Wd, H); for (let i = 0; i < Wd * H; i++) ri.data[i * 4] = hd[i * 4]; rg.putImageData(ri, 0, 0); }
  return { map: tex(c), emissiveMap: tex(ec), roughnessMap: tex(rc, { srgb: false }), normalMap: heightToNormal(hArr, Wd, H, 5) };
}

// ---------------- CAM GÖKDELEN ----------------
export function makeGlassTower(seed) {
  const Wd = 256, H = 512;
  const rnd = mulberry32(seed);
  const [c, g] = makeCanvas(Wd, H);
  const [ec, eg] = makeCanvas(Wd, H);
  const grd = g.createLinearGradient(0, 0, Wd, H);
  grd.addColorStop(0, '#8b9aa5'); grd.addColorStop(0.5, '#56646f'); grd.addColorStop(1, '#36424c');
  g.fillStyle = grd; g.fillRect(0, 0, Wd, H);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, Wd, H);
  const cols = 8, rows = 16;
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    const x = k * Wd / cols, y = r * H / rows;
    g.fillStyle = `rgba(${150 + rnd() * 60},${180 + rnd() * 50},${200 + rnd() * 40},${0.05 + rnd() * 0.12})`;
    g.fillRect(x + 2, y + 2, Wd / cols - 4, H / rows - 4);
    if (rnd() < 0.3) { const b = 0.35 + rnd() * 0.5, w = rnd() < 0.7; eg.fillStyle = `rgb(${(w ? 255 : 190) * b | 0},${(w ? 205 : 215) * b | 0},${(w ? 140 : 245) * b | 0})`; eg.fillRect(x + 3, y + 4, Wd / cols - 6, H / rows - 8); }
  }
  g.fillStyle = '#9aa6b0';
  for (let k = 0; k <= cols; k++) g.fillRect(k * Wd / cols - 1, 0, 2, H);
  g.fillStyle = '#cfd6dc';
  for (let r = 0; r <= rows; r++) g.fillRect(0, r * H / rows - 2, Wd, 4);
  return { map: tex(c), emissiveMap: tex(ec) };
}

// ---------------- KİREMİT ÇATI ----------------
export function makeRoofTiles() {
  const S = 256;
  const rnd = mulberry32(41);
  const [c, g] = makeCanvas(S, S);
  const height = new Float32Array(S * S);
  g.fillStyle = '#8a3b22'; g.fillRect(0, 0, S, S);
  const tw = 16, th = 12;
  for (let row = 0; row < S / th; row++) for (let col = 0; col < S / tw; col++) {
    const x = col * tw + (row % 2) * tw / 2, y = row * th;
    const r = 150 + rnd() * 50, gg = 60 + rnd() * 25, b = 35 + rnd() * 15;
    for (let yy = 0; yy < th; yy++) for (let xx = 0; xx < tw; xx++) {
      const px = Math.floor(x + xx) % S, py = y + yy;
      const u = (xx / tw) * 2 - 1;
      const bump = Math.sqrt(Math.max(0, 1 - u * u)) * (0.4 + 0.6 * yy / th);
      height[py * S + px] = bump;
      const k = 0.65 + bump * 0.45;
      g.fillStyle = `rgb(${r * k},${gg * k},${b * k})`;
      g.fillRect(px, py, 1, 1);
    }
  }
  return { map: tex(c), normalMap: heightToNormal(height, S, S, 3) };
}

// ---------------- TAŞ DUVAR ----------------
export function makeStone(base = [176, 164, 140]) {
  const S = 256;
  const rnd = mulberry32(51);
  const [c, g] = makeCanvas(S, S, true);
  const height = new Float32Array(S * S);
  g.fillStyle = `rgb(${base[0] * 0.6},${base[1] * 0.6},${base[2] * 0.6})`; g.fillRect(0, 0, S, S);
  const bh = 24;
  for (let row = 0; row < S / bh; row++) {
    let x = (row % 2) * 20 - 20;
    while (x < S) {
      const bw = 30 + rnd() * 30;
      const k = 0.8 + rnd() * 0.3;
      g.fillStyle = `rgb(${base[0] * k},${base[1] * k},${base[2] * k})`;
      g.fillRect(x + 1.5, row * bh + 1.5, bw - 3, bh - 3);
      for (let yy = 2; yy < bh - 2; yy++) for (let xx = 2; xx < bw - 2; xx++) {
        const px = ((Math.floor(x + xx) % S) + S) % S;
        const e = Math.min(xx, yy, bw - xx, bh - yy);
        height[(row * bh + yy) * S + px] = Math.min(1, e / 4) * (0.8 + rnd() * 0.2);
      }
      x += bw;
    }
  }
  const im = g.getImageData(0, 0, S, S);
  for (let i = 0; i < S * S; i++) {
    const n = tileNoise((i % S) / 20, Math.floor(i / S) / 20, S / 20, 3);
    const k = 0.85 + n * 0.25;
    im.data[i * 4] *= k; im.data[i * 4 + 1] *= k; im.data[i * 4 + 2] *= k;
  }
  g.putImageData(im, 0, 0);
  return { map: tex(c), normalMap: heightToNormal(height, S, S, 2.5) };
}

// ---------------- SU NORMALİ (döşemeli dalgalar) ----------------
export function makeWaterNormal() {
  const S = 256;
  const h = new Float32Array(S * S);
  const rnd = mulberry32(61);
  const waves = [];
  for (let i = 0; i < 14; i++) {
    waves.push({ kx: Math.round((rnd() * 2 - 1) * (2 + i)), ky: Math.round((rnd() * 2 - 1) * (2 + i)), a: 1 / (1 + i * 0.5), p: rnd() * 6.28 });
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0;
    for (const w of waves) v += w.a * Math.sin(((w.kx * x + w.ky * y) / S) * Math.PI * 2 + w.p);
    h[y * S + x] = v * 0.08;
  }
  return heightToNormal(h, S, S, 6);
}

// ---------------- KÜÇÜK DOKULAR ----------------
export function makePlate(text) {
  const [c, g] = makeCanvas(256, 56);
  g.fillStyle = '#f5f5f2'; g.fillRect(0, 0, 256, 56);
  g.strokeStyle = '#111'; g.lineWidth = 3; g.strokeRect(2, 2, 252, 52);
  g.fillStyle = '#1d4fb8'; g.fillRect(3, 3, 30, 50);
  g.fillStyle = '#fff'; g.font = 'bold 16px Arial'; g.textAlign = 'center'; g.fillText('TR', 18, 46);
  g.fillStyle = '#111'; g.font = 'bold 36px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 145, 30);
  return tex(c, { repeat: false });
}

export function makeTaxiSign(text = 'TAKSİ') {
  const [c, g] = makeCanvas(256, 64);
  g.fillStyle = '#ffd21a'; g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#111'; g.font = `bold ${text.length > 5 ? 38 : 44}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 34);
  return tex(c, { repeat: false });
}

export function makeChecker() {
  const [c, g] = makeCanvas(256, 32);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 16; x++) {
    g.fillStyle = (x + y) % 2 ? '#111' : '#f2f2f2';
    g.fillRect(x * 16, y * 16, 16, 16);
  }
  return tex(c);
}

// Türk bayrağı (oranlar: hilal ve yıldız standarda yakın)
export function makeFlag() {
  const Hh = 200, Wd = 300, G = Hh;
  const [c, g] = makeCanvas(Wd, Hh);
  g.fillStyle = '#e30a17'; g.fillRect(0, 0, Wd, Hh);
  g.fillStyle = '#fff';
  g.beginPath(); g.arc(0.5 * G, Hh / 2, 0.25 * G, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#e30a17';
  g.beginPath(); g.arc(0.5625 * G, Hh / 2, 0.2 * G, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff';
  const cx = 0.9208 * G, cy = Hh / 2, R = 0.125 * G, r = R * 0.382;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI + (i * Math.PI) / 5; // bir köşe direğe bakar
    const rr = i % 2 === 0 ? R : r;
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath(); g.fill();
  return tex(c, { repeat: false });
}

export function makeRadial(inner = 'rgba(0,0,0,0.75)', outer = 'rgba(0,0,0,0)') {
  const [c, g] = makeCanvas(128, 128);
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grd.addColorStop(0, inner); grd.addColorStop(1, outer);
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return tex(c, { repeat: false });
}

export function makeSmoke() {
  const [c, g] = makeCanvas(128, 128);
  const rnd = mulberry32(71);
  for (let i = 0; i < 26; i++) {
    const x = 64 + (rnd() - 0.5) * 50, y = 64 + (rnd() - 0.5) * 50, r = 18 + rnd() * 26;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(255,255,255,0.22)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  }
  return tex(c, { repeat: false });
}

// Yeşil otoyol tabelası
export function makeSign(lines) {
  const [c, g] = makeCanvas(512, 200);
  g.fillStyle = '#0f6b3a'; g.fillRect(0, 0, 512, 200);
  g.strokeStyle = '#f2f2f2'; g.lineWidth = 8; g.strokeRect(10, 10, 492, 180);
  g.fillStyle = '#fff'; g.font = 'bold 54px Arial'; g.textBaseline = 'middle';
  lines.forEach((l, i) => {
    g.textAlign = 'left';
    g.fillText(l.text, 40, 62 + i * 78);
    if (l.arrow) {
      g.save(); g.translate(452, 62 + i * 78); g.rotate(l.arrow);
      g.beginPath(); g.moveTo(0, -26); g.lineTo(20, 0); g.lineTo(8, 0); g.lineTo(8, 24); g.lineTo(-8, 24); g.lineTo(-8, 0); g.lineTo(-20, 0); g.closePath();
      g.fill(); g.restore();
    }
  });
  return tex(c, { repeat: false });
}

// Kar tanesi / yağmur damlası noktası
export function makeDot(soft = true) {
  const [c, g] = makeCanvas(32, 32);
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(soft ? 0.4 : 0.8, 'rgba(255,255,255,0.8)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
  return tex(c, { repeat: false });
}

// Garaj zemini için neon halka dokusu
export function makeGarageFloor() {
  const S = 512;
  const [c, g] = makeCanvas(S, S);
  g.fillStyle = '#0b0d12'; g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(255,255,255,0.05)'; g.lineWidth = 2;
  for (let i = 0; i <= S; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(S, i); g.stroke(); }
  return tex(c);
}

// Aracın altındaki temas gölgesi: gövde altında koyu ve düz, kenarda yumuşak (yuvarlak leke değil)
export function makeCarShadow() {
  const W = 96, H = 192, [c, g] = makeCanvas(W, H), im = g.createImageData(W, H), sm = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = Math.abs(x / (W - 1) - 0.5) * 2, v = Math.abs(y / (H - 1) - 0.5) * 2, qx = Math.max(0, u - 0.52) / 0.48, qy = Math.max(0, v - 0.66) / 0.34, d = Math.hypot(qx, qy);
    im.data[(y * W + x) * 4 + 3] = 255 * 0.93 * Math.pow(1 - sm(0, 1, d), 1.25);
  }
  g.putImageData(im, 0, 0); return tex(c, { repeat: false });
}
// Far ve stop iç yapısı. Dört hücre yan yana: 0 geniş dikdörtgen, 1 ince bant, 2 yuvarlak, 3 dikey
export function makeLampMaps(kind) {
  const C = 256, mk = () => makeCanvas(C * 4, C), [c, g] = mk(), [e, h] = mk(), hd = kind === 'head';
  h.fillStyle = '#000'; h.fillRect(0, 0, C * 4, C);
  const cell = (i, fn) => { for (const q of [g, h]) { q.save(); q.beginPath(); q.rect(i * C, 0, C, C); q.clip(); q.translate(i * C, 0); } fn(); g.restore(); h.restore(); };
  const el = (q, x, y, rx, ry, st) => { q.fillStyle = st; q.beginPath(); q.ellipse(x, y, rx, ry, 0, 0, 6.2832); q.fill(); };
  const rad = (q, x, y, rx, ry, stops) => { q.save(); q.translate(x, y); q.scale(rx / ry, 1); const gr = q.createRadialGradient(0, 0, 0, 0, 0, ry); for (const [o, s] of stops) gr.addColorStop(o, s); q.fillStyle = gr; q.beginPath(); q.arc(0, 0, ry, 0, 6.2832); q.fill(); q.restore(); };
  const projector = (x, y, ry, asp) => { const rx = ry / asp; rad(g, x, y, rx * 1.28, ry * 1.28, [[0, '#dfe4e8'], [0.72, '#8d949b'], [0.8, '#f4f7f9'], [0.92, '#4a5056'], [1, '#15181c']]); rad(g, x, y, rx * 0.86, ry * 0.86, [[0, '#cfe0ee'], [0.35, '#6f8597'], [0.75, '#1c242c'], [1, '#0a0d10']]); el(g, x - rx * 0.28, y - ry * 0.32, rx * 0.2, ry * 0.16, 'rgba(255,255,255,.85)'); rad(h, x, y, rx, ry, [[0, '#fff'], [0.45, '#e8e8e8'], [0.8, '#6b6b6b'], [1, '#101010']]); };
  if (hd) {
    for (const [i, asp] of [[0, 3], [1, 7]]) cell(i, () => {
      const bg = g.createLinearGradient(0, 0, 0, C); bg.addColorStop(0, '#30353b'); bg.addColorStop(0.5, '#15181c'); bg.addColorStop(1, '#23272c'); g.fillStyle = bg; g.fillRect(0, 0, C, C);
      g.fillStyle = 'rgba(255,255,255,.05)'; for (let x = 0; x < C; x += 9) g.fillRect(x, 0, 3, C);
      projector(C * 0.32, C * 0.5, C * 0.3, asp); projector(C * 0.66, C * 0.5, C * 0.27, asp);
      g.fillStyle = '#eef4f8'; g.fillRect(6, C * 0.86, C - 12, C * 0.08); g.fillRect(C * 0.955, C * 0.15, C * 0.03, C * 0.75); h.fillStyle = '#cfcfcf'; h.fillRect(6, C * 0.86, C - 12, C * 0.08); h.fillRect(C * 0.955, C * 0.15, C * 0.03, C * 0.75);
      g.fillStyle = '#c56a1c'; g.fillRect(C * 0.86, C * 0.14, C * 0.075, C * 0.62); h.fillStyle = '#241004'; h.fillRect(C * 0.86, C * 0.14, C * 0.075, C * 0.62);
    });
    cell(2, () => { g.fillStyle = '#c9ced2'; g.fillRect(0, 0, C, C); rad(g, 128, 128, 128, 128, [[0, '#ffffff'], [0.18, '#f2f5f7'], [0.24, '#7d858c'], [0.6, '#d5dade'], [0.88, '#8c949b'], [1, '#3a4046']]); g.strokeStyle = 'rgba(60,70,80,.28)'; g.lineWidth = 2; for (let x = 10; x < C; x += 15) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, C); g.stroke(); } el(g, 92, 84, 26, 15, 'rgba(255,255,255,.7)'); rad(h, 128, 128, 126, 126, [[0, '#fff'], [0.3, '#d9d9d9'], [0.8, '#6a6a6a'], [1, '#1c1c1c']]); });
    cell(3, () => { g.fillStyle = '#eef4f8'; g.fillRect(0, 0, C, C); h.fillStyle = '#e8e8e8'; h.fillRect(0, 0, C, C); });
  } else {
    const glass = () => { const bg = g.createLinearGradient(0, 0, 0, C); bg.addColorStop(0, '#6d0a0c'); bg.addColorStop(0.45, '#a51214'); bg.addColorStop(1, '#4a0507'); g.fillStyle = bg; g.fillRect(0, 0, C, C); };
    const grid = (sx, sy, a) => { g.fillStyle = `rgba(20,0,0,${a})`; for (let x = 0; x < C; x += sx) g.fillRect(x, 0, 2, C); for (let y = 0; y < C; y += sy) g.fillRect(0, y, C, 2); };
    cell(0, () => { glass(); grid(10, 22, 0.35); h.fillStyle = '#7a7a7a'; h.fillRect(C * 0.3, 12, C * 0.67, C - 24); for (let x = 0; x < 5; x++) rad(h, C * (0.38 + x * 0.13), C / 2, 13, 60, [[0, '#fff'], [1, '#8a8a8a']]); g.fillStyle = '#d9dde0'; g.fillRect(6, C * 0.12, C * 0.15, C * 0.76); h.fillStyle = '#0a0a0a'; h.fillRect(0, 0, C * 0.2, C); g.fillStyle = '#c4611a'; g.fillRect(C * 0.185, C * 0.12, C * 0.09, C * 0.76); });
    cell(1, () => { glass(); grid(6, 300, 0.25); h.fillStyle = '#4a4a4a'; h.fillRect(0, 0, C, C); h.fillStyle = '#fff'; h.fillRect(0, C * 0.32, C, C * 0.36); g.fillStyle = '#d23030'; g.fillRect(0, C * 0.32, C, C * 0.36); });
    cell(2, () => { glass(); rad(g, 128, 128, 128, 128, [[0, '#e04a3c'], [0.3, '#a01012'], [0.34, '#5a0607'], [0.7, '#b51a1a'], [0.92, '#6d0a0c'], [1, '#d5d8da']]); rad(h, 128, 128, 122, 122, [[0, '#fff'], [0.3, '#cfcfcf'], [0.36, '#555'], [0.75, '#a0a0a0'], [1, '#1a1a1a']]); });
    cell(3, () => { glass(); grid(22, 12, 0.35); h.fillStyle = '#8f8f8f'; h.fillRect(20, 10, C - 40, C * 0.6); h.fillStyle = '#fff'; h.fillRect(C * 0.4, 14, C * 0.2, C * 0.58); g.fillStyle = '#d9dde0'; g.fillRect(14, C * 0.8, C - 28, C * 0.15); g.fillStyle = '#c4611a'; g.fillRect(14, C * 0.67, C - 28, C * 0.11); });
  }
  const o = { repeat: false }; return { map: tex(c, o), emissiveMap: tex(e, o) };
}
// Kontrol noktası pankartı
export function makeBanner(txt, col) {
  const [c, g] = makeCanvas(1024, 96); g.fillStyle = col; g.fillRect(0, 0, 1024, 96); g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 7); g.fillRect(0, 89, 1024, 7);
  g.font = 'italic 900 58px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const x of [200, 824]) g.fillText(txt, x, 50); g.font = '900 40px system-ui, sans-serif'; g.fillText('İSTANBUL RUSH', 512, 50); return tex(c, { repeat: false });
}

// Çınar kabuğu: soyulan açık ve koyu yamalar, dikey çatlaklar
export function makeBark() {
  const W = 128, H = 256, r = mulberry32(55), h = new Float32Array(W * H), [c, g] = makeCanvas(W, H), im = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = tileNoise(x / 32, y / 64, 4, 3), b = tileNoise(x / 8, y / 64, 16, 5), p = a > 0.56 ? 1 : a > 0.5 ? (a - 0.5) / 0.06 : 0, cr = Math.max(0, 1 - Math.abs(b - 0.5) * 9), i = y * W + x;
    h[i] = p * 0.35 + b * 0.4 - cr * 0.5; const v = (92 + p * 58 + (b - 0.5) * 50) * (1 - cr * 0.45) + (r() - 0.5) * 12;
    im.data[i * 4] = v * 1.03; im.data[i * 4 + 1] = v * 0.93; im.data[i * 4 + 2] = v * 0.76; im.data[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0); return { map: tex(c), normalMap: heightToNormal(h, W, H, 2.2) };
}

// ---------------- KARA SURLARI: küçük kireçtaşı blokları ve ince tuğla hatılları ----------------
// Bir döşeme 6,4 m × 6,4 m. Oranlar gerçek Theodosius surlarının fotoğraflarına göre: ~2,7 m taş, ~0,5 m beş sıra tuğla.
export function makeTheodosian(S = 1024) {
  const rnd = mulberry32(413), [c, g] = makeCanvas(S, S, true), im = g.createImageData(S, S), d = im.data, H = new Float32Array(S * S), pm = S / 6.4;
  const rows = []; let y = 0;
  for (let cyc = 0; cyc < 2; cyc++) {
    for (let k = 0; k < 10; k++) rows.push({ y0: y, y1: y += 0.27, brick: false });
    for (let k = 0; k < 5; k++) rows.push({ y0: y, y1: y += 0.1, brick: true });
  }
  const STONE = [[205, 194, 172], [190, 180, 160], [214, 204, 184], [172, 165, 152], [201, 178, 152], [182, 170, 146], [222, 214, 198]], BR = [[168, 92, 66], [152, 80, 58], [182, 108, 80], [140, 78, 60], [176, 120, 94]];
  for (const r of rows) {
    const a = Math.round(r.y0 * pm), b = Math.min(S, Math.round(r.y1 * pm)); let x = -rnd() * 0.5 * pm;
    while (x < S) {
      const w = (r.brick ? 0.3 + rnd() * 0.12 : 0.3 + Math.pow(rnd(), 1.4) * 0.5) * pm, P = r.brick ? BR : STONE, col = P[Math.floor(rnd() * P.length)], k = 0.86 + rnd() * 0.24, gone = !r.brick && rnd() < 0.045, wear = rnd(), rad = (r.brick ? 0.03 : 0.05 + wear * 0.05) * pm, jog = (rnd() - 0.5) * 0.02 * pm;
      for (let yy = a; yy < b; yy++) for (let xx = Math.floor(x); xx < x + w; xx++) {
        if (xx < 0 || xx >= S) continue;
        const u = xx - x, v = yy - a, j = (r.brick ? 0.022 : 0.018) * pm, e = Math.min(u - j + jog, w - u - j, v - j, b - a - v - j), i = ((S - 1 - yy) * S + xx), q = Math.max(0, Math.min(1, e / rad));
        const o = i * 4;
        if (e <= 0) { const m = 0.78 + rnd() * 0.12; d[o] = 176 * m; d[o + 1] = 164 * m; d[o + 2] = 144 * m; H[i] = 0.18 + rnd() * 0.05; }
        else { const m = k * (gone ? 0.42 : 0.80 + 0.20 * q) * (0.94 + rnd() * 0.10); d[o] = col[0] * m; d[o + 1] = col[1] * m; d[o + 2] = col[2] * m; H[i] = gone ? 0.05 : 0.35 + 0.55 * Math.sqrt(q) - wear * 0.12 + rnd() * 0.05; }
        d[o + 3] = 255;
      }
      x += w;
    }
  }
  // yıllanma: akıntı izleri, liken, isli lekeler
  for (let yy = 0; yy < S; yy++) for (let xx = 0; xx < S; xx++) {
    const i = yy * S + xx, n = tileNoise(xx / S * 7, yy / S * 7, 7, 3), n2 = tileNoise(xx / S * 24, yy / S * 5, 24, 1), k = 0.78 + n * 0.36 - Math.max(0, n2 - 0.6) * 0.55, li = Math.max(0, n - 0.62) * 1.2, o = i * 4;
    d[o] = d[o] * k * (1 - li * 0.25); d[o + 1] = d[o + 1] * k; d[o + 2] = d[o + 2] * k * (1 - li * 0.4); H[i] += (n - 0.5) * 0.22;
  }
  g.putImageData(im, 0, 0);
  return { map: tex(c), normalMap: heightToNormal(H, S, S, S / 256 * 1.3) };
}
// Mermer kaplama (Altın Kapı): iri, ince derzli bloklar; koyu yağmur izleri
export function makeMarble(S = 512) {
  const rnd = mulberry32(390), [c, g] = makeCanvas(S, S, true), H = new Float32Array(S * S).fill(0.8);
  g.fillStyle = '#8d8a83'; g.fillRect(0, 0, S, S); const n = 8, h = S / n;
  for (let r = 0; r < n; r++) for (let x = -rnd() * 60; x < S;) { const w = 60 + rnd() * 90, v = 196 + rnd() * 38; g.fillStyle = `rgb(${v},${v - 3},${v - 11})`; g.fillRect(x + 1, r * h + 1, w - 2, h - 2); for (let y = 0; y < h; y++) { const q = Math.round(x); if (q >= 0 && q < S) H[(Math.floor(r * h + y)) * S + q] = 0.3; } for (let q = Math.max(0, Math.round(x)); q < Math.min(S, x + w); q++) H[Math.floor(r * h) * S + q] = 0.3; x += w; }
  for (let k = 0; k < 46; k++) { const x = rnd() * S, w = 3 + rnd() * 16, a = 0.06 + rnd() * 0.16; g.fillStyle = `rgba(52,50,46,${a})`; g.fillRect(x, 0, w, S); }
  const im = g.getImageData(0, 0, S, S); for (let i = 0; i < S * S; i++) { const k = 0.84 + tileNoise((i % S) / S * 9, Math.floor(i / S) / S * 9, 9, 3) * 0.3; for (let q = 0; q < 3; q++) im.data[i * 4 + q] *= k; } g.putImageData(im, 0, 0);
  return { map: tex(c), normalMap: heightToNormal(H, S, S, 2) };
}
// Kayar kalıp betonu: köprü kuleleri (yatay döküm izleri, hafif lekeler)
export function makePylon(S = 512) {
  const rnd = mulberry32(322), [c, g] = makeCanvas(S, S, true); g.fillStyle = '#b9b8b2'; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += S / 16) { const v = 168 + rnd() * 30; g.fillStyle = `rgba(${v},${v},${v - 5},.55)`; g.fillRect(0, y, S, S / 16); g.fillStyle = 'rgba(70,70,66,.45)'; g.fillRect(0, y, S, 1.6); }
  for (let k = 0; k < 50; k++) { g.fillStyle = `rgba(80,78,72,${rnd() * 0.07})`; g.fillRect(rnd() * S, rnd() * S, 2 + rnd() * 8, 40 + rnd() * 180); }
  return tex(c);
}
// Belgrad Ormanı zemini: koyu toprak üstünde kayın ve meşe yaprakları
export function makeLitter(S = 512) {
  const rnd = mulberry32(1521), [c, g] = makeCanvas(S, S, true); g.fillStyle = '#3a2a1c'; g.fillRect(0, 0, S, S);
  const COL = ['#a2562a', '#8a4523', '#c07a34', '#7a4a28', '#b5652c', '#d09a4a', '#6b4327', '#94562f', '#5c5a2c'];
  for (let k = 0; k < 2600; k++) {
    const L = 7 + rnd() * 9, x = rnd() * S, y = rnd() * S, a = rnd() * 6.283, late = k / 2600, sq = 0.3 + rnd() * 0.25;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const X = x + ox, Y = y + oy; if (X < -20 || X > S + 20 || Y < -20 || Y > S + 20) continue; g.save(); g.translate(X, Y); g.rotate(a);
      g.fillStyle = 'rgba(10,6,3,.4)'; g.beginPath(); g.ellipse(1.5, 2, L, L * sq, 0, 0, 6.3); g.fill(); g.fillStyle = COL[k % COL.length]; g.globalAlpha = 0.55 + late * 0.45; g.beginPath(); g.moveTo(-L, 0); g.quadraticCurveTo(0, -L * sq * 2, L, 0); g.quadraticCurveTo(0, L * sq * 2, -L, 0); g.fill(); g.strokeStyle = 'rgba(50,25,10,.55)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L, 0); g.stroke(); g.restore(); }
  }
  return tex(c);
}
// Belgrad Ormanı yön levhası
export function makeWoodSign(title, rows) {
  const [c, g] = makeCanvas(512, 640); g.fillStyle = '#4a2c1c'; g.fillRect(0, 0, 512, 640); for (let y = 0; y < 640; y += 5) { g.fillStyle = `rgba(${20 + (y * 37 % 40)},10,4,.16)`; g.fillRect(0, y, 512, 2); }
  g.strokeStyle = '#e9e2d2'; g.lineWidth = 6; g.strokeRect(28, 28, 456, 164); g.strokeRect(28, 216, 456, 396); g.fillStyle = '#efe8d8'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = '900 58px "Arial Black", Arial, sans-serif'; title.forEach((t, i) => g.fillText(t, 256, title.length > 1 ? 82 + i * 62 : 110));
  g.font = '700 35px Arial, sans-serif'; rows.forEach(([a, b], i) => { g.textAlign = 'left'; g.fillText('• ' + a, 48, 268 + i * 72); g.textAlign = 'right'; g.fillText(b, 464, 268 + i * 72); });
  return tex(c, { repeat: false });
}
