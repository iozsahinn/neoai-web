# Kayıtlı Analiz Sonuçları Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Analiz edilmiş muayeneler arama ekranında görünsün, tıklayınca Kurepa ağacı kayıtlı sonuçla açılsın, simülatör değişiklikleri kendiliğinden kaydolsun ve raporda ayrı görünsün.

**Architecture:** Doktorun değerleri, `us_ai_analyses` satırında AI sonucundan ayrı sütunlarda durur. Backend muayene başına son tamamlanan analizi döner. Tanı yalnızca frontend'de hesaplanır. Otomatik kayıt, React'ten bağımsız küçük bir kuyrukla yapılır; böylece `node --test` ile sınanır.

**Tech Stack:** Spring Boot 3.4, JPA, PostgreSQL 16, React 18, MUI, `node --test`.

**Spec:** [2026-12-23-saved-analysis-results-design.md](../specs/2026-12-23-saved-analysis-results-design.md)

## Global Constraints

- AI sonucu (`result_data.nodeProbabilities`) hiçbir kayıt işleminde değişmez.
- Uçlar `/api/v1/ai-analysis/**` altındadır ve `ULTRASOUND` yetkisi ister.
- Kaydedilen 8 düğüm değeri eksiksiz ve 0–1 arasındadır.
- Tanı yalnızca `computeDiagnosisProbabilities` ile hesaplanır; backend'e kopyalanmaz.
- Arayüz metinleri İngilizce, kod yorumları backend'de Türkçe, frontend'de İngilizce. Yeni bağımlılık yok. Java kodu 17 uyumlu.
- Backend istekleri `httpClient.js` içindeki `api` ile yapılır. İmzalı link log'a yazılmaz.
- `docker compose down -v` çalıştırılmaz.
- Dal: `feat/saved-analysis-results`. Commit adımları yalnızca kullanıcı onay verdiyse uygulanır. Push ayrıca sorulur.

**Test komutları** (depo kökünde):

```powershell
docker run --rm -v "${PWD}/backend:/app" -v neoai-m2:/root/.m2 -w /app maven:3.9.7-eclipse-temurin-21 mvn -q test
node --test "neoai-frontend/tests/*.test.js"
```

Aşağıda "backend testleri" ilk komut, "frontend testleri" ikinci komuttur. Backend'de başarı: çıkış kodu 0. Frontend'de başarı: `fail 0`.

## Review Focus

1. **Ağaçtan hemen rapora geçiş:** Son kaydırıcı hareketi kaydolmadan rapor okunmamalı (Görev 4).
2. **Kayıtların sırası:** Yavaş giden eski kayıt, sonraki değişikliğin ya da "Back to AI result"ın üzerine yazmamalı (Görev 4).
3. **Eski sekme:** Başka yerde yeni analiz tamamlandıysa eski sekmedeki kayıt gizli satıra yazılıp "Saved" dememeli, 409 dönmeli (Görev 2).
4. **Sonuçlar yüklenemedi:** Liste "–" gösterip muayeneyi analiz edilmemiş gibi göstermemeli (Görev 5).
5. **Saat dilimi:** Docker'daki backend UTC çalışır; tarih doktorun saatine göre görünmeli (Görev 2, 3).

## Dosya yapısı

```
backend/
  docker/postgres/init/01-init.sql                            üç sütun
  docker/postgres/migrations/2026-12-23-analysis-adjustments.sql   yeni
  …/ai/analysis/service/TreeProbabilities.java                yeni: 8 düğümün denetimi
  …/ai/analysis/model/dto/{AdjustmentDTO,SaveAdjustmentRequest,ExaminationAnalysisDTO}.java   yeni
  …/ai/analysis/{controller,service,repository,model}         uçlar ve sorgular
  …/pacs/{AnalysisInput,ExaminationService}.java              video sürümü, muayene–study eşlemesi
neoai-frontend/src/
  utils/analysisResult.js          DTO → ekran modeli, liste özeti
  utils/analysisClips.js           yeni: analiz videoları hâlâ aynı mı
  utils/autosave.js                yeni: gecikmeli, sıralı kayıt
  utils/diseaseClassification.js   yeni: rapor ve PDF'in ortak bölümü
  hooks/useAnalysis.js             muayenenin geçerli sonucu
  hooks/useAdjustmentAutosave.js   yeni
  services/analysisApi.js
  pages/{PatientQueryWorkflowPage,LusDecisionTreePage,ReportingPage}.jsx
  components/{LusSimulatorControls,ReportPdfDocument}.jsx
```

