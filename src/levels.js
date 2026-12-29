// Seviyeler: 5 lig, 30 bölüm. Bir bölümü en az bir yıldızla geçmek sonrakini açar. Kurallar burada, çizim ve sahne game.js'te.
import { fmtTime } from './ui.js';

// Oto-pilotun (Boğaz GT, nitrosuz) bir turu: süre hedefleri bundan türetilir (tools/autopilot.mjs ölçümü)
export const LAP = { bogaz: 69, yarimada: 34, kopru: 33, anadolu: 34, buyuk: 45, orman: 50, marmara: 50 };
export const TNAME = { bogaz: 'Boğaz Turu', kopru: 'İki Köprü', yarimada: 'Tarihi Yarımada', anadolu: 'Anadolu Yakası', buyuk: 'Büyük Boğaz Turu', orman: 'Belgrad Ormanı', marmara: 'Marmara Sahili' };
export const KINDS = { race: ['🏁', 'Yarış'], elim: ['💀', 'Eleme'], duel: ['⚔️', 'Düello'], time: ['⏱️', 'Süreye karşı'], drift: ['💨', 'Drift'], traffic: ['🚦', 'Trafikte yarış'] };
const S = (kind, track, laps, skill, o = {}) => ({ kind, track, laps, skill, ...o });
export const LEAGUES = [
  { name: 'Çaylak Ligi', color: '#38bdf8', stages: [
    S('race', 'anadolu', 2, 0.84, { title: 'İlk Start' }), S('time', 'kopru', 1, 0, { title: 'Köprüyü Geç' }), S('race', 'yarimada', 2, 0.86, { title: 'Surların İçi', time: 'sunset' }),
    S('elim', 'bogaz', 9, 0.86, { title: 'Sonuncu Gider' }), S('drift', 'anadolu', 1, 0.7, { title: 'Yan Yan' }), S('duel', 'kopru', 2, 0.9, { title: 'Düello: Moda Mehmet', boss: 'Moda Mehmet', time: 'sunset' })] },
  { name: 'Semt Ligi', color: '#22c55e', stages: [
    S('race', 'marmara', 2, 0.89, { title: 'Sahil Rüzgârı', weather: 'lodos' }), S('traffic', 'bogaz', 1, 0.88, { title: 'İş Çıkışı' }), S('time', 'yarimada', 2, 0, { title: 'Gece Mesaisi', time: 'night' }),
    S('race', 'orman', 2, 0.9, { title: 'Orman Yolu' }), S('elim', 'marmara', 9, 0.9, { title: 'Son Kalan', time: 'sunset' }), S('duel', 'anadolu', 3, 0.94, { title: 'Düello: Kuzguncuk Kaan', boss: 'Kuzguncuk Kaan', weather: 'rain' })] },
  { name: 'Şehir Ligi', color: '#ffc531', stages: [
    S('race', 'buyuk', 2, 0.92, { title: 'Üç Köprü' }), S('drift', 'yarimada', 1, 0.95, { title: 'Meydan Drifti', time: 'night' }), S('traffic', 'kopru', 3, 0.92, { title: 'Köprü Trafiği', time: 'sunset' }),
    S('time', 'orman', 1, 0, { title: 'Sis İçinde', weather: 'fog' }), S('elim', 'kopru', 9, 0.94, { title: 'Köprüde Eleme', time: 'night' }), S('duel', 'bogaz', 2, 0.97, { title: 'Düello: Kartal Selin', boss: 'Kartal Selin', time: 'night' })] },
  { name: 'Boğaz Ligi', color: '#ef4444', stages: [
    S('race', 'bogaz', 2, 0.96, { title: 'Yağmurda Boğaz', weather: 'rain' }), S('elim', 'orman', 9, 0.96, { title: 'Ormanda Eleme', time: 'sunset' }), S('time', 'buyuk', 1, 0, { title: 'Uçuş', time: 'day' }),
    S('traffic', 'marmara', 2, 0.96, { title: 'Sahil Yolu Kilit', time: 'night' }), S('drift', 'kopru', 1, 1.15, { title: 'Köprü Altı', weather: 'rain' }), S('duel', 'yarimada', 4, 1.0, { title: 'Düello: Sultan Ahmet', boss: 'Sultan Ahmet' })] },
  { name: 'Efsane Ligi', color: '#a78bfa', stages: [
    S('race', 'marmara', 3, 0.99, { title: 'Fırtına', weather: 'storm' }), S('time', 'bogaz', 1, 0, { title: 'Karlı Boğaz', weather: 'snow' }), S('elim', 'anadolu', 9, 0.99, { title: 'Acımasız', time: 'night' }),
    S('traffic', 'buyuk', 2, 1.0, { title: 'Makas', time: 'sunset' }), S('race', 'orman', 3, 1.02, { title: 'Gece Ormanı', time: 'night', weather: 'fog' }), S('duel', 'buyuk', 3, 1.05, { title: 'Final: Boğaz Kralı', boss: 'Boğaz Kralı', time: 'night', final: true })] },
];
export const STAGES = LEAGUES.flatMap((l, li) => l.stages.map((s, i) => Object.assign(s, { n: li * 6 + i + 1, league: li })));
export const ELIM_T = 20; // kaç saniyede bir sonuncu elenir

