// Arayüz: menü, HUD, hız göstergesi, mini harita
import * as M from './map.js';
import { clamp } from './util.js';

const $ = (id) => document.getElementById(id);
export { $ };

export const MODES = [
  { id: 'levels', name: 'Seviyeler', desc: '30 bölüm, 5 lig: geç, yıldız topla, seviye atla' },
  { id: 'career', name: 'Kariyer', desc: '5 semt kulübü · patronları yen · prim kazan' },
  { id: 'free', name: 'Serbest Sürüş', desc: 'Radarlar, drift bölgeleri, 34 nazar boncuğu' },
  { id: 'race', name: 'Yarış', desc: 'Kapalı yolda 5 rakibe kadar · 7 pist' },
  { id: 'duo', name: 'İki Kişilik Yarış', desc: 'Arkadaşınla aynı ekranda, bölünmüş görüntü' },
  { id: 'time', name: 'Zamana Karşı', desc: 'Tek tur, en iyi süreni kır, hayaletinle yarış' },
  { id: 'taxi', name: 'Taksi Görevi', desc: 'Yolcu al, zamanında bırak, ₺ kazan' },
  { id: 'kurye', name: 'Kurye Vardiyası', desc: 'Motorla paket yetiştir, sallama, seriyi bozma' },
  { id: 'drift', name: 'Drift Yarışması', desc: '90 saniye, 3 rakip, virajlar çift puan' },
  { id: 'police', name: 'Polis Kovalamacası', desc: 'Aranıyorsun: kaç, yakalanma' },
];
const TIMES = [['sunset', 'Gün batımı'], ['day', 'Gündüz'], ['night', 'Gece'], ['cycle', 'Döngü']];
const WEATHERS = [['clear', 'Açık'], ['cloudy', 'Kapalı'], ['rain', 'Yağmur'], ['storm', 'Fırtına'], ['fog', 'Sis'], ['lodos', 'Lodos'], ['snow', 'Kar']];
const QUALITIES = [['low', 'Düşük'], ['medium', 'Orta'], ['high', 'Yüksek']];
const TRACKS = [['bogaz', 'Boğaz Turu'], ['kopru', 'İki Köprü'], ['yarimada', 'Tarihi Yarımada'], ['anadolu', 'Anadolu Yakası'], ['buyuk', 'Büyük Boğaz Turu'], ['orman', 'Belgrad Ormanı'], ['marmara', 'Marmara Sahili']];
const isLap = (s) => s.mode === 'race' || s.mode === 'time' || s.mode === 'drift' || s.mode === 'duo';
// yarışta pist, diğer modlarda çıkış yolu seçilir
const roadOf = (s) => (isLap(s) ? TRACKS : M.ROUTES.map((r) => [r.id, r.name])).find((x) => x[0] === (isLap(s) ? s.track || 'bogaz' : s.route || 'sahil')) || TRACKS[0];

export function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

