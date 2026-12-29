// Atmosfer: sokak lambalarının çevreyi aydınlatması, ıslak yolda gerçek yansıma, ışık huzmeleri, şehir parıltılı gece göğü.
// Lamba ışığı tek bir "ışık haritasından" okunur (yüzlerce gerçek ışık yerine), bu yüzden telefonda da hızlıdır.
import * as THREE from 'three';
import * as M from './map.js';
import { clamp, valueNoise } from './util.js';

const WW = (M.W * 2).toFixed(1), W1 = M.W.toFixed(1);
const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); black.needsUpdate = true;
export const lampU = {
  headP: { value: new THREE.Vector4(0, 0, 0, 1) }, headI: { value: 0 }, headW: { value: 0.6 }, headY: { value: 0 },
  lampMap: { value: black }, lampI: { value: 0 }, lampCol: { value: new THREE.Color(1.0, 0.6, 0.3) },
};
export const wetU = {
  reflMap: { value: black }, reflMat: { value: new THREE.Matrix4() }, reflOn: { value: 0 }, wetAmt: { value: 0 }, snowRd: { value: 0 }, puddleMap: { value: black }, roadDet: { value: black },
};

function chain(m, key, fn) {
  const prev = m.onBeforeCompile, pk = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
  m.onBeforeCompile = (sh, r) => { if (prev) prev.call(m, sh, r); fn(sh); };
  m.customProgramCacheKey = () => pk + key;
}
const VERT = `#include <project_vertex>
  vec4 lwp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    lwp = instanceMatrix * lwp;
  #endif
  vLW = (modelMatrix * lwp).xyz;`;
