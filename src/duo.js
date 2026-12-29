// İki kişilik yarışın kuralları, girişi ve göstergeleri. Three.js ve oyun döngüsü burada yok; çizim game.js'te.
import { digitalSteer } from './steer.js';
import { clamp } from './util.js';

export const NAMES = ['1. Oyuncu', '2. Oyuncu'], COLORS = ['#ff4d57', '#4da3ff'], WAIT = 30; // ilk biten sonrası bekleme (sn)

// Pistteki ilerleme: kontrol noktaları sırayla geçilmeden tur sayılmaz
export function createProgress(M, P, cps, laps) {
  const S = { s: 0, prev: 0, lap: 0, cp: 1, prog: 0, fin: null, wrong: 0 };
  S.update = (dt, v, t) => {
    if (S.fin != null) return null; const pr = M.projectOnPath(P, v.x, v.z, S.s, 30), N = cps.length; S.s = pr.s; let ev = null;
    if (S.cp < N) { const c = cps[S.cp]; if (pr.s >= c.s && pr.s < c.s + 70 && pr.dist < 20) { S.cp++; ev = 'cp'; } }
    if (S.prev > P.len * 0.8 && pr.s < P.len * 0.2 && S.cp >= N) { S.lap++; S.cp = 1; ev = 'lap'; if (S.lap >= laps) { S.fin = t; ev = 'finish'; } }
    S.prev = pr.s; S.prog = S.lap * P.len + pr.s + (S.cp <= 1 && pr.s > P.len * 0.6 ? -P.len : 0);
    const d = M.samplePath(P, pr.s), f = Math.sin(v.h) * d.dx + Math.cos(v.h) * d.dz; S.wrong = f < -0.4 && Math.abs(v.vf) > 6 ? S.wrong + dt : 0; return ev;
  };
  S.target = () => cps[S.cp % cps.length];
  return S;
}

// Kim hangi tuşlarla: 1 = WASD, 2 = yön tuşları. Tek kumanda 2. oyuncunundur, iki kumanda sırayla dağıtılır.
const KEYS = [
  { up: ['KeyW'], dn: ['KeyS'], l: ['KeyA'], r: ['KeyD'], hand: ['Space'], nitro: ['ShiftLeft'] },
  { up: ['ArrowUp'], dn: ['ArrowDown'], l: ['ArrowLeft'], r: ['ArrowRight'], hand: ['Enter', 'NumpadEnter', 'Numpad0'], nitro: ['ShiftRight'] },
];
export function createDuoInput(input, autoGas) {
  const st = [0, 1].map(() => ({ sm: 0, last: 0, pl: false, pr: false, out: { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false, horn: false } }));
  const pads = () => (navigator.getGamepads ? [...navigator.getGamepads()] : []).filter((p) => p && p.connected !== false);
  return {
    read(i, dt, kmh, on) {
      const S = st[i], K = KEYS[i], k = input.keys, t = input.touch, any = (a) => a.some((c) => k.has(c)), T = (n) => !!t[`d${i}${n}`], o = S.out;
      const L = any(K.l) || T('l'), R = any(K.r) || T('r'); if (R && !S.pr) S.last = 1; else if (L && !S.pl) S.last = -1; S.pl = L; S.pr = R;
      const raw = L && R ? S.last : (R ? 1 : 0) - (L ? 1 : 0); S.sm = digitalSteer(S.sm, raw, dt, 1, kmh);
      let brk = any(K.dn) || T('b') ? 1 : 0, thr = any(K.up) || (autoGas && !brk) ? 1 : 0, steer = S.sm, hand = any(K.hand), nitro = any(K.nitro) || T('n');
      const ps = pads(), p = ps.length >= 2 ? ps[i] : i === 1 ? ps[0] : null;
      if (p) { const ax = p.axes[0] || 0; if (Math.abs(ax) > 0.12) steer = Math.sign(ax) * Math.pow(Math.min(1, (Math.abs(ax) - 0.12) / 0.86), 1.4); thr = Math.max(thr, p.buttons[7]?.value || 0); brk = Math.max(brk, p.buttons[6]?.value || 0); hand = hand || !!p.buttons[0]?.pressed; nitro = nitro || !!p.buttons[1]?.pressed || !!p.buttons[5]?.pressed; }
      Object.assign(o, on ? { throttle: thr, brake: brk, steer, handbrake: hand, nitro } : { throttle: 0, brake: 0, steer: 0, handbrake: true, nitro: false }); return o;
    },
  };
}

// Göstergeler: her oyuncunun kendi yarısında sıra, tur, hız, nitro, küçük harita ve mesaj
export function createDuoHud(root, input, touch) {
  root.innerHTML = [0, 1].map((i) => `<div class="dp" id="dp${i}" style="--c:${COLORS[i]}"><div class="dTop"><b class="dPos">1.</b><div><i>${NAMES[i]}</i><span class="dLap"></span></div></div><canvas class="dMap" width="220" height="220"></canvas><div class="dMsg" role="status"></div><div class="dSpd"><b>0</b><i>km/s</i><u><s></s></u></div>${touch ? `<div class="dL"><button data-k="l" aria-label="Sola">◀</button><button data-k="r" aria-label="Sağa">▶</button></div><div class="dR"><button data-k="b">FREN</button><button data-k="n">N₂O</button></div>` : ''}</div>`).join('') + '<div class="dLine"></div><button id="duoPause" aria-label="Duraklat">❚❚</button>';
  const P = [0, 1].map((i) => { const e = root.querySelector('#dp' + i), q = (s) => e.querySelector(s); for (const b of e.querySelectorAll('button')) input.bindButton(b, `d${i}${b.dataset.k}`); return { e, pos: q('.dPos'), lap: q('.dLap'), map: q('.dMap'), msg: q('.dMsg'), spd: q('.dSpd b'), n: q('.dSpd s'), until: 0 }; });
  const set = (el, v) => { if (el.textContent !== v) el.textContent = v; };
  return {
    maps: P.map((p) => p.map),
    msg(i, t, ms = 1300) { for (const k of i < 0 ? [0, 1] : [i]) { set(P[k].msg, t); P[k].until = performance.now() + ms; } },
    update(i, d) { const p = P[i]; set(p.pos, d.pos + '.'); set(p.lap, d.text); set(p.spd, String(d.kmh)); p.n.style.width = Math.round(clamp(d.nitro, 0, 1) * 100) + '%'; if (p.until && performance.now() > p.until) { p.until = 0; set(p.msg, ''); } },
    pause: root.querySelector('#duoPause'),
  };
}
// Ekran bölme: yan yana (geniş ekran) ya da üst üste (dik ekran). CSS piksel, y alttan
export const panes = (W, H) => W >= H ? [[0, 0, Math.floor(W / 2), H], [Math.floor(W / 2), 0, W - Math.floor(W / 2), H]] : [[0, Math.floor(H / 2), W, H - Math.floor(H / 2)], [0, 0, W, Math.floor(H / 2)]];
export function result(a, b, t) { // kazanan: önce biten; ikisi de bitmediyse önde olan
  const fa = a.fin ?? Infinity, fb = b.fin ?? Infinity, w = fa === fb ? (a.prog >= b.prog ? 0 : 1) : fa < fb ? 0 : 1; return { w, gap: Number.isFinite(fa) && Number.isFinite(fb) ? Math.abs(fa - fb) : null, t };
}
