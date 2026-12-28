// Yere yakın ince pus ve güneşe doğru aydınlanan hava. Üç.js'in sis parçaları genişletilir: bütün malzemeler aynı havayı paylaşır.
// Yükseklik azaldıkça yoğunlaşır; yoğunluk oyuncunun bulunduğu semte göre değişir (orman, Boğaz, surlar).
import * as THREE from 'three';

export const haze = {
  mist: new Float32Array([0, 20, 0, 0]), // x: yoğunluk, y: yükseklik ölçeği (m), z: güneş payı
  sunD: new Float32Array([0, 1, 0]),
  sunC: new Float32Array([1, 0.9, 0.7]),
};
const U = { hzMist: { value: haze.mist }, hzSunD: { value: haze.sunD }, hzSunC: { value: haze.sunC } };
Object.assign(THREE.UniformsLib.fog, U);
for (const k of ['basic', 'lambert', 'phong', 'standard', 'toon', 'matcap', 'points', 'dashed', 'sprite', 'physical']) if (THREE.ShaderLib[k]) Object.assign(THREE.ShaderLib[k].uniforms, U);
const C = THREE.ShaderChunk;
C.fog_pars_vertex = '#ifdef USE_FOG\n  varying float vFogDepth; varying vec3 vFogW;\n#endif';
C.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogW = vec3(dot(viewMatrix[0].xyz, mvPosition.xyz), dot(viewMatrix[1].xyz, mvPosition.xyz), dot(viewMatrix[2].xyz, mvPosition.xyz));
#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogW; uniform vec4 hzMist; uniform vec3 hzSunD, hzSunC;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear; uniform float fogFar;
  #endif
#endif`;
C.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  { float hzL = length(vFogW), hzY = max(cameraPosition.y, 0.0) * 0.4 + max(cameraPosition.y + vFogW.y, 0.0) * 0.6;
    float hzK = 1.0 - exp(-max(hzL - 12.0, 0.0) * hzMist.x * exp(-hzY / hzMist.y));
    float hzS = pow(max(dot(vFogW / max(hzL, 0.01), hzSunD), 0.0), 5.0) * hzMist.z;
    fogFactor = 1.0 - (1.0 - fogFactor) * (1.0 - hzK);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, hzSunC, hzS), fogFactor); }
#endif`;

let cur = 0.0005, curS = 0;
// zone: {forest, sea, walls, north} 0..1 — night 0..1, warm 0..1
export function updateHaze(dt, zone, night, warm, weather, dir, exposureCol) {
  const wx = weather === 'rain' ? 0.0007 : weather === 'storm' ? 0.001 : weather === 'fog' ? 0.002 : weather === 'snow' ? 0.0006 : weather === 'cloudy' ? 0.0004 : 0;
  const base = 0.00028 + warm * 0.0004 + night * 0.00015 + wx;
  const target = base + zone.forest * 0.0021 + zone.sea * 0.00035 + zone.walls * 0.0004 + zone.north * 0.0005;
  const k = Math.min(1, dt * 0.8); cur += (target - cur) * k; haze.mist[0] = cur;
  haze.mist[1] = 16 + zone.forest * 4 + warm * 6;
  const s = weather === 'clear' || weather === 'auto' || weather === 'lodos' || !weather ? (1 - night) * (0.35 + warm * 0.4) : 0; curS += (s - curS) * k; haze.mist[2] = curS;
  haze.sunD[0] = dir.x; haze.sunD[1] = Math.max(dir.y, 0.02); haze.sunD[2] = dir.z;
  haze.sunC[0] = exposureCol[0]; haze.sunC[1] = exposureCol[1]; haze.sunC[2] = exposureCol[2];
}
