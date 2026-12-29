// Sürücü seviyesi: her modda kazanılan TP (tecrübe puanı), seviye atlama ödülleri. THREE ve DOM yok, Node'da test edilir.
export const MAX_LEVEL = 50;
export const need = (l) => 150 + 50 * l; // l → l+1 için gereken TP
export const RANKS = [[1, 'Acemi'], [5, 'Mahalle Yarışçısı'], [10, 'Semt Yıldızı'], [16, 'Şehir Ustası'], [24, 'Boğaz Kurdu'], [34, 'İstanbul Efsanesi'], [50, 'Boğazın Hâkimi']];
export const rankOf = (l) => RANKS.filter((r) => r[0] <= l).pop()[1];
// Kilitli araçlar kariyer dışında sürücü seviyesiyle de açılır
export const CAR_LEVEL = { ev: 8, dolmus: 12, v12: 18 };
export const WRAP_LEVEL = { 3: 'serit', 6: 'yan', 10: 'dama', 14: 'dalga', 20: 'kamuflaj', 26: 'gecis', 30: 'cini' };
export function levelInfo(xp) {
  let l = 1, x = Math.max(0, Math.floor(xp || 0)); while (l < MAX_LEVEL && x >= need(l)) { x -= need(l); l++; }
  const n = l >= MAX_LEVEL ? 1 : need(l); return { level: l, into: l >= MAX_LEVEL ? 1 : x, need: n, frac: l >= MAX_LEVEL ? 1 : x / n, rank: rankOf(l) };
}
export const levelPay = (l) => 100 + 20 * l;
// Olay → TP. Miktar sayaçtan gelen değerle çarpılır.
const EVENTS = { near: [5, 'Kıl payı geçiş'], launch: [15, 'Mükemmel kalkış'], packs: [20, 'Teslimat'], rides: [30, 'Yolcu'], escape: [80, 'Polisten kaçış'], dist: [4, 'Yol'], ferry: [15, 'Vapur'], streets: [15, 'Sokak rekoru'], drift: [2, 'Drift'], jump30: [10, 'Uçuş'] };

export function createDriver(records, onLevel) {
  if (records.xp == null) { // eski oyuncu sıfırdan başlamasın: önceki ilerlemesi TP'ye çevrilir
    const s = records.stat || {}; records.xp = Math.round(Object.keys(records.career || {}).length * 150 + Object.keys(records.badges || {}).length * 60 + Math.min(1500, (s.dist || 0) * 4) + (records.rides || 0) * 15);
  }
  const D = {
    log: {}, start: records.xp,
    info: () => levelInfo(records.xp),
    begin() { D.log = {}; D.start = records.xp; },
    add(n, why) {
      if (!(n > 0)) return; const a = levelInfo(records.xp).level; records.xp += n; D.log[why] = (D.log[why] || 0) + n; const b = levelInfo(records.xp).level;
      for (let l = a + 1; l <= b; l++) {
        const got = [`₺${levelPay(l)}`]; records.money += levelPay(l); const w = WRAP_LEVEL[l]; records.wraps ||= [];
        const gift = w && !records.wraps.includes(w) ? w : null; if (gift) records.wraps.push(gift);
        onLevel(l, got, gift, Object.keys(CAR_LEVEL).filter((c) => CAR_LEVEL[c] === l));
      }
    },
    event(key, v = 1) { const e = EVENTS[key]; if (e) D.add(e[0] * v, e[1]); },
    gained: () => Math.round(records.xp - D.start),
  };
  return D;
}
export const raceXp = (pos, n) => Math.max(25, Math.round(140 * (1 - (pos - 1) / Math.max(1, n))));
