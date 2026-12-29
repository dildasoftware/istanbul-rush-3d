// Rozetler: oyundaki olaylardan beslenen kalıcı başarımlar. İlerleme records.stat içinde, açılanlar records.badges içinde tutulur.
const n0 = (v) => Math.floor(v).toLocaleString('tr-TR');
export const BADGES = [
  // [kimlik, simge, ad, açıklama, sayaç, hedef, ödül, birim]
  ['Sürüş', [
    ['yol1', '🛣️', 'İlk Kilometreler', '10 km sür', 'dist', 10, 100, 'km'], ['yol2', '🧭', 'Şehrin Sürücüsü', '100 km sür', 'dist', 100, 500, 'km'], ['yol3', '🌍', 'İstanbul Kazan Ben Kepçe', '500 km sür', 'dist', 500, 2000, 'km'],
    ['temiz', '✨', 'Çiziksiz', 'Hiç çarpmadan 5 km sür', 'clean', 5, 400, 'km'], ['gece', '🌙', 'Gece Kuşu', 'Gece 25 km sür', 'nightDist', 25, 400, 'km'], ['yagmur', '🌧️', 'Islak Zemin Ustası', 'Yağmurda 10 km sür', 'wetDist', 10, 400, 'km'],
    ['hiz200', '⚡', '200 Kulübü', '200 km/s hıza ulaş', 'topKmh', 200, 200, 'km/s'], ['hiz260', '🚀', 'Ses Duvarı', '260 km/s hıza ulaş', 'topKmh', 260, 600, 'km/s']]],
  ['Ustalık', [
    ['drift1', '💨', 'Yan Yan', 'Toplam 1 dakika drift yap', 'drift', 60, 200, 'sn'], ['drift2', '🌀', 'Drift Kralı', 'Toplam 15 dakika drift yap', 'drift', 900, 1500, 'sn'],
    ['kil', '🎯', 'Kıl Payı', '50 aracın yanından sıyrılarak geç', 'near', 50, 400], ['makas', '✂️', 'Makas Atma Demiyorum', 'Arka arkaya 6 kıl payı geçiş', 'nearCombo', 6, 500],
    ['ucus', '🛫', 'Uçan Araba', "Rampadan 30 m'den uzun 10 kez uç", 'jump30', 10, 500], ['teker', '🏍️', 'Tek Teker', 'Motorda 3 saniye tek teker git', 'wheelie', 3, 300, 'sn'], ['kalkis', '🟢', 'Roket Kalkış', '5 mükemmel kalkış yap', 'launch', 5, 300]]],
  ['Yarış ve görev', [
    ['yaris1', '🏁', 'İlk Zafer', 'Bir yarış kazan', 'raceWin', 1, 200], ['yaris2', '🏆', 'Şampiyon', '25 yarış kazan', 'raceWin', 25, 2000], ['pistler', '🗺️', 'Yedi Tepe Yedi Pist', '7 pistin hepsini bitir', 'tracks', 7, 1500],
    ['paket', '📦', 'Paket Servis', '50 paket teslim et', 'packs', 50, 800], ['sicak', '🍲', 'Sıcacık Geldi', 'Arka arkaya 5 paketi hasarsız ve zamanında ver', 'flawless', 5, 600], ['kupa', '🏅', 'Lastik Yakan', 'Drift yarışmasında birinci ol', 'cupWin', 1, 700],
    ['taksi', '🚕', 'Abi Müsait Misin', '25 yolcu taşı', 'rides', 25, 600], ['kacis', '🚨', 'Yakalanmaz', 'Polisten 10 kez kaç', 'escape', 10, 800], ['radar', '📸', 'Flaş Patladı', "9 radardan 150 km/s üstünde geç", 'radar150', 9, 500]]],
  ['Keşif', [
    ['semt', '📍', 'Semt Gezgini', '25 semte uğra', 'zones', 25, 1000], ['kopru', '🌉', 'Üç Köprü', 'Üç Boğaz köprüsünden de geç', 'bridges', 3, 300], ['nazar', '🧿', 'Nazar Değmesin', '34 nazar boncuğunu topla', 'nazarAll', 34, 2500],
    ['vapur', '⛴️', 'İki Yaka Arası', 'Arabalı vapurla 5 kez karşıya geç', 'ferry', 5, 500], ['garaj', '🔑', 'Koleksiyoncu', '11 aracın hepsiyle sür', 'cars', 11, 800], ['mevsim', '🌦️', 'Dört Mevsim', '7 hava durumunun hepsinde sür', 'skies', 7, 500], ['kasa', '🍊', 'Pardon Usta', '100 koni ya da kasa devir', 'smash', 100, 300]]],
];
const FLAT = BADGES.flatMap(([, l]) => l).map(([id, ic, name, desc, key, goal, pay, unit]) => ({ id, ic, name, desc, key, goal, pay, unit: unit || '' }));