---

### Task 1: Analizde kullanılan video sürümlerini saklama

**Files:**
- Modify: `backend/src/main/java/com/backend/pacs/AnalysisInput.java`, `ExaminationService.java`
- Modify: `backend/src/main/java/com/backend/ai/analysis/service/AiModuleIntegrationServiceImpl.java`, `AiModuleClient.java`
- Test: `AiModuleIntegrationServiceTest.java`, `ExaminationServiceTest.java`

**Interfaces:**
- Produces: `AnalysisInput.Video(String region, String url, String version)`; `result_data.clipVersions`: `{"R1": "v1"}`, yalnızca AI'a gönderilen bölgeler.

- [ ] **Step 1: Testleri güncelle.** `INPUT` videosu `new AnalysisInput.Video("R1", "http://ai/files/R1.mp4?signature=x", "v1")` olur. `successStoresResultAndCompletes` içine ekle:

```java
assertThat(dto.getResultData()).containsEntry("clipVersions", Map.of("R1", "v1"));
```

`clientSendsTheAgreedRequest` içindeki `content().json(...)` çağrısını katı karşılaştırmaya çevir (`JsonCompareMode.STRICT`): AI sözleşmesine `version` sızmamalı. `ExaminationServiceTest.analysisInputUsesAiAddressAndSkipsUnsupported` beklentisine `"v1"` ekle.

- [ ] **Step 2: Backend testlerini çalıştır.** Beklenen: derleme hatası (`Video` iki parametreli).
- [ ] **Step 3: Uygula.** `prepareForAnalysis` `video.version()` değerini geçirir. `run`, `analyzedRegions` yanında `clipVersions` yazar. `AiModuleClient` isteğe yalnızca `region` ve `url` koyar.
- [ ] **Step 4: Backend testlerini çalıştır.** Beklenen: başarı.
- [ ] **Step 5: Commit:** `Store the clip versions an analysis used`

---

### Task 2: Son sonuç ve doktor değişikliği uçları

**Files:**
- Create: `TreeProbabilities.java`, `AdjustmentDTO.java`, `SaveAdjustmentRequest.java`, `ExaminationAnalysisDTO.java`, migration dosyası (yollar yukarıda)
- Modify: `UsAiAnalysis.java`, `UsAiAnalysisRepository.java`, `AiAnalysisResultDTO.java`, `AiAnalysisService.java`, `AiAnalysisServiceImpl.java`, `AiModuleIntegrationServiceImpl.java`, `AiAnalysisController.java`, `ExaminationService.java`, `01-init.sql`, `backend/DOCKER.md`
- Test: `AiAnalysisServiceTest.java`, `ExaminationServiceTest.java`, `SecurityConfigTest.java`; Create: `backend/src/test/java/com/backend/ai/analysis/AiAnalysisControllerTest.java`

**Interfaces:**
- Produces (HTTP):
  - `GET /api/v1/ai-analysis?patientId=PT-1001` → `[{ "examinationId": "Exam_1001", "analysis": AiAnalysisResultDTO }]`, yalnızca tamamlanmış analizi olan muayeneler
  - `PUT /api/v1/ai-analysis/{uuid}/adjustment`, gövde `{ "nodeProbabilities": {…8 değer…} }` → 200 `AdjustmentDTO`
  - `DELETE /api/v1/ai-analysis/{uuid}/adjustment` → 204
  - Hatalar: geçersiz değer 400, analiz yok 404, tamamlanmamış ya da yerine yenisi gelmiş analiz 409
