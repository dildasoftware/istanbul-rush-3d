# İstanbul Rush 3D

İstanbul'da geçen, tarayıcıda çalışan 3D araba oyunu. Telefonda ve bilgisayarda kurulum gerekmeden oynanır.

**Oyna:** `docs/index.html` dosyasını tarayıcıda aç ya da GitHub Pages linkini kullan.

![İstanbul Rush 3D ekran görüntüleri](docs/ekran.jpg)

## Neler var?

- **Harita:** Boğaz'ın iki yakası (Avrupa ve Anadolu), iki asma köprü (15 Temmuz Şehitler ve Fatih Sultan Mehmet), sahil yolları ve sokak ızgarası.
- **Şehir:** Yaklaşık 3.500 bina, sokak boyunca bitişik nizam diziliyor. Balkonlar, cumbalar, kat silmeleri, kiremit çatılar, çatılarda güneş panelleri ve su depoları var. Levent'te cam gökdelenler duruyor. Oyun alanının dışında şehir, Boğaz'dan tepelere doğru yükseliyor ve tepelerde camiler görünüyor.
- **Simge yapılar:** Sultanahmet ve Çamlıca camileri (kubbe, yarım kubbe, minare ve şerefeler), Galata Kulesi, Kız Kulesi, su üstündeki Ortaköy Camii, vapur iskeleleri ve dev Türk bayrağı. Suda vapurlar, gökyüzünde martılar dolaşıyor.
- **5 araç:** Boğaz GT, Sarı Taksi, Kartal SUV, Anadolu 74 ve Turbo Hatch. Her birinde 6 boya seçeneği var. Kemerli çamurluklar, ışın izlemeyle gövdeye oturtulan farlar, stoplar ve 34 plakalar, jantlar, fren diskleri, kaliperler ve egzozlar modellendi.
- **5 mod:**
  - Serbest Sürüş: hız radarları, drift bölgeleri ve 20 gizli nazar boncuğu var.
  - Yarış: Boğaz Turu (3 rakip, 2 tur, iki köprü)
  - Zamana Karşı
  - Taksi Görevi: yolcu alıp zamanında bırakıyor, ₺ kazanıyorsun.
  - Polis Kovalamacası: aranma seviyesi zamanla yükseliyor. Polisten 150 m uzaklaşıp izini kaybettirirsen kaçıyorsun, durursan yakalanıyorsun.
- **Ekonomi ve Tuning Atölyesi:** Her etkinlik ₺ kazandırıyor. Bu parayla motor, turbo/nitro, lastik ve fren yükseltmesi alınıyor (her biri 3 seviye). Neon alt ışık, jant rengi ve cam filmi ücretsiz.
- **Garaj:** Softbox ışıklı, yansımalı zeminli stüdyo.
- **Fizik:** Bisiklet modeli, yanal tutuş, el freniyle drift, nitro, 6 vites, gövde yalpalaması, yağmurda ve karda azalan tutuş. Binalara, ağaçlara ve araçlara çarpma var.
- **Atmosfer:** Gün batımı, gündüz ve gece seçenekleri. Gece pencereler yanar, köprü LED'leri renk değiştirir, sokak lambaları yola ışık düşürür. Hava açık, yağmurlu (ıslak asfalt) ya da karlı olabilir.
- **Görüntü:** ACES tone mapping, yumuşak gölgeler, emissive bloom, normal ve roughness haritaları, sahte ambient occlusion, FXAA, sinematik renk ayarı ve vinyet. Nitroda radyal hız bulanıklığı, gece far huzmeleri var. Kare hızı düşerse çözünürlük kendiliğinden ayarlanıyor.
- **Diğer:** Prosedürel motor sesi, lastik sesi, rüzgar, yağmur, çarpma ve korna sesleri. Lastik izi, duman, su sıçraması ve kıvılcım efektleri. Trafik, mini harita ve yön oku.

Dış model veya doku dosyası yok. Her şey kodla üretiliyor: Three.js geometrisi ve canvas dokuları.

## Kontroller

| | Klavye | Telefon |
|---|---|---|
| Gaz / fren-geri | W / S (oklar) | GAZ / FREN |
| Direksiyon | A / D | ◀ ▶ |
| El freni (drift) | Boşluk | EL FRENİ |
| Nitro | Shift | NİTRO |
| Kamera | C | 🎥 |
| Korna | H | |
| Yola dön | R | |
| Mola | P / Esc | ❚❚ |

Oyun kumandası da çalışır: RT gaz, LT fren, sol çubuk direksiyon, A el freni, B nitro, Y kamera.

## Geliştirme

```bash
npm install
npm run build   # docs/index.html üretir (tek dosya, tüm oyun içinde)
```

Kaynak kod `src/` altında:

| Dosya | İçerik |
|---|---|
| `map.js` | Harita verisi, çarpışma için işaretli mesafe alanı (SDF), rotalar |
| `world.js` | 3D dünya |
| `carmodel.js` | Araç modelleri |
| `vehicle.js` | Fizik |
| `traffic.js` | Trafik ve rakip yapay zekâsı |
| `game.js` | Oyun döngüsü ve modlar |
| `ui.js` | Arayüz |
| `audio.js` | Ses |

## GitHub Pages

Repo ayarlarında **Settings → Pages → Branch: `main`, klasör: `/docs`** seçilirse oyun `https://dildasoftware.github.io/istanbul-rush-3d/` adresinde yayınlanır.

## Çevrimiçi skor tablosu (isteğe bağlı)

Oyun her zaman yerel skor tablosunu tutar (menüde **🏆 Skor tablosu**). Herkesin skorunu görmek için `server/` klasöründeki küçük Cloudflare Worker'ı kendi hesabına kurabilirsin:

```bash
cd server
npx wrangler login
npx wrangler d1 create istanbul-rush          # çıkan database_id değerini wrangler.toml'a yaz
npx wrangler d1 execute istanbul-rush --remote --file=schema.sql
npx wrangler deploy                           # https://istanbul-rush-scores.<hesabın>.workers.dev
```

Sonra oyunda **🏆 Skor tablosu → Sunucu** alanına bu adresi yaz. Not: Claude içindeki önizleme dış sunuculara bağlanamaz; çevrimiçi tablo GitHub Pages sürümünde çalışır.