export function createBadges(records, save, onUnlock) {
  const S = records.stat || (records.stat = {}), D = records.badges || (records.badges = {}), sets = records.sets || (records.sets = {});
  // eski kayıtlardan devam et: daha önce yapılanlar boşa gitmesin
  const seed = (k, v) => { if (v > (S[k] || 0)) S[k] = v; };
  const count = () => Object.keys(D).length;
  const check = (key) => { for (const b of FLAT) if (b.key === key && !D[b.id] && (S[key] || 0) >= b.goal) { D[b.id] = Date.now(); onUnlock(b, count(), FLAT.length); } };
  const B = {
    total: FLAT.length, count,
    add(key, v = 1) { if (key === 'clean') return B.max(key, v); S[key] = (S[key] || 0) + v; check(key); },
    max(key, v) { if (v > (S[key] || 0)) { S[key] = v; check(key); } },
    mark(key, id) { const a = sets[key] || (sets[key] = []); if (!a.includes(id)) { a.push(id); S[key] = a.length; check(key); save(); } },
    init() { seed('rides', records.rides || 0); seed('escape', records.escapes || 0); seed('nazarAll', (records.nazar || []).length); for (const k of new Set(FLAT.map((b) => b.key))) check(k); },
    // önümüzdeki en yakın üç rozet: menüde gösterilir
    next(n = 3) { return FLAT.filter((b) => !D[b.id]).map((b) => ({ ...b, p: Math.min(1, (S[b.key] || 0) / b.goal) })).sort((a, b) => b.p - a.p).slice(0, n); },
    button() { return `<button class="obtn lbBtn" id="bdBtn">🎖️ Rozetler ${count()}/${FLAT.length}</button>`; },
    render(el) {
      const box = el.querySelector('.panel');
      box.innerHTML = `<h2 class="title">Rozetler <small style="font-size:15px;color:#ffc531">${count()}/${FLAT.length}</small></h2>` + BADGES.map(([g, l]) => `<h4 class="bdH">${g}</h4><div class="bdG">${l.map(([id, ic, name, desc, key, goal, pay, unit]) => {
        const v = Math.min(goal, S[key] || 0), ok = !!D[id], sh = unit === 'km' && v < 100 ? v.toFixed(1).replace('.', ',').replace(',0', '') : n0(v);
        return `<div class="bd ${ok ? 'ok' : ''}"><b class="bdI">${ic}</b><div><b>${name}</b><span>${desc}</span><i><u style="width:${Math.round(v / goal * 100)}%"></u></i><small>${ok ? '✓ Açıldı' : `${sh}/${n0(goal)} ${unit || ''}`} · ₺${n0(pay)}</small></div></div>`; }).join('')}</div>`).join('') + '<button class="obtn pri" id="bdClose">Tamam</button>';
      box.querySelector('#bdClose').onclick = () => el.classList.add('hidden');
    },
  };
  return B;
}
