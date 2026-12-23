import hmac
import logging
import os
import re
import threading
import time
from contextlib import asynccontextmanager

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from app.config import Settings
from app.links import sign_path, verify
from app.orthanc import OrthancClient, OrthancUnavailable
from app.store import StudyStore

logger = logging.getLogger("uvicorn.error")

UID = re.compile(r"(?=.{1,64}\Z)[0-9]+(\.[0-9]+)*\Z")
# Orthanc aramasında *, ? ve \ joker karakterdir; kabul edilirse başka hastalar da listelenir
PATIENT_ID = re.compile(r"[A-Za-z0-9_-]{1,64}\Z")
FILE_NAME = re.compile(r"R[1-6]\.(mp4|jpg)\Z")
MEDIA_TYPES = {"mp4": "video/mp4", "jpg": "image/jpeg"}


CLEANUP_INTERVAL_SECONDS = 3600


def _cleanup_loop(store: StudyStore, stop: threading.Event) -> None:
    while True:
        try:
            store.cleanup(time.time())
        except OSError:
            logger.exception("SSD temizliği tamamlanamadı")
        if stop.wait(CLEANUP_INTERVAL_SECONDS):
            return


def create_app(settings: Settings, transport: httpx.BaseTransport | None = None) -> FastAPI:
    orthanc = OrthancClient(httpx.Client(
        base_url=settings.orthanc_url, auth=(settings.orthanc_user, settings.orthanc_password),
        timeout=httpx.Timeout(30, connect=3), transport=transport))
    store = StudyStore(settings.data_dir, orthanc, settings.idle_seconds)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        stop = threading.Event()
        threading.Thread(target=_cleanup_loop, args=(store, stop), daemon=True).start()
        yield
        stop.set()

    app = FastAPI(title="NeoAI PACS gateway", lifespan=lifespan)
    app.state.store = store
    # Ekran kareleri canvas'a çizebilsin diye tarayıcının izin başlığını görmesi gerekir
    app.add_middleware(CORSMiddleware, allow_origins=list(settings.allowed_origins),
                       allow_methods=["GET"], allow_headers=["Range"])

    @app.exception_handler(OrthancUnavailable)
    def pacs_unavailable(_, error: OrthancUnavailable):
        logger.warning("Orthanc'a ulaşılamadı: %s", error)
        return JSONResponse({"detail": "PACS is unavailable."}, status_code=503)

    def require_service_key(x_service_key: str = Header("")):
        if not hmac.compare_digest(x_service_key.encode(), settings.service_key.encode()):
            raise HTTPException(401)

    @app.get("/patients/{patient_id}/studies", dependencies=[Depends(require_service_key)])
    def list_studies(patient_id: str):
        if not PATIENT_ID.match(patient_id):
            raise HTTPException(400, "Invalid patient id.")
        return [{"studyUid": study.uid, "examinationId": study.examination_id,
                 "dateTime": study.date_time and study.date_time.isoformat(), "regions": study.regions}
                for study in orthanc.studies(patient_id)]

    @app.post("/studies/{study_uid}/prepare", dependencies=[Depends(require_service_key)])
    def prepare_study(study_uid: str):
        if not UID.match(study_uid):
            raise HTTPException(400, "Invalid study UID.")
        videos = store.prepare(study_uid)
        if videos is None:
            raise HTTPException(404, "Study not found.")
        expires = int(time.time()) + settings.link_ttl_seconds

        def describe(video):
            if not video.ready:
                return {"region": video.region, "status": "unsupported"}
            path = f"/files/{study_uid}/{video.region}"
            return {"region": video.region, "status": "ready", "version": video.version,
                    "videoPath": sign_path(f"{path}.mp4", expires, settings.link_secret),
                    "thumbnailPath": sign_path(f"{path}.jpg", expires, settings.link_secret),
                    "durationSeconds": video.duration_seconds, "sizeBytes": video.size_bytes}

        return {"studyUid": study_uid, "expiresAt": expires, "videos": [describe(video) for video in videos]}

    @app.get("/files/{study_uid}/{file_name}")
    def get_file(study_uid: str, file_name: str, expires: int = 0, signature: str = ""):
        if not UID.match(study_uid) or not FILE_NAME.match(file_name):
            raise HTTPException(404)
        if not verify(f"/files/{study_uid}/{file_name}", expires, signature, settings.link_secret, time.time()):
            raise HTTPException(403, "Link is invalid or expired.")
        path = settings.data_dir / study_uid / file_name
        try:
            os.utime(path.parent)  # temizlik, son kullanımı buradan anlar
            stat = path.stat()
        except FileNotFoundError:
            raise HTTPException(404) from None
        return FileResponse(path, stat_result=stat, media_type=MEDIA_TYPES[path.suffix[1:]],
                            headers={"Cache-Control": "private"})

    return app


def create_app_from_env() -> FastAPI:
    return create_app(Settings.from_env())
