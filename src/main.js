// Giriş noktası
import { startGame } from './game.js';

startGame().catch((e) => {
  console.error(e);
  const tip = document.getElementById('loadTip');
  if (tip) tip.textContent = 'Bir hata oluştu: ' + (e && e.message ? e.message : e) + ' — sayfayı yenilemeyi dene.';
});
