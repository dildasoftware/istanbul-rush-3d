// Boğaz suyu: derin mavi-yeşil renk, kuzeyden güneye akıntı, ince çırpıntı, göğün yansıması, güneş pırıltısı,
// kıyıda sığ turkuaz ve köpük, vapur ve teknelerin arkasında dümen suyu, gece karşı kıyı ışıklarının uzayan yansıması.
import * as THREE from 'three';
import * as M from './map.js';
import { mulberry32 } from './util.js';

const NW = 6; // dümen suyu bırakan tekne sayısı
function waveTex() { // döşenebilir dalga: xy eğim, z yükseklik
  const S = 256, r = mulberry32(904), W = [], h = new Float32Array(S * S);
  for (let i = 0; i < 46; i++) { const k = 2 + Math.floor(Math.pow(r(), 1.5) * 30), a = (r() - 0.5) * 2.5 + 1.57; W.push([Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k), 1 / Math.pow(k, 1.05), r() * 6.283]); }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let v = 0; for (const [kx, ky, a, p] of W) { const s = Math.sin((kx * x + ky * y) / S * 6.28318 + p); v += a * (1 - Math.abs(s)) * 1.6; } h[y * S + x] = v; } // sivri tepeli
  let lo = 1e9, hi = -1e9; for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const d = new Uint8Array(S * S * 4), at = (x, y) => h[((y + S) % S) * S + (x + S) % S];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, c = (v) => Math.max(0, Math.min(255, 127.5 + v * 520)); d[i] = c(at(x + 1, y) - at(x - 1, y)); d[i + 1] = c(at(x, y + 1) - at(x, y - 1)); d[i + 2] = (at(x, y) - lo) / (hi - lo) * 255; d[i + 3] = 255; }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
