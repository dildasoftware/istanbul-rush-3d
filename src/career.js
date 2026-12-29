// Kariyer: beş semt kulübü, her birinde iki etkinlik ve bir patron yarışı.
// Patronu yenmek sonraki kulübü ve (bazılarında) yeni bir aracı açar.
import { CAR_LEVEL, levelInfo } from './driver.js';
export const CLUBS = [
  {
    id: 'kadikoy', name: 'Kadıköy', boss: 'Moda Mehmet', color: '#f59e0b', desc: 'Çaylakların kulübü. Moda sahilinde ilk adım.',
    events: [
      { id: 'k1', type: 'time', title: 'Moda Turu', desc: 'Bir turu hedef sürenin altında bitir', target: 108, reward: 250 },
      { id: 'k2', type: 'taxi', title: 'Kadıköy Durağı', desc: '3 yolcuyu hedefine ulaştır', rides: 3, reward: 300 },
      { id: 'k3', type: 'race', title: 'Patron: Moda Mehmet', desc: '2 tur · birinci ol', laps: 2, skill: 0.9, needPos: 1, reward: 600, boss: true },
    ],
  },
  {
    id: 'uskudar', name: 'Üsküdar', boss: 'Kuzguncuk Kaan', color: '#22c55e', desc: 'Kız Kulesi’nin gölgesinde, yağmurda bile gaz kesmezler.', unlockCar: 'ev',
    events: [
      { id: 'u1', type: 'race', title: 'Kız Kulesi Lodosu', desc: '2 tur · lodos · ilk ikiye gir', laps: 2, skill: 0.95, needPos: 2, weather: 'lodos', reward: 400 },
      { id: 'u2', type: 'police', title: 'Çengelköy Kaçışı', desc: 'Polisi atlat, yakalanma', reward: 450 },
      { id: 'u3', type: 'race', title: 'Patron: Kuzguncuk Kaan', desc: '3 tur · yağmur · birinci ol', laps: 3, skill: 0.99, needPos: 1, weather: 'rain', reward: 900, boss: true },
    ],
  },
  {
    id: 'besiktas', name: 'Beşiktaş', boss: 'Kartal Selin', color: '#e5e7eb', desc: 'Gece sahil yolunun hakimleri. Sis onları durdurmaz.', unlockCar: 'dolmus',
    events: [
      { id: 'b1', type: 'time', title: 'Gece Turu', desc: 'Gece, hedef sürenin altında bir tur', target: 98, time: 'night', reward: 500 },
      { id: 'b2', type: 'race', title: 'Ortaköy Sisi', desc: '2 tur · sis · ilk ikiye gir', laps: 2, skill: 1.0, needPos: 2, weather: 'fog', reward: 600 },
      { id: 'b3', type: 'race', title: 'Patron: Kartal Selin', desc: '3 tur · gece · birinci ol', laps: 3, skill: 1.03, needPos: 1, time: 'night', reward: 1200, boss: true },
    ],
  },
  {
    id: 'fatih', name: 'Fatih', boss: 'Sultan Ahmet', color: '#ef4444', desc: 'Tarihi yarımadanın efsaneleri. Polis bile onlara yetişemez.', unlockCar: 'v12',
    events: [
      { id: 'f1', type: 'time', title: 'Sultanahmet Turu', desc: 'Tarihi Yarımada · hedef sürenin altında bir tur', target: 46, track: 'yarimada', reward: 700 },
      { id: 'f2', type: 'police', title: 'Kapalıçarşı Kaçışı', desc: '2 yıldızla başla, polisi atlat', heat: 2, reward: 800 },
      { id: 'f3', type: 'race', title: 'Patron: Sultan Ahmet', desc: 'Tarihi Yarımada · 4 tur · birinci ol', laps: 4, skill: 1.06, needPos: 1, reward: 1600, boss: true, track: 'yarimada' },
    ],
  },
  {
    id: 'sariyer', name: 'Sarıyer', boss: 'Boğaz Kralı', color: '#a78bfa', desc: 'Son durak. Boğaz’ın kuzeyinde kral tek: onu indir.',
    events: [
      { id: 's1', type: 'time', title: 'Karlı Tur', desc: 'Kar altında hedef sürenin altında bir tur', target: 112, weather: 'snow', reward: 900 },
      { id: 's2', type: 'race', title: 'Rumeli Gecesi', desc: '3 tur · gece yağmuru · birinci ol', laps: 3, skill: 1.08, needPos: 1, weather: 'rain', time: 'night', reward: 1100 },
      { id: 's3', type: 'race', title: 'Final: Boğaz Kralı', desc: '3 tur · sis · birinci ol', laps: 3, skill: 1.12, needPos: 1, weather: 'fog', reward: 3000, boss: true, final: true },
    ],
  },
];

