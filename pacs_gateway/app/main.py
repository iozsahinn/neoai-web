import os
import re
import time

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from app.config import Settings
from app.links import verify

UID = re.compile(r"(?=.{1,64}\Z)[0-9]+(\.[0-9]+)*\Z")
FILE_NAME = re.compile(r"R[1-6]\.(mp4|jpg)\Z")
MEDIA_TYPES = {"mp4": "video/mp4", "jpg": "image/jpeg"}


def create_app(settings: Settings) -> FastAPI:
    app = FastAPI(title="NeoAI PACS gateway")
    # Ekran kareleri canvas'a çizebilsin diye tarayıcının izin başlığını görmesi gerekir
    app.add_middleware(CORSMiddleware, allow_origins=list(settings.allowed_origins),
                       allow_methods=["GET"], allow_headers=["Range"])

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
