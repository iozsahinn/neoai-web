# NeoAI

Yenidoğan yoğun bakımı için yapay zekâ destekli klinik karar destek uygulaması (TOBB ETÜ BİL495/496).
Kullanıcıyla Türkçe konuş; yaptığın değişiklikleri nedenleriyle, öğreterek açıkla.

## Mimari

- `backend/`: Spring Boot 3.4 REST API (Maven, JPA, PostgreSQL 16, JWT). Kök paket `com.backend`:
  - `auth/`, `config/`: JWT ile stateless güvenlik, CORS. Giriş dışındaki her uç token, hasta verisi uçları ayrıca `ULTRASOUND` yetkisi ister.
  - `model/`: kullanıcı ve muayene entity'leri, repository'ler, `/api/v1/users`.
  - `pacs/`: `/api/v1/examinations`. Muayene listesini ve video linklerini aracı modülden alır.
  - `ai/analysis/`: `/api/v1/ai-analysis`. Analizi arka planda yürütür, AI modülünün 8 olasılığını `result_data` alanına yazar. Doktorun simülatörde değiştirdiği değerler aynı satırdaki `adjusted_*` sütunlarında durur; AI sonucunu değiştirmez.
- `backend/docker/postgres/init/01-init.sql`: veritabanı şeması ve örnek veriler.
- `pacs_gateway/`: aracı modül (FastAPI). Muayene açılınca videoları Orthanc'tan (PACS) SSD'ye alır, 60 dakikalık imzalı linkle sunar. `seed/` örnek videoları DICOM'a çevirip yükler.
- `ai_module/`: mock AI modülü (FastAPI). Gerçek modülün uyacağı sözleşme `ai_module/README.md` içinde.
- `neoai-frontend/`: React 18 + Vite + MUI, düz JavaScript (TypeScript yok).
  - Rotalar `src/App.jsx` içinde. Akış: sorgu → veri seçimi → ön işleme → rapor. AI analizi ön işlemenin sonunda başlar.
  - Akışın üç çeşidi var: ultrason (eksiz), `PulseOximeter`, `EcgPulseOximeter`. AI modülü seçimi ve ayrı sonuç sayfası yalnızca son ikisinde var; ultrasonda bütün modüller her zaman çalışır.
  - `src/services/httpClient.js`: ortak axios istemcisi; token'ı ekler, hataları toast olarak gösterir.
  - `src/utils/lusDecisionTreeEngine.js`: akciğer ultrasonu karar ağacının olasılık hesabı. Çizimi `LusDecisionTreeViewer.jsx` yapar.

**Video akışı:** Orthanc → aracı modül → SSD → ekran ve AI modülü. Backend yalnızca link taşır; video verisi backend'den geçmemeli, Orthanc tarayıcıya açılmamalı.

- Asıl kayıt PACS'tadır (`orthanc_data` volume'u). SSD'deki kopya (`pacs_cache`) geçicidir; bir süre kullanılmazsa silinir, muayene açılınca yeniden çekilir.
- Muayene kimliği accession number'dır; boşsa, URL'ye uygun değilse ya da hastada tekrar ediyorsa yerine StudyInstanceUID kullanılır (`ExaminationService.idOf`). Hasta kimliğinde büyük/küçük harf ayrılır.
- Videonun `version` alanı PACS'taki kaydın kimliğidir. Değişirse frontend eski kareleri ve AI sonucunu siler, doktoru uyarır (`examinationApi.js`, `ExaminationGate.jsx`). Eski kareyle yeni AI sonucu bir arada gösterilmemeli.
- Muayenenin geçerli sonucu son **tamamlanan** analizdir; önceki satırlar veritabanında kalır ama gösterilmez. Yeni analiz doktor değişikliğini sıfırlar.
- Analizin kullandığı videolar `result_data.clipVersions` içindedir. PACS'takilerle aynı değilse ya da bu bilgi yoksa rapor sonucu kullanmaz (`diseaseClassification.js`).
- Ağaçtaki değişiklikler kendiliğinden kaydolur (`utils/autosave.js`, `useAdjustmentAutosave.js`). Raporda "Doctor's result" olarak AI sonucundan ayrı görünür.
- Oynatılamayan bölge AI'a gönderilmez; rapor bunu `analyzedRegions` alanından "Not analysed: …" diye yazar.

