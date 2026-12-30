# İstanbul Rush 3D: Yol Haritası ve İlerleme Günlüğü

Bu dosya projenin tek doğruluk kaynağıdır. Her oturum önce bu dosyayı okur, sıradaki işi buradan alır, bitirdiğini işaretler ve günlüğe yazar.

**Kurallar**
- Her özellik bitince: `node tools/build.mjs`, headless test (`python3 tools/shot.py`), fizik testi (`node tools/phystest.mjs`), sonra commit ve push. Commit'ler Dilara Bilişik adına atılır.
- Artifact güncelle: slug `1d00d93d-03c6-41ab-9edf-761c75a750ca` (publish_files, docs/index.html).
- Performans bütçesi: orta kalitede yaklaşık 350 çizim çağrısı ve 1M üçgenin altında. Yeni nesneler instancing ya da birleştirilmiş geometri kullanır.
- Kültürel hassasiyet: camiler ve dini unsurlar kırılabilir ya da çarpışma oyunu nesnesi değildir.
- Ekonomi cömert kalır, P2W yok, reklam yok.

## Faz 0: Kalite ve oyunlaştırma temeli
- [x] Hasar sistemi: çarpışmada hasar yüzdesi, yüksek hasarda kaputtan duman ve performans düşüşü. Benzinlik ya da garajda tamir. Ölüm yok, polis modunda %100 hasar = yakalanma.
- [x] Otomatik oyun testi (autopilot): yarış rotasını yapay zekâyla sürüp takılma noktalarını ve hataları bul.

## Faz 1.5: İstanbul hissi (Dilara'nın 01:24 isteği, öncelikli)
- [x] Sahil hayatı: simitçi arabaları, çay bahçeleri, banklar, sokak kedileri (araç yaklaşınca kaçar), balıkçılar, balık ekmek teknesi
- [x] Trafikte İETT otobüsleri (yeni kırmızı + sarı-beyaz damalı) ve dolmuşlar, sarı taksiler daha sık
- [x] Boğaz: 12 yalı (ahşap cephe, cumba, kayıkhane kemerleri, kalça çatı, bağlı kayık), vapur düdüğü
- [x] Atmosfer: Boğaz sisi (yeni hava durumu), 32 Türkçe dükkân tabelası ve tenteler
- [x] Lodos rüzgârı ve dalgası

## Faz 1: Onaylanan 7 özellik
- [x] 1. Hayalet araba (zamana karşı ve yarış): 10 Hz kayıt, en iyi tur localStorage'da, yarı saydam hayalet.
- [x] 2. Kokpit kamerası: gösterge paneli, dönen direksiyon, devir ve hız göstergesi, A direkleri.
- [x] 3. Rampalar ve tehlike işaretleri: dikey fizik (havada kalma), atlama mesafesi yıldızları ve ödül.
- [x] 4. Yakıt ve benzinlikler. Trafik ışıkları (trafik onlara uyar), kırmızı ışık cezası, polis aranma seviyesine bağlantı.
- [x] 5. Gerçek zamanlı gün döngüsü (seçenek) ve fotoğraf modu (serbest kamera, filtreler, kaydet).
- [x] 6. Kariyer: semt kulüpleri, boss yarışları, yeni araçların kilidi (Dolmuş, Rüzgar EV, Sultan V12).
- [x] 7. Skor tablosu: yerel tablo + Cloudflare Worker sunucu kodu (`server/`), dağıtım talimatı README'de.

