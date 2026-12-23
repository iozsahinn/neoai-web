"""Kurepa ağacı için mock AI modülü. Gerçek modül aynı istek ve yanıt biçimiyle bunun yerini alacak."""

import logging
import random
import subprocess
import tempfile
from pathlib import Path
from typing import Literal

import httpx
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from app.scenarios import choose_scenario

FRAME_SIZE = 512
# httpx INFO düzeyinde tam adresi, yani imzalı linki log'a yazar
logging.getLogger("httpx").setLevel(logging.WARNING)


class VideoInput(BaseModel):
    region: Literal["R1", "R2", "R3", "R4", "R5", "R6"]
    url: str


class AnalyzeRequest(BaseModel):
    analysisId: str
    studyUid: str
    videos: list[VideoInput] = Field(min_length=1)


class Box(BaseModel):
    region: str
    frameIndex: int
    x: int
    y: int
    width: int
    height: int
    confidence: float


class AnalyzeResponse(BaseModel):
    modelVersion: str
    isMock: bool
    nodeProbabilities: dict[str, float]
    boxes: list[Box]


def count_frames(path: Path) -> int:
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-count_packets", "-select_streams", "v:0",
         "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", str(path)],
        check=True, capture_output=True, text=True, timeout=30)
    return int(probe.stdout)


def download_and_count(http: httpx.Client, video: VideoInput, folder: Path) -> int:
    """Videoyu linkten indirir, okunabildiğini doğrular ve kare sayısını döner."""
    path = folder / f"{video.region}.mp4"
    try:
        with http.stream("GET", video.url) as response:
            response.raise_for_status()
            with path.open("wb") as file:
                for chunk in response.iter_bytes():
                    file.write(chunk)
        frame_count = count_frames(path)
        if frame_count == 0:
            raise ValueError("no frames")
        return frame_count
    except (httpx.HTTPError, httpx.InvalidURL, subprocess.SubprocessError, ValueError):
        raise HTTPException(422, f"Video of region {video.region} could not be read.") from None


def mock_box(study_uid: str, region: str, frame_count: int) -> Box:
    rng = random.Random(f"{study_uid}/{region}")
    width, height = rng.randint(30, 60), rng.randint(150, 250)
    return Box(region=region, frameIndex=rng.randrange(frame_count), width=width, height=height,
               x=rng.randint(0, FRAME_SIZE - width), y=rng.randint(0, FRAME_SIZE - height),
               confidence=round(rng.uniform(0.7, 0.95), 2))


def create_app(transport: httpx.BaseTransport | None = None) -> FastAPI:
    app = FastAPI(title="NeoAI mock AI module")
    http = httpx.Client(timeout=30, transport=transport)

    @app.post("/analyze")
    def analyze(request: AnalyzeRequest) -> AnalyzeResponse:
        with tempfile.TemporaryDirectory() as folder:
            boxes = [mock_box(request.studyUid, video.region, download_and_count(http, video, Path(folder)))
                     for video in request.videos]
        return AnalyzeResponse(modelVersion="mock-1", isMock=True,
                               nodeProbabilities=choose_scenario(request.studyUid), boxes=boxes)

    return app
