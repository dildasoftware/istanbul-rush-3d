// 3D İstanbul: zemin, su, rıhtım, yollar, şeritler, binalar, ağaçlar, lambalar,
// köprüler, camiler, Galata, Kız Kulesi, vapurlar, martılar, gökyüzü ve hava durumu.
import * as THREE from 'three';
import { createLodos } from './lodos.js';
import { createWater } from './water.js';
import { makeRoadDetail, cabinU } from './gfx.js';
import { lampU, wetU, lampLit, windowDepth, buildLampMap, createReflection, createLampGlow, createLedPoints, createCityGlow, leafMaterial, windU, makeCrown } from './atmos.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Sky } from 'three/addons/objects/Sky.js';
import * as M from './map.js';
import * as T from './textures.js';
import { mulberry32, valueNoise, clamp, lerp } from './util.js';

import { mtx, Batch, GB, compact } from './geom.js';
import { buildNewlands, buildStayTower, stayZ } from './newlands.js';
import { updateHaze } from './haze.js';
import { shopInterior, shopU } from './shopfront.js';
import { buildIstanbul, inYaliFootprint, makeShopAtlas } from './istanbul.js';
export { mtx };

const CH = 6, CHS = (M.W * 2) / CH;
const PALETTE_FAR = [[0.95, 0.9, 0.82], [0.9, 0.84, 0.76], [0.98, 0.95, 0.9], [0.86, 0.78, 0.7], [0.95, 0.86, 0.78], [0.82, 0.84, 0.86]];
const chunkOf = (x, z) => clamp(Math.floor((x + M.W) / CHS), 0, CH - 1) + CH * clamp(Math.floor((z + M.W) / CHS), 0, CH - 1);