## Faz 2: Araştırmadan gelenler
- [x] Kontrol ayarları: otomatik gaz, eğme (tilt) direksiyonu, hassasiyet, buton boyutu ve opaklığı, sürüş yardımları (ABS, denge, drift yardımı) aç/kapa.
- [x] Haftalık görev listesi (ISO haftasına göre tohumlu, sunucusuz).
- [x] Toplanabilirler 2.0: kırılabilir yol çalışması konileri, bariyerler ve manav kasaları; nazar boncukları için yakınlık ipucu.
- [x] Sokak rekorları: adlandırılmış caddelerde süre rekoru.
- [x] Polis aranma seviyeleri 1–5, barikat, soğuma süresi.
- [x] Grafik: boya pulu (prosedürel, UV'siz), ıslak yol ışık şeritleri, Boğaz sisi (LUT yerine mevcut renk derecelendirme gölgelendiricisi ve fotoğraf filtreleri kullanılıyor).
- [x] İstanbul hayatı: İETT otobüsleri, dolmuşlar, simitçi tezgâhları, kediler, çay bahçeleri, vapur düdüğü (Faz 1.5).
- [x] Ayarlar menüsü ve ilk açılış rehberi (eğitim).
- [x] Mobil: PWA manifest ve service worker (GitHub Pages), güvenli alan, yatay mod.

## Faz 3: Cila ve yayın
- [x] Performans taraması (masaüstü ve mobil profili).
- [x] Hata taraması ve uç durumlar (takılma, harita dışı, NaN koruması).
- [x] README, ekran görüntüleri, sürüm etiketi.

## Sonraki büyük adımlar (Faz 4, ileride)
- [x] Tarihi Yarımada'nın Sultanahmet bölümü (Ayasofya, Sultanahmet Camii, Divanyolu, Çemberlitaş, Dikilitaş, Alman Çeşmesi, Kapalıçarşı kapısı) ve yarımada pisti.
- [ ] Gerçek eğimli arazi (yokuşlu sokaklar), Haliç, Galata Köprüsü ve Eminönü (haritaya su kanalı ve yeni köprüler; trafik döngüleri ve yarımada pisti yeniden düzenlenmeli).
- [x] İkinci pist: Tarihi Yarımada (866 m, 6 viraj; yarış ve zamana karşı).
- [x] T1 tramvay hattı (Divanyolu: Beyazıt - Kapalıçarşı, Çemberlitaş, Sultanahmet).
- [ ] Galata Köprüsü'nde oltacılar, Eminönü meydanı (Tarihi Yarımada haritasıyla birlikte).
- [ ] Çevrimiçi skor tablosunun canlıya alınması (Cloudflare hesabı gerekir; kullanıcı yapacak).
- [x] Hasar görselleri (göçük ve kırık cam).
- [x] Müzik ve radyo (telifsiz, prosedürel).

## Sıradaki adaylar (küçükten büyüğe)
- Büyük işler (Faz 4): Haliç ve Galata Köprüsü, eğimli arazi.

## İlerleme günlüğü
- 2026-12-27: İlk sürüm. Harita, 5 araç, 4 mod, garaj, şehir dokusu, efektler, atölye, görevler, polis modu.
- 2026-12-28 01:10: Araştırma raporu alındı, bu plan yazıldı. Faz 0'dan başlanıyor.
- 2026-12-28 01:17: Faz 0 bitti. `tools/autopilot.mjs` yazıldı; rakip yapay zekâsının yol üstünde ±6 m salındığı ve tabela direklerine çarptığı bulundu. Yarış pisti çakışmayan bir döngüye çevrildi, yapay zekâ fren mesafesine göre hız seçen geometrik takibe geçti, tabela direkleri banket dışına alındı. Sonuç: 5 aracın hepsi 2 turu hiç çarpmadan bitiriyor. Hasar sistemi eklendi: duvara 160 km/s çarpma yaklaşık %47; %100'de "ARAÇ PERT", çekici, ₺120 tamir. Polis modunda pert = yakalanma, yarışta en fazla %90.
- 2026-12-28 01:30: Hayalet araba (zamana karşı, 10 Hz kayıt, kontrol noktalarında ±sn farkı) ve kokpit kamerası (araca göre ölçülen panel, dönen direksiyon, canlı göstergeler, radyo ekranı, dikiz aynası) eklendi. Kokpit ayrı sahnede, derinlik temizlenerek dünyanın üstüne çiziliyor. Dilara'nın isteğiyle "İstanbul hissi" maddeleri öne alındı.
- 2026-12-28 01:48: İstanbul hissi paketi eklendi: rıhtımda 61 bank, 86 balıkçı, 21 simit arabası, 3 çay bahçesi (masa, tabure, ince belli bardak, ip ışıklar, çay ocağı), 52 kedi, balık ekmek teknesi; 12 yalı; trafikte İETT otobüsleri ve dolmuşlar; binalarda Türkçe dükkân tabelaları; "Sis" hava durumu ve vapur düdüğü. Artifact sürümü 1798411690-0ebc.
- 2026-12-28 01:53: 7 rampa eklendi (serbest sürüş): dikey fizik (havada kalma, iniş darbesi, sert inişte hasar), uçuş mesafesine göre 20/40/60 m yıldızları ve ₺80/yıldız, sarı-siyah tehlike şeritli rampa, 30 m önce "RAMPA" uyarı levhası, haritada sarı işaret. Test: 108 km/s ile yaklaşık 4 m yükseklik.
- 2026-12-28 01:58: 16 kavşakta trafik ışığı (24 sn döngü; trafik kırmızıda duruyor), kırmızıda geçene EDS flaşı ve ₺50 ceza (polis modunda aranma seviyesi artıyor). 4 benzin istasyonu (tente, pompalar, market, fiyat totemi, gece ışığı); serbest sürüş ve taksi modunda yakıt (~7 dk), bitince araç zor gider; istasyonda durunca yakıt + tamir.
- 2026-12-28 02:01: Gün döngüsü ("Döngü" seçeneği; 12 dakikada bir gün, güneş doğudan doğup batıda batar, ön ayarlar karışır, gece ışıkları kademeli yanar, saat konum kutusunda) ve fotoğraf modu (mola menüsü veya O tuşu; aracın etrafında sürükleyerek döndürme, yakınlaştırma, 6 filtre, filigranlı JPEG kaydetme) eklendi.
- 2026-12-28 02:05–03:30: Kullanım sınırı nedeniyle mola; 03:30 alarmıyla kaldığım yerden devam edildi.
- 2026-12-28 03:32: Kariyer modu: 5 semt kulübü (Kadıköy, Üsküdar, Beşiktaş, Fatih, Sarıyer), 15 etkinlik (yarış, zamana karşı, taksi, polis; etkinliğe özel yağmur/sis/kar/gece), patronlar (Moda Mehmet … Boğaz Kralı). Patron yenince sonraki kulüp ve yeni araç açılıyor: Rüzgar EV, Sarı Dolmuş, Sultan V12 (hepsi otomatik testte 2 turu çarpmadan bitiriyor). Kilitli araçlar garajda 🔒 ve açılma koşuluyla görünüyor.
- 2026-12-28 03:35: Skor tablosu: 5 pano (zamana karşı, yarış birinciliği, drift bölgesi, rampa uçuşu, polisten kaçış), panoda kişisel en iyi 10, takma ad; isteğe bağlı çevrimiçi sunucu `server/` (Cloudflare Worker + D1, makul değer sınırları, IP başına dakikada 6 kayıt). Kurulum README'de. Fotoğraf kaydetme Claude görüntüleyicisinde `downloads` izniyle çalışıyor (artifact runtime 0.2.113).
- 2026-12-28 03:38: Ayarlar menüsü (ana menü ve mola menüsü): otomatik gaz, eğerek sürüş (iOS izni istenir), direksiyon hassasiyeti, dokunmatik tuş boyutu/opaklığı, ABS, denge kontrolü, drift yardımı, ses seviyesi, kamera sarsıntısı, FPS göstergesi. İlk sürüşte 6 adımlı rehber (oyuncu eylemi yapınca ilerliyor; dokunmatik/klavye metinleri ayrı).
- 2026-12-28 03:40: Haftalık görevler: 12 görevlik havuzdan ISO haftasına göre herkes için aynı 5 görev (bu hafta 2026-H53), ilerleme çubukları menüde, her görev ₺150–300, hepsi bitince ₺1000 sandık. Node birim testiyle doğrulandı.
- 2026-12-28 03:43: Polis kovalamacası 5 yıldıza çıktı (35 sn'de bir artar; 1-2-3-3-4 polis), 3 yıldızdan itibaren oyuncunun 140–220 m önüne çapraz park etmiş iki polis aracıyla barikat (haritada turuncu), yıldız arttıkça iz kaybettirme süresi uzar (6 sn + 1,6 sn/yıldız).
- 2026-12-28 03:45: Serbest sürüşte 6 yol çalışması bölgesi (şerit kapatan koniler, bariyerler) ve 14 manav tezgâhı (portakal, elma, domates kasaları): çarpınca savrulup düşüyor, 30 sn sonra yerine dönüyor; YIKIM kombo ve ₺. Nazar boncuğuna 55 m yaklaşınca ipucu. Haftalık havuza "koni/kasa devir" görevi eklendi.
- 2026-12-28 03:47: Sokak rekorları: 24 adlı caddede (Barbaros Bulvarı, Bağdat Caddesi, Çırağan Caddesi …) uçtan 8 m'deki çizgiyi geçince süre başlar, yoldan çıkınca ya da geri dönünce iptal, sonda rekor ve ₺; HUD'da canlı süre ve yüzde. Başlangıç tespiti kare hızından bağımsız (çizgi geçişi).
- 2026-12-28 03:49: Grafik: araç boyasında bakış açısına göre parlayan metalik pullar (nesne uzayında, UV gerektirmez); yağmurda (gün batımı/gece) en yakın 40 lambanın ıslak asfalttaki yansıması kameraya doğru uzayan ışık şeritleri olarak çiziliyor.
- 2026-12-28 03:50: PWA: GitHub Pages sürümü telefona uygulama olarak eklenebilir (manifest, tam ekran yatay, köprü simgesi), service worker ile çevrimdışı açılır (çevrimiçiyken her zaman güncel sürüm). Claude önizlemesinde devre dışı (yalnızca github.io/localhost).
- 2026-12-28 03:53: Faz 3: orta kalitede 263–315 çizim çağrısı, 0,87–1,07 M üçgen (gölge geçişi dahil); NaN ve harita dışı konumda otomatik yola dönüş (testle doğrulandı); README ve yeni ekran görüntüsü kolajı güncellendi. v1.0.0 etiketi yerelde oluşturuldu ama oturumun git vekili etiket gönderimini reddetti (HTTP 403); GitHub'da Releases → "Draft a new release" ile v1.0.0 elle açılabilir.
- 2026-12-28 03:55–04:04: Claude görüntüleyicisinde kontrol: sayfa açılıyor, garaj ve menü görünüyor, hata yok (eğerek sürüş dinleyicisi yalnızca açılınca ekleniyor). Telefonda rekorlar/görevler/skor tablosu için düğme. Görsel hasar: çarpma yönüne göre buruşan göçük, %55'te çatlak ön cam, tamirde düzelir. Prosedürel radyo (Y tuşu ya da 📻): Boğaz FM (hicaz makamı + darbuka), Galata Radyo (lo-fi), Kadıköy Caz, Anadolu Pop; kokpit ekranında istasyon adı. Uzaktan şehir kornaları.
- 2026-12-28 04:18: Lodos havası: tozlu ılık pus, köpüklü ve dalgalı Boğaz, rıhtımlardan (en çok Anadolu yakası) taşan dalga sıçramaları, savrulan toz, köprülerde araca yan rüzgâr (sert raffede 3 sn'de ~0,8 m itme), rüzgâr sesi. Kariyerde "Kız Kulesi Lodosu" yarışı. Otomatik pilot 8/8 temiz, fizik testi değişmedi.
- 2026-12-28 04:28: T1 tramvayı: Divanyolu Caddesi'nde ray, parke taşı yatak, katener direkleri ve telleri; 3 durak sundurması (tabela, bank, bekleyen yolcular); 3 modüllü tramvay (hedef tabelası KABATAŞ/BAĞCILAR, gece aydınlık pencereler, far/stop yönü), duraklarda bekler, ışığa uyar, önüne çıkan araca fren yapıp zil çalar, çarpışma gövdesi var. Mini haritada kırmızı. Ayrıca eski bir hata düzeltildi: kara zemini çokgeni kendini kesiyordu, bazı yerlerde zemin yerine alttaki su görünüyordu. Otomatik pilot 8/8 temiz.
- 2026-12-28 04:30: Tarihi anıtlar: Çemberlitaş durağının yanında demir çemberli porfir Çemberlitaş Sütunu, Sultanahmet durağının yanında mermer kaideli ve hiyeroglifli Dikilitaş; yanından geçince kısa bilgi notu (MS 330, MS 390).
- 2026-12-28 04:35: Ayasofya: Sultanahmet Camii'nin kuzeydoğusunda; aşı boyalı sıva, 40 pencereli kasnak ve sığ ana kubbe, doğu-batı yarım kubbeleri, eksedralar, eğimli payandalar, apsis, narteks, dört minare (güneydoğudaki tuğla). Gece aydınlatmalı. Taksi hedeflerine eklendi.
- 2026-12-28 04:37: Kış sokak lezzetleri: sahildeki tezgâhların bir kısmı kestaneci (kömür mangalında kestane, kâğıt külahlar, baca) ve mısırcı (kazanda haşlama, ızgarada közleme) oldu; korlar parlıyor, kameraya yakın tezgâhlardan duman yükseliyor (lodosta rüzgârla savrulur). Yerleşim değişmedi.
- 2026-12-28 04:42: Sahil yürüyüşçüleri: promenatta iki yönde yürüyen, kışlık montlu yayalar (adım animasyonu, yağmurda şemsiye, gece ve kötü havada daha az kişi); araç yaklaşınca kenara kaçarlar. İskele, köprü, yalı ve çay bahçesi önlerinde yürümezler; her ~9 m'ye en fazla bir yaya. 5 çizim çağrısı.
- 2026-12-28 04:45: Bayraklar lodosta sert dalgalanıyor; yüksek kalitede trafik %50 daha yoğun (44 araç). Düşük kalitede tramvay bölgesi 162 çizim çağrısı.
- 2026-12-28 04:50: Tarihi Yarımada detayları: Beyazıt durağında Kapalıçarşı kapısı (alacalı sivri kemer, madalyon, altın yazılı tabela, kubbecikli çarşı bloğu, kemerden görünen ışıklı çarşı koridoru); Sultanahmet tarafında Alman Çeşmesi (sekizgen, porfir sütunlu, yeşil kubbe). Anıtlar gece projektörle aydınlanıyor. Kapalıçarşı ve Çemberlitaş taksi hedeflerine eklendi. Otomatik pilot 8/8 temiz.
- 2026-12-28 04:53: İkinci pist "Tarihi Yarımada": Karaköy'den sahil boyunca güneye, Divanyolu'ndan (Alman Çeşmesi, Dikilitaş önünden) batıya, Sultanahmet Camii'nin batısından kuzeye, Ayasofya'nın kuzeyinden sahile. Menüde yarış ve zamana karşı için pist seçimi; yarışta 4 tur; pist başına rekor, hayalet ve skor tablosu panosu; yarımada yarışında tramvay Beyazıt'ta park eder. Kariyerde Fatih patronu bu pistte. Otomatik pilot: yarımadada 8/8 araç 2 tur temiz (sert çarpma 0), Boğaz Turu 8/8 temiz.
- 2026-12-28 04:58: Küçük cilalar: yayalar hızlı gelen araca zamanında kaçıyor; lodosta dalga çarpma sesi; zayıf telefonda ilk açılış düşük grafikle; uyarlanabilir performans her şeyi kıstığı hâlde akıcı değilse bir kez "Grafik → Düşük" öneriyor; skor tablosu sekmeleri pist adıyla; README'ye yeni görsel kolaj. Claude görüntüleyicisinde kontrol: oyun açılıyor, hata yok.
- 2026-12-28 04:59: Tarihi Yarımada'ya trafik döngüsü: Ayasofya ve Sultanahmet Camii çevresi, Divanyolu'nda tramvayın yanından (iki yön, 8 araç). Otomatik pilot iki pistte de temiz.
- 2026-12-28 05:03: Boğaz'da balıkçı tekneleri: beyaz-mavi ahşap tekneler (dümen evi, flama, olta, balıkçı, ağ) vapur hatlarından, köprülerden ve Kız Kulesi'nden uzakta yavaşça dolaşıyor; lodosta daha çok sallanıyor. Kariyer etkinlikleri doğrudan başlatılarak denendi: Kız Kulesi Lodosu (lodos, Boğaz Turu) ve Sultan Ahmet (yarımada, 4 tur, tramvay park) doğru açılıyor.
- 2026-12-28 05:05: Galata Kulesi gece projektörle aydınlanıyor (kopya malzeme gece ışığını almıyordu, düzeltildi). Ayarlar panelinin altına künye: geliştiren Dilara Bilişik, kaynak kodu bağlantısı.
- 2026-12-28 05:09: Telefon düzeni: üst sol satır küçüldü ve sarılıyor (yakıt/hasar ikinci satırda, orta panelle çakışmıyor); dokunmatik telefonda yarış sıra listesi gizli (hız göstergesiyle çakışıyordu, sıra üst kutuda). Yarımada zamana karşı ve yarış bitişleri denendi: sonuç ekranı, pist başına rekor ve hayalet kaydı doğru.
- 2026-12-28 05:10: Kariyer: Fatih'in ilk etkinliği "Sultanahmet Turu" oldu (Tarihi Yarımada'da zamana karşı, hedef 46 sn, araca göre ölçeklenir). İlk sürüş rehberi geri sayım bitince açılıyor (geri sayım rakamıyla üst üste biniyordu).
- 2026-12-28 05:15: Haftalık görev havuzuna "Tarihi Yarımada pistinde N yarış ya da tur bitir" eklendi; süren haftanın seçimini bozmamak için 2027'nin 1. haftasından itibaren çıkar (bu haftanın 5 görevi aynı kaldı, denendi).
- 2026-12-28 05:19: Paylaşım önizlemesi: docs/og.jpg (1200×630, gün batımında Tarihi Yarımada silueti ve oyun adı) ve açıklama/Open Graph etiketleri; GitHub Pages açılınca LinkedIn ve WhatsApp'ta bağlantı bu görselle görünür. Kestane ve mısır dumanı biraz hafifletildi.
- 2026-12-28 05:21: Tramvay yakından geçerken ray uğultusu (menüde ve molada susar). Menüde pist önizlemesi: seçili pistin çizimi, Boğaz kıyısı, başlangıç noktası ve uzunluk (Boğaz Turu 2,25 km, Tarihi Yarımada 0,87 km). Tarayıcıda klavyeyle sürüş, fizik testi ve otomatik pilot yeniden geçti.
- 2026-12-28 06:50: Hata ve performans taraması: art arda 30 oyun başlatma/garaja dönmede sahnedeki nesne sayısı sabit (sızıntı yok); konsol uyarıları temizlendi. Orta kalitede Beşiktaş 351, Divanyolu 214 çizim çağrısı. README baştan düzenlendi (bölümler, iki pist, yeni dosyalar, paylaşım görseli en üstte). Yol haritasında Sultanahmet bölümü işaretlendi; Haliç, Galata Köprüsü ve eğimli arazi büyük iş olarak ayrı madde.
- 2026-12-28 06:54: WebGL açılamayan cihazlarda (donanım hızlandırma kapalı, kilitli bilgisayar) teknik hata yerine ne yapılacağını söyleyen mesaj. README ana ekran görüntüsü yenilendi. Harita testi temiz; Anadolu yakasında bir trafik virajında bina köşesine 0,7 m'lik eski bir yakınlık var (bu gecenin değişikliklerinden önce de vardı, oynanışı etkilemiyor).
- 2026-12-28 07:09: Dilara'nın telefon ekran görüntüsü üzerine dik telefon düzeni baştan yapıldı (menü, mod sayfası, oyun içi ekran); 360'tan 1920 genişliğe kadar denendi. Eğerek sürüş yerçekimi yönüne göre yeniden yazıldı: ölü bölge 1,5°, tam direksiyon 30°, titreme filtresi, düz konum ayarı. tools/tilttest.mjs: 8 araç, iki pist, titrek ve 100 ms gecikmeli elle sert çarpma 0. Gerçek telefonda henüz denenmedi.
- 2026-12-28 10:26: Dilara'nın geri bildirimi: ◀'den ▶'ye parmak kaldırmadan kayınca sola gitmeye devam eden hata düzeltildi (dokunuşla yeniden üretildi); son basılan yön geçerli (telefon ve klavye). Rehber adımları 4 sn sonra kendiliğinden geçer, dokununca kapanır, bir kez gösterilir. Alçak yan ekranda çakışmalar giderildi. Eğmede tam direksiyon 26°. Kumanda çubuğu ölü bölgeden sonra yumuşak başlar.
- 2026-12-28 11:40: Garajda araç inceleme: parmakla/fareyle çevirme, yakınlaştırma, açılan kapı, kaput ve bagaj, iç mekân ve motor (8 araç).
- 2026-12-28 11:40: Görüntü yenilendi (Dilara'nın gönderdiği videodaki adımlar örnek alındı): sokak lambası ışık haritası, ıslak yolda düzlemsel yansıma, lamba halesi ve huzmesi, köprü ışıkları, şehir parıltılı gece göğü, yaprak kümeli ağaçlar, yeni vitrinler, daha doğal asfalt. Yayalar yenilendi, şehir kaldırımlarına da eklendi.
- 2026-12-28 11:40: Yol seçici (5 çıkış yolu, 4 yarış pisti), yeni havalar: Kapalı ve Fırtına (şimşek). Aracı kapatan hasar dumanı kaldırıldı.
- 2026-12-28 12:13: Dört motor (Poyraz RS spor, Karayel 700 sokak, Efe 500 klasik, Martı 125 skuter): sürücü, viraja yatma, sürücü gözü kamerası, türüne göre ses. Garajda Arabalar/Motorlar sekmesi, incelemede araçlar arası geçiş.
- 2026-12-28 12:13: Üç yeni araba (Tosbağa 63, Bozkır 1.6, Paşa L); bütün arabalarda yeni kaporta kesiti, çamurluk ağzı, tampon, ızgara, silecek, düzeltilmiş jantlar, garajda saydam cam ve iç mekân. Marka adı, logo ve birebir tasarım kullanılmadı.
- 2026-12-28 12:13: LED ışıklı garaj salonu; trafikte kuryeler ve motorlar; pencere derinliği, bina dibi ve araç altı temas gölgeleri, karlı yollar. 15 araç × 4 pist otomatik sürüş testi temiz.
- 2026-12-28 14:09: Motor sürücüsü yenilendi: virajda sarkar ve iç dizini açar, hızlanınca depoya yatar (pozlar arası yumuşak geçiş); deri tulum, koruyucular, kask ayrıntıları. Telefonda görüntü keskinliği artırıldı. Hareket sensörü verilmeyen uygulamada 📱 tuşu Chrome'da açma ekranını gösterir.

### 28.12.2026 15:03 · Boğaz suyu, kazalar ve yarış ayrıntıları
- [x] Yeni deniz (src/water.js): akıntı, kıyıda turkuaz ve köpük, güneş pırıltısı, dümen suyu, gece ışık yansımaları, lodosta sert dalga; Marmara'da demirli gemiler
- [x] İskeleye yanaşan vapurun yola taşması düzeltildi
- [x] Kaza sistemi (src/crash.js): motordan düşme, ölüm, arabada takla ve hurda; ağır çekim ve kaza kamerası; ayarlardan kapatılabilir
- [x] Rüzgâr çekişi, kıl payı geçiş, mükemmel kalkış, tek teker
- [x] Hareket izni geç gelince eğmenin kapanması düzeltildi; uygulama içi için kaydırarak direksiyon
- [ ] Gerçek telefonda eğme, su ve kare hızı denemesi
- [ ] Sıradaki: lastik aşınması ve pit stop, tekrar izleme, podyum, sıralama turu, yarış bayrakları

### 28.12.2026 15:59 · Hassasiyet araştırması
Karşılaştırılanlar: SuperTuxKart (kaynak kodu: tuşla tam direksiyon ~0,23 sn, bırakınca 0,1 sn; eğmede tam direksiyon yaklaşık 20°, varsayılan ayarlardan hesaplandı), HexGL (kaynak kodu: ölü bölgesiz, doğrusal eğme), BeamNG (direksiyon filtresi), GRID Autosport (Eğme ve Eğme Pro, ölü bölge, doğrusallık), Real Racing 3 (direksiyon ve fren yardımı).
Boğaz GT, 100 km/s ölçümü (tools/steertest.mjs):

| | önce | sonra |
|---|---|---|
| tuşa basınca %90 dönüş | 483 ms | 317 ms |
| telefonu eğince %90 dönüş | 517 ms | 300 ms |
| bırakınca toparlanma | 483 ms | 283 ms |
| 4° eğimde dönüş | 1,8°/sn | 3,4°/sn |

- [x] src/steer.js: yeni tuş direksiyonu, şerit yardımı; araç ağırlığına göre çeviklik
- [x] Eğme: 21°'de tam direksiyon, 1° ölü bölge, yarış başında kendiliğinden düz konum, Rahat/Normal/Pro, ortada yumuşaklık, düz kalan ufuk
- [x] Yarışta viraj freni yardımı
- [ ] Oransal gaz ve fren (GRID'deki kaydırmalı gaz gibi), elle vites

### 28.12.2026 19:16 · Kademeli gaz ve elle vites
- [x] Kademeli pedal: basınca tam, parmak aşağı kaydıkça azalır; klavyede Z yarım gaz, kumandada tetik. Yarım gaz daha düşük hızda dengelenir
- [x] Elle vites (ayarlardan): ▲ ▼, E/Q, kumandada RB/LB; devir kesici, motor freni, mükemmel vites, yüksek devirde vites düşürme koruması. Elektrikli ve skuterde yok
- [x] tools/geartest.mjs
- [ ] Sıradaki: lastik aşınması ve pit stop, podyum

### 28.12.2026 20:06 · Grafik ve hız hissi
- [x] Kaportada canlı çevre yansıması (src/gfx.js): küçük küp doku, karede en çok bir yüz; vernik ve metalik katman; ortam haritasına zemin ve bina ufku
- [x] Asfalt: 512 px taş agregası, normal ve pürüzlülük haritası, çatlak, katran yaması, yağ lekesi
- [x] Gölgeler: araç ve ağaç gölgesi belirgin, gölge alanı kameranın önüne kayar ve titremez
- [x] Hızla açılan görüş açısı, hareket bulanıklığı (araç net), hız titreşimi; ikisi de ayarlardan kapanır
- [x] Yaylı süspansiyon. Hata düzeltildi: araba virajda içe yatıyordu, artık dışa yatıyor
- [x] Yoğun lastik dumanı, dişli lastik izi, yola vuran kısa far, yumuşak huzme
- [x] Kaza kamerası duvara ve denize girmiyor
- Ölçüm (yazılımsal çizici, 755x340 dokunmatik, orta): çizim 555 → 561, kare 307 → 318 ms. Bilgisayar düzeninde orta ayar yaklaşık %25 daha ağır
- [ ] Araç gövde modellerinin ayrıntısı, gerçek telefonda FPS ölçümü

### 28.12.2026 21:25 · Dilara'nın laptop kaydından çıkan düzeltmeler
- [x] Araba ayrıntısı: iç yapılı far ve stoplar, hacimli tamponlar, kaput ve bagaj çizgileri, düzgün cam fitili, Turbo Hatch'in görünmeyen stopları
- [x] Araç altı temas gölgesi, akşamüstü daha belirgin güneş gölgesi, akşam yanmaya başlayan pencereler
- [x] Neon kontrol noktası yerine çelik kafes yarış kapısı ve pankart
- [x] Burun buruna kalınca trafikteki araç geri çekilip yana kayıyor
- [x] Klavye uyarısı yalnızca hiç tuşa basılmadıysa çıkıyor; garaj ışığı kısıldı

### 28.12.2026 23:03 · Camlar, ağaçlar, insanlar
- [x] Cam arkasında iç mekân (cabinGlass): koltuklar, sürücü, direksiyon, torpido; trafik dahil bütün arabalarda, ek çizim çağrısı yok
- [x] Yaprak dokusu dal ve yaprak ölçeğinde, iki taç biçimi, kart tabanlı servi, çınar kabuğu, ışık geçirgenliği, rüzgârda sallanma
- [x] Yayalar: yüz, saç, mont, kot, ayakkabı çeşitleri (personMat)
- Ölçüm (yazılımsal çizici, orta): çizim çağrısı aynı; kare süresi telefon düzeninde %2-12, bilgisayar düzeninde %8-12 arttı

### 29.12.2026 01:47 · Büyük harita
- [x] Harita 1040 m kareden 1600 m kareye büyüdü (alan 2,4 kat, yol 20 km'den 43 km'ye); boyut artık `M.W` ile tek yerden değişir
- [x] Yeni bölgeler: Belgrad Ormanı, Polonezköy, Tarabya, Rumeli Feneri, Eyüpsultan, Bayrampaşa, Topkapı surları, Bakırköy, Ataşehir, Çamlıca, Kozyatağı, Maltepe, Bostancı
- [x] Yeni yapılar (`src/newlands.js`): Yavuz Sultan Selim Köprüsü (eğik askılı), Çamlıca Kulesi, stadyum, kara surları, iki deniz feneri, Prens Adaları, sınır korkuluğu
- [x] 3 yeni pist (Büyük Boğaz Turu, Belgrad Ormanı, Marmara Sahili), 4 yeni çıkış yolu, 6 trafik döngüsü, 5 istasyon, 3 radar, 2 drift bölgesi, 34 nazar boncuğu
- [x] Düzeltildi: çimen maskesi kuzey-güney ters düşüyordu; eğik kıyıda sahil yolu daralıyordu; 560 m sınırı oyuncuyu geri ışınlıyordu; `lastGood` önceki sürüşten kalıyordu
- [x] Uzaktaki ayrıntı çizilmez (`lodAt`), köşe verisi sıkıştırıldı (`compact`), GB tipli dizi kullanır
- Ölçüm (yazılımsal çizici, orta): telefon düzeninde kare süresi eskiyle aynı ya da biraz düşük, bilgisayar düzeninde yaklaşık %10 yüksek; yükleme yaklaşık 1 sn uzadı; JS belleği 340 MB

### 29.12.2026 02:59 · Gerçek referanslara göre İstanbul ve özellik testi
Referans: Wikimedia Commons fotoğraflarına bakılarak oran, renk ve malzeme yeniden çizildi (fotoğraf dokusu kullanılmadı, hepsi prosedürel).
- [x] Yavuz Sultan Selim Köprüsü: tepede yaklaşan üçgen kesitli beton bacaklar, koyu çelik gövde, beyaz yelpaze askılar, tabliyeye inen ana kablo
- [x] Kara surları: küçük kireçtaşı + beş sıra tuğla hatılı dokusu, yer yer yıkık burçlar, dış sur, bostanlar, mermer Altın Kapı (Yedikule)
- [x] Rumeli Feneri (iki kademeli sekizgen, 30 m) ve Anadolu Feneri (silindir, 19 m)
- [x] Belgrad Ormanı ve Polonezköy: uzun gövdeler, kapanan taç, sonbahar tonları, yaprak örtüsü, çalılar, düşen yapraklar, ahşap levha; bordür ve lamba yok
- [x] Bakırköy, Bayrampaşa, Zeytinburnu cepheleri (facC yeni kaplama, facD 1970-90 mozaik apartman)
- [x] `src/haze.js`: yere yakın pus, semte göre yoğunluk, güneşe doğru aydınlanma
- [x] `tools/featuretest.py`: 39 özelliği çalıştırıp ölçer
- [x] Düzeltildi: çimende kaldırım kabartması, ıslak çimenin ayna gibi parlaması, köprü tabliyesinden geçen kıyı taşı şeridi, güneşe karşı kaportada aşırı parlama
- Oyun alanı küçültülmüş ölçektedir: köprü ve kuleler gerçek boyunun yaklaşık üçte biri
- Ölçüm (yazılımsal çizici, orta): telefon düzeninde kare süresi yaklaşık %5, bilgisayar düzeninde yaklaşık %5 arttı; bellek ve yükleme benzer. Gerçek cihazda FPS ölçülmedi.

### 29.12.2026 03:32 · Kaza hassasiyeti ve rozetler
- [x] Kaza hassasiyeti (Ayarlar): Kapalı, Hafif, Dengeli (varsayılan), Gerçekçi. Eşikler `src/crash.js` içinde, engele dik çarpma hızına göre
- [x] Ağır kazadan sonra "Kaldığın yerden devam" (Gerçekçi seviyede yarış ve zamana karşı hariç)
- [x] 27 rozet (`src/badges.js`): sürüş, ustalık, yarış ve görev, keşif; ₺ ödülü, ilerleme çubuğu, açılınca kart
- Yayın için fikirler: çevrimiçi skor ve hayalet yarışı, günlük giriş ödülü, tekrar izleme ve paylaşım, pist editörü, ana ekrana kurulum (PWA), hata ve FPS raporu, gizlilik metni

### 29.12.2026 05:00 · Kurye, drift yarışması, kaplama, arabalı vapur, iki kişilik yarış
- [x] Kurye Vardiyası (`src/courier.js`): 150 sn vardiya, teslimatla uzar; paket sağlamlığı, sıcak teslimat serisi, kendi skor tablosu. Hedefler hep aynı yakada (Node testiyle 60 vardiya)
- [x] Drift Yarışması (`src/driftcup.js`): açı × hız puanı, zincir çarpanı, virajda çift puan, çarpınca zincir yanar
- [x] Kaplama ve plaka (`src/livery.js`): 7 desen boya gölgelendiricisinde çizilir (ek doku ve çizim çağrısı yok), desen parçaya sabittir; plaka Türkiye biçimine göre denetlenir
- [x] Arabalı vapur (`src/carferry.js`): Sirkeci–Harem, serbest sürüşte. Araç vapurdayken fizik çalışmaz, yol boyunca taşınır; "Geç" düğmesi ve güverte görünümü var
- [x] İki kişilik yarış (`src/duo.js`): iki ayrı görüntü çizilir, bu yüzden bu modda bloom, canlı yansıma ve ıslak yol yansıması kapalıdır. İnternet üzerinden değildir (sunucu ister)
- Ölçüm (yazılımsal çizici, orta): kare süresi önceki sürümle aynı (fark %5 içinde), bellek 283 → 311 MB, dosya 1,53 MB. Gerçek cihazda FPS ölçülmedi.
- [x] 31 rozet; `server/worker.js` yeni tabloları tanır; `tools/modetest.mjs` ve `tools/modefeat.py` testleri
- [x] Düzeltildi: farlar yol seviyesinin altındaki açık renkli yüzeyleri aşırı aydınlatıyordu; atölyede araç bulanık görünüyordu; aynı anda iki görünüm ayarı değişince ilki kayboluyordu

### 30.12.2026 03:22 · Seviyeler, sürüş hissi, görüntü
- [x] Seviyeler (`src/levels.js`): 5 lig, 30 bölüm, 6 yarış türü, 3 yıldız; üst üste kaybedince rakipler en çok %6 yavaşlar
- [x] Sürücü seviyesi (`src/driver.js`): TP, 50 seviye, ₺ / kaplama / araç ödülü. Eski oyuncunun ilerlemesi TP'ye çevrilir, açık hiçbir şey kilitlenmez
- [x] Yarış akışı: başlangıçta tanıtım kamerası, start ışıkları, 5 rakip ve arkadan başlama, sıra değişimi, son tur, bitişte çember kamera, konfeti, TP dökümlü sonuç ekranı
- [x] Yarışlar trafiğe kapalı, kırmızı ışık cezası varsayılan olarak kapalı (ikisi de Ayarlar'dan açılır)
- [x] Fizik: yük aktarımı, hız arttıkça ağırlaşan direksiyon ve yere basma, vites geçişinde güç kesintisi, motor freni, güçlü araçlarda gazla arka kayması, kaldırımda tutuş kaybı
- [x] His: ivmeyle uzaklaşıp yaklaşan ve viraja bakan kamera, hafif yatış, kaldırım sarsıntısı, telefon ve kumanda titreşimi
- [x] Motor sesi yeniden yazıldı: silindir sayısına göre ateşleme sesi (V8, V12, boksör, tek silindir, elektrikli), turbo, gaz kesince patlama, yandaki rakibin sesi (sağ-sol, Doppler)
- [x] Görüntü: vitrinlerin arkasında gerçek derinlikli 8 dükkân türü (`src/shopfront.js`), temas gölgesi ve güneş huzmeleri (`src/ao.js`, bilgisayarda), gün ışığı dengesi, karbon kanat ve difüzör
- [x] Düzeltildi: geri sayımda rakipler geri gidip oyuncuyu itiyordu; mola ekranındaki "Yeniden başla" kariyer etkinliğini kaybediyordu; rozet kartı sonuç ekranını kapatıyordu
- Ölçüm (yazılımsal çizici, orta): kare süresi önceki sürümle aynı (telefon düzeninde %1-6 daha hızlı, bilgisayarda -%5 ile +%8). Gerçek cihazda FPS ve sesin kulağa gelişi denenmedi.
- Testler: `tools/leveltest.mjs`, `tools/stagetest.py`

### 30.12.2026 12:58 — Hızlı açılış ve menü düzeltmeleri
- Menü yalnız garajın gölgelendiricilerini bekler (145 → 50 program); şehir menü açıkken arka planda derlenir.
- Canlı yansıma aracın ışıklarını da gizlediği için şehir iki kez derleniyordu; düzeltildi (yarışta 253 → 133 program).
- Kare hızı düşünce parlama ve gölge kısılırken yeniden derleme yok, yarış ortasında donma kaynağı kalktı.
- Ayarlar'da "Açılış" satırı: menünün ve şehrin kaç saniyede hazır olduğu.
- Dar pencerede araç kartı taşmıyor; kilitli düğme gri, mod değişince yazısı güncelleniyor.

### 30.12.2026 15:13 — Hata taraması
- Sekme/uygulama arka plana gidince oyun mola veriyor, kaydediyor ve ses susuyor.
- Esc önce üstteki pencereyi kapatıyor (ayarlar açıkken yarış arkadan başlamıyor).
- Yan telefonda mola penceresi taşmıyor; ipucu yazısı ve start ışıkları başka öğelerin altında kalmıyor.
- Drift başlarken önceki yarışın sıralaması görünmüyor.
- Bozuk/eski kayıtla açılıyor; ekran kartı bağlantısı koparsa "Oyunu yeniden aç" penceresi çıkıyor.
- Test: `tools/robusttest.py` (17 kontrol)

### 30.12.2026 16:27 — Kilit yok, garajda serbest inceleme
- Kural: hiçbir araç, bölüm ya da kulüp kilitli değil. TP, yıldız, seviye, ₺ ve patron primi yalnız ödül.
- Garajda çevirme: sürükleme, ⟲ ⟳ düğmeleri, ok tuşları / A-D, dokunmatik yüzeyde iki parmak. Dokunduktan sonra araç kendi kendine dönmez.
- Düzeltildi: dik telefonda İncele'de kamera duvarın arkasına düşüyor, araç görünmüyordu.
- Test: `tools/garagetest.py` (20 kontrol)
