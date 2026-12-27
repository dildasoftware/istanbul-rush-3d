// 3D İstanbul: zemin, su, rıhtım, yollar, şeritler, binalar, ağaçlar, lambalar,
// köprüler, camiler, Galata, Kız Kulesi, vapurlar, martılar, gökyüzü ve hava durumu.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Sky } from 'three/addons/objects/Sky.js';
import * as M from './map.js';
import * as T from './textures.js';
import { mulberry32, valueNoise, clamp, lerp } from './util.js';

import { mtx, Batch, GB } from './geom.js';
export { mtx };

const CH = 4, CHS = (M.W * 2) / CH;
const chunkOf = (x, z) => clamp(Math.floor((x + M.W) / CHS), 0, CH - 1) + CH * clamp(Math.floor((z + M.W) / CHS), 0, CH - 1);

// ======================================================================
export function createWorld(renderer, scene, quality) {
  const rnd = mulberry32(2026);
  const world = { scene, nightAmt: 0, weather: 'clear', updaters: [], ledMeshes: [], flags: [] };
  const hi = quality === 'high', low = quality === 'low';
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // ---------- dokular ----------
  const asphalt = T.makeAsphalt();
  const pave = T.makePavement();
  const grass = T.makeGrass();
  const facA = T.makeFacade(3, 'apt'), facB = T.makeFacade(9, 'apt'), facOld = T.makeFacade(17, 'old');
  const glassT = T.makeGlassTower(5);
  const tiles = T.makeRoofTiles();
  const stoneT = T.makeStone([196, 186, 166]);
  const quayT = T.makeStone([150, 140, 125]);
  const waterN = T.makeWaterNormal();
  for (const t of [asphalt.map, asphalt.normalMap, asphalt.roughnessMap, pave.map, pave.normalMap, grass.map]) t.anisotropy = Math.min(8, maxAniso);

  // ---------- malzemeler ----------
  const mats = {};
  // Zemin: parke taşı + park maskesi (çimen) + kar örtüsü, tek malzeme
  const parkCanvas = document.createElement('canvas'); parkCanvas.width = parkCanvas.height = 512;
  {
    const g = parkCanvas.getContext('2d'); const img = g.createImageData(512, 512);
    for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
      const wx = (x + 0.5) / 512 * M.W * 2 - M.W, wz = (y + 0.5) / 512 * M.W * 2 - M.W;
      let v = 0;
      if (!M.isWaterXZ(wx, wz)) {
        const n = valueNoise(wx / 85 + 7, wz / 85 + 3);
        const inl = M.sideOf(wx, wz) < 0 ? M.shoreW(wz) - wx : wx - M.shoreE(wz);
        v = clamp((n - 0.66) / 0.06, 0, 1) * clamp((inl - 20) / 6, 0, 1);
        // rıhtım boyunca ince yeşil şerit (sahil parkı hissi)
        if (inl > 16 && inl < 20 && valueNoise(wz / 30, 1) > 0.45) v = Math.max(v, 0.85);
      }
      const i = (y * 512 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v * 255; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }
  const parkTex = new THREE.CanvasTexture(parkCanvas); parkTex.colorSpace = THREE.NoColorSpace;
  pave.map.repeat.set(1 / 5, 1 / 5); pave.normalMap.repeat.set(1 / 5, 1 / 5);
  const groundUniforms = { parkMask: { value: parkTex }, grassMap: { value: grass.map }, snowAmt: { value: 0 } };
  mats.ground = new THREE.MeshStandardMaterial({ map: pave.map, normalMap: pave.normalMap, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.92, color: 0xd6d0c4 });
  mats.ground.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, groundUniforms);
    sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWPos = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vWPos;\nuniform sampler2D parkMask; uniform sampler2D grassMap; uniform float snowAmt;\n' +
      sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float park = texture2D(parkMask, (vWPos.xz + ${M.W.toFixed(1)}) / ${(M.W * 2).toFixed(1)}).r;
        vec3 gc = texture2D(grassMap, vWPos.xz / 7.0).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, gc, smoothstep(0.3, 0.7, park));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93,0.95,1.0), snowAmt);`);
  };
  asphalt.map.repeat.set(1 / 4, 1 / 4); asphalt.normalMap.repeat.set(1 / 4, 1 / 4); asphalt.roughnessMap.repeat.set(1 / 9, 1 / 9);
  mats.road = new THREE.MeshStandardMaterial({ map: asphalt.map, normalMap: asphalt.normalMap, roughnessMap: asphalt.roughnessMap, roughness: 1, color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  mats.mark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  mats.curb = new THREE.MeshStandardMaterial({ color: 0xb8b3a8, roughness: 0.85 });
  mats.water = new THREE.MeshStandardMaterial({ color: 0x0b3346, roughness: 0.07, metalness: 0.2, normalMap: waterN, normalScale: new THREE.Vector2(0.45, 0.45), envMapIntensity: 1.25 });
  waterN.repeat.set(60, 60);
  mats.quay = new THREE.MeshStandardMaterial({ map: quayT.map, normalMap: quayT.normalMap, roughness: 0.9 });
  mats.coping = new THREE.MeshStandardMaterial({ color: 0xcfc8b8, roughness: 0.8 });
  const facadeMat = (f) => new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, roughnessMap: f.roughnessMap, roughness: 1, metalness: 0.05, vertexColors: true });
  mats.facA = facadeMat(facA); mats.facB = facadeMat(facB); mats.facOld = facadeMat(facOld);
  mats.glass = new THREE.MeshStandardMaterial({ map: glassT.map, emissiveMap: glassT.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.12, metalness: 0.75, vertexColors: true, envMapIntensity: 1.2 });
  mats.roof = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  mats.tile = new THREE.MeshStandardMaterial({ map: tiles.map, normalMap: tiles.normalMap, roughness: 0.8 });
  mats.stone = new THREE.MeshStandardMaterial({ map: stoneT.map, normalMap: stoneT.normalMap, roughness: 0.85, emissive: 0xffc58a, emissiveIntensity: 0 });
  mats.whiteStone = new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 0.8, emissive: 0xffd9a8, emissiveIntensity: 0 });
  mats.lead = new THREE.MeshStandardMaterial({ color: 0x5f6b77, roughness: 0.42, metalness: 0.65 });
  mats.gold = new THREE.MeshStandardMaterial({ color: 0xe2b84a, roughness: 0.25, metalness: 1, emissive: 0x7a5510, emissiveIntensity: 0 });
  mats.win = new THREE.MeshStandardMaterial({ color: 0x1c232b, roughness: 0.3, metalness: 0.3, emissive: 0xffc070, emissiveIntensity: 0 });
  mats.trunk = new THREE.MeshStandardMaterial({ color: 0x5b4632, roughness: 0.95 });
  const leafTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 900; i++) { const v = 90 + rnd() * 165; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(rnd() * 128, rnd() * 128, 2 + rnd() * 3, 1 + rnd() * 2, rnd() * 3, 0, 6.3); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); return t;
  })();
  mats.leaf = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, map: leafTex });
  mats.cypress = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, map: leafTex });
  mats.pole = new THREE.MeshStandardMaterial({ color: 0x2f3439, roughness: 0.5, metalness: 0.6 });
  mats.glow = new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: 0xffd08a, emissiveIntensity: 0.15, roughness: 0.4 });
  mats.steel = new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.45, metalness: 0.55 });
  mats.concrete = new THREE.MeshStandardMaterial({ color: 0xa9a49b, roughness: 0.9 });
  mats.cable = new THREE.MeshStandardMaterial({ color: 0x6d757c, roughness: 0.4, metalness: 0.7 });
  mats.led = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: false, toneMapped: false });
  mats.hull = new THREE.MeshStandardMaterial({ color: 0x1d2a3a, roughness: 0.5, metalness: 0.2 });
  mats.paintWhite = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.45, emissive: 0xffe2a6, emissiveIntensity: 0 });
  mats.black = new THREE.MeshStandardMaterial({ color: 0x16181b, roughness: 0.6 });
  mats.red = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.5 });
  mats.green = new THREE.MeshStandardMaterial({ color: 0x2f6b4e, roughness: 0.6 });
  mats.rock = new THREE.MeshStandardMaterial({ color: 0x6b645b, roughness: 1, flatShading: true });
  world.mats = mats;

  const root = new THREE.Group(); scene.add(root);

  // ---------- GÖKYÜZÜ & IŞIK ----------
  const sky = new Sky(); sky.scale.setScalar(6000);
  scene.add(sky);
  const skyU = sky.material.uniforms;
  const sun = new THREE.DirectionalLight(0xffd2a8, 2.6);
  sun.castShadow = !low;
  const sm = hi ? 2048 : 1024;
  sun.shadow.mapSize.set(sm, sm);
  const SC = hi ? 90 : 70;
  Object.assign(sun.shadow.camera, { left: -SC, right: SC, top: SC, bottom: -SC, near: 1, far: 600 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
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

  const PRESETS = {
    sunset: { elev: 4.5, azim: 252, turb: 6, ray: 3.0, mie: 0.0035, mieG: 0.78, sunCol: 0xffc39a, sunI: 2.7, hemiSky: 0xffc0d4, hemiG: 0x30283a, hemiI: 0.42, fog: 0xd99aa6, fogN: 140, fogF: 1450, exposure: 0.56, env: 0.9 },
    day: { elev: 38, azim: 225, turb: 4, ray: 1.4, mie: 0.004, mieG: 0.8, sunCol: 0xfff1e0, sunI: 2.4, hemiSky: 0xbcd6ff, hemiG: 0x4a4636, hemiI: 0.25, fog: 0x9fb3c6, fogN: 300, fogF: 1900, exposure: 0.3, env: 0.3 },
    night: { elev: -7, azim: 250, turb: 2, ray: 0.6, mie: 0.002, mieG: 0.7, sunCol: 0x9fb4ff, sunI: 0.55, hemiSky: 0x3a4a78, hemiG: 0x0d0f16, hemiI: 0.32, fog: 0x141b2e, fogN: 120, fogF: 1100, exposure: 0.85, env: 0.35 },
  };
  world.applyTime = (mode, weather = world.weather) => {
    const P = PRESETS[mode];
    world.timeMode = mode;
    const night = mode === 'night';
    world.nightAmt = night ? 1 : 0;
    const wet = weather === 'rain', snow = weather === 'snow';
    const turb = wet || snow ? 18 : P.turb;
    skyU.rayleigh.value = wet || snow ? (night ? 0.3 : 0.9) : P.ray;
    skyU.mieCoefficient.value = P.mie * turb / 2; skyU.mieDirectionalG.value = P.mieG;
    skyU.cloudCoverage.value = wet || snow ? 0.85 : night ? 0.3 : 0.38;
    skyU.cloudDensity.value = wet || snow ? 0.75 : 0.4;
    const phi = THREE.MathUtils.degToRad(90 - P.elev), theta = THREE.MathUtils.degToRad(P.azim);
    sunDir.setFromSphericalCoords(1, phi, theta);
    skyU.sunPosition.value.copy(sunDir);
    // Gece: ay yönünden soğuk ışık
    const lightDir = night ? new THREE.Vector3(0.4, 0.6, -0.5).normalize() : sunDir.clone();
    world.lightDir = lightDir;
    sun.color.set(P.sunCol); sun.intensity = P.sunI * (wet || snow ? 0.45 : 1);
    hemi.color.set(P.hemiSky); hemi.groundColor.set(P.hemiG); hemi.intensity = P.hemiI * (wet || snow ? 1.4 : 1);
    let fogC = new THREE.Color(P.fog);
    if (wet) fogC.lerp(new THREE.Color(night ? 0x10141c : 0x737b86), 0.7);
    if (snow) fogC.lerp(new THREE.Color(night ? 0x1a2230 : 0x9aa5b2), 0.75);
    scene.fog.color.copy(fogC);
    scene.fog.near = wet || snow ? 80 : P.fogN; scene.fog.far = wet || snow ? 850 : P.fogF;
    renderer.toneMappingExposure = P.exposure * (snow ? 0.8 : wet ? 0.9 : 1);
    world.exposure = P.exposure;
    // Ortam haritası (araç boyası, cam ve su yansımaları için)
    skyScene.children.length = 0;
    const s2 = new Sky(); s2.scale.setScalar(1000);
    for (const k of ['rayleigh', 'mieCoefficient', 'mieDirectionalG', 'sunPosition', 'cloudCoverage', 'cloudDensity']) {
      s2.material.uniforms[k].value = skyU[k].value?.clone ? skyU[k].value.clone() : skyU[k].value;
    }
    s2.material.uniforms.showSunDisc.value = 0;
    skyScene.add(s2);
    if (night) { const m = new THREE.Mesh(new THREE.SphereGeometry(40, 8, 8), new THREE.MeshBasicMaterial({ color: 0x8090c0 })); m.position.set(400, 300, -400); skyScene.add(m); }
    skyScene.background = null;
    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(skyScene, 0.02);
    scene.environment = envRT.texture;
    scene.environmentIntensity = P.env * (snow ? 0.5 : wet ? 0.7 : 1);
    sunSprite.visible = !night && !wet && !snow;
    sunSprite.material.color.set(mode === 'day' ? 0x302820 : 0x9a6a50);
    stars.material.opacity = night && !wet && !snow ? 0.9 : 0;
    moon.visible = night && !wet && !snow;
    // Gece ışıkları
    const n = world.nightAmt;
    mats.facA.emissiveIntensity = mats.facB.emissiveIntensity = mats.facOld.emissiveIntensity = n * 1.15;
    mats.glass.emissiveIntensity = n * 0.9;
    mats.stone.emissiveIntensity = n * 0.22; mats.whiteStone.emissiveIntensity = n * 0.35; mats.paintWhite.emissiveIntensity = n * 0.25;
    mats.win.emissiveIntensity = n * 1.6; mats.gold.emissiveIntensity = n * 0.8;
    mats.glow.emissiveIntensity = night ? 4 : wet || snow ? 1.5 : 0.15;
    for (const m of world.ledMeshes) m.visible = night || wet || snow;
    if (world.lampPools) world.lampPools.forEach((m) => { m.visible = night || ((wet || snow) && mode !== 'day'); });
    if (world.farLights) world.farLights.material.opacity = n;
    world.setWeather(weather);
  };

  // ---------- ZEMİN ----------
  function landShape(side) {
    const sh = new THREE.Shape();
    const E = M.W + 260; // dünya sınırının ötesine taşsın
    const f = side < 0 ? M.shoreW : M.shoreE;
    sh.moveTo(side * E, E); // shape y = -z
    sh.lineTo(side * E, -E);
    for (let z = -E; z <= E; z += 4) sh.lineTo(f(clamp(z, -M.W - 10, M.W + 10)), -z);
    sh.lineTo(side * E, E);
    const g = new THREE.ShapeGeometry(sh, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  }
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(landShape(side), mats.ground);
    m.receiveShadow = true; root.add(m);
  }

  // ---------- SU ----------
  const water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), mats.water);
  water.rotation.x = -Math.PI / 2; water.position.y = M.WATER_Y; water.receiveShadow = true;
  root.add(water);
  world.updaters.push((dt, t) => { waterN.offset.set(t * 0.0035, t * 0.0022); });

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
          gbC.quad(e, f2, g2, h, 0, 1, 0);
          u += L;
          const nearBridge = M.BRIDGES.some((b) => Math.abs(z - b.z) < M.DECK_HALF + 3);
          const nearPier = M.landmarks.piers.some((p) => p.side === side && Math.abs(z - p.z) < 6);
          if (!nearBridge && !nearPier && Math.abs(z) < M.W) posts.push([x - nx * 0.45, z - nz * 0.45]);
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
            if (coverAt(cx, cz) >= 2 || M.isWaterXZ(cx, cz)) flush(); else run.push(p);
          }
          flush();
        }
      }
    }
    const rm = new THREE.Mesh(gr.build(false), mats.road); rm.receiveShadow = true; root.add(rm);
    const mm = new THREE.Mesh(gm.build(true), mats.mark); mm.receiveShadow = true; root.add(mm);
    const cm = new THREE.Mesh(gc.build(false), mats.curb); cm.receiveShadow = true; root.add(cm);
  }

  // ---------- BİNALAR (parçalara bölünmüş) ----------
  {
    const chunks = Array.from({ length: CH * CH }, () => ({ facA: new GB(), facB: new GB(), facOld: new GB(), glass: new GB(), roof: new GB(), tile: new GB() }));
    const roofBoxes = Array.from({ length: CH * CH }, () => new Batch());
    for (const b of M.buildings) {
      const ch = chunks[chunkOf(b.x, b.z)];
      const gbw = b.style === 'glass' ? ch.glass : b.style === 'old' ? ch.facOld : (b.facade ? ch.facB : ch.facA);
      const uS = b.style === 'glass' ? 28 : b.style === 'old' ? 24 : 32, vS = b.style === 'glass' ? 57.6 : b.style === 'old' ? 51.2 : 48;
      const c = Math.cos(b.ang), s = Math.sin(b.ang);
      const W2 = b.w / 2, D2 = b.d / 2;
      const loc = [[-W2, -D2], [W2, -D2], [W2, D2], [-W2, D2]];
      const P = loc.map(([lx, lz]) => [b.x + lx * c + lz * s, b.z - lx * s + lz * c]);
      const levels = (h) => (h > 3.2 ? [0, 3, h] : [0, h]);
      const addWalls = (gb, P, y0, h, tint, uOff) => {
        const ys = levels(h).map((y) => y + y0);
        for (let k = 0; k < 4; k++) {
          const a = P[k], bb = P[(k + 1) % 4];
          const L = Math.hypot(bb[0] - a[0], bb[1] - a[1]);
          let nx = bb[1] - a[1], nz = -(bb[0] - a[0]); const l = Math.hypot(nx, nz); nx /= l; nz /= l;
          // dışa bakmalı
          const mx = (a[0] + bb[0]) / 2 - (P[0][0] + P[2][0]) / 2, mz = (a[1] + bb[1]) / 2 - (P[0][1] + P[2][1]) / 2;
          if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; }
          const u0 = uOff + k * 0.37, u1 = u0 + L / uS;
          for (let j = 1; j < ys.length; j++) {
            const ya = ys[j - 1], yb = ys[j];
            const ao0 = j === 1 && ys.length > 2 ? 0.55 : 1, ao1 = 1;
            const va = (ya - y0) / vS, vb = (yb - y0) / vS;
            const i0 = gb.v(a[0], ya, a[1], nx, 0, nz, u0, va, tint[0] * ao0, tint[1] * ao0, tint[2] * ao0);
            const i1 = gb.v(bb[0], ya, bb[1], nx, 0, nz, u1, va, tint[0] * ao0, tint[1] * ao0, tint[2] * ao0);
            const i2 = gb.v(bb[0], yb, bb[1], nx, 0, nz, u1, vb, tint[0] * ao1, tint[1] * ao1, tint[2] * ao1);
            const i3 = gb.v(a[0], yb, a[1], nx, 0, nz, u0, vb, tint[0] * ao1, tint[1] * ao1, tint[2] * ao1);
            gb.quad(i0, i1, i2, i3, nx, 0, nz);
          }
        }
      };
      const uOff = Math.floor(rnd() * 8) / 8;
      if (b.style === 'glass' && b.h > 95) {
        // Kademeli gökdelen: üst kısım daha dar
        const h1 = b.h * 0.72;
        addWalls(gbw, P, 0, h1, b.color, uOff);
        const P2 = loc.map(([lx, lz]) => [b.x + lx * 0.7 * c + lz * 0.7 * s, b.z - lx * 0.7 * s + lz * 0.7 * c]);
        addWalls(gbw, P2, h1, b.h - h1, b.color, uOff);
        roofQuad(ch.roof, P, h1, [0.35, 0.36, 0.38]);
        roofQuad(ch.roof, P2, b.h, [0.3, 0.31, 0.33]);
        // anten
        roofBoxes[chunkOf(b.x, b.z)].add(mats.pole, new THREE.CylinderGeometry(0.25, 0.4, 14, 6), mtx(b.x, b.h + 7, b.z));
      } else {
        addWalls(gbw, P, 0, b.h, b.color, uOff);
        if (b.roof === 'pitched') hipRoof(ch.tile, b, P);
        else {
          const g = 0.38 + rnd() * 0.12;
          roofQuad(ch.roof, P, b.h, [g, g, g * 1.03]);
          // Çatı parapeti ve küçük çatı yapıları (asansör dairesi, su deposu)
          if (b.style === 'apt') {
            const rb = roofBoxes[chunkOf(b.x, b.z)];
            const k = 1 + Math.floor(rnd() * 2);
            for (let q = 0; q < k; q++) {
              const lx = (rnd() - 0.5) * (b.w - 4), lz = (rnd() - 0.5) * (b.d - 4);
              const sx = 2 + rnd() * 2.5, sz = 2 + rnd() * 2.5, sy = 1.6 + rnd() * 1.6;
              rb.add(mats.curb, new THREE.BoxGeometry(sx, sy, sz), mtx(b.x + lx * c + lz * s, b.h + sy / 2, b.z - lx * s + lz * c, b.ang));
            }
            // parapet
            rb.add(mats.curb, new THREE.BoxGeometry(b.w + 0.3, 0.6, 0.3), mtx(b.x + D2 * s, b.h + 0.3, b.z + D2 * c, b.ang));
            rb.add(mats.curb, new THREE.BoxGeometry(b.w + 0.3, 0.6, 0.3), mtx(b.x - D2 * s, b.h + 0.3, b.z - D2 * c, b.ang));
          }
        }
      }
    }
    function roofQuad(gb, P, y, col) {
      const i = P.map(([x, z]) => gb.v(x, y, z, 0, 1, 0, 0, 0, ...col));
      gb.quad(i[0], i[1], i[2], i[3], 0, 1, 0);
    }
    function hipRoof(gb, b, P) {
      // Kırma çatı: uzun kenar boyunca mahya
      const c = Math.cos(b.ang), s = Math.sin(b.ang);
      const ov = 0.45;
      const W2 = b.w / 2 + ov, D2 = b.d / 2 + ov;
      const longX = b.w >= b.d;
      const rh = Math.min(b.w, b.d) * 0.32;
      const toW = (lx, lz, y) => [b.x + lx * c + lz * s, y, b.z - lx * s + lz * c];
      const base = [toW(-W2, -D2, b.h), toW(W2, -D2, b.h), toW(W2, D2, b.h), toW(-W2, D2, b.h)];
      const r1 = longX ? toW(-W2 + D2, 0, b.h + rh) : toW(0, -D2 + W2, b.h + rh);
      const r2 = longX ? toW(W2 - D2, 0, b.h + rh) : toW(0, D2 - W2, b.h + rh);
      const ctr = [b.x, b.h, b.z];
      const face = (pts) => {
        // normal hesapla, dışa doğru
        const [a, bb, cc] = pts;
        const ux = bb[0] - a[0], uy = bb[1] - a[1], uz = bb[2] - a[2], wx = cc[0] - a[0], wy = cc[1] - a[1], wz = cc[2] - a[2];
        let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const idx = pts.map((p) => gb.v(p[0], p[1], p[2], nx, ny, nz, (p[0] * c - p[2] * s) / 4 + p[1] * 0.0, (p[0] * s + p[2] * c) / 4 + p[1] / 3));
        if (idx.length === 3) gb.tri(idx[0], idx[1], idx[2], nx, ny, nz); else gb.quad(idx[0], idx[1], idx[2], idx[3], nx, ny, nz);
      };
      if (longX) {
        face([base[0], base[1], r2, r1]); face([base[2], base[3], r1, r2]);
        face([base[1], base[2], r2]); face([base[3], base[0], r1]);
      } else {
        face([base[1], base[2], r2, r1]); face([base[3], base[0], r1, r2]);
        face([base[0], base[1], r1]); face([base[2], base[3], r2]);
      }
      // saçak altı (alttan görünüm için koyu)
      void ctr;
    }
    const keyMat = { facA: mats.facA, facB: mats.facB, facOld: mats.facOld, glass: mats.glass, roof: mats.roof, tile: mats.tile };
    chunks.forEach((ch, ci) => {
      for (const k of Object.keys(ch)) {
        if (ch[k].empty) continue;
        const mesh = new THREE.Mesh(ch[k].build(k !== 'tile'), keyMat[k]);
        mesh.castShadow = true; mesh.receiveShadow = true;
        root.add(mesh);
      }
      roofBoxes[ci].build(root, { cast: !low });
    });
  }

  // ---------- AĞAÇLAR ----------
  {
    // Çınar tacı: 3 bozulmuş ikosahedron birleşimi
    const crownParts = [];
    for (let k = 0; k < 2; k++) {
      const g = new THREE.IcosahedronGeometry(2.1 - k * 0.3, 1);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(pos, i);
        v.multiplyScalar(0.85 + valueNoise(v.x * 2 + k * 5, v.y * 2 + v.z) * 0.35);
        pos.setXYZ(i, v.x, v.y, v.z);
      }
      const ctr = new THREE.Vector3((k - 1) * 1.1, 4.4 + (k === 1 ? 0.8 : 0), (k === 2 ? 0.7 : -0.4));
      g.translate(ctr.x, ctr.y, ctr.z);
      const ng = g.toNonIndexed();
      // Küresel normaller: yumuşak, dolgun yaprak kütlesi görünümü
      const np = ng.attributes.position, nn = ng.attributes.normal;
      for (let i = 0; i < np.count; i++) {
        const v = new THREE.Vector3(np.getX(i), np.getY(i), np.getZ(i)).sub(ctr).normalize();
        nn.setXYZ(i, v.x, v.y, v.z);
      }
      crownParts.push(ng);
    }
    const crownGeo = mergeGeometries(crownParts);
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 4, 6); trunkGeo.translate(0, 2, 0);
    const cypGeo = new THREE.LatheGeometry([...Array(9)].map((_, i) => { const t = i / 8; return new THREE.Vector2(Math.max(0.02, Math.sin(Math.PI * Math.pow(t, 0.75)) * 1.15 * (1 - t * 0.35)), 1.5 + t * 9); }), 8);
    const byChunk = Array.from({ length: CH * CH }, () => ({ d: [], c: [] }));
    for (const t of M.trees) {
      const b = byChunk[chunkOf(t.x, t.z)];
      (t.type === 1 ? b.c : b.d).push(t);
    }
    const leafCol = new THREE.Color();
    world.treeMeshes = [];
    for (const b of byChunk) {
      const all = [...b.d, ...b.c];
      if (!all.length) continue;
      const tr = new THREE.InstancedMesh(trunkGeo, mats.trunk, all.length);
      all.forEach((t, i) => tr.setMatrixAt(i, mtx(t.x, 0, t.z, t.r, t.s, t.s * (t.type === 1 ? 0.5 : 1), t.s)));
      tr.castShadow = !low; root.add(tr);
      if (b.d.length) {
        const cm = new THREE.InstancedMesh(crownGeo, mats.leaf, b.d.length);
        b.d.forEach((t, i) => {
          cm.setMatrixAt(i, mtx(t.x, 0, t.z, t.r, t.s, t.s * (0.9 + t.tint * 0.2), t.s));
          leafCol.setHSL(0.22 + t.tint * 0.08, 0.5, 0.3 + t.tint * 0.1); cm.setColorAt(i, leafCol);
        });
        cm.castShadow = !low; cm.receiveShadow = true; root.add(cm); world.treeMeshes.push(cm);
      }
      if (b.c.length) {
        const cm = new THREE.InstancedMesh(cypGeo, mats.cypress, b.c.length);
        b.c.forEach((t, i) => {
          cm.setMatrixAt(i, mtx(t.x, 0, t.z, t.r, t.s * 0.9, t.s, t.s * 0.9));
          leafCol.setHSL(0.3 + t.tint * 0.04, 0.42, 0.2 + t.tint * 0.06); cm.setColorAt(i, leafCol);
        });
        cm.castShadow = !low; root.add(cm); world.treeMeshes.push(cm);
      }
    }
  }

  // ---------- SOKAK LAMBALARI + gece ışık havuzları ----------
  {
    const parts = [];
    const pole = new THREE.CylinderGeometry(0.09, 0.14, 7.5, 8); pole.translate(0, 3.75, 0); parts.push(pole.toNonIndexed());
    const arm = new THREE.BoxGeometry(0.1, 0.1, 1.9); arm.translate(0, 7.4, 0.9); parts.push(arm.toNonIndexed());
    const head = new THREE.BoxGeometry(0.42, 0.16, 0.75); head.translate(0, 7.35, 1.75); parts.push(head.toNonIndexed());
    const lampGeo = mergeGeometries(parts);
    const glowGeo = new THREE.BoxGeometry(0.34, 0.05, 0.62); glowGeo.translate(0, 7.25, 1.75);
    const poolTex = T.makeRadial('rgba(255,200,130,0.32)', 'rgba(255,170,90,0)');
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    const poolGeo = new THREE.PlaneGeometry(11, 11); poolGeo.rotateX(-Math.PI / 2);
    const byChunk = Array.from({ length: CH * CH }, () => []);
    for (const l of M.lamps) byChunk[chunkOf(l.x, l.z)].push(l);
    world.lampPools = [];
    for (const arr of byChunk) {
      if (!arr.length) continue;
      const a = new THREE.InstancedMesh(lampGeo, mats.pole, arr.length);
      const g = new THREE.InstancedMesh(glowGeo, mats.glow, arr.length);
      const p = new THREE.InstancedMesh(poolGeo, poolMat, arr.length);
      arr.forEach((l, i) => {
        const m = mtx(l.x, 0, l.z, l.ang);
        a.setMatrixAt(i, m); g.setMatrixAt(i, m);
        p.setMatrixAt(i, mtx(l.x + Math.sin(l.ang) * 1.75, 0.06, l.z + Math.cos(l.ang) * 1.75));
      });
      a.castShadow = hi;
      p.visible = false; p.renderOrder = 2;
      root.add(a); root.add(g); root.add(p);
      world.lampPools.push(p);
    }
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
    const H = 78, tx = [M.shoreW(z) + 14, M.shoreE(z) - 14];
    for (const x of tx) {
      for (const dz of [-11, 11]) {
        const leg = new THREE.CylinderGeometry(1.6, 2.4, H - M.WATER_Y, 4); leg.rotateY(Math.PI / 4);
        bt.add(mats.steel, leg, mtx(x, (H + M.WATER_Y) / 2, z + dz));
      }
      for (const y of [22, 48, H - 2]) bt.add(mats.steel, new THREE.BoxGeometry(2.6, 2.4, 22), mtx(x, y, z));
      bt.add(mats.concrete, new THREE.CylinderGeometry(4, 5, 3, 8), mtx(x, M.WATER_Y + 1, z - 11));
      bt.add(mats.concrete, new THREE.CylinderGeometry(4, 5, 3, 8), mtx(x, M.WATER_Y + 1, z + 11));
    }
    // Ana kablolar
    const yTop = H - 0.5, ySag = 9;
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
      for (let x = ax0; x <= ax1; x += 3) pts.push(new THREE.Vector3(x, cableY(x), z + dz));
      const curve = new THREE.CatmullRomCurve3(pts);
      bt.add(mats.cable, new THREE.TubeGeometry(curve, pts.length * 2, 0.5, 6, false));
      for (let x = tx[0] + 3; x < tx[1] - 1; x += 3) leds.push([x, cableY(x) + 0.55, z + dz]);
      for (let x = ax0 + 6; x < tx[0] - 2; x += 4) leds.push([x, cableY(x) + 0.55, z + dz]);
      for (let x = tx[1] + 3; x < ax1 - 4; x += 4) leds.push([x, cableY(x) + 0.55, z + dz]);
    }
    // Ankraj blokları
    for (const a of M.landmarks.anchors.filter((q) => q.bridgeZ === z)) bt.add(mats.concrete, new THREE.BoxGeometry(6.4, 5, 5.2), mtx(a.x, 2.5, a.z));
    bt.build(root);
    // Askı halatları (instanced)
    const hangGeo = new THREE.CylinderGeometry(0.07, 0.07, 1, 4); hangGeo.translate(0, 0.5, 0);
    const hs = [];
    for (let x = tx[0] + 5; x < tx[1] - 3; x += 5) for (const dz of [-11, 11]) hs.push(mtx(x, 0.3, z + dz, 0, 1, cableY(x) - 0.3, 1));
    const hm = new THREE.InstancedMesh(hangGeo, mats.cable, hs.length);
    hs.forEach((m, i) => hm.setMatrixAt(i, m)); root.add(hm);
    // Gece LED ışıkları (renk dalgası)
    const ledM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 6, 4), mats.led, leds.length);
    leds.forEach((p, i) => { ledM.setMatrixAt(i, mtx(p[0], p[1], p[2])); ledM.setColorAt(i, new THREE.Color(1, 1, 1)); });
    ledM.visible = false; root.add(ledM); world.ledMeshes.push(ledM);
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
    for (const x of tx) addFlag(x, H + 1, z, 7, 4.6, 0);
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
        p.setZ(i, Math.sin(bx * 0.9 - t * 5.5 + by * 0.3) * k * w * 0.06);
        p.setY(i, by - k * k * h * 0.06);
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
    const mins = [[-HW - 0.5, hz - HW - 0.5], [HW + 0.5, hz - HW - 0.5], [-HW - 0.5, hz + HW + 0.5], [HW + 0.5, hz + HW + 0.5]];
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
    bt.add(mats.paintWhite, new THREE.CylinderGeometry(0.95, 1.05, 4.2, 14), mtx(0, 9.6, 0));
    bt.add(mats.black, new THREE.CylinderGeometry(0.98, 0.98, 1.0, 14), mtx(0, 11.4, 0));
    bt.add(mats.pole, new THREE.CylinderGeometry(0.08, 0.08, 6, 6), mtx(6, 10, 0));
    bt.build(ferryProto); wb.build(ferryProto, { cast: false });
    world.ferries = [];
    M.landmarks.ferryRoutes.forEach(([a, b], k) => {
      const A = M.landmarks.piers[a], B = M.landmarks.piers[b];
      const f = ferryProto.clone();
      root.add(f);
      const ax = A.x + A.side * 15, bx = B.x + B.side * 15; // iskele ucunda dur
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

  // ---------- UZAK TEPELER + UZAK ŞEHİR ----------
  {
    const gb = new GB();
    const R0 = 640, R1 = 1700, NA = 160, NR = 6;
    const ring = [];
    for (let j = 0; j <= NR; j++) {
      const row = [];
      for (let i = 0; i <= NA; i++) {
        const a = (i / NA) * Math.PI * 2, r = lerp(R0, R1, j / NR);
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        // Boğaz'ın kuzey ve güney ağızlarında tepe olmasın
        const inStrait = Math.abs(x - M.xc(clamp(z, -600, 600))) < (z > 0 ? 340 + (z - 400) * 0.9 : 160);
        let h = (valueNoise(a * 6, j * 0.7) * 70 + valueNoise(a * 18, j) * 25) * Math.sin((j / NR) * Math.PI * 0.85 + 0.15);
        if (inStrait) h = -10;
        const c = 0.12 + valueNoise(a * 9, j * 2) * 0.06;
        row.push(gb.v(x, h, z, 0, 1, 0, 0, 0, c * 0.8, c, c * 0.9));
      }
      ring.push(row);
    }
    for (let j = 1; j <= NR; j++) for (let i = 1; i <= NA; i++) gb.quad(ring[j - 1][i - 1], ring[j - 1][i], ring[j][i], ring[j][i - 1], 0, 1, 0);
    const geo = gb.build(true); geo.computeVertexNormals();
    root.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
    // uzak şehir: tepelere serpiştirilmiş kutular + gece ışıkları
    const NB = low ? 500 : 1400;
    const boxG = new THREE.BoxGeometry(1, 1, 1); boxG.translate(0, 0.5, 0);
    const im = new THREE.InstancedMesh(boxG, new THREE.MeshStandardMaterial({ color: 0xc9bfb4, roughness: 0.9 }), NB);
    const lightsP = [];
    let k = 0;
    for (let tries = 0; tries < NB * 4 && k < NB; tries++) {
      const a = rnd() * Math.PI * 2, r = lerp(R0 + 20, R0 + 600, Math.pow(rnd(), 0.8));
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const inStrait = Math.abs(x - M.xc(clamp(z, -600, 600))) < (z > 0 ? 360 + (z - 400) * 0.9 : 180);
      if (inStrait) continue;
      const j = (r - R0) / (R1 - R0) * NR;
      const h0 = (valueNoise(a * 6, j * 0.7) * 70 + valueNoise(a * 18, j) * 25) * Math.sin((j / NR) * Math.PI * 0.85 + 0.15);
      const w = 10 + rnd() * 18, hh = 8 + rnd() * (r < 900 ? 40 : 20);
      im.setMatrixAt(k++, mtx(x, h0 - 2, z, a, w, hh, w));
      for (let q = 0; q < 3; q++) lightsP.push(x + (rnd() - 0.5) * w, h0 + rnd() * hh, z + (rnd() - 0.5) * w);
    }
    im.count = k; root.add(im);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lightsP, 3));
    world.farLights = new THREE.Points(lg, new THREE.PointsMaterial({ color: 0xffcf8a, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, toneMapped: false }));
    root.add(world.farLights);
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
    const pts = new THREE.Points(geo, snowMat); pts.frustumCulled = false; pts.visible = false;
    scene.add(pts);
    // Yağmur çizgileri (LineSegments)
    const lpos = new Float32Array(NP * 6);
    const lgeo = new THREE.BufferGeometry(); lgeo.setAttribute('position', new THREE.BufferAttribute(lpos, 3));
    const lines = new THREE.LineSegments(lgeo, new THREE.LineBasicMaterial({ color: 0xb8c6d8, transparent: true, opacity: 0.45 }));
    lines.frustumCulled = false; lines.visible = false; scene.add(lines);
    world.precip = { pts, lines, pos, lpos, NP };
    world.setWeather = (w) => {
      world.weather = w;
      pts.visible = w === 'snow'; lines.visible = w === 'rain';
      const snow = w === 'snow' ? 1 : 0;
      groundUniforms.snowAmt.value = snow * 0.8;
      mats.road.roughness = w === 'rain' ? 0.38 : w === 'snow' ? 0.7 : 1;
      mats.road.color.set(w === 'rain' ? 0xb8b8b8 : w === 'snow' ? 0xd8dbe0 : 0xffffff);
      mats.roof.color.set(snow ? 0xf2f4f8 : 0xffffff);
      mats.tile.color.set(snow ? 0xeef0f6 : 0xffffff);
      mats.lead.color.set(snow ? 0xe8ecf2 : 0x5f6b77);
      mats.leaf.color.set(snow ? 0xdfe6ea : 0xffffff);
      mats.cypress.color.set(snow ? 0xc8d4d4 : 0xffffff);
    };
    world.updatePrecip = (dt, cam) => {
      if (!pts.visible && !lines.visible) return;
      const { pos, lpos, NP } = world.precip;
      const rain = lines.visible;
      const vy = rain ? 30 : 2.2;
      for (let i = 0; i < NP; i++) {
        let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
        y -= vy * dt;
        if (!rain) { x += Math.sin(y * 0.6 + i) * dt * 0.8; z += Math.cos(y * 0.5 + i * 1.3) * dt * 0.6; }
        // kameranın etrafında sar
        const rx = x - cam.position.x, rz = z - cam.position.z;
        if (y < cam.position.y - 25 || y < 0) y += 50;
        if (rx > 60) x -= 120; else if (rx < -60) x += 120;
        if (rz > 60) z -= 120; else if (rz < -60) z += 120;
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
        if (rain) { lpos[i * 6] = x; lpos[i * 6 + 1] = y; lpos[i * 6 + 2] = z; lpos[i * 6 + 3] = x + 0.05; lpos[i * 6 + 4] = y + 0.9; lpos[i * 6 + 5] = z; }
      }
      if (rain) lines.geometry.attributes.position.needsUpdate = true;
      else pts.geometry.attributes.position.needsUpdate = true;
    };
  }

  // ---------- GÜNCELLEME ----------
  const tmp = new THREE.Vector3();
  world.update = (dt, t, cam, focus) => {
    for (const u of world.updaters) u(dt, t);
    skyU.time.value = t;
    // Gölge kamerası oyuncuyu takip eder (doku hücresine kilitli: titremesiz)
    const ld = world.lightDir || sunDir;
    const snap = (SC * 2) / sm;
    const fx = Math.round(focus.x / snap) * snap, fz = Math.round(focus.z / snap) * snap;
    sun.target.position.set(fx, 0, fz);
    sun.position.set(fx + ld.x * 300, Math.max(30, ld.y * 300), fz + ld.z * 300);
    sun.target.updateMatrixWorld();
    sunSprite.position.copy(cam.position).addScaledVector(tmp.copy(sunDir).normalize(), 3000);
    sky.position.copy(cam.position);
    stars.position.copy(cam.position);
    moon.position.copy(cam.position).add(tmp.set(1400, 1100, -1600));
    world.updatePrecip(dt, cam);
  };
  world.sun = sun;
  return world;
}
