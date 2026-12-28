// Haftalık görevler: ISO haftasına göre tohumlanan, sunucusuz görev listesi. Her hafta herkes aynı 5 görevi görür.
import { mulberry32 } from './util.js';

const POOL = [
  { id: 'dist', key: 'dist', text: (n) => `${n} km sür`, targets: [8, 12, 20], reward: 200 },
  { id: 'drift', key: 'drift', text: (n) => `Toplam ${n} saniye drift yap`, targets: [40, 70, 120], reward: 220 },
  { id: 'rides', key: 'rides', text: (n) => `${n} taksi yolcusu taşı`, targets: [3, 5, 8], reward: 250 },
  { id: 'jump', key: 'jump30', text: (n) => `Rampadan ${n} kez 30 m'den uzun uç`, targets: [2, 4, 6], reward: 260 },
  { id: 'escape', key: 'escape', text: (n) => `Polisten ${n} kez kaç`, targets: [1, 2, 3], reward: 300 },
  { id: 'radar', key: 'radar150', text: (n) => `${n} radardan 150 km/s üstünde geç`, targets: [2, 4, 6], reward: 220 },
  { id: 'clean', key: 'clean', text: (n) => `Hiç çarpmadan ${n} km sür`, targets: [2, 3, 5], reward: 280, best: true },
  { id: 'race', key: 'raceWin', text: (n) => `${n} yarış kazan`, targets: [1, 2, 3], reward: 300 },
  { id: 'time', key: 'timeRun', text: (n) => `Zamana karşıda ${n} tur tamamla`, targets: [2, 3, 5], reward: 200 },
  { id: 'nazar', key: 'nazar', text: (n) => `${n} nazar boncuğu topla`, targets: [2, 3, 5], reward: 200 },
  { id: 'fuel', key: 'refuel', text: (n) => `Benzin istasyonunda ${n} kez depo doldur`, targets: [1, 2, 3], reward: 150 },
  { id: 'smash', key: 'smash', text: (n) => `${n} koni ya da manav kasası devir`, targets: [20, 35, 50], reward: 180 },
  { id: 'streets', key: 'streets', text: (n) => `${n} sokak rekoru koşusu tamamla`, targets: [3, 5, 8], reward: 200 },
  { id: 'night', key: 'nightDist', text: (n) => `Gece ${n} km sür`, targets: [3, 5, 8], reward: 220 },
  // from: havuza giriş haftası (yıl*100+hafta). Süren haftanın görev seçimini bozmamak için yeni görevler sonraki haftadan başlar.
  { id: 'yarimada', key: 'yarimada', text: (n) => `Tarihi Yarımada pistinde ${n} yarış ya da tur bitir`, targets: [2, 3, 5], reward: 260, from: 202701 },
];
export function isoWeek(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return { year: t.getUTCFullYear(), week: Math.ceil(((t - y0) / 86400000 + 1) / 7) };
}
export function createWeekly(records, save, onDone) {
  const W = {};
  const wk = isoWeek(), tag = `${wk.year}-H${wk.week}`;
  if (!records.weekly || records.weekly.tag !== tag) records.weekly = { tag, prog: {}, done: {}, chest: false };
  const rnd = mulberry32(wk.year * 100 + wk.week);
  const pool = POOL.filter((m) => !m.from || wk.year * 100 + wk.week >= m.from);
  W.list = [];
  while (W.list.length < 5 && pool.length) {
    const m = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
    W.list.push({ ...m, target: m.targets[Math.floor(rnd() * m.targets.length)] });
  }
  W.tag = tag;
  const R = records.weekly;
  // Sayaç ekle (best: o anki değer en iyi ise yaz)
  W.add = (key, amount = 1, best = false) => {
    let changed = false;
    for (const m of W.list) {
      if (m.key !== key || R.done[m.id]) continue;
      const cur = R.prog[m.id] || 0;
      const nv = best || m.best ? Math.max(cur, amount) : cur + amount;
      if (nv === cur) continue;
      R.prog[m.id] = nv; changed = true;
      if (nv >= m.target) { R.done[m.id] = true; onDone(m, m.reward); }
    }
    if (changed) {
      if (!R.chest && W.list.every((m) => R.done[m.id])) { R.chest = true; onDone({ text: () => 'Haftanın tüm görevleri' }, 1000, true); }
      W.dirty = true;
    }
  };
  W.html = () => {
    const rows = W.list.map((m) => {
      const p = Math.min(m.target, R.prog[m.id] || 0), ok = R.done[m.id];
      const shown = Number.isInteger(m.target) && m.target < 50 ? (m.key === 'dist' || m.key === 'clean' || m.key === 'nightDist' ? p.toFixed(1) : Math.floor(p)) : Math.floor(p);
      return `<div class="wk ${ok ? 'ok' : ''}"><span>${ok ? '✅ ' : ''}${m.text(m.target)}</span><i><b style="width:${Math.round((p / m.target) * 100)}%"></b></i><small>${shown}/${m.target} · ₺${m.reward}</small></div>`;
    }).join('');
    return `<h4 style="margin:10px 0 4px;font-size:10px;letter-spacing:.24em;color:#a6abb8">HAFTALIK GÖREVLER · ${tag}</h4>${rows}<div class="wk chest ${R.chest ? 'ok' : ''}"><span>🎁 Hepsini bitir: ₺1000</span></div>`;
  };
  return W;
}
