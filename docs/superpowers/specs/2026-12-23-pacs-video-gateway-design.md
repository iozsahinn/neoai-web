# PACS'tan video akışı ve Kurepa ağacına AI bağlantısı

**Durum:** Onaylandı (2026-12-23).
"(Karar)" ile işaretli maddeler proje sahibinin sözü değil, tasarımı yazanın önerisidir.

## Amaç ve neden

LUS videoları gerçek hastanedeki gibi PACS'ta (Orthanc) dursun. Bir aracı modül videoları PACS'tan alıp SSD'ye koysun ve erişim linkini backend'e versin. Backend linki ekrana ve AI modülüne iletsin, ikisi de videoyu SSD'den okusun.

- **Bu mimarinin nedeni:** büyük veri backend'in üzerinden geçmesin.
- **AI tarafında öncelik:** Kurepa karar ağacının AI çıktısıyla çalışması.

## Hedefler

1. Altı LUS videosu Orthanc'ta geçerli DICOM kaydı olarak durur.
2. Doktor muayeneyi açınca videolar PACS'tan gelir. Ekran yerel kopya kullanmaz.
3. AI modülü aynı linklerden MP4 okur ve ağacın 8 düğümü için olasılık döndürür.
4. Karar ağacı sayfası bu olasılıkları gösterir.
5. Ultrason akışında Google Cloud kullanılmaz ve backend `gcp-key.json` olmadan açılır.

**Hedef dışı**
- Gerçek AI modeli. Geliştirme aşamasında olduğu için yerine mock modül yazılır.
- Nabız oksimetresi ve EKG akışları.
- HL7/Mirth bağlantısı ve gerçek hastane PACS'ına bağlanma.
- Ekrandan video yükleme.

**Olmaması gerekenler**
- Video verisinin backend'den geçmesi.
- Orthanc'ın tarayıcıya veya AI modülüne açılması.
- Mock sonucun gerçek AI sonucu gibi görünmesi.

## Yaklaşımlar

| Yaklaşım | Artısı | Eksisi |
|---|---|---|
| Backend videoyu aktarır | Tek giriş noktası, hazır yetki kontrolü | Büyük veri backend'den geçer |
| Ekran ve AI doğrudan Orthanc'a bağlanır | Az kod | Orthanc dışarı açılır, AI modülü DICOM'a bağımlı kalır |
| **Aracı modül + SSD (proje sahibinin seçimi)** | Backend yalnızca link taşır, PACS kapalı kalır | Yeni bir servis; dosya erişimini ayrıca korumak gerekir |

**Videonun çekilme zamanı:** Doktor muayeneyi açınca (proje sahibinin seçimi). PACS'a kayıt düşünce otomatik çekmek, açılmayacak muayenelerle de SSD'yi doldururdu.

## Mimari

```
Yükleme betiği ──DICOM──> Orthanc
                             │ DICOM
                             ▼
Backend ──"muayeneyi hazırla"──> Aracı modül ──MP4──> SSD
   ▲  ◄────────linkler──────────     │
   │                                 └─ linkten okuma ─> Ekran, AI modülü
   ├──linkler──> Ekran
   └──linkler──> AI modülü ──8 olasılık──> Backend ──> Kurepa ağacı
```

### 1. Orthanc
- `backend/docker-compose.yml` içine eklenir. Kalıcı volume'u ve şifresi olur.
- Portları `8043` (web) ve `4243` (DICOM) (Karar). `8042` ve `4242` şu an `saglik-test-ortami` projesindeki `mock_pacs` tarafından kullanılıyor; ona dokunulmaz.
- Portlar yalnızca `127.0.0.1`'e açılır.

### 2. Yükleme betiği
- Python ve `pydicom` ile yazılır. MP4'ü yeniden sıkıştırmadan DICOM içine koyar: Ultrasound Multi-frame, transfer syntax `1.2.840.10008.1.2.4.102`.
- Eşleme:

| DICOM alanı | Değer |
|---|---|
| PatientID | `PT-1001` |
| AccessionNumber | `Exam_1001` |
| StudyInstanceUID | Muayenenin değişmez kimliği |
| StudyDate, StudyTime | Muayene tarihi |
| SeriesDescription | Bölge, `R1`–`R6` |

- `PT-1001` için 3, `PT-1002` için 2 muayene yükler (Karar). Elimizde 6 farklı video olduğu için her muayene aynı altı videoyu kullanır.
- Kimlikler sabit üretilir, bu yüzden betik tekrar çalışınca kopya oluşmaz.
- Kaynak MP4'ler `neoai-frontend/src/data/` klasöründen betiğin klasörüne taşınır.