export function buildMenu(defs, settings, cb) {
  // dik ekrandaki mod düğmesi: seçili mod, pist, zaman ve hava özetini gösterir
  const lab = (list, id) => (list.find((x) => x[0] === id) || [0, ''])[1];
  const updToggle = () => {
    const m = MODES.find((x) => x.id === settings.mode);
    if ($('mtMode')) $('mtMode').textContent = m ? m.name : '';
    const parts = [];
    if (settings.mode !== 'career' && settings.mode !== 'levels') parts.push(roadOf(settings)[1]);
    parts.push(lab(TIMES, settings.time), lab(WEATHERS, settings.weather));
    if ($('mtSub')) $('mtSub').textContent = parts.join(' · ');
  };
  const origChange = cb.change;
  cb = { ...cb, change: () => { updToggle(); origChange && origChange(); } };
  if ($('modeToggle')) {
    $('modeToggle').onclick = () => document.body.classList.add('showModes');
    $('modesDone').onclick = () => document.body.classList.remove('showModes');
    $('menu').addEventListener('click', (e) => { if (e.target === $('menu')) document.body.classList.remove('showModes'); });
    $('setBtn2').onclick = () => $('setBtn').click();
    $('recBtn2').onclick = () => $('recBtn').click();
  }
  const modes = $('modes');
  modes.innerHTML = '';
  for (const m of MODES) {
    const b = document.createElement('button');
    b.className = 'mode' + (settings.mode === m.id ? ' sel' : '');
    b.innerHTML = `<b>${m.name}</b><span>${m.desc}</span>`;
    b.onclick = () => { settings.mode = m.id; [...modes.children].forEach((c) => c.classList.remove('sel')); b.classList.add('sel'); trackVis(); cb.change(); };
    modes.appendChild(b);
  }
  const seg = (el, list, key, onChange) => {
    el.innerHTML = '';
    for (const [id, label] of list) {
      const b = document.createElement('button');
      b.textContent = label; if (settings[key] === id) b.className = 'sel';
      b.onclick = () => { settings[key] = id; [...el.children].forEach((c) => c.classList.remove('sel')); b.classList.add('sel'); onChange && onChange(id); cb.change(); };
      el.appendChild(b);
    }
  };
  // Yol seçici: araç seçer gibi ◀ ▶ ile gezilir. Yarışta pist, diğer modlarda çıkış yolu; harita üzerinde gösterilir
  const drawRoad = () => {
    const c = $('trackPrev'); if (!c || !M.paths.tracks) return;
    const lap = isLap(settings), t = lap ? M.paths.tracks[settings.track] || M.paths.tracks.bogaz : null, P = t && t.path;
    const rt = lap ? null : M.ROUTES.find((r) => r.id === settings.route) || M.ROUTES[0], sp = rt && M.routeSpawn(rt.id);
    const g = c.getContext('2d'), W = c.width, H = c.height;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    if (P) for (let s2 = 0; s2 < P.len; s2 += 8) { const p = M.samplePath(P, s2); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    else { x0 = sp.x - 210; x1 = sp.x + 210; z0 = sp.z - 105; z1 = sp.z + 105; }
    const pad = P ? 14 : 0, sc = Math.min((W - pad * 2) / (x1 - x0 || 1), (H - pad * 2) / (z1 - z0 || 1));
    const ox = (W - (x1 - x0) * sc) / 2, oz = (H - (z1 - z0) * sc) / 2;
    const X = (x) => ox + (x - x0) * sc, Z = (z) => oz + (z - z0) * sc;
    g.fillStyle = '#2b2f36'; g.fillRect(0, 0, W, H);
    // Boğaz
    const za = z0 - oz / sc - 10, zb = z1 + oz / sc + 10;
    g.fillStyle = '#123a4d'; g.beginPath();
    for (let z = za; z <= zb; z += 5) g[z === za ? 'moveTo' : 'lineTo'](X(M.shoreW(z)), Z(z));
    for (let z = zb; z >= za; z -= 5) g.lineTo(X(M.shoreE(z)), Z(z));
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.26)'; g.lineCap = 'round';
    for (const r of M.roads) { g.lineWidth = Math.max(1, r.w * sc * 0.8); g.beginPath(); r.pts.forEach((p, k) => g[k ? 'lineTo' : 'moveTo'](X(p[0]), Z(p[1]))); g.stroke(); }
    if (P) {
      g.strokeStyle = '#ffc531'; g.lineWidth = 3.5; g.lineJoin = 'round'; g.beginPath();
      for (let s2 = 0; s2 <= P.len; s2 += 6) { const p = M.samplePath(P, s2 % P.len); s2 === 0 ? g.moveTo(X(p.x), Z(p.z)) : g.lineTo(X(p.x), Z(p.z)); }
      g.closePath(); g.stroke();
    }
    const q = P ? M.samplePath(P, 0) : sp, h = P ? Math.atan2(q.dx, q.dz) : sp.heading;
    g.save(); g.translate(X(q.x), Z(q.z)); g.rotate(-h); g.fillStyle = '#ff2d3d'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 11); g.lineTo(6.5, -7); g.lineTo(0, -3); g.lineTo(-6.5, -7); g.closePath(); g.fill(); g.stroke(); g.restore();
    $('roadTag').textContent = P ? 'Yarış pisti' : rt.tag; $('roadName').textContent = P ? t.name : rt.name;
    $('trackInfo').textContent = P ? `Tur ${(P.len / 1000).toFixed(2).replace('.', ',')} km` : rt.desc;
  };
  const roadStep = (d) => {
    const lap = isLap(settings), ids = lap ? TRACKS.map((x) => x[0]) : M.ROUTES.map((r) => r.id), key = lap ? 'track' : 'route';
    settings[key] = ids[(Math.max(0, ids.indexOf(settings[key])) + d + ids.length) % ids.length];
    drawRoad(); if (lap && cb.track) cb.track(settings.track); cb.change();
  };
  $('prevRoad').onclick = () => roadStep(-1); $('nextRoad').onclick = () => roadStep(1);
  const trackVis = () => { $('trackBox').classList.toggle('hidden', settings.mode === 'career'); drawRoad(); };
  trackVis();
  seg($('segTime'), TIMES, 'time', cb.time);
  seg($('segWeather'), WEATHERS, 'weather', cb.weather);
  seg($('segQuality'), QUALITIES, 'quality', cb.quality);
  updToggle();
  $('prevCar').onclick = () => cb.car(-1);
  $('nextCar').onclick = () => cb.car(1);
  $('goBtn').onclick = () => { document.body.classList.remove('showModes'); cb.go(); };
}