export const findEvent = (id) => { for (const c of CLUBS) for (const e of c.events) if (e.id === id) return { club: c, ev: e }; return null; };
export function clubUnlocked(rec, i) {
  if (i === 0) return true;
  const prev = CLUBS[i - 1];
  return !!(rec.career && rec.career[prev.events.find((e) => e.boss).id]);
}
export function carUnlocked(rec, def) {
  if (!def.unlock || (CAR_LEVEL[def.id] && levelInfo(rec.xp).level >= CAR_LEVEL[def.id])) return true;
  const i = CLUBS.findIndex((c) => c.id === def.unlock);
  return i >= 0 && !!(rec.career && rec.career[CLUBS[i].events.find((e) => e.boss).id]);
}
export function unlockText(def) {
  const c = CLUBS.find((q) => q.id === def.unlock);
  return c ? `Kilitli · Kariyerde ${c.name} kulübünün patronu ${c.boss}’i yen${CAR_LEVEL[def.id] ? ` ya da sürücü seviyesi ${CAR_LEVEL[def.id]} ol` : ''}` : '';
}
// Zaman hedefi araca göre ölçeklenir (yavaş araçla daha uzun süre)
export const timeTarget = (ev, maxSpeed) => Math.round(ev.target * Math.pow(76 / maxSpeed, 0.7));

export function renderCareer(el, rec, maxSpeed, onPick) {
  const done = rec.career || {};
  const total = CLUBS.reduce((a, c) => a + c.events.length, 0), got = Object.keys(done).length;
  let html = `<div class="crHead"><h2 class="title">Kariyer</h2><div class="crProg">${got}/${total} etkinlik · ${CLUBS.filter((c) => done[c.events.find((e) => e.boss).id]).length}/5 kulüp</div></div><div class="crList">`;
  CLUBS.forEach((c, i) => {
    const open = clubUnlocked(rec, i);
    html += `<div class="crClub ${open ? '' : 'locked'}" style="--cc:${c.color}"><div class="crTop"><b>${c.name} Kulübü</b><span>${open ? c.desc : '🔒 Önceki kulübün patronunu yen'}</span>${c.unlockCar ? `<em>Ödül araç: ${({ ev: 'Rüzgar EV', dolmus: 'Sarı Dolmuş', v12: 'Sultan V12' })[c.unlockCar]}</em>` : ''}</div><div class="crEvents">`;
    for (const e of c.events) {
      const ok = !!done[e.id];
      const extra = e.type === 'time' ? ` · hedef ${Math.floor(timeTarget(e, maxSpeed) / 60)}:${String(timeTarget(e, maxSpeed) % 60).padStart(2, '0')}` : '';
      const icon = { race: '🏁', time: '⏱️', taxi: '🚕', police: '🚨' }[e.type];
      html += `<button class="crEv ${ok ? 'done' : ''} ${e.boss ? 'boss' : ''}" data-id="${e.id}" ${open ? '' : 'disabled'}><span class="i">${ok ? '✅' : icon}</span><span class="t"><b>${e.title}</b><small>${e.desc}${extra}</small></span><span class="r">₺${e.reward}</span></button>`;
    }
    html += '</div></div>';
  });
  html += '</div><button class="obtn" id="careerClose">Kapat</button>';
  el.querySelector('.panel').innerHTML = html;
  el.querySelectorAll('.crEv').forEach((b) => (b.onclick = () => onPick(b.dataset.id)));
  el.querySelector('#careerClose').onclick = () => el.classList.add('hidden');
}