**Gerçek ve mock ayrımı:** Giriş, profil, kullanıcı yönetimi, ultrason muayeneleri, videolar ve AI analizi backend'e bağlı. Hasta adı ve demografik bilgiler, bölge başına RDS skoru ve B-line sayısı, nabız oksimetresi ve EKG verisi `src/services/mockApi.js` ile `src/data/mockData.js` dosyalarından gelir. AI sonucu mock modülden gelir; karar ağacında ve raporda öyle etiketlenir, muayene listesinde etiketlenmez. `systemApi.js` içindeki `/api/health` ve `/api/logs` uçları backend'de yok.

## Çalıştırma

Gerekenler: JDK 21, Maven, Docker Desktop, Node.js.

```powershell
# İlk kurulum (backend/ içinde): .env.example dosyasını .env adıyla kopyala, üç değeri doldur
# Örnek videoları PACS'a yükle (bir kez)
docker compose --profile seed run --rm --build pacs-seed

# Backend dışındaki servisler (backend/ içinde)
docker compose up -d --build postgres orthanc pacs-gateway ai-module
# Backend, http://localhost:8080 (backend/ içinde)
mvn spring-boot:run
# Backend dahil hepsi; üstteki iki komutun yerine
docker compose up -d --build

# Frontend, http://localhost:5173 (neoai-frontend/ içinde)
npm.cmd install
npm.cmd run dev
npm.cmd run build
```

- Servisler `restart: unless-stopped` ile çalışır: Docker açılınca kendiliğinden başlar, elle durdurulan servis kapalı kalır. Videolar ve veritabanı volume'da olduğu için yeniden başlatmada ve `docker compose down` sonrasında korunur; örnekleri tekrar yüklemek gerekmez.
- Analiz sonuçları da korunur. Teste sonuçsuz başlamak için önce `docker compose run --rm reset-analyses` çalıştırılır; bütün sonuçları ve doktor değişikliklerini kalıcı siler.
- Portlar: Orthanc 8043 (web, kullanıcı `gateway`) ve 4243 (DICOM), aracı modül 8090, AI modülü 8001. Hepsi yalnızca bu bilgisayardan erişilir.
- Önceden kurulmuş veritabanına `backend/docker/postgres/migrations/` içindeki betikler uygulanmalı.
- Demo hesapları `backend/DOCKER.md` içinde.
- Değişiklikten sonra `npm.cmd run build` ve ilgili testleri çalıştır (depo kökünde; lint yok):

```powershell
docker build --target test -t neoai-gateway-test pacs_gateway; docker run --rm neoai-gateway-test
docker build --target test -t neoai-ai-test ai_module; docker run --rm neoai-ai-test
docker run --rm -v "${PWD}/backend:/app" -v neoai-m2:/root/.m2 -w /app maven:3.9.7-eclipse-temurin-21 mvn -q test
node --test "neoai-frontend/tests/*.test.js"
```

## Java sürümü

Projenin sürümü **Java 21**: Dockerfile, backend README ve çalışma logları 21 kullanıyor. `pom.xml` içindeki `java.version` ise 17; bu, JDK 21 ile Java 17 uyumlu bytecode üretir. 17 kaldığı sürece Java 21'e özgü dil özellikleri ve API'ler derlenmez.

## Kurallar

- `backend/.env` ve eski `gcp-key.json` dosyalarını açma, içeriklerini yazdırma, asla commit etme. `gcp-key.json` artık kullanılmıyor.
- İmzalı video linklerini log'a yazma; linki alan herkes süresi dolana dek videoyu açabilir.
- Kullanıcının onayı olmadan commit veya push yapma. İşi `main` yerine `feat/...` dalında yap, pull request ile birleştir.
- `docker compose down -v` veritabanını ve PACS'taki kayıtları siler; önce sor.
- Entity değişirse `01-init.sql` dosyasını da güncelle: Docker'daki backend şemayı `validate` ile denetler ve uyuşmazsa açılmaz. SQL yalnızca boş volume'da çalışır.
- Backend'e giden istekleri `httpClient.js` içindeki `api` ile yap.
- Karar ağacında düğüm veya tanı değişirse motoru, senaryoları, SVG çizimini ve simülatör metinlerini, AI sözleşmesini (`ai_module/`) ve backend'deki `TREE_NODES` listesini (`TreeProbabilities.java`) birlikte güncelle. Tanı olasılıklarının toplamı 1 olmalı.