// Malzemeyi lamba ışığına duyarlı yapar. wet: yol ve kaldırım yansıması
export function lampLit(m, { k = 1, wet = 0, ao = false } = {}) {
  if (!m || m.userData.lampLit) return m;
  m.userData.lampLit = true;
  chain(m, `|lamp${k}w${wet}${ao ? 'a' : ''}`, (sh) => {
    Object.assign(sh.uniforms, lampU);
    if (wet) Object.assign(sh.uniforms, wetU);
    sh.vertexShader = 'varying vec3 vLW;\n' + (wet ? 'uniform mat4 reflMat; varying vec4 vRP;\n' : '') + sh.vertexShader.replace('#include <project_vertex>', VERT + (wet ? '\n vRP = reflMat * vec4(vLW, 1.0);' : ''));
    let f = 'varying vec3 vLW; uniform sampler2D lampMap; uniform float lampI; uniform vec3 lampCol; uniform vec4 headP; uniform float headI, headW, headY;\n' + (wet ? 'varying vec4 vRP; uniform sampler2D reflMap; uniform sampler2D puddleMap; uniform sampler2D roadDet; uniform float reflOn; uniform float wetAmt; uniform float snowRd;\nfloat gPud = 0.0, gSoft = 0.0; vec3 gDet = vec3(0.0);\n' : '') + sh.fragmentShader;
    if (wet) {
      // yolda büyük ölçekli doğal farklılık: yama, lastik izi, eski asfalt (tekrar eden doku hissini kırar)
      f = f.replace('#include <map_fragment>', `#include <map_fragment>
        { float a = texture2D(puddleMap, vLW.xz / 61.0).r, b = texture2D(puddleMap, vLW.zx / 17.0 + 0.37).r;
          gPud = smoothstep(0.50, 0.66, a * 0.65 + b * 0.35);
          diffuseColor.rgb *= 0.80 + a * 0.32 + (b - 0.5) * 0.22;
          ${wet === 1 ? `gDet = texture2D(roadDet, vLW.xz / 14.0).rgb; vec3 dt2 = texture2D(roadDet, vLW.zx / 37.0 + 0.21).rgb;
          gDet = vec3(max(gDet.r, dt2.r * 0.55) * (0.35 + 0.65 * smoothstep(0.42, 0.6, a)), gDet.g * smoothstep(0.5, 0.62, b + a * 0.3), max(gDet.b, dt2.b));
          diffuseColor.rgb *= (1.0 - gDet.r * 0.62) * (1.0 - gDet.g * 0.30) * (1.0 - gDet.b * 0.26);` : ''}
          diffuseColor.rgb *= mix(1.0, 0.62 - gPud * 0.2, wetAmt);
          // kar: yolda yer yer örtü, birikintilerde kalın
          if (snowRd > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.95), snowRd * smoothstep(0.34, 0.62, a * 0.6 + b * 0.4));
          // bina dipleri, kaldırım kenarı ve direk altlarında temas gölgesi
          diffuseColor.rgb *= mix(0.42, 1.0, texture2D(lampMap, (vLW.xz + ${W1}) / ${WW}).g); }`)
        .replace('#include <normal_fragment_maps>', `vec3 nFlat = normal;
        #include <normal_fragment_maps>
        normal = normalize(mix(normal, nFlat, max(wetAmt * (0.45 + gPud * 0.5), gSoft)));`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor - gDet.g * 0.14 - gDet.b * 0.22 + gDet.r * 0.1, 0.2, 1.0);
        roughnessFactor = mix(roughnessFactor, 0.34 - gPud * 0.24, wetAmt * (1.0 - gSoft * 0.85));`)
        .replace('#include <opaque_fragment>', `
        if (wetAmt > 0.01 && reflOn > 0.5) {
          vec3 vd = normalize(vViewPosition);
          float fr = pow(1.0 - clamp(dot(nFlat, vd), 0.0, 1.0), 2.2);
          vec2 uv = vRP.xy / vRP.w + (normal.xy - nFlat.xy) * (0.055 - gPud * 0.04);
          float sp = mix(0.018, 0.004, gPud);
          vec3 rc = texture2D(reflMap, uv).rgb * 0.34 + texture2D(reflMap, uv + vec2(0.0, sp)).rgb * 0.24 + texture2D(reflMap, uv - vec2(0.0, sp)).rgb * 0.18 + texture2D(reflMap, uv + vec2(0.0, sp * 2.4)).rgb * 0.14 + texture2D(reflMap, uv - vec2(0.0, sp * 2.4)).rgb * 0.10;
          float k = wetAmt * ${wet.toFixed(2)} * clamp((0.10 + 0.95 * fr) * mix(0.62, 1.0, gPud), 0.0, 0.92) * (1.0 - gSoft * 0.88); // çim ve yaprak ayna gibi parlamaz
          outgoingLight = mix(outgoingLight, rc, k);
        }
        #include <opaque_fragment>`);
    }
    if (ao) f = f.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb *= mix(0.56, 1.0, smoothstep(-0.4, 4.2, vLW.y));`);
    f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (lampI > 0.001) {
        vec3 lwn = inverseTransformDirection(normal, viewMatrix);
        float ll = texture2D(lampMap, (vLW.xz + lwn.xz * 1.6 + ${W1}) / ${WW}).r;
        ll *= exp(-max(vLW.y - 4.5, 0.0) * 0.17) * (0.62 + 0.38 * clamp(lwn.y, -0.4, 1.0));
        totalEmissiveRadiance += diffuseColor.rgb * lampCol * ll * lampI * ${k.toFixed(2)};
      }`);
    f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      // oyuncunun kısa farı: iki lob, yakında geniş, bel hizasında kesilir
      if (headI > 0.001) {
        vec2 hr = vLW.xz - headP.xy; float hy = vLW.y - headY, hf = dot(hr, headP.zw), hs = dot(hr, vec2(-headP.w, headP.z));
        if (hf > 0.2 && hf < 78.0) {
          float w = hf * 0.30 + 0.55, a1 = (hs - headW) / w, a2 = (hs + headW) / w;
          float lobe = exp(-a1 * a1 * 1.9) + exp(-a2 * a2 * 1.9) + 0.9 * exp(-hs * hs / (hf * hf * 0.018 + 1.2));
          float hd = lobe * smoothstep(0.2, 10.0, hf) * smoothstep(78.0, 26.0, hf) / (1.0 + hf * hf / 420.0);
          hd *= mix(0.10, 1.0, smoothstep(1.25, 0.55, hy - hf * 0.004)) * smoothstep(-9.0, -0.4, hy);
          vec3 hn = inverseTransformDirection(normal, viewMatrix); float inc = hy > 0.35 || hy < -0.4 ? clamp(-dot(hn.xz, normalize(hr)), 0.0, 1.0) : 1.0;
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.93, 0.80) * hd * headI * inc;
        }
      }`);
    sh.fragmentShader = f;
  });
  m.needsUpdate = true;
  return m;
}

// Pencerelere gerçek derinlik: bakış açısına göre camlar duvarın içinde görünür (kabartma izdüşümü)
export function windowDepth(m, steps = 7) {
  chain(m, '|par' + steps, (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      vec2 pUv = vMapUv, pG = vec2(0.0); float pOk = 0.0;
      { float dist = length(vViewPosition);
        if (dist < 112.0) {
          vec3 pp = -vViewPosition, d1 = dFdx(pp), d2 = dFdy(pp), nn = normalize(cross(d1, d2)), vd = normalize(vViewPosition);
          if (dot(nn, vd) < 0.0) nn = -nn;
          vec2 u1 = dFdx(vMapUv), u2 = dFdy(vMapUv); vec3 a = cross(d2, nn), b = cross(nn, d1); float det = dot(d1, a);
          float vn = max(dot(vd, nn), 0.42); vec3 del = -(vd - nn * dot(vd, nn)) / vn;
          vec2 g = vec2(dot(a * u1.x + b * u2.x, del), dot(a * u1.y + b * u2.y, del)) / (abs(det) < 1e-9 ? 1e-9 : det);
          float mx = 0.20 * smoothstep(85.0, 45.0, dist), st = mx / ${steps.toFixed(1)}, dp = 0.0, ph = 0.0;
          if (mx > 0.0 && dot(g, g) < 0.05) for (int i = 0; i < ${steps}; i++) { float h = clamp((0.36 - texture2D(roughnessMap, vMapUv + g * dp, 1.5).r) * 0.85, 0.0, 0.20); if (dp >= h) { float o0 = ph - dp + st, o1 = dp - h; dp -= st * clamp(o1 / max(o0 + o1, 1e-4), 0.0, 1.0); break; } ph = h; dp += st; }
          pG = g; pOk = step(dot(g, g), 0.5); pUv = vMapUv + g * dp * step(dot(g, g), 0.05) * (fract(vMapUv.y) < 0.0625 ? 0.0 : 1.0);
        } }
      #define vMapUv pUv
      #define vEmissiveMapUv pUv
      #define vRoughnessMapUv pUv
      #define vNormalMapUv pUv`);
  });
  return m;
}
export function buildLampMap() {
  const S = matchMedia('(pointer: coarse)').matches ? 1024 : 1536, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'lighter';
  const s = S / (M.W * 2), R = 15 * s;
  for (const l of M.lamps) {
    const x = (l.x + Math.sin(l.ang) * 1.75 + M.W) * s, y = (l.z + Math.cos(l.ang) * 1.75 + M.W) * s;
    const gr = g.createRadialGradient(x, y, 0, x, y, R);
    gr.addColorStop(0, 'rgba(255,255,255,.62)'); gr.addColorStop(0.25, 'rgba(255,255,255,.40)'); gr.addColorStop(0.55, 'rgba(255,255,255,.13)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(x - R, y - R, R * 2, R * 2);
  }
  // yeşil kanal: engellere uzaklıktan temas gölgesi (0: duvar dibi, 1: açık alan)
  const im = g.getImageData(0, 0, S, S), dd = im.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const q = M.sdfAt((x + 0.5) / s - M.W, (y + 0.5) / s - M.W), k = clamp((q + 0.2) / 4.2, 0, 1); dd[(y * S + x) * 4 + 1] = 255 * (0.25 + 0.75 * (1 - (1 - k) * (1 - k))); }
  g.globalCompositeOperation = 'source-over'; g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  lampU.lampMap.value = t;
  // su birikintisi ve yol lekesi gürültüsü
  const P = 256, d = new Uint8Array(P * P * 4), w = (x, y, f, o) => { // döşenebilir gürültü
    const X = x / P * f, Y = y / P * f, u = x / P, v = y / P, n = (a, b) => valueNoise(a + o, b + o);
    return n(X, Y) * (1 - u) * (1 - v) + n(X - f, Y) * u * (1 - v) + n(X, Y - f) * (1 - u) * v + n(X - f, Y - f) * u * v;
  };
  for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
    const v = clamp((w(x, y, 5, 40) * 0.5 + w(x, y, 11, 90) * 0.3 + w(x, y, 27, 150) * 0.2 - 0.5) * 1.7 + 0.5, 0, 1) * 255, i = (y * P + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
  }
  const pt = new THREE.DataTexture(d, P, P); pt.wrapS = pt.wrapT = THREE.RepeatWrapping; pt.magFilter = THREE.LinearFilter; pt.minFilter = THREE.LinearMipmapLinearFilter; pt.generateMipmaps = true; pt.needsUpdate = true;
  wetU.puddleMap.value = pt;
}

