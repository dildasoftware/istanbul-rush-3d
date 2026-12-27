// Küçük yardımcılar: rastgelelik, matematik, güvenli kayıt
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// Kare hızından bağımsız yumuşatma
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export function dampAngle(a, b, rate, dt) {
  return a + wrapAngle(b - a) * (1 - Math.exp(-rate * dt));
}

// Değer gürültüsü (park alanları, renk çeşitliliği için)
function hash2(x, y) {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function valueNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

// localStorage bazı ortamlarda hata fırlatabilir, o yüzden sarmalıyoruz
const memStore = {};
export const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem('irush_' + k);
      return v == null ? d : JSON.parse(v);
    } catch (e) {
      return k in memStore ? memStore[k] : d;
    }
  },
  set(k, v) {
    memStore[k] = v;
    try { localStorage.setItem('irush_' + k, JSON.stringify(v)); } catch (e) { /* yoksay */ }
  },
};

// Kontrol noktalarından Catmull-Rom eğrisi: pts = [[t, y], ...] (t artan)
export function curve(pts, t) {
  if (t <= pts[0][0]) return pts[0][1];
  const n = pts.length;
  if (t >= pts[n - 1][0]) return pts[n - 1][1];
  let i = 0;
  while (i < n - 2 && t > pts[i + 1][0]) i++;
  const p0 = pts[Math.max(0, i - 1)][1], p1 = pts[i][1], p2 = pts[i + 1][1], p3 = pts[Math.min(n - 1, i + 2)][1];
  const u = (t - pts[i][0]) / (pts[i + 1][0] - pts[i][0]);
  const u2 = u * u, u3 = u2 * u;
  return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
}

export const isTouchDevice = () =>
  (typeof window !== 'undefined') && (('ontouchstart' in window) || navigator.maxTouchPoints > 0);