export function showCar(def, paintIdx, onPaint, tune) {
  $('carTag').textContent = def.tag;
  $('carName').textContent = def.name;
  $('carDesc').textContent = def.desc;
  const st = def.stats, t = tune || { motor: 0, tire: 0, turbo: 0 };
  const bars = [
    ['Hız', st.maxSpeed / 84, st.maxSpeed * (1 + 0.04 * t.motor) / 84],
    ['İvme', st.accel / 14, st.accel * (1 + 0.08 * t.motor) / 14],
    ['Yol tutuş', st.grip / 12, st.grip * (1 + 0.07 * t.tire) / 12],
    ['Drift', st.drift, st.drift],
  ];
  $('stats').innerHTML = bars.map(([n, v, v2]) => `<div class="stat"><small>${n}</small><div class="b" style="display:flex"><i style="width:${Math.round(clamp(v, 0.05, 1) * 100)}%"></i><i style="width:${Math.round(clamp(v2 - v, 0, 1) * 100)}%;background:#ffc531"></i></div></div>`).join('');
  const p = $('paints'); p.innerHTML = '';
  def.paints.forEach((hex, i) => {
    const b = document.createElement('button');
    b.style.background = hex; if (i === paintIdx) b.className = 'sel';
    b.onclick = () => { [...p.children].forEach((c) => c.classList.remove('sel')); b.classList.add('sel'); onPaint(i); };
    p.appendChild(b);
  });
}

