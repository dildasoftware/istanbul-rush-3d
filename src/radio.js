// Prosedürel radyo: 4 istasyon, ses dosyası yok. Zamanlayıcı birkaç adım ileriyi planlar (takılmasız çalar).
// Boğaz FM: hicaz makamı ezgisi + darbuka (düm-tek) · Galata Radyo: sakin lo-fi · Kadıköy Caz: yürüyen bas + ride · Anadolu Pop: hareketli.
const NOTE = (m) => 440 * Math.pow(2, (m - 69) / 12);
const STATIONS = [
  { name: 'Boğaz FM 98.4', bpm: 96, root: 62, scale: [0, 1, 4, 5, 7, 8, 10, 12], style: 'hicaz' },
  { name: 'Galata Radyo 101.2', bpm: 78, root: 57, scale: [0, 3, 5, 7, 10, 12], style: 'lofi' },
  { name: 'Kadıköy Caz 94.7', bpm: 112, root: 53, scale: [0, 2, 3, 5, 7, 9, 10, 12], style: 'jazz' },
  { name: 'Anadolu Pop 89.9', bpm: 118, root: 60, scale: [0, 2, 4, 7, 9, 12], style: 'pop' },
];
function rng(seed) { let a = seed >>> 0; return () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296); }

export class Radio {
  constructor(audio) { this.audio = audio; this.station = -1; this.timer = null; }
  get name() { return this.station >= 0 ? STATIONS[this.station].name : 'Radyo kapalı'; }
  get on() { return this.station >= 0; }
  next() {
    this.audio.init();
    const ctx = this.audio.ctx; if (!ctx) return this.name;
    this.station = this.station + 1 >= STATIONS.length ? -1 : this.station + 1;
    this.stop();
    if (this.station >= 0) this.start();
    return this.name;
  }
  setStation(i) { this.station = i - 1; return this.next(); }
  stop() {
    if (this.timer) clearInterval(this.timer); this.timer = null;
    if (this.bus) { const b = this.bus; b.gain.setTargetAtTime(0, this.audio.ctx.currentTime, 0.1); setTimeout(() => b.disconnect(), 600); this.bus = null; }
  }
  start() {
    const ctx = this.audio.ctx, st = STATIONS[this.station];
    const bus = this.bus = ctx.createGain(); bus.gain.value = 0;
    bus.gain.setTargetAtTime(0.32, ctx.currentTime, 0.3);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = st.style === 'lofi' ? 2600 : 6500;
    bus.connect(lp); lp.connect(this.audio.master);
    this.out = bus;
    const r = rng(1234 + this.station * 77);
    // 4 ölçülük cümle: her ölçü 16 adım; melodi rastgele yürüyüşle bir kez üretilir, tekrar eder
    const phrase = [];
    let deg = 2;
    for (let i = 0; i < 64; i++) {
      const play = st.style === 'jazz' ? r() < 0.45 : st.style === 'lofi' ? i % 4 === 0 && r() < 0.8 : (i % 2 === 0 && r() < 0.7);
      if (play) { deg = Math.max(0, Math.min(st.scale.length - 1, deg + Math.round((r() - 0.5) * 3))); phrase.push(deg); } else phrase.push(-1);
    }
    const bassLine = [0, 0, 3, 4].map((d) => d % st.scale.length);
    const step = 60 / st.bpm / 4;
    let next = ctx.currentTime + 0.1, i = 0;
    const sched = () => {
      if (this.bus !== bus) return;
      while (next < ctx.currentTime + 0.25) { this.playStep(st, phrase, bassLine, i, next, step); next += step; i++; }
    };
    this.timer = setInterval(sched, 60);
    sched();
  }
  tone(type, f, t, dur, vol, glide = 0, vib = 0) {
    const ctx = this.audio.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f * glide), t + dur);
    if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5.5; lg.gain.value = f * vib; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.05); }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + 0.05);
  }
  hit(freq, q, t, dur, vol) {
    const ctx = this.audio.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.audio.noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }
  playStep(st, phrase, bassLine, i, t, step) {
    const s16 = i % 16, bar = Math.floor(i / 16) % 4, sc = st.scale;
    const note = (d, oct = 0) => NOTE(st.root + sc[d] + oct * 12);
    if (st.style === 'hicaz') {
      // darbuka: düm (pes) ve tek (tiz) — 2/4 karşılama benzeri
      if ([0, 6, 8].includes(s16)) this.tone('sine', 110, t, 0.22, 0.5, 0.55);
      if ([3, 4, 10, 12, 14].includes(s16)) this.hit(3200, 1.2, t, 0.08, 0.25);
      if (s16 % 2 === 1) this.hit(5200, 2, t, 0.03, 0.05);
      if (s16 === 0) this.tone('triangle', note(0, -2), t, step * 15, 0.12); // dem (pes ses)
      const d = phrase[i % 64]; if (d >= 0) this.tone('sawtooth', note(d, 0), t, step * 1.8, 0.07, 0, 0.012); // ney/klarnet benzeri
    } else if (st.style === 'lofi') {
      if (s16 === 0 || s16 === 10) this.tone('sine', 70, t, 0.3, 0.6, 0.5);
      if (s16 === 4 || s16 === 12) this.hit(1800, 0.8, t, 0.18, 0.18);
      if (s16 % 2 === 0) this.hit(7000, 3, t, 0.03, 0.04);
      if (s16 === 0) for (const k of [0, 2, 4]) this.tone('triangle', note(k % sc.length, -1), t, step * 15, 0.05);
      const d = phrase[i % 64]; if (d >= 0) this.tone('sine', note(d, 1), t, step * 3, 0.08);
    } else if (st.style === 'jazz') {
      if (s16 % 4 === 0) this.tone('triangle', note(bassLine[(s16 / 4) % 4] + (bar % 2), -2), t, step * 3.6, 0.22);
      if ([0, 4, 6, 8, 12, 14].includes(s16)) this.hit(8000, 4, t, 0.12, 0.05);
      if (s16 === 4 || s16 === 12) this.hit(1200, 0.8, t, 0.06, 0.06);
      const d = phrase[i % 64]; if (d >= 0) this.tone('square', note(d, 0), t, step * 1.5, 0.035);
    } else {
      if (s16 % 4 === 0) this.tone('sine', 60, t, 0.25, 0.7, 0.45);
      if (s16 === 4 || s16 === 12) this.hit(2000, 0.7, t, 0.16, 0.25);
      if (s16 % 2 === 0) this.hit(9000, 4, t, 0.03, 0.05);
      if (s16 % 2 === 0) this.tone('sawtooth', note(bassLine[Math.floor(s16 / 4)], -2), t, step * 1.6, 0.1);
      const d = phrase[i % 64]; if (d >= 0) this.tone('square', note(d, 1), t, step * 1.6, 0.04, 0, 0.004);
    }
  }
}