// ---------- Düzlemsel yansıma (ıslak yol) ----------
export function createReflection(renderer, scene, quality) {
  const rt = new THREE.WebGLRenderTarget(256, 144, { type: THREE.HalfFloatType });
  const cam = new THREE.PerspectiveCamera(), bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const pos = new THREE.Vector3(), dir = new THREE.Vector3(), up = new THREE.Vector3(), clr = new THREE.Color(), old = new THREE.Color();
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), qv = new THREE.Vector4();
  const Y = 0.04;
  let frame = 0;
  const api = {
    hide: [], allowed: quality !== 'low', quality, sky: new THREE.Color(),
    render(camera) {
      const on = api.allowed && wetU.wetAmt.value > 0.01;
      wetU.reflOn.value = on ? 1 : 0;
      if (!on) return;
      if (api.quality !== 'high' && (frame++ & 1)) return; // telefonda iki karede bir
      const w = Math.round((api.quality === 'high' ? 640 : 448) * Math.min(1, innerWidth / innerHeight)), h = Math.round(w * innerHeight / innerWidth);
      if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
      camera.updateMatrixWorld();
      pos.setFromMatrixPosition(camera.matrixWorld);
      if (pos.y < Y + 0.1) return;
      camera.getWorldDirection(dir); up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      cam.position.set(pos.x, 2 * Y - pos.y, pos.z);
      cam.up.set(up.x, -up.y, up.z).negate();
      cam.up.set(-up.x, up.y, -up.z);
      cam.lookAt(pos.x + dir.x, 2 * Y - pos.y - dir.y, pos.z + dir.z);
      cam.near = camera.near; cam.far = 420; cam.fov = camera.fov; cam.aspect = camera.aspect; cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      wetU.reflMat.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      // yol düzleminin altını kes (eğik yakın düzlem)
      plane.setComponents(0, 1, 0, -(Y - 0.06)).applyMatrix4(cam.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const pm = cam.projectionMatrix, e = pm.elements;
      qv.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
      clip.multiplyScalar(2 / clip.dot(qv));
      e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
      const vis = api.hide.map((o) => o.visible); for (const o of api.hide) o.visible = false;
      const sa = renderer.shadowMap.autoUpdate, prt = renderer.getRenderTarget(), oa = renderer.getClearAlpha();
      renderer.getClearColor(old); renderer.shadowMap.autoUpdate = false; renderer.setClearColor(clr.copy(api.sky), 1);
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(prt);
      renderer.setClearColor(old, oa); renderer.shadowMap.autoUpdate = sa;
      api.hide.forEach((o, i) => { o.visible = vis[i]; });
    },
  };
  wetU.reflMap.value = rt.texture;
  return api;
}