export function showRecords(rec, extra = '') {
  $('records').innerHTML = `
    <h4 style="margin:0;font-size:10px;letter-spacing:.24em;color:#a6abb8">REKORLAR</h4>
    <div class="row">Yarış en iyi <b>${fmtTime(rec.race)}</b></div>
    <div class="row">Zamana karşı <b>${fmtTime(rec.time)}</b></div>
    ${rec.race_y != null || rec.time_y != null ? `<div class="row">Yarımada yarış · tur <b>${fmtTime(rec.race_y)} · ${fmtTime(rec.time_y)}</b></div>` : ''}
    ${rec.race_k != null || rec.time_k != null ? `<div class="row">İki Köprü yarış · tur <b>${fmtTime(rec.race_k)} · ${fmtTime(rec.time_k)}</b></div>` : ''}
    ${rec.race_a != null || rec.time_a != null ? `<div class="row">Anadolu yarış · tur <b>${fmtTime(rec.race_a)} · ${fmtTime(rec.time_a)}</b></div>` : ''}
    <div class="row">Bakiye <b style="color:#ffc531">₺${(rec.money || 0).toLocaleString('tr-TR')}</b></div>
    <div class="row">Taksi yolcusu <b>${rec.rides || 0}</b></div>
    <div class="row">Nazar boncuğu <b>${(rec.nazar || []).length}/34</b></div>
    <div class="row">Hız radarı <b>${Object.keys(rec.radar || {}).length}/9</b></div>
    <div class="row">Polisten kaçış <b>${rec.escapes || 0}</b></div>
    <div class="row">Kariyer <b>${Object.keys(rec.career || {}).length}/15</b></div>
    <button class="obtn lbBtn" id="lbBtn">🏆 Skor tablosu</button>
    ${extra}
    <button class="obtn smallOnly" id="recClose">Kapat</button>
    <div class="keys" style="margin-top:6px">
      <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / oklar sür · <kbd>Boşluk</kbd> el freni<br>
      <kbd>Shift</kbd> nitro · <kbd>C</kbd> kamera · <kbd>H</kbd> korna<br>
      <kbd>R</kbd> yola dön · <kbd>P</kbd> mola · <kbd>M</kbd> ses
    </div>`;
}

// ---------------- HIZ GÖSTERGESİ ----------------
export class Speedo {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.last = ''; }
  draw(kmh, rpm, gear, nitro, nitroOn, maxKmh) {
    const key = `${Math.round(kmh)}|${Math.round(rpm / 50)}|${gear}|${Math.round(nitro * 50)}|${nitroOn}`;
    if (key === this.last) return; this.last = key;
    const g = this.g, W = this.c.width, H = this.c.height, cx = W / 2, cy = H / 2, R = W * 0.42;
    g.clearRect(0, 0, W, H);
    // arka plan
    g.fillStyle = 'rgba(10,12,18,0.55)'; g.beginPath(); g.arc(cx, cy, R + 14, 0, Math.PI * 2); g.fill();
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
    // devir yayı
    g.lineWidth = 16; g.lineCap = 'butt';
    g.strokeStyle = 'rgba(255,255,255,0.08)'; g.beginPath(); g.arc(cx, cy, R, a0, a1); g.stroke();
    const r = clamp(rpm / 8000, 0, 1);
    const grd = g.createLinearGradient(0, H, W, 0);
    grd.addColorStop(0, '#22d3ee'); grd.addColorStop(0.7, '#ffffff'); grd.addColorStop(1, '#ff2b38');
    g.strokeStyle = grd; g.beginPath(); g.arc(cx, cy, R, a0, a0 + (a1 - a0) * r); g.stroke();
    // kırmızı bölge
    g.strokeStyle = 'rgba(255,43,56,0.6)'; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, R + 12, a0 + (a1 - a0) * 0.85, a1); g.stroke();
    // çentikler
    g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 3;
    for (let i = 0; i <= 8; i++) {
      const a = a0 + (a1 - a0) * (i / 8);
      g.beginPath(); g.moveTo(cx + Math.cos(a) * (R - 14), cy + Math.sin(a) * (R - 14)); g.lineTo(cx + Math.cos(a) * (R - 26), cy + Math.sin(a) * (R - 26)); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = `600 ${W * 0.045}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(i), cx + Math.cos(a) * (R - 44), cy + Math.sin(a) * (R - 44));
    }
    // hız
    g.fillStyle = '#fff'; g.font = `italic 900 ${W * 0.24}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(Math.round(kmh)), cx, cy - W * 0.02);
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = `700 ${W * 0.05}px system-ui`;
    g.fillText('KM/S', cx, cy + W * 0.12);
    // vites
    g.fillStyle = gear === -1 ? '#ff2b38' : '#ffc531'; g.font = `italic 900 ${W * 0.1}px system-ui`;
    g.fillText(gear === -1 ? 'R' : kmh < 1 ? 'N' : String(gear), cx, cy + W * 0.25);
    // nitro
    const nw = W * 0.44, nx = cx - nw / 2, ny = cy + W * 0.34;
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(nx, ny, nw, W * 0.03);
    g.fillStyle = nitroOn ? '#9fd8ff' : '#3b82f6'; g.fillRect(nx, ny, nw * nitro, W * 0.03);
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = `700 ${W * 0.035}px system-ui`; g.fillText('NİTRO', cx, ny + W * 0.065);
    void maxKmh;
  }
}