const GRIP = { rain: 1.12, storm: 1.17, snow: 1.3, fog: 1.03, lodos: 1.03 };
// Süre hedefleri: araç hızına ve havaya göre [1★, 2★, 3★]
export function timeGoals(st, maxSpeed) { const b = LAP[st.track] * st.laps * Math.pow(76 / maxSpeed, 0.7) * (GRIP[st.weather] || 1); return [1.32, 1.14, 1.03].map((k) => Math.round(b * k)); }
export function goalText(st, maxSpeed) {
  if (st.kind === 'time') return timeGoals(st, maxSpeed).map((t) => `${fmtTime(t).slice(0, -3)} altında bitir`);
  if (st.kind === 'duel') return ['Rakibini geç', '2 saniye farkla kazan', '5 saniye farkla kazan'];
  if (st.kind === 'elim') return ['Son 3’e kal', 'Son 2’ye kal', 'Tek kalan sen ol'];
  return ['İlk 3’e gir', 'İlk 2’ye gir', 'Birinci ol'];
}
// r: {pos, t, gap} → 0-3 yıldız
export function starsFor(st, r, maxSpeed) {
  if (st.kind === 'time') return timeGoals(st, maxSpeed).filter((g) => r.t <= g).length;
  if (st.kind === 'duel') return r.pos !== 1 ? 0 : r.gap >= 5 ? 3 : r.gap >= 2 ? 2 : 1;
  return Math.max(0, 4 - r.pos);
}
export const modeOf = (st) => st.kind === 'time' ? 'time' : st.kind === 'drift' ? 'drift' : 'race';
export const rivalsOf = (st, max) => st.kind === 'duel' ? 1 : st.kind === 'elim' ? 4 : max;
export const stars = (rec, n) => (rec.stages && rec.stages[n]) || 0;
export const totalStars = (rec) => Object.values(rec.stages || {}).reduce((a, b) => a + b, 0);
export const open = (rec, n) => n === 1 || stars(rec, n - 1) > 0;
export const nextStage = (rec) => STAGES.find((s) => open(rec, s.n) && !stars(rec, s.n)) || STAGES[STAGES.length - 1];
export const stagePay = (st, s, before) => (before ? 0 : 200 + st.n * 40) + Math.max(0, s - before) * (60 + st.n * 10) + (s && s <= before ? 60 : 0);
// Üst üste kaybedilen bölümde rakipler biraz yavaşlar (en çok %6)
export const ease = (rec, n) => Math.min(0.06, Math.max(0, ((rec.fails && rec.fails[n]) || 0) - 1) * 0.02);
export function settle(rec, st, s) {
  rec.stages ||= {}; rec.fails ||= {}; const before = rec.stages[st.n] || 0; rec.fails[st.n] = s ? 0 : (rec.fails[st.n] || 0) + 1; if (s > before) rec.stages[st.n] = s;
  return { before, pay: s ? stagePay(st, s, before) : 0, first: !before && s > 0, next: s && !before ? STAGES[st.n] || null : null };
}