// ---------- Lamba haleleri, huzmeler ve köprü ışıkları ----------
export function createLampGlow(root) {
  const n = M.lamps.length, p = new Float32Array(n * 3);
  M.lamps.forEach((l, i) => { p[i * 3] = l.x + Math.sin(l.ang) * 1.75; p[i * 3 + 1] = 7.2; p[i * 3 + 2] = l.z + Math.cos(l.ang) * 1.75; });
  const U = { op: { value: 0 }, haze: { value: 0 }, vh: { value: 700 }, col: { value: new THREE.Color(1.0, 0.66, 0.34) } };
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const halo = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float vh; uniform float haze; varying float vF;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z; gl_Position = projectionMatrix * mv; gl_Position.z -= 0.004 * gl_Position.w;
        gl_PointSize = clamp(vh * (3.4 + haze * 3.2) / max(d, 1.0), 5.0, vh * 0.42); vF = exp(-d * (0.0032 + haze * 0.004)) * smoothstep(1.0, 9.0, d); }`,
    fragmentShader: `uniform float op; uniform float haze; uniform vec3 col; varying float vF;
      void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = exp(-r * r * 38.0) * 1.5 + exp(-r * r * 6.0) * (0.16 + haze * 0.18); a *= smoothstep(1.0, 0.65, r); gl_FragColor = vec4(mix(col, vec3(1.0, 0.92, 0.78), exp(-r * r * 60.0)) * a * op * vF, 1.0); }`,
  }));
  halo.frustumCulled = false; halo.renderOrder = 6; root.add(halo);
  const cg = new THREE.CylinderGeometry(0.22, 4.6, 7.1, 18, 1, true); cg.translate(0, 3.6, 0);
  const cone = new THREE.InstancedMesh(cg, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `varying float vY; varying float vE; varying float vF; void main(){ vY = position.y / 7.1; vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      vec3 nn = normalize(normalMatrix * mat3(instanceMatrix) * normal); vE = abs(dot(nn, normalize(-mv.xyz))); vF = exp(mv.z * 0.011) * smoothstep(3.0, 14.0, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float op; uniform float haze; uniform vec3 col; varying float vY; varying float vE; varying float vF;
      void main(){ float a = pow(vY, 1.6) * vE * vE * vF * op * haze; gl_FragColor = vec4(col * a * 0.34, 1.0); }`,
  }), n);
  const m = new THREE.Matrix4(); for (let i = 0; i < n; i++) cone.setMatrixAt(i, m.makeTranslation(p[i * 3], 0.05, p[i * 3 + 2]));
  cone.frustumCulled = false; cone.renderOrder = 5; root.add(cone);
  return { halo, cone, U, set(op, haze) { U.op.value = op; U.haze.value = haze; halo.visible = op > 0.02; cone.visible = op > 0.02 && haze > 0.05; } };
}
export function createLedPoints(root, pts) { // pts: [x,y,z,faz]
  const p = [], h = []; for (const q of pts) { p.push(q[0], q[1], q[2]); h.push(q[3]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('ph', new THREE.Float32BufferAttribute(h, 1));
  const U = { t: { value: 0 }, vh: { value: 700 }, op: { value: 1 } };
  const o = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float ph; uniform float t; uniform float vh; varying vec3 vC; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float d = -mv.z;
      gl_PointSize = clamp(vh * 1.5 / max(d, 1.0), 3.2, 26.0); float w = 0.5 + 0.5 * sin(ph * 6.283 + t * 0.55); vC = mix(vec3(0.42, 0.22, 1.0), vec3(1.0, 0.30, 0.72), w) * (1.0 + 0.5 * smoothstep(400.0, 60.0, d)) * exp(-d * 0.0009); }`,
    fragmentShader: `uniform float op; varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = exp(-r * r * 5.0) * smoothstep(1.0, 0.7, r); gl_FragColor = vec4((vC + vec3(0.7) * exp(-r * r * 22.0)) * a * op * 1.25, 1.0); }`,
  }));
  o.frustumCulled = false; o.visible = false; o.renderOrder = 6; root.add(o); o.userData.U = U;
  return o;
}

