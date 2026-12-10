<p align="center"><img src="assets/banner.png" alt="letmereach" width="100%"></p>

<p align="center"><b>Türkçe</b> · <a href="README.en.md">English</a></p>

# letmereach

Google Maps üzerinden müşteri / işletme bulma aracı. Kendi Google Maps API anahtarınla çalışır.

Ne yapar:

1. **Google Maps'te arar.** Resmi Places API (New) Text Search ile "kafe Kadıköy İstanbul" gibi sorguları çalıştırır, sayfaları dolaşır, aynı işletmeyi birden fazla sorguda bulursa tekilleştirir.
2. **İşletme bilgilerini alır.** İsim, kategori, adres, telefon, web sitesi, Google puanı, yorum sayısı ve Maps linki gelir.
3. **Web sitesini tarar.** Ana sayfa ile iletişim ve hakkımızda sayfalarından e-posta, telefon, WhatsApp, Instagram, Facebook, LinkedIn (şirket ve kişi), X, TikTok ve YouTube linklerini çıkarır.
4. **LinkedIn'de karar vericiyi bulmanı kolaylaştırır.** Her işletme için `site:linkedin.com/in (owner OR founder OR kurucu ...) "İşletme Adı"` şeklinde hazır bir Google arama linki üretir. LinkedIn'e hiçbir şekilde istek atmaz, giriş yapmaz, kazıma yapmaz.
5. **Satış fırsatlarını işaretler.** "Web sitesi yok", "site açılmıyor", "düşük puan", "az yorum" gibi sinyallerle her işletmeye bir fırsat puanı verir ve listeyi buna göre sıralar.
6. **Excel / Google Sheets'e hazır CSV ve JSON** dosyası üretir.

Ekstra paket kurulumu gerekmez. Sadece Node.js yeterli.

---

## 1. Google Maps API anahtarı alma

1. Google Cloud'da bir proje aç ve **faturalandırma hesabı bağla**: https://console.cloud.google.com/projectselector/billing
   (Aylık ücretsiz kota var, aşağıdaki "Maliyet" bölümüne bak. Faturalandırma bağlı değilse API çalışmaz.)
2. **Places API (New)** servisini aç: https://console.cloud.google.com/apis/library/places.googleapis.com, ardından **Enable** butonuna bas.
3. **Keys & Credentials** sayfasına git: https://console.cloud.google.com/projectselector/google/maps-apis/credentials
4. **Create credentials > API key** seç. **API restrictions** kısmında sadece **Places API (New)** seçili kalsın ve **Create**'e bas.
5. Anahtarı kopyala.

> Güvenlik: Anahtarı kimseyle paylaşma, GitHub'a yükleme (`.env` zaten `.gitignore` içinde). Kısıtlanmamış bir anahtar tüm Maps servislerini çağırabilir ve kötüye kullanımda fatura sana çıkar. İstersen Cloud Console'da **Application restrictions** ile anahtarı kendi IP adresine de kilitleyebilirsin.

## 2. Kurulum

Gereksinim: **Node.js 20.12 veya üzeri** (`node --version` ile kontrol et).

```bash
git clone https://github.com/pandnyr/letmereach.git
cd letmereach
cp .env.example .env
```

`.env` dosyasını aç ve anahtarını yaz:

```
GOOGLE_MAPS_API_KEY=AIza...
```

İstersen `letmereach` komutunu her yerden çalıştırmak için:

```bash
npm link
```

`npm link` yapmazsan, aşağıdaki komutlarda `letmereach` yerine `node src/cli.js` yaz.

## 3. Kullanım

### Önce plan gör (ücretsiz, API'ye istek atmaz)

```bash
letmereach search "kafe" --city İstanbul --areas "Kadıköy,Beşiktaş,Şişli" --dry-run
```

Kaç sorgu çalışacağını, en fazla kaç istek harcanacağını ve hangi Google fiyat kalemine (SKU) girdiğini gösterir.

### Arama yap

```bash
letmereach search "kafe" --city İstanbul --areas "Kadıköy,Beşiktaş,Şişli"
```

30 istekten fazla harcayacak bir aramada onay sorar. Onay sormadan çalıştırmak için `--yes` ekle.

### Diğer örnekler

