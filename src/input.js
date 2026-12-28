// Birleşik giriş: klavye + dokunmatik + oyun kumandası
import { clamp } from './util.js';
import { Tilt } from './tilt.js';

export class Input {
  constructor() {
    this.keys = new Set();
    this.touch = { left: false, right: false, gas: false, brake: false, hand: false, nitro: false };
    this.state = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false, horn: false };
    this.steerSmooth = 0;
    this.opts = { autoGas: false, sens: 1 };
    this.tilt = new Tilt();
    this.handlers = {};
    this.enabled = true;
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.code;
      this.keys.add(k);
      this.lastKey = performance.now();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) e.preventDefault();
      if (k === 'KeyC') this.emit('camera');
      if (k === 'KeyP' || k === 'Escape') this.emit('pause');
      if (k === 'KeyR') this.emit('reset');
      if (k === 'KeyM') this.emit('mute');
      if (k === 'KeyO') this.emit('photo');
      if (k === 'KeyY') this.emit('radio');
      if (k === 'KeyL') this.emit('lights');
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); for (const k in this.touch) this.touch[k] = false; this.slideV = null; });
    this.padPrev = {};
  }
  on(ev, fn) { this.handlers[ev] = fn; }
  emit(ev) { if (this.handlers[ev]) this.handlers[ev](); }
  // Dokunmatik düğmeyi bağla (çoklu dokunuş destekli)
  bindButton(el, key, onPress) {
    const down = (e) => { e.preventDefault(); this.touch[key] = true; el.classList.add('on'); if (onPress) onPress(); try { navigator.vibrate && navigator.vibrate(8); } catch (_) {} };
    const up = (e) => { e.preventDefault(); this.touch[key] = false; el.classList.remove('on'); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
    // Bazı uygulama içi tarayıcılarda pointer olayları gelmeyebilir: dokunma olaylarıyla da dinle
    el.addEventListener('touchstart', (e) => { if (!this.touch[key]) down(e); else e.preventDefault(); }, { passive: false });
    el.addEventListener('touchend', up, { passive: false });
    el.addEventListener('touchcancel', up, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  // Yön tuşları tek bir alan gibi çalışır: parmak kaldırılmadan ◀'den ▶'ye kaydırılınca yön hemen değişir,
  // iki parmak varsa son basan geçerlidir. Liste her olayda e.touches'tan yeniden kurulur, takılı tuş kalmaz.
  bindSteer(l, r) {
    let order = [];
    const set = (dir) => {
      const t = this.touch;
      if (dir && dir !== (t.right ? 1 : t.left ? -1 : 0)) { try { navigator.vibrate && navigator.vibrate(8); } catch (_) {} }
      t.left = dir < 0; t.right = dir > 0;
      l.classList.toggle('on', t.left); r.classList.toggle('on', t.right);
    };
    const at = (x) => { const a = l.getBoundingClientRect(), b = r.getBoundingClientRect(); return x < (a.left + a.right + b.left + b.right) / 4 ? -1 : 1; };
    // Kaydırarak direksiyon: parmağın ilk değdiği yer orta kabul edilir, ne kadar kaydırırsan o kadar döner
    let id0 = null, x0 = 0;
    const slide = (e) => {
      const live = [...e.touches].filter((t) => l.contains(t.target) || r.contains(t.target));
      let t = live.find((q) => q.identifier === id0);
      if (!t && live.length) { t = live[live.length - 1]; id0 = t.identifier; x0 = t.clientX; }
      if (!t) { id0 = null; this.slideV = null; this.touch.left = this.touch.right = false; l.style.setProperty('--sx', '0px'); return; }
      const full = 74, d = clamp(t.clientX - x0, -full, full); if (Math.abs(t.clientX - x0) > full) x0 = t.clientX - Math.sign(t.clientX - x0) * full; // ters yöne dönünce hemen tepki
      this.slideV = Math.sign(d) * Math.pow(Math.abs(d) / full, 1.25); l.style.setProperty('--sx', d * 0.7 + 'px');
    };
    const onTouch = (e) => {
      e.preventDefault();
      if (this.opts.slide) { slide(e); return; }
      const live = [...e.touches].filter((t) => l.contains(t.target) || r.contains(t.target));
      order = order.filter((id) => live.some((t) => t.identifier === id));
      for (const t of live) if (!order.includes(t.identifier)) order.push(t.identifier);
      const last = live.find((t) => t.identifier === order[order.length - 1]);
      set(last ? at(last.clientX) : 0);
    };
    for (const el of [l, r]) {
      for (const ev of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) el.addEventListener(ev, onTouch, { passive: false });
      el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') set(at(e.clientX)); });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(ev, (e) => { if (e.pointerType !== 'touch') set(0); });
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }
  update(dt) {
    const k = this.keys, t = this.touch;
    let thr = (k.has('KeyW') || k.has('ArrowUp') || t.gas) ? 1 : 0;
    let brk = (k.has('KeyS') || k.has('ArrowDown') || t.brake) ? 1 : 0;
    const R = k.has('KeyD') || k.has('ArrowRight') || t.right, L = k.has('KeyA') || k.has('ArrowLeft') || t.left;
    // iki yön birden basılıysa son basılan geçerli (A'yı bırakmadan D'ye basınca araç hemen sağa döner)
    if (R && !this.prevR) this.lastDir = 1; else if (L && !this.prevL) this.lastDir = -1;
    this.prevR = R; this.prevL = L;
    const steerRaw = R && L ? (this.lastDir || 0) : (R ? 1 : 0) - (L ? 1 : 0);
    let hand = k.has('Space') || t.hand;
    let nitro = k.has('ShiftLeft') || k.has('ShiftRight') || k.has('KeyN') || t.nitro;
    let horn = k.has('KeyH');
    // Dijital direksiyonu yumuşat (klavye/dokunmatik)
    const sr = this.opts.sens;
    if (steerRaw * this.steerSmooth < 0) this.steerSmooth = 0; // ters yöne basınca eski yönden kalan pay hemen silinir
    const rate = (steerRaw === 0 ? 7 : (Math.sign(steerRaw) !== Math.sign(this.steerSmooth) ? 9 : 4.2)) * (0.6 + 0.4 * sr);
    this.steerSmooth += clamp(steerRaw - this.steerSmooth, -rate * dt, rate * dt);
    let steer = this.steerSmooth * Math.min(1, this.opts.sens);
    if (this.opts.sens > 1 && steerRaw !== 0) steer = clamp(this.steerSmooth * this.opts.sens, -1, 1);
    // Eğerek sürüş: tuşa basılıyken tuş geçerli, değilse telefonun eğimi
    if (this.tilt.on && this.tilt.active) { const ts = this.tilt.steer(dt); if (!steerRaw) steer = ts; }
    if (this.opts.slide && this.slideV != null) steer = clamp(this.slideV * this.opts.sens, -1, 1);
    // Otomatik gaz: fren basılı değilken gaz açık
    if (this.opts.autoGas && !brk) thr = 1;
    // Kumanda
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const ax = p.axes[0] || 0;
      // kumanda çubuğu: ölü bölgeden sonra sıfırdan başlar, ortada hassas
      if (Math.abs(ax) > 0.12) steer = Math.sign(ax) * Math.pow(Math.min(1, (Math.abs(ax) - 0.12) / 0.86), 1.4);
      const rt = p.buttons[7] ? p.buttons[7].value : 0, lt = p.buttons[6] ? p.buttons[6].value : 0;
      thr = Math.max(thr, rt); brk = Math.max(brk, lt);
      if (p.buttons[0]?.pressed) hand = true;
      if (p.buttons[1]?.pressed || p.buttons[5]?.pressed) nitro = true;
      if (p.buttons[10]?.pressed) horn = true;
      const edge = (i, ev) => { const pr = !!p.buttons[i]?.pressed; if (pr && !this.padPrev[i]) this.emit(ev); this.padPrev[i] = pr; };
      edge(3, 'camera'); edge(9, 'pause'); edge(2, 'reset');
      break;
    }
    // geri sayımda gaza basma anı: tam zamanında basılırsa iyi kalkış
    if (thr && !this.prevThr) this.thrAt = performance.now(); this.prevThr = thr;
    if (!this.enabled) { thr = 0; brk = 0; steer = 0; hand = false; nitro = false; }
    Object.assign(this.state, { throttle: thr, brake: brk, steer, handbrake: hand, nitro, horn });
    return this.state;
  }
}