function shoreTex() { // z'ye göre batı ve doğu kıyısının x'i
  const N = 1024, d = new Uint16Array(N * 4), hf = THREE.DataUtils.toHalfFloat; for (let i = 0; i < N; i++) { const z = -M.W + 2 * M.W * i / (N - 1); d[i * 4] = hf(M.shoreW(z)); d[i * 4 + 1] = hf(M.shoreE(z)); d[i * 4 + 3] = hf(1); }
  const t = new THREE.DataTexture(d, N, 1, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
export function createWater(quality) {
  const C = (r, g, b) => ({ value: new THREE.Color(r, g, b) });
  const U = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]);
  Object.assign(U, { t: { value: 0 }, wt: { value: waveTex() }, st: { value: shoreTex() }, skyH: C(1, 1, 1), skyZ: C(0.4, 0.7, 1.2), deep: C(0.01, 0.07, 0.09), shal: C(0.05, 0.26, 0.26), sunC: C(1, 1, 1), sunD: { value: new THREE.Vector3(0, 1, 0) }, amp: { value: 1 }, night: { value: 0 }, hz: { value: 1 }, wk: { value: Array.from({ length: NW }, () => new THREE.Vector4(1e5, 1e5, 1, 0)) }, wv: { value: new Float32Array(NW * 2) } });
  const m = new THREE.ShaderMaterial({
    uniforms: U, fog: true,
    vertexShader: `varying vec3 vP; 
      #include <fog_pars_vertex>
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `varying vec3 vP; uniform float t, amp, night, hz; uniform sampler2D wt, st; uniform vec3 skyH, skyZ, deep, shal, sunC, sunD; uniform vec4 wk[${NW}]; uniform vec2 wv[${NW}];
      #include <common>
      #include <fog_pars_fragment>
      float hs(float n){ return fract(sin(n * 127.1) * 43758.5453); }
      void main(){
        vec3 V = cameraPosition - vP; float dist = length(V); V /= dist; vec2 p = vP.xz;
        float shW = p.x - texture2D(st, vec2((p.y + ${M.W.toFixed(1)}) / ${(2 * M.W).toFixed(1)}, 0.5)).r, shE = texture2D(st, vec2((p.y + ${M.W.toFixed(1)}) / ${(2 * M.W).toFixed(1)}, 0.5)).g - p.x, sh = min(shW, shE);
        // akıntı ortada hızlı, kıyıda yavaş
        float cur = t * (0.55 + 0.75 * smoothstep(0.0, 70.0, sh)); vec2 fl = vec2(t * 0.10, t * 0.95);
        vec4 a = texture2D(wt, (p - fl) / 23.0), b = texture2D(wt, (p.yx * vec2(1.0, -1.0) + vec2(t * 0.62, t * 0.34)) / 9.3), c = texture2D(wt, (p + vec2(t * 0.4, -t * 1.5)) / 83.0);
        // durgun ve pürüzlü su şeritleri (Boğaz'ın akıntı izleri)
        float lane = texture2D(wt, vec2(p.x / 210.0, (p.y - t * 1.2) / 760.0)).b, rough = mix(0.55, 1.25, smoothstep(0.35, 0.65, lane)) * amp;
        float nr = exp(-dist * 0.010), md = exp(-dist * 0.0032);
        vec2 s = (a.xy - 0.5) * 0.42 * md + (b.xy - 0.5) * 0.40 * nr + (c.xy - 0.5) * 0.30; ${quality === 'low' ? '' : 's += (texture2D(wt, (p + vec2(-t * 0.5, -t * 0.7)) / 3.1).xy - 0.5) * 0.34 * exp(-dist * 0.03);'}
        s *= rough; float foam = 0.0;
        // dümen suyu
        for (int i = 0; i < ${NW}; i++) { vec2 r = p - wk[i].xy; float al = -dot(r, wk[i].zw), la = abs(r.x * wk[i].w - r.y * wk[i].z), L = wv[i].x, sp = wv[i].y; if (sp > 0.02 && al > -L * 0.5 && al < L * 5.0) { float q = al + L * 0.5, arm = abs(la - (L * 0.10 + q * 0.30)), fd = 1.0 - q / (L * 5.5); s += (b.yx - 0.5) * exp(-arm * arm * 0.6) * 0.9 * fd * sp; foam += sp * fd * (exp(-arm * arm * 1.4) * 0.5 * step(0.0, q) + (1.0 - smoothstep(L * 0.08, L * 0.14, la)) * smoothstep(L * 0.8, L * 1.1, q) * 0.8) * smoothstep(0.35, 0.75, b.b); } }
        vec3 n = normalize(vec3(-s.x, 1.0, -s.y)); float nv = max(dot(n, V), 0.0);
        // uzakta küçük dalgalar görünmez ama yansımayı yayar: ufka yakın aynalaşmayı azalt
        float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0); F = min(F, mix(0.46, 0.40, smoothstep(20.0, 260.0, dist))); 
        vec3 R = reflect(-V, n); R.y = abs(R.y) + 0.06; float ry = clamp(R.y + 0.26 * smoothstep(15.0, 220.0, dist), 0.0, 1.0);
        vec3 sky = mix(skyH, skyZ, pow(ry, 0.48));
        // karşı kıyının koyu yansıması
        float land = smoothstep(0.17, 0.05, ry) * smoothstep(60.0, 10.0, sh) ; sky *= 1.0 - 0.45 * land;
        float sd = smoothstep(16.0, 0.0, sh + a.b * 3.0) * step(0.0, sh) * step(abs(p.y), ${M.W.toFixed(1)});
        vec3 body = mix(deep, shal, sd * 0.55 + 0.10 * a.b * nr) * (0.75 + 0.5 * a.b * md);
        body += shal * pow(max(dot(-V, sunD), 0.0), 3.0) * a.b * 0.35 * (1.0 - night);
        vec3 col = mix(body, sky, F);
        // güneş ya da ay pırıltısı
        vec3 H = normalize(V + sunD); float g1 = pow(max(dot(n, H), 0.0), 260.0) * 5.0 + pow(max(dot(n, H), 0.0), 38.0) * 0.16; col += sunC * g1 * step(0.0, sunD.y);
        // gece: karşı kıyı ışıklarının titreyen uzun yansımaları
        if (night > 0.01) { float az = atan(V.x, V.z) * 95.0 + s.x * 9.0, id = floor(az), f = fract(az) - 0.5, on = step(0.52, hs(id)); vec3 lc = mix(vec3(1.0, 0.62, 0.28), vec3(0.95, 0.85, 0.7), hs(id + 7.0)); lc = mix(lc, vec3(0.6, 0.35, 1.0), step(0.9, hs(id + 3.0)));
          col += lc * on * exp(-f * f * 22.0) * smoothstep(0.30, 0.75, a.b * 0.5 + b.b * 0.5 + s.y * 0.5) * night * 0.55 * smoothstep(0.32, 0.05, V.y) * smoothstep(8.0, 60.0, dist); }
        // köpük: rıhtım dibi ve sert havada dalga başları
        foam += smoothstep(1.7, 0.0, sh + (b.b - 0.5) * 2.2 + sin(t * 1.1 + p.y * 0.22) * 0.5) * step(-0.5, sh) * step(abs(p.y), ${M.W.toFixed(1)}) * 0.75;
        foam += smoothstep(0.80, 0.95, a.b * 0.62 + b.b * 0.42) * smoothstep(1.25, 2.0, amp) * 0.8 * md;
        col = mix(col, (skyH * 0.75 + sunC * 0.05) * 0.95, clamp(foam, 0.0, 0.85));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #ifdef USE_FOG
          #ifdef FOG_EXP2
            float ff = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          #else
            float ff = smoothstep(fogNear, fogFar, vFogDepth);
          #endif
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, ff * hz);
        #endif
      }`,
  });
  // saat ve havaya göre renkler (gökyüzünün parlaklığıyla uyumlu)
  const P = {
    day: { h: [1.55, 1.85, 2.1], z: [0.42, 0.95, 1.75], d: [0.012, 0.115, 0.15], s: [0.07, 0.42, 0.42], sun: [7, 6.4, 5.4] },
    sunset: { h: [1.15, 0.72, 0.5], z: [0.2, 0.3, 0.52], d: [0.012, 0.06, 0.085], s: [0.05, 0.17, 0.18], sun: [9, 4.6, 1.9] },
    night: { h: [0.12, 0.08, 0.085], z: [0.018, 0.02, 0.045], d: [0.003, 0.009, 0.016], s: [0.008, 0.022, 0.026], sun: [0.35, 0.4, 0.5] },
  };
  return {
    mat: m, U,
    setLook(n, warm, wx) { // n: gecelik 0..1, warm: gün batımı 0..1
      const gray = wx === 'rain' || wx === 'snow' || wx === 'fog' ? 0.75 : wx === 'storm' ? 0.9 : wx === 'cloudy' ? 0.6 : 0, dim = wx === 'storm' ? 0.42 : gray > 0 ? 0.62 : 1;
      const mix = (k) => [0, 1, 2].map((i) => { const a = P.day[k][i] * (1 - warm) + P.sunset[k][i] * warm; return a * (1 - n) + P.night[k][i] * n; });
      const set = (u, c, gr, dm) => { const l = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; u.value.setRGB(...c.map((v) => (v * (1 - gr) + l * gr) * dm)); };
      set(U.skyH, mix('h'), gray, dim); set(U.skyZ, mix('z'), gray, dim); set(U.deep, mix('d'), gray * 0.35, 0.6 + 0.4 * dim); set(U.shal, mix('s'), gray * 0.35, 0.6 + 0.4 * dim); set(U.sunC, mix('sun'), 0, gray ? 0.04 : wx === 'lodos' ? 0.5 : 1);
      U.night.value = n; U.hz.value = wx === 'clear' || wx === 'auto' || !wx ? 0.6 : wx === 'cloudy' ? 0.75 : 1; U.amp.value = wx === 'lodos' ? 2.1 : wx === 'storm' ? 1.7 : wx === 'rain' ? 1.15 : wx === 'fog' ? 0.6 : 0.95;
      if (wx === 'lodos') U.deep.value.lerp(new THREE.Color(0.03, 0.12, 0.11), 0.5 * (1 - n));
    },
    wakes(list, dt) { // list: [{o, L}] teknelerin konumundan hız ve yön
      for (let i = 0; i < NW; i++) {
        const q = list[i], w = U.wk.value[i]; if (!q) { w.set(1e5, 1e5, 1, 0); continue; }
        const x = q.o.position.x, z = q.o.position.z, dx = x - (q.px ?? x), dz = z - (q.pz ?? z), d = Math.hypot(dx, dz); q.px = x; q.pz = z;
        const sp = dt > 0 ? d / dt : 0; q.sp = (q.sp || 0) + (sp - (q.sp || 0)) * Math.min(1, dt * 2); if (d > 1e-4) { q.dx = dx / d; q.dz = dz / d; }
        w.set(x, z, q.dx ?? 1, q.dz ?? 0); U.wv.value[i * 2] = q.L; U.wv.value[i * 2 + 1] = Math.min(1, q.sp / 4);
      }
    },
  };
}