// ---------- Gece göğü: şehir ışığının buluta vurması ----------
export function createCityGlow(scene) {
  const U = { hor: { value: new THREE.Color(0.2, 0.11, 0.13) }, zen: { value: new THREE.Color(0.02, 0.018, 0.04) }, op: { value: 0 } };
  const m = new THREE.Mesh(new THREE.SphereGeometry(5000, 24, 16), new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 hor; uniform vec3 zen; uniform float op; varying vec3 vP;
      void main(){ float h = clamp(normalize(vP).y, 0.0, 1.0); vec3 c = mix(hor, zen, pow(h, 0.42)); float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); gl_FragColor = vec4((c + (n - 0.5) * 0.004) * op, 1.0); 
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false; m.renderOrder = -1; scene.add(m);
  return { mesh: m, U };
}

// ---------- Yaprak kümeli ağaç tacı ----------
// Doku: ince dallar ve üzerlerinde küçük yapraklar (tek tek damarlı, ışık alan ve gölgede kalan tonlarda)
export function makeLeafTexture() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true });
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const leaf = (x, y, a, L, v) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = `rgb(${v * (0.86 + r() * 0.16)},${v},${v * 0.62})`; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.25, -L * 0.42, L * 0.7, -L * 0.36, L, 0); g.bezierCurveTo(L * 0.7, L * 0.36, L * 0.25, L * 0.42, 0, 0); g.fill(); g.fillStyle = 'rgba(0,0,0,.13)'; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.25, L * 0.42, L * 0.7, L * 0.36, L, 0); g.fill(); g.strokeStyle = 'rgba(235,245,190,.4)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, 0); g.lineTo(L * 0.92, 0); g.stroke(); g.restore(); };
  for (let layer = 0; layer < 3; layer++) for (let k = 0; k < 15; k++) {
    let a = k / 15 * 6.283 + r() * 0.5 + layer, x = S / 2 + Math.cos(a) * r() * 40, y = S / 2 + Math.sin(a) * r() * 40; const n = 9 + (r() * 5 | 0), st = S * 0.40 / n;
    for (let i = 0; i < n; i++) {
      const x1 = x + Math.cos(a) * st, y1 = y + Math.sin(a) * st; g.strokeStyle = '#6a5a3c'; g.lineWidth = 2.4 - i / n * 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x1, y1); g.stroke(); x = x1; y = y1; a += (r() - 0.5) * 0.45;
      for (const q of [-1, 1]) leaf(x, y, a + q * (0.6 + r() * 0.5), 17 + r() * 12, 92 + layer * 34 + r() * 62);
    }
    leaf(x, y, a, 26, 190);
  }
  const im = g.getImageData(0, 0, S, S), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 118; d[i + 1] = 132; d[i + 2] = 84; } g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// Yaprak malzemesi: uzakta seyrelmez, güneşe karşı ışık geçirir, rüzgârda sallanır
