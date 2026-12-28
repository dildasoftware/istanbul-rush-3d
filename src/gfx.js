// Gerçekçi görüntü katmanı: kaportada canlı çevre yansıması, far ışığı, asfalt çatlak/yama haritası, hacimsel far huzmesi, süspansiyon yayı.
import * as THREE from 'three';
import { mulberry32, clamp } from './util.js';

// ---------- Kaportada canlı çevre yansıması ----------
// Oyuncunun çevresi küçük bir küp dokuya çizilir. Her karede en çok tek yüz yenilenir; telefonda daha seyrek ve daha küçüktür.
const blank = typeof document === "undefined" ? null : new THREE.CubeTexture(Array.from({ length: 6 }, () => { const c = document.createElement("canvas"); c.width = c.height = 1; return c; })); if (blank) blank.needsUpdate = true; // testler tarayıcısız çalışır
export const liveU = { liveMap: { value: blank }, liveOn: { value: 0 } };
export function createLiveReflection(renderer, scene) {
  let rt = null, cube = null, face = 0, frame = 0, ready = false, fade = 0, size = 0;
  const api = {
    faces: 0,
    reset() { ready = false; face = 0; fade = 0; liveU.liveOn.value = 0; },
    // mode: 0 kapalı, 1 telefon, 2 orta, 3 yüksek
    update(pos, mode, hide, dt) {
      if (!mode) { if (ready || fade) api.reset(); return; }
      const S = mode === 1 ? 64 : mode === 2 ? 128 : 192;
      if (size !== S) {
        if (rt) rt.dispose(); size = S; api.reset();
        rt = new THREE.WebGLCubeRenderTarget(S, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
        cube = new THREE.CubeCamera(0.5, mode === 1 ? 140 : 320, rt); cube.coordinateSystem = renderer.coordinateSystem; cube.updateCoordinateSystem();
      }
      if (ready) { fade = Math.min(1, fade + dt * 3); }
      const every = mode === 1 ? 5 : mode === 2 ? 3 : 1;
      if (ready && frame++ % every) { liveU.liveOn.value = fade; return; }
      cube.position.set(pos.x, pos.y + 0.95, pos.z); cube.updateMatrixWorld(true);
      const vis = hide.map((o) => o.visible); for (const o of hide) o.visible = false;
      // çizerken kendi dokusunu okumasın
      liveU.liveMap.value = blank; liveU.liveOn.value = 0;
      const sa = renderer.shadowMap.autoUpdate, prt = renderer.getRenderTarget(), tm = renderer.toneMapping; renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.NoToneMapping;
      const n = ready ? 1 : 6; // ilk seferde altı yüz birden
      for (let k = 0; k < n; k++) {
        rt.texture.generateMipmaps = face === 5; renderer.setRenderTarget(rt, face); renderer.clear(); renderer.render(scene, cube.children[face]); api.faces++;
        face = (face + 1) % 6;
      }
      rt.texture.generateMipmaps = true;
      renderer.setRenderTarget(prt); renderer.shadowMap.autoUpdate = sa; renderer.toneMapping = tm;
      hide.forEach((o, i) => { o.visible = vis[i]; });
      ready = true; liveU.liveMap.value = rt.texture; liveU.liveOn.value = fade;
    },
  };
  return api;
}
// Fiziksel malzemenin vernik (clear coat) ve metalik katmanına canlı yansımayı bağlar
export function liveReflect(m, { base = 0.9, coat = 2.4 } = {}) {
  if (m.userData.live) return m; m.userData.live = true;
  const prev = m.onBeforeCompile, pk = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    Object.assign(sh.uniforms, liveU);
    sh.fragmentShader = ('uniform samplerCube liveMap; uniform float liveOn;\n' + sh.fragmentShader).replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      #if defined( RE_IndirectSpecular ) && defined( USE_CLEARCOAT )
      if (liveOn > 0.0) {
        vec3 lvR = inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix);
        vec3 lvB = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
        clearcoatRadiance = mix(clearcoatRadiance, min(textureLod(liveMap, vec3(lvR.x, lvR.yz), 0.6).rgb, vec3(9.0)) * ${coat.toFixed(2)}, liveOn);
        radiance = mix(radiance, min(textureLod(liveMap, vec3(lvB.x, lvB.yz), 3.2).rgb, vec3(6.0)) * ${base.toFixed(2)}, liveOn * 0.85);
      }
      #endif`).replace('#include <opaque_fragment>', `{ float pk = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); if (pk > 0.9) outgoingLight *= (0.9 + (pk - 0.9) / (1.0 + (pk - 0.9) * 2.2)) / pk; } // güneş parlaması kaportayı yakmaz\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `${pk}|live${base}_${coat}`;
  return m;
}