- Produces (Java):
  - `record AdjustmentDTO(Map<String, Double> nodeProbabilities, String adjustedBy, Instant adjustedAt)`
  - `record SaveAdjustmentRequest(Map<String, Object> nodeProbabilities)`
  - `record ExaminationAnalysisDTO(String examinationId, AiAnalysisResultDTO analysis)`
  - `AiAnalysisResultDTO` yeni alanları: `Instant createdAt`, `AdjustmentDTO adjustment` (yoksa `null`); `static AiAnalysisResultDTO from(UsAiAnalysis)`. `getAnalysis` de bunu kullanır.
  - `static Map<String, Double> TreeProbabilities.requireValid(Object value)`; geçersizse `IllegalArgumentException`. Yalnızca 8 düğümü döner. `TREE_NODES` buraya taşınır, `requireValidProbabilities` bunu çağırır.
  - `Map<String, String> ExaminationService.studyUidsByExaminationId(String patientId)`, PACS sırasıyla
  - `AiAnalysisService`: `List<ExaminationAnalysisDTO> latestByPatient(String patientId)`, `AdjustmentDTO saveAdjustment(UUID id, Map<String, Object> probabilities, User doctor)`, `void removeAdjustment(UUID id)`
  - Repository: `List<UsAiAnalysis> findByExamination_StudyInstanceUidInAndStatusOrderByCreatedAtDesc(Collection<String> studyUids, AnalysisStatus status)` ve `Optional<UsAiAnalysis> findFirstByExamination_IdAndStatusOrderByCreatedAtDesc(Long examinationId, AnalysisStatus status)`

- [ ] **Step 1: Şemayı yaz.** `01-init.sql` içindeki `us_ai_analyses` tablosuna ve migration'a aynı sütunlar:

```sql
-- Doktorun simülatörde değiştirdiği değerler. AI sonucu result_data içinde değişmeden kalır.
ALTER TABLE us_ai_analyses ADD COLUMN IF NOT EXISTS adjusted_probabilities JSONB;
ALTER TABLE us_ai_analyses ADD COLUMN IF NOT EXISTS adjusted_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE us_ai_analyses ADD COLUMN IF NOT EXISTS adjusted_at TIMESTAMP;
```

Entity alanları: `Map<String, Double> adjustedProbabilities` (`resultData` gibi JSON), `@ManyToOne(fetch = EAGER) User adjustedBy`, `LocalDateTime adjustedAt`. `DOCKER.md` içindeki migration komutunun yanına yeni dosyanın komutunu ekle.

- [ ] **Step 2: Başarısız testleri yaz.** `AiAnalysisServiceTest`:

```java
@Test void latestResultPerExaminationIsReturned()
// studyUidsByExaminationId -> {Exam_1001=1.2.3, Exam_1002=4.5.6}; sorgu 1.2.3 için yeni ve eski iki satır döner
assertThat(result).extracting(ExaminationAnalysisDTO::examinationId).containsExactly("Exam_1001");
assertThat(result.get(0).analysis().getAnalysisUuid()).isEqualTo(newer.getAnalysisUuid());

@Test void adjustmentIsStoredNextToTheAiResult()
assertThat(analysis.getResultData()).isEqualTo(resultBefore);
assertThat(analysis.getAdjustedProbabilities()).isEqualTo(values).hasSize(8); // istekteki fazladan anahtar atılır
assertThat(saved.adjustedBy()).isEqualTo("Ahmet Yılmaz");
assertThat(saved.adjustedAt()).isNotNull();

@Test void userNameIsUsedWhenDoctorHasNoFullName()      // adjustedBy() -> "doctor"
@Test void removingTheAdjustmentKeepsTheAiResult()      // üç alan null, resultData aynı
@ParameterizedTest void invalidAdjustmentIsRejected()   // eksik düğüm, 1.2, -0.1, NaN, "0.5", null -> IllegalArgumentException, save çağrılmaz
@Test void unfinishedAnalysisCannotBeAdjusted()         // PROCESSING -> IllegalStateException
@Test void supersededAnalysisCannotBeAdjusted()         // daha yeni tamamlanmış analiz var -> IllegalStateException, save çağrılmaz
```