export const windU = { windT: { value: 0 }, windA: { value: 1 } };
export function leafMaterial() {
  const m = lampLit(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, envMapIntensity: 0.35, map: makeLeafTexture(), alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true }), { k: 1.3 });
  const p = m.onBeforeCompile, pk = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    p.call(m, sh, r); Object.assign(sh.uniforms, windU);
    sh.vertexShader = 'uniform float windT, windA;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec2 wp = vec2(0.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix[3].xz;
        #endif
        float h = clamp((position.y - 2.0) * 0.22, 0.0, 1.2), ph = windT * 1.3 + wp.x * 0.13 + wp.y * 0.09; transformed.x += (sin(ph) * 0.09 + sin(ph * 2.7 + position.z * 1.7) * 0.035) * h * windA; transformed.z += (cos(ph * 0.8) * 0.07 + sin(ph * 3.1 + position.x * 1.9) * 0.035) * h * windA; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <alphatest_fragment>', '{ vec2 lx = dFdx(vMapUv) * 512.0, ly = dFdy(vMapUv) * 512.0; float lod = 0.5 * log2(max(max(dot(lx, lx), dot(ly, ly)), 1.0)); diffuseColor.a *= 1.0 + lod * 0.15; }\n#include <alphatest_fragment>')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        { vec3 sl = directionalLights[0].direction; float bk = pow(saturate(dot(-geometryViewDir, sl)), 2.5) * 0.55 + 0.10; reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.05, 1.15, 0.45) * directionalLights[0].color * bk * 0.32 * smoothstep(0.35, 0.9, vColor.r); }
      #endif`);
  };
  m.customProgramCacheKey = () => pk + '|leaf2'; return m;
}
const LOBES = [
  [[0, 5.2, 0, 1.75], [1.45, 4.6, 0.5, 1.2], [-1.35, 4.9, -0.6, 1.3], [0.4, 4.4, -1.5, 1.1], [-0.4, 4.3, 1.4, 1.15], [0.2, 6.5, 0.1, 1.25], [0.95, 5.9, -0.7, 1.0], [-0.8, 6.0, 0.7, 0.95]],
  [[0.2, 5.5, 0, 1.6], [1.7, 5.1, -0.3, 1.15], [-1.5, 4.5, 0.4, 1.15], [0.1, 4.5, 1.6, 1.05], [-0.5, 5.0, -1.4, 1.2], [-0.5, 6.7, -0.2, 1.1], [1.0, 6.4, 0.6, 1.0]],
  [[0, 12.2, 0, 1.6], [1.9, 9.8, 0.8, 1.5], [-1.8, 10.3, -0.9, 1.55], [0.8, 11.0, -1.9, 1.45], [-0.7, 10.8, 1.9, 1.45], [1.1, 12.0, 0.9, 1.2], [-1.0, 12.3, -0.6, 1.2], [2.6, 8.9, -0.8, 1.0], [-2.4, 9.1, 0.8, 1.0]],
  [[0.1, 12.7, 0, 1.45], [2.1, 10.4, -0.6, 1.45], [-1.7, 9.6, 1.0, 1.5], [0.3, 9.9, 2.1, 1.35], [-0.6, 11.5, -1.8, 1.45], [1.0, 11.9, 1.0, 1.25], [-2.2, 11.1, -0.4, 1.15], [1.7, 8.6, 1.6, 0.95]],
];
export function makeCrown(rnd, cards = 90, variant = 0, cypress = false, big = 1) {
  const cy = variant > 1 ? 10.2 : 5; // orman ağacında taç yüksektedir
  const L = cypress ? Array.from({ length: 16 }, (_, i) => { const t = i / 15; return [(rnd() - 0.5) * 0.12, 1.9 + t * 8.2, (rnd() - 0.5) * 0.12, Math.max(0.22, Math.sin(Math.PI * Math.pow(t * 0.92 + 0.06, 0.72)) * 0.86)]; }) : LOBES[variant % LOBES.length];
  const P = [], N = [], U = [], C = [], v = new THREE.Vector3(), o = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), t2 = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const vol = L.reduce((s, l) => s + l[3] * l[3], 0);
  for (const l of L) {
    const k = Math.max(5, Math.round(cards * l[3] * l[3] / vol));
    for (let i = 0; i < k; i++) {
      const y = 1 - 2 * (i + 0.5) / k, ph = i * 2.39996 + rnd(), rr = Math.sqrt(1 - y * y);
      n.set(Math.cos(ph) * rr, y, Math.sin(ph) * rr); o.copy(n).multiplyScalar(l[3] * (cypress ? 0.66 + rnd() * 0.22 : 0.60 + rnd() * 0.36)); o.y *= 0.88; o.add(v.set(l[0], l[1], l[2]));
      const sz = cypress ? 0.40 + rnd() * 0.14 : (0.72 + rnd() * 0.34) * big * (variant > 1 ? 1.12 : 1);
      // kartlar dışa doğru, hafif aşağı sarkık: kenarda tek tek dal uçları görünür
      e.set((rnd() - 0.5) * 1.5, (rnd() - 0.5) * 1.5, rnd() * 6.283); q.setFromUnitVectors(t2.set(0, 0, 1), n); a.set(sz, 0, 0).applyEuler(e).applyQuaternion(q); b.set(0, sz * (cypress ? 1.7 : 1), 0).applyEuler(e).applyQuaternion(q);
      const tone = 0.82 + rnd() * 0.3;
      for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        const x = o.x + a.x * s + b.x * t, yy = o.y + a.y * s + b.y * t, z = o.z + a.z * s + b.z * t;
        P.push(x, yy, z); v.set(x - l[0], yy - l[1], z - l[2]).normalize(); v.addScaledVector(t2.set(x, (yy - (cypress ? yy : cy)) * 0.8, z).normalize(), 0.7); v.y += 0.22; v.normalize(); N.push(v.x, v.y, v.z); U.push((s + 1) / 2, (t + 1) / 2);
        const dl = Math.hypot(x - l[0], yy - l[1], z - l[2]) / l[3], sh = cypress ? clamp(0.55 + dl * 0.3, 0.5, 1) * tone : clamp(0.36 + (yy - cy + 2) * (variant > 1 ? 0.13 : 0.17), 0.3, 1) * clamp(0.32 + dl * 0.55, 0.38, 1.05) * tone; C.push(sh, sh, sh * 0.94); // iç ve alt kısım gölgede
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return g;
}
