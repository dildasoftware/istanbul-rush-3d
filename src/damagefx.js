// Görsel hasar: çarpma noktasında gövdede göçük (köşe kaydırma) ve ağır hasarda çatlak ön cam.
// Tamirde (garaj, benzin istasyonu) gövde eski haline döner.
import * as THREE from 'three';
import { curve } from './util.js';

let crackTex = null;
function makeCrack() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(235,245,255,0.85)'; g.lineCap = 'round';
  const cx = 300, cy = 220;
  for (let i = 0; i < 16; i++) {
    let x = cx, y = cy, a = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
    g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(x, y);
    const len = 90 + Math.random() * 220;
    for (let s = 0; s < len; s += 14) { a += (Math.random() - 0.5) * 0.5; x += Math.cos(a) * 14; y += Math.sin(a) * 14; g.lineTo(x, y); }
    g.stroke();
  }
  for (let r = 18; r < 120; r += 26 + Math.random() * 20) {
    g.lineWidth = 1.2; g.beginPath();
    for (let k = 0; k <= 24; k++) { const a = (k / 24) * Math.PI * 2, rr = r * (0.8 + Math.random() * 0.4); const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; k ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.arc(cx, cy, 9, 0, 7); g.fill();
  crackTex = new THREE.CanvasTexture(c); crackTex.colorSpace = THREE.SRGBColorSpace;
  return crackTex;
}

export function createDamageFX(car, def) {
  if (def.bike) return { dent() {}, setCrack() {}, repair() {} };
  const meshes = [];
  car.visual.traverse((o) => { if (o.isMesh && o.material === car.paint && o.geometry.attributes.position) meshes.push(o); });
  for (const m of meshes) { const p = m.geometry.attributes.position; m.userData.orig = new Float32Array(p.array); }
  // ön cam çatlağı
  const L = def.L, C = def.cabin, B = def.body;
  const zOf = (t) => L / 2 - t * L, topY = (t) => curve(B.top, t);
  const t0 = C.a, t1 = C.a + C.ws, tm = (t0 + t1) / 2;
  const y0 = topY(t0), y1 = C.roof, z0 = zOf(t0), z1 = zOf(t1);
  const slope = Math.atan2(y1 - y0, z0 - z1);
  const crack = new THREE.Mesh(new THREE.PlaneGeometry(def.Wd * 0.58, Math.hypot(y1 - y0, z0 - z1) * 0.8),
    new THREE.MeshBasicMaterial({ map: crackTex || makeCrack(), transparent: true, depthWrite: false, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -4 }));
  crack.position.set(def.Wd * 0.08, (y0 + y1) / 2 + 0.015, zOf(tm) + 0.015);
  crack.rotation.x = -(Math.PI / 2 - slope);
  // Camın gerçek yüzeyini ışınla bul (kabin gövdesi bombeli olabilir)
  if (car.cabMesh) {
    car.visual.updateMatrixWorld(true);
    const rc = new THREE.Raycaster(new THREE.Vector3(def.Wd * 0.08, C.roof + 2, zOf(tm)), new THREE.Vector3(0, -1, 0));
    const inv = new THREE.Matrix4().copy(car.visual.matrixWorld).invert();
    rc.ray.applyMatrix4(car.visual.matrixWorld);
    const h = rc.intersectObject(car.cabMesh, false)[0];
    if (h && h.face) {
      const p = h.point.clone().applyMatrix4(inv);
      const n = h.face.normal.clone().transformDirection(car.cabMesh.matrixWorld).transformDirection(inv).normalize();
      crack.position.copy(p).addScaledVector(n, 0.012);
      crack.lookAt(crack.position.clone().add(n));
    }
  }
  crack.visible = false;
  car.visual.add(crack);
  let dented = 0;
  return {
    // lx, lz: aracın yerel koordinatında çarpma noktası; depth: göçük derinliği (m)
    dent(lx, ly, lz, nx, nz, depth) {
      if (dented > 14) return;
      dented++;
      const R = 0.75, R2 = R * R;
      for (const m of meshes) {
        const p = m.geometry.attributes.position, a = p.array;
        let changed = false;
        for (let i = 0; i < a.length; i += 3) {
          const dx = a[i] - lx, dy = a[i + 1] - ly, dz = a[i + 2] - lz, d2 = dx * dx + dy * dy * 0.6 + dz * dz;
          if (d2 > R2) continue;
          const f = (1 - Math.sqrt(d2) / R); const k = f * f * depth;
          // buruşma: göçüğe küçük düzensizlik ekle
          const j = (Math.sin(a[i] * 37.1 + a[i + 2] * 19.7) * 0.5 + Math.sin(a[i + 1] * 53.3 + a[i] * 11.1) * 0.5) * f * depth * 0.35;
          a[i] -= nx * (k + j); a[i + 2] -= nz * (k + j); a[i + 1] -= k * 0.3;
          changed = true;
        }
        if (changed) { p.needsUpdate = true; m.geometry.computeVertexNormals(); }
      }
    },
    setCrack(on) { crack.visible = on; },
    repair() {
      dented = 0; crack.visible = false;
      for (const m of meshes) { const p = m.geometry.attributes.position; p.array.set(m.userData.orig); p.needsUpdate = true; m.geometry.computeVertexNormals(); }
    },
  };
}