```bash
# Web sitesi OLMAYAN kuaförler (web ajansları için)
letmereach search "kuaför" --city Ankara --website none

# Puanı 4'ün altında olan, en az 20 yorumlu restoranlar (itibar yönetimi için)
letmereach search "restoran" --city İzmir --max-rating 3.9 --min-reviews 20

# Yurt dışı: İngilizce sonuç, İngiltere bölgesi
letmereach search "dental clinic" --city London --lang en --region GB

# Birden fazla sorgu
letmereach search "emlak ofisi" "gayrimenkul danışmanlığı" --city Antalya

# Sadece Google place type'ı "gym" olanlar
letmereach search "spor salonu" --city Bursa --type gym --strict-type

# Daha ucuz mod: sadece isim, adres, Maps linki (web/telefon/puan yok)
letmereach search "kafe" --city Eskişehir --mode lite

# Her hafta çalıştır, sadece yeni çıkan işletmeleri al
letmereach search "kafe" --city İstanbul --areas Kadıköy --skip-seen
```

### Kampanya dosyası ile

Sık kullandığın aramaları JSON dosyası olarak kaydedebilirsin. `campaigns/` klasöründe iki örnek var:

```bash
letmereach run campaigns/ornek-kafeler.json --dry-run
letmereach run campaigns/ornek-kafeler.json
```

Komut satırına verdiğin bayraklar kampanya dosyasındaki ayarları ezer. Örneğin `run kampanya.json --max 20` kullanabilirsin.

| Alan | Açıklama |
|---|---|
| `name` | Çıktı dosyasının adı |
| `queries` | Arama kelimeleri listesi |
| `city` | Şehir (her sorguya eklenir) |
| `areas` | İlçe / semt listesi. Her sorgu her ilçe için ayrı çalışır |
| `maxPerQuery` | Sorgu başına en fazla sonuç (1-60) |
| `mode` | `full` (varsayılan) ya da `lite` |
| `enrich` | Web sitesi taraması (`true` / `false`) |
| `type`, `strictType` | Google place type ve sadece o türe filtreleme |
| `language`, `region` | Sonuç dili ve ülke kodu (`tr`, `TR`) |
| `filters.minRating` / `maxRating` | Puan aralığı |
| `filters.minReviews` / `maxReviews` | Yorum sayısı aralığı |
| `filters.website` | `any`, `required` (sitesi olanlar), `none` (sitesi olmayanlar) |
| `filters.onlyOperational` | Kapalı işletmeleri ele (varsayılan `true`) |
| `skipSeen` | Daha önce bulunanları atla |
| `sort` | `score`, `rating`, `reviews`, `none` |
| `concurrency` | Aynı anda taranan site sayısı |
| `outDir` | Çıktı klasörü |

### Tüm seçenekler

```bash
letmereach --help
```

## 4. Çıktı

Her çalıştırmada `output/` klasörüne iki dosya yazılır: `<isim>-<tarih>.csv` ve `<isim>-<tarih>.json`. CSV dosyası Türkçe karakterler bozulmadan Excel'de ve Google Sheets'te açılır.

| Kolon | Açıklama |
|---|---|
| `name`, `category`, `address` | İşletme adı, Google kategorisi, adres |
| `phone` | Google'daki telefon |
| `website` | Google'daki web sitesi |
| `email` | Sitede bulunan en olası e-posta (sitenin kendi alan adındakiler önce) |
| `all_emails`, `site_phones` | Sitede bulunan tüm e-postalar ve `tel:` linkleri |
| `whatsapp`, `instagram`, `facebook`, `twitter`, `tiktok`, `youtube` | Sitedeki sosyal medya linkleri |
| `linkedin_company`, `linkedin_person` | Sitede LinkedIn şirket / kişi linki varsa |
| `linkedin_search` | Karar vericiyi bulmak için hazır Google arama linki |
| `rating`, `review_count` | Google puanı ve yorum sayısı |
| `opportunity_score`, `opportunity_signals` | Fırsat puanı ve sinyalleri |
| `maps_url` | Google Maps linki |
| `site_status` | `ok`, `no_website`, `timeout`, `error_404` gibi değerler |
| `business_status` | `OPERATIONAL` vb. |
| `query`, `place_id`, `lat`, `lng`, `found_at` | Hangi sorguda bulunduğu, Google ID, konum, bulunma zamanı |

### Fırsat sinyalleri

| Sinyal | Puan | Anlamı |
|---|---|---|
| `web_sitesi_yok` | 3 | Google'da web sitesi yok |
| `site_acilmiyor` | 3 | Site hata veriyor ya da açılmıyor |
| `ucretsiz_site_altyapisi` | 2 | Wix ücretsiz alt alan adı, business.site, blogspot gibi |
| `dusuk_puan` | 2 | Puan 4.0'ın altında |
| `https_yok` | 1 | Site `http://` ile açılıyor |
| `az_yorum` | 1 | 20'den az yorum |
| `instagram_yok` | 1 | Sitede Instagram linki yok |
| `email_bulunamadi` | 0 | Sitede e-posta bulunamadı (bilgi amaçlı) |

