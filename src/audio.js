// Sentezlenmiş ses: motor, lastik, rüzgar, yağmur, çarpma, korna, nitro, kontrol noktası
// Ses dosyası yok; hepsi WebAudio osilatör ve gürültü ile üretiliyor.
export class GameAudio {
  constructor() { this.ctx = null; this.muted = false; this.lastGear = 1; }
  setVolume(v) { this.volume = v; if (this.master && !this.muted) this.master.gain.setTargetAtTime(0.7 * v, this.ctx.currentTime, 0.05); }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.7 * (this.volume ?? 1);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(ctx.destination);
    // Gürültü tamponu
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // Motor
    this.o1 = ctx.createOscillator(); this.o1.type = 'sawtooth';
    this.o2 = ctx.createOscillator(); this.o2.type = 'square';
    this.o3 = ctx.createOscillator(); this.o3.type = 'sawtooth';
    const mix = ctx.createGain(); mix.gain.value = 0.33;
    const g2 = ctx.createGain(); g2.gain.value = 0.5;
    const g3 = ctx.createGain(); g3.gain.value = 0.35;
    this.o1.connect(mix); this.o2.connect(g2); g2.connect(mix); this.o3.connect(g3); g3.connect(mix);
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 2.2); }
    shaper.curve = curve;
    this.eFilter = ctx.createBiquadFilter(); this.eFilter.type = 'lowpass'; this.eFilter.Q.value = 2.5;
    this.eGain = ctx.createGain(); this.eGain.gain.value = 0;
    mix.connect(shaper); shaper.connect(this.eFilter); this.eFilter.connect(this.eGain); this.eGain.connect(this.master);
    for (const o of [this.o1, this.o2, this.o3]) o.start();
    // Lastik sesi
    this.tire = this.loopNoise('bandpass', 1100, 1.6);
    // Rüzgar
    this.wind = this.loopNoise('lowpass', 520, 0.7);
    // Yağmur
    this.rain = this.loopNoise('highpass', 1600, 0.5);
    // Şehir uğultusu
    this.amb = this.loopNoise('lowpass', 260, 0.5);
    this.amb.g.gain.value = 0.05;
  }
  loopNoise(type, freq, q) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
    return { src, f, g };
  }
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.7 * (this.volume ?? 1), this.ctx.currentTime, 0.05);
  }
  stopAll() {
    if (!this.ctx) return;
    this.siren(0);
    const t = this.ctx.currentTime;
    this.eGain.gain.setTargetAtTime(0, t, 0.1);
    for (const n of [this.tire, this.wind, this.rain, this.tramHum]) if (n) n.g.gain.setTargetAtTime(0, t, 0.1);
  }
  update(v, thr, weather, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (!active) { this.stopAll(); return; }
    const bk = v.def && v.def.bike, f = v.rpm / 30 * (!bk ? 1 : bk.type === 'sport' ? 1.75 : bk.type === 'naked' ? 1.5 : bk.type === 'scooter' ? 0.95 : 0.72); // ateşleme frekansı: motorlarda türüne göre tiz ya da pes
    this.o1.frequency.setTargetAtTime(f, t, 0.03);
    this.o2.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    this.o3.frequency.setTargetAtTime(f * 1.007, t, 0.03);
    this.eFilter.frequency.setTargetAtTime(380 + thr * 2200 + v.rpm * 0.28 + (v.nitroOn ? 900 : 0), t, 0.05);
    this.eGain.gain.setTargetAtTime(0.14 + thr * 0.16 + (v.nitroOn ? 0.06 : 0), t, 0.05);
    this.tire.g.gain.setTargetAtTime(Math.min(0.42, v.skid * 0.45) * (weather === 'snow' ? 0.4 : 1), t, 0.05);
    this.tire.f.frequency.setTargetAtTime(900 + v.skid * 500, t, 0.1);
    const sp = Math.abs(v.vf) / 70;
    const gust = weather === 'lodos' && this.windG != null ? this.windG : 0;
    this.wind.g.gain.setTargetAtTime(Math.min(0.42, sp * sp * 0.4 + gust * 0.22), t, 0.15);
    if (gust) this.wind.f.frequency.setTargetAtTime(380 + gust * 420, t, 0.3);
    this.rain.g.gain.setTargetAtTime(weather === 'storm' ? 0.2 : weather === 'rain' ? 0.12 : 0, t, 0.3);
    // Vites değişiminde turbo tıslaması
    if (v.gear > this.lastGear && v.gear > 1 && thr > 0.6) this.blowoff();
    this.lastGear = v.gear;
  }
  burst(type, freq, dur, vol, q = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  tone(type, f0, f1, dur, vol, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  impact(s) {
    const v = Math.min(1, s / 14);
    this.burst('lowpass', 260, 0.35, 0.9 * v, 0.8);
    this.burst('bandpass', 2400, 0.12, 0.35 * v, 2);
    this.tone('square', 140, 60, 0.18, 0.12 * v);
  }
  blowoff() { this.burst('highpass', 3200, 0.22, 0.12, 0.7); }
  nitroStart() { this.burst('bandpass', 700, 0.6, 0.35, 0.6); }
  doorOpen() { this.burst('bandpass', 2400, 0.05, 0.3, 3); this.burst('lowpass', 420, 0.16, 0.22, 0.8); }
  doorShut() { this.burst('lowpass', 170, 0.2, 0.75, 1); this.burst('bandpass', 1300, 0.05, 0.2, 1.5); }
  thunder(d) { this.burst('lowpass', 110, 2.6, 0.9 * (1 - d * 0.6), 0.6); setTimeout(() => this.burst('lowpass', 70, 2.2, 0.6 * (1 - d * 0.6), 0.6), 260); }
  chime() { this.tone('sine', 880, 880, 0.18, 0.25); this.tone('sine', 1318, 1318, 0.3, 0.22, 0.09); }
  countBeep(final) { this.tone('square', final ? 1046 : 523, final ? 1046 : 523, final ? 0.45 : 0.15, 0.15); }
  cash() { this.tone('triangle', 1200, 1600, 0.08, 0.2); this.tone('triangle', 1600, 2200, 0.12, 0.2, 0.08); }
  fail() { this.tone('sawtooth', 300, 120, 0.5, 0.15); }
  horn(on) {
    if (!this.ctx) return;
    if (on && !this.hornNodes) {
      const ctx = this.ctx;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800;
      const g = ctx.createGain(); g.gain.value = 0.16;
      const a = ctx.createOscillator(), b = ctx.createOscillator();
      a.type = b.type = 'square'; a.frequency.value = 415; b.frequency.value = 494;
      a.connect(f); b.connect(f); f.connect(g); g.connect(this.master); a.start(); b.start();
      this.hornNodes = [a, b, g];
    } else if (!on && this.hornNodes) {
      const [a, b, g] = this.hornNodes; const t = this.ctx.currentTime;
      g.gain.setTargetAtTime(0, t, 0.02); a.stop(t + 0.1); b.stop(t + 0.1);
      this.hornNodes = null;
    }
  }
  // Polis sireni: iki tonlu yükselip alçalan ses, mesafeye göre şiddet
  siren(vol) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    if (vol > 0 && !this.sirenNodes) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 760;
      const lfo = ctx.createOscillator(); lfo.type = 'triangle'; lfo.frequency.value = 0.55;
      const lg = ctx.createGain(); lg.gain.value = 260; lfo.connect(lg); lg.connect(o.frequency);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 0.8;
      const g = ctx.createGain(); g.gain.value = 0;
      o.connect(f); f.connect(g); g.connect(this.master); o.start(); lfo.start();
      this.sirenNodes = { o, lfo, g };
    }
    if (this.sirenNodes) {
      this.sirenNodes.g.gain.setTargetAtTime(vol * 0.13, t, 0.1);
      if (vol <= 0) {
        const n = this.sirenNodes; this.sirenNodes = null;
        n.g.gain.setTargetAtTime(0, t, 0.05); n.o.stop(t + 0.3); n.lfo.stop(t + 0.3);
      }
    }
  }
  gull() { this.tone('triangle', 1700, 1100, 0.18, 0.05); this.tone('triangle', 1800, 1200, 0.2, 0.05, 0.25); }
  // Dalga sıçraması: rıhtıma çarpan dalganın gürültü patlaması (önce boğuk çarpma, sonra köpük hışırtısı)
  splash(vol = 1) {
    if (!this.ctx || !this.noise || vol < 0.03) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.7;
    f.frequency.setValueAtTime(380, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.35); f.frequency.exponentialRampToValueAtTime(900, t + 1.1);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32 * vol, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t, Math.random() * 1.5); src.stop(t + 1.25);
  }
  // Vapur düdüğü: alçak, kalın, iki tonlu; mesafeye göre kısık
  ferryHorn(vol = 1) {
    if (!this.ctx || vol < 0.03) return;
    const ctx = this.ctx, t = ctx.currentTime, dur = 2.6;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.22 * vol, t + 0.25); g.gain.setValueAtTime(0.22 * vol, t + dur - 0.5); g.gain.linearRampToValueAtTime(0, t + dur);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520 - 220 * (1 - vol); f.Q.value = 0.8;
    for (const [fr, type] of [[110, 'sawtooth'], [111.4, 'sawtooth'], [165, 'square'], [55, 'sine']]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(fr * 0.97, t); o.frequency.linearRampToValueAtTime(fr, t + 0.3);
      o.connect(f); o.start(t); o.stop(t + dur + 0.05);
    }
    f.connect(g); g.connect(this.master);
  }
}