### 3. Aracı modül (`pacs_gateway/`)
- Python ve FastAPI (Karar): AI modülüyle aynı dil, `pydicom` hazır.
- Yalnızca backend'in çağırdığı uçlar, ortak bir servis anahtarı ister:
  - `GET /patients/{patientId}/studies`: PACS'taki muayene listesi.
  - `POST /studies/{studyUid}/prepare`: videoları SSD'ye koyar, linkleri döner.
- Tarayıcı ve AI modülü için:
  - `GET /files/{studyUid}/{bölge}.mp4?expires=…&signature=…`: aralıklı okumayı (HTTP Range) destekler. Ekran kareleri video içinde atlayarak çıkardığı için bu şarttır.
  - Aynı biçimde `{bölge}.jpg`: listedeki küçük resim için ilk kare.
- Linkler HMAC ile imzalanır ve 60 dakika geçerlidir (Karar). Süre dolunca ekran yeni link ister.
- Dosya önce geçici adla yazılır, tamamlanınca asıl adını alır. Aynı muayene iki kez istenirse bir kez indirilir.
- 24 saat kullanılmayan kopyalar silinir (Karar). Silinen kopya bir sonraki açılışta PACS'tan yeniden gelir.
- SSD, geliştirme ortamında bir Docker volume'udur.
- Linkte tek bir dış adres kullanılır. Docker içindeki AI modülü bu adrese erişemezse backend ona iç adresli linki verir; imza adresi değil yolu kapsar.

### 4. Backend
- Yeni `pacs/` paketi aracı modülü çağırır. `ExaminationVideoListingController` GCS yerine bunu kullanır:
  - `GET /api/v1/examinations/{patientId}`: muayene listesi.
  - `GET /api/v1/examinations/{patientId}/{examinationId}`: videoları hazırlar, linkleri döner.
- Hasta numarası uçlarda `Long` yerine metin olur (`PT-1001`).
- `us_examinations` tablosuna `study_instance_uid` eklenir. Link veritabanına yazılmaz, çünkü süresi dolar.
- Muayene listesinin kaynağı PACS'tır. Analiz başlarken muayene satırı yoksa oluşturulur (Karar).
- `01-init.sql` güncellenir. Mevcut volume'lar için veri silmeyen ayrı bir `ALTER TABLE` betiği eklenir.
- `main` dalındaki `ULTRASOUND` yetki kuralı bu uçlarda geçerli kalır.

### 5. AI modülü sözleşmesi (`ai_module/`)
Bir muayenenin bütün videoları birlikte gönderilir, muayene başına tek bir 8'li olasılık seti döner (Karar). "Bilateral consolidation" gibi bulgular tek bölgeden anlaşılamaz.

İstek, `POST /analyze`:
```json
{ "analysisId": "uuid", "studyUid": "1.2.826…", "videos": [{ "region": "R1", "url": "https://…" }] }
```
Yanıt:
```json
{
  "modelVersion": "mock-1",
  "isMock": true,
  "nodeProbabilities": {
    "lungSliding": 0.08, "aLinesSlidingPresent": 0.10, "bProfile": 0.20,
    "doubleLungPoint": 0.20, "aLinesSlidingAbsent": 0.05, "lungPoint": 0.05,
    "bilateralConsolidation": 0.92, "shredSign": 0.40
  },
  "boxes": [{ "region": "R1", "frameIndex": 42, "x": 110, "y": 75, "width": 40, "height": 245, "confidence": 0.94 }]
}
```
- Her değer bulgunun "var" olma olasılığıdır (0–1). Alan adları `lusDecisionTreeEngine.js` içindeki düğüm adlarıyla aynıdır.
- Dallardaki değerler koşulludur: `bProfile`, "sliding var ve A-line yok" durumundaki olasılıktır. Gerçek modeli geliştiren kişi bunu bilmelidir.
- `boxes` isteğe bağlıdır. İlk sürümde saklanır, ekranda çizilmez (Karar).
- Mock modül her videoyu linkten indirir ve okunabildiğini doğrular. Sonucu muayene kimliğine göre mevcut beş senaryodan seçer; aynı muayene hep aynı sonucu verir.
- Tanı dağılımı frontend'deki mevcut hesapla üretilir. AI modülü tanı döndürmez.

### 6. Analiz akışı
- Analiz, AI modülü sayfasındaki "devam" adımında `POST /api/v1/ai-analysis` ile başlar. Ekran sonucu `GET /api/v1/ai-analysis/{uuid}` ile sorar.
- Durumlar: `PENDING` → `PROCESSING` → `COMPLETED` veya `FAILED`. Sonuç mevcut `result_data` alanına yazılır.
- Backend linkleri analiz anında yeniden alır, böylece süresi dolmuş link gönderilmez.
- Bugünkü kod AI çağrısını veritabanı kaydı tamamlanmadan başlatıyor. Çağrı, kayıt tamamlandıktan sonra yapılacak.
- 8 olasılıktan biri eksik ya da 0–1 dışındaysa analiz `FAILED` olur. Eksik değer varsayılanla doldurulmaz.