`ExaminationServiceTest.studyUidsAreKeyedByExaminationId`: `containsExactly(entry("Exam_1001", "1.2.3"))`; accession tekrar ediyorsa anahtar StudyInstanceUID olur.
`AiAnalysisControllerTest` (`standaloneSetup`): 200, 204, 400, 404, 409 kodları ve `$.adjustment` alanı.
`SecurityConfigTest.patientDataEndpoints`: üç yeni uç eklenir.

- [ ] **Step 3: Backend testlerini çalıştır.** Beklenen: derleme hatası (yeni tipler yok).
- [ ] **Step 4: Uygula.** Silme de kaydetme ile aynı 404/409 denetiminden geçer. `examination` boşsa yenisi var mı denetimi atlanır. `LocalDateTime` → `Instant` dönüşümü `ZoneId.systemDefault()` ile yapılır. Controller, kullanıcıyı `@AuthenticationPrincipal User` ile alır; `IllegalArgumentException` 400, `IllegalStateException` 409 olur. `studyUids` boşsa sorgu yapılmaz.
- [ ] **Step 5: Backend testlerini çalıştır.** Beklenen: başarı.
- [ ] **Step 6: Commit:** `Add latest result and doctor adjustment endpoints`

---

### Task 3: Frontend sonuç modeli

**Files:**
- Create: `src/utils/analysisClips.js`, `src/utils/diseaseClassification.js`
- Modify: `src/utils/analysisResult.js`, `src/services/analysisApi.js`, `src/hooks/useAnalysis.js`
- Test: `tests/analysisResult.test.js`; Create: `tests/analysisClips.test.js`, `tests/diseaseClassification.test.js`

**Interfaces:**
- Consumes: Task 1 `clipVersions`, Task 2 uçları.
- Produces:
  - `toAnalysisResult(dto)` → `{ status, analysisId, nodeProbabilities, isMock, analyzedRegions, clipVersions, createdAt, adjustment }`; `useAnalysis.js` içindeki `toResult` buraya taşınır. `adjustment`: `{ nodeProbabilities, adjustedBy, adjustedAt }` ya da `null` (geçersizse de `null`).
  - `summarizeResult(result)` → `{ ai: "RDS 81%", source: "Mock AI result", doctor: "Doctor: TTN 64%" | null }`; AI değeri geçersizse `null`. Tanı adı `badge`, yüzde `percentage`.
  - `formatDateTime(iso)` → tarayıcının saatinde `"20-12-2026 10:15"`
  - `sourceLabel({ isSimulated, isAdjusted, isMock })`; `isAdjusted` → `"Adjusted by doctor"`, `isSimulated` önceliklidir
  - `compareClips(clipVersions, examination)` → `"match" | "changed" | "unknown"`
  - `buildClassification(analysis, clipState)` → `[{ title, note, rows: [{ id, label, probability }] }]`
  - `fetchLatestAnalyses(patientId)` → `Map<examinationId, result>`; `saveAdjustment(analysisId, values | null)` → `null` ise DELETE, değilse PUT, `AdjustmentDTO | null` döner
  - `useAnalysis({ patientId, examinationId, analysisId })` → sonuç ve `isPreviousResult: boolean`

- [ ] **Step 1: Başarısız testleri yaz:**

