"""Örnek LUS videolarını DICOM'a çevirip Orthanc'a yükler.

MP4 yeniden sıkıştırılmaz, olduğu gibi DICOM kaydının içine konur. Kimlikler muayene ve
bölgeden üretildiği için betik tekrar çalışınca kopya kayıt oluşmaz.
"""

import json
import os
import subprocess
from dataclasses import dataclass
from datetime import datetime
from io import BytesIO
from pathlib import Path

import httpx
from pydicom import dcmwrite
from pydicom.dataset import Dataset, FileMetaDataset
from pydicom.encaps import encapsulate
from pydicom.uid import MPEG4HP41, UltrasoundMultiFrameImageStorage, generate_uid

VIDEO_DIR = Path(__file__).parent / "videos"
REGIONS = ("R1", "R2", "R3", "R4", "R5", "R6")


@dataclass(frozen=True)
class SampleStudy:
    patient_id: str
    exam_id: str
    date_time: datetime


SAMPLE_STUDIES = [
    SampleStudy("PT-1001", "Exam_1001", datetime(2026, 1, 3, 9, 7)),
    SampleStudy("PT-1001", "Exam_1002", datetime(2026, 2, 6, 10, 14)),
    SampleStudy("PT-1001", "Exam_1003", datetime(2026, 3, 9, 11, 21)),
    SampleStudy("PT-1002", "Exam_1101", datetime(2026, 5, 23, 10, 47)),
    SampleStudy("PT-1002", "Exam_1102", datetime(2026, 6, 26, 11, 54)),
]


def probe(path: Path) -> tuple[int, float]:
    """Videonun kare sayısını ve saniyedeki kare hızını döner."""
    output = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0",
         "-show_entries", "stream=nb_frames,r_frame_rate", "-of", "json", str(path)],
        check=True, capture_output=True, text=True,
    ).stdout
    stream = json.loads(output)["streams"][0]
    numerator, denominator = stream["r_frame_rate"].split("/")
    return int(stream["nb_frames"]), int(numerator) / int(denominator)


def build_dicom(video: bytes, study: SampleStudy, region: str, frame_count: int, fps: float) -> Dataset:
    study_uid = generate_uid(entropy_srcs=["neoai", study.patient_id, study.exam_id])
    series_uid = generate_uid(entropy_srcs=["neoai", study.patient_id, study.exam_id, region])
    instance_uid = generate_uid(entropy_srcs=["neoai", study.patient_id, study.exam_id, region, "video"])
    date, time = study.date_time.strftime("%Y%m%d"), study.date_time.strftime("%H%M%S")

    ds = Dataset()
    ds.file_meta = FileMetaDataset()
    ds.file_meta.MediaStorageSOPClassUID = UltrasoundMultiFrameImageStorage
    ds.file_meta.MediaStorageSOPInstanceUID = instance_uid
    ds.file_meta.TransferSyntaxUID = MPEG4HP41

    ds.SOPClassUID = UltrasoundMultiFrameImageStorage
    ds.SOPInstanceUID = instance_uid
    ds.StudyInstanceUID = study_uid
    ds.SeriesInstanceUID = series_uid

    ds.PatientID = study.patient_id
    ds.PatientName = study.patient_id
    ds.PatientBirthDate = ""
    ds.PatientSex = ""

    ds.AccessionNumber = study.exam_id
    ds.StudyID = study.exam_id
    ds.StudyDescription = "Neonatal lung ultrasound"
    ds.ReferringPhysicianName = ""
    ds.StudyDate = ds.SeriesDate = ds.ContentDate = date
    ds.StudyTime = ds.SeriesTime = ds.ContentTime = time

    ds.Modality = "US"
    ds.Manufacturer = "NeoAI sample"
    ds.SeriesDescription = region
    ds.SeriesNumber = int(region[1:])
    ds.InstanceNumber = 1
    ds.ImageType = ["ORIGINAL", "PRIMARY"]

    ds.Rows = ds.Columns = 512
    ds.NumberOfFrames = frame_count
    ds.FrameTime = f"{1000 / fps:.6g}"
    ds.CineRate = round(fps)
    ds.FrameIncrementPointer = 0x00181063  # FrameTime
    ds.SamplesPerPixel = 3
    ds.PhotometricInterpretation = "YBR_PARTIAL_420"
    ds.PlanarConfiguration = 0
    ds.BitsAllocated = ds.BitsStored = 8
    ds.HighBit = 7
    ds.PixelRepresentation = 0
    ds.LossyImageCompression = "01"

    # Standart, H.264 akışının tek parça olmasını ister
    ds.PixelData = encapsulate([video], has_bot=False)
    ds["PixelData"].VR = "OB"
    ds["PixelData"].is_undefined_length = True
    return ds


def upload_all(client: httpx.Client) -> None:
    for study in SAMPLE_STUDIES:
        for region in REGIONS:
            path = VIDEO_DIR / f"{region.lower()}.mp4"
            frame_count, fps = probe(path)
            buffer = BytesIO()
            dcmwrite(buffer, build_dicom(path.read_bytes(), study, region, frame_count, fps),
                     enforce_file_format=True)
            response = client.post("/instances", content=buffer.getvalue())
            response.raise_for_status()
            print(study.patient_id, study.exam_id, region, response.json()["Status"])


if __name__ == "__main__":
    with httpx.Client(
        base_url=os.environ["ORTHANC_URL"],
        auth=("gateway", os.environ["ORTHANC_PASSWORD"]),
        timeout=60,
        # İlk kurulumda Orthanc kabı başlamış ama henüz dinlemiyor olabilir
        transport=httpx.HTTPTransport(retries=6),
    ) as orthanc:
        upload_all(orthanc)