### 7. Ekranlar
- Yeni `examinationApi.js` ve ortak bir hook, ultrason sayfalarındaki `findPatientById` ve `getExaminationByIds` çağrılarının yerini alır: sorgu, veri seçimi, ön işleme, AI modülü, rapor, karar ağacı.
- Bu sayfalar veriyi bugün anında alıyor. Artık yükleniyor, hata ve bulunamadı durumlarını da gösterirler.
- Kare çıkaran kod `crossOrigin="anonymous"` kullanır, aracı modül de ekranın adresine izin verir. Yoksa tarayıcı başka adresten gelen videodan kare almayı engeller.
- Hasta adı ve demografik bilgiler mock kalır (Karar).
- Karar ağacı sayfası analiz sonucuyla açılır ve "Mock AI result" etiketi gösterir. Simülatör kalır; değer değiştirilince "Simulated values" yazar.
- Rapor sayfasındaki tanı tablosu bugün ağaçtan bağımsız, sabit oranlar kullanıyor. O da ağacın sonucunu gösterir (Karar), yoksa iki ekran farklı tanı söyler.
- Bölge başına RDS skoru ve B-line sayısı mock kalır, çünkü yeni sözleşmede yoklar.

## Hata durumları

| Durum | Davranış |
|---|---|
| PACS veya aracı modül kapalı | Backend 503 döner, ekran "PACS'a ulaşılamadı" ve tekrar dene düğmesi gösterir |
| Muayenede eksik bölge var | Var olanlar gösterilir, eksik bölge boş görünür |
| Linkin süresi doldu | Ekran bir kez yeni link ister |
| Kayıt MP4 içermiyor | O bölge "desteklenmeyen biçim" olarak işaretlenir |
| AI modülü yanıt vermiyor | Analiz `FAILED` olur; ağaç varsayılan değerleri sonuç gibi göstermez |

## Güvenlik
- Şifreler ve imza anahtarı `.env` dosyasında durur ve commit edilmez. `.env` bugün `.gitignore` içinde yok, ilk adımda eklenir. Depoya `.env.example` konur.
- Aracı modül yalnızca geçerli UID ve `R1`–`R6` kabul eder, böylece link üzerinden başka dosyaya ulaşılamaz.
- İmzalar log'a yazılmaz.
- Gerçek hasta verisi bu tasarımın kapsamı dışındadır; önce anonimleştirme ve HTTPS gerekir.

## Doğrulama
1. **İlk adım:** tek video DICOM'a çevrilir, Orthanc'a yüklenir, geri alınır. MP4 (DICOM'un eklediği olası bir dolgu baytı dışında) aynı çıkmalı ve tarayıcıda oynamalı. Çalışmazsa DICOM'a gömme yöntemi yeniden ele alınır, diğer parçalara geçilmez.
2. Aracı modül testleri: imza, süre, geçersiz yol, eşzamanlı istek.
3. Backend testleri: yetki, analiz durumları, geçersiz AI yanıtı.
4. Uçtan uca: hasta ara → muayene aç → kare seç → analiz → ağaç. Tanı olasılıklarının toplamı 1 olmalı.
5. Tarayıcının ağ kaydında video isteği yalnızca aracı modüle gitmeli.

## Sıra
1. Orthanc, yükleme betiği ve gidiş-dönüş testi
2. Aracı modül
3. Backend bağlantısı
4. Ekranlar
5. Mock AI modülü ve Kurepa ağacı
6. GCS kodunun, `gcp-key.json` bağımlılığının ve yerel videoların kaldırılması; `CLAUDE.md` ve README güncellemesi

Çalışma dalı güncel `main`'den açılan `feat/pacs-gateway` olur. `feat/lus-decision-tree` dalındaki `eb2494a` commit'i henüz `main`'de değil; aynı sayfaya dokunduğu için önce o birleştirilmelidir.

## Sonraki iyileştirmeler
- Hasta aranınca son muayenenin videolarını önden çekmek (proje sahibinin fikri).
- AI kutularını video kareleri üzerinde çizmek.
- Gerçek AI modülünü aynı sözleşmeyle takmak.

## Yapana kalan
Sınıf ve dosya adları, hata metinleri, bekleme süreleri, sonuç sorma aralığı, kütüphane sürümleri.
