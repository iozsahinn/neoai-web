"""SSD'deki geçici video kopyaları. Asıl kayıt PACS'tadır; silinen kopya yeniden çekilir."""

import json
import os
import shutil
import subprocess
import threading
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

from app.orthanc import OrthancClient

# H.264 (MP4) taşıyan DICOM biçimleri; tarayıcı bunları oynatabilir
MP4_SYNTAXES = {"1.2.840.10008.1.2.4.102", "1.2.840.10008.1.2.4.103"}


@dataclass(frozen=True)
class Video:
    region: str
    ready: bool
    duration_seconds: float = 0
    size_bytes: int = 0


class StudyStore:
    def __init__(self, data_dir: Path, orthanc: OrthancClient, idle_seconds: int):
        self._data_dir = data_dir
        self._orthanc = orthanc
        self._idle_seconds = idle_seconds
        self._locks = defaultdict(threading.Lock)
        self._locks_guard = threading.Lock()

    def _lock(self, study_uid: str) -> threading.Lock:
        with self._locks_guard:
            return self._locks[study_uid]

    def prepare(self, study_uid: str) -> list[Video] | None:
        """Muayenenin videolarını SSD'ye koyar. Muayene PACS'ta yoksa None döner."""
        with self._lock(study_uid):
            instances = self._orthanc.region_instances(study_uid)
            if not instances:
                return None
            folder = self._data_dir / study_uid
            folder.mkdir(parents=True, exist_ok=True)
            os.utime(folder)
            manifest_path = folder / "manifest.json"
            manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}

            for region, instance in sorted(instances.items()):
                if manifest.get(region, {}).get("instance") != instance:
                    duration = self._fetch(folder, region, instance)
                    manifest[region] = {"instance": instance, "duration": duration}
                    partial = folder / "manifest.part"
                    partial.write_text(json.dumps(manifest))
                    os.replace(partial, manifest_path)

            return [self._describe(folder, region, manifest[region]["duration"]) for region in sorted(instances)]

    @staticmethod
    def _describe(folder: Path, region: str, duration: float | None) -> Video:
        if duration is None:
            return Video(region, ready=False)
        return Video(region, True, duration, (folder / f"{region}.mp4").stat().st_size)

    def _fetch(self, folder: Path, region: str, instance: str) -> float | None:
        """Videoyu indirir ve süresini döner. Oynatılabilir bir MP4 değilse None döner."""
        video, thumbnail = folder / f"{region}.mp4", folder / f"{region}.jpg"
        video_part, thumbnail_part = folder / f"{region}.mp4.part", folder / f"{region}.jpg.part"
        try:
            duration = None
            if self._orthanc.transfer_syntax(instance) in MP4_SYNTAXES:
                self._orthanc.download_video(instance, video_part)
                duration = self._inspect(video_part, thumbnail_part)
            if duration is None:
                video.unlink(missing_ok=True)
                thumbnail.unlink(missing_ok=True)
                return None
            os.replace(video_part, video)
            os.replace(thumbnail_part, thumbnail)
            return duration
        finally:
            video_part.unlink(missing_ok=True)
            thumbnail_part.unlink(missing_ok=True)

    @staticmethod
    def _inspect(video: Path, thumbnail: Path) -> float | None:
        with video.open("rb") as file:
            if file.read(8)[4:] != b"ftyp":
                return None
        try:
            probe = subprocess.run(
                ["ffprobe", "-v", "error", "-select_streams", "v:0",
                 "-show_entries", "stream=duration", "-of", "csv=p=0", str(video)],
                check=True, capture_output=True, text=True, timeout=30)
            subprocess.run(
                ["ffmpeg", "-v", "error", "-y", "-i", str(video), "-frames:v", "1",
                 "-c:v", "mjpeg", "-f", "image2", "-update", "1", str(thumbnail)],
                check=True, capture_output=True, timeout=30)
            return round(float(probe.stdout), 2)
        except (subprocess.SubprocessError, ValueError):
            return None

    def cleanup(self, now: float) -> None:
        for folder in self._data_dir.iterdir():
            if not folder.is_dir():
                continue
            with self._lock(folder.name):
                if now - folder.stat().st_mtime > self._idle_seconds:
                    shutil.rmtree(folder)
