// Skor tablosu: yerel en iyi 10 listesi (her pano için) ve isteğe bağlı çevrimiçi sunucu (server/ klasöründeki Cloudflare Worker).
import { CAR_DEFS } from './carmodel.js';

export const BOARDS = [
  { id: 'time', name: 'Boğaz: zamana karşı', unit: 'time', lower: true, min: 40, max: 600 },
  { id: 'race', name: 'Boğaz: yarış', unit: 'time', lower: true, min: 80, max: 1200 },
  { id: 'time_y', name: 'Yarımada: zamana karşı', unit: 'time', lower: true, min: 20, max: 600 },
  { id: 'race_y', name: 'Yarımada: yarış', unit: 'time', lower: true, min: 60, max: 1200 },
  { id: 'time_k', name: 'İki Köprü: zamana karşı', unit: 'time', lower: true, min: 20, max: 600 },
  { id: 'race_k', name: 'İki Köprü: yarış', unit: 'time', lower: true, min: 40, max: 1200 },
  { id: 'time_a', name: 'Anadolu: zamana karşı', unit: 'time', lower: true, min: 20, max: 600 },
  { id: 'race_a', name: 'Anadolu: yarış', unit: 'time', lower: true, min: 40, max: 1200 },
  { id: 'time_b', name: 'Büyük Boğaz: zamana karşı', unit: 'time', lower: true, min: 20, max: 600 },
  { id: 'race_b', name: 'Büyük Boğaz: yarış', unit: 'time', lower: true, min: 40, max: 1200 },
  { id: 'time_o', name: 'Belgrad Ormanı: zamana karşı', unit: 'time', lower: true, min: 20, max: 600 },
  { id: 'race_o', name: 'Belgrad Ormanı: yarış', unit: 'time', lower: true, min: 40, max: 1200 },
  { id: 'time_m', name: 'Marmara: zamana karşı', unit: 'time', lower: true, min: 20, max: 600 },
  { id: 'race_m', name: 'Marmara: yarış', unit: 'time', lower: true, min: 40, max: 1200 },
  { id: 'cup', name: 'Drift yarışması', unit: 'pts', lower: false, min: 1, max: 500000 },
  { id: 'courier', name: 'Kurye vardiyası (₺)', unit: 'pts', lower: false, min: 1, max: 100000 },
  { id: 'drift', name: 'Drift bölgesi', unit: 'pts', lower: false, min: 1, max: 200000 },
  { id: 'jump', name: 'Rampa uçuşu', unit: 'm', lower: false, min: 1, max: 200 },
  { id: 'escape', name: 'Polisten kaçış', unit: 'time', lower: false, min: 5, max: 3600 },
];
const fmtT = (s) => { const m = Math.floor(s / 60), r = s - m * 60; return `${m}:${r.toFixed(2).padStart(5, '0')}`; };
export const fmtVal = (b, v) => (b.unit === 'time' ? fmtT(v) : b.unit === 'm' ? `${Math.round(v)} m` : Math.round(v).toLocaleString('tr-TR'));
const carName = (id) => (CAR_DEFS.find((d) => d.id === id) || { name: id }).name;
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function createLeaderboard(records, settings, save) {
  if (!records.lb) records.lb = {};
  const L = {};
  // Skor kaydet: yerel listeye ekle (en iyi 10), sunucu varsa gönder. Yeni kişisel rekorsa true döner.
  L.submit = (boardId, value, carId) => {
    const b = BOARDS.find((q) => q.id === boardId);
    if (!b || !(value >= b.min && value <= b.max)) return false;
    const list = records.lb[boardId] || (records.lb[boardId] = []);
    const best = list.length ? list[0].v : null;
    list.push({ v: Math.round(value * 100) / 100, car: carId, d: Date.now() });
    list.sort((a, c) => (b.lower ? a.v - c.v : c.v - a.v));
    list.length = Math.min(list.length, 10);
    save();
    if (settings.lbUrl && /^https:\/\//.test(settings.lbUrl)) {
      fetch(settings.lbUrl.replace(/\/$/, '') + '/submit', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ board: boardId, value, car: carId, name: (settings.nick || 'Sürücü').slice(0, 16) }),
      }).catch(() => {});
    }
    return best == null || (b.lower ? value < best : value > best);
  };
  L.fetchTop = async (boardId) => {
    if (!settings.lbUrl || !/^https:\/\//.test(settings.lbUrl)) return null;
    try {
      const r = await fetch(settings.lbUrl.replace(/\/$/, '') + '/top?board=' + encodeURIComponent(boardId), { cache: 'no-store' });
      if (!r.ok) return null;
      const j = await r.json();
      return Array.isArray(j.scores) ? j.scores.slice(0, 20) : null;
    } catch (e) { return null; }
  };
  L.render = (el, active = 'time') => {
    const b = BOARDS.find((q) => q.id === active) || BOARDS[0];
    const list = records.lb[b.id] || [];
    const rows = list.length
      ? list.map((r, i) => `<tr><td>${i + 1}</td><td>${fmtVal(b, r.v)}</td><td>${esc(carName(r.car))}</td><td>${new Date(r.d).toLocaleDateString('tr-TR')}</td></tr>`).join('')
      : '<tr><td colspan="4" class="lbEmpty">Henüz skor yok. Bu modda bir tur at!</td></tr>';
    el.querySelector('.panel').innerHTML = `
      <h2 class="title">Skor tablosu</h2>
      <div class="lbTabs">${BOARDS.map((q) => `<button data-b="${q.id}" class="${q.id === b.id ? 'on' : ''}">${q.name}</button>`).join('')}</div>
      <div class="lbCols"><div><h4>SENİN EN İYİ 10</h4><table class="lbT"><thead><tr><th>#</th><th>Skor</th><th>Araç</th><th>Tarih</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div><h4>ÇEVRİMİÇİ</h4><div id="lbOnline" class="lbOn">${settings.lbUrl ? 'Yükleniyor…' : 'Çevrimiçi sunucu ayarlı değil. Kurulum: README → "Çevrimiçi skor tablosu".'}</div></div></div>
      <div class="lbNick"><label>Takma ad <input id="lbNick" maxlength="16" value="${esc(settings.nick || '')}" placeholder="Sürücü"></label>
      <label>Sunucu <input id="lbUrl" value="${esc(settings.lbUrl || '')}" placeholder="https://...workers.dev"></label></div>
      <button class="obtn" id="lbClose">Kapat</button>`;
    el.querySelectorAll('.lbTabs button').forEach((t) => (t.onclick = () => L.render(el, t.dataset.b)));
    el.querySelector('#lbClose').onclick = () => el.classList.add('hidden');
    el.querySelector('#lbNick').onchange = (e) => { settings.nick = e.target.value.trim().slice(0, 16); save(); };
    el.querySelector('#lbUrl').onchange = (e) => { const v = e.target.value.trim(); settings.lbUrl = /^https:\/\//.test(v) ? v : ''; save(); L.render(el, b.id); };
    if (settings.lbUrl) L.fetchTop(b.id).then((sc) => {
      const box = el.querySelector('#lbOnline'); if (!box) return;
      if (!sc) { box.textContent = 'Sunucuya ulaşılamadı.'; return; }
      box.innerHTML = sc.length ? `<table class="lbT"><tbody>${sc.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td>${fmtVal(b, +r.value)}</td><td>${esc(carName(r.car))}</td></tr>`).join('')}</tbody></table>` : 'Henüz çevrimiçi skor yok.';
    });
  };
  return L;
}
