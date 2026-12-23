"""Orthanc REST istemcisi. Bölge adı SeriesDescription alanından gelir."""

from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import httpx

REGIONS = ("R1", "R2", "R3", "R4", "R5", "R6")


class OrthancUnavailable(Exception):
    pass


@dataclass(frozen=True)
class Study:
    uid: str
    examination_id: str
    date_time: datetime | None
    regions: list[str]


def _parse_date_time(date: str, time: str) -> datetime | None:
    # DICOM saati "090700" ya da "090700.123" olabilir; eksik kısım sıfır sayılır
    try:
        return datetime.strptime(date + time.split(".")[0].ljust(6, "0"), "%Y%m%d%H%M%S")
    except ValueError:
        return None  # DICOM tarihi boş olabilir; tek kayıt bütün listeyi düşürmemeli


class OrthancClient:
    def __init__(self, http: httpx.Client):
        self._http = http

    def _find(self, level: str, query: dict) -> list[dict]:
        # Orthanc varsayılan olarak büyük/küçük harfi ayırmaz; "pt-1" ile "PT-1" farklı hastalardır
        body = {"Level": level, "Query": query, "Expand": True, "CaseSensitive": True}
        try:
            response = self._http.post("/tools/find", json=body)
            response.raise_for_status()
            return response.json()
        except httpx.HTTPError as error:
            raise OrthancUnavailable(type(error).__name__) from error

    def studies(self, patient_id: str) -> list[Study]:
        found = []
        for study in self._find("Study", {"PatientID": patient_id}):
            tags = study["MainDicomTags"]
            uid = tags["StudyInstanceUID"]
            found.append(Study(uid, tags.get("AccessionNumber", ""),
                               _parse_date_time(tags.get("StudyDate", ""), tags.get("StudyTime", "")),
                               sorted(self.region_instances(uid))))
        return sorted(found, key=lambda study: study.date_time or datetime.min, reverse=True)

    def region_instances(self, study_uid: str) -> dict[str, str]:
        """Bölge -> instance kimliği. Aynı bölge iki kez çekilmişse en son çekilen alınır."""
        latest = {}
        for series in self._find("Series", {"StudyInstanceUID": study_uid}):
            tags = series["MainDicomTags"]
            region = tags.get("SeriesDescription", "").strip()
            if region not in REGIONS or not series["Instances"]:
                continue
            candidate = (tags.get("SeriesDate", ""), tags.get("SeriesTime", ""), self._last_instance(series))
            latest[region] = max(latest.get(region, candidate), candidate)
        return {region: instance for region, (_, _, instance) in latest.items()}

    def _last_instance(self, series: dict) -> str:
        if len(series["Instances"]) == 1:
            return series["Instances"][0]

        def number(instance: dict) -> int:
            try:
                return int(instance["MainDicomTags"].get("InstanceNumber", ""))
            except ValueError:
                return -1

        # Orthanc'ın "Instances" listesi çekim sırasında olmayabilir
        found = self._find("Instance", {"SeriesInstanceUID": series["MainDicomTags"]["SeriesInstanceUID"]})
        return max(found, key=number)["ID"]

    def transfer_syntax(self, instance: str) -> str:
        try:
            response = self._http.get(f"/instances/{instance}/metadata/TransferSyntax")
            response.raise_for_status()
            return response.text.strip()
        except httpx.HTTPError as error:
            raise OrthancUnavailable(type(error).__name__) from error

    def download_video(self, instance: str, target: Path) -> None:
        try:
            with self._http.stream("GET", f"/instances/{instance}/frames/0/raw") as response:
                response.raise_for_status()
                with target.open("wb") as file:
                    for chunk in response.iter_bytes():
                        file.write(chunk)
        except httpx.HTTPError as error:
            raise OrthancUnavailable(type(error).__name__) from error
