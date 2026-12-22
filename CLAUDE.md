# NeoAI

Yenidoğan yoğun bakımı için yapay zekâ destekli klinik karar destek uygulaması (TOBB ETÜ BİL495/496).
Kullanıcıyla Türkçe konuş; yaptığın değişiklikleri nedenleriyle, öğreterek açıkla.

## Mimari

- `backend/`: Spring Boot 3.4 REST API (Maven, JPA, PostgreSQL 16, JWT). Kök paket `com.backend`:
  - `auth/`, `config/`: JWT ile stateless güvenlik, CORS, Google Cloud Storage (GCS) istemcisi. `/api/v1/auth/**` dışındaki her uç token ister.
  - `model/`: kullanıcı ve muayene entity'leri, repository'ler, `/api/v1/users`.
  - `datamanagment/` (paket adı böyle yazılmış), `cloud/`: GCS'teki muayene videoları, `/api/v1/examinations` ve `/api/v1/assets`.
  - `ai/analysis/`: `/api/v1/ai-analysis`. Analiz kaydı açar, ama gerçek model çağrısı henüz yok.
- `backend/docker/postgres/init/01-init.sql`: veritabanı şeması ve örnek veriler.
- `neoai-frontend/`: React 18 + Vite + MUI, düz JavaScript (TypeScript yok).
  - Rotalar `src/App.jsx` içinde. Akış: sorgu → veri seçimi → ön işleme → AI modülü → sonuç → rapor.
  - Akışın üç çeşidi var: ultrason (eksiz), `PulseOximeter`, `EcgPulseOximeter`.
  - `src/services/httpClient.js`: ortak axios istemcisi; token'ı ekler, hataları toast olarak gösterir.
  - `src/utils/lusDecisionTreeEngine.js`: akciğer ultrasonu karar ağacının olasılık hesabı. Çizimi `LusDecisionTreeViewer.jsx` yapar.

**Gerçek ve mock ayrımı:** Frontend'de yalnızca giriş, profil ve kullanıcı yönetimi backend'e bağlı. Hasta, muayene ve rapor verisi `src/services/mockApi.js` ile `src/data/mockData.js` dosyalarından gelir. `systemApi.js` içindeki `/api/health` ve `/api/logs` uçları backend'de yok.

## Çalıştırma

Gerekenler: JDK 21, Maven, Docker Desktop, Node.js.

```powershell
# Yalnızca veritabanı (backend/ içinde)
docker compose up -d postgres
# Backend, http://localhost:8080 (backend/ içinde)
mvn spring-boot:run
# Backend + veritabanı birlikte; üstteki mvn komutunun yerine
docker compose up -d --build

# Frontend, http://localhost:5173 (neoai-frontend/ içinde)
npm.cmd install
npm.cmd run dev
npm.cmd run build
```

- Backend, `backend/src/main/resources/gcp-key.json` olmadan açılmaz.
- Demo hesapları `backend/DOCKER.md` içinde.
- Otomatik test ve lint yok. Değişiklikten sonra en azından `mvn compile` ve `npm.cmd run build` çalıştır.

## Java sürümü

Projenin sürümü **Java 21**: Dockerfile, backend README ve çalışma logları 21 kullanıyor. `pom.xml` içindeki `java.version` ise 17; bu, JDK 21 ile Java 17 uyumlu bytecode üretir. 17 kaldığı sürece Java 21'e özgü dil özellikleri ve API'ler derlenmez.

## Kurallar

- `gcp-key.json` dosyasını açma, içeriğini yazdırma, asla commit etme. Anahtar derlemede JAR'a ve Docker imajına da girer; bunları paylaşma.
- Kullanıcının onayı olmadan commit veya push yapma. İşi `main` yerine `feat/...` dalında yap, pull request ile birleştir.
- `docker compose down -v` veritabanını siler; önce sor.
- Entity değişirse `01-init.sql` dosyasını da güncelle: Docker'daki backend şemayı `validate` ile denetler ve uyuşmazsa açılmaz. SQL yalnızca boş volume'da çalışır.
- Backend'e giden istekleri `httpClient.js` içindeki `api` ile yap.
- Karar ağacında düğüm veya tanı değişirse motoru, senaryoları, SVG çizimini ve simülatör metinlerini birlikte güncelle. Tanı olasılıklarının toplamı 1 olmalı.
