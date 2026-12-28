// Kokpit kamerası: araca göre ölçülen gösterge paneli, dönen direksiyon, canlı göstergeler, A direkleri.
// Kokpit ayrı bir sahnede çizilir ve dünyanın üstüne derinlik temizlenerek bindirilir
// (yakın düzlem sorunları olmadan direksiyon göze 40 cm mesafede durabilir).
import * as THREE from 'three';
import { curve, clamp, damp } from './util.js';

const se = (a, n) => {
  const c = Math.cos(a), s = Math.sin(a);
  return [Math.sign(c) * Math.pow(Math.abs(c), 2 / n), Math.sign(s) * Math.pow(Math.abs(s), 2 / n)];
};

export function createCockpit() {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(72, 1, 0.02, 30);
  const hemi = new THREE.HemisphereLight(0xe4ecff, 0x3a3024, 0.9);
  const sun = new THREE.DirectionalLight(0xfff2e0, 0.5);
  scene.add(hemi, sun, sun.target);
  const root = new THREE.Group();
  root.matrixAutoUpdate = false;
  scene.add(root);

  const M = {
    dash: new THREE.MeshStandardMaterial({ color: 0x26272b, roughness: 0.78, metalness: 0.05, side: THREE.DoubleSide }),
    soft: new THREE.MeshStandardMaterial({ color: 0x2b2c30, roughness: 0.9 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x6b6f76, roughness: 0.35, metalness: 0.8 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 0.62 }),
    liner: new THREE.MeshStandardMaterial({ color: 0x8a8c90, emissive: 0x3a3b3f, roughness: 0.95, side: THREE.DoubleSide }),
    pillar: new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.85 }),
    mirror: new THREE.MeshStandardMaterial({ color: 0x8a96a3, roughness: 0.08, metalness: 1 }),
    accent: new THREE.MeshStandardMaterial({ color: 0xc81e2a, roughness: 0.5 }),
  };
  // Göstergeler: canlı tuval
  const gc = document.createElement('canvas'); gc.width = 512; gc.height = 200;
  const gx = gc.getContext('2d');
  const gaugeTex = new THREE.CanvasTexture(gc); gaugeTex.colorSpace = THREE.SRGBColorSpace; gaugeTex.anisotropy = 4;
  const gaugeMat = new THREE.MeshBasicMaterial({ map: gaugeTex, toneMapped: false });
  // Orta ekran (radyo)
  const sc = document.createElement('canvas'); sc.width = 256; sc.height = 144;
  const sx = sc.getContext('2d');
  const screenTex = new THREE.CanvasTexture(sc); screenTex.colorSpace = THREE.SRGBColorSpace;
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false });

  let cur = null; // { def, group, wheelSpin, eye }
  let gaugeT = 0, screenT = 0, station = 0, offName = 'Radyo kapalı · Y';
  const stations = ['Boğaz FM 98.4', 'Galata Radyo 101.2', 'Kadıköy Caz 94.7', 'Anadolu Pop 89.9'];

  function tube(a, b, r, mat) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const len = va.distanceTo(vb);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.15, len, 10), mat);
    m.position.copy(va).add(vb).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
    return m;
  }

  function build(def) {
    if (cur) { root.remove(cur.group); cur.group.traverse((o) => o.isMesh && o.geometry.dispose()); }
    const L = def.L, HW = def.Wd / 2, B = def.body, C = def.cabin;
    const zOf = (t) => L / 2 - t * L;
    const topY = (t) => curve(B.top, t);
    const halfW = (t) => HW * curve(B.width, t);
    const tA = C.a, tR = C.a + C.ws;
    const zWs = zOf(tA + 0.012), yWs = topY(tA) - 0.025;
    const zRoof = zOf(tR), yRoof = C.roof;
    const eyeZ = zRoof - 0.4, eyeY = yRoof - 0.19;
    const eyeX = halfW(tR) * C.wTop * 0.62; // sol direksiyon (Türkiye): yerel +x sol taraf
    const g = new THREE.Group();

    // Gösterge paneli: yandan profil, genişliğe çekilmiş
    const dashW = halfW(tA + 0.04) * C.wBot * 1.9;
    const top = yWs - 0.045, depth = Math.min(0.75, (zWs - eyeZ) * 0.62);
    const prof = new THREE.Shape();
    prof.moveTo(0, 0); prof.lineTo(-depth, -0.035); prof.quadraticCurveTo(-depth - 0.06, -0.09, -depth + 0.02, -0.17);
    prof.lineTo(-depth * 0.55, -0.42); prof.lineTo(0.02, -0.42); prof.closePath();
    const dashGeo = new THREE.ExtrudeGeometry(prof, { depth: dashW, bevelEnabled: false, curveSegments: 6 });
    dashGeo.rotateY(-Math.PI / 2); dashGeo.translate(dashW / 2, top, zWs);
    // ExtrudeGeometry profili x-y düzleminde; y ekseni etrafında döndürünce profil z-y'ye geçer
    g.add(new THREE.Mesh(dashGeo, M.dash));
    const dashRear = zWs - depth;
    // Gösterge siperi
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.36, 18, 1, true, -Math.PI / 2, Math.PI), M.soft);
    hood.rotation.z = Math.PI / 2; hood.scale.set(1, 1, 0.55);
    hood.position.set(eyeX, top + 0.035, dashRear + 0.16);
    hood.material = M.soft; hood.material.side = THREE.DoubleSide;
    g.add(hood);
    // Göstergeler
    const gauge = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.133), gaugeMat);
    gauge.position.set(eyeX, top + 0.05, dashRear + 0.1);
    gauge.rotation.set(-0.22, Math.PI, 0);
    g.add(gauge);
    // Orta ekran
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.113), screenMat);
    scr.position.set(-0.04, top + 0.06, dashRear + 0.07);
    scr.rotation.set(-0.18, Math.PI, 0);
    g.add(scr);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.225, 0.135, 0.012), M.dash);
    bezel.position.copy(scr.position).add(new THREE.Vector3(0, 0, 0.007)); bezel.rotation.copy(scr.rotation);
    g.add(bezel);
    // Havalandırma ızgaraları
    for (const x of [-dashW * 0.36, -0.13, 0.13, dashW * 0.36]) {
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.02), M.trim);
      v.position.set(x, top - 0.07, dashRear - 0.03); v.rotation.x = 0.3; g.add(v);
    }
    // Direksiyon kolonu ve simidi
    const wheelPos = new THREE.Vector3(eyeX, eyeY - 0.42, eyeZ + 0.5);
    g.add(tube([eyeX, wheelPos.y - 0.05, dashRear + 0.08], [wheelPos.x, wheelPos.y, wheelPos.z + 0.03], 0.035, M.soft));
    const tilt = new THREE.Group(); tilt.position.copy(wheelPos); tilt.rotation.x = 0.42;
    const spin = new THREE.Group(); tilt.add(spin);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.02, 10, 40), M.leather); spin.add(rim);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.066, 0.05, 20), M.leather); hub.rotation.x = Math.PI / 2; spin.add(hub);
    const logo = new THREE.Mesh(new THREE.CircleGeometry(0.022, 20), M.accent); logo.position.z = -0.027; logo.rotation.y = Math.PI; spin.add(logo);
    for (const a of [Math.PI / 2 + 0.02, -Math.PI / 2 - 0.02, Math.PI]) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.024, 0.016), M.soft);
      sp.position.set(Math.cos(a) * 0.115, Math.sin(a) * 0.115, 0); sp.rotation.z = a; spin.add(sp);
    }
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.012, 0.045), M.accent); mark.position.set(0, 0.172, 0); spin.add(mark);
    g.add(tilt);
    // A direkleri
    const xb = halfW(tA) * C.wBot * 0.95, xt = halfW(tR) * C.wTop * 0.93;
    for (const s of [-1, 1]) g.add(tube([s * xb, yWs - 0.01, zWs - 0.02], [s * xt, yRoof - 0.03, zRoof - 0.02], 0.042, M.pillar));
    // Ön cam üst kirişi ve tavan döşemesi
    const header = new THREE.Mesh(new THREE.BoxGeometry(xt * 2, 0.07, 0.12), M.pillar);
    header.position.set(0, yRoof - 0.06, zRoof - 0.05); g.add(header);
    const roofLen = Math.max(0.6, zRoof - zOf(C.b - C.rw));
    const liner = new THREE.Mesh(new THREE.PlaneGeometry(xt * 2, roofLen), M.liner);
    liner.rotation.x = Math.PI / 2; liner.position.set(0, yRoof - 0.07, zRoof - roofLen / 2 - 0.05); g.add(liner);
    // Dikiz aynası
    const mz = zRoof + 0.06, my = yRoof - 0.15;
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.03), M.pillar);
    mir.position.set(0, my, mz); mir.rotation.set(0.12, -0.18, 0); g.add(mir);
    const mg = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.046), M.mirror);
    mg.position.set(0, my, mz - 0.017); mg.rotation.set(0.12, Math.PI - 0.18, 0); g.add(mg);
    g.add(tube([0, yRoof - 0.06, mz + 0.03], [0, my + 0.03, mz], 0.008, M.pillar));
    // Kapı panelleri (yanlardan yola bakınca boşluk görünmesin)
    for (const s of [-1, 1]) {
      const dw = halfW(tA + 0.12) * 0.93;
      const len = zWs - (eyeZ - 0.7);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, len), M.soft);
      door.position.set(s * dw, yWs - 0.2, zWs - len / 2); g.add(door);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, len), M.trim);
      sill.position.set(s * (dw - 0.01), yWs + 0.005, zWs - len / 2); g.add(sill);
    }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    root.add(g);
    cur = { def, group: g, spin, eye: new THREE.Vector3(eyeX, eyeY, eyeZ), head: new THREE.Vector3() };
    drawScreen();
  }

  function drawGauges(v) {
    const w = gc.width, h = gc.height;
    gx.fillStyle = '#05070b'; gx.fillRect(0, 0, w, h);
    const dial = (cx, cy, r, frac, label, value, unit, red) => {
      gx.lineWidth = 9; gx.lineCap = 'round';
      gx.strokeStyle = 'rgba(255,255,255,0.12)';
      gx.beginPath(); gx.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 2.25); gx.stroke();
      const a1 = Math.PI * 0.75 + Math.PI * 1.5 * clamp(frac, 0, 1);
      const grd = gx.createLinearGradient(cx - r, 0, cx + r, 0); grd.addColorStop(0, '#22d3ee'); grd.addColorStop(1, red ? '#ef4444' : '#a78bfa');
      gx.strokeStyle = grd; gx.beginPath(); gx.arc(cx, cy, r, Math.PI * 0.75, a1); gx.stroke();
      gx.fillStyle = '#fff'; gx.textAlign = 'center';
      gx.font = 'italic 900 46px system-ui, sans-serif'; gx.fillText(value, cx, cy + 14);
      gx.font = '600 15px system-ui, sans-serif'; gx.fillStyle = 'rgba(255,255,255,0.6)'; gx.fillText(unit, cx, cy + 38);
      gx.fillText(label, cx, cy - 34);
    };
    dial(118, 104, 78, v.kmh / (v.s.maxSpeed * 3.6 * 1.05), 'HIZ', String(Math.round(v.kmh)), 'km/s', false);
    dial(394, 104, 78, v.rpm / 8000, 'DEVİR', (v.rpm / 1000).toFixed(1), '×1000 d/dk', v.rpm > 6800);
    // Vites ve nitro
    gx.fillStyle = v.gear === -1 ? '#f87171' : '#fbbf24'; gx.font = 'italic 900 64px system-ui, sans-serif'; gx.textAlign = 'center';
    gx.fillText(v.gear === -1 ? 'R' : v.kmh < 1 && v.gear === 1 ? 'N' : String(v.gear), 256, 112);
    gx.fillStyle = 'rgba(255,255,255,0.15)'; gx.fillRect(206, 150, 100, 10);
    gx.fillStyle = v.nitroOn ? '#60a5fa' : '#3b82f6'; gx.fillRect(206, 150, 100 * v.nitro, 10);
    gx.font = '700 12px system-ui, sans-serif'; gx.fillStyle = 'rgba(255,255,255,0.55)'; gx.fillText('NİTRO', 256, 180);
    if (v.damage > 0.45) { gx.fillStyle = v.damage > 0.75 ? '#ef4444' : '#f59e0b'; gx.font = '900 18px system-ui'; gx.fillText('⚠ MOTOR', 256, 36); }
    gaugeTex.needsUpdate = true;
  }
  function drawScreen(clock = '') {
    sx.fillStyle = '#0b0f16'; sx.fillRect(0, 0, sc.width, sc.height);
    const g = sx.createLinearGradient(0, 0, sc.width, sc.height); g.addColorStop(0, 'rgba(34,211,238,0.25)'); g.addColorStop(1, 'rgba(167,139,250,0.2)');
    sx.fillStyle = g; sx.fillRect(0, 0, sc.width, sc.height);
    sx.fillStyle = '#fff'; sx.textAlign = 'left';
    sx.font = '700 14px system-ui, sans-serif'; sx.fillText('📻 RADYO', 14, 26);
    sx.font = 'italic 900 22px system-ui, sans-serif'; sx.fillText(offName || stations[station], 14, 70);
    sx.font = '600 13px system-ui, sans-serif'; sx.fillStyle = 'rgba(255,255,255,0.7)'; sx.fillText('İstanbul Rush · canlı', 14, 96);
    if (clock) { sx.textAlign = 'right'; sx.font = '800 16px system-ui'; sx.fillStyle = '#fff'; sx.fillText(clock, sc.width - 14, 26); }
    if (!offName) for (let i = 0; i < 24; i++) { const hh = 6 + Math.abs(Math.sin(i * 1.7 + screenT * 3)) * 22; sx.fillStyle = 'rgba(34,211,238,0.7)'; sx.fillRect(14 + i * 9, 132 - hh, 5, hh); }
    screenTex.needsUpdate = true;
  }

  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
  return {
    scene, cam,
    get built() { return cur; },
    nextStation() { station = (station + 1) % stations.length; drawScreen(); return stations[station]; },
    setStationName(n) { const i = stations.findIndex((x) => n.startsWith(x.split(' ')[0])); if (i >= 0) { station = i; offName = null; } else offName = n; drawScreen(); },
    // Araç değişince yeniden ölç
    ensure(def) { if (!cur || cur.def !== def) build(def); },
    // Kamera: aracın gövde dönüşüyle birlikte; baş hafifçe virajın içine bakar
    update(dt, car, v, camera, env) {
      if (!cur) return;
      car.visual.updateWorldMatrix(true, false);
      root.matrix.copy(car.visual.matrixWorld);
      root.matrixWorldNeedsUpdate = true;
      const e = cur.eye;
      cur.head.x = damp(cur.head.x, clamp(-v.accLat * 0.0035, -0.05, 0.05), 6, dt);
      cur.head.z = damp(cur.head.z, clamp(-v.accLong * 0.004, -0.05, 0.05), 6, dt);
      const yawOff = clamp(-v.steerA * 0.55, -0.35, 0.35);
      tmpA.set(e.x + cur.head.x, e.y, e.z + cur.head.z).applyMatrix4(root.matrix);
      tmpB.set(e.x + Math.sin(yawOff) * 20, e.y - 0.85, e.z + Math.cos(yawOff) * 20).applyMatrix4(root.matrix);
      camera.position.copy(tmpA);
      camera.lookAt(tmpB);
      cur.spin.rotation.z = -v.steerA * 7.5; // direksiyon oranı ~1:14
      gaugeT -= dt; screenT += dt;
      if (gaugeT <= 0) { gaugeT = 0.06; drawGauges(v); }
      if (Math.floor(screenT * 4) !== Math.floor((screenT - dt) * 4)) drawScreen(env.clock || '');
      // ışık: dış dünyaya göre
      hemi.intensity = env.night ? 0.22 : env.day ? 0.95 : 0.7;
      hemi.color.set(env.night ? 0x8ea4ff : 0xe4ecff);
      sun.intensity = env.night ? 0 : env.day ? 0.9 : 0.55;
      if (env.lightDir) { sun.position.copy(camera.position).addScaledVector(env.lightDir, 20); sun.target.position.copy(camera.position); }
      M.liner.emissiveIntensity = env.night ? 0.25 : 1;
      scene.environment = env.environment || null;
      scene.environmentIntensity = env.night ? 0.25 : 0.6;
      // kokpit kamerası ana kamerayı izler
      cam.position.copy(camera.position); cam.quaternion.copy(camera.quaternion);
      cam.fov = camera.fov; cam.aspect = camera.aspect; cam.updateProjectionMatrix();
    },
  };
}