```js
test("adjustment is kept apart from the AI result", () => {
  const result = toAnalysisResult(completedDto({ adjustment: { nodeProbabilities: ttn, adjustedBy: "A B", adjustedAt } }));
  assert.deepEqual(result.nodeProbabilities, rds);
  assert.deepEqual(result.adjustment.nodeProbabilities, ttn);
});
test("summary names the AI and the doctor's diagnosis", () => {
  assert.deepEqual(summarizeResult(adjustedResult), { ai: "RDS 80%", source: "Mock AI result", doctor: "Doctor: TTN 67%" });
  assert.equal(summarizeResult(untouchedResult).doctor, null);
});
test("dates are shown in the doctor's time zone", () => {
  process.env.TZ = "Europe/Istanbul";
  assert.equal(formatDateTime("2026-12-20T07:15:00Z"), "20-12-2026 10:15");
});
// compareClips: videolar { region: "r1", version: "v1" }, clipVersions { R1: "v1" }
// aynı -> "match"; farklı sürüm, eklenen ya da eksilen bölge -> "changed"; clipVersions veya examination yok -> "unknown"
test("report shows both results under their own title", () => {
  assert.deepEqual(buildClassification(adjustedResult, "match").map((s) => s.title), ["AI result", "Doctor's result"]);
  assert.match(buildClassification(adjustedResult, "match")[1].note, /^Adjusted by A B, /);
});
test("report without an adjustment shows only the AI result", …);   // tek bölüm
test("report uses no result that does not match the current videos", () => {
  for (const state of ["changed", "unknown"]) {
    const sections = buildClassification(adjustedResult, state);
    assert.equal(sections.length, 1);
    assert.deepEqual(sections[0].rows, []);
  }
});
```

`rds` ve `ttn`, `PRESET_SCENARIOS` değerleridir. Beklenen yüzdeler: RDS 0.92 × 0.95 × 0.92 = %80; TTN 0.90 × 0.92 × 0.92 × 0.88 = %67.

- [ ] **Step 2: Frontend testlerini çalıştır.** Beklenen: yeni testler FAIL.
- [ ] **Step 3: Uygula.** Rapor notları: `changed` → `This result belongs to earlier videos. Run the analysis again.`; `unknown` → `This result cannot be checked against the current videos. Run the analysis again.`; `none`, `running`, `failed` metinleri `ReportingPage.jsx` içindeki `analysisNote` ile aynı kalır, eşleşen sonuçta mock etiketi ve `missingRegionsNote` korunur.
  `useAnalysis`: `analysisId` varsa bugünkü gibi bekler. Yoksa ya da analiz `failed` olursa `fetchLatestAnalyses` ile muayenenin son tamamlanan sonucuna döner. Başarısız denemeden sonra dönülen sonuçta `isPreviousResult` `true` olur. Sonuç bulunmazsa durum `none` ya da `failed` kalır. İstek hata verirse durum `failed` olur, `none` değil. Bu görevde iki sayfadaki çağrı da yeni imzaya geçirilir.
- [ ] **Step 4: Frontend testlerini ve `npm.cmd run build` komutunu çalıştır.** Beklenen: `fail 0`, build başarılı.
- [ ] **Step 5: Commit:** `Model saved results and doctor adjustments`

---

### Task 4: Simülatörde otomatik kayıt

**Files:**
- Create: `src/utils/autosave.js`, `src/hooks/useAdjustmentAutosave.js`, `tests/autosave.test.js`
- Modify: `src/services/analysisApi.js`, `src/pages/LusDecisionTreePage.jsx`, `src/components/LusSimulatorControls.jsx`, `src/styles/lus-decision-tree.css`

**Interfaces:**
- Consumes: `saveAdjustment`, `useAnalysis`, `compareClips`, `sourceLabel`, `formatDateTime` (Task 3).
- Produces:
  - `createAutosave({ save, onStatus, delayMs = 1000 })` → `{ schedule(value), flush(): Promise<void>, retry(), hasUnsaved(): boolean }`. `onStatus("saving" | "saved" | "error", { result, error })`.
  - `useAdjustmentAutosave(analysisId)` → `{ status, error, saved, schedule, flush, retry }`; `saved`: son `AdjustmentDTO`, hiç kayıt yapılmadıysa `undefined`
  - `analysisApi.js`: `trackPendingSave(promise)`; `getAnalysis` ve `fetchLatestAnalyses` önce bekleyen kaydın bitmesini bekler (kayıt hata verse de devam eder).