// ---------- Asfalt ayrıntı haritası: R çatlak, G katran yaması, B yağ ve lastik lekesi ----------
export function makeRoadDetail(S = 512) {
  const r = mulberry32(77), ch = [0, 1, 2].map(() => { const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); return g; });
  const wrap = (g, fn) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { g.save(); g.translate(ox, oy); fn(g); g.restore(); } };
  for (let k = 0; k < 9; k++) { // uzun çatlaklar ve dalları
    const pts = []; let x = r() * S, y = r() * S, a = r() * 6.28; const n = 18 + r() * 30;
    for (let i = 0; i < n; i++) { pts.push([x, y]); a += (r() - 0.5) * 0.9; x += Math.cos(a) * 7; y += Math.sin(a) * 7; }
    const w = 0.7 + r() * 0.9, br = pts.filter(() => r() < 0.16).map(([bx, by]) => { const q = [[bx, by]]; let b = r() * 6.28; for (let i = 0; i < 7; i++) { b += (r() - 0.5); bx += Math.cos(b) * 5; by += Math.sin(b) * 5; q.push([bx, by]); } return q; });
    wrap(ch[0], (g) => { g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineJoin = 'round'; for (const [q, lw] of [[pts, w], ...br.map((b) => [b, w * 0.6])]) { g.lineWidth = lw; g.beginPath(); q.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke(); } });
  }
  for (let k = 0; k < 3; k++) { const x = r() * S, y = r() * S, w = 40 + r() * 90, h = 30 + r() * 60; wrap(ch[1], (g) => { g.fillStyle = `rgba(255,255,255,${0.5 + r() * 0.3})`; g.fillRect(x, y, w, h); }); wrap(ch[0], (g) => { g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.6; g.strokeRect(x, y, w, h); }); }
  for (let k = 0; k < 16; k++) { const x = r() * S, y = r() * S, R = 6 + r() * 26; wrap(ch[2], (g) => { const gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, `rgba(255,255,255,${0.3 + r() * 0.4})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - R, y - R, R * 2, R * 2); }); }
  const D = ch.map((g) => g.getImageData(0, 0, S, S).data), d = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S * 4; i += 4) { d[i] = D[0][i]; d[i + 1] = D[1][i]; d[i + 2] = D[2][i]; d[i + 3] = 255; }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

// ---------- Hacimsel far huzmesi: kenarı yumuşak koni ----------
export function makeBeamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { op: { value: 0 }, col: { value: new THREE.Color(1, 0.93, 0.82) }, len: { value: 18 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vN, vV; varying float vD; uniform float len; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vD = clamp(length(position) / len, 0.0, 1.0); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying vec3 vN, vV; varying float vD; uniform float op; uniform vec3 col; void main(){ float e = abs(dot(normalize(vN), normalize(vV))); float a = op * pow(e, 1.6) * pow(1.0 - vD, 1.7) * smoothstep(0.0, 0.05, vD); gl_FragColor = vec4(col * a, a); }',
  });
}

// ---------- Süspansiyon: kütle, yay, sönüm (ikinci derece; ani hareketten sonra bir kez salınır) ----------
export class Spring {
  constructor(freq, damp) { this.w = freq * 6.283; this.z = damp; this.x = 0; this.v = 0; }
  step(target, dt) { const n = Math.max(1, Math.ceil(dt / 0.008)), h = Math.min(dt, 0.1) / n; for (let i = 0; i < n; i++) { this.v += (this.w * this.w * (target - this.x) - 2 * this.z * this.w * this.v) * h; this.x += this.v * h; } return this.x; }
  kick(v) { this.v += v; }
  reset() { this.x = this.v = 0; }
}
export const speedFov = (sp, nitro) => 21 * Math.pow(clamp(sp / 62, 0, 1), 0.85) + (nitro ? 8 : 0); // hız arttıkça açılan görüş (derece)

// ---------- Cam arkasında iç mekân ----------
// Koltuklar, sürücü, direksiyon ve torpido ayrı model olarak çizilmez: cam pikselinden içeri ışın atılır ve basit hacimlerle kesiştirilir.
// Her araca (trafik dahil) derinliği olan bir iç mekân verir, ek çizim çağrısı yoktur.
export const cabinU = { cabL: { value: new THREE.Color(0.5, 0.52, 0.55) }, cabSky: { value: new THREE.Color(0.6, 0.7, 0.8) } };
export function cabinGlass(m) {
  if (m.userData.cabin) return m; m.userData.cabin = true;
  const prev = m.onBeforeCompile, pk = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r); Object.assign(sh.uniforms, cabinU);
    sh.vertexShader = 'attribute vec4 cabA; attribute vec4 cabB; attribute vec2 cabC; varying vec4 vCA, vCB; varying vec2 vCC; varying vec3 vCP, vCO;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vCA = cabA; vCB = cabB; vCC = cabC; vCP = position; vCO = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;`);
    sh.fragmentShader = `varying vec4 vCA, vCB; varying vec2 vCC; varying vec3 vCP, vCO; uniform vec3 cabL, cabSky;
      // yumuşak kenarlı kutu ve elips kesişimi; uzaklık ve basit ışık döner
      vec2 cbBox(vec3 o, vec3 d, vec3 c, vec3 h, float tilt) { float cs = cos(tilt), sn = sin(tilt); o -= c; o = vec3(o.x, cs * o.y - sn * o.z, sn * o.y + cs * o.z); d = vec3(d.x, cs * d.y - sn * d.z, sn * d.y + cs * d.z);
        vec3 iv = 1.0 / d, a = (-h - o) * iv, b = (h - o) * iv, mn = min(a, b), mx = max(a, b); float n = max(max(mn.x, mn.y), mn.z), f = min(min(mx.x, mx.y), mx.z); if (n > f || f < 0.0) return vec2(1e5, 0.0);
        vec3 p = (o + d * n) / h, q = abs(p); float ed = max(max(min(q.x, q.y), min(q.y, q.z)), min(q.x, q.z)); float top = step(0.98, p.y); return vec2(n, (0.62 + 0.5 * top + 0.14 * p.y) * (1.0 - 0.45 * smoothstep(0.75, 1.0, ed) * (1.0 - top)) * (0.9 + 0.1 * smoothstep(0.02, 0.06, abs(abs(p.x) - 0.62)))); }
      vec2 cbEll(vec3 o, vec3 d, vec3 c, vec3 h) { vec3 a = (o - c) / h, e = d / h; float A = dot(e, e), B = dot(a, e), C = dot(a, a) - 1.0, D = B * B - A * C; if (D < 0.0) return vec2(1e5, 0.0); float t = (-B - sqrt(D)) / A; if (t < 0.0) return vec2(1e5, 0.0); vec3 n = normalize((a + e * t) / h); return vec2(t, 0.55 + 0.45 * n.y + 0.12 * abs(n.x)); }
      vec3 cabin(vec3 o, vec3 d) {
        float ez = vCA.x, sy = vCA.y, sx = vCA.z, roof = vCA.w, bh = min(0.60, roof - 0.32 - sy), belt = vCB.w; vec2 h; float T = 1e4; vec3 col = vec3(0.0);
        vec3 seat = vec3(0.066, 0.064, 0.066), dash = vec3(0.045);
        #define PUT(H, C) h = H; if (h.x < T) { T = h.x; col = (C) * h.y; }
        for (int i = 0; i < 2; i++) { float s = i == 0 ? 1.0 : -1.0;
          PUT(cbBox(o, d, vec3(s * sx, sy + 0.08 + bh * 0.5, ez - 0.12), vec3(0.235, bh * 0.5, 0.07), -0.2), seat)
          PUT(cbBox(o, d, vec3(s * sx, sy + bh + 0.15, ez - 0.13 - bh * 0.2), vec3(0.13, 0.075, 0.045), -0.2), seat) }
        if (vCC.x < 90.0) { PUT(cbBox(o, d, vec3(0.0, sy + 0.06 + bh * 0.45, vCC.x), vec3(vCB.z * 0.8, bh * 0.45, 0.08), -0.2), seat * 0.9) }
        PUT(cbBox(o, d, vec3(0.0, belt - 0.12, vCB.x - 0.12), vec3(vCB.z * 0.95, 0.13, 0.22), 0.0), dash)
        // sürücü: gövde, baş, saç, kollar; önünde direksiyon
        float hy = min(sy + bh + 0.12, roof - 0.23);
        PUT(cbEll(o, d, vec3(sx, hy - 0.42, ez + 0.04), vec3(0.215, 0.31, 0.145)), vec3(0.09, 0.11, 0.17))
        PUT(cbEll(o, d, vec3(sx, hy, ez + 0.05), vec3(0.082, 0.118, 0.1)), vec3(0.50, 0.30, 0.20))
        if (T == h.x && h.x < 9e4) { vec3 f = o + d * T - vec3(sx, hy, ez + 0.05); if (f.z > 0.03) { float ey = smoothstep(0.018, 0.012, length(vec2(abs(f.x) - 0.033, f.y - 0.012) * vec2(0.8, 1.2))); float br = step(abs(f.y - 0.014), 0.003) * step(abs(f.x), 0.05); col = mix(col, vec3(0.015), max(ey, br)); col = mix(col, vec3(0.2, 0.06, 0.05), smoothstep(0.004, 0.002, abs(f.y + 0.062)) * step(abs(f.x), 0.022)); } }
        PUT(cbEll(o, d, vec3(sx, hy + 0.035, ez + 0.03), vec3(0.09, 0.105, 0.1)), vec3(0.035, 0.024, 0.02))
        PUT(cbEll(o, d, vec3(sx + 0.17, hy - 0.40, ez + 0.24), vec3(0.055, 0.075, 0.25)), vec3(0.085, 0.105, 0.16))
        PUT(cbEll(o, d, vec3(sx - 0.17, hy - 0.40, ez + 0.24), vec3(0.055, 0.075, 0.25)), vec3(0.085, 0.105, 0.16))
        { float tz = (ez + 0.46 - o.z) / d.z; vec2 w = (o + d * tz).xy - vec2(sx, hy - 0.42); if (tz > 0.0 && tz < T && abs(length(w) - 0.17) < 0.016) { T = tz; col = vec3(0.02); } }
        // karşı camdan görünen dışarısı; bel çizgisinin altı ve direkler döşeme
        float tx = ((d.x > 0.0 ? vCB.z : -vCB.z) - o.x) / d.x, tf = ((d.z > 0.0 ? vCB.x : vCB.y) - o.z) / d.z, te = min(tx > 0.0 ? tx : 1e4, tf > 0.0 ? tf : 1e4);
        if (te < T) { vec3 e = o + d * te; float k = smoothstep(belt - 0.01, belt + 0.02, e.y) * (1.0 - smoothstep(roof - 0.14, roof - 0.10, e.y)); if (te == tx) { float mz = (vCB.x + vCB.y) * 0.5 - 0.1; k *= smoothstep(0.04, 0.06, abs(e.z - mz)) * smoothstep(vCB.y + 0.12, vCB.y + 0.2, e.z); } else k *= 1.0 - smoothstep(vCB.z * 0.72, vCB.z * 0.8, abs(e.x)); return mix(vec3(0.05, 0.048, 0.046) * cabL, cabSky * mix(0.45, 1.0, smoothstep(belt, roof, e.y)), k); }
        return col * cabL;
      }
` + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (vCC.y > 0.5 && vCA.y > 0.0) { float tr = vColor.r > 0.006 ? 0.8 : vColor.r > 0.0014 ? 0.55 : 0.1; vec3 cd = normalize(vCP - vCO); float fr = 1.0 - pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0); totalEmissiveRadiance += cabin(vCP + cd * 0.02, cd) * tr * fr * smoothstep(0.5, 0.8, vCC.y); }`);
  };
  m.customProgramCacheKey = () => pk + '|cabin'; return m;
}
