// Birleşik giriş: klavye + dokunmatik + oyun kumandası
import { clamp } from './util.js';

export class Input {
  constructor() {
    this.keys = new Set();
    this.touch = { left: false, right: false, gas: false, brake: false, hand: false, nitro: false };
    this.state = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false, horn: false };
    this.steerSmooth = 0;
    this.opts = { autoGas: false, tilt: false, sens: 1 };
    this.tiltSteer = 0;
    this.tiltOn = false;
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
    addEventListener('blur', () => { this.keys.clear(); for (const k in this.touch) this.touch[k] = false; });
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
  // Eğerek sürüş: yönelim dinleyicisi yalnızca açıldığında eklenir (izin verilmeyen ortamlarda uyarı çıkmasın)
  enableTilt() {
    if (this.tiltOn || typeof window.DeviceOrientationEvent === 'undefined') return;
    this.tiltOn = true;
    addEventListener('deviceorientation', (e) => {
      if (!this.opts.tilt || e.beta == null) return;
      const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
      const v = ang === 90 ? e.beta : ang === -90 || ang === 270 ? -e.beta : e.gamma;
      this.tiltSteer = clamp(v / 26, -1, 1);
    });
  }
  update(dt) {
    const k = this.keys, t = this.touch;
    let thr = (k.has('KeyW') || k.has('ArrowUp') || t.gas) ? 1 : 0;
    let brk = (k.has('KeyS') || k.has('ArrowDown') || t.brake) ? 1 : 0;
    let steerRaw = ((k.has('KeyD') || k.has('ArrowRight') || t.right) ? 1 : 0) - ((k.has('KeyA') || k.has('ArrowLeft') || t.left) ? 1 : 0);
    let hand = k.has('Space') || t.hand;
    let nitro = k.has('ShiftLeft') || k.has('ShiftRight') || k.has('KeyN') || t.nitro;
    let horn = k.has('KeyH');
    // Dijital direksiyonu yumuşat (klavye/dokunmatik)
    const sr = this.opts.sens;
    const rate = (steerRaw === 0 ? 7 : (Math.sign(steerRaw) !== Math.sign(this.steerSmooth) ? 9 : 4.2)) * (0.6 + 0.4 * sr);
    this.steerSmooth += clamp(steerRaw - this.steerSmooth, -rate * dt, rate * dt);
    let steer = this.steerSmooth * Math.min(1, this.opts.sens);
    if (this.opts.sens > 1 && steerRaw !== 0) steer = clamp(this.steerSmooth * this.opts.sens, -1, 1);
    if (this.opts.tilt && !steerRaw) { const ts = this.tiltSteer * this.opts.sens; steer = Math.abs(ts) < 0.06 ? 0 : clamp(ts, -1, 1); }
    // Otomatik gaz: fren basılı değilken gaz açık
    if (this.opts.autoGas && !brk) thr = 1;
    // Kumanda
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const ax = p.axes[0] || 0;
      if (Math.abs(ax) > 0.12) steer = clamp(ax, -1, 1);
      const rt = p.buttons[7] ? p.buttons[7].value : 0, lt = p.buttons[6] ? p.buttons[6].value : 0;
      thr = Math.max(thr, rt); brk = Math.max(brk, lt);
      if (p.buttons[0]?.pressed) hand = true;
      if (p.buttons[1]?.pressed || p.buttons[5]?.pressed) nitro = true;
      if (p.buttons[10]?.pressed) horn = true;
      const edge = (i, ev) => { const pr = !!p.buttons[i]?.pressed; if (pr && !this.padPrev[i]) this.emit(ev); this.padPrev[i] = pr; };
      edge(3, 'camera'); edge(9, 'pause'); edge(2, 'reset');
      break;
    }
    if (!this.enabled) { thr = 0; brk = 0; steer = 0; hand = false; nitro = false; }
    Object.assign(this.state, { throttle: thr, brake: brk, steer, handbrake: hand, nitro, horn });
    return this.state;
  }
}
