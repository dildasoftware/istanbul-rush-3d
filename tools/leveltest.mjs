// Seviye sistemi kuralları (tarayıcısız)
import * as LV from '../src/levels.js';
import { levelInfo, need, createDriver, MAX_LEVEL, raceXp } from '../src/driver.js';
import { CLUBS, renderCareer } from '../src/career.js';
import { CAR_DEFS } from '../src/carmodel.js';
let bad = 0; const ok = (n, c, v = '') => { console.log((c ? 'OK   ' : 'HATA ') + n + ' ' + v); if (!c) bad++; };
ok('30 bölüm, sıra numarası doğru', LV.STAGES.length === 30 && LV.STAGES.every((s, i) => s.n === i + 1 && LV.LAP[s.track] && LV.KINDS[s.kind]));
ok('7 pistin hepsi ve 6 yarış türü kullanılıyor', new Set(LV.STAGES.map((s) => s.track)).size === 7 && new Set(LV.STAGES.map((s) => s.kind)).size === 6);
{ const r = {}, f = LV.settle(r, LV.STAGES[0], 0); ok('Kaybedince ödül yok', f.pay === 0 && LV.nextStage(r).n === 1); const a = LV.settle(r, LV.STAGES[0], 1), b = LV.settle(r, LV.STAGES[0], 3), c = LV.settle(r, LV.STAGES[0], 1);
  ok('Sıradaki bölüm önerilir, yıldız azalmaz', LV.nextStage(r).n === 2 && LV.stars(r, 1) === 3 && a.next.n === 2 && !b.next && a.pay > b.pay && b.pay > c.pay && c.pay > 0, [a.pay, b.pay, c.pay].join('/')); }
// Yeni oyuncuda hiçbir bölüm, kulüp ya da araç kilitli olmamalı
{ const mk = () => { const P = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] }; const x = { classList: { add() {} } }; return { P, el: { querySelector: (q) => (q === '.panel' ? P : x), querySelectorAll: () => [] } }; };
  const c = mk(); renderCareer(c.el, {}, 76, () => {}); ok('Kariyerde bütün kulüpler açık', (c.P.innerHTML.match(/class="crEv /g) || []).length === CLUBS.reduce((a, q) => a + q.events.length, 0) && !/disabled|🔒/.test(c.P.innerHTML));
  const l = mk(); l.P.querySelector = (q) => (q === '.lvList' ? null : { set onclick(v) {} }); try { LV.renderStages(l.el, {}, levelInfo(0), 76, () => {}); } catch (e) { /* kaydırma için gerçek sayfa gerekir */ } ok('30 bölümün hepsi açık', (l.P.innerHTML.match(/data-n=/g) || []).length === 30 && !/disabled|🔒/.test(l.P.innerHTML));
  ok('Bütün araçlar açık', CAR_DEFS.every((d) => d.unlock === undefined)); }
{ const r = {}; for (let i = 0; i < 9; i++) LV.settle(r, LV.STAGES[3], 0); ok('Üst üste kaybedince kolaylaşır, sınırı var', LV.ease(r, 4) === 0.06); LV.settle(r, LV.STAGES[3], 1); ok('Geçince kolaylık sıfırlanır', LV.ease(r, 4) === 0); }
for (const s of LV.STAGES.filter((q) => q.kind === 'time')) { const g = LV.timeGoals(s, 76), base = LV.LAP[s.track] * s.laps; ok(`Süre hedefi bölüm ${s.n}`, g[0] > g[1] && g[1] > g[2] && g[2] > base && LV.starsFor(s, { t: g[2] }, 76) === 3 && LV.starsFor(s, { t: g[0] + 1 }, 76) === 0, g.join('/')); }
{ const d = LV.STAGES[5], e = LV.STAGES[3], q = LV.STAGES[0]; ok('Yıldız kuralları', LV.starsFor(d, { pos: 1, gap: 6 }) === 3 && LV.starsFor(d, { pos: 1, gap: 1 }) === 1 && LV.starsFor(d, { pos: 2, gap: 0 }) === 0 && LV.starsFor(e, { pos: 2 }) === 2 && LV.starsFor(q, { pos: 4 }) === 0 && LV.starsFor(q, { pos: 1 }) === 3); }
{ const rec = { money: 0 }, ups = []; const D = createDriver(rec, (l, g, w) => ups.push([l, w])); D.begin(); D.add(need(1) + need(2) + 1, 'x'); ok('Tek seferde iki seviye, ödül ve hediye', D.info().level === 3 && ups.length === 2 && rec.money > 0 && rec.wraps.includes('serit'), JSON.stringify(ups)); D.add(1e9, 'y'); ok('En yüksek seviye 50', D.info().level === MAX_LEVEL && D.info().frac === 1 && levelInfo(NaN).level === 1); }
{ const rec = { career: { k1: 1, k2: 1 }, badges: { a: 1 }, stat: { dist: 100 } }; createDriver(rec, () => {}); ok('Eski oyuncunun ilerlemesi seviyeye çevrilir', rec.xp === 760, rec.xp); }
ok('Yarış TP sırası', raceXp(1, 6) > raceXp(2, 6) && raceXp(6, 6) >= 25);
process.exit(bad ? 1 : 0);
