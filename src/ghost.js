// Hayalet araba: zamana karşı modda en iyi turu 10 Hz kaydeder ve yarı saydam bir araçla yeniden oynatır.
import * as THREE from 'three';
import { CAR_DEFS, buildCar } from './carmodel.js';
import { store, wrapAngle } from './util.js';

const RATE = 10; // saniyedeki örnek
const KEY = 'ghost_time_v2'; // pist değiştiğinde eski hayalet geçersiz

export class GhostSystem {
  constructor(scene) {
    this.scene = scene;
    this.key = KEY;
    this.best = store.get(KEY, null);
    this.rec = null;
    this.car = null; this.carKey = '';
    this.mat = new THREE.MeshStandardMaterial({
      color: 0x9be7ff, emissive: 0x1d6f8f, emissiveIntensity: 0.7, roughness: 0.35, metalness: 0.1,
      transparent: true, opacity: 0.34, depthWrite: false,
    });
  }
  // pist değişince ilgili hayaleti yükle (Boğaz Turu eski anahtarı korur)
  setTrack(id) { this.key = id === 'bogaz' ? KEY : KEY + '_' + id; this.best = store.get(this.key, null); }
  startRecording(def, paint) {
    this.rec = { car: def.id, paint, pts: [], splits: [], time: 0 };
  }
  // Yarış süresine göre sabit aralıklı örnekler (kare hızından bağımsız)
  record(t, v) {
    const r = this.rec;
    if (!r) return;
    while (r.pts.length / 3 <= t * RATE) r.pts.push(Math.round(v.x * 20) / 20, Math.round(v.z * 20) / 20, Math.round(v.h * 1000) / 1000);
  }
  split(i, t) { if (this.rec) this.rec.splits[i] = t; }
  bestSplit(i) { return this.best && this.best.splits ? this.best.splits[i] ?? null : null; }
  // Tur bitti: yeni en iyiyse kaydet
  finish(t) {
    const r = this.rec;
    this.rec = null;
    if (!r || r.pts.length < 30) return false;
    r.time = t;
    if (this.best && this.best.time <= t) return false;
    this.best = r;
    store.set(this.key, r);
    return true;
  }
  show() {
    const b = this.best;
    if (!b) { this.hide(); return; }
    const key = b.car;
    if (!this.car || this.carKey !== key) {
      if (this.car) { this.scene.remove(this.car.group); this.car.group.traverse((o) => o.isMesh && o.geometry.dispose()); }
      const def = CAR_DEFS.find((d) => d.id === b.car) || CAR_DEFS[0];
      const car = buildCar(def, { detail: 'low', paint: '#9be7ff' });
      car.group.traverse((o) => { if (o.isMesh) { o.material = this.mat; o.castShadow = false; o.receiveShadow = false; o.renderOrder = 2; } });
      car.optimize();
      this.car = car; this.carKey = key;
      this.scene.add(car.group);
    }
    this.car.group.visible = true;
    this.update(0);
  }
  hide() { if (this.car) this.car.group.visible = false; }
  update(t, playerV = null) {
    if (!this.car || !this.car.group.visible || !this.best) return;
    const p = this.best.pts, n = p.length / 3;
    const f = Math.min(n - 1.001, Math.max(0, t * RATE));
    const i = Math.floor(f), k = f - i;
    const x = p[i * 3] + (p[i * 3 + 3] - p[i * 3]) * k;
    const z = p[i * 3 + 1] + (p[i * 3 + 4] - p[i * 3 + 1]) * k;
    const h = p[i * 3 + 2] + wrapAngle(p[i * 3 + 5] - p[i * 3 + 2]) * k;
    this.car.group.position.set(x, 0, z);
    this.car.group.rotation.y = h;
    // oyuncu içinden geçerken görüşü kapatmasın
    let op = 0.34;
    if (playerV) { const d = Math.hypot(playerV.x - x, playerV.z - z); op = 0.34 * Math.min(1, Math.max(0.15, (d - 2) / 6)); }
    this.mat.opacity = op;
    // tekerlekler dönsün
    if (i + 1 < n) {
      const sp = Math.hypot(p[i * 3 + 3] - p[i * 3], p[i * 3 + 4] - p[i * 3 + 1]) * RATE;
      for (const w of this.car.wheels) w.spin.rotation.x += sp * 0.016 / 0.33 * w.side;
    }
  }
}
