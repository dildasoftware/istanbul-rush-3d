// Kaplama desenleri ve plaka. Desen, boyanın gölgelendiricisinde araç uzayında çizilir: ek doku ve çizim çağrısı yok.
import * as THREE from 'three';

export const WRAPS = [
  ['', 'Düz boya', 0], ['serit', 'Çift şerit', 250], ['yan', 'Yan şerit', 250], ['dalga', 'Boğaz dalgası', 400], ['cini', 'Çini', 600], ['kamuflaj', 'Kamuflaj', 400], ['gecis', 'Renk geçişi', 400], ['dama', 'Yarış daması', 500],
];
export const WRAP_COLORS = [['#f4f4f0', 'Beyaz'], ['#121417', 'Siyah'], ['#e30a17', 'Kırmızı'], ['#ffc531', 'Sarı'], ['#0f4c9c', 'Kobalt'], ['#17a2a6', 'Turkuaz'], ['#1f7a4a', 'Yeşil'], ['#f4772a', 'Turuncu']];

// Boya malzemesine kaplama katmanı ekler. Trafik araçlarında kapalı kalır (tek karşılaştırma maliyeti)
export function wrapShader(m) {
  const U = { wrId: { value: 0 }, wrCol: { value: new THREE.Color(1, 1, 1) }, wrB: { value: 0 } };
  m.userData.wrapU = U; const prev = m.onBeforeCompile, pk = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r); Object.assign(sh.uniforms, U);
    sh.vertexShader = 'attribute vec3 wrP; varying vec3 vWr;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWr = wrP;');
    sh.fragmentShader = `uniform float wrId, wrB; uniform vec3 wrCol; varying vec3 vWr;
      float wrH(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float wrN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wrH(i), wrH(i + vec2(1, 0)), f.x), mix(wrH(i + vec2(0, 1)), wrH(i + 1.0), f.x), f.y); }
      vec3 wrap(vec3 base) {
        vec3 P = vWr, n = abs(normalize(cross(dFdx(P), dFdy(P)))); float w = max(length(fwidth(P)), 0.0008) * 0.8;
        bool top = n.y > n.x && n.y > n.z * 0.9, sideF = !top && n.x > n.z; vec2 q = top ? P.xz : sideF ? P.zy : P.xy; vec3 c2 = wrCol, c3 = mix(wrCol, base, 0.45);
        #define ED(e, v) smoothstep((e) - w, (e) + w, v)
        if (wrId < 1.5) { float a = abs(P.x); float k = mix(1.0, 0.24, wrB), s = ED(0.09 * k, a) * (1.0 - ED(0.30 * k, a)); return sideF ? base : mix(base, c2, s); }
        if (wrId < 2.5) { float y = P.y - mix(0.50, 0.80, wrB) - P.z * mix(0.035, 0.12, wrB), k = n.x > 0.35 ? 1.0 : 0.0; float s = ED(-0.075, y) * (1.0 - ED(0.035, y)) + ED(0.062, y) * (1.0 - ED(0.082, y)); return mix(base, c2, clamp(s, 0.0, 1.0) * k); }
        if (wrId < 3.5) { float y = P.y - wrB * 0.20, a = 0.46 + 0.07 * sin(P.z * 2.6 + 0.6) + 0.03 * sin(P.z * 6.3 + P.x), b = a + 0.085 + 0.02 * sin(P.z * 4.1); float f = ED(0.0, a - y), l = ED(0.0, b - y) * (1.0 - ED(0.0, b - 0.028 - y)); return mix(mix(base, c2, f), c2, l); }
        if (wrId < 4.5) { // İznik çinisi: sekiz kollu yıldız, lale, zencirek
          float S = mix(0.30, 0.17, wrB); vec2 g = fract(q / S) - 0.5, ga = abs(g); float w2 = w / S * 1.6, d1 = max(ga.x, ga.y), d2 = (ga.x + ga.y) * 0.7071, star = min(d1, d2);
          #define E2(e, v) smoothstep((e) - w2, (e) + w2, v)
          float fade = 1.0 - smoothstep(0.10, 0.30, w2); vec3 white = vec3(0.90, 0.91, 0.88), red = vec3(0.55, 0.045, 0.03), turq = vec3(0.02, 0.36, 0.40); vec3 c = white;
          c = mix(c, c2, 1.0 - E2(0.285, max(d1, d2) * 0.62 + star * 0.42)); c = mix(c, white, 1.0 - E2(0.235, max(d1, d2) * 0.62 + star * 0.42)); float r = length(g), an = atan(g.y, g.x), pet = 0.105 + 0.055 * cos(an * 8.0); c = mix(c, c2, 1.0 - E2(pet, r)); c = mix(c, red, 1.0 - E2(0.045, r));
          vec2 h = abs(ga - 0.5); float cr = length(h); c = mix(c, turq, 1.0 - E2(0.145, cr)); c = mix(c, red, (1.0 - E2(0.07, cr))); c = mix(c, c2, E2(0.482, d1) * 0.9);
          return mix(mix(white, c2, 0.42), c, fade); }
        if (wrId < 5.5) { float a = wrN(q * (3.1 + wrB * 3.0) + 7.0) * 0.65 + wrN(q * 7.3) * 0.35, b = wrN(q * 2.7 + 31.0) * 0.65 + wrN(q * 6.1 + 11.0) * 0.35; vec3 c = mix(base, c3, ED(0.52, a)); return mix(c, c2 * 0.55, ED(0.60, b)); }
        if (wrId < 6.5) return mix(c2, base, smoothstep(mix(-1.5, -0.7, wrB), mix(1.1, 0.6, wrB), P.z + (P.y - 0.6) * 0.5));
        { vec2 k = floor(q / mix(0.115, 0.062, wrB)); float ch = mod(k.x + k.y, 2.0), z = P.z + (P.y - 0.5) * 0.6, e = mix(-0.55, 0.12, wrB), f = 1.0 - ED(e, z), ln = ED(e, z) * (1.0 - ED(e + 0.04, z)); return mix(base, c2, max(f * ch, ln)); }
      }
      ` + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n if (wrId > 0.5) diffuseColor.rgb = wrap(diffuseColor.rgb);');
  };
  m.customProgramCacheKey = () => pk + '|wrap1'; return m;
}
export function setWrap(car, id, hex) { const U = car.paint && car.paint.userData.wrapU; if (!U) return; U.wrId.value = Math.max(0, WRAPS.findIndex((w) => w[0] === id)); U.wrCol.value.set(hex || '#f4f4f0'); U.wrB.value = car.bike ? 1 : 0; if (U.wrId.value) restPositions(car); }
// Her boya köşesinin kapılar kapalıyken araçtaki yeri: kapı açılsa, tekerlek dönse, sürücü eğilse de desen parçada sabit kalır
const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _i = new THREE.Matrix4();
function restPositions(car) {
  car.group.updateMatrixWorld(true); _i.copy(car.visual.matrixWorld).invert();
  car.group.traverse((o) => {
    if (!o.isMesh || o.material !== car.paint || o.geometry.attributes.wrP) return; _m.multiplyMatrices(_i, o.matrixWorld);
    const p = o.geometry.attributes.position, a = new Float32Array(p.count * 3); for (let k = 0; k < p.count; k++) _v.fromBufferAttribute(p, k).applyMatrix4(_m).toArray(a, k * 3);
    o.geometry.setAttribute('wrP', new THREE.BufferAttribute(a, 3));
  });
}

// ---------- plaka ----------
// Türkiye plakası: 01-81 il kodu, 1-3 harf, 2-5 rakam. Geçerliyse düzgün boşluklu metni, değilse null döner
export function parsePlate(text) {
  const t = String(text || '').toLocaleUpperCase('tr-TR').replace(/İ/g, 'I').replace(/[^0-9A-ZÇĞÖŞÜ]/g, ''), m = /^(\d{2})([A-PR-VYZ]{1,3})(\d{2,5})$/.exec(t); if (!m) return null;
  const il = +m[1], L = m[2].length, n = m[3].length; if (il < 1 || il > 81) return null;
  if (!(L === 1 ? n === 4 || n === 5 : L === 2 ? n === 3 || n === 4 : n === 2 || n === 3)) return null;
  return `${m[1]} ${m[2]} ${m[3]}`;
}
