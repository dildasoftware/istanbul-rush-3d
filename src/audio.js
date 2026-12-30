// Sentezlenmiş ses: motor, lastik, rüzgar, yağmur, çarpma, korna, nitro, kontrol noktası
// Ses dosyası yok; hepsi WebAudio osilatör ve gürültü ile üretiliyor.
export class GameAudio {
  constructor() { this.ctx = null; this.muted = false; this.lastGear = 1; }
  setVolume(v) { this.volume = v; if (this.master && !this.muted) this.master.gain.setTargetAtTime(0.7 * v, this.ctx.currentTime, 0.05); }
  // uygulama arka plana gidince ses sussun, dönünce devam etsin (iPhone 'interrupted' durumu da kapsanır)
  sleep() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); }
  wake() { if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') this.ctx.resume().catch(() => {}); }
  init() {
    if (this.ctx) { this.wake(); return; }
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
    // Motor: oyuncu ve en yakın rakip için birer ses
    this.eng = this.engineVoice(this.master); this.riv = this.engineVoice(this.master, true);
    // Lastik çığlığı: gürültünün altında iki hafif bozuk ton
    { const g = this.sqG = ctx.createGain(), f = ctx.createBiquadFilter(); g.gain.value = 0; f.type = 'bandpass'; f.frequency.value = 1150; f.Q.value = 3.2; this.sq = [712, 1003].map((h) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = h; o.connect(f); o.start(); return o; }); f.connect(g); g.connect(this.master); }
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
  // Dört zamanlı motor bir çevrimde her silindiri bir kez ateşler: temel frekans devir/120, silindir sayısının katları baskındır.
  // Aradaki zayıf harmonikler (düzensiz ateşleme) motorun karakterini verir; gazda parlak, boşta boğuk iki dalga birbirine geçer.
  engineVoice(out, far = false) {
    const ctx = this.ctx, g = ctx.createGain(), lp = ctx.createBiquadFilter(), body = ctx.createBiquadFilter(), sh = ctx.createWaveShaper(), on = ctx.createGain(), off = ctx.createGain(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    const c = new Float32Array(512); for (let i = 0; i < 512; i++) { const x = i / 256 - 1; c[i] = Math.tanh(x * 1.9 + 0.12) - Math.tanh(0.12); } sh.curve = c;
    lp.type = 'lowpass'; lp.Q.value = 0.9; body.type = 'peaking'; body.frequency.value = 170; body.Q.value = 1.1; body.gain.value = 7; g.gain.value = 0; on.gain.value = 0; off.gain.value = 0.5;
    const a = ctx.createOscillator(), b = ctx.createOscillator(); a.connect(on); b.connect(off); on.connect(sh); off.connect(sh);
    // emme ve egzoz soluğu: ateşlemeyle titreşen gürültü
    const n = ctx.createBufferSource(), nf = ctx.createBiquadFilter(), ng = ctx.createGain(), nl = ctx.createGain(), fo = ctx.createOscillator(); n.buffer = this.noise; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = 900; nf.Q.value = 0.6; ng.gain.value = 0; nl.gain.value = 0; fo.connect(nl); nl.connect(ng.gain); n.connect(nf); nf.connect(ng); ng.connect(lp);
    // turbo ıslığı ya da elektrik motoru uğultusu
    const w = ctx.createOscillator(), wg = ctx.createGain(); w.type = 'sine'; wg.gain.value = 0; w.connect(wg); wg.connect(g);
    sh.connect(body); body.connect(lp); lp.connect(g); g.connect(pan); pan.connect(out); for (const o of [a, b, n, fo, w]) o.start();
    return { a, b, on, off, lp, body, g, nf, ng, nl, fo, w, wg, pan, far, kind: null };
  }
  engineKind(d) { // [silindir, düzensizlik, gövde Hz, turbo]
    if (!d) return [4, 0.25, 170, 0]; if (d.noGear && !d.bike) return [0, 0, 300, 0];
    if (d.bike) return { sport: [4, 0.12, 320, 0], naked: [3, 0.3, 260, 0], scooter: [1, 0.2, 240, 0] }[d.bike.type] || [2, 0.7, 120, 0];
    return { gt: [8, 0.55, 130, 0], v12: [12, 0.12, 210, 0], suv: [6, 0.35, 140, 0], pasa: [6, 0.2, 150, 1], hatch: [4, 0.3, 190, 1], tosbaga: [4, 0.6, 230, 0], taxi: [4, 0.3, 150, 0], dolmus: [4, 0.55, 110, 1] }[d.id] || [4, 0.35, 165, 0];
  }
  engineSet(E, d, rpm, load, vol, spd, t, limit = false) {
    const id = d ? d.id : '-'; if (E.kind !== id) {
      E.kind = id; const K = E.K = this.engineKind(d), cy = Math.max(1, K[0]), N = 72, mk = (bright) => { const re = new Float32Array(N), im = new Float32Array(N); for (let h = 1; h < N; h++) { const m = h % cy === 0, k = h / cy, half = h % (cy / 2) === 0 ? 0.55 : 0.2; const amp = (m ? 1 : K[1] * half) / Math.pow(Math.max(0.6, k), bright); const ph = h * 2.399 + (m ? 0 : 1.3); re[h] = amp * Math.cos(ph); im[h] = amp * Math.sin(ph); } return this.ctx.createPeriodicWave(re, im); };
      E.a.setPeriodicWave(mk(0.78)); E.b.setPeriodicWave(mk(1.55)); E.body.frequency.value = K[2];
    }
    const K = E.K, ev = K[0] === 0, f = Math.max(7, rpm / 120), ff = f * Math.max(1, K[0]), T = 0.025, S = (p, v, k = T) => p.setTargetAtTime(v, t, k);
    S(E.a.frequency, f); S(E.b.frequency, f * 1.0015); S(E.fo.frequency, ff);
    const cut = limit ? 0.25 : 1; S(E.on.gain, ev ? 0 : (0.16 + load * 0.5) * cut); S(E.off.gain, ev ? 0 : 0.42 - load * 0.22);
    S(E.lp.frequency, (E.far ? 700 : 900) + load * (E.far ? 1500 : 3600) + rpm * 0.32, 0.04); S(E.nf.frequency, 500 + rpm * 0.16, 0.05); S(E.ng.gain, ev ? 0 : 0.05 + load * 0.16, 0.05); S(E.nl.gain, ev ? 0 : 0.04 + load * 0.12, 0.05);
    if (ev) { S(E.w.frequency, 90 + spd * 34); S(E.wg.gain, 0.05 + load * 0.16, 0.06); } else { S(E.w.frequency, 2600 + rpm * 0.75, 0.12); S(E.wg.gain, K[3] ? load * load * 0.035 * Math.min(1, rpm / 4500) : 0, 0.15); }
    S(E.g.gain, vol, 0.05);
  }
  // En yakın rakip: uzaklıkla kısılır, sağ-sol yerleşir, yaklaşırken tizleşir (Doppler)
  rival(d, rpm, dist, side, closing) {
    if (!this.ctx || !this.riv) return; const t = this.ctx.currentTime, k = d ? Math.max(0, 1 - dist / 55) : 0; if (!d || k <= 0) { this.riv.g.gain.setTargetAtTime(0, t, 0.15); return; }
    this.engineSet(this.riv, d, rpm * (1 + Math.max(-0.12, Math.min(0.12, closing / 340))), 0.8, 0.3 * k * k, 0, t); if (this.riv.pan.pan) this.riv.pan.pan.setTargetAtTime(Math.max(-0.85, Math.min(0.85, side / 7)), t, 0.08);
  }
  // Gaz kesilince egzozda patlamalar
  crackle(n = 3) { for (let i = 0; i < n; i++) setTimeout(() => { this.burst('bandpass', 240 + Math.random() * 260, 0.07, 0.2 + Math.random() * 0.22, 0.9); this.burst('highpass', 1800, 0.025, 0.09, 0.7); }, 40 + i * 75 + Math.random() * 50); }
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
    for (const E of [this.eng, this.riv]) if (E) E.g.gain.setTargetAtTime(0, t, 0.1); if (this.sqG) this.sqG.gain.setTargetAtTime(0, t, 0.1);
    for (const n of [this.tire, this.wind, this.rain, this.tramHum]) if (n) n.g.gain.setTargetAtTime(0, t, 0.1);
  }
  update(v, thr, weather, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (!active) { this.stopAll(); return; }
    const d = v.def, sp0 = Math.abs(v.vf || 0), cutT = (v.shiftT || 0) > 0 && thr > 0.3; this.engineSet(this.eng, d, v.rpm, cutT ? 0.15 : thr, 0.32 + thr * 0.36 + (v.nitroOn ? 0.08 : 0), sp0, t, v.gearX > 1.0 && v.manual);
    if ((this.lastThr || 0) > 0.7 && thr < 0.2 && v.rpm > 5000 && d && ['gt', 'v12', 'hatch', 'poyraz', 'karayel', 'efe'].includes(d.id)) this.crackle(2 + Math.floor(Math.random() * 3)); this.lastThr = Math.max(thr, (this.lastThr || 0) - 0.08);
    { const q = Math.max(0, Math.min(1, (v.skid - 0.25) * 1.5)) * (weather === 'snow' ? 0 : weather === 'rain' || weather === 'storm' ? 0.35 : 1) * Math.min(1, sp0 / 9 + (v.rearSpin || 0)); this.sqG.gain.setTargetAtTime(q * 0.13, t, 0.05); this.sq.forEach((o, i) => o.frequency.setTargetAtTime([712, 1003][i] * (0.86 + v.skid * 0.16 + Math.sin(t * 23 + i) * 0.012 + sp0 * 0.0016), t, 0.04)); }
    this.tire.g.gain.setTargetAtTime(Math.min(0.24, v.skid * 0.26) * (weather === 'snow' ? 0.4 : 1), t, 0.05);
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
  rumble(k) { if (this.ctx) this.burst('lowpass', 95 + Math.random() * 50, 0.09, 0.3 * k, 0.9); }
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
