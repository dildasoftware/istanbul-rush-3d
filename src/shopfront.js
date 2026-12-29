// Dükkân içleri: vitrin camının arkasında gerçek derinliği olan oda (ışın-kutu kesişimi). Ek model ve çizim çağrısı yok.
import * as THREE from 'three';
import { mulberry32 } from './util.js';

export const shopU = { shopTex: { value: null }, shopL: { value: 1.2 } };
const C = 256, KINDS = 8;
// Üst sıra: arka duvarlar (8 dükkân türü). Alt sıra: vitrindeki ön plan (saydam zeminli)
function atlas() {
  const c = document.createElement('canvas'); c.width = C * KINDS; c.height = C * 2; const g = c.getContext('2d'), r = mulberry32(4242), R = (a, b) => a + r() * (b - a), pick = (a) => a[Math.floor(r() * a.length)];
  const cell = (i, row, fn) => { g.save(); g.beginPath(); g.rect(i * C, row * C, C, C); g.clip(); g.translate(i * C, row * C); fn(); g.restore(); };
  const wall = (a, b) => { const q = g.createLinearGradient(0, 0, 0, C); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(0, 0, C, C); };
  const box = (x, y, w, h, col) => { const q = g.createLinearGradient(x, 0, x + w, 0); q.addColorStop(0, col); q.addColorStop(0.25, col); q.addColorStop(1, 'rgba(0,0,0,.55)'); g.fillStyle = col; g.fillRect(x, y, w, h); g.globalAlpha = 0.55; g.fillStyle = q; g.fillRect(x, y, w, h); g.globalAlpha = 1; g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(x, y, w, 1.2); };
  const shelf = (y, col = '#5b4530') => { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, y + 5, C, 7); g.fillStyle = col; g.fillRect(0, y, C, 5); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(0, y, C, 1); };
  const goods = (y, hmin, hmax, wmin, wmax, pal, gap = 1) => { for (let x = 3; x < C - 6;) { const w = R(wmin, wmax), h = R(hmin, hmax), n = 1 + Math.floor(r() * 5), col = pick(pal); for (let k = 0; k < n && x < C - 6; k++, x += w + gap) { box(x, y - h, w, h, col); g.fillStyle = 'rgba(250,246,230,.6)'; g.fillRect(x + w * 0.15, y - h * 0.62, w * 0.7, h * 0.24); } x += r() < 0.2 ? 6 : 1; } };
  const lamp = (x, y, l = 24) => { g.strokeStyle = '#1b1b1b'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, y); g.stroke(); const q = g.createRadialGradient(x, y + 5, 1, x, y + 8, l); q.addColorStop(0, 'rgba(255,236,190,1)'); q.addColorStop(0.2, 'rgba(255,214,150,.65)'); q.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = q; g.fillRect(x - l, y - l, l * 2, l * 2 + 12); g.fillStyle = '#26221e'; g.beginPath(); g.moveTo(x - 9, y + 3); g.lineTo(x + 9, y + 3); g.lineTo(x + 3, y - 6); g.lineTo(x - 3, y - 6); g.fill(); };
  const muted = ['#8a4a3c', '#b08a48', '#4d6f5c', '#cfc6b2', '#4f6484', '#7d5a3e', '#93606f', '#3d4a52'];
  cell(0, 0, () => { wall('#cbbf9f', '#8f8162'); for (const y of [86, 142, 198, 250]) { goods(y, 22, 42, 6, 13, muted); shelf(y); } }); // bakkal
  cell(1, 0, () => { wall('#d7b98a', '#8a6238'); for (const y of [100, 156, 212]) { for (let x = 6; x < C - 20; x += R(19, 27)) { const w = R(17, 25), h = R(9, 14), q = g.createRadialGradient(x + w / 2, y - h * 0.8, 1, x + w / 2, y - h / 2, w * 0.7); q.addColorStop(0, '#e9b46a'); q.addColorStop(0.6, '#b9722f'); q.addColorStop(1, '#6d3b14'); g.fillStyle = q; g.beginPath(); g.ellipse(x + w / 2, y - h / 2, w / 2, h / 2, 0, 0, 6.3); g.fill(); } shelf(y, '#6b4a2a'); } lamp(70, 44); lamp(186, 44); }); // fırın
  cell(2, 0, () => { wall('#e4ded4', '#a59d92'); for (const y of [64, 156]) { g.strokeStyle = '#4a4a4c'; g.lineWidth = 3; g.beginPath(); g.moveTo(8, y); g.lineTo(C - 8, y); g.stroke(); for (let x = 14; x < C - 22; x += R(9, 13)) { const h = R(48, 74), w = R(9, 13), col = pick(['#2f3a4c', '#8b8378', '#b9a98f', '#6c2f35', '#e6e0d5', '#3f4c40', '#1f2124', '#a7664d']); const q = g.createLinearGradient(x, 0, x + w, 0); q.addColorStop(0, col); q.addColorStop(1, '#141414'); g.globalAlpha = 0.95; g.fillStyle = q; g.beginPath(); g.moveTo(x + w / 2 - 2, y + 2); g.lineTo(x + w, y + 9); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.lineTo(x, y + 9); g.fill(); g.globalAlpha = 1; } } }); // butik
  cell(3, 0, () => { wall('#eef3f0', '#b9c7c0'); for (const y of [92, 140, 188, 236]) { goods(y, 14, 27, 7, 15, ['#f2f4f2', '#dfe9ee', '#a9c9b9', '#7fb0c4', '#e7d9c4', '#d8a9a0', '#f7f7f4']); shelf(y, '#d5dcd8'); } g.fillStyle = '#1f9d55'; g.fillRect(112, 18, 32, 32); g.fillStyle = '#fff'; g.fillRect(124, 22, 8, 24); g.fillRect(116, 30, 24, 8); }); // eczane
  cell(4, 0, () => { wall('#5a4334', '#2e2119'); for (const x of [18, 100, 182]) { g.fillStyle = '#c9a977'; g.fillRect(x - 4, 54, 64, 90); const q = g.createLinearGradient(x, 58, x + 56, 140); q.addColorStop(0, '#c7d2d6'); q.addColorStop(0.5, '#7f8b90'); q.addColorStop(1, '#b4bfc3'); g.fillStyle = q; g.fillRect(x, 58, 56, 82); g.fillStyle = '#20150f'; g.fillRect(x - 6, 152, 68, 10); box(x + 14, 168, 30, 48, '#7c2420'); box(x + 10, 206, 38, 14, '#8c2b25'); } lamp(59, 34, 28); lamp(141, 34, 28); lamp(223, 34, 28); }); // berber
  cell(5, 0, () => { wall('#6e5a45', '#38291e'); g.fillStyle = '#1e211f'; g.fillRect(24, 34, 92, 74); g.fillRect(138, 34, 92, 74); g.fillStyle = 'rgba(240,236,220,.75)'; for (const x0 of [32, 146]) for (let k = 0; k < 7; k++) { g.fillRect(x0, 44 + k * 9, R(30, 54), 2.6); g.fillRect(x0 + 62, 44 + k * 9, 12, 2.6); } g.fillStyle = '#8a6a48'; g.fillRect(0, 168, C, 88); g.fillStyle = 'rgba(0,0,0,.25)'; for (let x = 0; x < C; x += 18) g.fillRect(x, 174, 2, 82); g.fillStyle = '#d9cdb8'; g.fillRect(0, 160, C, 9); box(38, 128, 46, 32, '#b7bcc0'); goods(160, 12, 26, 8, 12, ['#efe9dc', '#7b4a2b', '#c9b48c']); lamp(60, 22, 30); lamp(128, 26, 30); lamp(196, 22, 30); }); // kahveci
  cell(6, 0, () => { wall('#8a7355', '#4b3a27'); for (const y of [54, 100, 146, 192, 240]) { goods(y, 28, 40, 3.2, 8, ['#6d2b2b', '#2f4a5e', '#c8b88f', '#3e5a43', '#8a6a3c', '#d6cfc0', '#4a3350', '#1f2a33'], 0.4); shelf(y, '#4a3420'); } }); // kitapçı
  cell(7, 0, () => { wall('#d9dde2', '#8f979f'); for (const [x, y, w, h] of [[14, 40, 104, 60], [136, 40, 104, 60], [14, 124, 70, 42], [94, 124, 70, 42], [174, 124, 66, 42]]) { g.fillStyle = '#0c0d10'; g.fillRect(x - 3, y - 3, w + 6, h + 6); const q = g.createLinearGradient(x, y, x + w, y + h), a = pick([['#1b4b8f', '#7fd0ff'], ['#7a2f6b', '#ffb37a'], ['#0f6b5a', '#b9f0a8'], ['#c2571f', '#ffe08a']]); q.addColorStop(0, a[0]); q.addColorStop(1, a[1]); g.fillStyle = q; g.fillRect(x, y, w, h); } goods(240, 18, 32, 14, 26, ['#f0f0ee', '#23262b', '#b8bec5']); shelf(240, '#c9ced3'); }); // elektronik
  // ön plan: masa, manken, saksı, tezgâh, afiş
  const shadow = (x, w) => { const q = g.createRadialGradient(x, 250, 2, x, 250, w); q.addColorStop(0, 'rgba(0,0,0,.55)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - w, 240, w * 2, 16); };
  const plant = (x) => { shadow(x, 26); box(x - 11, 222, 22, 30, '#a2674a'); for (let k = 0; k < 26; k++) { g.fillStyle = pick(['#2f5f37', '#3f7a45', '#24482c', '#5a8a4e']); g.save(); g.translate(x, 222); g.rotate(R(-1.25, 1.25)); g.beginPath(); g.ellipse(0, -R(18, 52), 4.5, 17, 0, 0, 6.3); g.fill(); g.restore(); } };
  const crate = (x, pal) => { shadow(x + 26, 36); box(x, 214, 52, 38, '#9a7448'); g.fillStyle = 'rgba(40,24,10,.5)'; for (const y of [224, 236]) g.fillRect(x, y, 52, 2); for (let k = 0; k < 26; k++) { const cx = x + R(5, 47), cy = R(203, 217), q = g.createRadialGradient(cx - 2, cy - 2, 0.5, cx, cy, 7), a = pick(pal); q.addColorStop(0, '#fff2d8'); q.addColorStop(0.25, a); q.addColorStop(1, 'rgba(20,10,0,.8)'); g.fillStyle = q; g.beginPath(); g.arc(cx, cy, 6.2, 0, 6.3); g.fill(); } };
  const manken = (x, top, bot) => { shadow(x, 24); g.fillStyle = '#d9cbb8'; g.beginPath(); g.ellipse(x, 92, 9, 12, 0, 0, 6.3); g.fill(); g.fillRect(x - 3, 102, 6, 10); const q = g.createLinearGradient(x - 22, 0, x + 22, 0); q.addColorStop(0, top); q.addColorStop(0.55, top); q.addColorStop(1, '#101010'); g.fillStyle = q; g.beginPath(); g.moveTo(x - 20, 116); g.quadraticCurveTo(x, 104, x + 20, 116); g.lineTo(x + 15, 172); g.lineTo(x - 15, 172); g.fill(); g.fillStyle = bot; g.fillRect(x - 14, 172, 13, 72); g.fillRect(x + 1, 172, 13, 72); };
  const table = (x) => { shadow(x, 34); g.fillStyle = '#3a2a1c'; g.fillRect(x - 2, 206, 4, 46); g.fillStyle = '#8b6640'; g.beginPath(); g.ellipse(x, 205, 27, 5, 0, 0, 6.3); g.fill(); for (const s of [-1, 1]) { g.fillStyle = '#26282a'; g.fillRect(x + s * 36 - 9, 214, 18, 4); g.fillRect(x + s * 36 + s * 8 - 1, 180, 3, 72); g.fillRect(x + s * 36 - s * 8 - 1, 216, 3, 36); } g.fillStyle = '#f2efe6'; g.fillRect(x - 9, 197, 7, 7); g.fillRect(x + 5, 197, 7, 7); };
  cell(0, 1, () => { crate(14, ['#c0392b', '#d35400']); crate(76, ['#4f8a3c', '#8bb04a']); crate(188, ['#e0a020', '#d9771e']); }); cell(1, 1, () => { box(0, 196, C, 60, '#7a5230'); g.fillStyle = 'rgba(200,225,235,.28)'; g.fillRect(6, 150, C - 12, 46); g.fillStyle = '#d9c7a8'; g.fillRect(0, 192, C, 5); });
  cell(2, 1, () => { manken(62, '#7c2f35', '#20242c'); manken(128, '#d8d0c2', '#6a5b49'); manken(196, '#2f4a6a', '#17181a'); }); cell(3, 1, () => { box(150, 176, 92, 76, '#eef1ef'); g.fillStyle = '#1f9d55'; g.fillRect(150, 186, 92, 5); plant(34); }); cell(4, 1, () => { plant(230); }); cell(5, 1, () => { table(64); table(182); });
  cell(6, 1, () => { box(96, 200, 110, 52, '#6a4a2c'); for (let k = 0; k < 7; k++) box(102 + k * 14, 176 + (k % 3) * 5, 12, 24 - (k % 3) * 5, pick(['#8a3a32', '#d8cfb8', '#35506a', '#4f6a4a'])); }); cell(7, 1, () => { box(20, 190, 90, 62, '#d6dadf'); box(38, 166, 54, 24, '#1a1c20'); plant(222); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}
// windowDepth'ten sonra uygulanır: pG = metre derinlik başına doku kayması
export function shopInterior(m) {
  if (!shopU.shopTex.value) shopU.shopTex.value = atlas();
  const prev = m.onBeforeCompile, pk = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r); Object.assign(sh.uniforms, shopU);
    sh.vertexShader = 'varying vec3 vShW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vShW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform sampler2D shopTex; uniform float shopL; varying vec3 vShW;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec2 q0 = vec2(pUv.x * 8.0, fract(pUv.y) * 16.0); float ds = length(vViewPosition);
        if (q0.y < 1.0 && ds < 110.0 && pOk > 0.5) {
          vec2 q = vec2(fract(q0.x), q0.y); float glassM = texture2D(roughnessMap, pUv).r;
          float in0 = smoothstep(0.09, 0.105, q.x) * smoothstep(0.91, 0.895, q.x) * smoothstep(0.125, 0.145, q.y) * smoothstep(0.735, 0.72, q.y) * smoothstep(0.275, 0.255, glassM) * smoothstep(110.0, 75.0, ds);
          if (in0 > 0.0) {
            vec3 cw = floor(vShW / 14.0); float id = fract(sin(dot(vec3(floor(q0.x), cw.x + cw.z * 3.0, 1.0), vec3(12.99, 78.23, 37.7))) * 43758.5); float kind = floor(id * 8.0), flip = step(0.5, fract(id * 57.3));
            vec2 dq = pG * vec2(8.0, 16.0); const float D = 3.6; vec2 rq = vec2(q.x, (q.y - 0.10) / 0.70);  vec2 rd = vec2(dq.x, dq.y / 0.70);
            float tx = rd.x > 0.0 ? (1.0 - rq.x) / max(rd.x, 1e-4) : -rq.x / min(rd.x, -1e-4), ty = rd.y > 0.0 ? (1.0 - rq.y) / max(rd.y, 1e-4) : -rq.y / min(rd.y, -1e-4), t = min(D, min(tx, ty));
            vec2 h = rq + rd * t; float dpth = t / D; vec3 c; vec2 at = vec2(1.0 / 8.0, 0.5);
            vec2 bu = clamp(vec2(flip > 0.5 ? 1.0 - h.x : h.x, h.y), 0.012, 0.988);
            vec3 back = texture2D(shopTex, (vec2(kind, 1.0) + bu) * at, -0.5).rgb, tone = texture2D(shopTex, (vec2(kind, 1.0) + vec2(0.5, 0.93)) * at, 4.0).rgb;
            if (t >= D - 1e-3) c = back * (0.72 + 0.5 * h.y);
            else if (t == ty) { if (rd.y > 0.0) { float pl = smoothstep(0.16, 0.13, abs(h.x - 0.5)) * smoothstep(0.42, 0.38, abs(fract(t * 0.8) - 0.5)); c = mix(tone * 0.75, vec3(2.4, 2.25, 1.95), pl); } else { vec2 fl = vec2(h.x * 5.0, t * 1.6); float tl = step(0.04, fract(fl.x)) * step(0.04, fract(fl.y)); c = mix(tone * vec3(0.42, 0.38, 0.34), back, 0.12) * (0.62 + 0.38 * tl); } }
            else { float sh2 = step(0.08, fract(h.y * 4.2)); vec3 sd = texture2D(shopTex, (vec2(kind, 1.0) + clamp(vec2(dpth, h.y), 0.02, 0.98)) * at, 0.5).rgb; c = mix(tone * 0.62, sd * 0.7, 0.75) * (0.7 + 0.3 * sh2); }
            c *= mix(0.95, 0.72, dpth);
            float tm = 0.75; if (tm < t) { vec2 mq = rq + rd * tm; if (mq.x > 0.01 && mq.x < 0.99 && mq.y > 0.0 && mq.y < 1.0) { vec4 fg = texture2D(shopTex, (vec2(kind, 0.0) + clamp(vec2(flip > 0.5 ? 1.0 - mq.x : mq.x, mq.y), 0.01, 0.99)) * at); c = mix(c, fg.rgb * 1.05, smoothstep(0.25, 0.8, fg.a)); } }
            float mul = kind == 2.0 || kind == 7.0 ? 1.0 : smoothstep(0.006, 0.012, abs(q.x - 0.5)); // orta kayıt
            c *= mul; totalEmissiveRadiance = mix(totalEmissiveRadiance, c * shopL, in0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), in0); roughnessFactor = mix(roughnessFactor, 0.06, in0); metalnessFactor = 0.0; normal = normalize(mix(normal, nonPerturbedNormal, in0));
          }
        } }`);
  };
  m.customProgramCacheKey = () => pk + '|shop'; return m;
}