const ST = (n) => `<i class="lvS">${[1, 2, 3].map((k) => `<b class="${k <= n ? 'on' : ''}">★</b>`).join('')}</i>`;
export function renderStages(el, rec, info, maxSpeed, onGo) {
  const cur = nextStage(rec); let sel = cur; const box = el.querySelector('.panel');
  const draw = () => {
    const g = goalText(sel, maxSpeed), s = stars(rec, sel.n), k = KINDS[sel.kind], wx = { rain: '🌧️ Yağmur', storm: '⛈️ Fırtına', snow: '❄️ Kar', fog: '🌫️ Sis', lodos: '🌬️ Lodos' }[sel.weather], tm = { night: '🌙 Gece', sunset: '🌇 Gün batımı' }[sel.time] || '☀️ Gündüz', y = box.querySelector('.lvList')?.scrollTop;
    box.innerHTML = `<div class="lvHead"><div class="lvNo">${info.level}</div><div class="lvP"><b>${info.rank}</b><span><u style="width:${Math.round(info.frac * 100)}%"></u></span><small>${info.level >= 50 ? 'En yüksek seviye' : `Seviye ${info.level + 1} için ${Math.ceil(info.need - info.into)} TP`}</small></div><div class="lvT">★ ${totalStars(rec)}<small>/${STAGES.length * 3}</small></div><button id="lvClose" aria-label="Kapat">✕</button></div>
      <div class="lvBody"><div class="lvList">${LEAGUES.map((L) => `<h4 style="--c:${L.color}">${L.name}</h4><div class="lvG" style="--c:${L.color}">${L.stages.map((q) => { const o = open(rec, q.n); return `<button data-n="${q.n}" class="${q === sel ? 'sel' : ''} ${stars(rec, q.n) ? 'done' : ''} ${q.boss ? 'boss' : ''}" ${o ? '' : 'disabled'} aria-label="Bölüm ${q.n}: ${q.title}"><em>${q.n}</em><span>${o ? KINDS[q.kind][0] : '🔒'}</span>${ST(stars(rec, q.n))}</button>`; }).join('')}</div>`).join('')}</div>
      <div class="lvD"><small>${LEAGUES[sel.league].name} · Bölüm ${sel.n}</small><h2 class="title">${sel.title}</h2><p>${k[0]} ${k[1]} · ${TNAME[sel.track]}${sel.kind === 'elim' ? ` · ${ELIM_T} sn'de bir eleme` : sel.kind === 'drift' ? ' · 90 sn' : ` · ${sel.laps} tur`}</p><p>${tm}${wx ? ' · ' + wx : ''}</p><ul>${g.map((t, i) => `<li class="${i < s ? 'on' : ''}"><b>${'★'.repeat(i + 1)}</b>${t}</li>`).join('')}</ul><button class="obtn pri" id="lvGo">${s ? 'Tekrar yarış' : 'Yarış'}${s ? '' : ` · ₺${stagePay(sel, 1, 0)}`}</button></div></div>`;
    box.querySelectorAll('.lvG button').forEach((b) => (b.onclick = () => { sel = STAGES[+b.dataset.n - 1]; draw(); }));
    box.querySelector('#lvGo').onclick = () => onGo(sel); box.querySelector('#lvClose').onclick = () => el.classList.add('hidden');
    const L = box.querySelector('.lvList'); if (y != null) L.scrollTop = y; else L.querySelector('.sel')?.scrollIntoView({ block: 'center' });
  };
  draw();
}
export const starHtml = ST;