// ---------------- MİNİ HARİTA ----------------
export class Minimap {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d');
    const S = M.W * 2, k = 0.75; this.k = k; // 0,75 px = 1 m: büyük haritada telefon belleğini korur
    const off = document.createElement('canvas'); off.width = off.height = S * k;
    const g = off.getContext('2d');
    g.scale(k, k); g.fillStyle = '#1b2a35'; g.fillRect(0, 0, S, S);
    // kara
    g.fillStyle = '#2b2f36';
    for (const side of [-1, 1]) {
      g.beginPath();
      const f = side < 0 ? M.shoreW : M.shoreE;
      g.moveTo(side < 0 ? 0 : S, 0);
      for (let z = -M.W; z <= M.W; z += 4) g.lineTo(f(z) + M.W, z + M.W);
      g.lineTo(side < 0 ? 0 : S, S); g.closePath(); g.fill();
    }
    // binalar
    g.fillStyle = '#3a3f48';
    for (const b of M.buildings) {
      g.save(); g.translate(b.x + M.W, b.z + M.W); g.rotate(-b.ang); g.fillRect(-b.w / 2, -b.d / 2, b.w, b.d); g.restore();
    }
    // yollar
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const r of M.roads) {
      g.strokeStyle = r.kind === 'sahil' || r.kind === 'bridge' || r.kind === 'avenue' ? '#d9d4c7' : '#9aa0a8';
      g.lineWidth = r.w * 0.9;
      g.beginPath(); r.pts.forEach((p, i) => (i ? g.lineTo(p[0] + M.W, p[1] + M.W) : g.moveTo(p[0] + M.W, p[1] + M.W))); g.stroke();
    }
    // simge yapılar
    const L = M.landmarks;
    g.fillStyle = '#ffc531';
    for (const k2 of ['mosqueEU', 'mosqueAS', 'tower', 'kizKulesi', 'ortakoy', 'tvTower', 'stadium']) if (L[k2]) { g.beginPath(); g.arc(L[k2].x + M.W, L[k2].z + M.W, 9, 0, Math.PI * 2); g.fill(); }
    this.off = off;
  }
  draw(px, pz, h, markers, zoom = 0.85) {
    const g = this.g, W = this.c.width, cx = W / 2;
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath(); g.arc(cx, cx, cx - 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#1b2a35'; g.fillRect(0, 0, W, W);
    g.translate(cx, cx);
    g.rotate(h + Math.PI);
    const z = zoom * (W / 190);
    g.scale(z, z);
    g.drawImage(this.off, -(px + M.W), -(pz + M.W), M.W * 2, M.W * 2);
    for (const m of markers) {
      g.fillStyle = m.color;
      g.beginPath(); g.arc(m.x - px, m.z - pz, (m.r || 4) / z * 2.2, 0, Math.PI * 2); g.fill();
      if (m.ring) { g.strokeStyle = m.color; g.lineWidth = 2 / z * 2; g.beginPath(); g.arc(m.x - px, m.z - pz, (m.r || 4) / z * 4, 0, Math.PI * 2); g.stroke(); }
    }
    g.restore();
    // oyuncu oku
    g.fillStyle = '#fff'; g.strokeStyle = '#e30a17'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(cx, cx - 13); g.lineTo(cx + 9, cx + 10); g.lineTo(cx, cx + 5); g.lineTo(cx - 9, cx + 10); g.closePath(); g.fill(); g.stroke();
    // kenar ve yön harfi
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cx, cx - 2, 0, Math.PI * 2); g.stroke();
    // kenar dışı hedef oku
    for (const m of markers) {
      if (!m.edge) continue;
      const dx = m.x - px, dz = m.z - pz;
      const d = Math.hypot(dx, dz) * z * 1;
      if (d < cx - 16) continue;
      const a = Math.atan2(dz, dx) + h + Math.PI;
      const ex = cx + Math.cos(a) * (cx - 14), ey = cx + Math.sin(a) * (cx - 14);
      g.fillStyle = m.color; g.beginPath(); g.arc(ex, ey, 8, 0, Math.PI * 2); g.fill();
    }
  }
}

