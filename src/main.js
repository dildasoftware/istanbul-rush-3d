// Giriş noktası
import './haze.js'; // sis parçaları, malzemeler oluşmadan önce genişletilir
import { startGame } from './game.js';

startGame().catch((e) => {
  console.error(e);
  const tip = document.getElementById('loadTip');
  if (!tip) return;
  const msg = String(e && e.message ? e.message : e);
  // WebGL açılamadıysa teknik hata yerine ne yapılacağını söyle (kilitli okul bilgisayarı, kapalı donanım hızlandırma vb.)
  if (/webgl/i.test(msg)) {
    tip.innerHTML = 'Tarayıcın 3D grafik (WebGL) başlatamadı.<br>Tarayıcı ayarlarında <b>donanım hızlandırmayı</b> açıp sayfayı yenile ya da güncel Chrome, Edge, Safari veya Firefox ile dene.';
  } else {
    tip.textContent = 'Bir hata oluştu: ' + msg + ' — sayfayı yenilemeyi dene.';
  }
});
