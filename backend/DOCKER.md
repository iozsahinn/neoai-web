# Backend Docker Setup

Start the backend application and PostgreSQL database from the `backend` directory:

1. Copy `.env.example` to `.env` and set each of the three values to a long random text (letters and digits only, at least 32 characters).
2. Start everything:

```powershell
docker compose up -d --build
```

3. Load the sample ultrasound videos into PACS (once; running it again adds nothing):

```powershell
docker compose --profile seed run --rm pacs-seed
```

Saved analysis results stay in the database across restarts. To start testing without them, clear them before starting. This permanently deletes every analysis result, including the doctor's changes, and keeps users, examinations and videos:

```powershell
docker compose run --rm reset-analyses
docker compose up -d --build
```

The backend (8080) and PostgreSQL (5432) accept connections from your network. The other services only accept connections from this computer.

| Service | Address |
|---|---|
| Backend | `http://localhost:8080` |
| Orthanc (PACS) | `http://localhost:8043`, user `gateway`, password `ORTHANC_PASSWORD` from `.env`; DICOM port `4243` |
| PACS gateway | `http://localhost:8090` |
| Mock AI module | `http://localhost:8001` |

This starts PostgreSQL on `localhost:5432` with:

- database: `neoai_db`
- user: `postgres`
- password: `12345`

Seeded example users:

- doctor / doctor123
- admin / admin123
- 45 additional Turkish-named doctor users / doctor123

Seeded baseline catalog data:

- ultrasound AI modules:
  - `RDS_SCORING`
  - `B_LINE_DETECTION`
- ultrasound preprocessing operations:
  - `MEDIAN_BLUR`
  - `CLAHE`
  - `GAUSSIAN_BLUR`
- default per-user ultrasound preprocessing settings for all seeded users

If your database was created before the saved analysis results were added, update the tables first (keeps all data):

```powershell
Get-Content docker/postgres/migrations/2026-12-23-study-instance-uid.sql | docker exec -i neoai-postgres psql -U postgres -d neoai_db
Get-Content docker/postgres/migrations/2026-12-23-analysis-adjustments.sql | docker exec -i neoai-postgres psql -U postgres -d neoai_db
```

The seed SQL only runs when the Postgres volume is created for the first time. If you already have an older local volume and want to seed these users again, note that `down -v` also deletes everything stored in PACS:

```powershell
docker compose down -v
docker compose up -d
docker compose --profile seed run --rm pacs-seed
```
