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
      #endif`);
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