- [ ] **Step 1: Başarısız testleri yaz** (`node:test` sahte zamanlayıcılarıyla):

```js
test("only the last value of a quick series is saved", …);        // 3 schedule, 1000 ms -> saves = [c]
test("requests never overlap and the newest value wins", …);      // a kaydedilirken b, c -> a bitince yalnız c; aynı anda en çok 1 istek
test("null waits its turn behind a running save", …);             // "Back to AI result": saves = [a, null]
test("flush saves at once and resolves when nothing is left", …);
test("a failed value is kept and retry sends it again", …);       // onStatus "error", hasUnsaved() true, retry -> saves = [a, a]
test("a newer value replaces the failed one", …);
```

- [ ] **Step 2: Frontend testlerini çalıştır.** Beklenen: FAIL, modül bulunamadı.
- [ ] **Step 3: `autosave.js` ve hook'u yaz.** Hook, `analysisId` değişince ve sayfadan çıkınca `trackPendingSave(autosave.flush())` çağırır, sonrasında state güncellemez. Sekme gizlenince (`visibilitychange`) `flush` yapar. Kaydedilmemiş değer varken `beforeunload` tarayıcının çıkış uyarısını açar.
- [ ] **Step 4: Ağaç sayfasını bağla:**
  - Gösterilen değer sırası: bu oturumdaki değişiklik → kayıtlı `adjustment` → AI → varsayılan.
  - Kaydırıcı ve örnek senaryo: tamamlanmış analiz varsa `schedule(values)`; yoksa kayıt yok, `Simulated values` ve `Not saved` yazar.
  - "Back to AI result": `schedule(null)` ve hemen `flush()`. Kayıtlı ya da yeni değişiklik varken görünür.
  - Simülatördeki "Reset to defaults", tamamlanmış analiz varken "Back to AI result" olarak çalışır ve öyle yazar. Yoksa varsayılan değerler doktorun sonucu diye kaydolurdu.
  - Başlıkta: `sourceLabel`, `Analysed <tarih>`, değişiklik varsa `<ad>, <tarih>`. `role="status"` ile `Saving…`, `Saved`, `Could not save` ve "Try again" düğmesi. 409'da: `A newer AI result exists. Open the examination again.`, yeniden deneme düğmesi olmadan.
  - `isPreviousResult`: `The latest analysis failed. Showing the previous result.`
  - Videolar `fetchExamination(patientId, examinationId, { force: true })` ile denetlenir; ağaç bunu beklemeden açılır. `changed`: `This result belongs to earlier videos.` `unknown` ya da istek hatası: `Could not check whether the videos have changed.` Analiz yoksa denetim yapılmaz.
- [ ] **Step 5: Frontend testlerini ve build'i çalıştır.** Beklenen: `fail 0`, build başarılı.
- [ ] **Step 6: Commit:** `Save simulator changes automatically`

---

### Task 5: Muayene listesinde sonuç sütunu

**Files:**
- Modify: `src/pages/PatientQueryWorkflowPage.jsx`, `src/utils/analysisResult.js`
- Test: `tests/analysisResult.test.js`

**Interfaces:**
- Consumes: `fetchLatestAnalyses`, `summarizeResult`.
- Produces: `describeResultCell({ status, result })` → `{ kind: "loading" | "error" | "none" | "result", summary }`; `status`: `"loading" | "ready" | "error"`.

- [ ] **Step 1: Başarısız testi yaz:**

```js
test("a failed lookup never looks like an examination without analysis", () => {
  assert.equal(describeResultCell({ status: "error", result: undefined }).kind, "error");
  assert.equal(describeResultCell({ status: "loading", result: undefined }).kind, "loading");
  assert.equal(describeResultCell({ status: "ready", result: undefined }).kind, "none");
  assert.equal(describeResultCell({ status: "ready", result: adjustedResult }).kind, "result");
});
```

