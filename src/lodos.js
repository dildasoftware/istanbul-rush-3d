// Lodos: güneybatıdan esen sıcak, sert rüzgâr. Boğaz'da köpüklü dalgalar, rıhtımlardan taşan dalga sıçramaları,
// savrulan toz ve yapraklar, köprülerde araca yan rüzgâr.
// Harita yönleri: -z kuzey (FSM tarafı), +z güney (Kadıköy), +x doğu (Anadolu yakası).
import * as THREE from 'three';
import * as M from './map.js';

const WIND = new THREE.Vector2(0.55, -0.83).normalize(); // güneybatıdan kuzeydoğuya

function foamTexture() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  let a = 97;
  const rnd = () => ((a = (a * 16807) % 2147483647) / 2147483647);
  g.filter = 'blur(1.6px)';
  for (let i = 0; i < 150; i++) {
    const x = rnd() * S, y = rnd() * S, len = 10 + rnd() * 34, th = 1 + rnd() * 3.2;
    const al = 0.35 + rnd() * 0.6;
    g.strokeStyle = `rgba(255,255,255,${al.toFixed(2)})`; g.lineWidth = th; g.lineCap = 'round';
    // köpük çizgileri rüzgâra dik uzanır (dalga sırtları); dokuda yatay
    g.beginPath();
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
      g.moveTo(x + dx - len / 2, y + dy); g.quadraticCurveTo(x + dx, y + dy - 2 - rnd() * 3, x + dx + len / 2, y + dy + (rnd() - 0.5) * 3);
    }
    g.stroke();
    // kırılan sırtın ardındaki küçük köpük benekleri
    g.fillStyle = `rgba(255,255,255,${(al * 0.5).toFixed(2)})`;
    for (let k = 0; k < 4; k++) { g.beginPath(); g.arc((x + (rnd() - 0.5) * len) % S, (y + 3 + rnd() * 6) % S, 0.8 + rnd() * 1.4, 0, Math.PI * 2); g.fill(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

export function createLodos(world, quality) {
  const scene = world.scene;
  const L = { on: false, gust: 0, wind: WIND, t: 0 };
  world.wind = { x: 0, z: 0, g: 0 };

  // --- Köpüklü dalga sırtları (su üstünde ince saydam katman) ---
  const foamTex = foamTexture();
  foamTex.repeat.set(160, 160);
  const foamMat = new THREE.MeshLambertMaterial({ color: 0xffffff, alphaMap: foamTex, transparent: true, opacity: 0.55, depthWrite: false });
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), foamMat);
  foam.rotation.x = -Math.PI / 2; foam.position.y = M.WATER_Y + 0.04; foam.renderOrder = 1;
  // köpük sırtları rüzgâra dik uzansın: katmanı döndür, kameraya dokuyla aynı adımda (25 m) eşlik ettir
  const foamRig = new THREE.Group(); foamRig.rotation.y = Math.atan2(-WIND.x, -WIND.y) - Math.PI;
  foamRig.add(foam); foamRig.visible = false; scene.add(foamRig);
  const cr = Math.cos(foamRig.rotation.y), sr = Math.sin(foamRig.rotation.y);

  // --- Rıhtım dalga sıçramaları: parçacık havuzu ---
  const NP = quality === 'low' ? 180 : 440;
  const pos = new Float32Array(NP * 3), life = new Float32Array(NP), vel = new Float32Array(NP * 3), sz = new Float32Array(NP);
  for (let i = 0; i < NP; i++) { life[i] = 1; pos[i * 3 + 1] = -100; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aLife', new THREE.BufferAttribute(life, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
  const sprayMat = new THREE.ShaderMaterial({
    uniforms: { uBright: { value: 1 }, uScale: { value: 400 } },
    vertexShader: `attribute float aLife; attribute float aSize; varying float vL; varying float vNear; uniform float uScale;
      void main(){ vL = aLife; vec4 mv = modelViewMatrix * vec4(position,1.0); float dist = -mv.z;
        vNear = smoothstep(3.0, 14.0, dist); // kameranın dibindeki köpük ekranı beyaza boğmasın
        gl_PointSize = min(170.0, aSize * (0.6 + aLife * 1.1) * uScale / max(1.0, dist)); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vL; varying float vNear; uniform float uBright;
      void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; if (r > 1.0) discard;
        float a = (1.0 - r * r) * (1.0 - vL) * 0.75 * smoothstep(0.0, 0.06, vL) * vNear;
        gl_FragColor = vec4(vec3(0.93, 0.96, 1.0) * uBright, a); }`,
    transparent: true, depthWrite: false,
  });
  const spray = new THREE.Points(geo, sprayMat);
  spray.frustumCulled = false; spray.visible = false;
  scene.add(spray);
  let next = 0, burstT = 0;
  const burst = (cam) => {
    // Rüzgâr doğuya estiği için Anadolu yakası rıhtımı daha çok dövülür
    const side = Math.random() < 0.68 ? 1 : -1;
    const z = cam.position.z + (Math.random() - 0.5) * 260;
    const shoreX = side < 0 ? M.shoreW(z) : M.shoreE(z);
    if (Math.abs(shoreX - cam.position.x) > 260) return;
    if (M.onDeck(shoreX, z)) return;
    const dxdz = ((side < 0 ? M.shoreW(z + 1) : M.shoreE(z + 1)) - shoreX);
    let tx = dxdz, tz = 1; const tl = Math.hypot(tx, tz); tx /= tl; tz /= tl;
    const nx = side * tz, nz = -side * tx; // karaya doğru (rıhtımdan promenada)
    if (L.onSplash) L.onSplash(shoreX, z);
    const n = 18 + Math.floor(Math.random() * 14), strength = 0.8 + L.gust * 0.5;
    for (let k = 0; k < n; k++) {
      const i = next; next = (next + 1) % NP;
      const u = (Math.random() - 0.5) * 10;
      // dalga rıhtım duvarına çarpar: duvarın önünden yukarı fışkırır, rüzgârla promenada savrulur
      pos[i * 3] = shoreX + tx * u - nx * (1.2 + Math.random() * 1.8); pos[i * 3 + 1] = M.WATER_Y + 1.5 + Math.random() * 1.5; pos[i * 3 + 2] = z + tz * u - nz * (1.2 + Math.random() * 1.8);
      const up = (8.5 + Math.random() * 5.5) * strength;
      const out = 0.3 + Math.random() * 1.6;
      vel[i * 3] = nx * out; vel[i * 3 + 1] = up; vel[i * 3 + 2] = nz * out;
      life[i] = 0; sz[i] = 2 + Math.random() * 2.6;
    }
  };

  L.set = (on, night) => {
    L.on = on;
    foamRig.visible = spray.visible = on;
    sprayMat.uniforms.uBright.value = night ? 0.28 : 1;
    foamMat.opacity = night ? 0.32 : 0.55;
    if (!on) world.wind.x = world.wind.z = world.wind.g = 0;
  };
  // köprü tabliyesinde rüzgâr daha sert
  L.accelAt = (x, z) => {
    if (!L.on) return null;
    const k = (M.onDeck(x, z) ? 2.6 : 0.9) * L.gust;
    return { x: WIND.x * k, z: WIND.y * k };
  };
  L.update = (dt, cam) => {
    if (!L.on) return;
    L.t += dt;
    const t = L.t;
    // ağır nefes alan bir rüzgâr: yavaş dalgalanma + ara ara sert raffeler
    const slow = 0.5 + 0.5 * Math.sin(t * 0.31) * Math.sin(t * 0.13 + 1.7);
    const gustPulse = Math.pow(Math.max(0, Math.sin(t * 0.9 + Math.sin(t * 0.21) * 3)), 6);
    L.gust = 0.45 + 0.35 * slow + 0.45 * gustPulse;
    world.wind.x = WIND.x; world.wind.z = WIND.y; world.wind.g = L.gust;
    foamTex.offset.y += dt * 0.06 * (0.6 + L.gust); // sırtlar rüzgârla birlikte ilerler (yerel -v = rüzgâr yönü)
    const lx = cam.position.x * cr - cam.position.z * sr, lz = cam.position.x * sr + cam.position.z * cr;
    foam.position.x = Math.round(lx / 50) * 50; foam.position.z = Math.round(lz / 50) * 50;
    burstT -= dt;
    if (burstT <= 0) { burst(cam); burstT = 0.07 + Math.random() * 0.25 / (0.5 + L.gust); }
    for (let i = 0; i < NP; i++) {
      if (life[i] >= 1) continue;
      life[i] = Math.min(1, life[i] + dt / 1.6);
      vel[i * 3 + 1] -= 9.8 * dt * 0.75;
      if (pos[i * 3 + 1] > -1) { vel[i * 3] += WIND.x * 5 * dt * L.gust; vel[i * 3 + 2] += WIND.y * 5 * dt * L.gust; }
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      if (pos[i * 3 + 1] < M.WATER_Y) life[i] = 1;
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.aLife.needsUpdate = true; geo.attributes.aSize.needsUpdate = true;
    sprayMat.uniforms.uScale.value = (world.renderH || 800) * 0.55;
  };
  return L;
}
