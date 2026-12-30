// Ana oyun: yükleme, garaj, modlar (serbest / yarış / zamana karşı / taksi), kamera, render
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

// Sinematik son işlem: hafif kontrast/doygunluk, vinyet, nitroda radyal hız bulanıklığı
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, blur: { value: 0 }, pan: { value: 0 }, vc: { value: new THREE.Vector2(0.5, 0.5) }, carC: { value: new THREE.Vector2(0.5, 0.4) }, carR: { value: new THREE.Vector2(0, 0) }, vig: { value: 0.32 }, tint: { value: new THREE.Vector3(1, 1, 1) }, sat: { value: 1.1 }, con: { value: 1.07 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float blur, pan; uniform vec2 vc, carC, carR; uniform float vig; uniform vec3 tint; uniform float sat; uniform float con; varying vec2 vUv;
    float onCar(vec2 p){ if (carR.x <= 0.0) return 0.0; vec2 q = (p - carC) / carR; q *= q; return 1.0 - smoothstep(0.75, 1.25, sqrt(q.x * q.x + q.y * q.y)); }
    void main(){
      vec2 d = vUv - 0.5;
      vec4 col = texture2D(tDiffuse, vUv);
      // hareket bulanıklığı: görüntü gidiş noktasından dışa akar (kenarda çok, ufukta az), aracın kendisi net kalır
      if (blur > 0.004 || abs(pan) > 0.0006) {
        vec2 dir = (vUv - vc) * blur + vec2(pan, 0.0); float me = onCar(vUv), L = length(dir); if (L > 0.07) dir *= 0.07 / L;
        float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        vec3 acc = col.rgb; float ws = 1.0;
        for (int i = 0; i < BLUR_N; i++) { vec2 p = vUv + dir * ((float(i) + 0.5 + j) / float(BLUR_N) - 0.5); float w = 1.0 - onCar(p); acc += texture2D(tDiffuse, p).rgb * w; ws += w; }
        col.rgb = mix(acc / ws, col.rgb, me);
      }
      vec3 c = col.rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, sat);
      c = (c - 0.5) * con + 0.5;
      c *= tint;
      float v = smoothstep(0.9, 0.28, length(d * vec2(1.0, 0.9)));
      c *= mix(1.0 - vig, 1.0, v);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), col.a);
    }`,
};
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { createActivities, PoliceChase } from './activities.js';
import * as M from './map.js';
import { createWorld } from './world.js';
import { CAR_DEFS, buildCar, carMaterials } from './carmodel.js';
import { Vehicle } from './vehicle.js';
import { Traffic, Racer, racerControl } from './traffic.js';
import { Skidmarks, Particles, makeFlame } from './effects.js';
import { GameAudio } from './audio.js';
import { Input } from './input.js';
import * as UI from './ui.js';
import { GhostSystem } from './ghost.js';
import { createCockpit } from './cockpit.js';
import { createCityLife } from './citylife.js';
import { createTram } from './tram.js';
import { createWalkers } from './walkers.js';
import { createDamageFX } from './damagefx.js';
import { createCrash, crashKind, CRASH } from './crash.js';
import { createBadges } from './badges.js';
import { createShift } from './courier.js';
import { createCarFerry, FARE } from './carferry.js';
import { createProgress, createDuoInput, createDuoHud, panes, result, NAMES, WAIT } from './duo.js';
import { WRAPS, WRAP_COLORS, setWrap, parsePlate } from './livery.js';
import { AoPass } from './ao.js';
import { createCup } from './driftcup.js';
import { createDriver, raceXp, levelInfo } from './driver.js';
import * as LV from './levels.js';
import { laneAssist } from './steer.js';
import { createLiveReflection, liveU, makeBeamMaterial, Spring, speedFov } from './gfx.js';
import { Radio } from './radio.js';
import { createLeaderboard } from './leaderboard.js';
import { createWeekly } from './weekly.js';
import { CLUBS, findEvent, timeTarget, renderCareer } from './career.js';
import * as T from './textures.js';
import { Batch, mtx } from './geom.js';
import { lampU, wetU, lampLit } from './atmos.js';
import { haze } from './haze.js';
import { store, clamp, damp, dampAngle, lerp, isTouchDevice, wrapAngle } from './util.js';

const $ = UI.$;
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const onTrack = (m) => m === 'race' || m === 'time' || m === 'drift' || m === 'duo'; // pist seçilen modlar
const LAPS = { race: 2, time: 1, duo: 2 };
const RIVALS = [
  { name: 'Kemal', def: 'gt', hex: '#f1f3f5', skill: 0.9, lat: -2.6, s: 0 },
  { name: 'Ayşe', def: 'hatch', hex: '#e63946', skill: 0.95, lat: -2.6, s: -11 },
  { name: 'Mert', def: 'suv', hex: '#2b2d42', skill: 0.99, lat: 2.6, s: -11 },
  { name: 'Zeynep', def: 'bozkir', hex: '#1f8a70', skill: 0.92, lat: 0, s: 0 },
  { name: 'Baran', def: 'v12', hex: '#f2b705', skill: 0.97, lat: 0, s: 0 },
];

const TUNE_ITEMS = [
  { key: 'motor', name: 'Motor', icon: '⚙', desc: ['Stok motor', '+8% ivme · +4% son hız', '+16% ivme · +8% son hız', '+24% ivme · +12% son hız'] },
  { key: 'turbo', name: 'Turbo & Nitro', icon: '🔥', desc: ['Stok nitro', 'Nitro %15 daha uzun, hızlı dolar', 'Nitro %30 daha uzun, hızlı dolar', 'Nitro %45 daha uzun, hızlı dolar'] },
  { key: 'tire', name: 'Lastik', icon: '◎', desc: ['Sokak lastiği', '+7% yol tutuş', '+14% yol tutuş', '+21% yol tutuş (yarış lastiği)'] },
  { key: 'brake', name: 'Fren', icon: '⛔', desc: ['Stok fren', '+12% fren gücü', '+24% fren gücü', '+36% fren gücü (seramik)'] },
];
const TUNE_COST = [0, 300, 700, 1500];
const NEONS = [[null, 'Yok'], ['#ff2b38', 'Kırmızı'], ['#2b6bff', 'Mavi'], ['#22c55e', 'Yeşil'], ['#a855f7', 'Mor'], ['#22d3ee', 'Turkuaz'], ['#ffc531', 'Sarı']];
const RIMS = [[null, 'Standart'], ['#e5e7eb', 'Krom'], ['#121314', 'Siyah'], ['#c9a227', 'Altın'], ['#7a5230', 'Bronz'], ['#f5f5f5', 'Beyaz']];
function tunedStats(def, t) {
  const s = { ...def.stats };
  s.accel *= 1 + 0.08 * t.motor; s.maxSpeed *= 1 + 0.04 * t.motor;
  s.grip *= 1 + 0.07 * t.tire; s.brake *= 1 + 0.12 * t.brake; s.nitroK = 1 + 0.15 * t.turbo;
  return s;
}

export async function startGame() {
  const touch = isTouchDevice();
  if (touch) document.body.classList.add('touch');
  const setLoad = (p, tip) => { $('loadBar').style.width = `${Math.round(p * 100)}%`; if (tip) $('loadTip').textContent = tip; };

  // ---------- ayarlar ----------
  const savedSettings = store.get('settings', null);
  // ilk açılışta zayıf telefonlarda düşük grafikle başla (kullanıcı menüden değiştirebilir)
  const weakPhone = (() => { try { return matchMedia('(pointer: coarse)').matches && ((navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4); } catch (e) { return false; } })();
  const settings = Object.assign({ mode: 'levels', track: 'bogaz', time: 'sunset', weather: 'clear', quality: !savedSettings && weakPhone ? 'low' : 'medium', car: 0, paints: {}, tune: {} }, savedSettings || {});
  const G0 = { hour: 17.4, envOverride: false };
  const tmode = () => (settings.time === 'cycle' || G0.envOverride ? world?.timeMode || 'sunset' : settings.time);
  // bozuk ya da çok eski kayıt oyunu kilitlemesin: tanınmayan değerler varsayılana döner
  { const ok = { mode: UI.MODES.map((m) => m.id), track: ['bogaz', 'kopru', 'yarimada', 'anadolu', 'buyuk', 'orman', 'marmara'], route: M.ROUTES.map((r) => r.id), time: ['sunset', 'day', 'night', 'cycle'], weather: ['clear', 'cloudy', 'rain', 'storm', 'fog', 'lodos', 'snow'], quality: ['low', 'medium', 'high'] }, def = { mode: 'levels', track: 'bogaz', time: 'sunset', weather: 'clear', quality: 'medium', route: M.ROUTES[0].id };
    for (const k in ok) if (settings[k] != null && !ok[k].includes(settings[k])) settings[k] = def[k];
    if (!CAR_DEFS[settings.car]) settings.car = 0;
    for (const k of ['paints', 'tune']) if (!settings[k] || typeof settings[k] !== 'object') settings[k] = {}; }
  settings.ctl = Object.assign({ autoGas: false, slide: false, crashLv: settings.ctl && settings.ctl.crash === false ? 0 : 2, tilt: false, tiltSens: 1, tiltCurve: 1.1, horizon: true, lane: matchMedia('(pointer: coarse)').matches ? 0.5 : 0, autoBrake: false, manual: false, pedals: true, sens: 1, tbSize: 1, tbOp: 1, abs: true, esc: false, driftAssist: false, vol: 0.8, shake: true, blur: true, fps: false, rules: false, raceTraffic: false, haptic: true }, settings.ctl || {});
  const getTune = (id) => Object.assign({ motor: 0, turbo: 0, tire: 0, brake: 0, neon: null, rim: null, tint: 1, wrap: '', wrapCol: '#f4f4f0' }, settings.tune[id] || {});
  if (!store.get('perfV2', false)) { if (settings.quality === 'high') settings.quality = 'medium'; store.set('perfV2', true); }
  const records = Object.assign({ race: null, time: null, money: 0, rides: 0 }, store.get('records', {}));
  if (!Number.isFinite(records.money)) records.money = 0;
  if (!Array.isArray(records.nazar)) records.nazar = [];
  for (const k of ['career', 'badges', 'stat', 'sets', 'stages']) if (records[k] != null && (typeof records[k] !== 'object' || Array.isArray(records[k]))) delete records[k];
  for (const k of ['race', 'time', 'xp']) if (records[k] != null && !Number.isFinite(records[k])) records[k] = null;
  const save = () => { store.set('settings', settings); store.set('records', records); };
  const lb = createLeaderboard(records, settings, () => save());
  const badges = createBadges(records, () => save(), (b, n, of) => {
    records.money += b.pay; save();
    try { UI.badge(b, n, of); audio.cash(); } catch (e) { /* menüde */ }
  });
  const driver = createDriver(records, (l, got, gift) => {
    save(); const ex = [gift ? `Hediye kaplama: ${WRAPS.find((w) => w[0] === gift)[1]}` : ''].filter(Boolean);
    try { UI.badge({ top: 'SEVİYE ATLADIN', ic: `<span class="lvUp">${l}</span>`, name: `Sürücü seviyesi ${l}`, desc: [levelInfo(records.xp).rank, ...ex, got[0]].join(' · ') }); audio.chime(); } catch (e) { /* menüde */ }
  });
  { const ba = badges.add; badges.add = (k, v) => { ba(k, v); driver.event(k, v); }; }
  const weekly = createWeekly(records, () => save(), (m, reward, chest) => {
    records.money += reward; save();
    try { UI.flash(chest ? '🎁 HAFTALIK SANDIK!' : 'Haftalık görev tamam!', `${m.text(m.target)} · +₺${reward}`, 2600); audio.cash(); } catch (e) { /* menüde */ }
  });

  // ---------- render ----------
  const canvas = $('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !touch, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.4, 9000);
  const scene = new THREE.Scene();

  // ---------- gölgelendirici ısıtma ----------
  // Şehrin ~100 programı menü açıkken arka planda, oyunun kullandığı ayarla derlenir. Ayar üç şeye bağlı: çizim hedefi (composer ya da ekran),
  // ışık sayısı (oyuncunun farı ve neon ışığı) ve malzeme + geometri türü. Biri bile tutmazsa derleme boşa gider, yarış başında yeniden yapılır.
  const warm = { done: {}, p: {}, frac: 0, ms: 0 }, boot = { menu: 0, city: 0 };
  const warmKey = (duo = false) => (settings.quality === 'low' ? 'dusuk' : composer && !duo ? 'rt' : 'ekran');
  const compileIn = (objs, cam, sc) => { const old = renderer.getRenderTarget(); renderer.setRenderTarget(composer && warm.key === 'rt' ? composer.renderTarget1 : null); let p; try { p = renderer.compileAsync({ traverse: (f) => objs.forEach(f), traverseVisible() {} }, cam, sc); } finally { renderer.setRenderTarget(old); } return p; };
  function materialSet(root) {
    const seen = new Map(); root.traverse((o) => { if (!o.material || !(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return; const g = o.geometry ? Object.keys(o.geometry.attributes).sort().join() : '';
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) { const k = [m.uuid, o.isInstancedMesh ? (o.instanceColor ? 2 : 1) : 0, o.isSkinnedMesh ? 1 : 0, o.receiveShadow ? 1 : 0, o.morphTargetInfluences ? 1 : 0, g].join('|'); if (!seen.has(k)) seen.set(k, { material: m, geometry: o.geometry, isMesh: o.isMesh, isPoints: o.isPoints, isLine: o.isLine, isSprite: o.isSprite, isInstancedMesh: o.isInstancedMesh, instanceColor: o.instanceColor, instanceMatrix: o.instanceMatrix, isSkinnedMesh: o.isSkinnedMesh, receiveShadow: o.receiveShadow, morphTexture: o.morphTexture, isBatchedMesh: o.isBatchedMesh, skeleton: o.skeleton }); } });
    return [...seen.values()];
  }
  function warmCity(key = warmKey()) {
    if (warm.done[key]) return Promise.resolve(); if (warm.p[key]) return warm.p[key];
    return (warm.p[key] = (async () => {
      const t0 = performance.now(), L = materialSet(scene); if (garageCar) L.push(...materialSet(garageCar.group)); const lights = new THREE.Group(); if (!player) lights.add(new THREE.SpotLight(0xffffff, 0, 90, 0.5, 0.45, 1.1), new THREE.PointLight(0xffffff, 0, 7, 1.6));
      const tex = new Set(); for (const o of L) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap']) { const t = o.material[k]; if (t && t.isTexture && !t.isRenderTargetTexture && t.image) tex.add(t); }
      const jobs = [], T2 = [...tex], total = L.length + T2.length; let n = 0, w0 = performance.now(); const rest = async () => { warm.frac = n / total; if (warm.show) setLoad(warm.frac, 'Şehir hazırlanıyor…'); if (performance.now() - w0 > 14) { await nextFrame(); w0 = performance.now(); } }; // her karede en çok ~14 ms iş: menü akıcı kalır
      for (let i = 0; i < L.length; i += 12) { const part = L.slice(i, i + 12); lights.children.forEach((l) => l.updateMatrixWorld()); if (lights.children.length) scene.add(lights); warm.key = key; let p; try { p = compileIn(part, camera, scene); } finally { warm.key = null; if (lights.children.length) scene.remove(lights); } jobs.push(p); n += part.length * 0.5; await rest(); } // hepsi birden başlatılır, ekran kartı sürücüsü paralel derler
      await Promise.all(jobs.map((p, i) => p.then(() => { n += Math.min(12, L.length - i * 12) * 0.5; warm.frac = n / total; if (warm.show) setLoad(warm.frac); })));
      for (const t of T2) { renderer.initTexture(t); n++; await rest(); }
      warm.done[key] = true; if (!boot.city) { boot.city = performance.now(); bootInfo(); }
    })().catch((e) => { console.warn('ısıtma', e); warm.done[key] = true; }));
  }
  const bootInfo = () => { const el = $('bootInfo'); if (el) el.textContent = `Açılış: menü ${(boot.menu / 1000).toFixed(1).replace('.', ',')} sn${boot.city ? ` · şehir ${(boot.city / 1000).toFixed(1).replace('.', ',')} sn` : ''}`; };
  let composer = null, bloom = null, renderPass = null, fxaa = null, grade = null, cockpitPass = null, aoPass = null;
  const cockpit = createCockpit();
  const perf = { t: 0, n: 0, fps: 60, scale: 1, warm: 0, reflOff: false, bloomOff: false, shadowOff: false };
  function applyQuality() {
    const q = settings.quality;
    const dpr = Math.min(devicePixelRatio || 1, q === 'high' ? 1.5 : q === 'medium' ? 1.5 : 1) * perf.scale * (perf.duo ? 0.9 : 1);
    renderer.setPixelRatio(dpr);
    renderer.setSize(innerWidth, innerHeight, false);
    if (world) {
      world.sun.castShadow = q !== 'low';
      // kare hızı için gölge kısılınca ışığın ayarı değişmez (değişse bütün şehir yeniden derlenir, yarışta donar): harita temizlenir ve bir daha çizilmez
      const sh = world.sun.shadow; if (perf.shadowOff && sh.autoUpdate && sh.map) { const old = renderer.getRenderTarget(); renderer.setRenderTarget(sh.map); renderer.clear(); renderer.setRenderTarget(old); } sh.autoUpdate = !perf.shadowOff; if (!perf.shadowOff) sh.needsUpdate = true;
      const sm = q === 'high' || !touch ? 2048 : 1024;
      if (world.sun.shadow.mapSize.x !== sm) { world.sun.shadow.mapSize.set(sm, sm); if (world.sun.shadow.map) { world.sun.shadow.map.dispose(); world.sun.shadow.map = null; } }
    }
    if (q !== 'low') {
      if (!composer) {
        const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: !touch && q === 'high' && (devicePixelRatio || 1) <= 1.25 ? 4 : 0 });
        if (!touch) rt.depthTexture = new THREE.DepthTexture(innerWidth, innerHeight, THREE.UnsignedIntType); // temas gölgesi derinliği okur (telefonda kapalı)
        composer = new EffectComposer(renderer, rt);
        renderPass = new RenderPass(scene, camera);
        bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.55, 0.5, 0.85);
        cockpitPass = new RenderPass(cockpit.scene, cockpit.cam); cockpitPass.clear = false; cockpitPass.clearDepth = true; cockpitPass.enabled = false;
        composer.addPass(renderPass); if (!touch) { aoPass = new AoPass(camera, q === 'high'); composer.addPass(aoPass); } composer.addPass(cockpitPass); composer.addPass(bloom); composer.addPass(new OutputPass());
        fxaa = new ShaderPass(FXAAShader); composer.addPass(fxaa);
        grade = new ShaderPass(Object.assign({ defines: { BLUR_N: touch ? 6 : 10 } }, GradeShader)); grade.material.defines.BLUR_N = touch ? 6 : 10; composer.addPass(grade);
      }
      bloom.enabled = !perf.bloomOff; // parlama kapanınca zincir durur, renkler aynı kalır
      composer.setPixelRatio(dpr);
      composer.setSize(innerWidth, innerHeight);
      fxaa.material.uniforms.resolution.value.set(1 / (innerWidth * dpr), 1 / (innerHeight * dpr));
      fxaa.enabled = !(composer.renderTarget1.samples > 0);
    } else if (composer) { composer.dispose(); if (aoPass) aoPass.dispose(); composer = aoPass = null; fxaa = grade = cockpitPass = null; }
  }

  // ---------- yükleme ----------
  setLoad(0.05, 'Boğaz çiziliyor, köprüler kuruluyor…');
  await nextFrame();
  M.buildMap();
  setLoad(0.25, `${M.buildings.length} bina, ${M.trees.length} ağaç yerleştiriliyor…`);
  await nextFrame();
  let world = null;
  world = createWorld(renderer, scene, settings.quality);
  const carFerry = createCarFerry(scene, settings.quality);
  world.camera = camera;
  applyQuality();
  applyTimeSetting(true);
  setLoad(0.55, 'Trafik İstanbul usulü ayarlanıyor…');
  await nextFrame();
  const traffic = new Traffic(scene, settings.quality);
  const city = createCityLife(scene, world, settings.quality);
  // lodosta rıhtıma çarpan dalga sesi (yakındakiler duyulur)
  world.lodos.onSplash = (x, z) => {
    if (state !== 'play') return;
    const d = Math.hypot(x - player.veh.x, z - player.veh.z);
    if (d < 70 && Math.random() < 0.6) audio.splash(Math.pow(1 - d / 70, 1.5));
  };
  const tramway = createTram(scene, world, settings.quality);
  const walkers = createWalkers(scene, world, settings.quality);
  traffic.stopAhead = (x, z, fx, fz) => {
    const a = city.stopAhead(x, z, fx, fz), b = tramway.ok ? tramway.stopAhead(x, z, fx, fz) : null;
    return a == null ? b : b == null ? a : Math.min(a, b);
  };
  // tramvay zili: oyuncuya uzaklığa göre kısılır
  tramway.onBell = (x, z, warn) => {
    const d = Math.hypot(x - player.veh.x, z - player.veh.z);
    if (d > 140 || !audio.tone) return;
    const vol = 0.09 * (1 - d / 140);
    audio.tone('sine', 1320, 1310, 0.35, vol, 0); audio.tone('sine', 1320, 1310, 0.35, vol, 0.28);
    if (warn) audio.tone('sine', 1320, 1310, 0.35, vol, 0.56);
  };
  scene.traverse((o) => { if (o.isMesh && o.material && o.material.isMeshStandardMaterial && !o.material.emissiveMap) lampLit(o.material); });
  setLoad(0.7, 'Garaj ışıkları yakılıyor…');
  await nextFrame();

  // ---------- GARAJ (gerçekçi stüdyo / showroom) ----------
  RectAreaLightUniformsLib.init();
  const garage = new THREE.Scene();
  garage.background = new THREE.Color(0x101216);
  const pmrem = new THREE.PMREMGenerator(renderer);
  garage.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  garage.environmentIntensity = 0.62;
  garage.fog = new THREE.Fog(0x0c0e11, 18, 40);
  const gCam = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.1, 100);
  {
    const RW = 15, RD = 13, RH = 5.6; // salon yarı genişliği, yarı derinliği, yüksekliği
    const mirror = new Reflector(new THREE.PlaneGeometry(RW * 2, RD * 2), { textureWidth: 1024, textureHeight: 1024, color: 0x6c7178 });
    mirror.rotation.x = -Math.PI / 2; garage.add(mirror);
    // parlak epoksi zemin: hafif lekeli, aynanın üstünde yarı saydam
    const floorTex = T.makeGarageFloor(); floorTex.repeat.set(5, 4);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(RW * 2, RD * 2), new THREE.MeshStandardMaterial({ map: floorTex, color: 0x8d949c, roughness: 0.42, metalness: 0.05, transparent: true, opacity: 0.8 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0.004; floor.receiveShadow = true; garage.add(floor);
    const tt = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.46, 0.08, 96), new THREE.MeshStandardMaterial({ color: 0x3c4047, metalness: 0.3, roughness: 0.36 }));
    tt.position.y = 0.04; tt.receiveShadow = true; garage.add(tt);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.45, 0.014, 6, 128), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.35, 1.45) }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.085; garage.add(ring);
    const wallM = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.62, metalness: 0.2 }), panM = new THREE.MeshStandardMaterial({ color: 0x1d2026, roughness: 0.5, metalness: 0.3 }), ledM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.55, 1.6, 1.7) });
    const gB = new Batch(), bx = (m, w, h, d, x, y, z, ry = 0) => gB.add(m, new THREE.BoxGeometry(w, h, d), mtx(x, y, z, ry));
    for (const s of [-1, 1]) { bx(wallM, RW * 2, RH, 0.2, 0, RH / 2, s * RD); bx(wallM, 0.2, RH, RD * 2, s * RW, RH / 2, 0); }
    bx(wallM, RW * 2, 0.2, RD * 2, 0, RH + 0.1, 0);
    // duvar panelleri ve dikey LED tüpler
    for (const s of [-1, 1]) {
      for (let x = -RW + 1.5; x < RW; x += 3) { bx(panM, 2.8, RH - 1, 0.08, x, RH / 2, s * (RD - 0.14)); bx(ledM, 0.05, 3.4, 0.05, x + 1.5, 2.3, s * (RD - 0.2)); }
      for (let z = -RD + 1.6; z < RD; z += 3.2) { bx(panM, 0.08, RH - 1, 3, s * (RW - 0.14), RH / 2, z); bx(ledM, 0.05, 3.4, 0.05, s * (RW - 0.2), 2.3, z + 1.6); }
    }
    // tavan: çelik kirişler ve şerit armatürler
    for (let x = -RW + 2; x < RW; x += 4) bx(panM, 0.18, 0.3, RD * 2, x, RH - 0.15, 0);
    for (const [x, z, l] of [[-6, -6, 5], [0, -6, 5], [6, -6, 5], [-6, -2.6, 5], [0, -2.4, 6], [6, -2.6, 5], [-6, 1.2, 5], [0, 1.2, 6], [6, 1.2, 5], [-6, 5, 5], [0, 5, 5], [6, 5, 5]]) { bx(ledM, l, 0.05, 0.22, x, RH - 0.55, z); bx(panM, l + 0.12, 0.08, 0.32, x, RH - 0.48, z); }
    // atölye köşesi: kırmızı dolaplar, tezgâh, lastik rafı
    const redM = new THREE.MeshStandardMaterial({ color: 0x8d1218, roughness: 0.35, metalness: 0.35 }), stM = new THREE.MeshStandardMaterial({ color: 0x9aa0a7, roughness: 0.35, metalness: 0.8 }), tyM = new THREE.MeshStandardMaterial({ color: 0x131315, roughness: 0.85 });
    for (const [px, pz, ry] of [[-9.5, -RD + 0.75, 0], [-RW + 0.75, -5, Math.PI / 2], [RW - 0.75, -6, -Math.PI / 2]]) for (let k = 0; k < 4; k++) {
      const o = (k - 1.5) * 1.22, c = Math.cos(ry), s2 = Math.sin(ry), at = (lx, y, lz, w, h, d, m) => bx(m, w, h, d, px + lx * c + lz * s2, y, pz - lx * s2 + lz * c, ry);
      at(o, 0.5, 0, 1.18, 0.92, 0.62, redM); at(o, 0.985, 0, 1.22, 0.05, 0.68, stM); for (let q = 0; q < 4; q++) at(o, 0.2 + q * 0.21, 0.325, 0.8, 0.022, 0.03, stM); if (k % 3) at(o, 1.32, -0.12, 0.7, 0.6, 0.35, redM);
    }
    for (let k = 0; k < 9; k++) { const t = new THREE.TorusGeometry(0.24, 0.1, 10, 24); gB.add(tyM, t, mtx(9 + (k % 3) * 0.75, 0.36 + Math.floor(k / 3) * 0.72, -RD + 0.6)); }
    gB.build(garage, { cast: false, receive: false });
    for (const [x, z, w, d, p] of [[0, 0.2, 7, 2.4, 4.2], [-4.5, 2.6, 4.5, 1.4, 3.4], [4.5, -2.6, 4.5, 1.4, 3.4]]) { const al = new THREE.RectAreaLight(0xffffff, p, w, d); al.position.set(x, 5.0, z); al.lookAt(x, 0, z); garage.add(al); }
    const side = new THREE.RectAreaLight(0xdfe8ff, 1.6, 6, 2.5); side.position.set(-7, 2.2, 2); side.lookAt(0, 0.8, 0); garage.add(side);
    const side2 = new THREE.RectAreaLight(0xfff0e0, 1.2, 6, 2.5); side2.position.set(7, 2.2, -2); side2.lookAt(0, 0.8, 0); garage.add(side2);
    const key = new THREE.DirectionalLight(0xffffff, 0.9); key.position.set(2, 10, 3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 20 }); key.shadow.radius = 6; garage.add(key);
  }
  const garageShadow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.4), new THREE.MeshBasicMaterial({ map: T.makeCarShadow(), transparent: true, depthWrite: false }));
  garageShadow.name = 'golge'; garageShadow.rotation.x = -Math.PI / 2; garageShadow.position.y = 0.09;
  const garageCarHolder = new THREE.Group(); garage.add(garageCarHolder); garageCarHolder.add(garageShadow);
  let garageCar = null, garageRot = 0.6, garageHold = null;
  // Garaj görünümü: tek parmak çevirir (bırakınca süzülerek durur), iki parmak yakınlaştırır, dokununca parça açılır
  const PART_BTN = { cbDoor: ['doorL', 'doorR'], cbHood: ['hood'], cbTrunk: ['trunk'] };
  const gRay = new THREE.Raycaster();
  const gv = {
    vel: 0, el: 0, zoom: 1, idle: 9, aim: null, inspect: false, hold: 0, auto: true, k: 0, pts: new Map(), moved: 0, pinch: 0,
    down(e) { this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() }); if (this.pts.size === 1) { this.moved = 0; this.vel = 0; } else { this.moved = 99; this.pinch = 0; } this.auto = false; canvas.classList.add('grab'); this.idle = 0; this.aim = null; },
    move(e) {
      const p = this.pts.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y, now = performance.now(), dt = Math.max(0.004, (now - p.t) / 1000);
      p.x = e.clientX; p.y = e.clientY; p.t = now; this.idle = 0;
      if (this.pts.size === 1) {
        this.moved += Math.abs(dx) + Math.abs(dy);
        const r = dx * Math.min(0.012, 5.2 / innerWidth); // ekranı boydan boya çekmek yaklaşık bir tam tura yakın
        garageRot += r; this.vel = lerp(this.vel, clamp(r / dt, -9, 9), 0.5);
        if (this.inspect) this.el = clamp(this.el + dy * 0.004, -0.06, 0.75);
      } else if (this.pts.size === 2) {
        const [a, b] = [...this.pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch) this.zoom = clamp(this.zoom * this.pinch / Math.max(20, d), 0.38, 1.35);
        this.pinch = d;
      }
    },
    up(e, ok) {
      const p = this.pts.get(e.pointerId); if (!p) return;
      this.pts.delete(e.pointerId); this.pinch = 0; if (!this.pts.size) canvas.classList.remove('grab');
      if (performance.now() - p.t > 90) this.vel = 0; // parmak durup kalktıysa savrulma yok
      if (ok && state === 'menu' && this.moved < 9 && !this.pts.size) { this.vel = 0; tapCar(e.clientX, e.clientY); }
    },
  };
  function tapCar(x, y) {
    if (!garageCar || !garageCar.open) return;
    gRay.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), gCam);
    const h = gRay.intersectObject(garageCar.group, true).find((q) => q.object.visible && !q.object.material.transparent);
    for (let o = h && h.object; o; o = o.parent) if (o.userData.part) { partToggle([o.userData.part], undefined, false); return; }
  }

  // Neon alt ışık: araç altında renkli parıltı + zemine düşen ışık
  const neonTex = T.makeRadial('rgba(255,255,255,0.95)', 'rgba(255,255,255,0)');
  function addNeon(car, def, noLight = false) {
    const mat = new THREE.MeshBasicMaterial({ map: neonTex, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(def.Wd * 1.7, def.L * 1.25), mat);
    m.rotation.x = -Math.PI / 2; m.position.y = 0.06; m.visible = false; car.group.add(m);
    const light = new THREE.PointLight(0xffffff, 0, 7, 1.6); light.position.set(0, 0.25, 0); if (!noLight) car.group.add(light);
    return (hex) => { m.visible = !!hex; if (hex) { mat.color.set(hex).multiplyScalar(1.4); light.color.set(hex); } light.intensity = hex ? 9 : 0; };
  }
  // Oyuncuya özel plaka: trafik ve rakipler ortak plakada kalır
  let plateMat = null;
  function applyPlate(car) {
    const S = carMaterials(), text = settings.plate || '34 IST 34';
    if (!plateMat) plateMat = lampLit(new THREE.MeshStandardMaterial({ roughness: 0.6, color: 0xc8c8c8 }), { k: 0.8 });
    if (plateMat.userData.text !== text) { if (plateMat.map) plateMat.map.dispose(); plateMat.map = T.makePlate(text); plateMat.needsUpdate = true; plateMat.userData.text = text; }
    car.group.traverse((o) => { if (o.isMesh && o.material === S.plate) o.material = plateMat; });
  }
  function applyLook(car, def, setNeon) {
    const t = getTune(def.id);
    car.setTint(t.tint); car.setRim(t.rim); setNeon(t.neon); setWrap(car, t.wrap, t.wrapCol); applyPlate(car);
  }
  let garageNeon = null;
  // Araba ve motor sekmeleri: oklar yalnızca seçili türün içinde gezer
  const isBike = (i) => !!CAR_DEFS[i].bike;
  function stepCar(d) {
    const n = CAR_DEFS.length, b = isBike(settings.car); let i = settings.car;
    do i = (i + d + n) % n; while (isBike(i) !== b);
    settings.car = i;
  }
  function pickKind(b) {
    if (isBike(settings.car) === b) return;
    settings[isBike(settings.car) ? 'lastBike' : 'lastCar'] = settings.car;
    const l = settings[b ? 'lastBike' : 'lastCar'];
    settings.car = l != null && CAR_DEFS[l] && isBike(l) === b ? l : CAR_DEFS.findIndex((x) => !!x.bike === b);
    gv.zoom = 1; showGarageCar(); save(); if (!$('workshop').classList.contains('hidden')) renderWorkshop();
  }
  $('kCar').onclick = () => pickKind(false); $('kBike').onclick = () => pickKind(true);
  function goLabel() {
    $('goBtn').textContent = { career: 'KARİYER ▸', levels: 'SEVİYELER ▸' }[settings.mode] || 'SÜR ▸';
  }
  function showGarageCar() {
    if (!CAR_DEFS[settings.car]) settings.car = 0;
    const def = CAR_DEFS[settings.car];
    $('kCar').classList.toggle('sel', !def.bike); $('kBike').classList.toggle('sel', !!def.bike);
    { const same = CAR_DEFS.filter((d) => !!d.bike === !!def.bike); $('carNo').textContent = `${same.indexOf(def) + 1} / ${same.length}`; }
    garageShadow.scale.set(def.bike ? 0.42 : def.Wd / 1.98, def.L / 4.75, 1);
    document.body.classList.toggle('bikeSel', !!def.bike); $('cbName').textContent = def.name;
    const pi = settings.paints[def.id] ?? 0;
    if (garageCar) { garageCarHolder.remove(garageCar.group); disposeCar(garageCar); }
    garageCar = buildCar(def, { openings: true, paint: def.paints[pi], uniqueWheels: 'player-' + def.id, tint: getTune(def.id).tint });
    garageCar.optimize();
    garageNeon = addNeon(garageCar, def);
    applyLook(garageCar, def, garageNeon);
    // garajda farlar yumuşak, DRL sakin
    const S0 = carMaterials();
    const gHead = S0.head.clone(); gHead.emissiveIntensity = 0.12; gHead.color.set(0xbfc6cc); gHead.metalness = 0.5;
    garageCar.group.traverse((o) => { if (o.isMesh && o.material === S0.head) o.material = gHead; });
    garageCar.group.position.y = 0.1;
    garageCar.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
    if (garageCar.lights.head) garageCar.lights.head.forEach((m) => (m.material = m.material));
    garageCarHolder.add(garageCar.group);
    carBarSync();
    UI.showCar(def, pi, (i) => { settings.paints[def.id] = i; garageCar.setPaint(def.paints[i]); save(); }, getTune(def.id));
    goLabel();
  }
  const gIns = new THREE.Vector3();
  function disposeCar(c) {
    c.group.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
  }

  // ---------- oyuncu & oyun durumu ----------
  const input = new Input();
  const audio = new GameAudio();
  const radio = new Radio(audio);
  const skid = new Skidmarks(scene);
  const parts = new Particles(scene, touch ? 300 : 600);
  let player = null; // { car, veh, def, flames, spot }
  const acts = createActivities(scene, records, save, UI, audio);
  acts.setVisible(false);
  const police = new PoliceChase(scene, audio);
  let racers = [];
  let state = 'loading';
  const G = {};
  const TKEY = { bogaz: '', yarimada: '_y', kopru: '_k', anadolu: '_a', buyuk: '_b', orman: '_o', marmara: '_m' }; // pist başına ayrı rekor
  const cam = { mode: Math.max(0, Math.min(4, settings.cam | 0)), pos: new THREE.Vector3(), look: new THREE.Vector3(), h: 0, shake: 0, orbit: 0 };

  // Kontrol noktası kapısı
  const gateSteel = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.45, metalness: 0.7 }), gateBase = new THREE.MeshStandardMaterial({ color: 0xb9b4a8, roughness: 0.9 });
  const banner = (txt, col) => { const map = T.makeBanner(txt, col); return new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.18, roughness: 0.75 }); };
  const gateMat = banner('KONTROL', '#c8202a'), finishMat = banner('BİTİŞ', '#14171c');
  const gateLed = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 0.95, 0.55) });
  // Çelik kafes yarış kapısı: iki ayak, üstte kafes kiriş, bez pankart, küçük uyarı ışıkları
  function makeGate(width, finish) {
    const g = new THREE.Group(), b = new Batch(), H = 6.2, bar = (x0, y0, z0, x1, y1, z1, r = 0.035) => { const a = new THREE.Vector3(x0, y0, z0), v = new THREE.Vector3(x1, y1, z1).sub(a), q = new THREE.CylinderGeometry(r, r, v.length(), 6); b.add(gateSteel, q, new THREE.Matrix4().compose(a.addScaledVector(v, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()), new THREE.Vector3(1, 1, 1))); };
    for (const sd of [-1, 1]) {
      const x = sd * width / 2; b.add(gateBase, new THREE.BoxGeometry(1.1, 0.5, 1.1), mtx(x, 0.25, 0));
      for (const [dx, dz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) bar(x + dx, 0.4, dz, x + dx, H + 1, dz, 0.045);
      for (let k = 0; k < 9; k++) { const y0 = 0.5 + k * 0.72, y1 = y0 + 0.72, s = k % 2 ? 1 : -1; for (const q of [-0.2, 0.2]) { bar(x - 0.2 * s, y0, q, x + 0.2 * s, y1, q, 0.02); bar(x + q, y0, -0.2 * s, x + q, y1, 0.2 * s, 0.02); } }
    }
    for (const [y, z] of [[H, -0.2], [H, 0.2], [H + 1, -0.2], [H + 1, 0.2]]) bar(-width / 2, y, z, width / 2, y, z, 0.045);
    for (let k = 0; k < 18; k++) { const x0 = -width / 2 + k * width / 18, x1 = x0 + width / 18, s = k % 2; bar(x0, s ? H : H + 1, -0.2, x1, s ? H + 1 : H, -0.2, 0.02); }
    b.build(g, { cast: true, receive: false });
    for (const f of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(width - 1, 1.05), finish ? finishMat : gateMat); p.position.set(0, H + 0.5, 0.26 * f); if (f < 0) p.rotation.y = Math.PI; g.add(p); }
    for (const sd of [-1, 1]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), gateLed); l.position.set(sd * width / 2, H + 1.15, 0); g.add(l); }
    scene.add(g); g.visible = false;
    return g;
  }
  const gates = [];
  const ghost = new GhostSystem(scene);
  const raceCPs = [];
  let cpTrack = null;
  // kontrol noktaları ve kapılar seçili piste göre kurulur (pist değişince yeniden)
  function buildCPs() {
    if (cpTrack === M.paths.trackId) return;
    cpTrack = M.paths.trackId;
    for (const g of gates) scene.remove(g);
    gates.length = 0; raceCPs.length = 0;
    const P = M.paths.race;
    const NCP = Math.max(5, Math.round(P.len / 140));
    for (let k = 0; k < NCP; k++) {
      const s = (k / NCP) * P.len;
      const p = M.samplePath(P, s);
      raceCPs.push({ s, x: p.x, z: p.z, h: Math.atan2(p.dx, p.dz) });
      const gt = makeGate(18, k === 0);
      gt.position.set(p.x, 0, p.z); gt.rotation.y = Math.atan2(p.dx, p.dz);
      gates.push(gt);
    }
  }
  buildCPs();
  // Hedef işaretleri (taksi): ışık sütunu + yer halkası
  function makeBeacon(color) {
    const g = new THREE.Group();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 40, 24, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    beam.position.y = 20; g.add(beam);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3, 0.12, 6, 48), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.15; g.add(ring);
    scene.add(g); g.visible = false;
    return g;
  }
  const beaconPick = makeBeacon(new THREE.Color(2.5, 1.9, 0.2));
  const beaconDrop = makeBeacon(new THREE.Color(0.3, 2.5, 0.8));
  // Yolcu figürü
  const passenger = new THREE.Group();
  {
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.9, 4, 10), new THREE.MeshStandardMaterial({ color: 0x2f4b7c, roughness: 0.7 }));
    body.position.y = 0.95; passenger.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), new THREE.MeshStandardMaterial({ color: 0xd6a57c, roughness: 0.6 }));
    head.position.y = 1.72; passenger.add(head);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.55, 4, 6), body.material);
    arm.position.set(0.32, 1.65, 0); arm.rotation.z = -0.6; passenger.add(arm);
    passenger.userData.arm = arm;
    passenger.visible = false; scene.add(passenger);
  }
  // Yön oku (aracın üstünde)
  const guide = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.95, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.8, 0.15), toneMapped: false, transparent: true, opacity: 0.75, depthWrite: false }));
  guide.geometry.rotateX(Math.PI / 2); guide.visible = false; scene.add(guide);

  // ---------- menü ----------
  { const wa = weekly.add; weekly.add = (k, a = 1, best = false) => { wa(k, a, best); badges.add(k, a); weekly.dirty = true; if (k === 'nazar') badges.max('nazarAll', records.nazar.length); }; } // haftalık sayaçlar rozetleri de besler
  badges.init();
  UI.buildMenu(CAR_DEFS, settings, {
    change: () => { save(); goLabel(); },
    car: (d) => { stepCar(d); showGarageCar(); save(); if (!$('workshop').classList.contains('hidden')) renderWorkshop(); },
    time: () => applyTimeSetting(true),
    weather: () => applyTimeSetting(true),
    quality: () => { perf.scale = 1; perf.aoOff = perf.reflOff = perf.bloomOff = perf.shadowOff = false; applyQuality(); if (state === 'menu') setTimeout(() => warmCity(), 60); }, // yeni ayarın gölgelendiricileri menüdeyken hazırlansın
    go: () => goPressed(),
  });
  lvChip();
  UI.showRecords(records, badges.button() + weekly.html());
  showGarageCar();

  // ---------- TUNING ATÖLYESİ ----------
  function renderWorkshop() {
    const def = CAR_DEFS[settings.car];
    const t = getTune(def.id);
    const setT = (k, v) => { settings.tune[def.id] = { ...getTune(def.id), [k]: v }; save(); };
    $('wsMoney').textContent = '₺' + records.money.toLocaleString('tr-TR');
    $('wsCar').textContent = `${def.name} · ${def.tag}`;
    $('wsPerf').innerHTML = TUNE_ITEMS.map((it) => {
      const lv = t[it.key], next = lv + 1, cost = TUNE_COST[next];
      const can = next <= 3 && records.money >= cost;
      return `<div class="perf"><div><b>${it.icon} ${it.name}</b><small>${it.desc[lv]}${next <= 3 ? ` → ${it.desc[next]}` : ''}</small><div class="pips">${'●'.repeat(lv)}${'○'.repeat(3 - lv)}</div></div>` +
        `<button data-k="${it.key}" ${can ? '' : 'disabled'}>${next > 3 ? 'MAKS' : `Yükselt ₺${cost}`}</button></div>`;
    }).join('');
    $('wsPerf').querySelectorAll('button[data-k]').forEach((b) => b.onclick = () => {
      const k = b.dataset.k, lv = t[k], cost = TUNE_COST[lv + 1];
      if (lv >= 3 || records.money < cost) return;
      records.money -= cost; setT(k, lv + 1);
      audio.init(); audio.cash();
      UI.toast(`${TUNE_ITEMS.find((i) => i.key === k).name} seviye ${lv + 1}!`, 1200);
      renderWorkshop(); UI.showCar(def, settings.paints[def.id] ?? 0, (i) => { settings.paints[def.id] = i; garageCar.setPaint(def.paints[i]); save(); }, getTune(def.id)); UI.showRecords(records, badges.button() + weekly.html());
    });
    const sw = (el, list, cur, onPick) => {
      el.innerHTML = '';
      for (const [hex, name] of list) {
        const b = document.createElement('button');
        b.title = name; b.style.background = hex || 'repeating-linear-gradient(45deg,#333,#333 4px,#555 4px,#555 8px)';
        if (hex === cur) b.className = 'sel';
        b.onclick = () => { onPick(hex); renderWorkshop(); };
        el.appendChild(b);
      }
    };
    sw($('wsNeon'), NEONS, t.neon, (h) => { setT('neon', h); garageNeon(h); });
    sw($('wsRim'), RIMS, t.rim, (h) => { setT('rim', h); garageCar.setRim(h); });
    if (document.activeElement !== $('wsPlate')) { $('wsPlate').value = settings.plate || '34 IST 34'; }
    { const own = records.wraps || (records.wraps = []), el = $('wsWrap'); el.innerHTML = '';
      for (const [id, name, cost] of WRAPS) { const b = document.createElement('button'), has = !cost || own.includes(id); b.innerHTML = has ? name : `${name} <small>₺${cost}</small>`; if ((t.wrap || '') === id) b.className = 'sel'; b.disabled = !has && records.money < cost;
        b.onclick = () => { if (!has) { if (records.money < cost) return; records.money -= cost; own.push(id); audio.init(); audio.cash(); UI.toast(`${name} kaplaması alındı`, 1300); } if (id === 'cini' && t.wrapCol === '#f4f4f0') setT('wrapCol', '#0f4c9c'); setT('wrap', id); setWrap(garageCar, id, getTune(CAR_DEFS[settings.car].id).wrapCol); renderWorkshop(); UI.showRecords(records, badges.button() + weekly.html()); }; el.appendChild(b); }
      $('wsWrapColRow').classList.toggle('hidden', !t.wrap); }
    sw($('wsWrapCol'), WRAP_COLORS, t.wrapCol, (h) => { setT('wrapCol', h); setWrap(garageCar, t.wrap, h); });
    const tintEl = $('wsTint'); tintEl.innerHTML = '';
    ['Açık', 'Orta', 'Koyu'].forEach((n, i) => {
      const b = document.createElement('button'); b.textContent = n; if (t.tint === i) b.className = 'sel';
      b.onclick = () => { setT('tint', i); garageCar.setTint(i); renderWorkshop(); };
      tintEl.appendChild(b);
    });
  }
  // Plaka kutusu: yazarken oyun kısayolları (P, M, R…) çalışmaz
  { const pl = $('wsPlate'), msg = $('wsPlateMsg'), commit = () => { const p = parsePlate(pl.value); if (!p) { msg.textContent = 'Geçersiz. Örnek: 34 ABC 123 (il 01-81, Türkçe harf ve Q, W, X yok)'; msg.className = 'bad'; return; } settings.plate = p; pl.value = p; msg.textContent = 'Plaka takıldı ✓'; msg.className = 'ok'; save(); applyPlate(garageCar); };
    for (const e of ['keydown', 'keyup', 'keypress']) pl.addEventListener(e, (ev) => { ev.stopPropagation(); if (e === 'keydown' && ev.key === 'Enter') { commit(); pl.blur(); } });
    pl.addEventListener('focus', () => { input.keys.clear(); }); $('wsPlateOk').onclick = commit; }
  $('wsBtn').onclick = () => { renderWorkshop(); $('workshop').classList.remove('hidden'); };
  $('wsClose').onclick = () => { $('workshop').classList.add('hidden'); UI.showRecords(records, badges.button() + weekly.html()); };

  // Dokunmatik düğmeler
  if (touch) {
    input.bindSteer($('tLeft'), $('tRight'));
    input.bindPedal($('tGas'), 'gas'); input.bindPedal($('tBrake'), 'brake');
    input.bindButton($('tHand'), 'hand'); input.bindButton($('tNitro'), 'nitro');
  }
  // Tam ekran (destekleyen tarayıcılarda; çerçeve izin vermezse sessizce geç)
  const fsOk = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
  if (touch && fsOk) $('fsBtn').classList.remove('hidden');
  $('fsBtn').onclick = () => {
    try {
      const el = document.documentElement;
      if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else {
        const r = (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
        if (r && r.then) r.then(() => { try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}); } catch (_) {} }).catch(() => UI.toast('Tam ekran bu görünümde desteklenmiyor', 1500));
      }
    } catch (e) { UI.toast('Tam ekran bu görünümde desteklenmiyor', 1500); }
  };
  $('pauseBtn').onclick = () => togglePause();
  $('camBtn').onclick = () => cycleCam();
  $('resumeBtn').onclick = () => togglePause(false);
  $('photoBtn').onclick = () => enterPhoto();
  $('photoExit').onclick = () => exitPhoto();
  $('photoShot').onclick = () => savePhoto();
  acts.onScore = (board, v) => { if (['drift', 'jump', 'time', 'race', 'escape'].includes(board)) lb.submit(board, v, player ? player.def.id : 'gt'); else weekly.add(board, v); };
  $('records').addEventListener('click', (e) => {
    if (e.target.closest('#lbBtn')) { lb.render($('lb')); $('lb').classList.remove('hidden'); }
    if (e.target.closest('#bdBtn')) { badges.render($('badges')); $('badges').classList.remove('hidden'); }
    if (e.target.closest('#recClose')) document.body.classList.remove('showRec');
  });
  $('recBtn').onclick = () => document.body.classList.toggle('showRec');
  $('photoClose').onclick = () => $('photoOut').classList.add('hidden');
  // Claude içindeki görüntüleyicide dosya kaydetme izin isteyerek yapılır; GitHub Pages'te normal indirme bağlantısı çalışır
  let dlApi = null;
  try { if (window.claude && typeof window.claude.use === 'function') window.claude.use('downloads').then((a) => { dlApi = a; }).catch(() => {}); } catch (e) { /* yok */ }
  $('photoDl').onclick = (e) => {
    if (!dlApi) return;
    e.preventDefault();
    const url = $('photoImg').src, b64 = url.split(',')[1] || '';
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    dlApi.save({ filename: 'istanbul-rush.jpg', data: bytes })
      .then(() => UI.toast('Fotoğraf kaydedildi', 1800))
      .catch((err) => { if (err && err.code !== 'declined') UI.toast(err && err.code === 'host_unavailable' ? 'Bu uygulama dosya kaydedemiyor: görsele basılı tut' : 'Kaydedilemedi: görsele basılı tutup kaydet', 2600); });
  };
  $('photoFilters').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; photo.filter = FILTERS[+b.dataset.i]; [...$('photoFilters').children].forEach((c) => c.classList.toggle('on', c === b)); };
  input.on('radio', () => { const n = radio.next(); UI.toast('📻 ' + n, 1400); cockpit.setStationName && cockpit.setStationName(radio.on ? n : 'Radyo kapalı'); });
  $('radioBtn').onclick = () => input.emit('radio');
  input.on('photo', () => { if (crash.on || G.duo) return; if (state === 'photo') exitPhoto(); else if (state === 'play' || state === 'paused') enterPhoto(); });
  $('restartBtn').onclick = () => { togglePause(false); startRun(G.event || null); };
  $('garageBtn').onclick = () => { togglePause(false); toGarage(); };
  $('againBtn').onclick = () => { $('results').classList.add('hidden'); startRun(G.event); };
  $('resCareerBtn').onclick = () => { $('results').classList.add('hidden'); toGarage(); openCareer(); };
  $('resNext').onclick = () => { $('results').classList.add('hidden'); const st = G.nextStage; if (st) startRun(stageEvent(st)); };
  $('resStages').onclick = () => { $('results').classList.add('hidden'); toGarage(); openLevels(); };
  $('lvChip').onclick = () => openLevels();
  $('resGarageBtn').onclick = () => { $('results').classList.add('hidden'); toGarage(); };
  $('muteBtn').onclick = () => { audio.setMuted(!audio.muted); $('muteBtn').textContent = 'Ses: ' + (audio.muted ? 'Kapalı' : 'Açık'); };
  $('rotateOk').onclick = () => { settings.portraitOk = true; save(); document.body.classList.add('portraitOk'); };
  document.body.classList.toggle('portraitOk', !!settings.portraitOk);
  $('pauseKeys').innerHTML = touch ? 'Dokunmatik: ◀ ▶ direksiyon · GAZ · FREN · EL FRENİ · NİTRO' : 'W/S gaz-fren · A/D direksiyon · Boşluk el freni · Shift nitro · Z yarım gaz · E/Q vites (elle) · C kamera · R yola dön';
  // Elle vites
  function shiftGear(dir) {
    if (state !== 'play' || !player || crash.on || !input.enabled || !settings.ctl.manual) return;
    const v = player.veh; if (v.def.noGear) { UI.toast('Bu araçta vites yok, tek kademeli', 1400); return; }
    const r = v.shift(dir);
    if (r === 'high') UI.toast('Devir çok yüksek, önce yavaşla', 900);
    else if (r === 'perfect' && input.state.throttle > 0.5 && performance.now() - (shiftGear.t || 0) > 1500) { shiftGear.t = performance.now(); v.nitro = Math.min(1, v.nitro + 0.04); UI.toast('Mükemmel vites · +nitro', 800); }
    if (r && r !== 'high') { try { navigator.vibrate && navigator.vibrate(12); } catch (_) {} }
  }
  input.on('gearUp', () => shiftGear(1)); input.on('gearDown', () => shiftGear(-1));
  for (const [id, d] of [['gUp', 1], ['gDown', -1]]) $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); shiftGear(d); });
  input.on('camera', () => cycleCam());
  // Esc önce üstteki pencereyi kapatır; mola ekranının üstünde ayarlar açıkken oyun arkadan başlamasın
  addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' && e.code !== 'KeyP') return;
    const top = [['tiltHelp', 'thClose'], ['photoOut', 'photoClose'], ['lb', 'lbClose'], ['badges', 'bdClose'], ['settingsOv', 'setClose'], ['workshop', 'wsClose'], ['career', 'careerClose'], ['levels', 'lvClose'], ['duoStart', 'duoCancel']]
      .find(([o, c]) => $(o) && !$(o).classList.contains('hidden') && $(c));
    if (!top || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '') && e.code === 'KeyP') return;
    e.stopImmediatePropagation(); e.preventDefault(); $(top[1]).click();
  }, true);
  // Sekme ya da uygulama arka plana gidince: kaydet, mola ver, sesi sustur
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { save(); if (state === 'play') togglePause(true); audio.sleep(); } else audio.wake();
  });
  addEventListener('pagehide', save);
  addEventListener('pointerdown', () => audio.wake(), { passive: true });
  // Ekran kartı bağlantısı koparsa siyah ekranda bırakma
  canvas.addEventListener('webglcontextlost', () => { save(); if (state === 'play') togglePause(true); audio.sleep(); $('crashLost').classList.remove('hidden'); });
  $('clReload').onclick = () => location.reload();
  input.on('pause', () => { if (state === 'photo') exitPhoto(); else if (state === 'play' || state === 'paused') togglePause(); });
  input.on('reset', () => { if (state === 'play') respawn(); });
  input.on('mute', () => $('muteBtn').click());
  // Garajda sürükleyerek aracı döndür
  canvas.setAttribute('tabindex', '-1');
  canvas.addEventListener('pointerdown', (e) => { try { canvas.focus({ preventScroll: true }); } catch (_) {} if (state !== 'menu') return; try { canvas.setPointerCapture(e.pointerId); } catch (_) {} gv.down(e); });
  canvas.addEventListener('dragstart', (e) => e.preventDefault());
  addEventListener('pointermove', (e) => { if (state === 'menu') gv.move(e); });
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, (e) => gv.up(e, ev === 'pointerup'));
  // Tekerlek yakınlaştırır; dizüstü dokunmatik yüzeyinde iki parmakla sağa sola kaydırınca araç döner
  canvas.addEventListener('wheel', (e) => {
    if (state !== 'menu') return; e.preventDefault(); gv.idle = 0; gv.auto = false; gv.aim = null;
    const x = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
    if (Math.abs(x) > Math.abs(e.deltaY) || e.shiftKey) { garageRot -= clamp(x, -120, 120) * 0.006; gv.vel = 0; } else if (e.deltaY) gv.zoom = clamp(gv.zoom * (1 + Math.sign(e.deltaY) * 0.07), 0.38, 1.35);
  }, { passive: false });
  // Çevirme: ok tuşları / A-D ve ⟲ ⟳ düğmeleri basılı tutulur
  const spin = (d) => { gv.hold = d; gv.idle = 0; if (d) { gv.auto = false; gv.aim = null; gv.vel = 0; } };
  const spinKey = (c) => (c === 'ArrowLeft' || c === 'KeyA' ? -1 : c === 'ArrowRight' || c === 'KeyD' ? 1 : 0);
  addEventListener('keydown', (e) => {
    if (state !== 'menu' || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '') || document.querySelector('.overlay:not(.hidden)')) return;
    if (e.code === 'Escape' && gv.inspect) setInspect(false);
    const d = spinKey(e.code); if (d) spin(d);
  });
  addEventListener('keyup', (e) => { if (spinKey(e.code)) spin(0); });
  addEventListener('blur', () => spin(0));
  for (const [id, d] of [['cbL', -1], ['cbR', 1]]) {
    const b = $(id);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (_) {} spin(d); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => spin(0));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('click', (e) => { if (!e.detail) { gv.auto = false; gv.aim = garageRot + d * 0.8; } }); // klavye ve ekran okuyucu
  }

  // ---------- Garajda inceleme: parmakla çevir, yakınlaş, kapı/kaput/bagaj aç ----------
  // parça açılınca araç o tarafını kameraya döner
  const PART_AIM = { doorL: -0.42, doorR: 1.52, hood: 0.95, trunk: 3.2 };
  function carBarSync() {
    const o = garageCar && garageCar.open;
    for (const [id, list] of Object.entries(PART_BTN)) {
      const have = !!o && list.some((p) => o.has(p)), on = have && list.some((p) => o.isOpen(p));
      $(id).classList.toggle('hidden', !have); $(id).classList.toggle('on', on); $(id).setAttribute('aria-pressed', on);
    }
  }
  function partToggle(list, on, aim = true) {
    const o = garageCar && garageCar.open; if (!o) return;
    audio.init();
    list = list.filter((p) => o.has(p));
    const v = on ?? !list.some((p) => o.isOpen(p));
    let ch = false;
    for (const p of list) if (o.isOpen(p) !== v) { o.toggle(p, v); ch = true; }
    if (ch && v) { audio.doorOpen(); if (aim) gv.aim = PART_AIM[list[0]]; }
    gv.vel = 0; gv.idle = 0; carBarSync();
  }
  function setInspect(on) {
    gv.inspect = on; document.body.classList.toggle('inspect', on); gv.zoom = 1; gv.idle = 0; if (!on) gv.el = 0;
    $('cbView').textContent = on ? '✕ Kapat' : '⤢ İncele'; placeCarBar();
  }
  function placeCarBar() {
    const b = document.querySelector('.mbottom').getBoundingClientRect(), bar = $('carBar');
    if (gv.inspect || !b.height || innerHeight <= 520) { bar.style.left = bar.style.bottom = ''; return; }
    bar.style.left = b.left + b.width / 2 + 'px'; bar.style.bottom = innerHeight - b.top + 10 + 'px';
  }
  for (const [id, list] of Object.entries(PART_BTN)) $(id).onclick = () => partToggle(list);
  if (!touch) $('cbZoom').textContent = 'Tekerlek: yakınlaş';
  $('cbPrev').onclick = () => $('prevCar').click(); $('cbNext').onclick = () => $('nextCar').click();
  $('cbView').onclick = () => setInspect(!gv.inspect);
  if (window.ResizeObserver) new ResizeObserver(placeCarBar).observe(document.querySelector('.mbottom'));
  addEventListener('resize', placeCarBar);

  const CAM_NAMES = ['Takip kamerası', 'Uzak kamera', 'Kokpit kamerası', 'Kaput kamerası', 'Sinematik kamera'];
  const camName = () => (player && player.def.bike && cam.mode === 2 ? 'Sürücü gözü' : player && player.def.bike && cam.mode === 3 ? 'Far kamerası' : CAM_NAMES[cam.mode]);
  function cycleCam() { if (G.duo) { for (const s of G.duo.cams) s.mode = s.mode ? 0 : 1; return; } if (G.ride) { G.ride.view = 1 - G.ride.view; if (G.ride.view) snapChase(); return; } cam.mode = (cam.mode + 1) % CAM_NAMES.length; settings.cam = cam.mode; save(); UI.toast(camName(), 900); }
  function togglePause(force) {
    const p = force !== undefined ? force : state === 'play';
    if (p && state === 'play') {
      state = 'paused'; $('pause').classList.remove('hidden'); audio.stopAll(); input.enabled = false;
      $('perfInfo').textContent = `Performans: ${Math.round(perf.fps)} FPS · çözünürlük %${Math.round(perf.scale * 100)}${perf.reflOff ? ' · canlı yansıma kapalı' : ''}${perf.bloomOff ? ' · parlama kapalı' : ''}${perf.shadowOff ? ' · gölge kapalı' : ''}`;
    }
    else if (!p && state === 'paused') { state = 'play'; $('pause').classList.add('hidden'); input.enabled = true; }
  }

  function toGarage() {
    crashStop(); $('deadBox').classList.add('hidden'); $('results').classList.add('hidden');
    state = 'menu';
    $('hud').classList.add('hidden'); $('menu').classList.remove('hidden');
    document.body.classList.remove('playing');
    audio.stopAll(); audio.horn(false); lvChip();
    UI.showRecords(records, badges.button() + weekly.html());
    clearRun();
    if (G0.envOverride) { G0.envOverride = false; applyTimeSetting(true); }
    showGarageCar();
  }
  function clearRun() {
    UI.lights(0); document.body.classList.remove('intro'); G.fin = false; G.kind = null; G.out = null;
    rideEnd(); G.rideOff = false; duoEnd();
    for (const r of racers) { scene.remove(r.car.group); disposeCar(r.car); }
    racers = [];
    gates.forEach((g) => (g.visible = false));
    traffic.setEnabled(true); if (player) courierBox(player.car, false); G.shift = G.cup = null;
    beaconPick.visible = beaconDrop.visible = passenger.visible = guide.visible = false;
    $('board').classList.add('hidden');
    police.stop();
    acts.setVisible(false);
    ghost.hide(); ghost.rec = null;
  }

  // ---------- SEVİYELER ----------
  function lvChip() { const i = driver.info(); $('lvChip').innerHTML = `<b>${i.level}</b><span>${i.rank}<u><s style="width:${Math.round(i.frac * 100)}%"></s></u></span><em>★ ${LV.totalStars(records)}</em>`; }
  const stageEvent = (st) => ({ stage: st, club: { name: LV.LEAGUES[st.league].name, boss: st.boss }, ev: { id: 'lv' + st.n, type: LV.modeOf(st), laps: st.laps, skill: st.skill - LV.ease(records, st.n), track: st.track, time: st.time || 'day', weather: st.weather || 'clear', boss: !!st.boss, title: st.title } });
  function openLevels() {
    const def = CAR_DEFS[settings.car];
    LV.renderStages($('levels'), records, driver.info(), tunedStats(def, getTune(def.id)).maxSpeed, (st) => {
      $('levels').classList.add('hidden'); startRun(stageEvent(st));
    });
    $('levels').classList.remove('hidden');
  }
  // Bölüm sonucu: yıldız, ödül, sonraki bölüm
  function stageFinish(r, detail) {
    const st = G.event.stage, s = LV.starsFor(st, r, player.veh.s.maxSpeed), q = LV.settle(records, st, s); G.nextStage = s ? LV.STAGES[st.n] || null : null;
    records.money += q.pay; driver.add(20 + s * 40, s ? 'Bölüm yıldızı' : 'Deneme'); if (s && G.mode === 'race' && r.pos === 1) weekly.add('raceWin', 1); save();
    const goals = LV.goalText(st, player.veh.s.maxSpeed);
    openResultsIn(s ? (st.final && s ? 'BOĞAZ KRALI SENSİN! 👑' : st.boss ? `${st.boss} yenildi! 🏆` : 'Bölüm geçildi!') : 'Geçemedin 😤', `${LV.starHtml(s)}<b>Bölüm ${st.n} · ${st.title}</b><br>${detail}<br>${s < 3 ? `Sıradaki yıldız: ${goals[s]}` : 'Üç yıldızın üçü de sende!'}${q.pay ? `<br>Ödül: <b>₺${q.pay}</b>` : ''}${q.next ? `<br>🔓 Açıldı: <b>Bölüm ${q.next.n} · ${q.next.title}</b>` : ''}${!s && LV.ease(records, st.n) ? '<br>Bir dahaki denemede rakipler biraz yavaşlayacak' : ''}`);
  }
  // ---------- SONUÇ EKRANI ----------
  const openResultsIn = (title, body, ms = 2600) => setTimeout(() => openResults(title, body), ms);
  function openResults(title, body) {
    if (state !== 'play') return; state = 'results'; save(); $('resTitle').textContent = title; $('resBody').innerHTML = body; const st = G.event && G.event.stage;
    $('resCareerBtn').classList.toggle('hidden', !G.event || !!st); $('resStages').classList.toggle('hidden', !st); $('resNext').classList.toggle('hidden', !(st && G.nextStage)); $('againBtn').classList.toggle('pri', !(st && G.nextStage)); if (st && G.nextStage) $('resNext').textContent = `Bölüm ${G.nextStage.n} ▸`;
    // TP dökümü ve dolan seviye çubuğu
    const X = $('resXp'), a = levelInfo(driver.start), b = driver.info(), list = Object.entries(driver.log).map(([k, v]) => [k, Math.round(v)]).filter((q) => q[1] > 0).sort((p, q) => q[1] - p[1]).slice(0, 4), up = b.level - a.level; X.classList.toggle('hidden', !!G.duo || !driver.gained());
    X.innerHTML = `<div><b class="rxL">${b.level}</b><span><strong>${b.rank}</strong><u><s style="width:${up ? 0 : Math.round(a.frac * 100)}%"></s></u></span><em>+${driver.gained()} TP</em></div>${up ? `<p class="rxU">SEVİYE ATLADIN! ${a.level} ▸ ${b.level}</p>` : ''}<p>${list.map(([k, v]) => `${k} +${v}`).join(' · ')}</p>`;
    requestAnimationFrame(() => requestAnimationFrame(() => { const q = X.querySelector('s'); if (q) q.style.width = Math.round(b.frac * 100) + '%'; }));
    $('results').classList.remove('hidden'); $('bdPop').classList.remove('show'); audio.stopAll();
  }

  // ---------- KARİYER ----------
  function goPressed() {
    if (settings.mode === 'levels') { openLevels(); return; }
    if (settings.mode === 'career') { openCareer(); return; }
    // telefonda eğerek sürüş varsayılan: ilk SÜR dokunuşunda bir kez dene, sensör yoksa sessizce tuşlarla devam et
    if (touch && !settings.tiltTried) { settings.tiltTried = true; setTilt(true, true); }
    if (settings.mode === 'duo') { duoMenu(); return; }
    startRun();
  }
  function openCareer() {
    const def = CAR_DEFS[settings.car];
    renderCareer($('career'), records, tunedStats(def, getTune(def.id)).maxSpeed, (id) => {
      $('career').classList.add('hidden'); startRun(findEvent(id));
    });
    $('career').classList.remove('hidden');
  }
  // Etkinlik sonucu: kayıt ve ödül; sonuç başlığı ve satırları döner
  function careerFinish(success, detail) {
    const { club, ev } = G.event;
    if (!records.career) records.career = {};
    const first = success && !records.career[ev.id];
    let title = success ? (ev.boss ? `${club.boss} yenildi! 🏆` : 'Etkinlik tamam! ✅') : 'Başaramadın 😤';
    const lines = [`<b>${club.name} Kulübü</b> · ${ev.title}`, detail];
    if (success) {
      records.career[ev.id] = 1;
      const pay = first ? ev.reward : Math.round(ev.reward * 0.25);
      records.money += pay;
      lines.push(`Kariyer ödülü: <b>₺${pay}</b>${first ? '' : ' (tekrar)'}`);
      if (first && ev.boss) {
        const i = CLUBS.indexOf(club);
        if (CLUBS[i + 1]) lines.push(`Sıradaki kulüp: <b>${CLUBS[i + 1].name}</b>`);
        if (club.bonus) { records.money += club.bonus; lines.push(`Patron primi: <b>₺${club.bonus}</b>`); }
      }
      if (first && ev.final) title = 'BOĞAZ KRALI SENSİN! 👑';
    } else lines.push('Tekrar dene: daha erken fren, virajdan erken gaz');
    save();
    return { title, body: lines.join('<br>') };
  }

  // Oyuncu aracı: model, ışıklar, egzoz alevi, far huzmesi, gölge ve hasar izleri
  function makePlayer(def, paintHex, second = false) {
      const car = buildCar(def, { paint: paintHex, uniqueWheels: (second ? 'p2-' : 'player-') + def.id, tint: getTune(def.id).tint });
      // Oyuncuya özel ışık malzemeleri (fren lambası vb.)
      const S = carMaterials();
      const tailM = (def.bike ? S.tail : S.tailC).clone(), headM = (def.bike ? S.head : S.headC).clone();
      car.lights.tail.forEach((m) => (m.material = tailM));
      car.lights.head.forEach((m) => (m.material = headM));
      car.optimize();
      const flames = car.lights.exhaust.map((p) => { const f = makeFlame(); f.position.copy(p); f.visible = false; car.visual.add(f); return f; });
      // Gece far huzmesi (hacimsel ışık hissi)
      const beamGeo = new THREE.ConeGeometry(3.0, 18, 32, 1, true); beamGeo.translate(0, -9, 0); beamGeo.rotateX(-Math.PI / 2);
      const beamMat = makeBeamMaterial();
      const beams = [-1, 1].map((sx) => { const b = new THREE.Mesh(beamGeo, beamMat); b.position.set(sx * (def.bike ? 0.06 : def.Wd * 0.32), 0.7, def.L / 2 - 0.05); b.rotation.x = 0.07; car.group.add(b); return b; });
      if (!second) world.reflect.hide = world.reflect.hide.filter((o) => !o.userData.beam); for (const b of beams) { b.userData.beam = true; world.reflect.hide.push(b); }
      const spot = new THREE.SpotLight(0xfff1dc, 0, 90, 0.5, 0.45, 1.1);
      spot.position.set(0, 0.8, def.L / 2); spot.target.position.set(0, 0, def.L / 2 + 25);
      if (!second) car.group.add(spot, spot.target); // ikinci oyuncu gerçek spot eklemez: ışık sayısı değişip gölgelendiriciler yeniden derlenmesin
      const shadowBlob = new THREE.Mesh(new THREE.PlaneGeometry(def.Wd * (def.bike ? 1.1 : 1.42), def.L * 1.2), new THREE.MeshBasicMaterial({ map: T.makeCarShadow(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
      shadowBlob.rotation.x = -Math.PI / 2; shadowBlob.position.y = 0.05; shadowBlob.material.transparent = true; car.group.add(shadowBlob);
      car.group.traverse((o) => { if (o.isMesh && o !== shadowBlob) o.castShadow = true; });
      scene.add(car.group);
      const p = { car, def, paint: paintHex, veh: new Vehicle(def), tailM, headM, flames, spot, beamMat, shadowBlob, setNeon: addNeon(car, def, second) };
      p.dfx = createDamageFX(car, def); return p;
  }
  const TRACKN = LV.TNAME, LAPSTXT = (m) => m === 'race' ? `${G.laps} tur · ${racers.length} rakip` : m === 'drift' ? '90 saniye' : 'Tek tur, en iyi süre';
  // ---------- oyunu başlat ----------
  let starting = false;
  async function startRun(evInfo = null) {
    if (starting) return; audio.init();
    { // şehir daha hazır değilse kısa bir yükleme ekranı göster, hazır olunca başla
      const key = warmKey(!evInfo && settings.mode === 'duo'); if (!warm.done[key]) { starting = true; warm.show = true; setLoad(warm.frac, 'Şehir hazırlanıyor…'); $('loading').classList.remove('hidden'); try { await Promise.race([warmCity(key), new Promise((r) => setTimeout(r, 45000))]); } finally { starting = false; warm.show = false; $('loading').classList.add('hidden'); } }
    }
    crashStop(); $('deadBox').classList.add('hidden');
    clearRun();
    G.event = evInfo; const stage = evInfo && evInfo.stage; G.kind = stage ? stage.kind : null; G.nextStage = null; G.hits = 0; driver.begin();
    // kurye motorla, drift yarışması arabayla yapılır: uygun değilse garajdaki seçimi değiştirmeden uygun araç verilir
    const wantBike = !evInfo && settings.mode === 'kurye' ? true : (evInfo ? evInfo.ev.type : settings.mode) === 'drift' ? false : null, picked = CAR_DEFS[settings.car];
    const def = wantBike == null || !!picked.bike === wantBike ? picked : CAR_DEFS.find((d) => !!d.bike === wantBike && (wantBike ? d.id === 'marti' : true));
    if (def !== picked) setTimeout(() => UI.toast(`${wantBike ? 'Kurye işi motorla olur' : 'Drift yarışması arabayla olur'}: ${def.name} hazır`, 2600), 3400);
    const pi = settings.paints[def.id] ?? 0;
    if (!player || player.def !== def || player.paint !== def.paints[pi]) {
      if (player) { scene.remove(player.car.group); disposeCar(player.car); }
      player = makePlayer(def, def.paints[pi]);
    }
    applyLook(player.car, def, player.setNeon);
    const veh = player.veh;
    veh.s = tunedStats(def, getTune(def.id));
    veh.gripMul = settings.weather === 'storm' ? 0.74 : settings.weather === 'rain' ? 0.8 : settings.weather === 'snow' ? 0.6 : settings.weather === 'fog' ? 0.95 : settings.weather === 'lodos' ? 0.97 : 1;
    const mode = evInfo ? evInfo.ev.type : settings.mode === 'career' || settings.mode === 'levels' ? 'free' : settings.mode;
    const ev = evInfo ? evInfo.ev : null;
    // pist: kariyer etkinliği kendi pistini, diğerleri menüdeki seçimi kullanır
    G.track = onTrack(mode) ? ((ev && ev.track) || (ev ? 'bogaz' : settings.track) || 'bogaz') : 'bogaz';
    // Etkinliğe özel hava ve saat
    if (ev && (ev.weather || ev.time)) { world.applyTime(ev.time || (settings.time === 'cycle' ? 'sunset' : settings.time), ev.weather || settings.weather); G0.envOverride = true; }
    else if (G0.envOverride) { G0.envOverride = false; applyTimeSetting(true); }
    const wx = (ev && ev.weather) || settings.weather;
    veh.gripMul = wx === 'storm' ? 0.74 : wx === 'rain' ? 0.8 : wx === 'snow' ? 0.6 : wx === 'fog' ? 0.95 : wx === 'lodos' ? 0.97 : 1;
    if (wx === 'lodos') setTimeout(() => UI.toast('🌬️ Lodos esiyor: köprülerde yan rüzgâr, sahilde dalga', 2600), 900);
    G.laps = (ev && ev.laps) || ((mode === 'race' || mode === 'duo') && G.track === 'yarimada' ? 4 : LAPS[mode]) || 1;
    G.taxiRides = 0;
    G.mode = mode; G.t = 0; G.lap = 0; G.cpNext = 1; G.sHint = 0; G.prevS = 0; G.finished = false;
    G.drift = 0; G.driftBank = 0; G.driftIdle = 0; G.totalDrift = 0; G.wrongT = 0; G.stuck = 0;
    G.taxi = null; G.shift = null; G.cup = null; G.target = null; G.countdown = 0; G.wreckT = 0;
    traffic.setEnabled(mode !== 'drift' && mode !== 'duo' && !(mode === 'race' || mode === 'time') || G.kind === 'traffic' || (settings.ctl.raceTraffic && !stage && (mode === 'race' || mode === 'time'))); courierBox(player.car, mode === 'kurye');
    Vehicle.groundAt = mode === 'free' ? acts.groundAt : null;
    traffic.groundAt = Vehicle.groundAt;
    veh.y = 0; veh.vy = 0; veh.air = false; veh.landed = null;
    veh.assist = { abs: settings.ctl.abs, esc: settings.ctl.esc, drift: settings.ctl.driftAssist, manual: settings.ctl.manual };
    tut.on = false; $('tut').classList.add('hidden'); setTimeout(() => { if (state === 'play') tutStart(); }, 400);
    veh.fuel = 1; veh.limp = false; G.fuelWarned = false; G.stationT = 0; G.sigPrev = new Map();
    $('fuel').classList.toggle('hidden', !(mode === 'free' || mode === 'taxi'));
    veh.damage = 0; // garajdan çıkışta araç tamirli
    skid.clear();
    M.setTrack(G.track); buildCPs(); ghost.setTrack(G.track);
    // yarımada pistinde tramvay Beyazıt'ta park eder (pistin Divanyolu bölümünü kapatmasın)
    if (tramway.ok) tramway.setHold(G.track === 'yarimada');
    if (onTrack(mode)) {
      const P = M.paths.race;
      const sp = M.samplePath(P, 0, mode === 'race' ? 2.6 : mode === 'duo' ? -2.4 : 0);
      veh.reset(sp.x, sp.z, Math.atan2(sp.dx, sp.dz));
      if (mode === 'race') {
        // başlangıç dizilişi: oyuncu en arkada, en güçlü rakip en önde
        const nR = stage ? LV.rivalsOf(stage, settings.quality === 'low' ? 3 : touch ? 4 : 5) : settings.quality === 'low' ? 3 : touch ? 4 : 5, grid = (G.kind === 'duel' ? [RIVALS[4]] : RIVALS.slice(0, nR)).sort((a, b) => a.skill - b.skill);
        for (const [gi, r] of grid.entries()) {
          const d = CAR_DEFS.find((c) => c.id === r.def);
          const rc = new Racer(scene, d, r.hex, r.lat, r.skill, r.name);
          // rakipler oyuncunun aracına göre dengelenir
          const sk = G.kind === 'duel' ? ev.skill : ev ? ev.skill + (r.skill - 0.95) : r.skill;
          if (ev && ev.boss && gi === grid.length - 1) rc.name = G.event.club.boss;
          rc.veh.s = { ...d.stats, maxSpeed: def.stats.maxSpeed * sk, accel: def.stats.accel * (0.9 + sk * 0.1), grip: Math.max(d.stats.grip, def.stats.grip) * (ev ? Math.min(1.08, 0.94 + sk * 0.1) : 1) };
          rc.veh.gripMul = veh.gripMul;
          const gl = gi % 2 ? 2.6 : -2.6; rc.place(4 + Math.floor((gi + 1) / 2) * 11 + (gi % 2 ? -4 : 0), gl); rc.lateral = [-1.8, 1.8, 0, -0.9, 0.9][gi];
          racers.push(rc);
        }
        $('board').innerHTML = ''; $('board').classList.remove('hidden'); G.elimT = LV.ELIM_T; G.out = []; G.posShown = null; G.posT = 0; G.grid = racers.length + 1;
      }
      if (mode === 'time') { ghost.startRecording(def, def.paints[pi]); ghost.show(); }
      if (mode === 'drift') { G.cup = createCup(P, RIVALS.slice(0, 3)); if (stage) for (const r of G.cup.rivals) r.final = Math.round(r.final * stage.skill / 10) * 10; $('board').innerHTML = ''; $('board').classList.remove('hidden'); }
      G.countdown = mode === 'duo' ? 3.6 : 6.0; G.fin = false; // ilk 2,4 saniye tanıtım kamerası
      input.enabled = false;
      if (mode === 'duo') duoBegin(P);
    } else {
      G.lastGood = null; // önceki sürüşün konumuna geri atmasın
      const sp = M.routeSpawn(ev ? 'sahil' : settings.route || 'sahil');
      veh.reset(sp.x, sp.z, sp.heading);
      input.enabled = true;
      if (mode === 'taxi') newPassenger();
      if (mode === 'kurye') { G.shift = createShift(veh.x, veh.z); shiftTarget(); }
      if (mode === 'police') {
        police.start(veh); if (ev && ev.heat) police.heat = ev.heat;
        police.onHeat = (h) => { UI.flash(`ARANMA ${'★'.repeat(h)}`, h >= 3 ? 'Barikatlar kuruluyor!' : 'Daha fazla polis geliyor', 1800); audio.fail(); };
        police.onBlock = () => UI.toast('🚧 Önünde barikat var! Etrafından dolaş', 2200);
      }
      acts.setVisible(mode === 'free');
    }
    cam.h = veh.h;
    cam.pos.set(veh.x - Math.sin(veh.h) * 8, 4, veh.z - Math.cos(veh.h) * 8);
    if (gv.inspect) setInspect(false);
    $('menu').classList.add('hidden'); $('hud').classList.remove('hidden');
    $('touch').classList.toggle('hidden', !touch);
    document.body.classList.add('playing');
    state = 'play';
    perf.warm = 0; perf.t = 0; perf.n = 0;
    try { canvas.focus({ preventScroll: true }); window.focus(); } catch (_) {}
    if (G.duo) UI.flash('', '', 1); else if (G.countdown > 0) UI.flash(stage ? stage.title : TRACKN[G.track], stage ? `${LV.KINDS[stage.kind][1]} · ${LV.goalText(stage, veh.s.maxSpeed)[0]}` : LAPSTXT(mode), 0);
    else UI.flash(UI.MODES.find((m) => m.id === mode).name, mode === 'police' ? 'Polis peşinde! 150 m uzaklaş ve izini kaybettir' : mode === 'kurye' ? 'Sarı ışıktaki lokantaya git, dur ve paketi al' : touch ? (mode === 'taxi' ? 'Sarı ışıktaki yolcuyu al · GAZ ile ilerle' : 'Sağdaki GAZ ile ilerle · ◀ ▶ ile dön') : 'W / ↑ gaz · A D direksiyon · Boşluk drift · Shift nitro', 3200);
    G.hintT = 0; G.hinted = false;
  }

  // ---------- GÜN DÖNGÜSÜ ----------
  function applyTimeSetting(force) {
    if (settings.time === 'cycle') world.applyCycle(G0.hour, settings.weather, force);
    else world.applyTime(settings.time, settings.weather);
  }
  let cycleAcc = 0;
  function updateCycle(dt) {
    if (settings.time !== 'cycle') return;
    G0.hour = (G0.hour + dt * 24 / (12 * 60)) % 24; // 12 dakikada bir gün
    cycleAcc += dt;
    if (cycleAcc > 0.5) { cycleAcc = 0; world.applyCycle(G0.hour, settings.weather, false); }
  }
  const hourText = () => { const h = Math.floor(G0.hour), m = Math.floor((G0.hour - h) * 60); return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'); };

  // ---------- FOTOĞRAF MODU ----------
  const FILTERS = [
    { id: 'normal', name: 'Doğal', tint: [1, 1, 1], sat: 1.1, con: 1.07, vig: 0.3 },
    { id: 'sinema', name: 'Sinema', tint: [1.04, 0.99, 0.92], sat: 0.92, con: 1.18, vig: 0.55 },
    { id: 'bw', name: 'Siyah beyaz', tint: [1, 1, 1], sat: 0, con: 1.22, vig: 0.5 },
    { id: 'sicak', name: 'Sıcak', tint: [1.1, 1.0, 0.86], sat: 1.2, con: 1.05, vig: 0.35 },
    { id: 'soguk', name: 'Soğuk', tint: [0.9, 0.98, 1.1], sat: 0.95, con: 1.1, vig: 0.4 },
    { id: 'retro', name: 'Retro', tint: [1.08, 0.98, 0.82], sat: 0.7, con: 0.95, vig: 0.6 },
  ];
  const photo = { on: false, yaw: 0.6, pitch: 0.18, dist: 7.5, filter: FILTERS[0], prevState: 'paused' };
  function enterPhoto() {
    if (!player || (state !== 'paused' && state !== 'play')) return;
    photo.prevState = state; photo.on = true; state = 'photo';
    photo.yaw = player.veh.h + Math.PI + 0.7; photo.pitch = 0.16; photo.dist = 7.5;
    $('pause').classList.add('hidden'); $('hud').classList.add('hidden'); $('photo').classList.remove('hidden');
    audio.stopAll();
    $('photoFilters').innerHTML = FILTERS.map((f, i) => `<button data-i="${i}" class="${f === photo.filter ? 'on' : ''}">${f.name}</button>`).join('');
  }
  function exitPhoto() {
    photo.on = false; $('photo').classList.add('hidden'); $('hud').classList.remove('hidden');
    state = 'paused'; togglePause(false);
  }
  function savePhoto() {
    render(scene, camera);
    try {
      const src = renderer.domElement;
      const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
      const g = c.getContext('2d'); g.drawImage(src, 0, 0);
      const fs = Math.max(14, Math.round(c.height * 0.028));
      g.font = `italic 900 ${fs}px Arial`; g.textAlign = 'right'; g.fillStyle = 'rgba(255,255,255,0.85)'; g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 8;
      g.fillText('İSTANBUL RUSH 3D', c.width - fs, c.height - fs);
      const url = c.toDataURL('image/jpeg', 0.92);
      $('photoImg').src = url; $('photoDl').href = url;
      $('photoOut').classList.remove('hidden');
      audio.init(); audio.tone && audio.tone('square', 2400, 1200, 0.06, 0.05);
    } catch (e) { UI.toast('Fotoğraf kaydedilemedi: ' + e.message, 2400); }
  }
  {
    const el = renderer.domElement;
    let drag = null, pinch = 0;
    el.addEventListener('pointerdown', (e) => { if (state === 'photo') drag = { x: e.clientX, y: e.clientY }; });
    addEventListener('pointerup', () => { drag = null; });
    addEventListener('pointermove', (e) => {
      if (state !== 'photo' || !drag) return;
      photo.yaw -= (e.clientX - drag.x) * 0.006; photo.pitch = clamp(photo.pitch + (e.clientY - drag.y) * 0.004, -0.05, 1.2);
      drag = { x: e.clientX, y: e.clientY };
    });
    el.addEventListener('wheel', (e) => { if (state === 'photo') { photo.dist = clamp(photo.dist * (1 + Math.sign(e.deltaY) * 0.08), 3, 30); e.preventDefault(); } }, { passive: false });
    el.addEventListener('touchmove', (e) => {
      if (state !== 'photo' || e.touches.length !== 2) return;
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      if (pinch) photo.dist = clamp(photo.dist * pinch / d, 3, 30);
      pinch = d; drag = null;
    }, { passive: true });
    el.addEventListener('touchend', () => { pinch = 0; });
  }

  // ---------- EĞEREK SÜRÜŞ ----------
  // Sensör gerçekten veri veriyorsa yön tuşlarının yerine eğim göstergesi gelir; vermiyorsa tuşlar kalır
  function syncTilt() {
    const live = touch && settings.ctl.tilt && input.tilt.active;
    document.body.classList.toggle('tilting', live);
    $('tiltBtn').classList.toggle('on', live);
  }
  input.tilt.onActive = syncTilt; input.tilt.prep();
  let tiltBusy = false;
  async function setTilt(on, quiet) {
    if (tiltBusy) return;
    if (!on) { settings.ctl.tilt = input.tilt.on = false; syncTilt(); save(); if (!quiet) UI.toast('Yön tuşlarıyla sürüyorsun', 1600); return; }
    tiltBusy = true;
    settings.ctl.tilt = true; save(); // Claude görüntüleyicisi izin verince sayfayı yeniler: seçim kaybolmasın
    const r = await input.tilt.start(() => { if (!quiet) UI.toast('Hareket izni bekleniyor. Pencere çıkarsa izin ver', 6000); });
    tiltBusy = false;
    if (r !== 'ok' && r !== 'wait') { settings.ctl.tilt = input.tilt.on = false; save(); }
    syncTilt();
    if (r === 'wait') { UI.toast('İzin verildi, oyun yenileniyor. Yenilenmezse sayfayı sen yenile', 6000); return; }
    if ((r === 'none' || r === 'app') && !quiet) { showTiltHelp(r); return; }
    UI.toast(r === 'ok' ? 'Eğerek sürüş açık: telefonu sağa ya da sola eğ' : r === 'denied' ? 'Hareket izni verilmedi, tuşlarla sürebilirsin' : 'Eğme burada çalışmıyor, ◀ ▶ ile sür', 3000);
  }
  // Neden çalışmadığını açıkça söyler; uygulamadayken kaydırarak direksiyonu önerir
  function showTiltHelp(r) {
    const ua = navigator.userAgent, app = r === 'app' || /; wv\)|Claude/i.test(ua), framed = window.parent !== window;
    $('thT').textContent = app ? 'Bu uygulama eğmeye izin vermiyor' : 'Sensörden veri gelmiyor';
    $('thP').textContent = app ? 'Oyunu bir uygulamanın içinde açtın ve uygulama hareket sensörünü oyuna vermiyor. Eğmek için Chrome’da aç ya da şimdi parmağını kaydırarak sür.' : 'Tarayıcı hareket sensörünü kapatmış olabilir. Chrome’da Ayarlar, Site ayarları, Hareket sensörleri kısmını aç ve sayfayı yenile.';
    $('thInfo').textContent = `Durum: ${r} · ${framed ? 'çerçeve içinde' : 'doğrudan'} · ${app ? 'uygulama' : 'tarayıcı'} · ${isSecureContext ? 'güvenli' : 'güvensiz'}`;
    $('tiltHelp').classList.remove('hidden'); if (state === 'play') togglePause();
  }
  $('thSlide').onclick = () => { settings.ctl.slide = true; save(); applyControls(); $('thClose').onclick(); UI.toast('Sol alttaki alanda parmağını sağa sola kaydır', 3000); };
  $('thClose').onclick = () => { $('tiltHelp').classList.add('hidden'); if (state === 'paused') togglePause(); };
  $('thCopy').onclick = async () => { let ok = false; try { await navigator.clipboard.writeText($('thUrl').textContent); ok = true; } catch (_) { const r = document.createRange(); r.selectNodeContents($('thUrl')); const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(r); try { ok = document.execCommand('copy'); } catch (_e) { /* elle kopyalanır */ } } $('thCopy').textContent = ok ? 'Kopyalandı' : 'Bağlantıya basılı tutup kopyala'; };
  $('tiltBtn').classList.toggle('hidden', !touch);
  $('tiltBtn').onclick = () => setTilt(!(settings.ctl.tilt && input.tilt.active));
  $('tiltMid').onclick = () => { input.tilt.recenter(); UI.toast('Düz konum ayarlandı', 1200); };

  // ---------- AYARLAR ----------
  function applyControls() {
    const c = settings.ctl;
    input.opts.autoGas = c.autoGas; input.opts.slide = c.slide; input.slideV = null; document.body.classList.toggle('slide', c.slide); input.opts.sens = c.sens;
    input.tilt.sens = c.tiltSens; input.tilt.curve = c.tiltCurve; input.tilt.on = c.tilt;
    if (c.tilt) input.tilt.listen();
    syncTilt();
    const t = $('touch'); t.style.setProperty('--tbs', c.tbSize); t.style.setProperty('--tbo', c.tbOp);
    audio.setVolume(c.vol);
    if (player) player.veh.assist = { abs: c.abs, esc: c.esc, drift: c.driftAssist, manual: c.manual };
    input.opts.manual = c.manual; input.opts.pedals = c.pedals;
    $('fpsBox').classList.toggle('hidden', !c.fps);
  }
  function openSettings() {
    const ov = $('settingsOv'); tpSync();
    ov.querySelectorAll('[data-k]').forEach((el) => {
      const k = el.dataset.k;
      if (el.type === 'checkbox') el.checked = !!settings.ctl[k]; else el.value = settings.ctl[k];
      el.oninput = el.onchange = async () => {
        if (el.type === 'checkbox') {
          if (k === 'tilt') { await setTilt(el.checked); el.checked = settings.ctl.tilt; return; }
          settings.ctl[k] = el.checked;
        } else settings.ctl[k] = +el.value;
        applyControls(); save(); tpSync();
      };
    });
    ov.classList.remove('hidden');
  }
  // Eğme tarzı: tek dokunuşla hazır ayar (rahat: geniş hareket, pro: küçük hareket)
  const TP = [[0.75, 1.3], [1, 1.1], [1.4, 1.1]], tpBtns = [...document.querySelectorAll('[data-tp]')];
  const tpSync = () => tpBtns.forEach((b, i) => b.classList.toggle('on', Math.abs(settings.ctl.tiltSens - TP[i][0]) < 0.01 && Math.abs(settings.ctl.tiltCurve - TP[i][1]) < 0.01));
  tpBtns.forEach((b, i) => { b.onclick = () => { [settings.ctl.tiltSens, settings.ctl.tiltCurve] = TP[i]; applyControls(); save(); openSettings(); }; });
  // Kaza hassasiyeti
  const CL = ['Yalnız hasar: takla ve ölüm yok', 'Çok hızlı çarpınca takla, ölüm yok', 'Yalnız sert ve hızlı kazada takla ya da ölüm', 'Orta hızda bile düşme ve takla'], clBtns = [...document.querySelectorAll('[data-cl]')];
  const clSync = () => { clBtns.forEach((b, i) => b.classList.toggle('on', settings.ctl.crashLv === i)); $('crTxt').textContent = CL[settings.ctl.crashLv]; };
  clBtns.forEach((b, i) => { b.onclick = () => { settings.ctl.crashLv = i; save(); clSync(); }; }); clSync();
  $('setBtn').onclick = openSettings;
  $('pauseSetBtn').onclick = openSettings;
  $('setClose').onclick = () => $('settingsOv').classList.add('hidden');
  $('tutAgain').onclick = () => { settings.tutorialDone = false; save(); $('settingsOv').classList.add('hidden'); UI.toast('Rehber bir sonraki sürüşte başlayacak', 2000); };

  // ---------- İLK SÜRÜŞ REHBERİ ----------
  const touchUI = isTouchDevice();
  const TUT = [
    { t: 'Gaz ver', s: touchUI ? 'Sağdaki yeşil GAZ tuşuna bas' : 'W ya da ↑ tuşuna bas', ok: (v) => v.speed > 8 },
    { t: 'Direksiyon', s: touchUI ? 'Soldaki ◀ ▶ tuşlarıyla dön' : 'A / D ya da ← → ile dön', ok: (v, i, T) => (T.hold = Math.abs(i.steer) > 0.6 ? (T.hold || 0) + T.dt : 0) > 0.5 },
    { t: 'Fren ve geri', s: touchUI ? 'FREN tuşu: durur, basılı tutarsan geri gider' : 'S ya da ↓: fren, basılı tut: geri', ok: (v, i) => i.brake > 0.5 && v.speed > 3 },
    { t: 'El freni ile drift', s: touchUI ? 'Hızlıyken EL tuşu + direksiyon' : 'Hızlıyken Boşluk + direksiyon', ok: (v, i) => i.handbrake && v.speed > 9 },
    { t: 'Nitro', s: touchUI ? 'N₂O tuşu: kısa süreli büyük hız' : 'Shift: nitro', ok: (v) => v.nitroOn },
    { t: 'Kamera, mola, fotoğraf', s: touchUI ? '🎥 kamera · ❚❚ mola (fotoğraf modu orada)' : 'C kamera · P mola · O fotoğraf modu', ok: () => false },
  ];
  const tut = { on: false, i: 0, t: 0, hold: 0, dt: 0 };
  function tutStart() {
    if (settings.tutorialDone || !['free', 'taxi', 'time'].includes(G.mode)) return;
    if (G.countdown > 0 || G.t < 3.4) { setTimeout(() => { if (state === 'play' && !tut.on) tutStart(); }, 400); return; } // geri sayım ve açılış yazısı bitince
    settings.tutorialDone = true; save(); // bir kez gösterilir
    tut.on = true; tut.i = 0; tut.t = 0; tut.hold = 0; tutShow();
  }
  function tutShow() {
    const st = TUT[tut.i];
    $('tutT').textContent = st.t; $('tutS').textContent = tut.i === 1 && document.body.classList.contains('tilting') ? 'Telefonu sağa ya da sola eğ' : st.s; $('tutP').textContent = `REHBER ${tut.i + 1}/${TUT.length} · kapatmak için dokun`;
    $('tut').classList.remove('hidden');
  }
  $('tut').onclick = () => { tut.on = false; $('tut').classList.add('hidden'); };
  function tutUpdate(dt, inp) {
    if (!tut.on || G.countdown > 0) return;
    tut.t += dt; tut.dt = dt;
    const st = TUT[tut.i];
    if (st.ok(player.veh, inp, tut) || tut.t > 4) { // yapılmasa da 4 sn sonra geçer
      audio.chime();
      tut.i++; tut.t = 0; tut.hold = 0;
      if (tut.i >= TUT.length) { tut.on = false; $('tut').classList.add('hidden'); settings.tutorialDone = true; save(); UI.flash('Rehber bitti!', 'İyi sürüşler · Ayarlardan kontrolleri değiştirebilirsin', 2600); }
      else tutShow();
    }
  }

  // ---------- ŞEHİR KURALLARI: yakıt, benzin istasyonu, kırmızı ışık (EDS) ----------
  function cityRules(dt, inp) {
    const v = player.veh;
    if (G.finished || G.countdown > 0) return;
    // haftalık görev sayaçları
    const km = (v.speed * dt) / 1000;
    if (km > 0) {
      weekly.add('dist', km);
      if (tmode() === 'night') weekly.add('nightDist', km);
      if (world.weather === 'rain' || world.weather === 'storm') badges.add('wetDist', km);
      if (!v.air) badges.max('topKmh', Math.floor(v.kmh)); G.bdKm = (G.bdKm || 0) + km; if (G.bdKm > 0.3) { badges.mark('cars', player.def.id); badges.mark('skies', world.weather); }
      if (v.impact > 5) { G.cleanKm = 0; G.hits = (G.hits || 0) + 1; } else { G.cleanKm = (G.cleanKm || 0) + km; weekly.add('clean', G.cleanKm, true); }
    }
    if (v.drift > 0.5 && v.speed > 8) weekly.add('drift', dt);
    const open = G.mode === 'free' || G.mode === 'taxi';
    if (open) {
      v.fuel = Math.max(0, v.fuel - dt * (0.0011 + 0.0022 * (inp.throttle || 0) * Math.min(1, v.speed / 30)));
      if (v.fuel < 0.2 && !G.fuelWarned) { G.fuelWarned = true; UI.toast('Yakıt azaldı · haritadaki yeşil ⛽ istasyona git', 3000); audio.fail(); }
      if (v.fuel <= 0 && !v.limp) { v.limp = true; UI.flash('YAKIT BİTTİ', 'Araç zor ilerliyor · en yakın istasyona git', 2600); }
      // istasyonda dur: yakıt + tamir
      const st = city.stationAt(v.x, v.z);
      if (st && v.speed < 1.5 && (v.fuel < 0.97 || v.damage > 0.02)) {
        G.stationT += dt;
        if (G.stationT > 1.1) {
          G.stationT = 0;
          let fuelCost = Math.round((1 - v.fuel) * 120), msg = [];
          if (records.money >= fuelCost) { records.money -= fuelCost; v.fuel = 1; if (fuelCost) { msg.push(`⛽ Depo doldu -₺${fuelCost}`); weekly.add('refuel', 1); } }
          else if (records.money > 0) { v.fuel = Math.min(1, v.fuel + records.money / 120); msg.push(`⛽ ₺${records.money} kadar yakıt`); records.money = 0; }
          else if (v.fuel < 0.25) { v.fuel = 0.25; msg.push('⛽ İstasyon görevlisi çeyrek depo ikram etti'); }
          const rep = Math.round(v.damage * 300);
          if (v.damage > 0.02) { if (records.money >= rep) { records.money -= rep; v.damage = 0; msg.push(`🔧 Tamir -₺${rep}`); } else msg.push(`🔧 Tamir için ₺${rep} gerek`); }
          v.limp = v.fuel <= 0; G.fuelWarned = v.fuel < 0.2;
          save(); audio.cash();
          UI.flash(st.name, msg.join(' · '), 2600);
        }
      } else G.stationT = 0;
      const fb = $('fuelBar'); if (fb) { fb.style.width = Math.round(v.fuel * 100) + '%'; $('fuel').classList.toggle('low', v.fuel < 0.2); }
    }
    // Kırmızı ışık ihlali: dur çizgisini kırmızıda geçen araç
    if (onTrack(G.mode) || !settings.ctl.rules) return;
    const fx = Math.sin(v.h), fz = Math.cos(v.h);
    const axis = Math.abs(fx) > Math.abs(fz) ? 'H' : 'V';
    for (const sg of M.signals) {
      const dx = sg.x - v.x, dz = sg.z - v.z;
      if (Math.abs(dx) > 40 || Math.abs(dz) > 40) { G.sigPrev.delete(sg); continue; }
      const along = dx * fx + dz * fz, lat = Math.abs(-dx * fz + dz * fx);
      const stopD = (axis === 'H' ? sg.vw : sg.hw) + 2.6;
      const prev = G.sigPrev.get(sg);
      G.sigPrev.set(sg, along);
      if (prev == null || !(prev > stopD && along <= stopD) || lat > (axis === 'H' ? sg.hw : sg.vw) + 2 || v.speed < 6) continue;
      if (city.state(sg, axis) !== 'r') continue;
      const el = $('camflash'); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
      audio.tone && audio.tone('square', 1800, 1800, 0.08, 0.06);
      if (G.mode === 'police') { police.heat = Math.min(5, (police.heat || 1) + 1); UI.toast('📸 Kırmızıda geçtin! Aranma seviyesi arttı', 2200); }
      else { const fine = Math.min(records.money, 50); records.money -= fine; save(); UI.toast(`📸 EDS: Kırmızı ışık ihlali${fine ? ` · -₺${fine}` : ''}`, 2400); }
      records.redLights = (records.redLights || 0) + 1;
    }
  }

  // ---------- HASAR ----------
  // Ölüm yok: hasar gücü düşürür; %100'de araç pert olur ve çekiciyle (ücretli) yola döner.
  function addDamage(d) {
    if (G.duo) return;
    const v = player.veh;
    if (!(d > 0) || G.finished || G.wreckT > 0) return;
    const cap = onTrack(G.mode) ? 0.9 : 1;
    const before = v.damage;
    v.damage = Math.min(cap, v.damage + d * (CRASH[settings.ctl.crashLv] || CRASH[2]).dmg);
    if (before < 0.45 && v.damage >= 0.45 && v.damage < 1) UI.toast('Motor zarar gördü · güç düşüyor', 1600);
    if (v.damage >= 1 && before < 1 && !crash.on && !(player.def.bike && settings.ctl.crashLv)) wreck();
  }
  function wreck() {
    const v = player.veh;
    audio.fail();
    if (G.mode === 'police') { policeEnd('wrecked'); return; }
    G.wreckT = 2.2; input.enabled = false;
    if (G.taxi && G.taxi.phase === 'drop') { G.taxi = null; setTimeout(() => { if (state === 'play' && G.mode === 'taxi' && !G.taxi) newPassenger(); }, 2400); }
    UI.flash('ARAÇ PERT!', 'Çekici geliyor…', 2000);
    v.vx *= 0.2; v.vz *= 0.2;
  }
  function towDone() {
    const v = player.veh;
    const fee = Math.min(records.money, 120);
    records.money -= fee; save();
    v.damage = 0.25; G.wreckT = 0;
    respawn();
    v.vx = v.vz = 0;
    input.enabled = true;
    UI.toast(fee > 0 ? `Çekici + tamir: -₺${fee}` : 'Çekici seni yola bıraktı', 2200);
  }
  function updateDamageHUD() {
    const d = player.veh.damage, el = $('dmg');
    if (player.dfx) { player.dfx.setCrack(d >= 0.55); if (d < 0.02 && player.dfxDirty) { player.dfx.repair(); player.dfxDirty = false; } if (d > 0.05) player.dfxDirty = true; }
    if (d < 0.01) { if (!el.classList.contains('hidden')) el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.classList.toggle('bad', d >= 0.7);
    $('dmgBar').style.width = Math.round(d * 100) + '%';
    $('dmgVal').textContent = '%' + Math.round(d * 100);
  }

  // ---------- KAZA ----------
  const crash = createCrash(scene, parts);
  function crashCheck() {
    const v = player.veh, bk = !!player.def.bike, I0 = v.impact;
    if (G.duo || crash.on || !settings.ctl.crashLv || G.finished || G.wreckT > 0 || v.y > 2) return;
    const pv = G.preV || { x: v.vx, z: v.vz }, kind = crashKind(settings.ctl.crashLv, bk, I0, Math.hypot(pv.x, pv.z), v.damage >= 1);
    if (!kind) return;
    const dead = kind === 'dead';
    crash.start(player, I0, dead, G.preV || { x: v.vx, z: v.vz });
    G.wreckT = 0; input.enabled = false; G.crashEnd = dead ? 4.2 : bk ? 3.6 : 3.0; cam.shake = 0;
    audio.impact(I0 * 1.5); document.body.classList.add('crashing'); document.body.classList.toggle('dead', dead);
    UI.flash(dead ? (bk ? 'ÖLDÜN' : 'AĞIR KAZA') : bk ? 'DÜŞTÜN!' : 'TAKLA!', `Çarpma hızı ${Math.round(I0 * 3.6)} km/s`, 2600);
    try { navigator.vibrate && navigator.vibrate(dead ? [120, 60, 260] : 140); } catch (_) { /* yok */ }
  }
  function crashStop() { if (!crash.on) return; crash.end(); document.body.classList.remove('crashing', 'dead'); }
  function crashDone() {
    const st = crash.state, v = player.veh, bk = st.bike, dead = st.dead;
    if (dead) { // panel: baştan başla ya da garaja dön; sahne kaza anında kalır
      if (G.mode === 'police') { crashStop(); policeEnd('wrecked'); return; }
      if ($('deadBox').classList.contains('hidden')) { const fee = G.mode === 'free' || G.mode === 'taxi' ? Math.min(records.money, 150) : 0; records.money -= fee; save(); $('deadT').textContent = bk ? 'Öldün' : 'Araç hurda oldu'; $('deadP').textContent = `${bk ? 'Kask ve tulum bu hıza yetmedi.' : 'Bu kazadan sağ çıktın ama araç gitti.'}${fee ? ` Masraf: ₺${fee}.` : ''} Virajdan önce frene bas, köprü ayaklarına dikkat et.`; $('deadGo').classList.toggle('hidden', settings.ctl.crashLv === 3 && onTrack(G.mode)); $('deadBox').classList.remove('hidden'); audio.fail(); }
      return;
    }
    const dmg = v.damage; crashStop(); respawn(); v.damage = Math.min(0.9, Math.max(dmg, bk ? 0.2 : 0.45)); v.vx = v.vz = 0; input.enabled = !(G.countdown > 0); cam.h = v.h;
    UI.toast(bk ? 'Tekrar motorun üstündesin' : 'Araç ayağa kalktı, hasarlı sür', 1800);
  }
  $('deadGo').onclick = () => { $('deadBox').classList.add('hidden'); const v = player.veh; crashStop(); respawn(); v.damage = 0.3; v.vx = v.vz = 0; input.enabled = !(G.countdown > 0); cam.h = v.h; UI.toast('Kaldığın yerden devam', 1500); };
  $('deadRetry').onclick = () => { $('deadBox').classList.add('hidden'); startRun(G.event || null); };
  $('deadGarage').onclick = () => { $('deadBox').classList.add('hidden'); toGarage(); };

  // ---------- YARIŞ İNCELİKLERİ: rüzgâr çekişi, kıl payı geçiş, tek teker, iyi kalkış ----------
  const RX = { draft: 0, near: 0, nearT: 0, wh: 0, whBest: 0 };
  function raceCraft(dt, inp) {
    const v = player.veh, fx = Math.sin(v.h), fz = Math.cos(v.h), rx = -fz, rz = fx;
    // rüzgâr çekişi: öndeki aracın hemen arkasında hava direnci düşer
    let dr = 0;
    if (v.vf > 16 && !v.air) for (const o of [...racers.map((r) => r.veh), ...traffic.cars, ...police.cops.map((c) => c.veh)]) {
      const dx = o.x - v.x, dz = o.z - v.z, al = dx * fx + dz * fz; if (al < 3.5 || al > 24) continue;
      const la = Math.abs(dx * rx + dz * rz), same = (o.vx || 0) * fx + (o.vz || 0) * fz; if (la < 1.5 && same > 7) dr = Math.max(dr, (1 - al / 24) * (1 - la / 1.6));
    }
    RX.draft = damp(RX.draft, dr, dr > RX.draft ? 2.2 : 3.5, dt);
    if (RX.draft > 0.05 && inp.throttle > 0) { v.vx += fx * 4.2 * RX.draft * dt; v.vz += fz * 4.2 * RX.draft * dt; }
    $('draft').classList.toggle('show', RX.draft > 0.22); $('draftBar').style.transform = `scaleX(${clamp(RX.draft * 1.4, 0, 1).toFixed(2)})`;
    // kıl payı: trafiği çarpmadan yakından geç
    RX.nearT -= dt; if (RX.nearT <= 0) RX.near = 0;
    for (const c of traffic.cars) {
      c.nearCd = Math.max(0, (c.nearCd || 0) - dt); const dx = c.x - v.x, dz = c.z - v.z; if (Math.abs(dx) > 7 || Math.abs(dz) > 7) { c.nearA = null; continue; }
      const al = dx * fx + dz * fz, gap = Math.abs(dx * rx + dz * rz) - player.def.Wd / 2 - c.radius, was = c.nearA; c.nearA = al;
      if (v.impact > 0.5) c.nearCd = 2;
      if (was != null && Math.sign(was) !== Math.sign(al) && gap < 1.15 && gap > 0 && c.nearCd <= 0 && Math.abs(v.vf - ((c.vx || 0) * fx + (c.vz || 0) * fz)) > 9) {
        c.nearCd = 3; RX.near++; RX.nearT = 4; badges.add('near'); badges.max('nearCombo', RX.near); v.nitro = Math.min(1, v.nitro + 0.05 + 0.01 * Math.min(5, RX.near)); const m = G.mode === 'free' || G.mode === 'taxi' || G.mode === 'kurye' ? 4 * Math.min(6, RX.near) : 0; records.money += m;
        UI.toast(`KIL PAYI${RX.near > 1 ? ` x${RX.near}` : ''} · +nitro${m ? ` · ₺${m}` : ''}`, 1000);
      }
    }
    // tek teker: motorda düz giderken tam gaz + nitro
    if (player.def.bike) {
      const can = v.nitroOn && inp.throttle > 0.8 && v.vf > 5 && v.vf < 44 && Math.abs(inp.steer) < 0.3 && !v.air; player.car.whT = can ? 0.62 : 0;
      if ((player.car.wh || 0) > 0.2) { RX.wh += dt; badges.max('wheelie', RX.wh); } else { if (RX.wh > 0.8) { v.nitro = Math.min(1, v.nitro + 0.08); UI.toast(`TEK TEKER ${RX.wh.toFixed(1).replace('.', ',')} sn`, 1200); } RX.wh = 0; }
    }
  }
  // Sürüş yardımları: şerit yardımı ve yarışta viraj freni
  function driveAssist(inp) {
    const c = settings.ctl, v = player.veh;
    if (c.lane > 0 && !inp.handbrake) inp.steer = laneAssist(v, inp.steer, M.nearestRoadPoint(v.x, v.z), c.lane);
    if (c.autoBrake && G.mode === 'race' && !G.finished && M.paths.race && v.vf > 12) {
      const pr = M.projectOnPath(M.paths.race, v.x, v.z, G.sHint, 30), k = racerControl(v, M.paths.race, pr.s, 0, []), ex = v.vf - k.target * 0.9;
      if (ex > 0) { inp.throttle = 0; inp.brake = Math.max(inp.brake, clamp(ex / 3, 0.25, 1)); }
    }
  }
  // Titreşim: kumandada iki motor, telefonda kısa titreşim (Ayarlar'dan kapanır)
  let feelT = 0;
  function feel(strong, weak, ms) {
    const now = performance.now(); if (!settings.ctl.haptic || now - feelT < 70) return; feelT = now;
    try { for (const p of navigator.getGamepads ? navigator.getGamepads() : []) if (p && p.vibrationActuator) { p.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) }).catch(() => {}); } if (touch && strong > 0.1 && navigator.vibrate) navigator.vibrate(Math.round(ms * 0.6)); } catch (_) { /* yok */ }
  }
  function launch() { // geri sayımın son 0,35 saniyesinde gaza basan iyi kalkar
    const d = (performance.now() - (input.thrAt || 0)) / 1000;
    if (input.prevThr && !input.opts.autoGas && d < 0.38) { const v = player.veh; v.vx += Math.sin(v.h) * 5; v.vz += Math.cos(v.h) * 5; v.nitro = 1; badges.add('launch'); UI.flash('MÜKEMMEL KALKIŞ', 'Nitro doldu', 1300); }
  }

  function respawn() {
    if (G.ride || rideBusy) return; if (G.duo) { duoRespawn(0); return; }
    const v = player.veh;
    const ok = Number.isFinite(v.x + v.z) && Math.abs(v.x) < M.W + 20 && Math.abs(v.z) < M.W + 20;
    const lg = G.lastGood || M.spawnPoint(G.mode || 'free');
    const p = M.nearestRoadPoint(ok ? v.x : lg.x, ok ? v.z : lg.z);
    if (!p) return;
    const hh = Number.isFinite(v.h) ? v.h : 0;
    let dx = p.dirx, dz = p.dirz;
    if (dx * Math.sin(hh) + dz * Math.cos(hh) < 0) { dx = -dx; dz = -dz; }
    const off = Math.min(2.5, p.road.w / 4);
    v.reset(p.x + -dz * off, p.z + dx * off, Math.atan2(dx, dz));
    for (const c of traffic.cars) if (Math.hypot(c.x - v.x, c.z - v.z) < 11 + c.len / 2) c.s = (c.s + 48) % c.lane.path.len; // üstüne araç denk gelmesin
    v.nitro = Math.max(0.3, v.nitro);
    UI.toast('Yola dönüldü', 800);
  }

  // ---------- TAKSİ ----------
  function newPassenger() {
    const v = player.veh;
    let best = null;
    for (let tries = 0; tries < 60 && !best; tries++) {
      const r = M.roads[Math.floor(Math.random() * M.roads.length)];
      if (r.kind === 'bridge') continue;
      const p = M.pointAt(r, Math.random() * r.len);
      const sd = Math.random() < 0.5 ? -1 : 1;
      const x = p.x + p.nx * sd * (r.w / 2 + 1.6), z = p.z + p.nz * sd * (r.w / 2 + 1.6);
      const d = Math.hypot(x - v.x, z - v.z);
      if (d < 140 || d > 480 || M.sdfAt(x, z) < 0.5) continue;
      best = { x, z, rx: p.x, rz: p.z };
    }
    if (!best) best = { x: M.destinations[0].x, z: M.destinations[0].z };
    G.taxi = { phase: 'pick', pick: best, timer: 0, damage: 0 };
    beaconPick.position.set(best.x, 0, best.z); beaconPick.visible = true; beaconDrop.visible = false;
    passenger.position.set(best.x, 0, best.z); passenger.visible = true;
  }
  function taxiUpdate(dt) {
    const T2 = G.taxi; if (!T2) return;
    const v = player.veh;
    if (T2.phase === 'pick') {
      passenger.rotation.y = Math.atan2(v.x - passenger.position.x, v.z - passenger.position.z);
      passenger.userData.arm.rotation.z = -0.6 + Math.sin(G.t * 8) * 0.5;
      const d = Math.hypot(v.x - T2.pick.x, v.z - T2.pick.z);
      if (d < 8 && Math.abs(v.vf) < 4) {
        // hedef seç
        const cands = M.destinations.filter((q) => Math.hypot(q.x - v.x, q.z - v.z) > 260);
        const dst = cands[Math.floor(Math.random() * cands.length)] || M.destinations[0];
        const dist = Math.hypot(dst.x - v.x, dst.z - v.z);
        T2.phase = 'drop'; T2.dst = dst; T2.limit = dist / 10.5 + 22; T2.timer = T2.limit; T2.fare = Math.round(35 + dist * 0.09); T2.damage = 0;
        passenger.visible = false; beaconPick.visible = false;
        beaconDrop.position.set(dst.x, 0, dst.z); beaconDrop.visible = true;
        UI.flash('Yolcu bindi!', `Hedef: ${dst.name}`, 2200); audio.chime();
      }
    } else {
      T2.timer -= dt;
      const d = Math.hypot(v.x - T2.dst.x, v.z - T2.dst.z);
      if (d < 9 && Math.abs(v.vf) < 4) {
        const bonus = Math.round(Math.max(0, T2.timer) * 1.5);
        const tip = Math.max(0, 25 - Math.round(T2.damage));
        const pay = T2.fare + bonus + tip;
        records.money += pay; records.rides += 1; save();
        UI.flash(`+₺${pay}`, `Ücret ₺${T2.fare} · süre bonusu ₺${bonus} · bahşiş ₺${tip}`, 2600); audio.cash();
        beaconDrop.visible = false;
        G.taxiRides++; weekly.add('rides', 1);
        if (G.event && G.taxiRides >= G.event.ev.rides) {
          G.finished = true; G.taxi = null;
          const r = careerFinish(true, `${G.taxiRides} yolcu · ${UI.fmtTime(G.t)}`);
          openResultsIn(r.title, r.body, 1400);
          return;
        }
        newPassenger();
      } else if (T2.timer <= 0) {
        UI.flash('Süre doldu!', 'Yolcu kızgın şekilde indi', 2200); audio.fail();
        beaconDrop.visible = false;
        newPassenger();
      }
    }
  }

  // ---------- KURYE VARDİYASI ----------
  // Sele arkasındaki paket kutusu (reflektör şeritli)
  let boxMesh = null;
  function courierBox(car, on) {
    if (!on || !car.bike) { if (boxMesh) boxMesh.visible = false; return; }
    if (!boxMesh) {
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#d3231f'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#b51b18'; g.fillRect(0, 100, 128, 28); g.fillStyle = '#fff'; g.font = '900 27px Arial'; g.textAlign = 'center'; g.fillText('PAKET', 64, 56); g.font = '700 15px Arial'; g.fillText('İSTANBUL', 64, 78); g.fillStyle = '#e8edf0'; g.fillRect(0, 88, 128, 7);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = lampLit(new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 })), k = lampLit(new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.7 }));
      boxMesh = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.42, 0.42), m), l = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.44), k), p = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.4), k); b.position.y = 0.23; l.position.y = 0.45; b.castShadow = true; boxMesh.add(b, l, p);
    }
    const d = CAR_DEFS.find((q) => q.id === (player && player.car === car ? player.def.id : 'marti')); boxMesh.position.set(0, d.id === 'marti' ? 0.86 : 0.93, -d.L * 0.36); boxMesh.visible = true; car.visual.add(boxMesh);
  }
  function shiftTarget() {
    const S = G.shift, t = S.target, a = S.phase === 'shop';
    beaconPick.visible = a; beaconDrop.visible = !a; (a ? beaconPick : beaconDrop).position.set(t.x, 0, t.z);
    passenger.visible = true; passenger.position.set(t.x, 0, t.z);
  }
  function shiftUpdate(dt, impact) {
    const S = G.shift, v = player.veh; if (!S || G.finished || crash.on || G.wreckT > 0) return;
    passenger.rotation.y = Math.atan2(v.x - passenger.position.x, v.z - passenger.position.z); passenger.userData.arm.rotation.z = -0.6 + Math.sin(G.t * 8) * 0.5;
    for (const e of S.update(dt, v, impact)) {
      if (e.type === 'target') shiftTarget();
      else if (e.type === 'loaded') { UI.flash(e.n > 1 ? `${e.n} paket alındı` : 'Paket alındı', `İlk adres: ${e.to}`, 2200); audio.chime(); }
      else if (e.type === 'hit') UI.toast(`📦 Paket sallandı · %${Math.round(e.quality)}`, 900);
      else if (e.type === 'spoiled') { UI.flash('Paket dağıldı!', 'Yeni sipariş için lokantaya dön', 2200); audio.fail(); }
      else if (e.type === 'delivered') {
        records.money += e.pay; badges.add('packs'); badges.max('flawless', S.flawless); save(); audio.cash();
        UI.flash(`+₺${e.pay}`, e.late ? `Geç kaldın · +${e.add} sn` : `${e.tip ? `Bahşiş ₺${e.tip} · ` : ''}${e.streak > 1 ? `seri ×${e.mult.toFixed(1).replace('.', ',')} · ` : ''}+${e.add} sn`, 1800);
      } else if (e.type === 'over') {
        const best = S.earned > (records.courierBest || 0); if (best) records.courierBest = S.earned; if (S.earned) lb.submit('courier', S.earned, player.def.id);
        beaconPick.visible = beaconDrop.visible = passenger.visible = false;
        showResults(best && S.done ? 'Yeni vardiya rekoru! 📦' : 'Vardiya bitti', `Teslimat <b>${S.done}</b>${S.late ? ` · geç ${S.late}` : ''}${S.spoiled ? ` · dağılan ${S.spoiled}` : ''}<br>En uzun seri: <b>${S.bestStreak}</b><br>Kazanç: <b>₺${S.earned.toLocaleString('tr-TR')}</b><br>En iyi vardiya: ₺${(records.courierBest || 0).toLocaleString('tr-TR')}`);
      }
    }
  }
  // ---------- DRIFT YARIŞMASI ----------
  function cupUpdate(dt, impact) {
    const C = G.cup, v = player.veh; if (!C || G.finished || G.countdown > 0) return;
    const P = M.paths.race, pr = M.projectOnPath(P, v.x, v.z, G.sHint, 60); G.sHint = pr.s;
    const nx = M.samplePath(P, pr.s + 45); G.target = { x: nx.x, z: nx.z };
    for (const e of C.update(dt, { drift: v.drift, speed: v.speed, impact, air: v.air, s: v.s }, pr.s, pr.dist)) {
      if (e.type === 'bank') { UI.toast(`DRIFT +${e.pts.toLocaleString('tr-TR')}`, 1200); }
      else if (e.type === 'lost') { UI.toast(`💥 Zincir yandı · −${e.pts.toLocaleString('tr-TR')}`, 1400); audio.fail(); }
      else if (e.type === 'over') {
        const T = C.table(), pos = 1 + T.findIndex((q) => q.me), prize = [400, 250, 150, 75][pos - 1], k = 'cup' + TKEY[G.track], best = C.score > (records[k] || 0);
        if (G.event && G.event.stage) { G.finished = true; G.fin = true; audio.chime(); stageFinish({ pos }, `${pos}. oldun · ${C.score.toLocaleString('tr-TR')} puan`); continue; }
        driver.add(raceXp(pos, 4), 'Drift yarışması'); records.money += prize; if (best) records[k] = C.score; if (C.score) lb.submit('cup', C.score, player.def.id); if (pos === 1) badges.add('cupWin');
        showResults(pos === 1 ? 'Drift şampiyonu! 🏅' : `${pos}. oldun`, `Puan <b>${C.score.toLocaleString('tr-TR')}</b><br>En iyi zincir: ${C.best.toLocaleString('tr-TR')}${C.lost ? ` · yanan zincir ${C.lost}` : ''}<br>${T.map((r, i) => `${i + 1}. ${r.me ? `<b>${r.name}</b>` : r.name} ${r.p.toLocaleString('tr-TR')}`).join(' · ')}<br>Pist rekorun: ${(records[k] || 0).toLocaleString('tr-TR')}<br>Ödül: <b>₺${prize}</b>`);
      }
    }
    C.hudT = (C.hudT || 0) - dt; if (C.hudT <= 0) { C.hudT = 0.25; $('board').innerHTML = C.table().map((r, i) => `<div class="${r.me ? 'me' : ''}"><span>${i + 1}.</span><i style="background:${r.me ? player.paint : r.c}"></i>${r.name} <em>${r.p.toLocaleString('tr-TR')}</em></div>`).join(''); }
  }
  function showResults(title, body, delay = 900) {
    G.finished = true; save(); audio.chime();
    openResultsIn(title, body, delay);
  }

  // ---------- YARIŞ ----------
  function showDelta(d) {
    const el = $('delta');
    el.textContent = (d <= 0 ? '−' : '+') + Math.abs(d).toFixed(2) + ' sn';
    el.className = d <= 0 ? 'good' : 'bad';
    clearTimeout(showDelta.t); showDelta.t = setTimeout(() => el.classList.add('hidden'), 2600);
  }
  function raceUpdate(dt) {
    const v = player.veh, P = M.paths.race;
    const pr = M.projectOnPath(P, v.x, v.z, G.sHint, 30);
    G.sHint = pr.s;
    // kontrol noktaları
    const NCP = raceCPs.length;
    if (G.cpNext > 0 && G.cpNext < NCP) {
      const cp = raceCPs[G.cpNext];
      if (pr.s >= cp.s && pr.s < cp.s + 70 && pr.dist < 20) {
        G.cpNext++; audio.chime();
        const idx = G.lap * NCP + G.cpNext - 1;
        if (G.mode === 'time') {
          const b = ghost.bestSplit(idx);
          ghost.split(idx, G.t);
          if (b != null) showDelta(G.t - b);
          else UI.toast(`Kontrol noktası ${G.cpNext - 1}/${NCP - 1}`, 900);
        } else UI.toast(`Kontrol noktası ${G.cpNext - 1}/${NCP - 1}`, 900);
      }
    }
    // tur
    if (G.prevS > P.len * 0.8 && pr.s < P.len * 0.2) {
      if (G.cpNext >= NCP) {
        G.lap++; G.cpNext = 1;
        if (G.lap >= G.laps) finishRun();
        else if (G.kind === 'elim') audio.chime(); else { UI.flash(G.lap === G.laps - 1 ? 'SON TUR' : `Tur ${G.lap + 1}/${G.laps}`, `Tur süresi ${UI.fmtTime(G.t)}`, 1600); audio.chime(); }
      }
    }
    G.prevS = pr.s;
    G.progress = G.lap * P.len + pr.s + (G.cpNext <= 1 && pr.s > P.len * 0.6 ? -P.len : 0);
    // ters yön
    const d = M.samplePath(P, pr.s);
    const fwd = Math.sin(v.h) * d.dx + Math.cos(v.h) * d.dz;
    if (fwd < -0.4 && Math.abs(v.vf) > 6) G.wrongT += dt; else G.wrongT = 0;
    if (G.wrongT > 0.8) UI.flash('TERS YÖN!', 'Geri dön', 400);
    // kapılar: sadece sıradaki görünür
    gates.forEach((g, i) => (g.visible = i === (G.cpNext % NCP)));
    const nx = raceCPs[G.cpNext % NCP];
    G.target = nx;
    // rakipler
    const others = [player.veh, ...racers.map((r) => r.veh), ...traffic.cars];
    for (const r of racers) {
      if (G.countdown > 0) { r.input = { throttle: 0, brake: 0, steer: 0, handbrake: true, nitro: false }; continue; }
      const lead = G.progress - r.progress;
      const rubber = clamp(1 + lead / 600, 0.9, 1.08);
      r.drive(dt, rubber, others.filter((o) => o !== r.veh));
      if (!r.finished && r.lap >= G.laps) { r.finished = true; r.finishT = G.t; }
    }
    // sıralama
    const pos = 1 + racers.filter((r) => (r.finished && !G.finished) || r.progress > G.progress).length;
    G.pos = pos;
    if (G.mode === 'race' && !G.finished && G.countdown <= 0) {
      // sıra değişimi: yarım saniye oturunca duyurulur
      if (G.posShown == null) G.posShown = pos; if (pos !== G.posShown) { G.posT += dt; if (G.posT > 0.5) { const up = pos < G.posShown; if (up && G.kind !== 'elim' || up && !G.elimJust) { driver.add(8 * (G.posShown - pos), 'Sollama'); audio.tone('triangle', 660, 990, 0.14, 0.14); } UI.toast(`${up ? '▲' : '▼'} ${pos}. sıra`, 1100); G.posShown = pos; G.posT = 0; } } else G.posT = 0;
      if (G.kind === 'elim') {
        const was = Math.ceil(G.elimT); G.elimT -= dt; const now = Math.ceil(G.elimT); if (now !== was && now > 0 && now <= 3) audio.countBeep(false);
        if (G.elimT <= 0) { // sonuncu elenir
          G.elimT = LV.ELIM_T; const last = racers.reduce((m, r) => (r.progress < m.progress ? r : m), racers[0]);
          if (G.progress <= last.progress) { UI.flash('ELENDİN', `${pos}. sırada`, 2200); audio.fail(); finishRun(); return; }
          G.out.push({ name: last.name, c: last.color }); scene.remove(last.car.group); disposeCar(last.car); racers.splice(racers.indexOf(last), 1); UI.flash(`${last.name} elendi`, racers.length ? `${racers.length + 1} kişi kaldı` : '', 1500); audio.countBeep(true); driver.add(15, 'Elemede kalma'); G.posShown = null;
          if (!racers.length) { G.pos = 1; finishRun(); return; }
        }
      }
    }
    if (G.mode === 'race') {
      const rows = [{ name: 'Sen', p: G.progress, me: true, c: player.paint }, ...racers.map((r) => ({ name: r.name, p: r.finished ? 1e9 - r.finishT : r.progress, c: r.color }))].sort((a, b) => b.p - a.p); if (G.out) for (const o of G.out) rows.push({ ...o, out: true });
      $('board').innerHTML = rows.map((r, i) => `<div class="${r.me ? 'me' : r.out ? 'out' : ''}"><span>${i + 1}.</span><i style="background:${r.c}"></i>${r.name}</div>`).join('');
    }
  }
  function finishRun() {
    G.finished = true; G.fin = true; if (!G.hits) driver.add(40, 'Çiziksiz yarış'); if (G.mode === 'race' && G.kind !== 'elim') driver.add(raceXp(G.pos, G.grid || 4), `${G.pos}.lik`);
    if (G.event && G.event.stage) {
      const r0 = racers[0], gap = G.pos === 1 && r0 ? Math.max(0, G.progress - Math.max(...racers.map((r) => r.progress))) / Math.max(15, r0.veh.speed) : 0; badges.mark('tracks', G.track); audio.chime(); if (G.pos === 1) UI.confetti();
      stageFinish({ pos: G.pos, t: G.t, gap }, G.kind === 'time' ? `Süre <b>${UI.fmtTime(G.t)}</b>` : G.kind === 'elim' ? (G.pos === 1 ? 'Son kalan sensin' : `${G.pos}. sırada elendin`) : `${G.pos}. oldun · ${UI.fmtTime(G.t)}${gap > 0 ? ` · fark ${gap.toFixed(1).replace('.', ',')} sn` : ''}`); return;
    }
    if (G.mode === 'race' && G.pos === 1) UI.confetti(); if (G.mode === 'time') driver.add(50, 'Süreli tur');
    if (G.track === 'yarimada') weekly.add('yarimada', 1);
    badges.mark('tracks', G.track);
    const t = G.t;
    let title, body;
    if (G.mode === 'race') {
      const pos = G.pos;
      const rk = 'race' + TKEY[G.track];
      if (pos === 1) { lb.submit(rk, t, player.def.id); weekly.add('raceWin', 1); }
      const best = records[rk] == null || t < records[rk];
      if (pos === 1 && best) records[rk] = t;
      const prize = [400, 250, 150, 75][pos - 1] || 50;
      records.money += prize;
      title = pos === 1 ? 'Birincisin! 🏆' : `${pos}. oldun`;
      body = `Süre <b>${UI.fmtTime(t)}</b><br>En iyi: ${UI.fmtTime(records[rk])}<br>Ödül: <b>₺${prize}</b>`;
    } else {
      const tk = 'time' + TKEY[G.track];
      const prevBest = records[tk];
      const best = records[tk] == null || t < records[tk];
      if (best) records[tk] = t;
      const newGhost = ghost.finish(t);
      const pbTime = lb.submit(tk, t, player.def.id); weekly.add('timeRun', 1);
      const prize = best ? 200 : 60;
      records.money += prize;
      title = best ? 'Yeni rekor! ⚡' : 'Tur tamam';
      const diff = prevBest != null ? `<br>Fark: <b style="color:${t <= prevBest ? '#4ade80' : '#f87171'}">${t <= prevBest ? '−' : '+'}${Math.abs(t - prevBest).toFixed(2)} sn</b>` : '';
      body = `Süre <b>${UI.fmtTime(t)}</b><br>En iyi: ${UI.fmtTime(records[tk])}${diff}<br>Ödül: <b>₺${prize}</b>${newGhost ? '<br>👻 Hayalet kaydedildi: bir dahaki sefere kendinle yarış' : ''}`;
    }
    if (G.event) {
      const ev = G.event.ev;
      let ok, det;
      if (ev.type === 'race') { ok = G.pos <= (ev.needPos || 1); det = `${G.pos}. oldun · gerekli: ${ev.needPos === 1 ? 'birincilik' : 'ilk ' + ev.needPos}`; }
      else { const tg = timeTarget(ev, player.veh.s.maxSpeed); ok = t <= tg; det = `Süre ${UI.fmtTime(t)} · hedef ${UI.fmtTime(tg)}`; }
      const r = careerFinish(ok, det);
      title = r.title; body = r.body + '<br><span style="color:#a6abb8">' + body.split('<br>')[0] + '</span>';
    }
    save();
    audio.chime();
    setTimeout(() => openResults(title, body), 2600);
  }

  function policeEnd(res) {
    G.finished = true;
    const t = G.t;
    let title, body;
    if (res === 'escaped') {
      const prize = 150 * police.heat + Math.round(t * 2);
      records.money += prize; records.escapes = (records.escapes || 0) + 1;
      lb.submit('escape', t, player.def.id); weekly.add('escape', 1);
      title = 'Kaçtın! 🚨';
      body = `Kaçış süresi <b>${UI.fmtTime(t)}</b><br>Aranma seviyesi: ${'★'.repeat(police.heat)}<br>Ödül: <b>₺${prize}</b>`;
      audio.cash();
    } else if (res === 'wrecked') {
      title = 'Araç pert oldu! 💥';
      body = `Dayandığın süre <b>${UI.fmtTime(t)}</b><br>Polis seni enkazın başında yakaladı<br>İpucu: duvarlara sürtme, hasar gücünü düşürür`;
      audio.fail();
    } else {
      title = 'Yakalandın! 🚔';
      body = `Dayandığın süre <b>${UI.fmtTime(t)}</b><br>Aranma seviyesi: ${'★'.repeat(police.heat)}<br>İpucu: dar sokaklara dal, nitroyla mesafe aç`;
      audio.fail();
    }
    if (G.event) { const r = careerFinish(res === 'escaped', `Süre ${UI.fmtTime(t)}`); title = r.title; body = r.body; }
    save();
    setTimeout(() => openResults(title, body), 900);
  }

  function clockText() { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  // ---------- KAMERA ----------
  const tmpV = new THREE.Vector3();
  function updateCamera(dt) {
    if (state === 'photo' && player) {
      const v = player.veh;
      camera.position.set(v.x + Math.sin(photo.yaw) * Math.cos(photo.pitch) * photo.dist, v.y + 0.4 + Math.sin(photo.pitch) * photo.dist, v.z + Math.cos(photo.yaw) * Math.cos(photo.pitch) * photo.dist);
      camera.lookAt(v.x, v.y + 0.7, v.z); camera.fov = 45; camera.updateProjectionMatrix();
      return;
    }
    if (crash.camera(camera, dt)) return;
    // Yarış başında aracın çevresinde tanıtım turu, bitişte yavaş çember: yayın kamerası gibi
    if (!G.duo && !cam.override && player && onTrack(G.mode) && (G.countdown > 3.4 || (G.fin && G.finished))) {
      guide.visible = false; const v = player.veh, intro = G.countdown > 3.4, k = intro ? clamp((G.countdown - 3.4) / 2.6, 0, 1) : 0; if (!intro) cam.finT = (cam.finT || 0) + dt; else cam.finT = 0;
      const a = v.h + Math.PI + (intro ? k * k * 2.5 : 0.5 + cam.finT * 0.42), r = intro ? lerp(6.4, 5.2, k) : 7.2, y = intro ? lerp(2.15, 0.8, k) : 1.5; let rr = r; for (; rr > 3.4; rr -= 0.6) if (M.sdfAt(v.x + Math.sin(a) * rr, v.z + Math.cos(a) * rr) > 0.5) break;
      cam.pos.set(v.x + Math.sin(a) * rr, v.y + y, v.z + Math.cos(a) * rr); cam.h = v.h; cam.look.set(v.x + Math.sin(v.h) * 3 * (1 - k), v.y + lerp(1.1, 0.75, k), v.z + Math.cos(v.h) * 3 * (1 - k)); if (!intro) cam.look.set(v.x, v.y + 0.7, v.z);
      camera.position.copy(cam.pos); camera.lookAt(cam.look); camera.near = 0.3; camera.fov = camera.aspect < 1 ? 74 : intro ? lerp(57, 44, k) : 50; camera.updateProjectionMatrix(); return;
    }
    if (cam.override) { camera.position.copy(cam.override.pos); camera.lookAt(cam.override.look); camera.fov = cam.override.fov || 55; camera.updateProjectionMatrix(); return; }
    const v = player.veh;
    const fx = Math.sin(v.h), fz = Math.cos(v.h);
    const sp = v.speed;
    const velH = sp > 4 ? Math.atan2(v.vx, v.vz) : v.h;
    const back = v.vf < -2 && v.gear === -1;
    let fov = 57 + speedFov(sp, v.nitroOn);
    if (camera.near !== 0.4) camera.near = 0.4;
    if (cam.mode === 0 || cam.mode === 1) {
      const targetH = back ? v.h : wrapAngle(v.h + wrapAngle(velH - v.h) * 0.45);
      cam.h = dampAngle(cam.h, targetH, 4.5, dt);
      const bk = !!player.def.bike, dist = (cam.mode === 0 ? (bk ? 4.3 : 6.2) : bk ? 7.5 : 10) + sp * (bk ? 0.014 : 0.018) + (cam.gz = damp(cam.gz || 0, clamp(v.accLong * 0.055, -0.75, 0.6), 5, dt)), hgt = (cam.mode === 0 ? (bk ? 1.95 : 2.1) : bk ? 3.0 : 3.6) - 0.28 * clamp(sp / 60, 0, 1); // gazda araç uzaklaşır, frende kamera yaklaşır
      const cx = v.x - Math.sin(cam.h) * dist, cz = v.z - Math.cos(cam.h) * dist;
      // binaya girme: aracın arkasına doğru adım adım kontrol
      let k = 1;
      for (let t = 0.2; t <= 1.0001; t += 0.2) {
        const px = lerp(v.x, cx, t), pz = lerp(v.z, cz, t);
        if (!G.ride && M.sdfAt(px, pz) < 0.4 && Math.abs(px) < M.W && Math.abs(pz) < M.W) { k = Math.max(0.25, t - 0.2); break; }
      }
      tmpV.set(lerp(v.x, cx, k), hgt + (1 - k) * 1.5 + v.y * 0.85, lerp(v.z, cz, k));
      cam.pos.x = damp(cam.pos.x, tmpV.x, 12, dt); cam.pos.z = damp(cam.pos.z, tmpV.z, 12, dt); cam.pos.y = damp(cam.pos.y, tmpV.y, v.y > 0.3 ? 10 : 6, dt);
      cam.gx = damp(cam.gx || 0, clamp(-v.accLat * 0.05, -0.8, 0.8), 3.5, dt); cam.look.set(v.x + fx * 3 - fz * cam.gx, 1.1 + v.y, v.z + fz * 3 + fx * cam.gx); // bakış virajın içine kayar
    } else if (cam.mode === 2 && player.def.bike) {
      // sürücü gözü: gidon ve göstergeler gerçek modelden görünür, ufuk yatışla birlikte eğilir
      const c = player.car, h = c.headPos; c.group.updateMatrixWorld(true);
      tmpV.set(h.x, h.y + 0.04, h.z - 0.02).applyMatrix4(c.visual.matrixWorld);
      camera.position.copy(tmpV); cam.pos.copy(tmpV);
      if (camera.near !== 0.12) camera.near = 0.12;
      const rl = c.lean * 0.55, tn = clamp(-v.yaw * 0.16, -0.22, 0.22), hh = v.h - tn;
      camera.up.set(-Math.cos(v.h) * Math.sin(rl), Math.cos(rl), Math.sin(v.h) * Math.sin(rl));
      cam.look.set(tmpV.x + Math.sin(hh) * 10, tmpV.y - (camera.aspect < 1 ? 3.2 : 4.0), tmpV.z + Math.cos(hh) * 10); camera.lookAt(cam.look); camera.up.set(0, 1, 0);
      const f2 = 68 + Math.min(16, sp * 0.22) + (v.nitroOn ? 5 : 0);
      camera.fov = damp(camera.fov, camera.aspect < 1 ? Math.min(96, f2 * 1.2) : f2, 4, dt); camera.updateProjectionMatrix();
      if (cam.shake > 0) { camera.position.y += Math.sin(G.t * 53) * cam.shake * cam.shake * 0.05; cam.shake = Math.max(0, cam.shake - dt * 2.2); }
      return;
    } else if (cam.mode === 2) {
      // Kokpit
      cockpit.ensure(player.def);
      camera.fov = damp(camera.fov, 66 + Math.min(12, sp * 0.16) + (v.nitroOn ? 5 : 0), 4, dt);
      camera.updateProjectionMatrix();
      cockpit.update(dt, player.car, v, camera, { night: tmode() === 'night', day: tmode() === 'day', lightDir: world.lightDir, environment: scene.environment, clock: clockText() });
      cam.pos.copy(camera.position);
      if (cam.shake > 0) { const s2 = cam.shake * cam.shake * 0.06; camera.position.y += Math.sin(G.t * 53) * s2; cam.shake = Math.max(0, cam.shake - dt * 2.2); cockpit.cam.position.copy(camera.position); }
      return;
    } else if (cam.mode === 3) {
      if (player.def.bike) cam.pos.set(v.x + fx * 1.15, 0.8 + v.y, v.z + fz * 1.15);
      else cam.pos.set(v.x + fx * 0.3, 1.32 + (player.def.id === 'suv' ? 0.3 : 0), v.z + fz * 0.3);
      cam.look.set(v.x + fx * 20, 1.0, v.z + fz * 20);
      fov += 6;
    } else {
      cam.orbit += dt * 0.22;
      const a = v.h + cam.orbit;
      tmpV.set(v.x + Math.sin(a) * 9, 2.6 + Math.sin(cam.orbit * 0.7) * 1.2, v.z + Math.cos(a) * 9);
      cam.pos.lerp(tmpV, 1 - Math.exp(-3 * dt));
      cam.look.set(v.x, 0.8, v.z);
    }
    camera.position.copy(cam.pos);
    if (settings.ctl.shake && state === 'play' && !v.air) { // hız titreşimi: 80 km/s'den sonra hafifçe başlar
      const q = clamp((v.kmh - 80) / 170, 0, 1), a = (q * q * 0.02 + (v.nitroOn ? 0.008 : 0)) * (cam.mode === 3 ? 0.5 : 1);
      if (a > 0) { camera.position.y += (Math.sin(G.t * 47) * 0.6 + Math.sin(G.t * 71 + 1) * 0.4) * a; camera.position.x += Math.sin(G.t * 39 + 2) * a * 0.6; camera.position.z += Math.sin(G.t * 43 + 4) * a * 0.6; }
    }
    if (cam.shake > 0) {
      const s = cam.shake * cam.shake * 0.35;
      camera.position.x += (Math.sin(G.t * 61) + Math.sin(G.t * 37)) * s;
      camera.position.y += Math.sin(G.t * 53) * s;
      cam.shake = Math.max(0, cam.shake - dt * 2.2);
    }
    camera.lookAt(cam.look);
    cam.roll = damp(cam.roll || 0, settings.ctl.shake && cam.mode < 4 && cam.mode !== 2 ? clamp(v.accLat * 0.0019, -0.034, 0.034) : 0, 4, dt); if (Math.abs(cam.roll) > 1e-4) camera.rotateZ(cam.roll);
    // telefonu eğince ufuk düz kalsın: görüntü ters yöne yarı açı kadar döner
    { const on = input.tilt.on && input.tilt.active && settings.ctl.horizon && state === 'play' && !G.duo; cam.tilt = damp(cam.tilt || 0, on ? clamp(input.tilt.deg - input.tilt.center, -24, 24) * 0.5 * Math.PI / 180 : 0, 12, dt); if (Math.abs(cam.tilt) > 1e-4) camera.rotateZ(-cam.tilt); }
    // dik ekranda yatay görüş çok daralıyor: dikey görüş açısını en-boy oranına göre aç
    const asp = camera.aspect;
    camera.fov = damp(camera.fov, asp < 1 ? Math.min(98, fov * (1 + (1 - asp) * 0.6)) : fov, 4, dt);
    camera.updateProjectionMatrix();
  }

  // ---------- OYUNCU GÖRSELİ ----------
  function updatePlayerVisual(dt) {
    const v = player.veh, car = player.car;
    car.group.position.set(v.x, v.y, v.z); car.group.rotation.y = v.h;
    if (player.shadowBlob) { player.shadowBlob.position.y = 0.05 - (G.ride ? 0 : v.y); player.shadowBlob.material.opacity = Math.max(0.25, 1 - v.y * 0.15); }
    if (crash.on) { for (const w of car.wheels) w.spin.rotation.x += 6 * dt * w.side; return; }
    if (car.bike) {
      // motor: merkezkaç dengesine göre viraja yatar; frende öne dalar, güçlü gazda ön hafifler
      const lean = clamp(Math.atan2(-v.accLat, 9.81) * 0.9 + (Math.abs(v.vf) > 4 ? (v.steerA / Math.max(0.05, v.s.steer)) * 0.06 : 0), -0.92, 0.92);
      car.visual.rotation.order = 'YXZ';
      car.lean = damp(car.lean || 0, v.air ? 0 : lean, 9, dt);
      car.visual.rotation.z = car.lean;
      car.visual.rotation.x = damp(car.visual.rotation.x, clamp(-v.accLong * 0.0024, -0.045, 0.03) - v.slope, v.air ? 4 : 10, dt);
      car.wh = damp(car.wh || 0, car.whT || 0, car.whT ? 2.4 : 5, dt); if (car.wh > 0.01) car.visual.rotation.x = Math.min(car.visual.rotation.x, -car.wh);
      car.visual.position.y = car.visual.rotation.x < 0 ? Math.sin(-car.visual.rotation.x) * 0.7 * (v.air ? 0 : 1) : 0;
      if (car.rider) {
        // sürücü viraja sarkar, iç dizini açar; hızlandıkça depoya yatar
        const kR = clamp(car.lean / 0.7, 0, 1), kL = clamp(-car.lean / 0.7, 0, 1), kT = clamp((v.kmh - 55) / 110 + (v.nitroOn ? 0.3 : 0), 0, 1) * (1 - Math.max(kL, kR) * 0.7) * (v.brake > 0.2 ? 0 : 1);
        const mi = car.mi || (car.mi = [0, 0, 0]); mi[0] = damp(mi[0], kL, 7, dt); mi[1] = damp(mi[1], kR, 7, dt); mi[2] = damp(mi[2], kT, 4, dt);
        for (const c of car.rider.children) if (c.isMesh && c.morphTargetInfluences) for (let q = 0; q < 3; q++) c.morphTargetInfluences[q] = mi[q];
        // motor titreşimi ve yol sarsıntısı
        car.rider.position.y = Math.sin(G.t * 31) * 0.0012 * clamp(v.kmh / 60, 0.4, 1.6) + Math.sin(G.t * 9.3) * 0.003 * clamp(v.kmh / 80, 0, 1);
        { const hh = car.rider.children.find((c) => c.userData.head), hs = car.rider.userData.heads; if (hh && hs) { hh.position.copy(car.rider.userData.headPos); for (let q = 0; q < 3; q++) hh.position.addScaledVector(hs[q], mi[q]); } }
        const h = car.rider.children.find((c) => c.userData.head); if (h) { h.rotation.z = -car.lean * 0.55; h.rotation.y = damp(h.rotation.y, -v.steerA * 1.1 + car.lean * -0.25, 6, dt); h.visible = !(cam.mode === 2 && state !== 'photo'); }
      }
    } else {
    // süspansiyon: gövde virajda dışa yatar, frende öne dalar, gazda arkaya çöker, vites geçişinde kafa sallar
    const S = car.sus || (car.sus = { r: new Spring(1.75, 0.42), p: new Spring(1.9, 0.38), y: new Spring(2.3, 0.3), gear: v.gear }), soft = v.def.id === 'suv' || v.def.id === 'dolmus' ? 1.4 : v.def.id === 'v12' || v.def.id === 'gt' ? 0.75 : 1;
    if (v.gear !== S.gear) { if (v.gear > S.gear && S.gear > 0 && input.state.throttle > 0.4) S.p.kick(0.16 * soft); S.gear = v.gear; }
    const rough = Math.min(1, v.speed / 45); if (!v.air && v.speed > 3 && Math.random() < dt * (3 + v.speed * 0.25)) { S.y.kick((Math.random() - 0.5) * 0.16 * rough); S.r.kick((Math.random() - 0.5) * 0.045 * rough); }
    if (S.air && !v.air) S.y.kick(-Math.min(1.1, (v.landV || 0) * 0.16)); S.air = v.air;
    const roll = clamp(S.r.step(clamp(v.accLat * 0.0058 * soft, -0.085, 0.085), dt), -0.12, 0.12), pitch = clamp(S.p.step(clamp(-v.accLong * 0.0056 * soft, -0.055, 0.075), dt), -0.09, 0.1);
    car.visual.rotation.z = roll;
    car.slopeV = damp(car.slopeV || 0, v.slope, v.air ? 4 : 12, dt); car.visual.rotation.x = pitch - car.slopeV;
    car.visual.position.y = Math.abs(roll) * 0.3 + clamp(S.y.step(0, dt), -0.07, 0.05);
    }
    for (const w of car.wheels) {
      if (w.front) w.pivot.rotation.y = -v.steerA;
      let spin = v.vf / player.def.wheelR;
      if (!w.front && v.rearSpin) spin = 40;
      if (!w.front && input.state.handbrake) spin = 0;
      w.spin.rotation.x += spin * dt * w.side;
    }
    // ışıklar
    const night = tmode() === 'night' || world.weather !== 'clear';
    player.tailM.emissiveIntensity = v.braking || (input.state.brake > 0 && v.vf > 0.5) ? 4.5 : night ? 1.6 : 0.5;
    player.headM.emissiveIntensity = night ? 5 : 1.0;
    player.spot.intensity = tmode() === 'night' ? (player.def.bike ? 105 : 160) : tmode() !== 'day' && world.weather !== 'clear' ? 60 : 0;
    { const nt = tmode() === 'night', dim = world.weather !== 'clear' && tmode() !== 'day', hazy = ['fog', 'rain', 'storm', 'snow'].includes(world.weather);
      player.beamMat.uniforms.op.value = player.def.bike && cam.mode === 2 ? 0 : nt ? (world.weather === 'fog' ? 0.3 : hazy ? 0.2 : 0.09) : dim ? 0.08 : world.weather === 'fog' ? 0.05 : 0;
      lampU.headY.value = v.y; lampU.headP.value.set(v.x + Math.sin(v.h) * player.def.L / 2, v.z + Math.cos(v.h) * player.def.L / 2, Math.sin(v.h), Math.cos(v.h)); lampU.headW.value = player.def.bike ? 0.05 : player.def.Wd * 0.34; player.headI = nt ? 2.3 : dim ? 1.1 : hazy ? 0.5 : 0; }
    const flick = 0.85 + Math.random() * 0.35;
    for (const f of player.flames) { f.visible = v.nitroOn; f.scale.set(flick, flick, 0.8 + Math.random() * 0.7); }
  }

  // ---------- EFEKTLER ----------
  function updateEffects(dt) {
    const v = player.veh, d = player.def;
    const c = Math.cos(v.h), s = Math.sin(v.h);
    const track = d.bike ? 0.001 : d.Wd / 2 - d.wheelW / 2 - 0.03;
    const zr = player.car.dims.zR, zf = player.car.dims.zF;
    const w2w = (lx, lz) => [v.x + lx * c + lz * s, v.z - lx * s + lz * c];
    const fx = Math.sin(v.h), fz = Math.cos(v.h);
    const front = v.braking && v.skid > 0.4 && v.drift < 0.2;
    const two = G.duo && player === G.duo.p[1], wheelsList = [[track, zr, two ? 'rl2' : 'rl'], [-track, zr, two ? 'rr2' : 'rr']];
    if (front) wheelsList.push([track, zf, two ? 'fl2' : 'fl'], [-track, zf, two ? 'fr2' : 'fr']);
    else { skid.add(two ? 'fl2' : 'fl', 0, 0, 0, 0, 0); skid.add(two ? 'fr2' : 'fr', 0, 0, 0, 0, 0); }
    const wet = world.weather === 'rain' || world.weather === 'storm', snow = world.weather === 'snow';
    for (const [lx, lz, id] of wheelsList) {
      const [x, z] = w2w(lx, lz);
      skid.add(id, x, z, fx, fz, snow ? v.skid * 0.5 : wet ? v.skid * 0.3 : v.skid, d.bike ? 0.14 : d.wheelW || 0.26);
      if (v.skid > 0.35) for (let em = Math.min(5, dt * (wet ? 30 : settings.quality === 'low' ? 24 : 52) * v.skid + Math.random()) | 0; em > 0; em--) {
        const lum = tmode() === 'night' ? 0.32 : tmode() === 'day' ? 0.9 : 0.7;
        const col = (wet ? [0.75, 0.82, 0.9] : snow ? [0.95, 0.97, 1] : [0.85, 0.85, 0.85]).map((q) => q * lum);
        const bk = Math.random() * dt; parts.emit(x - v.vx * bk, 0.3, z - v.vz * bk, -v.vx * 0.12 + (Math.random() - 0.5) * 1.5, 0.4 + Math.random() * 0.6, -v.vz * 0.12 + (Math.random() - 0.5) * 1.5, wet ? 1.0 : 1.3 + Math.random() * 1.1, 0.5 + Math.random() * 0.3, wet ? 1.5 : 2.4, col[0], col[1], col[2], wet ? 0.2 : 0.12 + 0.12 * v.skid);
      }
    }
    // Yağmurda tekerlek sıçraması
    if (wet && v.speed > 12 && Math.random() < dt * 30) {
      const [x, z] = w2w((Math.random() < 0.5 ? 1 : -1) * track, zr);
      const l = tmode() === 'day' ? 0.8 : 0.42; parts.emit(x, 0.2, z, -v.vx * 0.3, 1.5, -v.vz * 0.3, 0.6, 0.4, 2.2, l, l * 1.05, l * 1.1, 0.07);
    }
    // Çarpma
    crashCheck();
    if (v.impact > 5) {
      cam.shake = Math.min(1, cam.shake + v.impact / 18);
      audio.impact(v.impact);
      if (G.taxi && G.taxi.phase === 'drop') G.taxi.damage += v.impact;
      addDamage((v.impact - 5) * 0.012);
      if (v.impact > 7 && player.dfx) {
        // çarpma yönü: engelden uzağa bakan SDF eğimi → aracın yerel koordinatına çevir
        const g = v.impactN || M.sdfGrad(v.x, v.z);
        const gx = g[0], gz = g[1];
        const c = Math.cos(v.h), sn = Math.sin(v.h);
        // dünya → yerel: yerel x = (c, -s), yerel z = (s, c)
        const nx = -(gx * c - gz * sn), nz = -(gx * sn + gz * c);
        const hx = player.def.Wd / 2, hz = player.def.L / 2;
        const sc = 1 / Math.max(Math.abs(nx) / hx, Math.abs(nz) / hz);
        player.dfx.dent(nx * sc, 0.62, nz * sc, nx, nz, Math.min(0.24, (v.impact - 6) * 0.016));
      }
      const [nx, nz] = v.impactN;
      for (let i = 0; i < Math.min(24, v.impact * 1.5); i++) {
        parts.emit(v.x - nx * 1.0, 0.6, v.z - nz * 1.0, (Math.random() - 0.5) * 8 + nx * 4, Math.random() * 5, (Math.random() - 0.5) * 8 + nz * 4, 0.5 + Math.random() * 0.4, 0.12, -0.1, 1.0, 0.7, 0.25, 1, 1);
      }
    }
    v.impact = 0;
    // Hasar: kaputtan hafif tütme
    if (v.damage > 0.6 && Math.random() < dt * 7) { // ince, hemen dağılan tütme: aracı ve yolu kapatmaz
      const [x, z] = w2w((Math.random() - 0.5) * 0.6, d.L * 0.32);
      const lum = 0.42 * (tmode() === 'night' ? 0.5 : 1);
      parts.emit(x, 1.0, z, -v.vx * 0.25 + (Math.random() - 0.5) * 0.6, 1.2 + Math.random(), -v.vz * 0.25 + (Math.random() - 0.5) * 0.6, 0.7 + Math.random() * 0.4, 0.22, 0.55, lum, lum, lum, 0.05);
    }
    if (!two) parts.update(dt, renderer.domElement.height * (G.duo ? G.duo.vh : 1));
  }

  // ---------- HUD ----------
  const speedo = new UI.Speedo($('speedo'));
  // ---------- ARABALI VAPUR ----------
  let rideWait = 0, rideHint = -99, rideBusy = false;
  const fadeCut = (fn) => { rideBusy = true; $('fade').classList.add('on'); setTimeout(() => { if (state === 'play' && rideBusy) fn(); rideBusy = false; $('fade').classList.remove('on'); }, 300); };
  const snapChase = () => { const v = player.veh; cam.h = v.h; cam.pos.set(v.x - Math.sin(v.h) * 6.4, 2.2 + v.y, v.z - Math.cos(v.h) * 6.4); };
  function rideCheck(dt) { // serbest sürüşte iskele alanında durunca biniş
    if (!carFerry || G.mode !== 'free' || crash.on || G.wreckT > 0 || rideBusy) return; const v = player.veh, k = carFerry.zoneAt(v.x, v.z);
    if (k < 0) { rideWait = 0; const n = carFerry.near(v.x, v.z); if (n >= 0 && G.t - rideHint > 90 && v.speed < 30) { rideHint = G.t; UI.toast(`⛴️ ${carFerry.docks[n].name} arabalı vapur iskelesi: sarı alanda dur, ${carFerry.docks[1 - n].name} yakasına geç (₺${FARE})`, 3200); } return; }
    if (G.rideOff) { return; } if (v.speed > 0.8) { rideWait = 0; return; }
    if (!carFerry.docked(k)) { if (rideWait <= 0) { UI.toast(`⛴️ Vapur yolda, ${carFerry.eta()} sn sonra burada`, 1800); rideWait = 2; } rideWait -= dt; return; }
    rideWait += dt; if (rideWait < 0.9 || carFerry.flap < 1) return; rideWait = 0;
    const fee = records.money >= FARE ? FARE : 0; records.money -= fee; save(); input.enabled = false; v.vx = v.vz = 0;
    fadeCut(() => { G.ride = carFerry.begin(k); acc = 0; document.body.classList.add('riding'); carFerry.ride(G.ride, 0, v, G.t); snapChase(); G.rideOff = true; UI.toast(fee ? `⛴️ Vapura biniliyor · -₺${fee}` : '⛴️ Bu sefer bizden, iyi yolculuklar', 1800); });
  }
  function rideEnd() { G.ride = null; cam.override = null; rideBusy = false; $('fade').classList.remove('on'); $('rideSkip').classList.add('hidden'); document.body.classList.remove('riding'); }
  const rideSkip = () => { const R = G.ride; if (!R || R.ph !== 'sail' || rideBusy || state !== 'play') return; fadeCut(() => { if (G.ride !== R || R.ph !== 'sail') return; carFerry.finish(R); carFerry.update(0, G.t, player.veh, true); rideShore(R); carFerry.ride(R, 0, player.veh, G.t); snapChase(); }); };
  const rideShore = (R) => { cam.override = null; $('rideSkip').classList.add('hidden'); snapChase(); UI.flash(carFerry.docks[R.to].name, 'Karaya çıkıyorsun', 1500); };
  $('rideSkip').onclick = rideSkip; addEventListener('keydown', (e) => { if (e.code === 'Enter' && G.ride) rideSkip(); });
  function rideFrame(dt, inp, time) {
    const R = G.ride, v = player.veh; carFerry.update(dt, time, v, true); const ev = carFerry.ride(R, dt, v, time);
    if (ev === 'aboard') { audio.ferryHorn(1); $('rideSkip').classList.remove('hidden'); UI.toast(`⛴️ ${carFerry.docks[R.to].name} yakasına · C ya da kamera düğmesi: görünüm`, 2600); }
    if (ev === 'arrived') rideShore(R);
    if (R.ph === 'sail' && !R.view && !carFerry.docked(R.to)) cam.override = carFerry.camera(camera.aspect < 1); else if (cam.override) { cam.override = null; snapChase(); }
    if (ev === 'done') { v.vx = v.vz = v.vf = 0; v.y = 0; v.slope = 0; G.lastGood = { x: v.x, z: v.z }; badges.add('ferry', 1); rideEnd(); input.enabled = true; save(); UI.toast(`${carFerry.docks[R.to].name} · iyi yolculuklar`, 1600); }
    city.update(dt); walkers.update(dt, v, v); if (tramway.ok) tramway.update(dt, { player: v, vehicles: [v, ...traffic.cars], signalStop: city.stopAhead });
    traffic.night = world.nightAmt; traffic.focus = v; traffic.update(dt, [v]); updateCycle(dt); stormUpdate(dt); audio.windG = world.wind ? world.wind.g : 0; audio.update(v, 0, world.weather, true); if (Math.random() < dt * 0.12) audio.gull();
    G.t += dt; updatePlayerVisual(dt); updateEffects(dt); guide.visible = false;
  }
  const minimap = new UI.Minimap($('minimap'));

  // ---------- İKİ KİŞİLİK YARIŞ ----------
  // Tek oyunculu kod aynen kullanılır: her oyuncu için araç, kamera ve giriş sırayla "etkin" yapılır.
  let duoHud = null, duoCar = null; const duoSeries = [0, 0], CAMK = ['mode', 'h', 'shake', 'orbit', 'tilt', 'lastT', 'lastYaw'];
  const camSnap = (o) => { for (const k of CAMK) o[k] = cam[k]; (o.pos ||= new THREE.Vector3()).copy(cam.pos); (o.look ||= new THREE.Vector3()).copy(cam.look); o.fov = camera.fov; return o; };
  const camLoad = (o) => { for (const k of CAMK) cam[k] = o[k]; cam.pos.copy(o.pos); cam.look.copy(o.look); camera.fov = o.fov; };
  function duoUse(i, fn) { const D = G.duo, p0 = player; player = D.p[i]; camLoad(D.cams[i]); Object.assign(input.state, D.inp[i]); try { fn(D.p[i], i); } finally { camSnap(D.cams[i]); player = p0; } }
  const duoDefs = () => CAR_DEFS;
  function duoMenu() {
    const L = duoDefs(), me = CAR_DEFS[settings.car]; if (!duoCar || !L.includes(duoCar)) duoCar = L.find((d) => d !== me && !!d.bike === !!me.bike) || me;
    const draw = () => { $('duoP1').textContent = me.name; $('duoP2').textContent = duoCar.name; $('duoSame').classList.toggle('sel', duoCar === me); };
    const step = (d) => { duoCar = L[(L.indexOf(duoCar) + d + L.length) % L.length]; draw(); }; $('duoPrev').onclick = () => step(-1); $('duoNext').onclick = () => step(1); $('duoSame').onclick = () => { duoCar = me; draw(); };
    $('duoHelp').innerHTML = touch ? 'Ekran ikiye bölünür, herkes kendi yarısındaki düğmeleri kullanır. Gaz otomatiktir. En rahatı telefonu yan tutmak.' : '<b>1. Oyuncu:</b> W A S D · Boşluk el freni · Sol Shift nitro · R yola dön<br><b>2. Oyuncu:</b> Yön tuşları · Enter el freni · Sağ Shift nitro · Silme tuşu yola dön<br>Kumanda takılıysa 2. oyuncu kullanır; iki kumanda varsa ikisi de.';
    draw(); $('duoStart').classList.remove('hidden');
  }
  $('duoGo').onclick = () => { $('duoStart').classList.add('hidden'); duoSeries[0] = duoSeries[1] = 0; startRun(); }; $('duoCancel').onclick = () => $('duoStart').classList.add('hidden');
  addEventListener('keydown', (e) => { if (G.duo && state === 'play' && e.code === 'Backspace') { e.preventDefault(); duoRespawn(1); } });
  function duoBegin(P) {
    const a = player, d2 = duoCar || a.def, stock = (d) => tunedStats(d, { motor: 0, turbo: 0, tire: 0, brake: 0 }), hex = d2.paints.find((h) => h !== a.paint) || d2.paints[0], b = makePlayer(d2, hex, true);
    b.spot = { intensity: 0 }; a.veh.s = stock(a.def); b.veh.s = stock(d2); b.veh.gripMul = a.veh.gripMul; b.veh.assist = a.veh.assist = { ...a.veh.assist, manual: false }; b.veh.fuel = 1; b.veh.limp = false;
    const q = M.samplePath(P, 0, 2.4); b.veh.reset(q.x, q.z, Math.atan2(q.dx, q.dz)); if (a.car.bike !== true && b.setNeon) b.setNeon(null);
    if (!duoHud) { duoHud = createDuoHud($('duoHud'), input, touch); duoHud.pause.onclick = () => togglePause(true); }
    const mk = (p) => { const v = p.veh; return { mode: 0, h: v.h, shake: 0, orbit: 0, tilt: 0, lastT: 0, lastYaw: v.h, pos: new THREE.Vector3(v.x - Math.sin(v.h) * 8, 4, v.z - Math.cos(v.h) * 8), look: new THREE.Vector3(v.x, 1, v.z), fov: 57 }; };
    G.duo = { p: [a, b], home: camSnap({}), pr: [0, 1].map(() => createProgress(M, P, raceCPs, G.laps)), ctl: createDuoInput(input, touch), cams: [mk(a), mk(b)], stuck: [0, 0], wait: null, vh: 1, acc: 0, P };
    G.duo.inp = [0, 1].map((i) => ({ ...G.duo.ctl.read(i, 0, 0, false) }));
    perf.duo = true; document.body.classList.add('duo'); $('duoHud').classList.remove('hidden'); applyQuality(); duoHud.msg(-1, '3', 5000);
  }
  function duoEnd() {
    const D = G.duo; if (!D) return; G.duo = null; perf.duo = false; player = D.p[0]; scene.remove(D.p[1].car.group); disposeCar(D.p[1].car); world.reflect.hide = world.reflect.hide.filter((o) => { let q = o; while (q) { if (q === D.p[1].car.group) return false; q = q.parent; } return true; });
    player.car.group.add(player.spot, player.spot.target); camLoad(D.home); renderer.setScissorTest(false); renderer.setViewport(0, 0, innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    document.body.classList.remove('duo'); $('duoHud').classList.add('hidden'); for (const k in input.touch) if (/^d[01]/.test(k)) input.touch[k] = false; applyQuality();
  }
  function duoRespawn(i) { const D = G.duo; if (!D || G.countdown > 0 || D.pr[i].fin != null) return; const v = D.p[i].veh, s = M.samplePath(D.P, D.pr[i].s, i ? 1.8 : -1.8); v.reset(s.x, s.z, Math.atan2(s.dx, s.dz)); D.stuck[i] = 0; D.cams[i].h = v.h; duoHud.msg(i, 'Yola döndün', 900); }
  function duoStep(dt, time) {
    const D = G.duo, V = D.p.map((p) => p.veh);
    if (G.countdown > 0) { const b = Math.ceil(G.countdown); G.countdown -= dt; const a = Math.ceil(G.countdown); if (a !== b) { if (a > 0 && a <= 3) { duoHud.msg(-1, String(a), 5000); audio.countBeep(false); } else if (a <= 0) { duoHud.msg(-1, 'BAŞLA!', 900); audio.countBeep(true); input.enabled = true; } } }
    else if (!G.finished) G.t += dt;
    const go = !(G.countdown > 0) && !G.finished; for (let i = 0; i < 2; i++) Object.assign(D.inp[i], D.ctl.read(i, dt, V[i].kmh, go && D.pr[i].fin == null));
    D.acc += dt; let n = 0; const nit = V.map((v) => v.nitroOn);
    while (D.acc >= STEP && n < 30) {
      for (let i = 0; i < 2; i++) { V[i].ext = world.lodos.accelAt(V[i].x, V[i].z); V[i].step(STEP, D.inp[i]); V[i].collide(); }
      if (Math.abs(V[0].x - V[1].x) < 7 && Math.abs(V[0].z - V[1].z) < 7) { // iki araç birbirini iter: momentum korunur
        const ax = V[0].vx, az = V[0].vz, hit = V[0].collideWith(V[1], V[1].s.mass, (dx, dz) => { V[1].x += dx; V[1].z += dz; }); if (hit) { const k = V[0].s.mass / V[1].s.mass; V[1].vx -= (V[0].vx - ax) * k; V[1].vz -= (V[0].vz - az) * k; V[1].impact = Math.max(V[1].impact, hit); V[1].impactN = [-V[0].impactN[0], -V[0].impactN[1]]; }
      }
      D.acc -= STEP; n++;
    }
    if (n === 30) D.acc = 0; if (V.some((v, i) => v.nitroOn && !nit[i])) audio.nitroStart();
    city.update(dt); walkers.update(dt, V[0], V[0]); if (tramway.ok) { tramway.update(dt, { player: V[0], vehicles: V, signalStop: city.stopAhead }); for (const v of V) if (Math.abs(v.z - tramway.z) < 8 && Math.abs(v.x - tramway.x) < 26) for (const tb of tramway.bodies) v.collideWith(tb, 40000, null); }
    traffic.update(dt, V); updateCycle(dt); stormUpdate(dt);
    for (let i = 0; i < 2; i++) {
      const v = V[i], pr = D.pr[i]; if (!Number.isFinite(v.x + v.z + v.h + v.vx + v.vz) || Math.abs(v.x) > M.W + 20 || Math.abs(v.z) > M.W + 20) { v.vx = v.vz = 0; duoRespawn(i); }
      if (go) { const blocked = M.sdfAt(v.x, v.z) < -0.3 || (Math.abs(v.vf) < 1 && D.inp[i].throttle > 0.5); D.stuck[i] = blocked ? D.stuck[i] + dt : 0; if (D.stuck[i] > 3) duoRespawn(i); }
      const ev = go ? pr.update(dt, v, G.t) : null;
      if (ev === 'cp') audio.chime(); if (ev === 'lap') { duoHud.msg(i, `TUR ${pr.lap + 1}/${G.laps}`); audio.chime(); }
      if (ev === 'finish') { const first = D.pr[1 - i].fin == null; duoHud.msg(i, first ? 'BİTTİ! Birinci 🏆' : 'BİTTİ!', 60000); audio.chime(); if (first) { D.wait = WAIT; duoHud.msg(1 - i, `Rakip bitirdi, ${WAIT} sn kaldı`, 2600); } }
      if (pr.wrong > 0.8) duoHud.msg(i, 'TERS YÖN', 300);
    }
    if (D.wait != null && !G.finished) { D.wait -= dt; if (D.wait <= 0 || D.pr.every((q) => q.fin != null)) duoFinish(); }
    for (let i = 0; i < 2; i++) duoUse(i, () => { updatePlayerVisual(dt); updateEffects(dt); });
    audio.windG = world.wind ? world.wind.g : 0; const lead = V[0].speed >= V[1].speed ? 0 : 1; audio.update(V[lead], D.inp[lead].throttle, world.weather, true); { const o = V[1 - lead]; audio.rival(D.p[1 - lead].def, o.rpm, 14, lead ? -4 : 4, 0); }
    const ahead = D.pr[0].fin != null || D.pr[1].fin != null ? result(D.pr[0], D.pr[1]).w : D.pr[0].prog >= D.pr[1].prog ? 0 : 1, gap = Math.abs(D.pr[0].prog - D.pr[1].prog);
    for (let i = 0; i < 2; i++) duoHud.update(i, { pos: i === ahead ? 1 : 2, text: `Tur ${Math.min(D.pr[i].lap + 1, G.laps)}/${G.laps} · ${D.pr[i].fin != null ? UI.fmtTime(D.pr[i].fin) : gap < 2 ? 'yan yana' : `${i === ahead ? '+' : '−'}${Math.round(gap)} m`}`, kmh: Math.round(V[i].kmh), nitro: V[i].nitro });
  }
  function duoFinish() {
    const D = G.duo, r = result(D.pr[0], D.pr[1]); duoSeries[r.w]++; const line = (i) => `${NAMES[i]} · ${D.p[i].def.name}: <b>${D.pr[i].fin != null ? UI.fmtTime(D.pr[i].fin) : 'bitiremedi'}</b>`;
    showResults(`${NAMES[r.w]} kazandı! 🏆`, `${line(r.w)}<br>${line(1 - r.w)}${r.gap != null ? `<br>Fark: ${r.gap.toFixed(2)} sn` : ''}<br>Seri: <b>${duoSeries[0]} – ${duoSeries[1]}</b>`, 1500);
  }
  function duoRender(dt, time) {
    const D = G.duo, PN = panes(innerWidth, innerHeight), V = D.p.map((p) => p.veh), nt = tmode() === 'night', sp = D.p[0].spot; D.vh = PN[0][3] / innerHeight;
    world.reflect.allowed = false; wetU.reflOn.value = 0; lampU.lampI.value = world.lampOn || 0; liveRefl.update(V[0], 0, [], 1 / 60); renderer.toneMappingExposure = (world.exposure || 0.6) * (1 + bolt.f * bolt.f * 1.3); renderer.setScissorTest(true); world.viewH = renderer.domElement.height * D.vh;
    for (let i = 0; i < 2; i++) duoUse(i, (p) => {
      const [x, y, w, h] = PN[i], v = p.veh, tg = D.pr[i].target(); camera.aspect = w / h; updateCamera(dt);
      if (i === 0) world.update(dt, time, camera, v); else { world.setView(camera, v); world.updatePrecip(0, camera); }
      gates.forEach((g, k) => { g.visible = k === D.pr[i].cp % raceCPs.length; }); guide.visible = D.pr[i].fin == null; guide.position.set(v.x + Math.sin(v.h) * 2.4, 2.45 + Math.sin(time * 3) * 0.08, v.z + Math.cos(v.h) * 2.4); guide.rotation.y = Math.atan2(tg.x - v.x, tg.z - v.z);
      lampU.headY.value = 0; lampU.headP.value.set(v.x + Math.sin(v.h) * p.def.L / 2, v.z + Math.cos(v.h) * p.def.L / 2, Math.sin(v.h), Math.cos(v.h)); lampU.headW.value = p.def.bike ? 0.05 : p.def.Wd * 0.34; lampU.headI.value = nt ? 2.3 : p.headI || 0; sp.intensity = nt ? 160 : 0; p.car.group.add(sp, sp.target);
      renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.render(scene, camera);
      const c0 = minimap.c, g0 = minimap.g; minimap.c = duoHud.maps[i]; minimap.g = minimap.c.getContext('2d'); minimap.draw(v.x, v.z, v.h, [{ x: tg.x, z: tg.z, color: '#22d3ee', r: 4, ring: true, edge: true }, { x: V[1 - i].x, z: V[1 - i].z, color: i ? '#ff4d57' : '#4da3ff', r: 4, edge: true }], 0.6); minimap.c = c0; minimap.g = g0;
    });
  }
  let zoneT = 0, lastZone = '';
  function updateHUD(dt) {
    const v = player.veh;
    { const m = v.manual, b = document.body.classList; if (m !== b.contains('manual')) b.toggle('manual', m);
      if (m) { const g = v.vf < -0.5 ? 'R' : String(v.gear), el = $('gNum'); if (el.textContent !== g) el.textContent = g; $('gUp').classList.toggle('hint', v.gear > 0 && v.gear < 6 && v.gearX > 0.9); $('gDown').classList.toggle('hint', v.gear > 1 && v.gearX < 0.42); } }
    speedo.draw(v.kmh, v.rpm, v.gear, v.nitro, v.nitroOn, v.s.maxSpeed * 3.6);
    zoneT -= dt;
    if (zoneT <= 0) {
      zoneT = 0.5;
      const z = M.zoneAt(v.x, v.z); { const bi = M.BRIDGES.findIndex((b) => b.name === z); if (bi >= 0) badges.mark('bridges', bi); else if (z !== 'İstanbul Boğazı') badges.mark('zones', z); }
      if (z !== lastZone) { if (lastZone && G.mode === 'free') UI.toast(z, 1400); lastZone = z; }
      $('zoneName').textContent = settings.time === 'cycle' ? `${z} · ${hourText()}` : z;
    }
    const markers = [];
    for (const c of traffic.cars) markers.push({ x: c.x, z: c.z, color: 'rgba(255,255,255,0.5)', r: 1.6 });
    if (tramway.ok) for (let k = -1; k <= 1; k++) markers.push({ x: tramway.x + k * 11, z: tramway.z, color: '#e11d48', r: 2.2 });
    for (const r of racers) markers.push({ x: r.x, z: r.z, color: r.color, r: 3, edge: false });
    if (G.target && onTrack(G.mode)) markers.push({ x: G.target.x, z: G.target.z, color: '#22d3ee', r: 4, ring: true, edge: true });
    if (G.shift && !G.finished) markers.push({ x: G.shift.target.x, z: G.shift.target.z, color: G.shift.phase === 'shop' ? '#ffc531' : '#22c55e', r: 4.5, ring: true, edge: true });
    if (G.taxi) { const t = G.taxi.phase === 'pick' ? G.taxi.pick : G.taxi.dst; markers.push({ x: t.x, z: t.z, color: G.taxi.phase === 'pick' ? '#ffc531' : '#22c55e', r: 4.5, ring: true, edge: true }); }
    if (G.mode === 'free') markers.push(...acts.markers(v));
    if (G.mode === 'free' && carFerry) { for (const d of carFerry.docks) markers.push({ x: d.x, z: d.z, color: '#ffc531', r: 4, ring: true }); markers.push({ x: carFerry.pose.x, z: carFerry.pose.z, color: '#ffffff', r: 3 }); }
    if (G.mode === 'free' || G.mode === 'taxi') markers.push(...city.markers());
    for (const c of police.cops) markers.push({ x: c.veh.x, z: c.veh.z, color: Math.floor(G.t * 6) % 2 ? '#ff2b38' : '#2b6bff', r: 4, edge: true });
    for (const b of police.blocks || []) markers.push({ x: b.x, z: b.z, color: '#f97316', r: 4.5, edge: true });
    $('moneyVal').textContent = '₺' + records.money.toLocaleString('tr-TR');
    updateDamageHUD();
    minimap.draw(v.x, v.z, v.h, markers, cam.mode === 1 ? 0.6 : 0.85);
    // mod kutusu
    let top = '', big = '', bot = '';
    if (G.mode === 'free') {
      top = `DRIFT PUANI · 🧿 ${records.nazar.length}/${acts.nazars.length}`; big = Math.round(G.totalDrift).toLocaleString('tr-TR');
      bot = G.drift > 0 ? `+${Math.round(G.drift)} ×${(1 + Math.min(3, G.driftCombo || 0)).toFixed(1)}` : 'El freni + direksiyon = drift';
      if (G.streetHud && !(G.drift > 0)) { const h = G.streetHud; top = `🛣️ ${h.active}`; big = h.t.toFixed(1) + ' sn'; bot = `%${Math.round(h.frac * 100)} · rekor ${h.best != null ? h.best.toFixed(2) + ' sn' : 'yok'}`; }
    } else if (G.mode === 'race' || G.mode === 'time') {
      top = G.kind === 'elim' ? `${G.pos || 1}/${racers.length + 1} · ELEME` : G.mode === 'race' ? `${G.pos || 1}/${racers.length + 1} · TUR ${Math.min(G.lap + 1, G.laps)}/${G.laps}` : `TUR ${Math.min(G.lap + 1, G.laps)}/${G.laps}`;
      big = UI.fmtTime(G.t);
      bot = `Kontrol noktası ${Math.max(0, G.cpNext - 1)}/${raceCPs.length - 1}`;
      if (G.kind === 'elim') { big = `${Math.max(0, Math.ceil(G.elimT))} sn`; bot = (G.pos || 1) > racers.length ? 'SONUNCUSUN: birini geç!' : 'sonuncu elenecek'; }
      else if (G.kind === 'time') { const g = LV.timeGoals(G.event.stage, v.s.maxSpeed), i = g.filter((t) => G.t <= t).length; bot = i ? `${'★'.repeat(i)} için ${UI.fmtTime(g[i - 1]).slice(0, -3)}` : 'Süre hedefi kaçtı'; }
    } else if (G.mode === 'police') {
      top = `ARANMA ${'★'.repeat(police.heat || 1)}${'☆'.repeat(5 - (police.heat || 1))}`;
      big = UI.fmtTime(G.t);
      if (!police.cops.length) bot = 'Polis geliyor…';
      else if (police.bust > 0.3) bot = `YAKALANIYORSUN %${Math.round(police.bust / 3 * 100)} · hareket et!`;
      else if (police.evade > 0.3) bot = `İZİ KAYBETTİRİYORSUN %${Math.round(police.evade / police.evadeNeed * 100)} · saklan`;
      else bot = `En yakın polis ${Math.round(police.dmin || 0)} m · 150 m uzaklaş`;
    } else if (G.mode === 'kurye' && G.shift) {
      const S = G.shift, q = S.target, dm = Math.round(Math.hypot(v.x - q.x, v.z - q.z));
      top = `VARDİYA ${UI.fmtTime(S.left).slice(0, -3)} · ₺${S.earned.toLocaleString('tr-TR')}${S.streak > 1 ? ` · seri ${S.streak}` : ''}`;
      if (S.phase === 'shop') { big = 'Paketi al'; bot = `${q.name} · ${dm} m · dur ve al`; }
      else { big = S.timer >= 0 ? UI.fmtTime(S.timer) : 'GECİKTİ'; bot = `${q.name} · ${dm} m · 📦 %${Math.round(S.quality)}${S.drops.length > 1 ? ` · ${S.i + 1}/${S.drops.length}` : ''}`; }
    } else if (G.mode === 'drift' && G.cup) {
      const C = G.cup; top = `DRIFT ${C.table().findIndex((q) => q.me) + 1}/4 · ${Math.ceil(C.left)} sn`; big = C.score.toLocaleString('tr-TR');
      bot = C.chain > 0 ? `+${Math.round(C.chain).toLocaleString('tr-TR')} ×${(C.mult * (C.zone ? 2 : 1)).toFixed(1).replace('.', ',')}${C.zone ? ' · ÇİFT PUAN' : ''}` : C.zone ? 'VİRAJ: ÇİFT PUAN' : 'El freni + direksiyon';
    } else if (G.mode === 'taxi' && G.taxi) {
      top = G.event ? `KARİYER · ${G.taxiRides}/${G.event.ev.rides} yolcu` : `KAZANÇ ₺${records.money.toLocaleString('tr-TR')} · ${records.rides} yolcu`;
      if (G.taxi.phase === 'pick') { big = 'Yolcu bekliyor'; bot = `${Math.round(Math.hypot(v.x - G.taxi.pick.x, v.z - G.taxi.pick.z))} m · sarı ışığa git ve dur`; }
      else { big = UI.fmtTime(Math.max(0, G.taxi.timer)); bot = `${G.taxi.dst.name} · ${Math.round(Math.hypot(v.x - G.taxi.dst.x, v.z - G.taxi.dst.z))} m · ücret ₺${G.taxi.fare}`; }
    }
    $('mbTop').textContent = top; $('mbBig').textContent = big; $('mbBot').textContent = bot;
  }

  // ---------- DRIFT PUANI ----------
  function driftUpdate(dt) {
    const v = player.veh;
    G.driftPrev = G.drift;
    if (v.drift > 0.35 && v.speed > 9 && v.impact < 1) {
      G.drift += dt * v.speed * v.drift * 12 * (1 + Math.min(3, G.driftCombo || 0));
      G.driftIdle = 0;
      G.driftCombo = (G.driftCombo || 0) + dt * 0.25;
    } else if (G.drift > 0) {
      G.driftIdle += dt;
      if (G.driftIdle > 1.1) {
        G.totalDrift += G.drift;
        if (G.drift > 150) {
          const cash = Math.round(G.drift / 60);
          records.money += cash; save();
          UI.toast(`DRIFT +${Math.round(G.drift).toLocaleString('tr-TR')} · +₺${cash}`, 1400);
        }
        G.drift = 0; G.driftCombo = 0;
      }
    }
  }

  // ---------- YÖN OKU ----------
  function updateGuide() {
    let t = null;
    if (onTrack(G.mode)) t = G.target;
    else if (G.shift && !G.finished) t = G.shift.target;
    else if (G.taxi) t = G.taxi.phase === 'pick' ? G.taxi.pick : G.taxi.dst;
    guide.visible = !!t && cam.mode !== 2;
    if (!t) return;
    const v = player.veh;
    guide.position.set(v.x + Math.sin(v.h) * 2.4, 2.45 + Math.sin(G.t * 3) * 0.08, v.z + Math.cos(v.h) * 2.4);
    guide.rotation.y = Math.atan2(t.x - v.x, t.z - v.z);
  }

  // ---------- ANA DÖNGÜ ----------
  const timer = new THREE.Timer();
  timer.connect(document);
  let acc = 0;
  const STEP = 1 / 120;
  let fpsAcc = 0, fpsN = 0, autoChecked = false;
  function loop() {
    timer.update(); if (warm.show) return; // yükleme ekranı açıkken arkada garaj çizme
    const rawDt = Math.max(timer.getDelta(), 0);
    const dt0 = Math.min(rawDt, 0.2), dt = dt0 * (state === 'play' ? crash.scale() : 1);
    const time = timer.getElapsed();
    if (state === 'menu' || state === 'loading') {
      gv.idle += dt;
      if (garageHold != null) garageRot = garageHold;
      else if (gv.aim != null) { // en kısa yoldan hedef açıya dön
        const d = Math.atan2(Math.sin(gv.aim - garageRot), Math.cos(gv.aim - garageRot));
        garageRot += d * (1 - Math.exp(-dt * 4)); if (Math.abs(d) < 0.01) gv.aim = null;
      } else if (!gv.pts.size) {
        garageRot += gv.vel * dt; gv.vel *= Math.exp(-dt * 3.2);
        if (gv.hold) { garageRot += gv.hold * dt * 2.1; gv.idle = 0; } // düğme ya da ok tuşu basılı
        else if (gv.auto && !gv.inspect && gv.idle > 6) garageRot += dt * 0.25 * Math.min(1, (gv.idle - 6) / 1.5); // vitrin dönüşü: yalnız sen dokunana kadar
      }
      if (garageCar && garageCar.open && garageCar.open.update(dt).length) audio.doorShut();
      gv.k = damp(gv.k, gv.inspect ? 1 : 0, 6, dt);
      garageCarHolder.rotation.y = garageRot;
      const asp = innerWidth / innerHeight;
      gCam.aspect = asp;
      const gd = CAR_DEFS[settings.car], big = gd.bike ? 0.56 : Math.max(1, gd.L / 4.75, gd.cabin.roof / 1.6);
      if (asp < 1) {
        // dik ekran: araç dar yatay açıya sığsın diye geri çekil; görüntüyü kaydırıp aracı
        // başlık ile alttaki kart arasındaki boşluğa (ekranın ~üçte birine) yerleştir
        const r = 9.4 * big * clamp(0.8 / asp, 1, 2);
        gCam.fov = 40;
        gCam.position.set(Math.sin(0.55) * r, 2.0 + (big - 1) * 0.8, Math.cos(0.55) * r);
        gCam.lookAt(0, gd.bike ? 0.62 : 0.55 + (big - 1) * 0.6, 0);
        const H = innerHeight, Wd = innerWidth;
        gCam.setViewOffset(Wd, H, 0, H * lerp(0.15, 0.03, gv.k), Wd, H);
      } else {
        const r = 9.2 * big;
        gCam.fov = 32;
        gCam.position.set(Math.sin(0.55) * r, 1.6 * (0.6 + 0.4 * big) + (big - 1) * 0.8, Math.cos(0.55) * r);
        gCam.lookAt(-0.9 * big, gd.bike ? 0.16 : 0.05 + (big - 1) * 0.9, 0);
        // alçak yan ekran: araç, alttaki kartın üstünde kalan boşluğa sığsın
        if (innerHeight <= 520 && gv.k < 0.98) { gCam.position.multiplyScalar(lerp(1.42, 1, gv.k)); gCam.setViewOffset(innerWidth, innerHeight, innerWidth * -0.07 * (1 - gv.k), innerHeight * 0.17 * (1 - gv.k), innerWidth, innerHeight); }
        else if (gCam.view && gCam.view.enabled) gCam.clearViewOffset();
      }
      if (gv.k > 0.001 || gv.zoom !== 1) { // inceleme: araç ortada, yükseklik ve yakınlık parmakla
        const r = (asp < 1 ? 9.0 * clamp(0.98 / asp, 1, 2.4) : 8.6) * big * (gd.bike ? 0.8 : 1) * gv.zoom, el = 0.17 + gv.el, fv = gCam.fov, zm = lerp(gv.zoom, 1, gv.k);
        gCam.position.multiplyScalar(zm);
        gCam.position.lerp(gIns.set(Math.sin(0.55) * Math.cos(el) * r, 0.65 + Math.sin(el) * r, Math.cos(0.55) * Math.cos(el) * r), gv.k);
        gCam.fov = lerp(fv, asp < 1 ? 40 : 34, gv.k);
        gCam.lookAt(asp < 1 ? 0 : -0.9 * big * (1 - gv.k), lerp(gd.bike ? (asp < 1 ? 0.62 : 0.16) : asp < 1 ? 0.55 : 0.05 + (big - 1) * 0.9, gd.bike ? 0.6 : 0.62 * big, gv.k), 0);
      }
      { // kamera garajın içinde kalsın: dar ekranda geri çekilince duvarın ya da tavanın arkasına düşüyordu. Yaklaş, açıyı aynı oranda genişlet
        const q = gCam.position, t = Math.min(1, 14 / Math.abs(q.x), 11.9 / Math.abs(q.z), 4.6 / Math.abs(q.y));
        if (t < 1) { q.multiplyScalar(t); gCam.fov = Math.min(95, 2 * Math.atan(Math.tan(gCam.fov * Math.PI / 360) / t) * 180 / Math.PI); }
      }
      gCam.updateProjectionMatrix();
      render(garage, gCam);
      return;
    }
    if (!player) return;
    if (G.duo) { if (state === 'play') duoStep(dt0, time); duoRender(state === 'play' ? dt0 : 0, time); } else {
    if (state === 'play') {
      input.kmh = player.veh.kmh; const inp = input.update(dt); if (input.enabled && !crash.on) driveAssist(inp);
      if (G.ride) rideFrame(dt, inp, time); else {
      if (carFerry) { carFerry.night = (world.nightAmt || 0) * 1.4; carFerry.update(dt, time, player.veh, false); rideCheck(dt); if (G.rideOff && carFerry.zoneAt(player.veh.x, player.veh.z) < 0) G.rideOff = false; }
      if (!crash.on) G.preV = { x: player.veh.vx, z: player.veh.vz };
      if (input.tilt.on && input.tilt.active) $('tiltDot').style.left = `${50 + inp.steer * 46}%`;
      document.body.classList.toggle('intro', onTrack(G.mode) && (G.countdown > 3.4 || (G.fin && G.finished)));
      if (G.countdown > 3.4 && (inp.throttle > 0.5 && G.countdown < 5.4)) G.countdown = 3.4; // gaza basınca tanıtım geçilir
      if (G.fin && G.finished && onTrack(G.mode)) { const pr = M.projectOnPath(M.paths.race, player.veh.x, player.veh.z, G.sHint, 30), k = racerControl(player.veh, M.paths.race, pr.s, 1.5, racers.map((r) => r.veh), 0.5); inp.throttle = k.thr * 0.7; inp.brake = k.brk; inp.steer = k.steer; inp.nitro = inp.handbrake = false; }
      if (G.countdown > 0) {
        const before = Math.ceil(G.countdown);
        G.countdown -= dt;
        const after = Math.ceil(G.countdown);
        if (after !== before) {
          UI.lights(after > 0 && after <= 3 ? 4 - after : after <= 0 ? 4 : 0);
          if (after > 0 && after <= 3) { UI.flash(String(after), 'Hazır ol', 0); audio.countBeep(false); }
          else if (after <= 0) { UI.flash('BAŞLA!', '', 900); audio.countBeep(true); input.enabled = true; input.tilt.recenter(); launch(); }
        }
      } else if (!G.finished) G.t += dt;
      // fizik
      acc += dt;
      let steps = 0;
      const wasNitro = player.veh.nitroOn;
      while (acc >= STEP && steps < 30) {
        player.veh.ext = world.lodos.accelAt(player.veh.x, player.veh.z);
        player.veh.step(STEP, inp);
        player.veh.collide();
        for (const r of racers) { r.veh.ext = world.lodos.accelAt(r.veh.x, r.veh.z); r.veh.step(STEP, r.input || { throttle: 0, brake: 0, steer: 0, handbrake: true }); r.veh.collide(); }
        police.step(STEP);
        acc -= STEP; steps++;
      }
      if (steps === 30) acc = 0;
      if (!wasNitro && player.veh.nitroOn) audio.nitroStart();
      if (player.veh.landed) {
        const L0 = player.veh.landed; player.veh.landed = null;
        if (L0.v > 5) { cam.shake = Math.min(1, cam.shake + L0.v / 14); audio.impact(L0.v * 1.4); }
        if (L0.v > 8.5) addDamage((L0.v - 8.5) * 0.03);
        if (G.mode === 'free' && L0.t > 0.35) { const m = acts.onLand(L0, player.veh.takeoffX, player.veh.takeoffZ); if (m) { records.money += m; save(); } }
      }
      if (G.mode === 'time') { if (G.countdown <= 0 && !G.finished) ghost.record(G.t, player.veh); ghost.update(G.countdown > 0 ? 0 : G.t, player.veh); }
      city.update(dt);
      walkers.update(dt, player.veh, player.veh);
      if (tramway.ok && tramway.monuments) for (const mo of tramway.monuments) {
        if (!mo.seen && Math.hypot(mo.x - player.veh.x, mo.z - player.veh.z) < 30) { mo.seen = true; UI.toast(`🏛️ ${mo.name} · ${mo.info}`, 2600); }
      }
      // tramvay yakından geçerken ray uğultusu
      if (tramway.ok && audio.ctx && audio.noise) {
        if (!audio.tramHum) audio.tramHum = audio.loopNoise('lowpass', 170, 1.2);
        const d = Math.hypot(tramway.x - player.veh.x, tramway.z - player.veh.z);
        const k = Math.max(0, 1 - d / 60) * Math.min(1, tramway.state.v / 6);
        audio.tramHum.g.gain.setTargetAtTime(k * 0.22, audio.ctx.currentTime, 0.2);
        audio.tramHum.f.frequency.setTargetAtTime(120 + tramway.state.v * 18, audio.ctx.currentTime, 0.3);
      }
      if (tramway.ok) tramway.update(dt, { player: player.veh, vehicles: [player.veh, ...racers.map((r) => r.veh), ...police.cops.map((c) => c.veh), ...traffic.cars], signalStop: city.stopAhead });
      cityRules(dt, inp);
      tutUpdate(dt, inp);
      if (G.mode === 'free') {
        const sm = acts.updateBreakables(dt, player.veh);
        if (sm) { G.smashCombo = (G.smashT > 0 ? G.smashCombo : 0) + sm; G.smashT = 2.5; const gain = sm * 3; records.money += gain; UI.toast(`💥 YIKIM x${G.smashCombo} · +₺${gain}`, 900); }
        if (G.smashT > 0) G.smashT -= dt;
        const sr = acts.updateStreets(dt, player.veh);
        G.streetHud = sr && sr.active ? sr : null;
        if (sr && sr.start) UI.toast(`🛣️ Sokak rekoru başladı: ${sr.start}`, 1400);
        if (sr && sr.done) {
          if (sr.reward) records.money += sr.reward;
          UI.flash(`${sr.done}`, `${sr.t.toFixed(2)} sn${sr.best ? ' · SOKAK REKORU!' : ` · rekor ${sr.prev.toFixed(2)} sn`}${sr.reward ? ` · +₺${sr.reward}` : ''}`, 2200);
          if (sr.best) audio.chime();
          weekly.add('streets', 1);
        }
      }
      if (!settings.ctl.shake) cam.shake = 0;
      updateCycle(dt);
      // araç-araç çarpışmaları
      for (const c of traffic.cars) {
        if (Math.abs(c.x - player.veh.x) > 8 || Math.abs(c.z - player.veh.z) > 8 || player.veh.y > 1.3) continue;
        player.veh.collideWith(c, 1400, (dx, dz) => { c.bx += dx; c.bz += dz; c.speed *= 0.6; });
        for (const r of racers) r.veh.collideWith(c, 1400, (dx, dz) => { c.bx += dx; c.bz += dz; });
      }
      if (tramway.ok && Math.abs(player.veh.z - tramway.z) < 8 && Math.abs(player.veh.x - tramway.x) < 26) {
        for (const tb of tramway.bodies) {
          const hit = player.veh.collideWith(tb, 40000, null);
          if (hit > 4) cam.shake = Math.min(1, cam.shake + hit / 18);
        }
      }
      for (const c of police.cops) if (tramway.ok && Math.abs(c.veh.z - tramway.z) < 8 && Math.abs(c.veh.x - tramway.x) < 26) for (const tb of tramway.bodies) c.veh.collideWith(tb, 40000, null);
      for (const b of police.blocks || []) for (const bc of b.cars) {
        if (Math.abs(bc.x - player.veh.x) > 9 || Math.abs(bc.z - player.veh.z) > 9) continue;
        const hit = player.veh.collideWith(bc, 9000, null);
        if (hit > 4) cam.shake = Math.min(1, cam.shake + hit / 20);
      }
      for (const c of police.cops) {
        const hit = player.veh.collideWith(c.veh, 1700, (dx, dz) => { c.veh.x += dx; c.veh.z += dz; });
        if (hit > 4) cam.shake = Math.min(1, cam.shake + hit / 25);
        for (const t2 of traffic.cars) if (Math.abs(t2.x - c.veh.x) < 8 && Math.abs(t2.z - c.veh.z) < 8) c.veh.collideWith(t2, 1400, (dx, dz) => { t2.bx += dx; t2.bz += dz; });
        for (const c2 of police.cops) if (c2 !== c) c.veh.collideWith(c2.veh, 1700, null);
      }
      for (const r of racers) {
        player.veh.collideWith(r.veh, r.veh.s.mass, (dx, dz) => { r.veh.x += dx; r.veh.z += dz; });
        for (const r2 of racers) if (r2 !== r) r.veh.collideWith(r2.veh, r2.veh.s.mass, null);
        for (const c of traffic.cars) if (Math.abs(c.x - r.veh.x) < 8 && Math.abs(c.z - r.veh.z) < 8) r.veh.collideWith(c, 1400, (dx, dz) => { c.bx += dx; c.bz += dz; });
      }
      if (!crash.on) raceCraft(dt, inp);
      if (crash.on) { crash.update(dt, dt0); const th = crash.thud(); if (th) audio.impact(th); if (crash.state.real > G.crashEnd) crashDone(); }
      if (G.wreckT > 0) { G.wreckT -= dt; player.veh.vx *= Math.exp(-3 * dt); player.veh.vz *= Math.exp(-3 * dt); if (G.wreckT <= 0) towDone(); }
      // sayısal güvenlik: NaN/sonsuz değer ya da harita dışı → yola geri
      { const v = player.veh; if (!Number.isFinite(v.x + v.z + v.h + v.vx + v.vz + v.y) || Math.abs(v.x) > M.W + 40 || Math.abs(v.z) > M.W + 40 || v.y < -2) { v.vx = v.vz = v.vy = 0; v.y = 0; v.air = false; v.yaw = 0; respawn(); } }
      for (const r of racers) { const v = r.veh; if (!Number.isFinite(v.x + v.z + v.h)) { const p = M.samplePath(M.paths.race, r.s || 0); v.reset(p.x, p.z, Math.atan2(p.dx, p.dz)); } }
      if (M.sdfAt(player.veh.x, player.veh.z) > 1.5 && Number.isFinite(player.veh.x)) G.lastGood = { x: player.veh.x, z: player.veh.z };
      // takılma güvenliği
      if (!crash.on && M.sdfAt(player.veh.x, player.veh.z) < -0.3) { G.stuck += dt; if (G.stuck > 0.6) { respawn(); G.stuck = 0; } } else G.stuck = 0;
      // trafik
      traffic.night = world.nightAmt;
      traffic.focus = player.veh; traffic.update(dt, [player.veh, ...racers.map((r) => r.veh), ...police.cops.map((c) => c.veh)]);
      if (G.mode === 'police') {
        const res = police.update(dt, player.veh, time);
        police.syncVisuals(dt);
        if (res && !G.finished) policeEnd(res);
      }
      if (G.mode === 'race' || G.mode === 'time') raceUpdate(dt);
      if (G.mode === 'taxi') taxiUpdate(dt);
      if (G.mode === 'kurye') shiftUpdate(dt, player.veh.impact);
      if (G.mode === 'drift') cupUpdate(dt, player.veh.impact); else driftUpdate(dt);
      if (G.mode === 'free') {
        const out = acts.update(dt, time, player.veh, Math.max(0, G.drift - (G.driftPrev || 0)));
        if (out.money) { records.money += out.money; save(); }
      }
      // Hiç girdi gelmiyorsa yardım ipucu
      G.hintT = (G.hintT || 0) + dt;
      if (!G.hinted && G.hintT > 7 && Math.abs(player.veh.vf) < 1 && G.countdown <= 0 && performance.now() - (input.lastKey ?? -1e9) > 6000 && !input.state.throttle && player.veh.damage === 0) {
        G.hinted = true;
        if (!crash.on) UI.toast(touch ? 'Sürmek için sağ alttaki GAZ düğmesine basılı tut' : 'Klavye çalışmıyorsa oyunun üstüne bir kez tıkla, sonra W ya da ↑ tuşuna bas', 4200);
      }
      stormUpdate(dt);
      audio.windG = world.wind ? world.wind.g : 0;
      audio.update(player.veh, inp.throttle, world.weather, true);
      { // en yakın rakibin motoru ve zemin hissi
        const v = player.veh; let b = null, bd = 55; for (const o of G.mode === 'police' ? police.cops : racers) { const d = Math.hypot(o.veh.x - v.x, o.veh.z - v.z); if (d < bd) { bd = d; b = o; } }
        if (b) { const dx = b.veh.x - v.x, dz = b.veh.z - v.z, l = Math.max(1, bd); audio.rival(b.def || b.veh.def, b.veh.rpm, bd, -dx * Math.cos(v.h) + dz * Math.sin(v.h), -((b.veh.vx - v.vx) * dx + (b.veh.vz - v.vz) * dz) / l); } else audio.rival(null);
        const rd = M.roadDistAt(v.x, v.z), q = v.y > 0.2 || v.air ? 0 : rd > 0.9 ? 1 : 0; if (q && !v.rough && v.speed > 6) { cam.shake = Math.min(1, cam.shake + 0.22); feel(0.5, 0.3, 90); } v.rough = q;
        if (q && v.speed > 4) { G.rumT = (G.rumT || 0) - dt * v.speed; if (G.rumT <= 0) { G.rumT = 1.5; audio.rumble(Math.min(1, v.speed / 22)); if (player.car.sus) player.car.sus.y.kick((Math.random() - 0.5) * 0.34 * Math.min(1, v.speed / 18)); feel(0.12, 0.35, 45); } }
        if (v.impact > 3) feel(Math.min(1, v.impact / 14), 0.6, 60 + Math.min(160, v.impact * 9)); else if (v.skid > 0.55 && v.speed > 8) feel(0, 0.22, 40);
      }
      audio.horn(inp.horn);
      if (Math.random() < dt * 0.05) audio.gull();
      // uzaktan şehir kornaları (İstanbul trafiği)
      if ((G.mode === 'free' || G.mode === 'taxi' || G.mode === 'kurye') && Math.random() < dt * 0.06 && audio.tone) { const f = 380 + Math.random() * 160, d = Math.random() * 0.15; audio.tone('square', f, f, 0.18, 0.018, d); if (Math.random() < 0.5) audio.tone('square', f, f, 0.12, 0.016, d + 0.25); }
      // Vapur düdüğü: yakındaki vapurdan ara sıra (siste daha sık)
      G.ferryT = (G.ferryT ?? 8) - dt;
      if (G.ferryT <= 0 && world.ferries) {
        let dmin = 1e9; for (const f of world.ferries) dmin = Math.min(dmin, Math.hypot(f.f.position.x - player.veh.x, f.f.position.z - player.veh.z));
        audio.ferryHorn(clamp(1 - dmin / 450, 0, 1));
        G.ferryT = (settings.weather === 'fog' ? 18 : 40) + Math.random() * 35;
      }
      G.t2 = (G.t2 || 0) + dt;
      // rakip görselleri
      for (const r of racers) {
        const v = r.veh;
        r.car.group.position.set(v.x, 0, v.z); r.car.group.rotation.y = v.h;
        r.car.visual.rotation.z = damp(r.car.visual.rotation.z, clamp(v.accLat * 0.0045, -0.07, 0.07), 8, dt);
        for (const w of r.car.wheels) { if (w.front) w.pivot.rotation.y = -v.steerA; w.spin.rotation.x += (v.vf / r.def.wheelR) * dt * w.side; }
      }
      updatePlayerVisual(dt);
      updateEffects(dt);
      updateGuide();
      }
    }
    updateCamera(dt);
    world.update(dt, time, camera, player.veh);
    if (state === 'play') updateHUD(dt);
    render(scene, camera);
    }
    // Uyarlanabilir performans: kare hızını ölç, gerekirse çözünürlüğü düşür, sonra bloom ve gölgeyi kapat
    if (state === 'play') {
      perf.warm += rawDt;
      if (perf.warm > 2) {
        perf.t += rawDt; perf.n++;
        if (perf.t >= 1.2) {
          perf.fps = perf.n / perf.t; perf.t = 0; perf.n = 0;
          if (settings.ctl.fps) $('fpsBox').textContent = `${Math.round(perf.fps)} FPS · %${Math.round(perf.scale * 100)} · ${renderer.info.render.calls} çağrı`;
          let changed = false;
          if (perf.fps < 40 && perf.scale > 0.6) { perf.scale = Math.max(0.6, perf.scale - (perf.fps < 20 ? 0.2 : 0.1)); changed = true; }
          else if (perf.fps < 40 && aoPass && !perf.aoOff) perf.aoOff = true;
          else if (perf.fps < 40 && !perf.reflOff) { perf.reflOff = true; changed = true; }
          else if (perf.fps < 30 && !perf.bloomOff) { perf.bloomOff = true; changed = true; }
          else if (perf.fps < 26 && !perf.shadowOff) { perf.shadowOff = true; changed = true; }
          else if (perf.fps > 57 && perf.scale < 1) { perf.scale = Math.min(1, perf.scale + 0.1); changed = true; }
          if (changed) applyQuality();
          // her şey kısıldığı hâlde akıcı değilse bir kez öner
          if (!changed && perf.fps < 28 && perf.bloomOff && perf.shadowOff && settings.quality !== 'low' && !settings.perfHinted) {
            settings.perfHinted = true; save();
            UI.toast('Kare hızı düşük: menüde Grafik → Düşük daha akıcı oynatır', 4200);
          }
        }
      }
    }
  }
  const liveRefl = createLiveReflection(renderer, scene);
  // Fırtına: şimşek ve gök gürültüsü
  const bolt = { t: 4, f: 0 };
  function stormUpdate(dt) {
    if (world.weather !== 'storm') { bolt.f = 0; return; }
    bolt.t -= dt; bolt.f = Math.max(0, bolt.f - dt * 3.6);
    if (bolt.t <= 0) { bolt.t = 5 + Math.random() * 11; bolt.f = 1; const d = Math.random(); if (audio.ctx) setTimeout(() => audio.thunder(d), 300 + d * 2200); }
  }
  const SHAFT = [new THREE.Color(0.34, 0.17, 0.07), new THREE.Color(0.05, 0.044, 0.034)];
  function render(sc, cm) {
    // garajda sokak lambası ve ıslaklık yok
    lampU.lampI.value = sc === garage ? 0 : world.lampOn || 0;
    const live = sc === scene && player && state !== 'menu' && state !== 'loading';
    lampU.headI.value = live ? player.headI || 0 : 0;
    const q = settings.quality; liveRefl.update(player ? player.veh : cm.position, !live || q === 'low' || perf.reflOff || player.def.bike && cam.mode === 2 ? 0 : touch ? (q === 'high' ? 2 : 1) : q === 'high' ? 3 : 2, player ? [...player.car.group.children.filter((o) => !o.isLight), parts.points] : [], 1 / 60); // ışıklar açık kalır: sayıları değişirse bütün gölgelendiriciler ikinci kez derlenir
    world.viewH = renderer.domElement.height;
    if (sc === scene && state !== 'menu') { world.reflect.allowed = settings.quality !== 'low' && !perf.bloomOff; world.reflect.quality = settings.quality; world.reflect.render(cm); }
    renderer.toneMappingExposure = sc === garage ? 0.72 : (world.exposure || 0.6) * (1 + bolt.f * bolt.f * 1.3);
    const useCockpit = sc === scene && cam.mode === 2 && !cam.override && player && !player.def.bike && state !== 'menu' && state !== 'loading' && state !== 'photo';
    if (composer) {
      renderPass.scene = sc; renderPass.camera = cm;
      if (cockpitPass) cockpitPass.enabled = useCockpit;
      if (aoPass) { aoPass.enabled = !perf.aoOff && !(player && player.def.bike && cam.mode === 2 && sc === scene); aoPass.camera = cm; aoPass.b.uniforms.amt.value = sc === garage ? 0.8 : tmode() === 'night' ? 0.75 : 0.92; const tm = tmode(), sunny = sc === scene && (world.weather === 'clear' || world.weather === 'cloudy' && 0) && tm !== 'night'; if (sunny) cm.updateMatrixWorld(); aoPass.setSun(world.lightDir, tm === 'sunset' ? SHAFT[0] : SHAFT[1], sunny ? 1 : 0); }
      bloom.strength = sc === garage ? 0.06 : tmode() === 'night' ? 0.62 : tmode() === 'day' ? 0.006 : 0.2; // gündüz gökyüzü çok parlak: yüksek değer görüntüyü soldurur
      bloom.threshold = sc === garage ? 1.6 : tmode() === 'night' ? 0.85 : 1.25;
      if (grade) {
        const v = player && sc !== garage ? player.veh : null;
        const U = grade.uniforms, on = v && settings.ctl.blur && (state === 'play' || state === 'paused') && !useCockpit && cam.mode !== 4;
        // bulanıklık 60 km/s'de başlar, hızla artar
        const am = on ? (clamp((v.kmh - 60) / 190, 0, 1) * 0.075 + (v.nitroOn ? 0.03 : 0)) * (cam.mode === 2 ? 0.45 : 1) : 0;
        U.blur.value = damp(U.blur.value, am, 5, 1 / 60);
        if (on) cm.updateMatrixWorld();
        const nw = performance.now(), fd = clamp((nw - (cam.lastT || nw)) / 1000, 1 / 240, 0.25); cam.lastT = nw; // kare süresinden bağımsız
        const yw = Math.atan2(cm.matrixWorld.elements[8], cm.matrixWorld.elements[10]), dy = wrapAngle(yw - (cam.lastYaw ?? yw)); cam.lastYaw = yw;
        U.pan.value = on ? damp(U.pan.value, clamp(dy / fd / 60 * 0.4 * clamp(v.kmh / 60, 0, 1), -0.012, 0.012), 14, 1 / 60) : 0;
        if (on) {
          const vh = v.speed > 3 ? Math.atan2(v.vx, v.vz) : v.h; tmpV.set(v.x + Math.sin(vh) * 120, 1.2, v.z + Math.cos(vh) * 120).project(cm);
          if (tmpV.z < 1) U.vc.value.set(clamp(tmpV.x * 0.5 + 0.5, -0.2, 1.2), clamp(tmpV.y * 0.5 + 0.5, 0.2, 0.8));
          const h = player.def.bike ? 0.85 : 0.62; tmpV.set(v.x, v.y + h, v.z); const ds = tmpV.distanceTo(cm.position); tmpV.project(cm);
          U.carC.value.set(tmpV.x * 0.5 + 0.5, tmpV.y * 0.5 + 0.5);
          const k = 0.5 / (ds * Math.tan(cm.fov * Math.PI / 360)); if (cam.mode < 2) U.carR.value.set((player.def.bike ? 0.75 : player.def.Wd * 0.78) * k / cm.aspect, (player.def.bike ? 1.15 : 1.05) * k); else U.carR.value.set(0, 0);
        }
        grade.uniforms.vig.value = sc === garage ? 0.45 : 0.3;
        const tn = photo.on ? photo.filter.tint : tmode() === 'sunset' ? [1.03, 1.0, 0.97] : tmode() === 'night' ? [0.96, 0.99, 1.05] : [1, 1, 1];
        grade.uniforms.tint.value.set(...tn);
        grade.uniforms.sat.value = photo.on ? photo.filter.sat : 1.1; grade.uniforms.con.value = photo.on ? photo.filter.con : 1.07;
        if (photo.on) grade.uniforms.vig.value = photo.filter.vig;
      }
      composer.render();
    } else {
      renderer.render(sc, cm);
      if (useCockpit) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(cockpit.scene, cockpit.cam); renderer.autoClear = true; }
    }
  }
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    applyQuality();
  });

  // Gölgelendiricileri önceden derle (ilk karede takılma olmasın)
  setLoad(0.85, 'Gölgelendiriciler hazırlanıyor…');
  await nextFrame();
  try {
    // Menü için yalnız garaj gerekir; şehir menü açıldıktan sonra arka planda derlenir
    warm.key = warmKey(); await compileIn(materialSet(garage), gCam, garage); warm.key = null;
  } catch (e) { /* derleme ön ısıtması isteğe bağlı */ }
  setLoad(1, 'Hazır!');
  await nextFrame();
  $('loading').classList.add('hidden');
  $('menu').classList.remove('hidden');
  state = 'menu';
  applyControls();
  renderer.setAnimationLoop(loop);
  boot.menu = performance.now(); bootInfo(); setTimeout(() => warmCity(), 350);

  // Test/otomasyon için küçük kanca
  window.__irush = { warm, boot, warmCity, audio, camS: cam, defs: CAR_DEFS, gCam, driver, LV, stageEvent, openLevels, get racers() { return racers; }, duoSeries, setDuoCar: (d) => { duoCar = d; }, get carFerry() { return carFerry; }, badges, crashKind, addBadge: (k, v) => badges.add(k, v), records, skid, parts, haze, lampU, wetU, get grade() { return grade; }, liveRefl, liveU, gv, crash, RX, setCam: (m) => { cam.mode = m; }, setInspect, get garageRot() { return garageRot; }, get garageCar() { return garageCar; }, setGarage: (r) => { garageHold = r; }, showGarageCar, police, acts, perf, snapCam: () => { const v = player.veh; cam.h = v.h; cam.pos.set(v.x - Math.sin(v.h) * 9, 3.5, v.z - Math.cos(v.h) * 9); }, renderer, settings, startRun, get player() { return player; }, get state() { return state; }, input, M, camera, G, world, toGarage, cycleCam, addDamage: (d) => addDamage(d), ghost, weekly, enterPhoto, exitPhoto, savePhoto, G0, applyTimeSetting, get traffic() { return traffic; }, city, tramway, walkers, camOverride: (p, l, fov) => { cam.override = p ? { pos: new THREE.Vector3(...p), look: new THREE.Vector3(...l), fov } : null; } };
}
