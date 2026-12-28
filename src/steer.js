// Direksiyon hissi. Değerler açık kaynak yarış oyunlarıyla karşılaştırılarak seçildi (ROADMAP: "Hassasiyet araştırması").
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Tuşla direksiyon: ilk yarı çabuk, ikinci yarı daha yavaş dolar; bırakınca ve ters yönde hemen boşalır.
// Hızlandıkça biraz yavaşlar ki kısa dokunuş küçük düzeltme olsun.
export function digitalSteer(cur, dir, dt, sens = 1, kmh = 0) {
  const k = 0.6 + 0.4 * sens;
  if (dir * cur < 0) cur = 0;
  if (dir === 0) { const d = 11 * k * dt; return Math.abs(cur) <= d ? 0 : cur - Math.sign(cur) * d; }
  const hi = 1 - 0.25 * clamp((kmh - 60) / 100, 0, 1), rate = (Math.abs(cur) < 0.5 ? 6.2 : 3.8) * k * hi;
  return clamp(cur + dir * rate * dt, -1, 1);
}
// Şerit yardımı: yola neredeyse paralel giderken direksiyon boştaysa aracı yol yönüne usulca çevirir, kenara yaklaşınca içeri iter.
// Kavşakta, dönüşte ve driftte karışmaz. p: en yakın yol noktası, amt: 0..1
export function laneAssist(v, steer, p, amt) {
  if (!(amt > 0) || !p || v.vf < 9 || v.drift > 0.25 || v.air) return steer;
  let dx = p.dirx, dz = p.dirz; const fx = Math.sin(v.h), fz = Math.cos(v.h);
  if (dx * fx + dz * fz < 0) { dx = -dx; dz = -dz; }
  const cr = fx * dz - fz * dx, al = fx * dx + fz * dz; // yol yönü araca göre (sağdaysa eksi)
  if (al < 0.88 || p.dist > p.road.w / 2 + 1) return steer;
  const side = -(v.x - p.x) * dz + (v.z - p.z) * dx, edge = p.road.w / 2 - 2.2, over = Math.max(0, Math.abs(side) - edge); // side + = yolun sağı
  const want = cr * 2.6 - Math.sign(side) * Math.min(0.5, over * 0.22), free = 1 - clamp(Math.abs(steer) / 0.45, 0, 1);
  return clamp(steer + clamp(want, -0.6, 0.6) * amt * free, -1, 1);
}
