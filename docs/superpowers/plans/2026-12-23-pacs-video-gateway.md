# PACS Video Akışı ve Kurepa Ağacı Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** LUS videoları Orthanc'tan aracı modülle SSD'ye alınsın, ekran ve AI modülü linkten okusun, Kurepa ağacı AI çıktısıyla çalışsın.

**Architecture:** Doktor muayeneyi açınca backend aracı modülden hazırlık ister. Aracı modül MP4'leri Orthanc'tan SSD'ye koyar ve imzalı yollar döner. Backend bu yolları ekrana ve mock AI modülüne link olarak verir; AI'nin döndürdüğü 8 olasılığı saklar, tanı dağılımını frontend hesaplar.

**Tech Stack:** Orthanc, Python 3.12 + FastAPI + httpx + pydicom 3, ffmpeg, Spring Boot 3.4 (`RestClient`), React 18 + Vite, Docker Compose.

**Spec:** [2026-12-23-pacs-video-gateway-design.md](../specs/2026-12-23-pacs-video-gateway-design.md)

## Global Constraints

- Video verisi backend'den geçmez. Orthanc tarayıcıya ve AI modülüne açılmaz.
- Portlar yalnızca `127.0.0.1`'e açılır: Orthanc `8043` ve `4243`, aracı modül `8090`, AI modülü `8001`. `mock_pacs` ve `mock_hl7_ie` container'larına dokunulmaz.
- Transfer syntax `1.2.840.10008.1.2.4.102`; video yeniden sıkıştırılmaz.
- Linkler HMAC imzalı ve 60 dakika geçerli. 24 saat kullanılmayan kopya silinir.
- Bölgeler yalnızca `R1`–`R6`. Hasta numarası metindir (`PT-1001`).
- 8 düğüm adı `lusDecisionTreeEngine.js` içindeki `LUS_NODES` anahtarlarıyla aynıdır.
- Mock sonuç ekranda "Mock AI result", elle değiştirilen değer "Simulated values" etiketi taşır. Arayüz metinleri İngilizce.
- Java kodu 17 uyumlu kalır. Frontend'e yeni bağımlılık eklenmez; istekler `httpClient.js` içindeki `api` ile yapılır.
- `gcp-key.json` açılmaz. `.env` commit edilmez. İmzalı link hiçbir log'a yazılmaz.
- `docker compose down -v` çalıştırılmaz (veritabanını ve PACS'ı siler).
- Commit adımları ancak kullanıcı bu iş için commit onayı verdiyse uygulanır. Push ayrıca sorulur.
- Kod yorumları ve belgeler Türkçe.

**Test komutları** (depo kökünde; bu bilgisayarda `mvn` ve `java` PATH'te bulunamadı, bu yüzden Docker ile):

```powershell
docker build --target test -t neoai-gateway-test pacs_gateway; docker run --rm neoai-gateway-test
docker build --target test -t neoai-ai-test ai_module; docker run --rm neoai-ai-test
docker run --rm -v "${PWD}/backend:/app" -v neoai-m2:/root/.m2 -w /app maven:3.9.7-eclipse-temurin-21 mvn -q test
node --test "neoai-frontend/tests/*.test.js"
```

## Review Focus

1. **Başka muayenenin AI sonucu:** Doktor muayene değiştirince önceki muayenenin sonucu görünmemeli (Görev 8).
2. **Joker karakterli arama:** Hasta numarasına `*` yazılınca bütün hastalar listelenmemeli, 400 dönmeli (Görev 3).
3. **Yarım kalan analiz:** Backend analiz sırasında kapanırsa kayıt sonsuza dek "işleniyor" kalmamalı, açılışta `FAILED` olmalı (Görev 6).
4. **PACS'ta değişen kayıt:** Aynı bölgeye yeni çekim gelirse SSD'deki eski kopya değil, yeni çekim gösterilmeli (Görev 3).
5. **Aynı bölgeden iki çekim:** Muayenede iki `R3` varsa en son çekilen kullanılmalı (Görev 3).

## Dosya yapısı

```
pacs_gateway/
  Dockerfile, requirements.txt, requirements-dev.txt
  app/config.py    ortam ayarları
  app/links.py     link imzalama ve doğrulama
  app/orthanc.py   Orthanc REST istemcisi
  app/store.py     SSD kopyası: hazırlama, kilit, temizlik
  app/main.py      HTTP uçları
  seed/load_samples.py, seed/videos/r1.mp4 … r6.mp4
  tests/
ai_module/         Dockerfile, requirements*.txt, app/main.py, app/scenarios.py, tests/
backend/…/com/backend/pacs/   aracı modül istemcisi ve muayene uçları
neoai-frontend/src/
  services/examinationApi.js, services/analysisApi.js
  utils/examinationMapper.js, utils/analysisResult.js
  components/ExaminationGate.jsx, hooks/useAnalysis.js
```

## Dal

`feat/pacs-gateway`, `feat/lus-decision-tree` üzerinden açılır ve `origin/main` içine birleştirilir. Böylece hem `eb2494a` (yeni ağaç sayfası) hem `main`'deki yetki kuralları bulunur.

---

### Task 1: Orthanc ve gidiş-dönüş testi

**Files:**
- Create: `pacs_gateway/Dockerfile`, `requirements.txt`, `requirements-dev.txt`, `seed/load_samples.py`, `seed/videos/r1.mp4`…`r6.mp4` (`neoai-frontend/src/data/` içinden kopya; asılları Görev 9'da silinir), `tests/test_seed.py`, `backend/.env.example`
- Modify: `backend/docker-compose.yml`, `.gitignore`

**Interfaces:**
- Produces: `build_dicom(video: bytes, study: SampleStudy, region: str, frame_count: int, fps: float) -> pydicom.Dataset`; `SAMPLE_STUDIES: list[SampleStudy]` (`patient_id`, `exam_id`, `date_time`). Ortam değişkenleri: `ORTHANC_PASSWORD`, `PACS_SERVICE_KEY`, `PACS_LINK_SECRET`.

- [ ] **Step 1:** `.gitignore`'a `.env` ekle. `.env.example`'a üç değişkeni boş değerle yaz. Yerel `backend/.env`'i rastgele değerlerle oluştur, değerleri ekrana yazdırma. `git check-ignore backend/.env` dosya adını yazmalı.
- [ ] **Step 2:** Compose'a servisleri ekle:
  - `orthanc`: imaj, yerel `orthancteam/orthanc` imajının digest'iyle sabitlenir (`docker image inspect orthancteam/orthanc --format '{{index .RepoDigests 0}}'`). Container adı `neoai-orthanc`, volume `orthanc_data:/var/lib/orthanc/db`, portlar `127.0.0.1:8043:8042` ve `127.0.0.1:4243:4242`. Ortam: `ORTHANC__AUTHENTICATION_ENABLED: "true"`, `ORTHANC__REGISTERED_USERS: '{"gateway":"${ORTHANC_PASSWORD:?}"}'`, `ORTHANC__DICOM_AET: "NEOAI"`.
  - `pacs-seed`: `profiles: ["seed"]`, `pacs_gateway` imajı, komut `python seed/load_samples.py`, Orthanc'a `http://orthanc:8042` adresinden bağlanır.
  - Dockerfile: `python:3.12-slim` + `ffmpeg`; `runtime` ve pytest çalıştıran `test` aşamaları. Son aşama `runtime` olmalı.
- [ ] **Step 3: Failing test**

```python
def test_dicom_fields_and_untouched_video():
    video = Path("seed/videos/r1.mp4").read_bytes()
    ds = build_dicom(video, SAMPLE_STUDIES[0], "R1", frame_count=143, fps=30)
    assert ds.file_meta.TransferSyntaxUID == "1.2.840.10008.1.2.4.102"
    assert ds.SOPClassUID == "1.2.840.10008.5.1.4.1.1.3.1"
    assert (ds.PatientID, ds.AccessionNumber, ds.SeriesDescription) == ("PT-1001", "Exam_1001", "R1")
    assert (ds.Modality, ds.Rows, ds.Columns, ds.NumberOfFrames) == ("US", 512, 512, 143)
    assert video in ds.PixelData

def test_uids_are_stable_and_distinct():
    a, again, other = build("R1"), build("R1"), build("R2")   # build: aynı muayene için yardımcı
    assert a.SOPInstanceUID == again.SOPInstanceUID != other.SOPInstanceUID
    assert a.StudyInstanceUID == other.StudyInstanceUID
    assert a.SeriesInstanceUID != other.SeriesInstanceUID

def test_sample_studies():
    assert [(s.patient_id, s.exam_id, s.date_time.isoformat(" ", "minutes")) for s in SAMPLE_STUDIES] == [
        ("PT-1001", "Exam_1001", "2026-01-03 09:07"),
        ("PT-1001", "Exam_1002", "2026-02-06 10:14"),
        ("PT-1001", "Exam_1003", "2026-03-09 11:21"),
        ("PT-1002", "Exam_1101", "2026-05-23 10:47"),
        ("PT-1002", "Exam_1102", "2026-06-26 11:54"),
    ]
```

- [ ] **Step 4:** Testi çalıştır. Beklenen: `load_samples` bulunamadığı için FAIL.
- [ ] **Step 5:** `load_samples.py`'yi yaz. UID'ler `pydicom.uid.generate_uid(entropy_srcs=[...])` ile muayene/bölgeden üretilir. MP4 tek parça olarak `pydicom.encaps.encapsulate([video], has_bot=False)` ile gömülür. `PhotometricInterpretation` `YBR_PARTIAL_420`; `SeriesDate`, `SeriesTime`, `FrameTime`, `CineRate` dolu. Kare sayısı ve hız `ffprobe` ile okunur. Yükleme `POST /instances`; `AlreadyStored` yanıtı başarı sayılır.
- [ ] **Step 6:** Testler PASS.
- [ ] **Step 7: Gidiş-dönüş.** `backend/` içinde `docker compose up -d orthanc`, sonra `docker compose --profile seed run --rm pacs-seed` komutunu **iki kez** çalıştır. Orthanc `/statistics`: 2 hasta, 5 muayene, 30 instance (ikinci çalıştırmada da). Bir `R1` için `GET /instances/{id}/frames/0/raw` çıktısını scratchpad'e indir: ilk 293263 baytı `r1.mp4` ile aynı olmalı, en fazla 1 bayt fazlası olabilir. Dosya tarayıcıda oynamalı.
  **Geçmezse dur**, sonucu kullanıcıya bildir; diğer görevlere geçme.
- [ ] **Step 8:** Commit: `Add Orthanc PACS and sample LUS loader`

### Task 2: Aracı modül: imzalı dosya sunumu

**Files:**
- Create: `pacs_gateway/app/config.py`, `app/links.py`, `app/main.py`, `tests/test_links.py`, `tests/test_files.py`
- Modify: `backend/docker-compose.yml`

**Interfaces:**
- Produces: `Settings` (`orthanc_url`, `orthanc_user`, `orthanc_password`, `service_key`, `link_secret`, `data_dir`, `allowed_origins`, `link_ttl_seconds=3600`, `idle_seconds=86400`); `sign_path(path: str, expires: int, secret: str) -> str` (`?expires=…&signature=…` eklenmiş yol); `verify(path, expires, signature, secret, now) -> bool`; `create_app(settings: Settings) -> FastAPI`. Dosya düzeni: `{data_dir}/{studyUid}/{bölge}.mp4|.jpg`.

- [ ] **Step 1: Failing tests** (`TestClient`, geçici klasör; `signed(path)` geçerli link üreten yardımcı)

```python
def test_valid_link_returns_video():        # 200, video/mp4, gövde aynı
def test_range_request():
    r = client.get(signed("/files/1.2.3/R1.mp4"), headers={"Range": "bytes=10-19"})
    assert r.status_code == 206 and r.content == data[10:20]
def test_expired_link_is_403():
def test_signature_of_other_region_is_403():        # R1 imzası R2 yolunda
@pytest.mark.parametrize("path", ["/files/1.2.3/R7.mp4", "/files/..%2F1/R1.mp4", "/files/abc/R1.mp4", "/files/1.2.3/R1.txt"])
def test_invalid_path_is_404(path):                 # doğru imzalı olsa bile
def test_missing_copy_is_404():
def test_cors_allows_frontend_only():               # http://localhost:5173 var, http://evil.test yok
def test_empty_secret_stops_startup():              # ValueError
```

- [ ] **Step 2:** Çalıştır, FAIL.
- [ ] **Step 3:** Uygula. İmza: `HMAC-SHA256(secret, f"{path}\n{expires}")`, hex, `hmac.compare_digest`. UID deseni `[0-9]+(\.[0-9]+)*`, en çok 64 karakter. Sunum `FileResponse` ile (Range desteği hazır), `Cache-Control: private`. Her okumada muayene klasörünün `mtime` değeri güncellenir.
- [ ] **Step 4:** Testler PASS.
- [ ] **Step 5:** Compose'a `pacs-gateway` ekle: `127.0.0.1:8090:8000`, volume `pacs_cache:/data`, `uvicorn … --no-access-log` (imza log'a düşmesin). İzinli adresler `http://localhost:5173,http://localhost:3000`.
- [ ] **Step 6:** Commit: `Add PACS gateway file serving with signed links`

### Task 3: Aracı modül: listeleme, hazırlama, temizlik

**Files:**
- Create: `pacs_gateway/app/orthanc.py`, `app/store.py`, `tests/test_studies.py`, `tests/test_store.py`
- Modify: `pacs_gateway/app/main.py`

**Interfaces:**
- Consumes: Görev 2'deki `Settings`, `sign_path`.
- Produces: `X-Service-Key` başlığı isteyen iki uç:

```jsonc
// GET /patients/{patientId}/studies
[{ "studyUid": "…", "examinationId": "Exam_1001", "dateTime": "2026-01-03T09:07:00", "regions": ["R1","R2"] }]
// POST /studies/{studyUid}/prepare
{ "studyUid": "…", "expiresAt": 1767430000,
  "videos": [{ "region": "R1", "status": "ready", "videoPath": "/files/…", "thumbnailPath": "/files/…",
               "durationSeconds": 4.77, "sizeBytes": 293263 },
             { "region": "R2", "status": "unsupported" }] }
```
  Hatalar: anahtar yanlış 401, geçersiz numara 400, bilinmeyen muayene 404, Orthanc'a ulaşılamıyor 503.

- [ ] **Step 1: Failing tests** (Orthanc, `httpx.MockTransport` ile taklit edilir)

```python
def test_wrong_service_key_is_401():
@pytest.mark.parametrize("pid", ["*", "PT-100?", "PT-1001\\PT-1002"])
def test_wildcard_patient_id_is_400(pid):            # Orthanc'a istek gitmez
def test_lists_studies_newest_first_with_regions():
def test_unknown_patient_returns_empty_list():
def test_prepare_writes_files_and_returns_working_links():   # dönen yol GET ile 200 verir
def test_second_prepare_downloads_nothing():
def test_parallel_prepare_downloads_once():          # iki thread, 6 indirme
def test_changed_instance_is_downloaded_again():     # aynı bölge, yeni instance kimliği
def test_latest_of_two_series_for_same_region_wins():
def test_non_mp4_instance_is_unsupported():          # JPEG syntax ve "ftyp" içermeyen gövde
def test_failed_download_leaves_no_partial_file():
def test_orthanc_down_is_503():
def test_cleanup_removes_only_idle_studies():        # 25 saat silinir, 23 saat kalır
```

- [ ] **Step 2:** Çalıştır, FAIL.
- [ ] **Step 3:** Uygula:
  - Hasta numarası deseni `[A-Za-z0-9_-]{1,64}`. Arama `POST /tools/find` (`Level: Study`/`Series`, `Expand: true`).
  - Bölge `SeriesDescription`'dan gelir, `R1`–`R6` dışı yok sayılır. Aynı bölgede en büyük `(SeriesDate, SeriesTime)` seçilir.
  - Video `GET /instances/{id}/frames/0/raw` ile akış halinde geçici dosyaya, sonra `os.replace` ile yerine yazılır.
  - Desteklenen biçim: transfer syntax `…4.102` veya `…4.103` ve 4–8. baytlar `ftyp`.
  - Süre `ffprobe`, küçük resim `ffmpeg` ile. Muayene klasöründeki `manifest.json` bölge → instance kimliği tutar.
  - Muayene başına `threading.Lock`. Temizlik saatte bir çalışır ve aynı kilidi alır.
- [ ] **Step 4:** Testler PASS. Gerçek denemede `Exam_1001` için 6 hazır video dönmeli, birinin linki tarayıcıda oynamalı.
- [ ] **Step 5:** Commit: `Fetch studies from PACS to local cache on demand`

### Task 4: Backend: muayene uçları

**Files:**
- Create: `backend/src/main/java/com/backend/pacs/` içinde `PacsGatewayProperties`, `PacsGatewayClient`, `PacsUnavailableException`, `ExaminationNotFoundException`, `InvalidPatientIdException`, `PacsExceptionHandler`, `ExaminationService`, `ExaminationController`, `dto/`; `backend/docker/postgres/migrations/2026-12-23-study-instance-uid.sql`
- Delete: `ExaminationVideoListingController`, `ExaminationVideoListingService`, `ExaminationVideoListingServiceImpl`
- Modify: `UsExamination.java`, `01-init.sql`, `application.properties`, `docker-compose.yml`, `SecurityConfigTest.java`
- Test: `backend/src/test/java/com/backend/pacs/PacsGatewayClientTest.java`, `ExaminationServiceTest.java`, `ExaminationControllerTest.java`

**Interfaces:**
- Consumes: Görev 3'teki iki uç.
- Produces:
  - `List<ExaminationSummaryDTO> ExaminationService.list(String patientId)`: `id`, `date` (`LocalDateTime`), `regions`.
  - `ExaminationDetailDTO open(String patientId, String examinationId)`: `id`, `patientId`, `date`, `expiresAt` (epoch saniye), `videos[]` (`region`, `name`, `status`, `url`, `thumbnailUrl`, `durationSeconds`, `sizeBytes`); `name` = `Exam_1001-R1`.
  - `AnalysisInput prepareForAnalysis(String patientId, String examinationId)`: `studyUid`, `examinationDate`, `videos` (`region`, `url`; yalnızca hazır olanlar, AI adresiyle).
  - `UsExamination.studyInstanceUid`: `VARCHAR(64)`, boş olabilir, tekil.

- [ ] **Step 1: Failing tests** (istemci için `MockRestServiceServer`, servis için Mockito)

```java
void openReturnsPublicLinks()          // url "http://localhost:8090/files/…", anahtar yanıtta yok
void analysisInputUsesAiAddressAndSkipsUnsupported()
void examinationOfAnotherPatientIsNotFound()   // 404
void gatewayDownReturns503()           // ErrorResponse mesajı "Could not reach PACS."
void invalidPatientIdReturns400()
```
  `SecurityConfigTest`'te muayene satırları `/api/v1/examinations/PT-1001` ve `/api/v1/examinations/PT-1001/Exam_1001` olur; liste ve `upload-urls` satırları çıkar; sahte servis `ExaminationService` olur.
- [ ] **Step 2:** Çalıştır, FAIL.
- [ ] **Step 3:** Uygula. Muayene, hastanın listesinde `examinationId` eşleşerek bulunur. `RestClient` zaman aşımı: bağlantı 3 sn, okuma 60 sn. Ayarlar:

```properties
spring.config.import=optional:file:.env[.properties]
pacs.gateway.base-url=${PACS_GATEWAY_URL:http://localhost:8090}
pacs.gateway.public-url=${PACS_GATEWAY_PUBLIC_URL:http://localhost:8090}
pacs.gateway.ai-url=${PACS_GATEWAY_AI_URL:http://pacs-gateway:8000}
pacs.gateway.service-key=${PACS_SERVICE_KEY}
```
  Compose'daki backend `PACS_GATEWAY_URL=http://pacs-gateway:8000` alır.
- [ ] **Step 4:** Göç betiği: `ALTER TABLE us_examinations ADD COLUMN IF NOT EXISTS study_instance_uid VARCHAR(64);` ve aynı sütun için `CREATE UNIQUE INDEX IF NOT EXISTS`. `01-init.sql` aynı sütunu tekil tanımlar. Betiği mevcut veritabanına uygula: `Get-Content <betik> | docker exec -i neoai-postgres psql -U postgres -d neoai_db`. İki kez çalıştırılabilmeli.
- [ ] **Step 5:** Testler PASS. `docker compose up -d --build backend` sonrası log'da şema hatası olmamalı.
- [ ] **Step 6:** Commit: `Serve examinations from PACS gateway`

### Task 5: Mock AI modülü

**Files:**
- Create: `ai_module/Dockerfile`, `requirements.txt`, `requirements-dev.txt`, `app/main.py`, `app/scenarios.py`, `tests/test_analyze.py`
- Modify: `backend/docker-compose.yml`

**Interfaces:**
- Produces: `POST /analyze`, istek ve yanıt spec bölüm 5'teki gibi. Okunamayan video 422, bölgeyi adıyla söyler.

- [ ] **Step 1: Failing tests**

```python
def test_returns_eight_probabilities_marked_as_mock():
    assert set(body["nodeProbabilities"]) == {"lungSliding", "aLinesSlidingPresent", "bProfile", "doubleLungPoint",
        "aLinesSlidingAbsent", "lungPoint", "bilateralConsolidation", "shredSign"}
    assert body["isMock"] is True and body["modelVersion"] == "mock-1"
def test_same_study_gives_same_result():       # farklı analysisId ile
def test_every_video_is_downloaded():          # her url tam bir kez istenir
def test_unreadable_video_is_422():            # mesajda "R3" geçer, imza geçmez
def test_boxes_reference_sent_regions_only():  # kutular 512x512 içinde
def test_empty_video_list_is_422():
```

- [ ] **Step 2:** Çalıştır, FAIL.
- [ ] **Step 3:** Uygula. Beş senaryonun değerleri `PRESET_SCENARIOS`'tan (`lusDecisionTreeEngine.js`) aynen, bu sırayla alınır: `rds, normal, ttn, ptx, pneumonia`. Seçim: `int(sha256(studyUid).hexdigest(), 16) % 5`. Okunabilirlik `ffprobe` ile kare sayısı > 0. `httpx` log seviyesi `WARNING`, çünkü `INFO` imzalı linki yazar. Port `127.0.0.1:8001:8000`.
- [ ] **Step 4:** Testler PASS.
- [ ] **Step 5:** Commit: `Add mock AI module for Kurepa tree`

### Task 6: Backend: analiz akışı

**Files:**
- Create: `ai/analysis/model/dto/StartAnalysisRequest.java`, `ai/analysis/service/AiModuleClient.java`, `InterruptedAnalysisCleaner.java`, `AnalysisExecutorConfig.java`
- Delete: `DoctorSuggestionRequest.java`, `AiAnalysisDTO.java`
- Modify: `AiAnalysisController`, `AiAnalysisService(Impl)`, `AiModuleIntegrationService(Impl)`, `UsAiAnalysisRepository`, `application.properties`, `docker-compose.yml`, `SecurityConfigTest.java`
- Test: `backend/src/test/java/com/backend/ai/analysis/AiAnalysisServiceTest.java`, `AiModuleIntegrationServiceTest.java`

**Interfaces:**
- Consumes: `ExaminationService.prepareForAnalysis` (Görev 4), `POST /analyze` (Görev 5).
- Produces: `POST /api/v1/ai-analysis` gövdesi `{ "patientId": "PT-1001", "examinationId": "Exam_1001" }`, yanıt 202 `{ analysisId, status }`. `GET /api/v1/ai-analysis/{uuid}` yanıtı `{ analysisUuid, status, resultData }`; bilinmeyen kimlik 404. `resultData`, AI yanıtının tamamıdır.
  Java: `AnalysisInitiatedDTO startAnalysis(StartAnalysisRequest)`, `void run(UUID analysisUuid, String patientId, String examinationId)`.

- [ ] **Step 1: Failing tests**

```java
void analysisIsSavedBeforeModuleRuns()        // InOrder: save, sonra executor
void createsExaminationRowOnceWithStudyUid()  // ikinci analizde yeni satır yok
void successStoresResultAndCompletes()        // PROCESSING, sonra COMPLETED
void missingProbabilityFails()                // 7 değer → FAILED, resultData null
void outOfRangeProbabilityFails()             // 1.2 ve NaN
void moduleErrorFails()
void noReadyVideoFails()                      // AI çağrılmaz
void startupMarksUnfinishedAnalysesFailed()   // PENDING ve PROCESSING
```

- [ ] **Step 2:** Çalıştır, FAIL.
- [ ] **Step 3:** Uygula. `startAnalysis` üzerinde `@Transactional` olmaz; her `save` kendi işlemini tamamlar, `run` ondan sonra 2 thread'lik executor'da başlar. Linkler `run` içinde yeniden alınır. AI okuma zaman aşımı 120 sn. Ayar: `ai.module.url=${AI_MODULE_URL:http://localhost:8001}`. Hata log'u yalnızca analiz kimliğini ve hata türünü yazar.
- [ ] **Step 4:** Testler PASS. Gerçek denemede `Exam_1001` analizi `COMPLETED` olmalı.
- [ ] **Step 5:** Commit: `Run AI analysis on PACS videos`

### Task 7: Ekranlar PACS'tan okusun

**Files:**
- Create: `src/services/examinationApi.js`, `src/utils/examinationMapper.js`, `src/components/ExaminationGate.jsx`, `neoai-frontend/tests/examinationMapper.test.js`
- Modify: `App.jsx`, `PatientQueryWorkflowPage.jsx`, `DataSelectionPage.jsx`, `DataPreprocessingPage.jsx`, `AiModuleSelectionPage.jsx`, `ReportingPage.jsx`, `RegionVideosSidebar.jsx`, `useVideoFrameExtraction.js`, `data/mockData.js`

**Interfaces:**
- Consumes: Görev 4'teki iki uç.
- Produces:
  - `fetchExaminations(patientId) -> Promise<Summary[]>`, `fetchExamination(patientId, examinationId, { force }) -> Promise<Examination>`. Açılmış muayene bellekte tutulur, süresine 5 dakikadan az kalınca yeniden istenir.
  - `Examination`: `{ id, date: "2026-01-03 09:07", expiresAt, videos, unsupportedRegions }`. `videos[]` bugünkü alan adlarını korur: `name, region ("r1"), duration ("00:05"), thumbnail, videoUrl, comment, rdsScore`.
  - `<ExaminationGate patientId examinationId>{({ examination, refresh }) => …}</ExaminationGate>`.

- [ ] **Step 1: Failing test** (`node:test`; mapper dosyası hiçbir şey import etmez)

```js
test("maps backend detail to the shape pages use", () => {
  const exam = mapExamination(detail, { r1: { comment: "Left lobe sweep", rdsScore: 3 } });
  assert.equal(exam.date, "2026-01-03 09:07");
  assert.deepEqual(exam.unsupportedRegions, ["r2"]);
  assert.deepEqual(exam.videos, [{ name: "Exam_1001-R1", region: "r1", duration: "00:05",
    thumbnail: "http://t", videoUrl: "http://v", comment: "Left lobe sweep", rdsScore: 3 }]);
});
test("needsRefresh is true under five minutes", …);   // 299 sn → true, 301 sn → false
```

- [ ] **Step 2:** Çalıştır, FAIL. Sonra mapper'ı yaz, PASS.
- [ ] **Step 3:** `ExaminationGate`: yüklenirken "Loading examination from PACS…", 404'te "Examination not found", diğer hatalarda "Could not reach PACS" ve "Try again" düğmesi. Muayene değişince geç gelen eski yanıt yok sayılır.
- [ ] **Step 4:** Veri seçimi, ön işleme, AI modülü ve rapor sayfaları muayeneyi `ExaminationGate` içinden prop olarak alır; böylece ilk render'daki `useState` başlangıç değerleri doğru kalır. Rapor kimlikleri `location.state`'ten, yoksa `getActiveWorkflowContext()`'ten alır.
- [ ] **Step 5:** Sorgu sayfası listeyi `fetchExaminations` ile alır; video sayısı `regions.length`. Satır genişletilince muayene açılmış sayılır, videolar o anda istenir. Boş liste "No patient was found for this ID." gösterir. Hasta adı mock'ta varsa oradan, yoksa numara. Sayfa açılışındaki otomatik `PT-1001` araması kalır.
- [ ] **Step 6:** `useVideoFrameExtraction`: `src`'den önce `videoElement.crossOrigin = "anonymous"`. Video yüklenemezse muayene başına bir kez `onLinkError()` (gate'in `refresh`'i) çağrılır. `RegionVideosSidebar`, `unsupportedRegions` için "Unsupported format" yazar.
- [ ] **Step 7:** `mockData.js`: video import'ları ve `createExamination` kalkar; `mockRegionDetails` (`r1`–`r6` için bugünkü `comment` ve `rdsScore`) eklenir. Nabız oksimetresi ve EKG verileri değişmez.
- [ ] **Step 8: Doğrula.** `npm.cmd run build` geçmeli. Tarayıcıda `doctor` ile: ara → aç → 6 bölgeden kare çıkıyor, konsolda "tainted canvas" yok, video istekleri yalnızca `localhost:8090`'a gidiyor. `pacs-gateway` durdurulunca hata ekranı, açılınca "Try again" çalışıyor. İki muayene arasında hızlı geçişte doğru muayene görünüyor. Nabız oksimetresi ve EKG sorgu sayfaları eskisi gibi açılıyor.
- [ ] **Step 9:** Commit: `Load ultrasound examinations from PACS`

### Task 8: Kurepa ağacı ve rapor AI sonucunu göstersin

**Files:**
- Create: `src/services/analysisApi.js`, `src/utils/analysisResult.js`, `src/hooks/useAnalysis.js`, `neoai-frontend/tests/analysisResult.test.js`, `neoai-frontend/tests/workflowState.test.js`
- Modify: `AiModuleSelectionPage.jsx`, `LusDecisionTreePage.jsx`, `ReportingPage.jsx`, `workflowState.js`, `lus-decision-tree.css`

**Interfaces:**
- Consumes: Görev 6'daki uçlar, `computeDiagnosisProbabilities`, `LUS_NODES`.
- Produces: `startAnalysis(patientId, examinationId) -> Promise<string>`; `getAnalysis(id)`; `useAnalysis(analysisId) -> { status: "none"|"running"|"completed"|"failed", nodeProbabilities, isMock }`; `extractNodeProbabilities(resultData) -> object|null`; iş akışı bağlamında `analysisId`.

- [ ] **Step 1: Failing tests** (`workflowState` için `globalThis.window = { sessionStorage: … }` taklidi)

```js
test("incomplete or out-of-range result is rejected", …);      // 7 düğüm, 1.2, "0.5" → null
test("every mock scenario sums to 1", …);                      // PRESET_SCENARIOS, |checksum-1| < 1e-9
test("analysis id is kept for the same examination", …);
test("analysis id is dropped when the examination changes", …);
```

- [ ] **Step 2:** Çalıştır, FAIL. Yardımcıları yaz, PASS.
- [ ] **Step 3:** AI modülü sayfasındaki "devam" analizi başlatır, `analysisId`'yi bağlama yazar ve rapora geçer. İstek sürerken düğme kapalıdır. İstek başarısızsa sayfada kalınır (hata toast'ı `httpClient`'tan gelir).
- [ ] **Step 4:** `useAnalysis` saniyede bir sorar, sonuçta veya 150 saniyede durur (zaman aşımı `failed`). Sayfadan çıkınca durur.
- [ ] **Step 5:** Ağaç sayfası:
  - `running`: "AI analysis is running…", ağaç çizilmez.
  - `completed`: AI değerleri ve `isMock` ise "Mock AI result", değilse "AI result" etiketi.
  - `failed`: "AI analysis failed"; olasılık gösterilmez, "Open simulator" ile simülasyona geçilebilir.
  - `none` veya değiştirilmiş değer: "Simulated values". AI sonucu varken "Back to AI result" düğmesi çıkar.
  - Hasta adı `patient.name`'den okunur (bugün var olmayan `fullName` okunduğu için hep "Infant Doe" yazıyor).
- [ ] **Step 6:** Rapor: `getDiagnosisProbabilities` ve `highlightedProbability` silinir. Tablo ve PDF, `rankedResults` içindeki ad ve `formattedPercent` değerlerini kullanır; mock etiketi ikisinde de görünür. Sonuç yoksa tabloda "No AI result", sürüyorsa "AI analysis is running…" yazar ve PDF düğmesi kapalıdır.
- [ ] **Step 7: Doğrula.** Build geçmeli. Tarayıcıda aynı muayenede rapor ve ağaç aynı en olası tanıyı ve yüzdeyi göstermeli, toplam %100 olmalı. Başka muayene açılınca eski sonuç görünmemeli. `ai-module` durdurulunca "AI analysis failed" görünmeli.
- [ ] **Step 8:** Commit: `Drive Kurepa tree and report from AI analysis`

### Task 9: Google Cloud'u ve yerel videoları kaldırma

**Files:**
- Delete: `backend/…/cloud/`, `config/GCSConfig.java`, `datamanagment/` paketi, `model/dto/{GCSPage,UploadUrlResponseDTO,ExaminationVideoDTO}.java`, `neoai-frontend/src/data/r1.mp4`…`r6.mp4`, rotası olmayan `ExaminationWorkspacePage.jsx` ve `PatientQueryPage.jsx`
- Modify: `pom.xml` (`google-cloud-storage`), `application.properties` (`gcp.*`, `video.cloud-storage.url`), `SecurityConfig.java` ve testi (`/api/v1/assets/**`), `01-init.sql` (kullanılmayan `EX_…` muayene ve video örnekleri), `mockApi.js` (`getExaminationByIds`), `CLAUDE.md`, `README.md`, `backend/README.md`, `backend/DOCKER.md`

- [ ] **Step 1:** Sil ve düzenle. `gcp-key.json` dosyasına dokunma; artık gerekmediğini ve anahtarın Google tarafında iptal edilmesinin iyi olacağını kullanıcıya bildir.
- [ ] **Step 2:** Kalıntı araması boş dönmeli: `git grep -nEi "gcp|google.cloud|GCS|getExaminationByIds|data/r[1-6]\.mp4" -- backend/src backend/pom.xml neoai-frontend/src`.
- [ ] **Step 3:** Belgeler: mimari, kurulum sırası (`.env` → `docker compose up -d --build` → `--profile seed`), portlar, göç betiği, gerçek AI modülünün uyması gereken sözleşme ve olasılıkların koşullu olduğu. `down -v` uyarısına PACS'ın da silineceği eklenir.
- [ ] **Step 4:** Dört test komutu ve `npm.cmd run build` geçmeli. Backend, `gcp-key.json` olmayan temiz bir `git worktree` kopyasından derlenen imajla açılmalı.
- [ ] **Step 5: Uçtan uca.** Hasta ara → muayene aç → kare seç → ön işleme → analiz → rapor → ağaç. Beş muayenenin hepsinde tanı toplamı %100. Aracı modül, AI modülü ve backend log'larında `signature=` geçmemeli.
- [ ] **Step 6:** Commit: `Remove Google Cloud Storage and bundled videos`