Puan sadece sıralama içindir. Hangi sinyalin senin için önemli olduğu sattığın hizmete göre değişir. Web ajansıysan `web_sitesi_yok`, itibar yönetimi yapıyorsan `dusuk_puan` önemlidir. Bu durumda `--website none` veya `--max-rating` filtreleriyle direkt o kitleyi çekebilirsin.

## 5. Maliyet

Her **sayfa** 1 istektir. Bir sayfada en fazla 20 sonuç gelir. Google bir sorgu için en fazla 60 sonuç (3 sayfa) verir.

| Mod | Google SKU | Aylık ücretsiz | Sonrası (1.000 istek başına) | Gelen alanlar |
|---|---|---|---|---|
| `full` | Text Search Enterprise | 1.000 istek | ~35 $ | isim, adres, link, tür, **web, telefon, puan, yorum** |
| `lite` | Text Search Pro | 5.000 istek | ~32 $ | isim, adres, link, tür |

Örnek: 2 sorgu × 5 ilçe × 60 sonuç = 10 sorgu × 3 sayfa = **en fazla 30 istek**. `full` modda aylık 1.000 ücretsiz istekle bu aramayı yaklaşık 33 kez yapabilirsin (en fazla ~20.000 sonuç; tekrar eden işletmeler tekilleştirildiği için gerçek sayı daha az olur).

Web sitesi taraması Google'a istek atmaz ve ücretsizdir.

> Fiyatlar Google'ın fiyat sayfasından (Aralık 2026) alındı ve değişebilir. Güncel fiyatlar: https://developers.google.com/maps/billing-and-pricing/pricing . Sürpriz fatura yaşamamak için Cloud Console'da **bütçe uyarısı** kur ve Places API (New) için **günlük kota sınırı** belirle.

## 6. İpuçları

- **60 sonuç sınırını aşmak için `--areas` kullan.** "kafe İstanbul" en fazla 60 sonuç verir. Ama 10 ilçeye bölünce 600'e kadar sonuç alabilirsin.
- **Sorgu yazımı önemli.** Google'da nasıl arıyorsan öyle yaz: "kafe", "kahve dükkanı", "kahve kavurma" gibi farklı varyasyonlar farklı işletmeleri getirir.
- **`--type` için geçerli türler:** https://developers.google.com/maps/documentation/places/web-service/place-types (Table A)
- **Haftalık rutin:** Aynı aramayı `--skip-seen` ile çalıştırırsan sadece yeni açılan ya da yeni listelenen işletmeler gelir. Görülenler `data/seen.json` dosyasında tutulur.
- **Önce küçük dene:** `--max 20` ve tek ilçeyle başla, çıktıyı kontrol et, sonra büyüt.

## 7. Yasal not

Bu araç herkese açık bilgileri toplar. Bu bilgilerle kurduğun iletişimden sen sorumlusun. Türkiye'de ticari e-posta, SMS ve arama göndermeden önce KVKK, 6563 sayılı Kanun ve İYS kurallarını, yurt dışında da o ülkenin kurallarını (GDPR, CAN-SPAM vb.) kontrol et. Google Maps verisinin saklanması ve kullanımı Google Maps Platform Hizmet Şartları'na tabidir: https://cloud.google.com/maps-platform/terms

## 8. Geliştirme

```bash
npm test
```

Testler gerçek Google API'sine istek atmaz. Sahte bir Places API ve sahte web siteleri sunan yerel bir sunucu kullanır. Sayfalama, tekilleştirme, filtreler, site taraması ve CSV çıktısı uçtan uca test edilir.

```
src/
  cli.js       komut satırı, plan, akış, çıktı
  places.js    Places API (New) Text Search istemcisi, sayfalama, hata mesajları
  enrich.js    web sitesi taraması
  extract.js   e-posta, telefon, sosyal medya ve iletişim sayfası çıkarma
  lead.js      satır yapısı, LinkedIn arama linki, fırsat sinyalleri, filtreler
  csv.js       CSV yazıcı
  util.js      .env okuma, eşzamanlılık, seen.json
campaigns/     örnek kampanya dosyaları
assets/        banner (SVG kaynağı + PNG)
test/          testler
```

Lisans: MIT