export function flash(text, sub = '', ms = 1200) {
  const m = $('msg'), s = $('sub');
  m.textContent = text; s.textContent = sub;
  m.classList.add('show');
  clearTimeout(flash.t);
  if (ms > 0) flash.t = setTimeout(() => { m.classList.remove('show'); s.textContent = ''; }, ms);
}
// Rozet açılınca üstte beliren kart; art arda açılanlar sıraya girer
const bq = []; let bOn = false;
export function badge(b, n, of) {
  bq.push([b, n, of]); if (bOn) return; bOn = true;
  const el = $('bdPop'), next = () => { if (!$('results').classList.contains('hidden')) { setTimeout(next, 500); return; } const q = bq.shift(); if (!q) { bOn = false; return; } el.innerHTML = `<b>${q[0].ic}</b><div><small>${q[0].top || `ROZET · ${q[1]}/${q[2]}`}</small><strong>${q[0].name}</strong><span>${q[0].desc}${q[0].pay ? ` · +₺${q[0].pay}` : ''}</span></div>`; el.classList.add('show'); setTimeout(() => { el.classList.remove('show'); setTimeout(next, 450); }, 3000); };
  next();
}
export function toast(text, ms = 1600) {
  const t = $('toast'); t.textContent = text; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms);
}

// Start ışıkları: 1-3 kırmızı yanar, 4 yeşil, 0 kapalı
export function lights(n) { const el = $('lights'); if (!el) return; el.classList.toggle('on', n > 0); document.body.classList.toggle('lit', n > 0); [...el.children].forEach((c, i) => (c.className = n === 4 ? 'g' : i < n ? 'r' : '')); clearTimeout(lights.t); if (n === 4) lights.t = setTimeout(() => { el.classList.remove('on'); document.body.classList.remove('lit'); }, 900); }
// Birincilikte konfeti (2B tuval, 3 saniye)
export function confetti() {
  const c = $('confetti'); if (!c || matchMedia('(prefers-reduced-motion: reduce)').matches) return; const g = c.getContext('2d'), W = (c.width = innerWidth), H = (c.height = innerHeight), C = ['#e30a17', '#ffc531', '#22d3ee', '#ffffff', '#22c55e'], P = Array.from({ length: 130 }, (_, i) => ({ x: Math.random() * W, y: -20 - Math.random() * H * 0.6, vx: (Math.random() - 0.5) * 60, vy: 130 + Math.random() * 190, r: Math.random() * 6, w: (Math.random() - 0.5) * 9, s: 5 + Math.random() * 6, c: C[i % 5] }));
  let t0 = performance.now(), last = t0; c.style.display = 'block'; const f = (t) => { const dt = Math.min(0.05, (t - last) / 1000); last = t; g.clearRect(0, 0, W, H); for (const p of P) { p.x += (p.vx + Math.sin(t / 300 + p.r) * 30) * dt; p.y += p.vy * dt; p.r += p.w * dt; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2 * Math.abs(Math.cos(p.r * 1.7)) + 1); g.restore(); } if (t - t0 < 3600) requestAnimationFrame(f); else c.style.display = 'none'; }; requestAnimationFrame(f);
}
