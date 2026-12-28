// Birleşik giriş: klavye + dokunmatik + oyun kumandası
import { digitalSteer } from './steer.js';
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
      if (k === 'KeyE') this.emit('gearUp');
      if (k === 'KeyQ') this.emit('gearDown');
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
  // Kademeli pedal: basınca tam, parmağı aşağı kaydırdıkça azalır, yukarı kaydırınca yeniden dolar
  bindPedal(el, key) {
    this.pedal = this.pedal || {}; this.pedal[key] = 1;
    const FREE = 12, FULL = 78, MIN = 0.12; let id = null, y0 = 0;
    const set = (v) => { this.pedal[key] = v; el.style.setProperty('--pv', v); };
    const move = (y) => { if (this.opts.pedals === false) { set(1); return; } if (y < y0) y0 = y; set(Math.max(MIN, 1 - clamp((y - y0 - FREE) / FULL, 0, 1))); };
    const down = (y) => { y0 = y; set(1); if (!this.touch[key]) { this.touch[key] = true; el.classList.add('on'); try { navigator.vibrate && navigator.vibrate(8); } catch (_) {} } };
    const up = () => { id = null; this.touch[key] = false; el.classList.remove('on'); set(1); };
    const onTouch = (e) => {
      e.preventDefault(); const live = [...e.touches].filter((t) => el.contains(t.target));
      if (!live.length) { up(); return; }
      let t = live.find((q) => q.identifier === id); if (!t) { t = live[live.length - 1]; id = t.identifier; down(t.clientY); }
      move(t.clientY);
    };
    for (const ev of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) el.addEventListener(ev, onTouch, { passive: false });
    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') return; try { el.setPointerCapture(e.pointerId); } catch (_) {} down(e.clientY); });
    el.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch' && this.touch[key]) move(e.clientY); });
    for (const ev of ['pointerup', 'pointercancel']) el.addEventListener(ev, (e) => { if (e.pointerType !== 'touch') up(); });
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
    const P = this.pedal || {}, soft = k.has('KeyZ') ? 0.45 : 1; // Z basılıyken klavyede yarım gaz
    let thr = (k.has('KeyW') || k.has('ArrowUp')) ? soft : t.gas ? P.gas ?? 1 : 0;
    let brk = (k.has('KeyS') || k.has('ArrowDown')) ? soft : t.brake ? P.brake ?? 1 : 0;
    const R = k.has('KeyD') || k.has('ArrowRight') || t.right, L = k.has('KeyA') || k.has('ArrowLeft') || t.left;
    // iki yön birden basılıysa son basılan geçerli (A'yı bırakmadan D'ye basınca araç hemen sağa döner)
    if (R && !this.prevR) this.lastDir = 1; else if (L && !this.prevL) this.lastDir = -1;
    this.prevR = R; this.prevL = L;
    const steerRaw = R && L ? (this.lastDir || 0) : (R ? 1 : 0) - (L ? 1 : 0);
    let hand = k.has('Space') || t.hand;
    let nitro = k.has('ShiftLeft') || k.has('ShiftRight') || k.has('KeyN') || t.nitro;
    let horn = k.has('KeyH');
    // Dijital direksiyonu yumuşat (klavye/dokunmatik)
    this.steerSmooth = digitalSteer(this.steerSmooth, steerRaw, dt, this.opts.sens, this.kmh || 0);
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
      if (p.buttons[1]?.pressed || (!this.opts.manual && p.buttons[5]?.pressed)) nitro = true;
      if (p.buttons[10]?.pressed) horn = true;
      const edge = (i, ev) => { const pr = !!p.buttons[i]?.pressed; if (pr && !this.padPrev[i]) this.emit(ev); this.padPrev[i] = pr; };
      edge(3, 'camera'); edge(9, 'pause'); edge(2, 'reset'); if (this.opts.manual) { edge(5, 'gearUp'); edge(4, 'gearDown'); }
      break;
    }
    // geri sayımda gaza basma anı: tam zamanında basılırsa iyi kalkış
    if (thr && !this.prevThr) this.thrAt = performance.now(); this.prevThr = thr;
    if (!this.enabled) { thr = 0; brk = 0; steer = 0; hand = false; nitro = false; }
    Object.assign(this.state, { throttle: thr, brake: brk, steer, handbrake: hand, nitro, horn });
    return this.state;
  }
}
