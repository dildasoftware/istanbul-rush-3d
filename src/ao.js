// Ekran uzayı temas gölgesi (SSAO) ve güneş huzmeleri: yarım çözünürlükte tek geçiş, ardından derinliğe duyarlı yumuşatma.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export class AoPass extends Pass {
  constructor(camera, hi) {
    super(); this.camera = camera; this.rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.sun = new THREE.Vector3(); this.k = 0;
    const N = hi ? 14 : 9;
    this.a = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tD: { value: null }, tC: { value: null }, P: { value: new THREE.Vector4() }, nf: { value: new THREE.Vector2() }, sunP: { value: new THREE.Vector3() }, px: { value: new THREE.Vector2() } }, vertexShader: VS,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tD, tC; uniform vec4 P; uniform vec2 nf, px; uniform vec3 sunP;
        float lin(float d){ return nf.x * nf.y / (nf.y - d * (nf.y - nf.x)); }
        vec3 pos(vec2 u){ float z = lin(texture2D(tD, u).r); return vec3((u * 2.0 - 1.0 + P.zw) * P.xy * z, -z); }
        void main(){
          float d0 = texture2D(tD, vUv).r, ao = 1.0; vec3 p = pos(vUv); float n0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (d0 < 0.99999 && -p.z < 130.0) {
            // yüzey yönü: en yakın komşulardan
            vec3 l = p - pos(vUv - vec2(px.x, 0.0)), r = pos(vUv + vec2(px.x, 0.0)) - p, u = pos(vUv + vec2(0.0, px.y)) - p, b = p - pos(vUv - vec2(0.0, px.y));
            vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(u.z) ? b : u));
            float R = clamp(-p.z * 0.045, 0.55, 1.9), rs = R / (-p.z * P.y) * 0.5, occ = 0.0;
            for (int i = 0; i < ${N}; i++) { float f = (float(i) + 0.5 + n0 * 0.5) / ${N}.0, an = float(i) * 2.3999632 + n0 * 6.2831853; vec2 o = vec2(cos(an) * P.y / P.x, sin(an)) * rs * f; vec3 v = pos(vUv + o) - p; float dd = dot(v, v), nv = dot(v, n);
              occ += max(0.0, nv - 0.03 + p.z * 0.0012) / (sqrt(dd) + 0.02) * smoothstep(R * R * 1.6, R * R * 0.25, dd); }
            ao = clamp(1.0 - occ * 2.1 / ${N}.0, 0.0, 1.0); ao = mix(1.0, ao, smoothstep(130.0, 70.0, -p.z));
          }
          // güneş huzmesi: güneşe doğru giderken gökyüzünün göründüğü örnekler
          float sh = 0.0; if (sunP.z > 0.01) { vec2 st = (sunP.xy - vUv) / 14.0, q = vUv + st * n0; float w = 1.0; for (int i = 0; i < 14; i++) { if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { float sky = step(0.99999, texture2D(tD, q).r); sh += sky * w * smoothstep(0.55, 0.0, length((q - sunP.xy) * vec2(P.x / P.y, 1.0))); } q += st; w *= 0.94; } sh = sh / 9.0 * sunP.z * smoothstep(1.15, 0.1, length((vUv - sunP.xy) * vec2(P.x / P.y, 1.0))); }
          gl_FragColor = vec4(ao, clamp(sh, 0.0, 1.0), clamp(-p.z / 130.0, 0.0, 1.0), 1.0);
        }` });
    this.b = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tDiffuse: { value: null }, tA: { value: null }, px: { value: new THREE.Vector2() }, amt: { value: 1 }, sc: { value: new THREE.Color() } }, vertexShader: VS,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse, tA; uniform vec2 px; uniform float amt; uniform vec3 sc;
        void main(){ vec4 c = texture2D(tDiffuse, vUv); vec3 m = texture2D(tA, vUv).rgb; float s = 0.0, w = 0.0, g = 0.0;
          for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) { vec3 q = texture2D(tA, vUv + (vec2(float(x), float(y)) - 0.5) * px).rgb; float k = max(0.02, 1.0 - abs(q.b - m.b) * (60.0 / (0.15 + m.b * 6.0))); s += q.r * k; w += k; g += q.g; }
          float ao = mix(1.0, s / w, amt), lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)); ao = mix(ao, 1.0, smoothstep(1.6, 5.0, lum)); // ışıklar kararmaz
          vec3 f = mix(vec3(ao), vec3(1.0), 0.0) + (1.0 - ao) * ao * vec3(0.10, 0.05, 0.0); gl_FragColor = vec4(c.rgb * f + sc * (g / 16.0), c.a); }` });
    this.qa = new FullScreenQuad(this.a); this.qb = new FullScreenQuad(this.b);
  }
  setSize(w, h) { const a = Math.max(1, Math.round(w / 2)), b = Math.max(1, Math.round(h / 2)); this.rt.setSize(a, b); this.a.uniforms.px.value.set(1 / w, 1 / h); this.b.uniforms.px.value.set(1 / a, 1 / b); }
  // dir: ışığın yönü, color: huzme rengi, k: şiddet (0 kapalı)
  setSun(dir, color, k) { this.k = k; if (k <= 0) return; const v = this.sun.copy(dir).transformDirection(this.camera.matrixWorldInverse); if (v.z > -0.05) { this.k = 0; return; } const e = this.camera.projectionMatrix.elements, x = (e[0] * v.x + e[8] * v.z) / -v.z, y = (e[5] * v.y + e[9] * v.z) / -v.z; this.a.uniforms.sunP.value.set(x * 0.5 + 0.5, y * 0.5 + 0.5, k * Math.max(0, 1 - Math.max(Math.abs(x), Math.abs(y)) / 1.9) * Math.min(1, -v.z * 3)); this.b.uniforms.sc.value.copy(color); }
  render(renderer, writeBuffer, readBuffer) {
    const c = this.camera, e = c.projectionMatrix.elements, A = this.a.uniforms, B = this.b.uniforms;
    A.tD.value = readBuffer.depthTexture; A.P.value.set(1 / e[0], 1 / e[5], e[8], e[9]); A.nf.value.set(c.near, c.far); if (this.k <= 0) A.sunP.value.z = 0;
    renderer.setRenderTarget(this.rt); this.qa.render(renderer);
    B.tDiffuse.value = readBuffer.texture; B.tA.value = this.rt.texture; renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.qb.render(renderer);
  }
  dispose() { this.rt.dispose(); this.a.dispose(); this.b.dispose(); this.qa.dispose(); this.qb.dispose(); }
}