- [ ] **Step 2: Frontend testlerini çalıştır.** Beklenen: yeni test FAIL.
- [ ] **Step 3: Uygula.** Muayene listesi sonuçları beklemeden görünür; sonuçlar ayrı istekle gelir ve `latestSearchRef` ile eski aramanın yanıtı atılır. "AI result" sütunu `Videos` sütunundan sonra gelir, açılan satırın `colSpan` değeri 5 olur. Hücre: `loading` `…`, `error` `Could not load`, `none` `–`, `result` düğme: AI tanısı, altında kaynak etiketi ve varsa `Doctor: …`. Düğmenin `aria-label` değeri `Open result of <examinationId>`.
  Tıklama: `setActiveWorkflowContext({ patientId, examinationId, analysisId })`, ardından `/decision-tree/REP-2001` adresine `{ patientId, examinationId }` route state'i ile gidilir (`REP-2001` akciğer raporudur; etkin rapor EKG akışına ait olabilir).
- [ ] **Step 4: Frontend testlerini ve build'i çalıştır.** Beklenen: `fail 0`, build başarılı.
- [ ] **Step 5: Commit:** `Show saved results in the examination list`

---

### Task 6: Rapor, belgeler ve uçtan uca deneme

**Files:**
- Modify: `src/pages/ReportingPage.jsx`, `src/components/ReportPdfDocument.jsx`, `CLAUDE.md`, `neoai-frontend/README.md`

**Interfaces:**
- Consumes: `buildClassification`, `compareClips`, `useAnalysis`.

- [ ] **Step 1: Raporu bağla.** `buildClassification(analysis, compareClips(analysis.clipVersions, examination))` bir kez hesaplanır; ekran ve PDF aynı diziyi çizer (`pdfReportData.classification`, eski `analysisNote` ve `diagnosisProbabilities` kalkar). Bölüm adı ikisinde de `4. Disease Classification`. İki sonuç geniş ekranda ve PDF'te yan yana, dar ekranda alt alta durur. `isPreviousResult` ise ağaçtaki aynı cümle yazılır.
- [ ] **Step 2: Belgeleri güncelle.** `CLAUDE.md`: son tamamlanan analiz kuralı, doktor değerlerinin ayrı sütunlarda durduğu, `clipVersions`, yeni migration ve `TREE_NODES` listesinin yeni yeri (`TreeProbabilities`).
- [ ] **Step 3: Bütün testleri ve build'i çalıştır.** Beklenen: hepsi başarılı.
- [ ] **Step 4: Migration'ı çalışan veritabanına uygula** (`DOCKER.md` içindeki komutla), ardından backend'i yeniden derleyip başlat. Beklenen: üç `ALTER TABLE`, backend `validate` denetiminden geçip açılır.
- [ ] **Step 5: Tarayıcıda dene:**
  1. PT-1001'de bir muayeneyi analiz et. Yeni sekmede arama ekranını aç: sonuç sütunda görünür, tıklayınca ağaç açılır.
  2. Kaydırıcıyı oynat, "Saved" yazısını gör, sayfayı yeniden aç: değer, ad ve doğru saat durur. Liste `Doctor: …` gösterir.
  3. Kaydırıcıyı oynatıp hemen "Go to report"a bas: rapor ve PDF son değeri "Doctor's result" altında gösterir.
  4. "Back to AI result": yenileyince AI sonucu gelir, listede ve raporda doktor sonucu kalmaz.
  5. Analizi yeniden çalıştır: liste tek sonuç gösterir, doktor değişikliği sıfırlanmıştır.
  6. AI modülünü durdurup analiz et: önceki sonuç, uyarıyla birlikte görünür. Modülü yeniden başlat.
  7. Analizin `clipVersions` alanı olmayan eski bir muayenede ağaç uyarıyla açılır, rapor sonucu kullanmaz.
- [ ] **Step 6: Commit:** `Show the doctor's result in the report`
