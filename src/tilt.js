// Eğerek sürüş. Euler açıları (beta/gamma) telefon dik tutulurken sıçradığı için doğrudan kullanılmaz:
// ikisinden yerçekiminin yönü bulunur, ekranın sağ kenarının ufka göre kaç derece alçaldığı ölçülür.
// Böylece telefon dik, yan, masaya yakın ya da yüze dönük tutulsa da sağa eğmek hep sağ demektir.
const RAD = Math.PI / 180;
const lim = (v, a, b) => Math.max(a, Math.min(b, v));
export const TILT = { dead: 1, full: 21, curve: 1.1, maxCenter: 15 };

// Sağa eğim derecesi (+ sağ, - sol). ang: ekranın dönüklüğü (0, 90, 180, 270 ya da -90)
export function tiltDegrees(beta, gamma, ang = 0) {
  const b = beta * RAD, g = gamma * RAD, a = ang * RAD;
  const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b); // "yukarı" yönü, cihaz ekseninde
  return -Math.asin(lim(ux * Math.cos(a) - uy * Math.sin(a), -1, 1)) / RAD;
}
// Derece → direksiyon (-1..1): küçük ölü bölge, ortada yumuşak, uçta tam; ölü bölge kenarında sıçrama yok
export function tiltCurve(deg, sens = 1, curve = TILT.curve) {
  const full = TILT.full / lim(sens, 0.5, 2), m = Math.abs(deg);
  if (m <= TILT.dead) return 0;
  return Math.sign(deg) * Math.pow(Math.min(1, (m - TILT.dead) / (full - TILT.dead)), curve);
}
// El titremesini süzen, hızlı harekette gecikmeyi azaltan filtre
export function tiltFilter(prev, raw, dt) {
  const tau = lim(0.075 - Math.abs(raw - prev) * 0.012, 0.018, 0.075);
  return prev + (raw - prev) * (1 - Math.exp(-dt / tau));
}

// Bazı uygulama içi tarayıcılar telefon yan dursa da ekran açısını 0 bildirir: ekran yatıksa açıyı yerçekiminden bul
export function fixAngle(beta, gamma, ang, landscape, prev = 90) {
  if (!landscape || ang % 180 !== 0) return ang;
  const ux = -Math.cos(beta * RAD) * Math.sin(gamma * RAD);
  return Math.abs(ux) < 0.2 ? prev : ux > 0 ? 90 : 270;
}

export class Tilt {
  constructor() { this.on = false; this.active = false; this.raw = 0; this.deg = 0; this.center = 0; this.sens = 1; this.curve = TILT.curve; this.bound = false; this.onActive = null; }
  listen() {
    if (this.bound || typeof window.DeviceOrientationEvent === 'undefined') return;
    this.bound = true;
    addEventListener('deviceorientation', (e) => {
      if (!Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return; // sensörsüz cihaz boş olay gönderir
      const ang = (screen.orientation && Number.isFinite(screen.orientation.angle)) ? screen.orientation.angle : (window.orientation || 0);
      const phone = Math.min(screen.width, screen.height) < 600;
      this.side = fixAngle(e.beta, e.gamma, ang, phone && screen.width > screen.height, this.side);
      this.raw = tiltDegrees(e.beta, e.gamma, this.side);
      if (!this.active) { this.active = true; this.recenter(); if (this.onActive) this.onActive(); }
    });
  }
  recenter() { this.center = lim(this.raw, -TILT.maxCenter, TILT.maxCenter); this.deg = this.raw; }
  // iOS izni kullanıcı dokunuşu içinde istenmeli; Claude'un tarayıcı görüntüleyicisi ayrıca kendi iznini sorar.
  // Dönen değer: 'ok' | 'denied' | 'none' (sensör verisi gelmiyor)
  // izin nesnesi geç gelebilir (dakikaya kadar): oyun açılır açılmaz istenir, düğmeye basınca hazır olur
  prep() { if (this.perm === undefined) { try { this.perm = window.claude && window.claude.use ? window.claude.use('permissions').catch(() => null) : null; } catch (_) { this.perm = null; } } return this.perm; }
  // Dönen değer: 'ok' | 'denied' | 'app' (uygulama sensörü vermiyor) | 'wait' (izin verildi, sayfa yenilenecek) | 'none'
  async start(onWait = () => {}) {
    this.on = true;
    if (this.active) return 'ok';
    const E = window.DeviceOrientationEvent;
    if (!E) return 'none';
    const pp = this.prep();
    if (!pp && E.requestPermission) { try { if (await E.requestPermission() !== 'granted') return 'denied'; } catch (_) { /* aşağıda veri bekle */ } }
    this.listen();
    await this.wait(900);
    if (this.active) return 'ok';
    if (!pp) return 'none';
    onWait();
    const p = await Promise.race([pp, this.wait(45000).then(() => null)]);
    if (this.active) return 'ok';
    if (!p) return 'app';
    let st = null;
    try { st = p.state ? String(await p.state('motion')) : null; } catch (_) { /* bilinmiyor */ }
    if (st && /unavail/.test(st)) return 'app';
    let res = null;
    try { res = p.request ? await p.request(['motion']) : null; } catch (_) { return 'denied'; }
    if (E.requestPermission) { try { await E.requestPermission(); } catch (_) { /* izin sayfa yenilenince geçerli olur */ } }
    await this.wait(1800);
    if (this.active) return 'ok';
    let t = ''; try { t = JSON.stringify(res) || ''; } catch (_) { /* boş */ }
    if (/den(ied|y)|refus/i.test(t)) return 'denied';
    if (/unavail/i.test(t)) return 'app';
    return /grant|allow|true/i.test(t) ? 'wait' : 'none';
  }
  wait(ms) { return new Promise((r) => setTimeout(r, ms)); }
  steer(dt) {
    this.deg = tiltFilter(this.deg, this.raw, dt);
    return tiltCurve(this.deg - this.center, this.sens, this.curve);
  }
}