// Parça ayrıntısı uzakta çizilmez: harita büyüse de kare maliyeti aynı kalır
const lod = [];
const lodAt = (m, x, z, d, dx = d) => { if (m) lod.push({ m, x, z, d, dx }); return m; };
const lodAdd = (m, ci, near) => lodAt(m, (ci % CH + 0.5) * CHS - M.W, (Math.floor(ci / CH) + 0.5) * CHS - M.W, (matchMedia('(pointer: coarse)').matches ? near * (near > 1000 ? 0.72 : 0.56) : near * (near > 1000 ? 1 : 0.86)) + CHS * 0.5);
// Bütün haritayı kaplayan tek örgüyü (şerit çizgileri, bordürler) parçalara böler: yalnız yakındakiler çizilir
function splitBuild(gb, colors, mat, near, root) {
  const part = new Map(), out = [], I = gb.i, P = gb.p;
  for (let k = 0; k < gb.ni; k += 3) {
    const ci = chunkOf((P[I[k] * 3] + P[I[k + 1] * 3] + P[I[k + 2] * 3]) / 3, (P[I[k] * 3 + 2] + P[I[k + 1] * 3 + 2] + P[I[k + 2] * 3 + 2]) / 3);
    let q = part.get(ci); if (!q) part.set(ci, q = { gb: new GB(), map: new Map() });
    const T3 = [0, 0, 0];
    for (let j = 0; j < 3; j++) {
      const v = I[k + j]; let n = q.map.get(v);
      if (n === undefined) { n = q.gb.v(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], gb.n[v * 3], gb.n[v * 3 + 1], gb.n[v * 3 + 2], gb.u[v * 2], gb.u[v * 2 + 1], gb.c[v * 3], gb.c[v * 3 + 1], gb.c[v * 3 + 2]); q.map.set(v, n); }
      T3[j] = n;
    }
    q.gb.ix(...T3);
  }
  for (const [ci, q] of part) { const m = new THREE.Mesh(compact(q.gb.build(colors), !!(mat.map || mat.normalMap)), mat); m.receiveShadow = true; root.add(m); lodAdd(m, ci, near); out.push(m); }
  return out;
}
// ======================================================================
export const isWet = (w) => w === 'rain' || w === 'storm';
export function createWorld(renderer, scene, quality) {
  const rnd = mulberry32(2026);
  lod.length = 0;
  const world = { lodAt, scene, nightAmt: 0, weather: 'clear', updaters: [], ledMeshes: [], flags: [] };
  const hi = quality === 'high', low = quality === 'low';
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // ---------- dokular ----------
  const asphalt = T.makeAsphalt();
  const pave = T.makePavement();
  const grass = T.makeGrass();
  const facA = T.makeFacade(3, 'apt'), facB = T.makeFacade(9, 'apt'), facOld = T.makeFacade(17, 'old'), facC = T.makeFacade(23, 'new'), facD = T.makeFacade(31, 'blok');
  const glassT = T.makeGlassTower(5);
  const tiles = T.makeRoofTiles();
  const stoneT = T.makeStone([196, 186, 166]);
  const quayT = T.makeStone([150, 140, 125]);
  for (const t of [asphalt.map, asphalt.normalMap, asphalt.roughnessMap, pave.map, pave.normalMap, grass.map]) t.anisotropy = Math.min(8, maxAniso);

  // ---------- malzemeler ----------
  const mats = {};
  // Zemin: parke taşı + park maskesi (çimen) + kar örtüsü, tek malzeme
  const parkCanvas = document.createElement('canvas'); parkCanvas.width = parkCanvas.height = 768;
  {
    const g = parkCanvas.getContext('2d'); const img = g.createImageData(768, 768);
    for (let y = 0; y < 768; y++) for (let x = 0; x < 768; x++) {
      const wx = (x + 0.5) / 768 * M.W * 2 - M.W, wz = (y + 0.5) / 768 * M.W * 2 - M.W;
      let v = 0, lt = 0;
      if (!M.isWaterXZ(wx, wz)) {
        const n = valueNoise(wx / 85 + 7, wz / 85 + 3);
        const inl = M.sideOf(wx, wz) < 0 ? M.shoreW(wz) - wx : wx - M.shoreE(wz);
        v = (M.inForest(wx, wz) || M.byWalls(wx, wz) ? 1 : clamp((n - 0.66) / 0.06, 0, 1)) * clamp((inl - 20) / 6, 0, 1);
        // rıhtım boyunca ince yeşil şerit (sahil parkı hissi)
        if (inl > 16 && inl < 20 && valueNoise(wz / 30, 1) > 0.45) v = Math.max(v, 0.85);
        // yolun iki yanı her zaman kaldırım: çimen bina önüne taşmasın
        if (v > 0) for (const [ox, oz] of [[6, 0], [-6, 0], [0, 6], [0, -6], [3, 3], [-3, 3], [3, -3], [-3, -3]]) { const ix = M.toCell(wx + ox), iz = M.toCell(wz + oz); if (M.inGrid(ix, iz) && M.grid.cover[iz * M.N + ix]) { v = 0; break; } }
        if (M.inForest(wx, wz)) { lt = clamp((inl - 9) / 4, 0, 1); v = clamp((valueNoise(wx / 19 + 3, wz / 19 + 8) - 0.58) / 0.12, 0, 0.62); }
      }
      const i = (y * 768 + x) * 4; img.data[i] = v * 255; img.data[i + 1] = lt * 255; img.data[i + 2] = 0; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }
  const parkTex = new THREE.CanvasTexture(parkCanvas); parkTex.flipY = false; /* çimen kuzey-güney ters düşüyordu */ parkTex.colorSpace = THREE.NoColorSpace;
  pave.map.repeat.set(1 / 5, 1 / 5); pave.normalMap.repeat.set(1 / 5, 1 / 5);
  const litterT = T.makeLitter(low ? 256 : 512); litterT.anisotropy = Math.min(8, maxAniso);
  const groundUniforms = { parkMask: { value: parkTex }, grassMap: { value: grass.map }, litterMap: { value: litterT }, snowAmt: { value: 0 } };
  mats.ground = new THREE.MeshStandardMaterial({ map: pave.map, normalMap: pave.normalMap, normalScale: new THREE.Vector2(0.42, 0.42), roughness: 0.92, color: 0xd6d0c4 });
  mats.ground.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, groundUniforms);
    sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWPos = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vWPos;\nuniform sampler2D parkMask; uniform sampler2D grassMap; uniform sampler2D litterMap; uniform float snowAmt;\n' +
      sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        vec2 pkm = texture2D(parkMask, (vWPos.xz + ${M.W.toFixed(1)}) / ${(M.W * 2).toFixed(1)}).rg; float park = pkm.r;
        // iki ölçekte örneklenen çim: tekrar eden desen görünmez, kuru ve taze bölgeler oluşur
        // döndürülmüş iki ölçek: tekrar eden desen görünmez, kuru ve taze bölgeler oluşur
        const mat2 GR = mat2(0.799, -0.602, 0.602, 0.799); vec2 gp = GR * vWPos.xz; float gn = texture2D(puddleMap, vWPos.xz / 47.0).r;
        vec3 gc = mix(texture2D(grassMap, vWPos.xz / 2.7).rgb, texture2D(grassMap, gp / 4.3).rgb, 0.5) * (0.85 + gn * 0.9) * mix(vec3(1.0), vec3(1.3, 1.04, 0.74), smoothstep(0.45, 0.7, gn));
        if (pkm.g > 0.01) { vec3 lc = mix(texture2D(litterMap, vWPos.xz / 2.9).rgb, texture2D(litterMap, gp / 4.9).rgb, 0.45) * (0.62 + gn * 0.85); float lk = smoothstep(0.25, 0.7, pkm.g + (gn - 0.5) * 0.5); diffuseColor.rgb = mix(diffuseColor.rgb, lc * (1.0 - wetAmt * 0.4), lk); gSoft = lk; }
        { float gk = smoothstep(0.3, 0.7, park); diffuseColor.rgb = mix(diffuseColor.rgb, gc * (1.0 - wetAmt * 0.35), gk); gSoft = max(gSoft, gk); }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93,0.95,1.0), snowAmt);`);
  };
  for (const k of ['map', 'normalMap', 'roughnessMap']) asphalt[k].repeat.set(1 / 3, 1 / 3);
  wetU.roadDet.value = makeRoadDetail(low ? 256 : 512);
  mats.road = new THREE.MeshStandardMaterial({ map: asphalt.map, normalMap: asphalt.normalMap, roughnessMap: asphalt.roughnessMap, normalScale: new THREE.Vector2(0.75, 0.75), roughness: 1, color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  mats.mark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  mats.curb = new THREE.MeshStandardMaterial({ color: 0xb8b3a8, roughness: 0.85 });
  const sea = world.sea = createWater(quality); mats.water = sea.mat;
  mats.quay = new THREE.MeshStandardMaterial({ map: quayT.map, normalMap: quayT.normalMap, roughness: 0.9 });
  mats.coping = new THREE.MeshStandardMaterial({ color: 0xcfc8b8, roughness: 0.8 });
  const facadeMat = (f) => new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, roughnessMap: f.roughnessMap, roughness: 1, metalness: 0.05, vertexColors: true, normalMap: f.normalMap, normalScale: new THREE.Vector2(0.5, 0.5) });
  mats.trim = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  mats.solar = new THREE.MeshStandardMaterial({ color: 0x1d2a44, roughness: 0.25, metalness: 0.6 });
  mats.facA = facadeMat(facA); mats.facB = facadeMat(facB); mats.facOld = facadeMat(facOld); mats.facC = facadeMat(facC); mats.facD = facadeMat(facD);
  mats.glass = new THREE.MeshStandardMaterial({ map: glassT.map, emissiveMap: glassT.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.22, metalness: 0.25, vertexColors: true, envMapIntensity: 0.55 });
  mats.roof = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  mats.tile = new THREE.MeshStandardMaterial({ map: tiles.map, normalMap: tiles.normalMap, roughness: 0.8 });
  mats.stone = new THREE.MeshStandardMaterial({ map: stoneT.map, normalMap: stoneT.normalMap, roughness: 0.85, emissive: 0xffc58a, emissiveIntensity: 0 });
  mats.whiteStone = new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 0.8, emissive: 0xffd9a8, emissiveIntensity: 0 });
  mats.lead = new THREE.MeshStandardMaterial({ color: 0x5f6b77, roughness: 0.42, metalness: 0.65 });
  // Ayasofya'nın aşı boyalı sıvası: hafif lekeli, ince yatay derzli düz yüzey (iri taş blok dokusu değil)
  {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { const v = 215 + Math.floor(Math.random() * 40); g.fillStyle = `rgba(${v},${v - 4},${v - 10},0.35)`; g.fillRect(Math.random() * 256, Math.random() * 256, 3 + Math.random() * 6, 2 + Math.random() * 4); }
    g.fillStyle = 'rgba(120,90,70,0.10)'; for (let y = 0; y < 256; y += 32) g.fillRect(0, y, 256, 2);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(0.25, 0.25);
    mats.ochre = new THREE.MeshStandardMaterial({ map: t, color: 0xe7a173, roughness: 0.88, emissive: 0xffc58a, emissiveIntensity: 0 });
  }
  mats.brick = mats.stone.clone(); mats.brick.color.set(0xb8644c);
  mats.gold = new THREE.MeshStandardMaterial({ color: 0xe2b84a, roughness: 0.25, metalness: 1, emissive: 0x7a5510, emissiveIntensity: 0 });
  mats.win = new THREE.MeshStandardMaterial({ color: 0x1c232b, roughness: 0.3, metalness: 0.3, emissive: 0xffc070, emissiveIntensity: 0 });
  { const bk = T.makeBark(); for (const q of [bk.map, bk.normalMap]) q.repeat.set(2, 2); mats.trunk = new THREE.MeshStandardMaterial({ color: 0xc9bda8, roughness: 0.95, ...bk }); }
  const leafTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 900; i++) { const v = 90 + rnd() * 165; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(rnd() * 128, rnd() * 128, 2 + rnd() * 3, 1 + rnd() * 2, rnd() * 3, 0, 6.3); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); return t;
  })();
  mats.leaf = leafMaterial();
  mats.cypress = lampLit(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, map: leafTex }));
  mats.pole = new THREE.MeshStandardMaterial({ color: 0x2f3439, roughness: 0.5, metalness: 0.6 });
  mats.glow = new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: 0xffd08a, emissiveIntensity: 0.15, roughness: 0.4 });
  mats.steel = new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.45, metalness: 0.55 });
  mats.concrete = new THREE.MeshStandardMaterial({ color: 0xa9a49b, roughness: 0.9 });
  mats.cable = new THREE.MeshStandardMaterial({ color: 0x6d757c, roughness: 0.4, metalness: 0.7 });
  mats.stay = new THREE.MeshStandardMaterial({ color: 0xeef0f0, roughness: 0.5, metalness: 0.1 });
  { const pt = T.makePylon(low ? 256 : 512); mats.pylon = new THREE.MeshStandardMaterial({ map: pt, roughness: 0.88, side: THREE.DoubleSide }); }
  mats.pylonSteel = new THREE.MeshStandardMaterial({ color: 0x4c5966, roughness: 0.45, metalness: 0.35 });
  mats.led = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: false, toneMapped: false });
  mats.hull = new THREE.MeshStandardMaterial({ color: 0x1d2a3a, roughness: 0.5, metalness: 0.2 });
  mats.paintWhite = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.45, emissive: 0xffe2a6, emissiveIntensity: 0 });
  mats.black = new THREE.MeshStandardMaterial({ color: 0x16181b, roughness: 0.6 });
  mats.red = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.5 });
  mats.green = new THREE.MeshStandardMaterial({ color: 0x2f6b4e, roughness: 0.6 });
  mats.rock = new THREE.MeshStandardMaterial({ color: 0x6b645b, roughness: 1, flatShading: true });
  world.mats = mats;
  if (!low) for (const k of ['facA', 'facB', 'facOld', 'facC', 'facD']) shopInterior(windowDepth(mats[k], hi ? 10 : 6));
  // sokak lambası ışığını alan yüzeyler
  buildLampMap();
  lampLit(mats.ground, { wet: 0.8 }); lampLit(mats.road, { wet: 1 }); lampLit(mats.mark, { k: 0.8, wet: 0.6 });
  for (const k of ['curb', 'quay', 'coping', 'trim', 'facA', 'facB', 'facOld', 'tile', 'stone', 'whiteStone', 'ochre', 'brick', 'trunk', 'steel', 'concrete', 'paintWhite', 'red', 'green', 'pole', 'black', 'roof', 'pylon', 'stay', 'pylonSteel', 'facC', 'facD']) lampLit(mats[k], { ao: ['trim', 'facA', 'facB', 'facOld', 'stone', 'whiteStone', 'ochre', 'brick'].includes(k) });

  const root = new THREE.Group(); scene.add(root);

  // ---------- GÖKYÜZÜ & IŞIK ----------
  const sky = new Sky(); sky.scale.setScalar(6000);
  scene.add(sky);
  const skyU = sky.material.uniforms;
  const sun = new THREE.DirectionalLight(0xffd2a8, 2.6);
  sun.castShadow = !low;
  const phone = matchMedia('(pointer: coarse)').matches, sm = hi || !phone ? 2048 : 1024;
  sun.shadow.mapSize.set(sm, sm);
  const SC = hi ? 72 : phone ? 50 : 62;
  Object.assign(sun.shadow.camera, { left: -SC, right: SC, top: SC, bottom: -SC, near: 1, far: 600 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.07;
  scene.add(sun); scene.add(sun.target);
  const hemi = new THREE.HemisphereLight(0xffc8d8, 0x2a2730, 0.35);
  scene.add(hemi);
  const sunDir = new THREE.Vector3();
  scene.fog = new THREE.Fog(0xe7a8a0, 160, 1500);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;
  const skyScene = new THREE.Scene();

  // Güneş diski parıltısı (sahte hacimsel ışık hissi)
  const glowTex = T.makeRadial('rgba(255,220,180,0.9)', 'rgba(255,160,120,0)');
  const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffd0b0, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  sunSprite.scale.setScalar(240); scene.add(sunSprite);

  // Gece yıldızları
  const starGeo = new THREE.BufferGeometry();
  {
    const p = [];
    for (let i = 0; i < 1500; i++) {
      const th = rnd() * Math.PI * 2, ph = Math.acos(rnd() * 0.95);
      p.push(Math.sin(ph) * Math.cos(th) * 4000, Math.cos(ph) * 4000 + 100, Math.sin(ph) * Math.sin(th) * 4000);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  }
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0 }));
  scene.add(stars);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 12), new THREE.MeshBasicMaterial({ color: 0xf4f1e6, fog: false }));
  moon.visible = false; scene.add(moon);

  world.reflect = createReflection(renderer, scene, quality);
  const PRESETS = {
    sunset: { elev: 4.5, azim: 252, turb: 6, ray: 3.0, mie: 0.0035, mieG: 0.78, sunCol: 0xffb67e, sunI: 4.2, hemiSky: 0xf2c4c4, hemiG: 0x4a3e40, hemiI: 0.95, fog: 0xd3a793, fogN: 140, fogF: 1450, exposure: 0.74, env: 1.05 },
    day: { elev: 38, azim: 225, turb: 4, ray: 1.4, mie: 0.004, mieG: 0.8, sunCol: 0xffe9cc, sunI: 5.4, hemiSky: 0xe4e6e8, hemiG: 0x75695a, hemiI: 0.86, fog: 0xa9bccc, fogN: 260, fogF: 1900, exposure: 0.37, env: 0.36 },
    night: { elev: -7, azim: 250, turb: 2, ray: 0.6, mie: 0.002, mieG: 0.7, sunCol: 0x9fb4ff, sunI: 0.7, hemiSky: 0x6a6490, hemiG: 0x2a2018, hemiI: 0.62, fog: 0x2a2232, fogN: 90, fogF: 950, exposure: 0.92, env: 0.5 },
  };
  let lastEnvElev = -999, lastEnvKey = '';
  // P: ön ayar benzeri parametreler; night: gece mantığı (ay ışığı, yıldızlar); n: 0..1 gece ışıkları
  const applyParams = (P, mode, night, n0, weather, forceEnv) => {
    world.timeMode = mode;
    world.nightAmt = n0;
    const wet = isWet(weather), storm = weather === 'storm', over = weather === 'cloudy', snow = weather === 'snow', fogW = weather === 'fog', lod = weather === 'lodos';
    const turb = wet || snow ? 18 : over ? 12 : fogW ? 12 : lod ? 14 : P.turb;
    skyU.rayleigh.value = wet || snow ? (night ? 0.3 : 0.9) : P.ray;
    skyU.mieCoefficient.value = P.mie * turb / 2; skyU.mieDirectionalG.value = P.mieG;
    skyU.cloudCoverage.value = wet || snow ? 0.85 : over ? 0.8 : fogW ? 0.7 : lod ? 0.72 : night ? 0.3 : 0.38;
    skyU.cloudDensity.value = storm ? 0.95 : wet || snow ? 0.75 : over ? 0.7 : lod ? 0.6 : 0.4;
    const phi = THREE.MathUtils.degToRad(90 - P.elev), theta = THREE.MathUtils.degToRad(P.azim);
    sunDir.setFromSphericalCoords(1, phi, theta);
    skyU.sunPosition.value.copy(sunDir);
    // Gece: ay yönünden soğuk ışık
    const lightDir = night ? new THREE.Vector3(0.4, 0.6, -0.5).normalize() : sunDir.clone();
    world.lightDir = lightDir;
    sun.color.set(P.sunCol); sun.intensity = P.sunI * (storm ? 0.22 : wet || snow ? 0.4 : over ? 0.45 : fogW ? 0.55 : lod ? 0.72 : 1);
    hemi.color.set(P.hemiSky); hemi.groundColor.set(P.hemiG); hemi.intensity = P.hemiI * (wet || snow || over ? 1.45 : 1);
    let fogC = new THREE.Color(P.fog);
    if (wet) fogC.lerp(new THREE.Color(night ? 0x352a34 : storm ? 0x4d545e : 0x737b86), 0.75);
    if (over) fogC.lerp(new THREE.Color(night ? 0x2c2733 : 0x949ca6), 0.6);
    if (snow) fogC.lerp(new THREE.Color(night ? 0x1a2230 : 0x9aa5b2), 0.75);
    if (fogW) fogC.lerp(new THREE.Color(night ? 0x1c2330 : mode === 'day' ? 0xbac4cc : 0xc9b4b2), 0.82);
    if (lod) fogC.lerp(new THREE.Color(night ? 0x1d1a1c : mode === 'day' ? 0xa79c8c : 0xa78a74), 0.6); // lodosun tozlu, ılık pusu
    scene.fog.color.copy(fogC);
    scene.fog.near = storm ? 40 : wet || snow ? 70 : fogW ? 18 : lod ? 60 : P.fogN; scene.fog.far = storm ? 560 : wet || snow ? 760 : fogW ? 330 : lod ? 720 : P.fogF;
    if (world.fogLayer) world.fogLayer.visible = fogW;
    if (world.fogLayerMat) world.fogLayerMat.color.copy(fogC);
    renderer.toneMappingExposure = P.exposure * (snow ? 0.8 : wet ? 0.9 : 1);
    world.exposure = P.exposure;
    // Ortam haritası (araç boyası, cam ve su yansımaları için): gün döngüsünde seyrek yenilenir
    const envKey = mode + weather + (night ? 'n' : '');
    if (forceEnv || Math.abs(P.elev - lastEnvElev) > 3 || envKey !== lastEnvKey) {
    lastEnvElev = P.elev; lastEnvKey = envKey;
    skyScene.children.length = 0;
    const s2 = new Sky(); s2.scale.setScalar(1000);
    for (const k of ['rayleigh', 'mieCoefficient', 'mieDirectionalG', 'sunPosition', 'cloudCoverage', 'cloudDensity']) {
      s2.material.uniforms[k].value = skyU[k].value?.clone ? skyU[k].value.clone() : skyU[k].value;
    }
    s2.material.uniforms.showSunDisc.value = 0;
    skyScene.add(s2);
    { // zemin ve bina ufku: kaportada ve camda gökyüzü ile yol arasında gerçek bir ufuk çizgisi oluşur
      const dk = (a, b, c) => new THREE.Color(...[0, 1, 2].map((i) => (mode === 'day' ? a : b)[i] * (1 - n0) + c[i] * n0)).multiplyScalar(wet || snow || over ? 0.6 : 1);
      const gr = new THREE.Mesh(new THREE.CircleGeometry(900, 32), new THREE.MeshBasicMaterial({ color: dk([0.3, 0.29, 0.27], [0.16, 0.12, 0.11], [0.03, 0.024, 0.024]) })); gr.rotation.x = -Math.PI / 2; gr.position.y = -14; skyScene.add(gr);
      const bd = new THREE.Mesh(new THREE.CylinderGeometry(690, 690, 130, 32, 1, true), new THREE.MeshBasicMaterial({ color: dk([0.62, 0.57, 0.5], [0.42, 0.26, 0.2], [0.03, 0.022, 0.025]), side: THREE.BackSide })); bd.position.y = 30; skyScene.add(bd);
    }
    if (n0 > 0.3) { // gece: boya ve camlarda sokak lambası sıraları ile şehir ufku yansır
      const lm = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5.4, 2.6).multiplyScalar(n0) });
      for (let k = -6; k <= 6; k++) for (const sx of [-1, 1]) { const m = new THREE.Mesh(new THREE.SphereGeometry(16, 8, 6), lm); m.position.set(sx * 170, 130, k * 150); skyScene.add(m); }
      const band = new THREE.Mesh(new THREE.CylinderGeometry(700, 700, 120, 24, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.42, 0.25, 0.2).multiplyScalar(n0), side: THREE.BackSide })); band.position.y = 40; skyScene.add(band);
    }
    skyScene.background = null;
    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(skyScene, 0.02);
    scene.environment = envRT.texture;
    }
    scene.environmentIntensity = P.env * (snow ? 0.5 : wet ? 0.7 : fogW ? 0.75 : lod ? 0.85 : 1);
    sunSprite.visible = !night && !wet && !snow && !lod && !over;
    sunSprite.material.color.set(mode === 'day' ? 0x302820 : 0x6a4838);
    sunSprite.visible = sunSprite.visible && P.elev > -1.5;
    stars.material.opacity = !wet && !snow && !over && !fogW ? 0.9 * clamp((n0 - 0.4) / 0.5, 0, 1) : 0;
    moon.visible = night && !wet && !snow && !over && !fogW;
    // Gece ışıkları
    const n = world.nightAmt, nw = mode === 'sunset' ? Math.max(n, 0.32) : n; // akşamüstü evlerin ve dükkânların ışıkları yanmaya başlar
    mats.facA.emissiveIntensity = mats.facB.emissiveIntensity = mats.facC.emissiveIntensity = mats.facD.emissiveIntensity = mats.facOld.emissiveIntensity = nw * 1.05;
    mats.glass.emissiveIntensity = nw * 0.8;
    mats.stone.emissiveIntensity = n * 0.22; mats.ochre.emissiveIntensity = n * 0.2; mats.brick.emissiveIntensity = n * 0.2; if (world.towerMat) world.towerMat.emissiveIntensity = n * 0.32; // Galata Kulesi gece projektörle aydınlanır mats.whiteStone.emissiveIntensity = n * 0.35; mats.paintWhite.emissiveIntensity = n * 0.25;
    mats.win.emissiveIntensity = nw * 1.6; mats.gold.emissiveIntensity = n * 0.8;
    if (mats.sign) mats.sign.emissiveIntensity = n * 1.1;
    mats.glow.emissiveIntensity = night ? 7 : wet || snow ? 2.5 : 0.15;
    // sokak lambaları: gece tam, karanlık havada kısık
    { const k = (weather === 'storm' ? 0.45 : wet || snow || over ? 0.65 : 1); // araç içi ışığı
      cabinU.cabL.value.setRGB(...(mode === 'sunset' ? [2.0, 1.5, 1.2] : [2.9, 3.0, 3.1]).map((v, i) => (v * (1 - n) + [0.3, 0.24, 0.2][i] * n) * k)); cabinU.cabSky.value.setRGB(...(mode === 'sunset' ? [0.55, 0.36, 0.28] : [0.62, 0.72, 0.8]).map((v, i) => (v * (1 - n) + [0.05, 0.036, 0.034][i] * n) * k)); }
    shopU.shopL.value = lerp(mode === 'sunset' ? 0.75 : 1.15, 0.62, n);
    world.warmAmt = mode === 'sunset' ? 1 : 0;
    sea.setLook(n, mode === 'sunset' ? 1 : 0, weather);
    const lampOn = Math.max(n, (wet || snow || fogW) && mode !== 'day' ? 0.55 : storm ? 0.4 : 0);
    world.lampOn = lampU.lampI.value = lampOn * 2.1;
    world.glow.set(lampOn, storm ? 1 : wet ? 0.85 : fogW ? 1.2 : snow ? 0.8 : over ? 0.4 : 0.28);
    const cg = world.cityGlow, thick = wet || snow || fogW || over;
    cg.U.op.value = n; cg.mesh.visible = n > 0.02;
    cg.U.hor.value.setRGB(...(thick ? [0.115, 0.078, 0.085] : [0.1, 0.06, 0.075])); cg.U.zen.value.setRGB(...(thick ? [0.05, 0.034, 0.05] : [0.012, 0.012, 0.03]));
    wetU.wetAmt.value = wet ? 1 : 0; wetU.snowRd.value = snow ? 0.85 : 0; world.reflect.sky.copy(fogC).multiplyScalar(night ? 1 : 0.9);
    for (const m of world.ledMeshes) m.visible = night || ((wet || snow || fogW) && mode !== 'day');
    if (world.farLights) world.farLights.material.opacity = n;
    if (mats.farCity) mats.farCity.emissiveIntensity = n * 0.9;
    world.setWeather(weather);
    if (world.lodos) world.lodos.set(lod, night);
  };
  world.applyTime = (mode, weather = world.weather) => {
    world.cycle = false;
    applyParams(PRESETS[mode], mode, mode === 'night', mode === 'night' ? 1 : 0, weather, true);
  };
  // Gerçek zamanlı gün döngüsü: saat (0-24) → güneş konumu ve ön ayarların karışımı
  const cA = new THREE.Color(), cB = new THREE.Color(), cC = new THREE.Color();
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  world.applyCycle = (hour, weather = world.weather, force = false) => {
    world.cycle = true; world.hour = hour;
    const elev = Math.max(-10, 44 * Math.sin(Math.PI * (hour - 6) / 13.5));
    const azim = 95 + 170 * clamp((hour - 6) / 13.5, 0, 1);
    const wd = sstep(8, 22, elev), ws = (1 - wd) * sstep(-7, 2, elev), wn = 1 - wd - ws;
    const N = PRESETS.night, S = PRESETS.sunset, D = PRESETS.day;
    const mix = (k) => N[k] * wn + S[k] * ws + D[k] * wd;
    const col = (k) => { cA.set(N[k]).multiplyScalar(wn); cB.set(S[k]).multiplyScalar(ws); cC.set(D[k]).multiplyScalar(wd); return cA.add(cB).add(cC).getHex(); };
    const P = { elev, azim };
    for (const k of ['turb', 'ray', 'mie', 'mieG', 'sunI', 'hemiI', 'fogN', 'fogF', 'exposure', 'env']) P[k] = mix(k);
    for (const k of ['sunCol', 'hemiSky', 'hemiG', 'fog']) P[k] = col(k);
    const mode = wd > 0.5 ? 'day' : wn > 0.55 ? 'night' : 'sunset';
    applyParams(P, mode, wn > 0.55, clamp(wn * 1.15, 0, 1), weather, force);
  };

  // ---------- ZEMİN ----------
  function landShape(side) {
    const sh = new THREE.Shape();
    const E = M.W - 3; // dış arazi ayrı ızgara
    const f = side < 0 ? M.shoreW : M.shoreE;
    // shape y = -z. Kıyı kuzeyden güneye, sonra dış köşeler: kendini kesmeyen çokgen
    // (önceki sıra köşeden kıyıya çapraz kenarlar çiziyordu; üçgenleme bazı yerlerde zemin bırakmıyor, alttan su görünüyordu)
    sh.moveTo(f(-E), E);
    let ze = E;
    for (let z = -E + 4; z <= E; z += 4) { if (Math.abs(f(z)) >= E) { ze = z; break; } sh.lineTo(f(z), -z); } // güneyde kıyı harita kenarını keser: gerisi deniz
    if (ze === E) sh.lineTo(f(E), -E);
    sh.lineTo(side * E, -ze);
    sh.lineTo(side * E, E);
    sh.closePath();
    const g = new THREE.ShapeGeometry(sh, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  }
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(landShape(side), mats.ground);
    m.receiveShadow = true; root.add(m); world.reflect.hide.push(m);
  }

  // ---------- SU ----------
  const water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), mats.water);
  water.rotation.x = -Math.PI / 2; water.position.y = M.WATER_Y; water.receiveShadow = true;
  root.add(water); world.reflect.hide.push(water, sky, stars, sunSprite);
  world.waterSpeed = 1; let wT = 0;
  world.updaters.push((dt, t) => { wT += dt * world.waterSpeed; sea.U.t.value = wT; windU.windT.value = t; windU.windA.value = world.weather === 'lodos' ? 2.6 : world.weather === 'storm' ? 3 : world.weather === 'rain' ? 1.4 : 1; sea.U.sunD.value.copy(sun.position).sub(sun.target.position).normalize();
    if (!sea.fleet && world.ferries) sea.fleet = [...world.ferries.map((f) => ({ o: f.f, L: 38 })), ...(world.boats || []).map((b) => ({ o: b.b, L: 7 }))].slice(0, 6);
    if (sea.fleet) sea.wakes(sea.fleet, dt); });
  world.lodos = createLodos(world, quality);

  // ---------- RIHTIM DUVARI + KORKULUK ----------
  {
    const gbW = new GB(), gbC = new GB();
    const posts = [];
    for (const side of [-1, 1]) {
      const f = side < 0 ? M.shoreW : M.shoreE;
      let prev = null, u = 0;
      for (let z = -M.W - 20; z <= M.W + 20; z += 3) {
        const x = f(z);
        if (prev) {
          const L = Math.hypot(x - prev[0], z - prev[1]);
          // duvarın su tarafına bakan normali
          let nx = (z - prev[1]), nz = -(x - prev[0]); const l = Math.hypot(nx, nz); nx /= l; nz /= l;
          if (side > 0) { nx = -nx; nz = -nz; }
          const a = gbW.v(prev[0], 0.15, prev[1], nx, 0, nz, u / 4, 0.4);
          const b = gbW.v(x, 0.15, z, nx, 0, nz, (u + L) / 4, 0.4);
          const c = gbW.v(x, M.WATER_Y - 1.5, z, nx, 0, nz, (u + L) / 4, -2.0);
          const d = gbW.v(prev[0], M.WATER_Y - 1.5, prev[1], nx, 0, nz, u / 4, -2.0);
          gbW.quad(a, b, c, d, nx, 0, nz);
          // Üst kaplama taşı
          const ix = -nx * 0.9, iz = -nz * 0.9;
          const e = gbC.v(prev[0], 0.18, prev[1], 0, 1, 0, 0, 0), f2 = gbC.v(x, 0.18, z, 0, 1, 0, 1, 0);
          const g2 = gbC.v(x + ix, 0.18, z + iz, 0, 1, 0, 1, 1), h = gbC.v(prev[0] + ix, 0.18, prev[1] + iz, 0, 1, 0, 0, 1);
          if (!M.BRIDGES.some((b) => Math.abs(z - b.z) < M.DECK_HALF + 1.5)) gbC.quad(e, f2, g2, h, 0, 1, 0);
          u += L;
          const nearBridge = M.BRIDGES.some((b) => Math.abs(z - b.z) < M.DECK_HALF + 3);
          const nearPier = M.landmarks.piers.some((p) => p.side === side && Math.abs(z - p.z) < 6) || M.landmarks.carFerry.some((p) => p.side === side && Math.abs(z - p.z) < 4);
          if (!nearBridge && !nearPier && Math.abs(z) < M.W && !inYaliFootprint(side, z)) posts.push([x - nx * 0.45, z - nz * 0.45]);
        }
        prev = [x, z];
      }
    }
    const wm = new THREE.Mesh(gbW.build(false), mats.quay); wm.receiveShadow = true; root.add(wm);
    const cm = new THREE.Mesh(gbC.build(false), mats.coping); cm.receiveShadow = true; root.add(cm);
    // Korkuluk direkleri (instanced) + üst boru
    const postGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.05, 6); postGeo.translate(0, 0.7, 0);
    const pm = new THREE.InstancedMesh(postGeo, mats.pole, posts.length);
    posts.forEach((p, i) => pm.setMatrixAt(i, mtx(p[0], 0, p[1])));
    root.add(pm);
    // üst boru: ardışık direkler arası ince kutular
    const railGeo = new THREE.BoxGeometry(0.07, 0.07, 1); railGeo.translate(0, 0, 0.5);
    const rails = [];
    for (let i = 1; i < posts.length; i++) {
      const a = posts[i - 1], b = posts[i];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L > 4) continue;
      rails.push(mtx(a[0], 1.22, a[1], Math.atan2(b[0] - a[0], b[1] - a[1]), 1, 1, L));
    }
    const rm = new THREE.InstancedMesh(railGeo, mats.pole, rails.length);
    rails.forEach((m, i) => rm.setMatrixAt(i, m));
    root.add(rm);
  }

  // ---------- YOLLAR, ŞERİTLER, BORDÜRLER ----------
  {
    const gr = new GB(), gm = new GB(), gc = new GB();
    const coverAt = (x, z) => { const ix = M.toCell(x), iz = M.toCell(z); return M.inGrid(ix, iz) ? M.grid.cover[iz * M.N + ix] : 0; };
    const Y = 0.03, YM = 0.045;
    const WHITE = [0.92, 0.92, 0.9], YEL = [0.95, 0.72, 0.12];
    // Şerit parçası (yol boyunca kısa dikdörtgen)
    function stripe(r, s0, s1, off, wdt, col) {
      const a = M.pointAt(r, s0), b = M.pointAt(r, s1);
      const ax = a.x + a.nx * off, az = a.z + a.nz * off, bx = b.x + b.nx * off, bz = b.z + b.nz * off;
      const nx = a.nx * wdt / 2, nz = a.nz * wdt / 2, mx = b.nx * wdt / 2, mz = b.nz * wdt / 2;
      const i0 = gm.v(ax - nx, YM, az - nz, 0, 1, 0, 0, 0, ...col), i1 = gm.v(ax + nx, YM, az + nz, 0, 1, 0, 1, 0, ...col);
      const i2 = gm.v(bx + mx, YM, bz + mz, 0, 1, 0, 1, 1, ...col), i3 = gm.v(bx - mx, YM, bz - mz, 0, 1, 0, 0, 1, ...col);
      gm.quad(i0, i1, i2, i3, 0, 1, 0);
    }
    for (const r of M.roads) {
      const hwid = r.w / 2;
      // Yol şeridi (ribbon)
      const n = r.pts.length;
      let prevL = -1, prevR = -1;
      // Uzun düz yolları ara noktalarla böl (gölge ve sis için daha iyi)
      const pts = [];
      for (let i = 0; i < n; i++) {
        if (i > 0) {
          const a = r.pts[i - 1], b = r.pts[i];
          const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const k = Math.ceil(L / 20);
          for (let j = 1; j < k; j++) pts.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]);
        }
        pts.push(r.pts[i]);
      }
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], pa = pts[Math.max(0, i - 1)], pb = pts[Math.min(pts.length - 1, i + 1)];
        let dx = pb[0] - pa[0], dz = pb[1] - pa[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        const nx = -dz, nz = dx;
        // Uçları biraz uzat (kavşakları kapatsın)
        let ex = 0, ez = 0;
        if (i === 0) { ex = -dx * 1.5; ez = -dz * 1.5; } else if (i === pts.length - 1) { ex = dx * 1.5; ez = dz * 1.5; }
        const L = gr.v(p[0] - nx * hwid + ex, Y, p[1] - nz * hwid + ez, 0, 1, 0, 0, 0);
        const R = gr.v(p[0] + nx * hwid + ex, Y, p[1] + nz * hwid + ez, 0, 1, 0, 0, 0);
        // dünya koordinatlı UV
        gr.u[L * 2] = gr.p[L * 3]; gr.u[L * 2 + 1] = gr.p[L * 3 + 2];
        gr.u[R * 2] = gr.p[R * 3]; gr.u[R * 2 + 1] = gr.p[R * 3 + 2];
        if (prevL >= 0) gr.quad(prevL, prevR, R, L, 0, 1, 0);
        prevL = L; prevR = R;
      }
      // Şeritler
      const four = r.w >= 14;
      const step = 1.5;
      let crossDone = false;
      for (let s = 0; s < r.len - step; s += step) {
        const p = M.pointAt(r, s + step / 2);
        const cov = coverAt(p.x, p.z);
        const busy = cov >= 2;
        // Yaya geçidi: kavşağa yaklaşırken
        const ahead = M.pointAt(r, s + step / 2 + 4), behind = M.pointAt(r, s + step / 2 - 4);
        if (!busy && !crossDone && r.kind !== 'bridge' && (coverAt(ahead.x, ahead.z) >= 2 || coverAt(behind.x, behind.z) >= 2) && s > 3 && s < r.len - 3) {
          // zebra: yola dik çizgiler
          for (let o = -hwid + 0.8; o < hwid - 0.6; o += 1.1) stripe(r, s - 1.4, s + 1.6, o + 0.27, 0.55, WHITE);
          crossDone = true;
        }
        if (busy) { crossDone = false; continue; }
        const s0 = s, s1 = s + step;
        // kenar çizgileri
        stripe(r, s0, s1, -(hwid - 0.35), 0.15, WHITE);
        stripe(r, s0, s1, hwid - 0.35, 0.15, WHITE);
        const dash = (Math.floor(s / 3) % 3) === 0;
        if (four) {
          stripe(r, s0, s1, -0.18, 0.13, YEL); stripe(r, s0, s1, 0.18, 0.13, YEL);
          if (dash) { stripe(r, s0, s1, -3.5, 0.13, WHITE); stripe(r, s0, s1, 3.5, 0.13, WHITE); }
        } else if (dash) stripe(r, s0, s1, 0, 0.13, WHITE);
      }
      // Bordür taşları (kavşaklarda kesilir, köprüde yok)
      if (r.kind !== 'bridge') {
        for (const sd of [-1, 1]) {
          let run = [];
          const flush = () => {
            if (run.length < 2) { run = []; return; }
            for (let k = 1; k < run.length; k++) {
              const a = run[k - 1], b = run[k];
              const o1 = sd * (hwid + 0.05), o2 = sd * (hwid + 0.35);
              const a1 = gc.v(a.x + a.nx * o1, 0.13, a.z + a.nz * o1, 0, 1, 0, 0, 0), b1 = gc.v(b.x + b.nx * o1, 0.13, b.z + b.nz * o1, 0, 1, 0, 0, 0);
              const b2 = gc.v(b.x + b.nx * o2, 0.13, b.z + b.nz * o2, 0, 1, 0, 0, 0), a2 = gc.v(a.x + a.nx * o2, 0.13, a.z + a.nz * o2, 0, 1, 0, 0, 0);
              gc.quad(a1, b1, b2, a2, 0, 1, 0);
              const fx = -a.nx * sd, fz = -a.nz * sd; // yola bakan yüz
              const c1 = gc.v(a.x + a.nx * o1, 0.0, a.z + a.nz * o1, fx, 0, fz, 0, 0), c2 = gc.v(b.x + b.nx * o1, 0.0, b.z + b.nz * o1, fx, 0, fz, 0, 0);
              const c3 = gc.v(b.x + b.nx * o1, 0.13, b.z + b.nz * o1, fx, 0, fz, 0, 0), c4 = gc.v(a.x + a.nx * o1, 0.13, a.z + a.nz * o1, fx, 0, fz, 0, 0);
              gc.quad(c1, c2, c3, c4, fx, 0, fz);
            }
            run = [];
          };
          for (let s = 0; s <= r.len; s += 3) {
            const p = M.pointAt(r, s);
            const cx = p.x + p.nx * sd * (r.w / 2 + 0.2), cz = p.z + p.nz * sd * (r.w / 2 + 0.2);
            if (coverAt(cx, cz) >= 2 || M.isWaterXZ(cx, cz) || M.inForest(cx, cz)) flush(); else run.push(p);
          }
          flush();
        }
      }
    }
    const rm = new THREE.Mesh(gr.build(false), mats.road); rm.receiveShadow = true; root.add(rm);
    world.reflect.hide.push(rm, ...splitBuild(gm, true, mats.mark, 300, root)); splitBuild(gc, false, mats.curb, 260, root);
  }

  // ---------- BİNALAR (parçalara bölünmüş, balkon/cumba/silme detaylı) ----------
  {
    const KEYS = ['facA', 'facB', 'facC', 'facD', 'facOld', 'glass', 'roof', 'tile', 'trim', 'sign'];
    const SHOPS = makeShopAtlas();
    mats.sign = new THREE.MeshStandardMaterial({ map: SHOPS.map, emissiveMap: SHOPS.em, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5, metalness: 0.05 });
    const AWN = [[0.62, 0.1, 0.1], [0.12, 0.38, 0.22], [0.9, 0.88, 0.82], [0.1, 0.25, 0.5], [0.72, 0.45, 0.08]];
    const chunks = Array.from({ length: CH * CH }, () => Object.fromEntries(KEYS.map((k) => [k, new GB()])));
    const roofBoxes = Array.from({ length: CH * CH }, () => new Batch());
    const brnd = mulberry32(99);
    const panelGeo = new THREE.BoxGeometry(2.0, 0.06, 1.1);
    const tankGeo = new THREE.CylinderGeometry(0.32, 0.32, 1.9, 10); tankGeo.rotateZ(Math.PI / 2);
    const dishGeo = new THREE.SphereGeometry(0.45, 10, 6, 0, Math.PI * 2, 0, Math.PI / 3);
    for (const b of M.buildings) {
      const ci = chunkOf(b.x, b.z), ch = chunks[ci];
      const isGlass = b.style === 'glass', isOld = b.style === 'old';
      const gbw = isGlass ? ch.glass : isOld ? ch.facOld : ch[['facA', 'facB', 'facC', 'facD'][b.facade] || 'facA'];
      const uS = isGlass ? 28 : isOld ? 24 : 32, vS = isGlass ? 57.6 : isOld ? 51.2 : 48;
      const bay = uS / 8, fh = vS / 16;
      const c = Math.cos(b.ang), s = Math.sin(b.ang);
      const y0 = b.y0 || 0, top = y0 + b.h;
      const W2 = b.w / 2, D2 = b.d / 2;
      const L2W = (lx, lz) => [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
      const N2W = (nlx, nlz) => [nlx * c + nlz * s, -nlx * s + nlz * c];
      const uOff = Math.floor(brnd() * 8) / 8;
      const tint = isGlass || isOld || b.facade < 2 ? b.color : b.color.map((q) => (b.facade === 2 ? 0.86 : 0.66) + q * (b.facade === 2 ? 0.14 : 0.32));
      const trimCol = tint.map((q) => Math.min(1, q * 0.85 + 0.16));
      const darkCol = isOld ? tint.map((q) => q * 0.55) : [0.32, 0.31, 0.3];
      // Duvar (yerel uçlar arası), pencereler köşeden yarım pencere aralığında başlar
      const wall = (gb, ax, az, bx, bz, nlx, nlz, ya, yb, u0) => {
        const [pax, paz] = L2W(ax, az), [pbx, pbz] = L2W(bx, bz), [nx, nz] = N2W(nlx, nlz);
        const Lw = Math.hypot(bx - ax, bz - az), u1 = u0 + Lw / uS;
        const cuts = [ya]; if (ya < y0 + 2.9 && yb > y0 + 3.3) cuts.push(y0 + 3); cuts.push(yb);
        for (let j = 1; j < cuts.length; j++) {
          const ya2 = cuts[j - 1], yb2 = cuts[j];
          const ao = ya2 <= y0 + 0.01 && !b.outer ? 0.55 : 1;
          const va = (ya2 - y0) / vS, vb = (yb2 - y0) / vS;
          const i0 = gb.v(pax, ya2, paz, nx, 0, nz, u0, va, tint[0] * ao, tint[1] * ao, tint[2] * ao);
          const i1 = gb.v(pbx, ya2, pbz, nx, 0, nz, u1, va, tint[0] * ao, tint[1] * ao, tint[2] * ao);
          const i2 = gb.v(pbx, yb2, pbz, nx, 0, nz, u1, vb, tint[0], tint[1], tint[2]);
          const i3 = gb.v(pax, yb2, paz, nx, 0, nz, u0, vb, tint[0], tint[1], tint[2]);
          gb.quad(i0, i1, i2, i3, nx, 0, nz);
        }
      };
      // Yönlendirilmiş kutu: merkez (yerel), u ekseni duvar boyunca, n ekseni dışarı
      const obox = (gb, lcx, cy, lcz, lux, luz, lnx, lnz, su, sy, sn, col) => {
        const [cx, cz] = L2W(lcx, lcz), [ux, uz] = N2W(lux, luz), [nx, nz] = N2W(lnx, lnz);
        const hu = su / 2, hy = sy / 2, hn = sn / 2;
        const P = (a, bb, k) => [cx + ux * a * hu + nx * k * hn, cy + bb * hy, cz + uz * a * hu + nz * k * hn];
        const F = [[[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], nx, 0, nz], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1], -nx, 0, -nz],
          [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1], ux, 0, uz], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1], -ux, 0, -uz],
          [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1], 0, 1, 0], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], 0, -1, 0]];
        for (const f of F) {
          const ids = f.slice(0, 4).map(([a, bb, k]) => { const p = P(a, bb, k); return gb.v(p[0], p[1], p[2], f[4], f[5], f[6], 0, 0, col[0], col[1], col[2]); });
          gb.quad(ids[0], ids[1], ids[2], ids[3], f[4], f[5], f[6]);
        }
      };
      // Dört duvar: [başlangıç, bitiş, normal]
      const walls = [
        [-W2, -D2, W2, -D2, 0, -1], [W2, -D2, W2, D2, 1, 0], [W2, D2, -W2, D2, 0, 1], [-W2, D2, -W2, -D2, -1, 0],
      ];
      const glassTop = isGlass && b.h > 95 ? b.h * 0.72 : b.h;
      for (const w of walls) wall(gbw, w[0], w[1], w[2], w[3], w[4], w[5], y0, y0 + glassTop, uOff);
      if (isGlass) {
        const k = 0.7, ht = y0 + glassTop;
        for (const w of walls) wall(gbw, w[0] * k, w[1] * k, w[2] * k, w[3] * k, w[4], w[5], ht, top, uOff);
        roofQuad(ch.roof, [[-W2, -D2], [W2, -D2], [W2, D2], [-W2, D2]].map(([a, bb]) => L2W(a, bb)), ht, [0.35, 0.36, 0.38]);
        if (b.h > 95) roofQuad(ch.roof, [[-W2, -D2], [W2, -D2], [W2, D2], [-W2, D2]].map(([a, bb]) => L2W(a * k, bb * k)), top, [0.3, 0.31, 0.33]);
        // metal taç
        const kk = b.h > 95 ? k : 1;
        for (const w of walls) {
          const mx = (w[0] + w[2]) / 2 * kk, mz = (w[1] + w[3]) / 2 * kk, Lw = Math.hypot(w[2] - w[0], w[3] - w[1]) * kk;
          obox(ch.trim, mx + w[4] * 0.15, top - 0.6, mz + w[5] * 0.15, -w[5], w[4], w[4], w[5], Lw + 0.3, 1.2, 0.3, [0.55, 0.58, 0.62]);
        }
        roofBoxes[ci].add(mats.pole, new THREE.CylinderGeometry(0.25, 0.4, 14, 6), mtx(b.x, top + 7, b.z));
        continue;
      }
      // Ön yüz bilgisi
      const fw = b.front ? walls[b.front < 0 ? 0 : 2] : null;
      const floors = Math.max(1, Math.round(b.h / fh));
      if (!b.outer) {
        // Kat silmeleri (eski evlerde her katta), apartmanlarda zemin kat bandı
        for (const w of walls) {
          const mx = (w[0] + w[2]) / 2, mz = (w[1] + w[3]) / 2, Lw = Math.hypot(w[2] - w[0], w[3] - w[1]);
          const ux = (w[2] - w[0]) / Lw, uz = (w[3] - w[1]) / Lw;
          if (isOld) { for (let f = 1; f < floors; f++) obox(ch.trim, mx + w[4] * 0.06, y0 + f * fh, mz + w[5] * 0.06, ux, uz, w[4], w[5], Lw + 0.12, 0.16, 0.14, darkCol); }
          else obox(ch.trim, mx + w[4] * 0.12, y0 + 3.05, mz + w[5] * 0.12, ux, uz, w[4], w[5], Lw + 0.24, 0.32, 0.24, trimCol);
        }
        // Dükkân tabelaları ve tenteler (zemin kat vitrinlerinin üstünde)
        if (fw) {
          const [sx0, sz0, ex0, ez0, nlx, nlz] = fw;
          const Lw = Math.hypot(ex0 - sx0, ez0 - sz0), ux = (ex0 - sx0) / Lw, uz = (ez0 - sz0) / Lw;
          const nShop = Math.max(1, Math.min(3, Math.floor(Lw / 7)));
          const [wnx, wnz] = N2W(nlx, nlz), rx = wnz, rz = -wnx; // dışarıdan bakana göre sağ
          for (let k = 0; k < nShop; k++) {
            if (brnd() < 0.12) continue;
            const idx = Math.floor(brnd() * SHOPS.count);
            const sw = Math.min(Lw / nShop - 1.0, 3.6 + brnd() * 1.4);
            const t = Lw * (k + 0.5) / nShop;
            const [cx, cz] = L2W(sx0 + ux * t + nlx * 0.09, sz0 + uz * t + nlz * 0.09);
            const yA = y0 + 2.4, yB = y0 + 2.9;
            const u0 = (idx % SHOPS.cols) / SHOPS.cols, u1 = u0 + 1 / SHOPS.cols;
            const rr = Math.floor(idx / SHOPS.cols), v1 = 1 - rr / SHOPS.rows, v0 = 1 - (rr + 1) / SHOPS.rows;
            const g = ch.sign, h = sw / 2;
            const a = g.v(cx - rx * h, yA, cz - rz * h, wnx, 0, wnz, u0, v0), b2 = g.v(cx + rx * h, yA, cz + rz * h, wnx, 0, wnz, u1, v0);
            const c2 = g.v(cx + rx * h, yB, cz + rz * h, wnx, 0, wnz, u1, v1), d2 = g.v(cx - rx * h, yB, cz - rz * h, wnx, 0, wnz, u0, v1);
            g.quad(a, b2, c2, d2, wnx, 0, wnz);
            if (brnd() < 0.55) obox(ch.trim, sx0 + ux * t + nlx * 0.55, y0 + 2.28, sz0 + uz * t + nlz * 0.55, ux, uz, nlx, nlz, sw + 0.3, 0.07, 1.0, AWN[Math.floor(brnd() * AWN.length)]);
          }
        }
        // Ön cephe: balkonlar veya cumba
        if (fw) {
          const [sx0, sz0, ex0, ez0, nlx, nlz] = fw;
          const Lw = Math.hypot(ex0 - sx0, ez0 - sz0), ux = (ex0 - sx0) / Lw, uz = (ez0 - sz0) / Lw;
          const nb = Math.floor(Lw / bay);
          const r = brnd();
          if (isOld || r < 0.3) {
            // Cumba: ortadaki pencere aralığında, birinci kattan yukarı taşan kapalı çıkma
            if (floors >= 2 && nb >= 1) {
              const k = Math.floor((nb - 1) / 2), dep = isOld ? 0.85 : 0.9, half = bay / 2;
              const cx = sx0 + ux * (half + k * bay), cz = sz0 + uz * (half + k * bay);
              const ax = cx - ux * half + nlx * dep, az = cz - uz * half + nlz * dep;
              const bx = cx + ux * half + nlx * dep, bz = cz + uz * half + nlz * dep;
              const ya = y0 + fh, yb = top - (isOld ? 0.25 : 0.05);
              wall(gbw, ax, az, bx, bz, nlx, nlz, ya, yb, uOff + k * bay / uS);
              wall(gbw, cx - ux * half, cz - uz * half, ax, az, -ux, -uz, ya, yb, uOff + 0.06);
              wall(gbw, bx, bz, cx + ux * half, cz + uz * half, ux, uz, ya, yb, uOff + 0.06);
              obox(ch.trim, cx + nlx * dep / 2, ya - 0.12, cz + nlz * dep / 2, ux, uz, nlx, nlz, bay + 0.1, 0.24, dep + 0.08, isOld ? darkCol : trimCol);
              obox(ch.trim, cx + nlx * dep / 2, yb + 0.08, cz + nlz * dep / 2, ux, uz, nlx, nlz, bay + 0.25, 0.16, dep + 0.2, isOld ? darkCol : trimCol);
            }
          } else if (r < 0.85 && floors >= 3) {
            // Balkonlar: sütunlar halinde üst üste
            const every = r < 0.6 ? 2 : 1, off = Math.floor(brnd() * 2);
            const solid = brnd() < 0.55;
            const pc = solid ? trimCol : [0.16, 0.17, 0.18];
            for (let k = off; k < nb; k += every) {
              const t = bay / 2 + k * bay;
              if (t + bay * 0.45 > Lw) break;
              const cx = sx0 + ux * t, cz = sz0 + uz * t;
              for (let f = 1; f < floors; f++) {
                const yb = y0 + f * fh;
                obox(ch.trim, cx + nlx * 0.55, yb + 0.06, cz + nlz * 0.55, ux, uz, nlx, nlz, bay * 0.86, 0.16, 1.1, trimCol);
                obox(ch.trim, cx + nlx * 1.07, yb + (solid ? 0.6 : 0.62), cz + nlz * 1.07, ux, uz, nlx, nlz, bay * 0.86, solid ? 0.95 : 0.06, 0.06, pc);
                if (!solid) for (const e of [-1, 1]) obox(ch.trim, cx + ux * e * bay * 0.42 + nlx * 0.56, yb + 0.6, cz + uz * e * bay * 0.42 + nlz * 0.56, ux, uz, nlx, nlz, 0.05, 1.0, 1.05, pc);
                else for (const e of [-1, 1]) obox(ch.trim, cx + ux * e * bay * 0.42 + nlx * 0.56, yb + 0.6, cz + uz * e * bay * 0.42 + nlz * 0.56, ux, uz, nlx, nlz, 0.08, 0.95, 1.05, pc);
              }
            }
          }
        }
      }
      // Çatı
      const P = [[-W2, -D2], [W2, -D2], [W2, D2], [-W2, D2]].map(([a, bb]) => L2W(a, bb));
      if (b.roof === 'pitched') hipRoof(ch.tile, b, top);
      else {
        const g = 0.36 + brnd() * 0.12;
        roofQuad(ch.roof, P, top, [g, g, g * 1.03]);
        // saçak/korniş
        for (const w of walls) {
          const mx = (w[0] + w[2]) / 2, mz = (w[1] + w[3]) / 2, Lw = Math.hypot(w[2] - w[0], w[3] - w[1]);
          obox(ch.trim, mx + w[4] * 0.18, top - 0.05, mz + w[5] * 0.18, (w[2] - w[0]) / Lw, (w[3] - w[1]) / Lw, w[4], w[5], Lw + 0.7, b.outer ? 0.5 : 0.7, 0.55, trimCol);
        }
        if (!b.outer) {
          const rb = roofBoxes[ci];
          const k = 1 + Math.floor(brnd() * 2);
          for (let q = 0; q < k; q++) {
            const lx = (brnd() - 0.5) * (b.w - 4), lz = (brnd() - 0.5) * (b.d - 4);
            const sx = 2 + brnd() * 2.5, sz = 2 + brnd() * 2.5, sy = 1.6 + brnd() * 1.6;
            const [wx, wz] = L2W(lx, lz);
            rb.add(mats.curb, new THREE.BoxGeometry(sx, sy, sz), mtx(wx, top + sy / 2, wz, b.ang));
          }
          // Güneş enerjisi paneli + su deposu (İstanbul çatılarının klasiği)
          if (brnd() < 0.55) {
            const lx = (brnd() - 0.5) * (b.w - 5), lz = (brnd() - 0.5) * (b.d - 5);
            const [wx, wz] = L2W(lx, lz);
            rb.add(mats.solar, panelGeo, mtx(wx, top + 0.9, wz, b.ang, 1, 1, 1, -0.65));
            rb.add(mats.paintWhite, tankGeo, mtx(wx - Math.sin(b.ang) * 0.0, top + 1.55, wz + Math.cos(b.ang) * 0.55, b.ang));
          }
          if (brnd() < 0.35) {
            const [wx, wz] = L2W((brnd() - 0.5) * (b.w - 3), (brnd() - 0.5) * (b.d - 3));
            rb.add(mats.paintWhite, dishGeo, mtx(wx, top + 0.9, wz, brnd() * 6, 1, 1, 1, -1.1));
          }
        }
      }
    }
    function roofQuad(gb, P, y, col) {
      const i = P.map(([x, z]) => gb.v(x, y, z, 0, 1, 0, 0, 0, ...col));
      gb.quad(i[0], i[1], i[2], i[3], 0, 1, 0);
    }
    function hipRoof(gb, b, top) {
      const c = Math.cos(b.ang), s = Math.sin(b.ang);
      const ov = 0.55;
      const W2 = b.w / 2 + ov, D2 = b.d / 2 + ov;
      const longX = b.w >= b.d;
      const rh = Math.min(b.w, b.d) * 0.3;
      const toW = (lx, lz, y) => [b.x + lx * c + lz * s, y, b.z - lx * s + lz * c];
      const ey = top - 0.15;
      const base = [toW(-W2, -D2, ey), toW(W2, -D2, ey), toW(W2, D2, ey), toW(-W2, D2, ey)];
      const r1 = longX ? toW(-W2 + D2, 0, top + rh) : toW(0, -D2 + W2, top + rh);
      const r2 = longX ? toW(W2 - D2, 0, top + rh) : toW(0, D2 - W2, top + rh);
      const face = (pts) => {
        const [a, bb, cc] = pts;
        const ux = bb[0] - a[0], uy = bb[1] - a[1], uz = bb[2] - a[2], wx = cc[0] - a[0], wy = cc[1] - a[1], wz = cc[2] - a[2];
        let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
        // eğim boyunca UV: kiremit sıraları yatay
        const tx = -nz, tz = nx, tl = Math.hypot(tx, tz) || 1;
        const idx = pts.map((p) => gb.v(p[0], p[1], p[2], nx, ny, nz, (p[0] * tx + p[2] * tz) / tl / 3.2, (p[1] - ey) / 1.6 / Math.max(0.3, Math.sqrt(1 - ny * ny))));
        if (idx.length === 3) gb.tri(idx[0], idx[1], idx[2], nx, ny, nz); else gb.quad(idx[0], idx[1], idx[2], idx[3], nx, ny, nz);
      };
      if (longX) { face([base[0], base[1], r2, r1]); face([base[2], base[3], r1, r2]); face([base[1], base[2], r2]); face([base[3], base[0], r1]); }
      else { face([base[1], base[2], r2, r1]); face([base[3], base[0], r1, r2]); face([base[0], base[1], r1]); face([base[2], base[3], r2]); }
      // saçak altı
      const ids = base.map((p) => gb.v(p[0], p[1] - 0.02, p[2], 0, -1, 0, 0, 0));
      gb.quad(ids[0], ids[1], ids[2], ids[3], 0, -1, 0);
    }
    const keyMat = { facA: mats.facA, facB: mats.facB, facC: mats.facC, facD: mats.facD, facOld: mats.facOld, glass: mats.glass, roof: mats.roof, tile: mats.tile, trim: mats.trim, sign: mats.sign };
    chunks.forEach((ch, ci) => {
      for (const k of KEYS) {
        if (ch[k].empty) continue;
        const mesh = new THREE.Mesh(compact(ch[k].build(k !== 'tile'), !!(keyMat[k].map || keyMat[k].normalMap || keyMat[k].emissiveMap)), keyMat[k]);
        mesh.castShadow = true; mesh.receiveShadow = true;
        root.add(mesh); lodAdd(mesh, ci, k === 'trim' ? 330 : k === 'sign' ? 300 : 1050);
      }
      for (const m of roofBoxes[ci].build(root, { cast: !low })) lodAdd(m, ci, 360);
    });
  }

  // ---------- AĞAÇLAR ----------
  {
    // Çınar/ıhlamur: dallı gövde + yaprak kümeleri (kenarı kesik yaprak dokulu kartlar, küresel normallerle yumuşak ışık)
    const nc = low ? 60 : hi ? 190 : phone ? 95 : 140, crownGeos = [0, 1].map((v) => makeCrown(mulberry32(77 + v), nc, v)), cypCrown = makeCrown(mulberry32(5), Math.round(nc * 1.7), 0, true);
    const limbs = [];
    const limb = (x0, y0, z0, x1, y1, z1, r0, r1) => { const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), g = new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), 7, 1, true); { const uv = g.attributes.uv, k = a.distanceTo(b) / 2.4; for (let q = 0; q < uv.count; q++) uv.setY(q, uv.getY(q) * k); } g.translate(0, a.distanceTo(b) / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())); g.translate(x0, y0, z0); limbs.push(g); };
    const forestLimbs = () => { limb(0, -0.1, 0, 0.02, 0.6, 0, 0.42, 0.26); limb(0.02, 0.55, 0, 0.10, 6.4, 0.06, 0.26, 0.19); limb(0.10, 6.3, 0.06, 0.02, 12.6, -0.05, 0.19, 0.05); limb(0.09, 5.6, 0.05, 1.7, 9.6, 0.7, 0.11, 0.04); limb(0.08, 6.4, 0.05, -1.6, 10.2, -0.8, 0.11, 0.04); limb(0.06, 7.2, 0.0, 0.7, 10.8, -1.7, 0.09, 0.03); limb(0.06, 7.0, 0.0, -0.6, 10.6, 1.7, 0.09, 0.03); return mergeGeometries(limbs.splice(0)); };
    const forestTrunk = forestLimbs();
    limb(0, -0.05, 0, 0.01, 0.4, 0, 0.36, 0.23); limb(0.01, 0.38, 0, 0.06, 2.6, 0.03, 0.23, 0.16); limb(0.06, 2.5, 0.03, 0, 5.6, 0, 0.16, 0.05); limb(0.05, 2.5, 0.02, 1.2, 4.7, 0.4, 0.12, 0.04); limb(0.05, 2.7, 0.02, -1.1, 4.8, -0.5, 0.12, 0.04); limb(0.05, 2.6, 0.02, 0.3, 4.6, -1.2, 0.1, 0.035); limb(0.05, 2.4, 0.02, -0.3, 4.5, 1.2, 0.1, 0.035);
    const trunkGeo = mergeGeometries(limbs);
    const cypTrunk = new THREE.CylinderGeometry(0.12, 0.2, 2, 7); cypTrunk.translate(0, 1, 0);
    const byChunk = Array.from({ length: CH * CH }, () => ({ d: [], c: [] }));
    const wood = new Map(); // orman: 133 m'lik hücreler, uzakta seyrek yapraklı sürüm
    for (const t of M.trees) {
      if (t.type === 3) { const k = Math.floor(t.x / 133) + ',' + Math.floor(t.z / 133); if (!wood.has(k)) wood.set(k, []); wood.get(k).push(t); continue; }
      const b = byChunk[chunkOf(t.x, t.z)];
      (t.type === 1 ? b.c : b.d).push(t);
    }
    const leafCol = new THREE.Color();
    world.treeMeshes = []; world.crownGeo = makeCrown(mulberry32(9), 40, 0);
    buildWood(wood, forestTrunk, nc);
    let ci = 0, bi = -1;
    for (const b of byChunk) {
      bi++;
      for (const [arr, geo] of [[b.d, trunkGeo], [b.c, cypTrunk]]) {
        if (!arr.length) continue;
        const tr = new THREE.InstancedMesh(geo, mats.trunk, arr.length);
        arr.forEach((t, i) => tr.setMatrixAt(i, mtx(t.x, 0, t.z, t.r, t.s, t.s, t.s)));
        tr.castShadow = !low; root.add(tr); lodAdd(tr, bi, 330);
      }
      if (b.d.length) {
        const cm = new THREE.InstancedMesh(crownGeos[ci++ % 2], mats.leaf, b.d.length);
        b.d.forEach((t, i) => {
          cm.setMatrixAt(i, mtx(t.x, 0, t.z, t.r, t.s, t.s * (0.9 + t.tint * 0.2), t.s));
          leafCol.setHSL(0.205 + t.tint * 0.075, 0.34 + t.tint * 0.14, 0.40 + ((t.tint * 7.3) % 1) * 0.13); cm.setColorAt(i, leafCol);
        });
        cm.castShadow = hi || (!low && !phone); cm.receiveShadow = true; root.add(cm); lodAdd(cm, bi, 430); world.treeMeshes.push(cm);
      }
      if (b.c.length) {
        const cm = new THREE.InstancedMesh(cypCrown, mats.leaf, b.c.length);
        b.c.forEach((t, i) => {
          cm.setMatrixAt(i, mtx(t.x, 0, t.z, t.r, t.s * 0.9, t.s, t.s * 0.9));
          leafCol.setHSL(0.3 + t.tint * 0.03, 0.32, 0.17 + t.tint * 0.05); cm.setColorAt(i, leafCol);
        });
        cm.castShadow = hi || (!low && !phone); root.add(cm); lodAdd(cm, bi, 430); world.treeMeshes.push(cm);
      }
    }
  }

  // Belgrad Ormanı ve Polonezköy: uzun ince gövdeler, yolun üstünde kapanan taç, sonbahar tonları, alt çalılar
  function buildWood(wood, trunkGeo, nc) {
    const near = [0, 1].map((v) => makeCrown(mulberry32(177 + v), Math.round(nc * 0.95), 2 + v)), farG = makeCrown(mulberry32(190), Math.round(nc * 0.3), 2, false, 1.7), farTrunk = new THREE.CylinderGeometry(0.12, 0.26, 9.5, 5, 1, true); farTrunk.translate(0, 4.7, 0);
    const c = new THREE.Color(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), ax = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4(), ps = new THREE.Vector3(), sc = new THREE.Vector3(), r3 = mulberry32(1521);
    const hue = (t) => { const k = (t.tint * 13.7) % 1; return t.tint < 0.42 ? c.setHSL(0.19 + k * 0.06, 0.36, 0.33 + k * 0.1) : t.tint < 0.68 ? c.setHSL(0.125 + k * 0.045, 0.62, 0.42 + k * 0.1) : t.tint < 0.9 ? c.setHSL(0.07 + k * 0.035, 0.68, 0.40 + k * 0.08) : c.setHSL(0.035 + k * 0.02, 0.62, 0.34 + k * 0.06); };
    let vi = 0; const bark = new THREE.Color();
    for (const [key, arr] of wood) {
      const [kx, kz] = key.split(',').map(Number), cx = (kx + 0.5) * 133, cz = (kz + 0.5) * 133, R = (phone ? 105 : 165) + 66;
      const A = new THREE.InstancedMesh(trunkGeo, mats.trunk, arr.length), B = new THREE.InstancedMesh(near[vi++ % 2], mats.leaf, arr.length), D = new THREE.InstancedMesh(farG, mats.leaf, arr.length), E = new THREE.InstancedMesh(farTrunk, mats.trunk, arr.length);
      arr.forEach((t, i) => {
        const a = Math.hypot(t.lx || 0, t.lz || 0); q0.setFromAxisAngle(ax.set((t.lz || 0) / (a || 1), 0, -(t.lx || 0) / (a || 1)), a); q1.setFromAxisAngle(up, t.r); q0.multiply(q1); const s = t.s * 0.98;
        m4.compose(ps.set(t.x, 0, t.z), q0, sc.set(s, s * (0.9 + t.tint * 0.25), s)); for (const o of [A, B, D, E]) o.setMatrixAt(i, m4);
        hue(t); B.setColorAt(i, c); D.setColorAt(i, c); bark.setScalar(0.62 + ((t.tint * 5.1) % 1) * 0.5); A.setColorAt(i, bark); E.setColorAt(i, bark);
      });
      A.castShadow = !low; B.castShadow = hi || (!low && !phone); B.receiveShadow = true; D.receiveShadow = true; root.add(A, B, D, E); world.treeMeshes.push(B, D);
      lodAt(A, cx, cz, R); lodAt(B, cx, cz, R); for (const o of [D, E]) { lodAt(o, cx, cz, phone ? 480 : 640); lod[lod.length - 1].min = R; }
      // alt çalılar ve eğreltiler
      const n = Math.round(arr.length * (low ? 0.25 : phone ? 0.5 : 0.9)), S = new THREE.InstancedMesh(world.crownGeo, mats.leaf, n); let k = 0;
      for (let t = 0; t < n * 4 && k < n; t++) { const x = kx * 133 + r3() * 133, z = kz * 133 + r3() * 133, ix = M.toCell(x), iz = M.toCell(z); if (!M.inForest(x, z) || !M.inGrid(ix, iz) || M.isWaterXZ(x, z)) continue; const rd = M.grid.roadDist[iz * M.N + ix]; if (rd < 1.6) continue; const s = 0.16 + r3() * 0.26; S.setMatrixAt(k, mtx(x, -s * 2.7, z, r3() * 6, s * 1.3, s, s * 1.3)); S.setColorAt(k++, r3() < 0.7 ? c.setHSL(0.2 + r3() * 0.08, 0.38, 0.26 + r3() * 0.12) : c.setHSL(0.09 + r3() * 0.05, 0.55, 0.34)); }
      S.count = k; S.receiveShadow = true; root.add(S); lodAt(S, cx, cz, (phone ? 70 : 115) + 66);
    }
    // düşen yapraklar: yalnız ormandayken, kameranın çevresinde
    const NF = low ? 0 : phone ? 40 : 90; if (!NF) return;
    const g = new THREE.PlaneGeometry(0.13, 0.08), fm = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), F = new THREE.InstancedMesh(g, fm, NF), st = Array.from({ length: NF }, () => ({ x: 0, y: -1, z: 0, a: Math.random() * 6, s: 0.7 + Math.random() * 0.8 }));
    F.frustumCulled = false; F.visible = false; for (let i = 0; i < NF; i++) F.setColorAt(i, c.setHSL(0.05 + Math.random() * 0.08, 0.62, 0.30 + Math.random() * 0.14)); root.add(F); world.fallLeaves = F;
    const e = new THREE.Euler();
    world.updaters.push((dt, t, f) => {
      F.visible = M.inForest(f.x, f.z); if (!F.visible) return; const dim = 1 - 0.85 * (world.nightAmt || 0); fm.color.setScalar(dim);
      st.forEach((p, i) => { if (p.y < 0.02 || Math.abs(p.x - f.x) > 34 || Math.abs(p.z - f.z) > 34) { p.x = f.x + (Math.random() - 0.5) * 64; p.z = f.z + (Math.random() - 0.5) * 64; p.y = p.y < 0.02 && p.y > -1 ? 9 + Math.random() * 3 : Math.random() * 11; } p.y -= dt * p.s; p.x += Math.sin(t * 1.3 + p.a) * dt * 0.8 + dt * 0.35; p.z += Math.cos(t * 1.1 + p.a * 2) * dt * 0.6;
        q0.setFromEuler(e.set(t * 1.9 * p.s + p.a, p.a, t * 1.3 + p.a)); F.setMatrixAt(i, m4.compose(ps.set(p.x, p.y, p.z), q0, sc.set(1, 1, 1))); }); F.instanceMatrix.needsUpdate = true;
    });
  }

  // ---------- SOKAK LAMBALARI + gece ışık havuzları ----------
  {
    const parts = [];
    const pole = new THREE.CylinderGeometry(0.09, 0.14, 7.5, 8); pole.translate(0, 3.75, 0); parts.push(pole.toNonIndexed());
    const arm = new THREE.BoxGeometry(0.1, 0.1, 1.9); arm.translate(0, 7.4, 0.9); parts.push(arm.toNonIndexed());
    const head = new THREE.BoxGeometry(0.42, 0.16, 0.75); head.translate(0, 7.35, 1.75); parts.push(head.toNonIndexed());
    const lampGeo = mergeGeometries(parts);
    const glowGeo = new THREE.BoxGeometry(0.34, 0.05, 0.62); glowGeo.translate(0, 7.25, 1.75);
    const poolTex = T.makeRadial('rgba(255,200,130,0.5)', 'rgba(255,170,90,0)');
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    const poolGeo = new THREE.PlaneGeometry(14, 14); poolGeo.rotateX(-Math.PI / 2);
    const byChunk = Array.from({ length: CH * CH }, () => []);
    for (const l of M.lamps) byChunk[chunkOf(l.x, l.z)].push(l);
    byChunk.forEach((arr, ci) => {
      if (!arr.length) return;
      const a = new THREE.InstancedMesh(lampGeo, mats.pole, arr.length);
      const g = new THREE.InstancedMesh(glowGeo, mats.glow, arr.length);
      const p = new THREE.InstancedMesh(poolGeo, poolMat, arr.length);
      arr.forEach((l, i) => {
        const m = mtx(l.x, 0, l.z, l.ang);
        a.setMatrixAt(i, m); g.setMatrixAt(i, m);
        p.setMatrixAt(i, mtx(l.x + Math.sin(l.ang) * 1.75, 0.06, l.z + Math.cos(l.ang) * 1.75));
      });
      a.castShadow = hi;
      root.add(a); root.add(g); void p; lodAdd(a, ci, 330); lodAdd(g, ci, 700);
    });
  }

  world.glow = createLampGlow(root);
  world.cityGlow = createCityGlow(scene);

  // ---------- ISLAK YOL IŞIK ŞERİTLERİ (yağmurda lamba yansımaları kameraya doğru uzar) ----------
  {
    const c = document.createElement('canvas'); c.width = 32; c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,190,120,0)'); gr.addColorStop(0.15, 'rgba(255,190,120,0.9)'); gr.addColorStop(1, 'rgba(255,190,120,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 128);
    const gx = g.createLinearGradient(0, 0, 32, 0); gx.addColorStop(0, 'rgba(0,0,0,1)'); gx.addColorStop(0.5, 'rgba(0,0,0,0)'); gx.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = gx; g.fillRect(0, 0, 32, 128);
    const tex = new THREE.CanvasTexture(c);
    const NS = 40;
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, 0.5);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10, toneMapped: true });
    const im = new THREE.InstancedMesh(geo, mat, NS);
    im.frustumCulled = false; im.visible = false; im.renderOrder = 3;
    root.add(im);
    const heads = M.lamps.map((l) => [l.x + Math.sin(l.ang) * 1.75, l.z + Math.cos(l.ang) * 1.75]);
    const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const near = [];
    world.updaters.push((dt, t, focus) => {
      const on = isWet(world.weather) && !wetU.reflOn.value && (world.timeMode !== 'day') && world.camera;
      im.visible = !!on;
      if (!on) return;
      const cam = world.camera.position;
      near.length = 0;
      for (const h of heads) { const dx = h[0] - cam.x, dz = h[1] - cam.z, d2 = dx * dx + dz * dz; if (d2 < 160 * 160 && d2 > 16) near.push([d2, h]); }
      near.sort((a, b) => a[0] - b[0]);
      const n = Math.min(NS, near.length);
      for (let i = 0; i < n; i++) {
        const h = near[i][1], dx = cam.x - h[0], dz = cam.z - h[1], d = Math.sqrt(near[i][0]);
        q.setFromAxisAngle(up, Math.atan2(dx, dz));
        sc.set(1.4, 1, Math.min(26, d * 0.55));
        ps.set(h[0], 0.07, h[1]);
        mm.compose(ps, q, sc); im.setMatrixAt(i, mm);
      }
      im.count = n; im.instanceMatrix.needsUpdate = true;
      mat.opacity = 0.5 + (world.nightAmt || 0) * 0.45;
    });
  }

  // ---------- TABELALAR ----------
  {
    const bt = new Batch();
    for (const s of M.signs) {
      const tex = T.makeSign(s.lines);
      const sx = Math.sin(s.ang), sz = Math.cos(s.ang), px = sz, pz = -sx; // pano ekseni
      for (const sd of [-1, 1]) bt.add(mats.pole, new THREE.CylinderGeometry(0.16, 0.2, 7.6, 8), mtx(s.x + px * sd * s.half, 3.8, s.z + pz * sd * s.half));
      bt.add(mats.pole, new THREE.BoxGeometry(s.half * 2 + 0.6, 0.35, 0.35), mtx(s.x, 7.3, s.z, s.ang));
      const board = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.8), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.05 }));
      board.position.set(s.x + sx * 0.25, 6.2, s.z + sz * 0.25); board.rotation.y = s.ang;
      root.add(board);
      const back = new THREE.Mesh(new THREE.BoxGeometry(7.3, 2.9, 0.15), mats.pole);
      back.position.set(s.x + sx * 0.12, 6.2, s.z + sz * 0.12); back.rotation.y = s.ang; root.add(back);
      world.signBoards = (world.signBoards || []).concat(board);
    }
    bt.build(root);
  }

  // ---------- KÖPRÜLER ----------
  function buildBridge(b) {
    const bt = new Batch();
    const z = b.z;
    const x0 = M.shoreW(z) - 4, x1 = M.shoreE(z) + 4, L = x1 - x0, xm = (x0 + x1) / 2;
    // Tabliye (kutu kiriş)
    bt.add(mats.steel, new THREE.BoxGeometry(L, 2.2, 23), mtx(xm, -1.1, z));
    bt.add(mats.concrete, new THREE.BoxGeometry(L, 0.9, 0.45), mtx(xm, 0.45, z - 8.7));
    bt.add(mats.concrete, new THREE.BoxGeometry(L, 0.9, 0.45), mtx(xm, 0.45, z + 8.7));
    bt.add(mats.steel, new THREE.BoxGeometry(L, 0.08, 0.08), mtx(xm, 1.15, z - 8.7));
    bt.add(mats.steel, new THREE.BoxGeometry(L, 0.08, 0.08), mtx(xm, 1.15, z + 8.7));
    // Yaya yolu kenarları (kablo düzlemi)
    bt.add(mats.concrete, new THREE.BoxGeometry(L, 0.3, 2.2), mtx(xm, 0.1, z - 10.2));
    bt.add(mats.concrete, new THREE.BoxGeometry(L, 0.3, 2.2), mtx(xm, 0.1, z + 10.2));
    // Kuleler
    const H = b.stay ? 112 : 78, tx = [M.shoreW(z) + 14, M.shoreE(z) - 14];
    for (const x of tx) {
      if (b.stay) { buildStayTower(bt, mats, x, z, H, x < xm ? 1 : -1, tx[1] - tx[0], low); continue; }
      for (const dz of [-11, 11]) {
        const leg = new THREE.CylinderGeometry(1.6, 2.4, H - M.WATER_Y, 4); leg.rotateY(Math.PI / 4);
        bt.add(mats.steel, leg, mtx(x, (H + M.WATER_Y) / 2, z + dz));
      }
      for (const y of [22, 48, H - 2]) bt.add(mats.steel, new THREE.BoxGeometry(2.6, 2.4, 22), mtx(x, y, z));
      bt.add(mats.concrete, new THREE.CylinderGeometry(4, 5, 3, 8), mtx(x, M.WATER_Y + 1, z - 11));
      bt.add(mats.concrete, new THREE.CylinderGeometry(4, 5, 3, 8), mtx(x, M.WATER_Y + 1, z + 11));
    }
    // Ana kablolar
    const yTop = b.stay ? H - 3 : H - 0.5, ySag = b.stay ? 2.2 : 9;
    // üçüncü köprüde ana kablo kuleden tabliye kenarına doğru açılır
    const planeZ = (x, dz) => (b.stay ? Math.sign(dz) * lerp(10.6, stayZ(H - 3, H), Math.pow(clamp(cableY(x) / yTop, 0, 1), 0.8)) : dz);
    const half = (tx[1] - tx[0]) / 2, xmid = (tx[0] + tx[1]) / 2;
    const cableY = (x) => {
      if (x >= tx[0] && x <= tx[1]) { const u = (x - xmid) / half; return ySag + (yTop - ySag) * u * u; }
      // yan açıklık: kuleden ankraja doğru hafif sarkık
      const anc = x < tx[0] ? x0 - 24 : x1 + 24, tw = x < tx[0] ? tx[0] : tx[1];
      const t = (x - tw) / (anc - tw);
      return lerp(yTop, 2.5, t) - Math.sin(t * Math.PI) * 6;
    };
    const ax0 = M.sahilW(z) - 24, ax1 = M.sahilE(z) + 24;
    const leds = [];
    for (const dz of [-11, 11]) {
      const pts = [];
      for (let x = ax0; x <= ax1; x += 3) pts.push(new THREE.Vector3(x, cableY(x), z + planeZ(x, dz)));
      const curve = new THREE.CatmullRomCurve3(pts);
      bt.add(b.stay ? mats.stay : mats.cable, new THREE.TubeGeometry(curve, pts.length * 2, b.stay ? 0.36 : 0.5, b.stay ? 8 : 6, false));
      for (let x = tx[0] + 3; x < tx[1] - 1; x += 3) leds.push([x, cableY(x) + 0.55, z + planeZ(x, dz)]);
      for (let x = ax0 + 6; x < tx[0] - 2; x += 4) leds.push([x, cableY(x) + 0.55, z + planeZ(x, dz)]);
      for (let x = tx[1] + 3; x < ax1 - 4; x += 4) leds.push([x, cableY(x) + 0.55, z + planeZ(x, dz)]);
    }
    // Ankraj blokları
    for (const a of M.landmarks.anchors.filter((q) => q.bridgeZ === z)) bt.add(mats.concrete, new THREE.BoxGeometry(6.4, 5, 5.2), mtx(a.x, 2.5, a.z));
    bt.build(root);
    // Askı halatları (instanced)
    const hangGeo = new THREE.CylinderGeometry(0.07, 0.07, 1, 4); hangGeo.translate(0, 0.5, 0);
    const hs = [];
    for (let x = tx[0] + 5; x < tx[1] - 3; x += 5) { if (b.stay && Math.abs(x - xmid) > half * 0.42) continue; for (const dz of [-11, 11]) hs.push(mtx(x, 0.3, z + (b.stay ? Math.sign(dz) * 10.6 : dz), 0, 1, Math.max(0.3, cableY(x) - 0.3), 1)); }
    const hm = new THREE.InstancedMesh(hangGeo, b.stay ? mats.stay : mats.cable, hs.length);
    hs.forEach((m, i) => hm.setMatrixAt(i, m)); root.add(hm);
    // Gece LED ışıkları (renk dalgası)
    const ledM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 6, 4), mats.led, leds.length);
    leds.forEach((p, i) => { ledM.setMatrixAt(i, mtx(p[0], p[1], p[2])); ledM.setColorAt(i, new THREE.Color(1, 1, 1)); });
    ledM.visible = false; ledM.dispose();
    const lp = leds.filter((_, i) => !low || i % 2 === 0).map((q) => [q[0], q[1], q[2], q[0] * 0.006]);
    for (const x of tx) for (const dz of [-11, 11]) for (let y = 3; y < H; y += low ? 3.4 : 1.9) lp.push(b.stay ? [x, y, z + Math.sign(dz) * (stayZ(y, H) + 3.6 - y * 0.014), y * 0.012 + 0.3] : [x + (x < xmid ? -1.7 : 1.7), y, z + dz, y * 0.012 + 0.3]);
    for (let x = x0 + 4; x < x1 - 4; x += low ? 5 : 2.6) for (const dz of [-11.7, 11.7]) lp.push([x, -0.6, z + dz, x * 0.006 + 0.5]);
    const ledP = createLedPoints(root, lp); world.ledMeshes.push(ledP); world.updaters.push((dt, t) => { ledP.userData.U.t.value = t; ledP.userData.U.vh.value = world.viewH || 700; });
    const col = new THREE.Color();
    world.updaters.push((dt, t) => {
      if (!ledM.visible) return;
      for (let i = 0; i < leds.length; i++) {
        col.setHSL((leds[i][0] * 0.004 + t * 0.06) % 1, 0.9, 0.6);
        ledM.setColorAt(i, col);
      }
      ledM.instanceColor.needsUpdate = true;
    });
    // Kule tepelerinde bayraklar
    if (!b.stay) for (const x of tx) addFlag(x, H + 1, z, 7, 4.6, 0);
  }

  // ---------- BAYRAK ----------
  const flagTex = T.makeFlag();
  const flagMat = new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.7, emissive: 0xffffff, emissiveMap: flagTex, emissiveIntensity: 0 });
  function addFlag(x, y, z, w, h, rot, poleH = 9) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * w / 7, 0.16 * w / 7, poleH, 8), mats.pole);
    pole.position.set(x, y + poleH / 2, z); root.add(pole);
    const geo = new THREE.PlaneGeometry(w, h, 12, 4); geo.translate(w / 2, 0, 0);
    const base = geo.attributes.position.array.slice();
    const flag = new THREE.Mesh(geo, flagMat);
    flag.position.set(x, y + poleH - h / 2 - 0.2, z); flag.rotation.y = rot;
    root.add(flag);
    world.updaters.push((dt, t) => {
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const bx = base[i * 3], by = base[i * 3 + 1];
        const k = bx / w;
        // lodosta bayrak sertçe dalgalanır ve daha az sarkar
        const g = world.wind && world.wind.g ? world.wind.g : 0;
        p.setZ(i, Math.sin(bx * 0.9 - t * (5.5 + g * 5) + by * 0.3) * k * w * (0.06 + g * 0.05));
        p.setY(i, by - k * k * h * 0.06 * (1 - g * 0.6));
      }
      p.needsUpdate = true; geo.computeVertexNormals();
    });
  }

  for (const b of M.BRIDGES) buildBridge(b);

  // ---------- CAMİ ----------
  function buildMosque(lm, opts) {
    const g = new THREE.Group(); g.position.set(lm.x, 0, lm.z);
    const bt = new Batch(), wb = new Batch();
    const s = opts.small ? 0.85 : 1;
    const hz = 12 * s, cz = -22 * s;
    const HW = 18 * s, HH = 16 * s;
    // Ana gövde
    bt.add(mats.stone, new THREE.BoxGeometry(HW * 2, HH, HW * 2), mtx(0, HH / 2, hz));
    // Pencere sıraları (koyu kemerli)
    for (const side of [0, 1, 2, 3]) {
      const ang = side * Math.PI / 2;
      for (let row = 0; row < 2; row++) for (let k = -3; k <= 3; k++) {
        const lx = k * 4.4 * s, ly = (4 + row * 6) * s;
        const px = Math.sin(ang) * (HW + 0.05) + Math.cos(ang) * lx, pz = Math.cos(ang) * (HW + 0.05) - Math.sin(ang) * lx;
        wb.add(mats.win, new THREE.BoxGeometry(1.5 * s, 2.6 * s, 0.12), mtx(px, ly, hz + pz, ang));
        wb.add(mats.win, new THREE.CylinderGeometry(0.75 * s, 0.75 * s, 0.12, 10, 1, false, 0, Math.PI), mtx(px, ly + 1.3 * s, hz + pz, ang, 1, 1, 1, Math.PI / 2));
      }
    }
    // Kasnak + ana kubbe
    const dr = 11 * s;
    bt.add(mats.stone, new THREE.CylinderGeometry(dr, dr + 0.5, 4.5 * s, 28), mtx(0, HH + 2.2 * s, hz));
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * Math.PI * 2;
      wb.add(mats.win, new THREE.BoxGeometry(1.1 * s, 2.3 * s, 0.12), mtx(Math.sin(a) * (dr + 0.15), HH + 2.3 * s, hz + Math.cos(a) * (dr + 0.15), a));
    }
    const domeR = 11.6 * s, domeY = HH + 4.4 * s;
    bt.add(mats.lead, new THREE.SphereGeometry(domeR, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), mtx(0, domeY, hz));
    bt.add(mats.gold, new THREE.CylinderGeometry(0.15, 0.3, 3.2, 8), mtx(0, domeY + domeR + 1.4, hz));
    bt.add(mats.gold, new THREE.SphereGeometry(0.5, 10, 8), mtx(0, domeY + domeR + 0.6, hz));
    bt.add(mats.gold, new THREE.TorusGeometry(0.7, 0.13, 6, 14, Math.PI * 1.4), mtx(0, domeY + domeR + 3.4, hz, 0, 1, 1, 1, 0, Math.PI * 0.8));
    // Yarım kubbeler
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      const ox = Math.sin(a) * 10.5 * s, oz = Math.cos(a) * 10.5 * s;
      bt.add(mats.lead, new THREE.SphereGeometry(8.6 * s, 24, 10, 0, Math.PI, 0, Math.PI / 2), mtx(ox, HH, hz + oz, a + Math.PI / 2));
      // köşe kubbecikleri
      const b2 = a + Math.PI / 4, cx = Math.sin(b2) * 15.5 * s, cz2 = Math.cos(b2) * 15.5 * s;
      bt.add(mats.stone, new THREE.CylinderGeometry(2.6 * s, 2.8 * s, 3.2 * s, 12), mtx(cx, HH + 1.6 * s, hz + cz2));
      bt.add(mats.lead, new THREE.SphereGeometry(2.8 * s, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), mtx(cx, HH + 3.2 * s, hz + cz2));
    }
    // Avlu: revak duvarları + kubbecikler + şadırvan
    const CW = 16 * s, CD = 12 * s;
    const walls = [[0, -CD, CW * 2, 3.5 * s], [0, CD, CW * 2, 3.5 * s], [-CW, 0, 3.5 * s, CD * 2], [CW, 0, 3.5 * s, CD * 2]];
    for (const [wx, wz, sx, sz] of walls) bt.add(mats.stone, new THREE.BoxGeometry(sx, 7 * s, sz), mtx(wx, 3.5 * s, cz + wz));
    for (let x = -CW; x <= CW + 0.1; x += 4.5 * s) for (const zz of [-CD, CD]) bt.add(mats.lead, new THREE.SphereGeometry(1.9 * s, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), mtx(x, 7 * s, cz + zz));
    for (let zz = -CD + 4.5 * s; zz < CD - 0.1; zz += 4.5 * s) for (const xx of [-CW, CW]) bt.add(mats.lead, new THREE.SphereGeometry(1.9 * s, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), mtx(xx, 7 * s, cz + zz));
    bt.add(mats.stone, new THREE.CylinderGeometry(2.4 * s, 2.4 * s, 3 * s, 8), mtx(0, 1.5 * s, cz));
    bt.add(mats.lead, new THREE.SphereGeometry(2.7 * s, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mtx(0, 3 * s, cz));
    // Minareler
    const MH = (opts.small ? 50 : 60);
    const mins = opts.minarets === 2 ? [[-HW - 0.5, hz - HW - 0.5], [HW + 0.5, hz - HW - 0.5]] : [[-HW - 0.5, hz - HW - 0.5], [HW + 0.5, hz - HW - 0.5], [-HW - 0.5, hz + HW + 0.5], [HW + 0.5, hz + HW + 0.5]];
    if (opts.minarets >= 6) mins.push([-CW - 0.5, cz - CD - 0.5], [CW + 0.5, cz - CD - 0.5]);
    for (const [mx, mz] of mins) {
      bt.add(mats.stone, new THREE.BoxGeometry(3.4, 7, 3.4), mtx(mx, 3.5, mz));
      bt.add(mats.whiteStone, new THREE.CylinderGeometry(1.15, 1.35, MH - 7, 16), mtx(mx, 7 + (MH - 7) / 2, mz));
      for (const f of [0.55, 0.72, 0.86]) {
        bt.add(mats.whiteStone, new THREE.CylinderGeometry(2.0, 1.4, 0.9, 16), mtx(mx, MH * f, mz));
        wb.add(mats.win, new THREE.TorusGeometry(2.0, 0.08, 4, 20), mtx(mx, MH * f + 1.0, mz, 0, 1, 1, 1, Math.PI / 2));
      }
      bt.add(mats.lead, new THREE.ConeGeometry(1.35, 9.5, 16), mtx(mx, MH + 4.75, mz));
      bt.add(mats.gold, new THREE.CylinderGeometry(0.08, 0.15, 2.2, 6), mtx(mx, MH + 10.2, mz));
    }
    bt.build(g); wb.build(g, { cast: false });
    root.add(g);
    return g;
  }
  if (M.landmarks.mosqueEU) buildMosque(M.landmarks.mosqueEU, { minarets: 6 });
  if (M.landmarks.mosqueAS) buildMosque(M.landmarks.mosqueAS, { minarets: 4, small: true });

  // ---------- AYASOFYA ----------
  // Ölçekli (~%80): sığ ana kubbe ve 40 pencereli kasnak, doğu-batı yarım kubbeleri, köşe eksedraları,
  // kuzey-güney payandaları ve pencereli kemer duvarları, doğuda apsis, batıda narteks, dört minare (güneydoğudaki tuğla).
  if (M.landmarks.ayasofya) {
    const lm = M.landmarks.ayasofya;
    const g = new THREE.Group(); g.position.set(lm.x, 0, lm.z);
    const bt = new Batch(), wb = new Batch();
    const O = mats.ochre, L = mats.lead, ST = mats.stone;
    bt.add(ST, new THREE.BoxGeometry(62, 0.5, 54), mtx(0, 0.25, 0));
    bt.add(O, new THREE.BoxGeometry(46, 16, 44), mtx(0, 8, 0)); // yan nefler ve galeriler
    bt.add(O, new THREE.BoxGeometry(6.5, 13, 42), mtx(-26.2, 6.5, 0)); // iç narteks
    bt.add(O, new THREE.BoxGeometry(3.5, 9, 38), mtx(-31, 4.5, 0)); // dış narteks
    bt.add(L, new THREE.BoxGeometry(7, 0.5, 42.6), mtx(-26.2, 13.2, 0));
    // apsis (doğu)
    bt.add(O, new THREE.CylinderGeometry(7, 7, 15, 20, 1, false, 0, Math.PI), mtx(23, 7.5, 0));
    bt.add(L, new THREE.SphereGeometry(7.1, 18, 8, 0, Math.PI, 0, Math.PI / 2), mtx(23, 15, 0, 0, 1, 0.75, 1));
    // orta kule bloğu (kubbe ayakları + kuzey/güney kemer duvarları)
    bt.add(O, new THREE.BoxGeometry(26, 8.5, 27), mtx(0, 20, 0));
    for (const sd of [-1, 1]) {
      for (let row = 0; row < 2; row++) for (let k = -3; k <= 3; k++) {
        wb.add(mats.win, new THREE.BoxGeometry(1.5, 2.4, 0.12), mtx(k * 2.9, 18.2 + row * 3.2, sd * 13.56));
      }
      // yan cephe pencereleri (alt kat ve galeri)
      for (let row = 0; row < 2; row++) for (let k = -4; k <= 4; k++) {
        if (k === 0) continue;
        wb.add(mats.win, new THREE.BoxGeometry(1.4, 2.6, 0.12), mtx(k * 4.6, 4.2 + row * 6.2, sd * 22.06));
        wb.add(mats.win, new THREE.CylinderGeometry(0.7, 0.7, 0.12, 10, 1, false, 0, Math.PI), mtx(k * 4.6, 5.5 + row * 6.2, sd * 22.06, 0, 1, 1, 1, Math.PI / 2));
      }
      // payandalar: üstü eğimli dev kütleler
      for (const bx of [-17, -6.5, 6.5, 17]) {
        const bg = new THREE.BoxGeometry(4.6, 21, 4.4);
        const bp = bg.attributes.position;
        for (let i = 0; i < bp.count; i++) if (bp.getY(i) > 0 && bp.getZ(i) > 0) bp.setY(i, bp.getY(i) - 5.5); // dış üst kenar aşağı
        bg.computeVertexNormals();
        bt.add(O, bg, mtx(bx, 10.5, sd * 24.1, sd > 0 ? 0 : Math.PI));
      }
    }
    // batı cephesi pencereleri
    for (let k = -3; k <= 3; k++) wb.add(mats.win, new THREE.BoxGeometry(0.12, 2.6, 1.5), mtx(-32.8, 4.5, k * 4.8));
    // yarım kubbeler (doğu-batı) ve köşe eksedraları
    for (const sx of [-1, 1]) {
      bt.add(O, new THREE.CylinderGeometry(11.2, 11.2, 4.5, 24, 1, false, sx > 0 ? 0 : Math.PI, Math.PI), mtx(sx * 9.5, 18.2, 0));
      bt.add(L, new THREE.SphereGeometry(11.3, 24, 10, 0, Math.PI, 0, Math.PI / 2), mtx(sx * 9.5, 20.4, 0, sx > 0 ? Math.PI / 2 : -Math.PI / 2, 1, 0.68, 1));
      for (const sz of [-1, 1]) {
        bt.add(O, new THREE.CylinderGeometry(4.8, 4.8, 3, 14), mtx(sx * 16.5, 17.5, sz * 7.5));
        bt.add(L, new THREE.SphereGeometry(4.9, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), mtx(sx * 16.5, 19, sz * 7.5, 0, 1, 0.6, 1));
      }
    }
    // ana kubbe: kasnak (40 pencere ve aralarında kaburgalar) + sığ kubbe
    const DR = 11.2, DY = 24.2;
    bt.add(O, new THREE.CylinderGeometry(DR, DR + 0.4, 2.6, 40), mtx(0, DY + 1.3, 0));
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2;
      wb.add(mats.win, new THREE.BoxGeometry(0.75, 1.5, 0.12), mtx(Math.sin(a) * (DR + 0.08), DY + 1.25, Math.cos(a) * (DR + 0.08), a));
      const a2 = a + Math.PI / 40;
      bt.add(O, new THREE.BoxGeometry(0.5, 2.4, 0.9), mtx(Math.sin(a2) * (DR + 0.45), DY + 1.2, Math.cos(a2) * (DR + 0.45), a2));
    }
    bt.add(L, new THREE.SphereGeometry(DR + 0.35, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2), mtx(0, DY + 2.6, 0, 0, 1, 0.58, 1));
    const top = DY + 2.6 + (DR + 0.35) * 0.58;
    bt.add(mats.gold, new THREE.CylinderGeometry(0.12, 0.25, 2.6, 8), mtx(0, top + 1.1, 0));
    bt.add(mats.gold, new THREE.SphereGeometry(0.4, 10, 8), mtx(0, top + 0.5, 0));
    bt.add(mats.gold, new THREE.TorusGeometry(0.6, 0.11, 6, 14, Math.PI * 1.4), mtx(0, top + 2.8, 0, 0, 1, 1, 1, 0, Math.PI * 0.8));
    // minareler: batıdaki ikisi eş, kuzeydoğudaki beyaz ve ince, güneydoğudaki tuğla
    const mins = [[-29.5, -21.5, ST, 42, 2], [-29.5, 21.5, ST, 42, 2], [26.5, -21.5, mats.whiteStone, 38, 1], [26.5, 21.5, mats.brick, 36, 1]];
    for (const [mx, mz, mm, MH, nb] of mins) {
      bt.add(ST, new THREE.BoxGeometry(3, 6, 3), mtx(mx, 3, mz));
      bt.add(mm, new THREE.CylinderGeometry(0.95, 1.15, MH - 6, 14), mtx(mx, 6 + (MH - 6) / 2, mz));
      for (let b = 0; b < nb; b++) {
        const fy = MH * (nb === 2 ? [0.62, 0.8][b] : 0.74);
        bt.add(mm, new THREE.CylinderGeometry(1.75, 1.2, 0.8, 14), mtx(mx, fy, mz));
        wb.add(mats.win, new THREE.TorusGeometry(1.75, 0.07, 4, 18), mtx(mx, fy + 0.9, mz, 0, 1, 1, 1, Math.PI / 2));
      }
      bt.add(L, new THREE.ConeGeometry(1.15, 8, 14), mtx(mx, MH + 4, mz));
      bt.add(mats.gold, new THREE.CylinderGeometry(0.07, 0.13, 1.8, 6), mtx(mx, MH + 8.8, mz));
    }
    bt.build(g); wb.build(g, { cast: false });
    root.add(g);
  }

  // ---------- GALATA KULESİ ----------
  if (M.landmarks.tower) {
    const lm = M.landmarks.tower;
    const g = new THREE.Group(); g.position.set(lm.x, 0, lm.z);
    const bt = new Batch(), wb = new Batch();
    const stoneTower = mats.stone.clone(); stoneTower.map = stoneT.map.clone(); stoneTower.map.repeat.set(6, 6); stoneTower.map.needsUpdate = true;
    stoneTower.normalMap = stoneT.normalMap.clone(); stoneTower.normalMap.repeat.set(6, 6); stoneTower.normalMap.needsUpdate = true;
    world.towerMat = stoneTower;
    bt.add(stoneTower, new THREE.CylinderGeometry(8.4, 9.2, 42, 32), mtx(0, 21, 0));
    for (let row = 0; row < 7; row++) for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + row * 0.5;
      wb.add(mats.win, new THREE.BoxGeometry(0.9, 1.7, 0.2), mtx(Math.sin(a) * 8.75, 6 + row * 5, Math.cos(a) * 8.75, a));
    }
    bt.add(mats.whiteStone, new THREE.CylinderGeometry(9.8, 9.0, 1.0, 32), mtx(0, 42.5, 0));
    bt.add(stoneTower, new THREE.CylinderGeometry(8.0, 8.2, 6.2, 32), mtx(0, 46.1, 0));
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      wb.add(mats.win, new THREE.BoxGeometry(1.6, 3.6, 0.2), mtx(Math.sin(a) * 8.05, 46.3, Math.cos(a) * 8.05, a));
    }
    // korkuluk
    for (let k = 0; k < 40; k++) { const a = (k / 40) * Math.PI * 2; bt.add(mats.pole, new THREE.BoxGeometry(0.08, 1.1, 0.08), mtx(Math.sin(a) * 9.6, 43.5, Math.cos(a) * 9.6)); }
    bt.add(mats.pole, new THREE.TorusGeometry(9.6, 0.06, 4, 48), mtx(0, 44.05, 0, 0, 1, 1, 1, Math.PI / 2));
    bt.add(mats.lead, new THREE.ConeGeometry(9.0, 15, 32), mtx(0, 49.2 + 7.5, 0));
    bt.add(mats.gold, new THREE.CylinderGeometry(0.1, 0.2, 3, 6), mtx(0, 65.5, 0));
    // Meydan
    bt.add(pave.map ? mats.coping : mats.curb, new THREE.CylinderGeometry(12.5, 12.5, 0.2, 32), mtx(0, 0.1, 0));
    bt.build(g); wb.build(g, { cast: false });
    root.add(g);
  }

  // ---------- KIZ KULESİ ----------
  if (M.landmarks.kizKulesi) {
    const lm = M.landmarks.kizKulesi;
    const g = new THREE.Group(); g.position.set(lm.x, 0, lm.z);
    const bt = new Batch(), wb = new Batch();
    const rock = new THREE.DodecahedronGeometry(15, 1);
    const pos = rock.attributes.position;
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); const k = 0.85 + valueNoise(pos.getX(i) * 0.2, pos.getZ(i) * 0.2) * 0.3; pos.setXYZ(i, pos.getX(i) * k, Math.min(y, 2) * 0.55, pos.getZ(i) * k * 0.8); }
    rock.computeVertexNormals();
    bt.add(mats.rock, rock, mtx(0, M.WATER_Y + 4.5, 0));
    bt.add(mats.whiteStone, new THREE.BoxGeometry(22, 1.6, 12), mtx(0, -0.5, 0));
    bt.add(mats.whiteStone, new THREE.BoxGeometry(16, 6, 8), mtx(-2, 3, 0));
    bt.add(mats.lead, new THREE.BoxGeometry(16.6, 0.5, 8.6), mtx(-2, 6.2, 0));
    for (let k = -3; k <= 3; k++) for (const sd of [-1, 1]) wb.add(mats.win, new THREE.BoxGeometry(1, 1.8, 0.15), mtx(-2 + k * 2.1, 3.4, sd * 4.05));
    bt.add(mats.whiteStone, new THREE.BoxGeometry(6.4, 14, 6.4), mtx(6, 7, 0));
    bt.add(mats.whiteStone, new THREE.CylinderGeometry(3.0, 3.2, 5.5, 8), mtx(6, 16.7, 0));
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; wb.add(mats.win, new THREE.BoxGeometry(0.9, 2.4, 0.15), mtx(6 + Math.sin(a) * 3.05, 16.9, Math.cos(a) * 3.05, a)); }
    bt.add(mats.lead, new THREE.ConeGeometry(3.6, 7, 8), mtx(6, 23, 0));
    bt.add(mats.gold, new THREE.CylinderGeometry(0.08, 0.15, 2.4, 6), mtx(6, 27.5, 0));
    bt.build(g); wb.build(g, { cast: false });
    root.add(g);
    addFlag(lm.x - 9, 0, lm.z, 4, 2.6, 0, 8);
  }

  // ---------- ORTAKÖY CAMİİ (su üstü platform) ----------
  if (M.landmarks.ortakoy) {
    const lm = M.landmarks.ortakoy;
    const g = new THREE.Group(); g.position.set(lm.x, 0, lm.z);
    const bt = new Batch(), wb = new Batch();
    bt.add(mats.quay, new THREE.BoxGeometry(30, 8.5, 26), mtx(0, -4.1, 0));
    bt.add(mats.coping, new THREE.BoxGeometry(30.6, 0.3, 26.6), mtx(0, 0.15, 0));
    bt.add(mats.whiteStone, new THREE.BoxGeometry(13, 11, 13), mtx(2, 5.5, 0));
    for (const sd of [0, 1, 2, 3]) {
      const a = sd * Math.PI / 2;
      for (const k of [-1, 1]) wb.add(mats.win, new THREE.BoxGeometry(1.8, 4.5, 0.15), mtx(2 + Math.sin(a) * 6.55 + Math.cos(a) * k * 3, 5.5, Math.cos(a) * 6.55 - Math.sin(a) * k * 3, a));
    }
    bt.add(mats.whiteStone, new THREE.CylinderGeometry(5.6, 5.8, 3, 24), mtx(2, 12.5, 0));
    bt.add(mats.lead, new THREE.SphereGeometry(5.9, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), mtx(2, 14, 0));
    bt.add(mats.gold, new THREE.CylinderGeometry(0.08, 0.15, 2.5, 6), mtx(2, 21, 0));
    for (const sd of [-1, 1]) {
      bt.add(mats.whiteStone, new THREE.CylinderGeometry(0.75, 0.85, 24, 12), mtx(-6, 12, sd * 6.5));
      bt.add(mats.whiteStone, new THREE.CylinderGeometry(1.3, 0.9, 0.6, 12), mtx(-6, 17, sd * 6.5));
      bt.add(mats.lead, new THREE.ConeGeometry(0.9, 5, 12), mtx(-6, 26.5, sd * 6.5));
    }
    for (let k = 0; k < 30; k++) { const t = k / 29; bt.add(mats.pole, new THREE.BoxGeometry(0.07, 1, 0.07), mtx(-15 + t * 30, 0.8, 12.9)); bt.add(mats.pole, new THREE.BoxGeometry(0.07, 1, 0.07), mtx(-15 + t * 30, 0.8, -12.9)); }
    bt.build(g); wb.build(g, { cast: false });
    root.add(g);
  }

  // ---------- İSKELELER ----------
  {
    const bt = new Batch(), wb = new Batch();
    const roofG = new THREE.ConeGeometry(5.2, 2.4, 4); roofG.rotateY(Math.PI / 4);
    for (const p of M.landmarks.piers) {
      const x = p.x + p.side * 3; // suya doğru
      bt.add(mats.concrete, new THREE.BoxGeometry(14, 8, 12), mtx(x, -3.8, p.z));
      bt.add(mats.paintWhite, new THREE.BoxGeometry(6, 4, 8), mtx(x + p.side * 2, 2, p.z));
      bt.add(mats.green, roofG, mtx(x + p.side * 2, 5.2, p.z, 0, 1, 1, 1.35));
      for (const sd of [-1, 1]) wb.add(mats.win, new THREE.BoxGeometry(5, 1.6, 0.1), mtx(x + p.side * 2, 2.4, p.z + sd * 4.05));
    }
    bt.build(root); wb.build(root, { cast: false });
  }

  // ---------- İSTANBUL HAYATI (sahil nesneleri, yalılar, kediler) ----------
  buildIstanbul(root, world, mats, quality);
  buildNewlands(root, world, mats, quality);

  // ---------- DEV BAYRAK ----------
  if (M.landmarks.bigFlag) addFlag(M.landmarks.bigFlag.x, 0, M.landmarks.bigFlag.z, 22, 14.5, 0.4, 48);

  // ---------- VAPURLAR ----------
  {
    function stadium(len, wid) {
      const s = new THREE.Shape(), r = wid / 2, h = len / 2 - r;
      s.moveTo(-h, -r); s.lineTo(h, -r); s.absarc(h, 0, r, -Math.PI / 2, Math.PI / 2, false); s.lineTo(-h, r); s.absarc(-h, 0, r, Math.PI / 2, Math.PI * 1.5, false);
      return s;
    }
    const ferryProto = new THREE.Group();
    const bt = new Batch(), wb = new Batch();
    const ex = (shape, depth) => { const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 }); g.rotateX(-Math.PI / 2); return g; };
    bt.add(mats.hull, ex(stadium(38, 9), 3.2), mtx(0, -2.2, 0));
    bt.add(mats.red, ex(stadium(38.2, 9.2), 0.35), mtx(0, -0.2, 0));
    bt.add(mats.paintWhite, ex(stadium(37.6, 8.8), 1.6), mtx(0, 1.0, 0));
    bt.add(mats.paintWhite, ex(stadium(28, 7.2), 2.6), mtx(0, 2.6, 0));
    bt.add(mats.paintWhite, ex(stadium(19, 6.2), 2.4), mtx(0, 5.2, 0));
    wb.add(mats.win, ex(stadium(28.2, 7.4), 1.1), mtx(0, 3.6, 0));
    wb.add(mats.win, ex(stadium(19.2, 6.4), 1.0), mtx(0, 6.1, 0));
    bt.add(new THREE.MeshStandardMaterial({ color: 0xd9a21e, roughness: 0.55 }), new THREE.CylinderGeometry(0.95, 1.05, 4.2, 14), mtx(0, 9.6, 0));
    bt.add(mats.black, new THREE.CylinderGeometry(0.98, 0.98, 1.0, 14), mtx(0, 11.4, 0));
    bt.add(mats.pole, new THREE.CylinderGeometry(0.08, 0.08, 6, 6), mtx(6, 10, 0));
    bt.build(ferryProto); wb.build(ferryProto, { cast: false });
    world.ferries = [];
    M.landmarks.ferryRoutes.forEach(([a, b], k) => {
      const A = M.landmarks.piers[a], B = M.landmarks.piers[b];
      const f = ferryProto.clone();
      root.add(f);
      const ax = A.x - A.side * 25, bx = B.x - B.side * 25; // iskele ucunda dur
      const len = Math.hypot(bx - ax, B.z - A.z);
      const st = { f, ax, az: A.z, bx, bz: B.z, len, t: k * 0.37, dur: len / 6 + 24 };
      world.ferries.push(st);
    });
    world.updaters.push((dt, t) => {
      for (const st of world.ferries) {
        st.t += dt / st.dur;
        const ph = st.t % 2; // 0..1 gidiş, 1..2 dönüş
        let u = ph < 1 ? ph : 2 - ph;
        // iskelede bekleme: kenarlarda yavaşla
        u = clamp((u - 0.08) / 0.84, 0, 1); u = u * u * (3 - 2 * u);
        const x = lerp(st.ax, st.bx, u), z = lerp(st.az, st.bz, u);
        st.f.position.set(x, M.WATER_Y + 0.6 + Math.sin(t * 1.3 + st.ax) * 0.12, z);
        st.f.rotation.y = Math.atan2(st.bz - st.az, st.bx - st.ax) * -1;
        st.f.rotation.z = Math.sin(t * 0.9 + st.az) * 0.015;
      }
    });
  }

  // ---------- MARMARA'DA DEMİRLİ GEMİLER ----------
  {
    const bt = new Batch(), hull = (L, B) => { const q = new THREE.Shape(), h = L / 2; q.moveTo(-h, -B * 0.42); q.lineTo(h * 0.7, -B / 2); q.quadraticCurveTo(h * 0.97, -B * 0.32, h, 0); q.quadraticCurveTo(h * 0.97, B * 0.32, h * 0.7, B / 2); q.lineTo(-h, B * 0.42); q.closePath(); return q; };
    const ext = (q, d) => { const g = new THREE.ExtrudeGeometry(q, { depth: d, bevelEnabled: false, curveSegments: 8 }); g.rotateX(-Math.PI / 2); return g; };
    const dk = new THREE.MeshStandardMaterial({ color: 0x24303c, roughness: 0.6 }), cs = [0xa8432e, 0x2f6a8a, 0xc9a13a, 0x4c7a52].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }));
    [[-70, 640, 96, 0.3, 1], [90, 720, 120, 2.7, 0], [10, 860, 150, 0.1, 1], [-190, 800, 88, 1.2, 0]].forEach(([dx, z, L, a, box], k) => {
      if (low && k > 1) return; const B = L * 0.15, x = M.xc(500) + dx, at = (g, m, lx, y, lz) => { g.translate(lx, y, lz); g.rotateY(a); bt.add(m, g, mtx(x, M.WATER_Y, z)); };
      at(ext(hull(L, B), 2), mats.red, 0, -0.8, 0); at(ext(hull(L * 1.004, B * 1.01), 7), k % 2 ? dk : mats.black, 0, 1, 0); at(new THREE.BoxGeometry(L * 0.1, 13, B * 0.86), mats.paintWhite, -L * 0.4, 14, 0); at(new THREE.BoxGeometry(L * 0.07, 1.6, B * 1.02), mats.black, -L * 0.385, 19, 0); at(new THREE.CylinderGeometry(1.6, 2, 6, 10), dk, -L * 0.44, 23, 0);
      if (box) for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) { const hh = 1 + ((i * 7 + j * 3 + k) % 3); for (let q = 0; q < hh; q++) at(new THREE.BoxGeometry(L * 0.075, 2.5, B * 0.21), cs[(i + j * 2 + q) % 4], -L * 0.29 + i * L * 0.083, 9.3 + q * 2.6, (j - 1.5) * B * 0.22); }
      else for (let i = 0; i < 4; i++) { at(new THREE.BoxGeometry(L * 0.12, 1.6, B * 0.6), dk, -L * 0.24 + i * L * 0.17, 8.8, 0); at(new THREE.CylinderGeometry(0.35, 0.5, 12, 6), mats.paintWhite, -L * 0.16 + i * L * 0.17, 14, 0); }
    });
    bt.build(root, { cast: false });
  }

  // ---------- BALIKÇI TEKNELERİ ----------
  // Vapur hatlarından, köprülerden ve Kız Kulesi'nden uzakta, kıyıya yakın yavaşça dolaşan küçük ahşap tekneler
  {
    const proto = new THREE.Group();
    const bt = new Batch(), wb = new Batch();
    const hullShape = (L, B) => {
      const s = new THREE.Shape(), h = L / 2;
      s.moveTo(-h, -B * 0.42); s.lineTo(h * 0.35, -B / 2); s.quadraticCurveTo(h * 0.95, -B * 0.3, h, 0); s.quadraticCurveTo(h * 0.95, B * 0.3, h * 0.35, B / 2); s.lineTo(-h, B * 0.42); s.closePath();
      return s;
    };
    const ex = (shape, depth) => { const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 8 }); g.rotateX(-Math.PI / 2); return g; };
    const blue = new THREE.MeshStandardMaterial({ color: 0x1f5fa8, roughness: 0.5 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.8 });
    bt.add(mats.red, ex(hullShape(7.2, 2.4), 0.5), mtx(0, -0.55, 0));
    bt.add(mats.paintWhite, ex(hullShape(7.3, 2.45), 0.75), mtx(0, -0.05, 0));
    bt.add(blue, ex(hullShape(7.35, 2.5), 0.16), mtx(0, 0.72, 0));
    bt.add(wood, ex(hullShape(6.6, 2.0), 0.06), mtx(0, 0.5, 0)); // güverte
    bt.add(mats.paintWhite, new THREE.BoxGeometry(1.5, 1.25, 1.4), mtx(-1.4, 1.15, 0)); // dümen evi
    wb.add(mats.win, new THREE.BoxGeometry(1.52, 0.42, 1.42), mtx(-1.4, 1.45, 0));
    bt.add(blue, new THREE.BoxGeometry(1.7, 0.1, 1.6), mtx(-1.4, 1.82, 0));
    bt.add(mats.pole, new THREE.CylinderGeometry(0.04, 0.05, 2.6, 6), mtx(-1.4, 3.0, 0));
    bt.add(mats.red, new THREE.BoxGeometry(0.02, 0.32, 0.55), mtx(-1.4, 4.1, 0.28)); // flama
    bt.add(mats.pole, new THREE.CylinderGeometry(0.03, 0.03, 3.4, 5), mtx(2.2, 1.9, 0.6, 0, 1, 1, 1, 0.5, -0.6)); // olta kamışı
    // balıkçı
    bt.add(mats.black, new THREE.BoxGeometry(0.42, 0.75, 0.3), mtx(1.3, 1.0, 0.3));
    bt.add(new THREE.MeshStandardMaterial({ color: 0xd8a47e, roughness: 0.8 }), new THREE.SphereGeometry(0.13, 8, 6), mtx(1.3, 1.5, 0.3));
    bt.add(blue, new THREE.CylinderGeometry(0.14, 0.15, 0.12, 8), mtx(1.3, 1.62, 0.3));
    // ağ yığını ve kasa
    bt.add(new THREE.MeshStandardMaterial({ color: 0x2f6b4f, roughness: 0.95 }), new THREE.SphereGeometry(0.5, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), mtx(0.4, 0.55, -0.45, 0, 1.2, 0.5, 1));
    bt.add(wood, new THREE.BoxGeometry(0.6, 0.35, 0.45), mtx(2.4, 0.72, -0.3));
    bt.build(proto); wb.build(proto, { cast: false });
    const avoidZ = [...M.BRIDGES.map((b) => b.z), ...M.landmarks.ferryRoutes.flatMap(([a, b]) => [M.landmarks.piers[a].z, M.landmarks.piers[b].z]), M.landmarks.kizKulesi ? M.landmarks.kizKulesi.z : 9999, 4];
    const spots = [[-1, 160], [1, 150], [-1, 45], [1, 50], [-1, -105], [1, -230], [-1, -410], [1, 400], [-1, 420], [1, -430], [-1, -560], [1, -590], [-1, -740], [1, 560], [-1, 600]];
    const boats = [];
    let k = 0;
    for (const [side, z0] of spots) {
      if (low && k % 2) { k++; continue; }
      if (avoidZ.some((az) => Math.abs(az - z0) < 34)) { k++; continue; }
      const sx = side < 0 ? M.shoreW(z0) : M.shoreE(z0);
      const cx = sx - side * (34 + (k % 3) * 8); // kıyıdan suya doğru
      const b = proto.clone(); root.add(b);
      boats.push({ b, cx, cz: z0, rx: 8 + (k % 3) * 3, rz: 16 + (k % 4) * 5, w: (k % 2 ? 1 : -1) * (0.035 + (k % 3) * 0.01), a: k * 1.7, ph: k * 2.3 });
      k++;
    }
    world.boats = boats;
    world.updaters.push((dt, t) => {
      const wg = world.wind ? world.wind.g : 0;
      for (const o of boats) {
        o.a += o.w * dt;
        const x = o.cx + Math.cos(o.a) * o.rx, z = o.cz + Math.sin(o.a) * o.rz;
        const dx = -Math.sin(o.a) * o.rx * o.w, dz = Math.cos(o.a) * o.rz * o.w;
        o.b.position.set(x, M.WATER_Y + 0.25 + Math.sin(t * 1.6 + o.ph) * (0.08 + wg * 0.25), z);
        o.b.rotation.set(Math.sin(t * 1.1 + o.ph) * (0.03 + wg * 0.12), Math.atan2(-dz, dx), Math.sin(t * 1.4 + o.ph * 0.7) * (0.02 + wg * 0.06), 'YXZ');
      }
    });
  }

  // ---------- MARTILAR ----------
  {
    const NG = low ? 14 : 30;
    const bodyG = new THREE.ConeGeometry(0.16, 0.9, 6); bodyG.rotateX(Math.PI / 2);
    const wingG = new THREE.BufferGeometry();
    wingG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.2, 0, 0, -0.25, 1.1, 0, -0.1, 0, 0, 0.2, 1.1, 0, -0.1, 0, 0, -0.25], 3));
    wingG.computeVertexNormals();
    const gm = new THREE.MeshStandardMaterial({ color: 0xf2f2f0, side: THREE.DoubleSide, roughness: 0.8 });
    const bodyM = new THREE.InstancedMesh(bodyG, gm, NG), wl = new THREE.InstancedMesh(wingG, gm, NG), wr = new THREE.InstancedMesh(wingG, gm, NG);
    root.add(bodyM, wl, wr);
    const gulls = [...Array(NG)].map(() => ({ cx: lerp(-60, 60, rnd()), cz: lerp(-420, 380, rnd()), r: 20 + rnd() * 60, h: 14 + rnd() * 30, sp: (0.15 + rnd() * 0.2) * (rnd() < 0.5 ? -1 : 1), ph: rnd() * 6.28, fl: 6 + rnd() * 3 }));
    const m0 = new THREE.Matrix4(), m1 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    world.updaters.push((dt, t) => {
      gulls.forEach((g, i) => {
        const a = g.ph + t * g.sp;
        const x = M.xc(g.cz) + g.cx + Math.cos(a) * g.r, z = g.cz + Math.sin(a) * g.r, y = g.h + Math.sin(t * 0.7 + g.ph) * 2;
        const yaw = Math.atan2(-Math.sin(a) * Math.sign(g.sp), Math.cos(a) * Math.sign(g.sp));
        e.set(0, yaw, -Math.sign(g.sp) * 0.25, 'YXZ'); q.setFromEuler(e);
        m0.compose(v.set(x, y, z), q, one); bodyM.setMatrixAt(i, m0);
        const flap = Math.sin(t * g.fl + g.ph) * 0.55;
        m1.makeRotationZ(flap); wl.setMatrixAt(i, m0.clone().multiply(m1));
        m1.makeRotationZ(Math.PI - flap); wr.setMatrixAt(i, m0.clone().multiply(m1));
      });
      bodyM.instanceMatrix.needsUpdate = wl.instanceMatrix.needsUpdate = wr.instanceMatrix.needsUpdate = true;
    });
  }

  // ---------- TEPELER (oyun alanı dışı arazi) + UZAK ŞEHİR ----------
  {
    const axis = [];
    for (let v = -3100; v < -1464; v += 100) axis.push(v);
    for (let v = -1464; v <= 1464; v += 24) axis.push(v);
    for (let v = 1560; v <= 3100; v += 100) axis.push(v);
    const n = axis.length;
    const gb = new GB();
    const ids = [];
    const col = (x, z, y) => {
      const k = clamp(y / 90, 0, 1);
      const nz = valueNoise(x / 70, z / 70);
      // şehirli tepeler: gri-kahve doku, yer yer yeşil
      const g = Math.max(clamp((nz - 0.5) / 0.15, 0, 1), clamp((-M.W + 130 - z) / 60, 0, 1) * 0.9), sh = 0.8 + nz * 0.4;
      return [lerp(1.9, 0.75, g) * sh, lerp(1.15, 0.6, g) * sh, lerp(2.3, 0.7, g) * sh];
    };
    for (let j = 0; j < n; j++) {
      const row = [];
      for (let i = 0; i < n; i++) {
        const x = axis[i], z = axis[j];
        const y = M.terrainY(x, z);
        row.push(gb.v(x, y, z, 0, 1, 0, x / 17, z / 17, ...col(x, z, y)));
      }
      ids.push(row);
    }
    for (let j = 1; j < n; j++) for (let i = 1; i < n; i++) {
      const xs = [axis[i - 1], axis[i]], zs = [axis[j - 1], axis[j]];
      // oyun alanının içi düz zemine ait
      if (Math.max(Math.abs(xs[0]), Math.abs(xs[1])) <= M.W - 4 && Math.max(Math.abs(zs[0]), Math.abs(zs[1])) <= M.W - 4) continue;
      gb.quad(ids[j - 1][i - 1], ids[j - 1][i], ids[j][i], ids[j][i - 1], 0, 1, 0);
    }
    const tg = gb.build(true); tg.computeVertexNormals();
    const terrMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map: grass.map });
    const terr = new THREE.Mesh(tg, terrMat); terr.receiveShadow = true; root.add(terr);
    { // kuzey sırtlarındaki orman: uzaktan okunan ağaç tepeleri (tek çizim)
      for (const [n, det, near] of [[low ? 250 : 700, 1, true], [low ? 500 : 1500, 0, false]]) {
      const r2 = mulberry32(61 + det), g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const k = 0.8 + valueNoise(p.getX(i) * 2.3 + 9, p.getY(i) * 2.3 + p.getZ(i) * 1.7 + 9) * 0.45; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 1.1, p.getZ(i) * k); } g.computeVertexNormals();
      const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), n), c = new THREE.Color(); let k = 0;
      for (let t = 0; t < n * 6 && k < n; t++) {
        const x = (r2() - 0.5) * 2900, z = near ? -M.W - 45 - Math.pow(r2(), 1.3) * 150 : r2() < 0.75 ? -M.W - 170 - Math.pow(r2(), 1.4) * 450 : -M.W + 260 - r2() * 420; if (Math.max(Math.abs(x), Math.abs(z)) < M.W + 45) continue;
        const y = M.terrainY(x, z); if (y < 0.3) continue; const s = 3.2 + r2() * 3.4;
        im.setMatrixAt(k, mtx(x, y + s * 0.55, z, r2() * 6, s, s, s)); im.setColorAt(k++, c.setHSL(0.24 + r2() * 0.07, 0.34, 0.13 + r2() * 0.08));
      }
      im.count = k; im.receiveShadow = !near; root.add(im); if (near) lodAt(im, 0, -M.W, 520, 1e4);
      }
    }

    // Uzak şehir: tepelere yayılmış binalar (pencereli cephe), kiremit çatılar, kubbe ve minareler
    const far = [];
    const frnd = mulberry32(555);
    for (let tries = 0; tries < 20000 && far.length < (low ? 1400 : 3600); tries++) {
      const x = (frnd() - 0.5) * 3500, z = (frnd() - 0.5) * 3500;
      const m = Math.max(Math.abs(x), Math.abs(z));
      if (m < M.W + 215 || m > M.W + 930 || (z < -M.W && frnd() < 0.8)) continue; // kuzey sırtları orman: seyrek
      const y = M.terrainY(x, z);
      if (y < 0.5) continue;
      far.push({ x, z, y, w: 10 + frnd() * 10, d: 10 + frnd() * 8, h: 7 + Math.pow(frnd(), 1.6) * 26, a: frnd() < 0.5 ? 0 : 1.57 + (frnd() - 0.5) * 0.3, t: frnd(), roof: frnd() < 0.55 });
    }
    const boxG = new THREE.BoxGeometry(1, 1, 1); boxG.translate(0, 0.5, 0);
    const farTex = facA.map.clone(); farTex.repeat.set(0.5, 0.5); farTex.needsUpdate = true;
    const farEm = facA.emissiveMap.clone(); farEm.repeat.set(0.5, 0.5); farEm.needsUpdate = true;
    mats.farCity = new THREE.MeshStandardMaterial({ map: farTex, emissiveMap: farEm, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.95 });
    const fb = new THREE.InstancedMesh(boxG, mats.farCity, far.length);
    const roofG = new THREE.ConeGeometry(0.75, 0.35, 4); roofG.rotateY(Math.PI / 4); roofG.translate(0, 0.175, 0);
    const roofs = far.filter((f) => f.roof);
    const fr = new THREE.InstancedMesh(roofG, mats.tile, roofs.length);
    const cc = new THREE.Color();
    far.forEach((f, i) => {
      fb.setMatrixAt(i, mtx(f.x, f.y - 3, f.z, f.a, f.w, f.h + 3, f.d));
      const P = PALETTE_FAR[Math.floor(f.t * PALETTE_FAR.length)];
      cc.setRGB(P[0], P[1], P[2]); fb.setColorAt(i, cc);
    });
    roofs.forEach((f, i) => fr.setMatrixAt(i, mtx(f.x, f.y + f.h, f.z, f.a, f.w * 1.05, Math.min(f.w, f.d) * 1.1, f.d * 1.05)));
    fb.receiveShadow = true; root.add(fb, fr);
    // Uzak camiler (kubbe + 2 minare), tepelerin sırtlarında
    const mq = new Batch();
    mq.add(mats.whiteStone, new THREE.BoxGeometry(14, 8, 14), mtx(0, 4, 0));
    mq.add(mats.whiteStone, new THREE.CylinderGeometry(6, 6.4, 2.4, 16), mtx(0, 9.2, 0));
    mq.add(mats.lead, new THREE.SphereGeometry(6.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mtx(0, 10.4, 0));
    for (const sx of [-1, 1]) {
      mq.add(mats.whiteStone, new THREE.CylinderGeometry(0.7, 0.8, 30, 8), mtx(sx * 9, 15, -6));
      mq.add(mats.whiteStone, new THREE.CylinderGeometry(1.2, 0.8, 0.6, 8), mtx(sx * 9, 21, -6));
      mq.add(mats.lead, new THREE.ConeGeometry(0.85, 5, 8), mtx(sx * 9, 32.5, -6));
    }
    const mqHolder = new THREE.Group(); mq.build(mqHolder, { cast: false });
    const mqSpots = [];
    for (let tries = 0; tries < 400 && mqSpots.length < 26; tries++) {
      const a = frnd() * Math.PI * 2, r = M.W + 300 + frnd() * 600;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, y = M.terrainY(x, z);
      if (y < 15 || mqSpots.some((q) => Math.hypot(q[0] - x, q[1] - z) < 160)) continue;
      mqSpots.push([x, z, y, frnd() * 6]);
    }
    for (const part of mqHolder.children) {
      const im = new THREE.InstancedMesh(part.geometry, part.material, mqSpots.length);
      mqSpots.forEach(([x, z, y, r], i) => im.setMatrixAt(i, mtx(x, y - 1, z, r, 1.3, 1.3, 1.3)));
      root.add(im);
    }
    // gece pencere ışıkları (noktalar)
    const lightsP = [];
    for (const f of far) for (let q = 0; q < 2; q++) lightsP.push(f.x + (frnd() - 0.5) * f.w, f.y + frnd() * f.h, f.z + (frnd() - 0.5) * f.d);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lightsP, 3));
    world.farLights = new THREE.Points(lg, new THREE.PointsMaterial({ color: 0xffcf8a, size: 2.0, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, toneMapped: false }));
    root.add(world.farLights);
  }

  // ---------- TEPELERDEKİ BÜYÜK CAMİLER ----------
  for (const m of M.landmarks.outerMosques || []) {
    const g = buildMosque({ x: m.x, z: m.z }, { minarets: m.big ? 4 : 2, small: !m.big });
    g.position.y = m.y - 0.5;
    if (!m.big) g.scale.setScalar(0.8);
  }

  // ---------- BOĞAZ SİSİ (su üstünde alçak, kayan sis katmanları) ----------
  {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'); const img = g.createImageData(256, 256);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      let v = 0, a = 1, f = 1 / 64;
      for (let o = 0; o < 4; o++) { v += a * valueNoise(x * f * 4 % 16 + o * 7, y * f * 4 % 16 + o * 3); a *= 0.5; f *= 2; }
      const k = (y * 256 + x) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = 255; img.data[k + 3] = clamp((v / 1.9 - 0.25) * 2.2, 0, 1) * 255;
    }
    g.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(3, 10);
    const fm = new THREE.MeshBasicMaterial({ map: tex, color: 0xcfc6c4, transparent: true, opacity: 0.42, depthWrite: false, fog: true, side: THREE.DoubleSide });
    const grp = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(420, 1300), fm);
      m.rotation.x = -Math.PI / 2; m.position.set(M.xc(0), M.WATER_Y + 2 + i * 3.2, 0); m.renderOrder = 3;
      grp.add(m);
    }
    grp.visible = false; root.add(grp);
    world.fogLayer = grp; world.fogLayerMat = fm;
    world.updaters.push((dt) => { if (grp.visible) { tex.offset.x += dt * 0.004; tex.offset.y += dt * 0.0016; } });
  }

  // ---------- HAVA DURUMU (yağmur / kar) ----------
  {
    const NP = low ? 1500 : 3500;
    const pos = new Float32Array(NP * 3);
    for (let i = 0; i < NP; i++) { pos[i * 3] = (rnd() - 0.5) * 120; pos[i * 3 + 1] = rnd() * 50; pos[i * 3 + 2] = (rnd() - 0.5) * 120; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dot = T.makeDot(true);
    const snowMat = new THREE.PointsMaterial({ map: dot, size: 0.35, transparent: true, depthWrite: false, color: 0xffffff, opacity: 0.95 });
    const rainMat = new THREE.PointsMaterial({ map: dot, size: 0.12, transparent: true, depthWrite: false, color: 0xaebdd0, opacity: 0.7 });
    // Lodos: savrulan toz ve kuru yaprak
    const dustMat = new THREE.PointsMaterial({ map: dot, size: 0.16, transparent: true, depthWrite: false, color: 0xb9a68a, opacity: 0.6 });
    const pts = new THREE.Points(geo, snowMat); pts.frustumCulled = false; pts.visible = false;
    scene.add(pts);
    // Yağmur çizgileri (LineSegments)
    const lpos = new Float32Array(NP * 6);
    const lgeo = new THREE.BufferGeometry(); lgeo.setAttribute('position', new THREE.BufferAttribute(lpos, 3));
    const lines = new THREE.LineSegments(lgeo, new THREE.LineBasicMaterial({ color: 0xb8c6d8, transparent: true, opacity: 0.45 }));
    lines.frustumCulled = false; lines.visible = false; scene.add(lines);
    world.reflect.hide.push(pts, lines);
    world.precip = { pts, lines, pos, lpos, NP };
    let t2 = 0;
    world.setWeather = (w) => {
      world.weather = w;
      pts.visible = w === 'snow' || w === 'lodos'; lines.visible = isWet(w); lines.material.opacity = w === 'storm' ? 0.6 : 0.42;
      pts.material = w === 'lodos' ? dustMat : snowMat;
      // Lodos: dalgalı, köpüklü, yeşile çalan Boğaz suyu
      const lod = w === 'lodos';
      world.waterSpeed = lod ? 2.2 : w === 'storm' ? 1.8 : 1;
      const snow = w === 'snow' ? 1 : 0;
      groundUniforms.snowAmt.value = snow * 0.8;
      mats.road.roughness = w === 'snow' ? 0.7 : 1;
      mats.road.color.set(w === 'snow' ? 0xd8dbe0 : 0xffffff);
      mats.roof.color.set(snow ? 0xf2f4f8 : 0xffffff);
      mats.tile.color.set(snow ? 0xeef0f6 : 0xffffff);
      mats.lead.color.set(snow ? 0xe8ecf2 : 0x5f6b77);
      mats.leaf.color.set(snow ? 0xdfe6ea : 0xffffff);
      mats.cypress.color.set(snow ? 0xc8d4d4 : 0xffffff);
    };
    world.updatePrecip = (dt, cam) => {
      if (!pts.visible && !lines.visible) return;
      const { pos, lpos, NP } = world.precip;
      t2 += dt;
      const rain = lines.visible, lod = world.weather === 'lodos';
      const vy = rain ? 30 : lod ? 0.6 : 2.2;
      const wg = world.wind ? world.wind.g : 0, wvx = lod ? world.wind.x * 15 * wg : 0, wvz = lod ? world.wind.z * 15 * wg : 0;
      for (let i = 0; i < NP; i++) {
        let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
        y -= vy * dt;
        if (lod) { x += (wvx + Math.sin(t2 * 3 + i) * 2) * dt; z += (wvz + Math.cos(t2 * 2.3 + i * 1.7) * 2) * dt; y += Math.sin(t2 * 4 + i * 0.7) * dt * 1.5; }
        else if (!rain) { x += Math.sin(y * 0.6 + i) * dt * 0.8; z += Math.cos(y * 0.5 + i * 1.3) * dt * 0.6; }
        // kameranın etrafında sar
        const rx = x - cam.position.x, rz = z - cam.position.z;
        if (y < cam.position.y - 25 || y < 0) y += 50;
        if (rx > 60) x -= 120; else if (rx < -60) x += 120;
        if (rz > 60) z -= 120; else if (rz < -60) z += 120;
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
        if (rain) { lpos[i * 6] = x; lpos[i * 6 + 1] = y; lpos[i * 6 + 2] = z; const st = world.weather === 'storm'; lpos[i * 6 + 3] = x + (st ? 0.42 : 0.07); lpos[i * 6 + 4] = y + (st ? 1.35 : 1.0); lpos[i * 6 + 5] = z + (st ? 0.2 : 0.02); }
      }
      if (rain) lines.geometry.attributes.position.needsUpdate = true;
      else pts.geometry.attributes.position.needsUpdate = true;
    };
  }

  // ---------- GÜNCELLEME ----------
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  world.update = (dt, t, cam, focus) => {
    for (const u of world.updaters) u(dt, t, focus);
    skyU.time.value = t; world.setView(cam, focus, dt); world.updatePrecip(dt, cam); world.lodos.update(dt, cam);
  };
  // Kameraya bağlı kısım: iki kişilik yarışta her ekran yarısı için ayrı çağrılır
  world.setView = (cam, focus, dt = 0) => {
    for (const q of lod) { const ax = Math.abs(cam.position.x - q.x), az = Math.abs(cam.position.z - q.z); q.m.visible = az < q.d && ax < q.dx && !(q.min && az < q.min && ax < q.min); }
    { const fx = focus.x, fz = focus.z, inl = M.sideOf(fx, fz) < 0 ? M.shoreW(fz) - fx : fx - M.shoreE(fz), far = M.inForest(fx, fz) ? 1 : 0, wl = fx < -690 && fz > 200 && fz < 610 ? 1 : 0, wx = world.weather, sc = scene.fog.color;
      updateHaze(dt, { forest: far, sea: clamp(1 - inl / 60, 0, 1), walls: wl, north: clamp((-fz - 420) / 160, 0, 1) }, world.nightAmt || 0, world.warmAmt || 0, wx, sunDir, [sc.r * 1.15 + 0.32, sc.g * 1.08 + 0.20, sc.b * 0.95 + 0.06]); }
    // Gölge kamerası oyuncuyu takip eder (doku hücresine kilitli: titremesiz)
    const ld = world.lightDir || sunDir;
    // gölge alanı kameranın baktığı yöne kaydırılır; ışık düzleminde doku hücresine kilitlenir (titremez)
    const snap = (SC * 2) / sun.shadow.mapSize.x, cl = tmp2.set(0, 0, -1).applyQuaternion(cam.quaternion), cn = Math.hypot(cl.x, cl.z) || 1;
    let fx = focus.x + cl.x / cn * SC * 0.55, fz = focus.z + cl.z / cn * SC * 0.55;
    { const ly = Math.max(0.1, ld.y), hl = Math.hypot(ld.x, ld.z) || 1, ux = ld.x / hl, uz = ld.z / hl, sy = ly / Math.hypot(hl, ly);
      const a = Math.round((fx * -uz + fz * ux) / snap) * snap, b = Math.round((fx * ux + fz * uz) * sy / snap) * snap / sy; fx = a * -uz + b * ux; fz = a * ux + b * uz; }
    sun.target.position.set(fx, 0, fz);
    sun.position.set(fx + ld.x * 300, Math.max(72, ld.y * 300), fz + ld.z * 300);
    sun.target.updateMatrixWorld();
    sunSprite.position.copy(cam.position).addScaledVector(tmp.copy(sunDir).normalize(), 3000);
    sky.position.copy(cam.position);
    stars.position.copy(cam.position); world.cityGlow.mesh.position.copy(cam.position); world.glow.U.vh.value = world.viewH || 700;
    moon.position.copy(cam.position).add(tmp.set(1400, 1100, -1600));
  };
  world.sun = sun;
  return world;
}
