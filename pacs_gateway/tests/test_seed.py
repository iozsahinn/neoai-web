from pathlib import Path

from seed.load_samples import SAMPLE_STUDIES, build_dicom, probe

VIDEOS = Path(__file__).parent.parent / "seed" / "videos"


def build(region):
    video = (VIDEOS / f"{region.lower()}.mp4").read_bytes()
    return build_dicom(video, SAMPLE_STUDIES[0], region, frame_count=143, fps=30)


def test_dicom_fields_and_untouched_video():
    ds = build("R1")
    assert ds.file_meta.TransferSyntaxUID == "1.2.840.10008.1.2.4.102"
    assert ds.SOPClassUID == "1.2.840.10008.5.1.4.1.1.3.1"
    assert (ds.PatientID, ds.AccessionNumber, ds.SeriesDescription) == ("PT-1001", "Exam_1001", "R1")
    assert (ds.Modality, ds.Rows, ds.Columns, ds.NumberOfFrames) == ("US", 512, 512, 143)
    assert (ds.StudyDate, ds.StudyTime) == ("20260103", "090700")
    assert (VIDEOS / "r1.mp4").read_bytes() in ds.PixelData


def test_uids_are_stable_and_distinct():
    a, again, other = build("R1"), build("R1"), build("R2")
    assert a.SOPInstanceUID == again.SOPInstanceUID != other.SOPInstanceUID
    assert a.StudyInstanceUID == other.StudyInstanceUID
    assert a.SeriesInstanceUID != other.SeriesInstanceUID


def test_probe_reads_frame_count_and_rate():
    assert probe(VIDEOS / "r1.mp4") == (143, 30.0)


def test_sample_studies():
    assert [(s.patient_id, s.exam_id, s.date_time.isoformat(" ", "minutes")) for s in SAMPLE_STUDIES] == [
        ("PT-1001", "Exam_1001", "2026-01-03 09:07"),
        ("PT-1001", "Exam_1002", "2026-02-06 10:14"),
        ("PT-1001", "Exam_1003", "2026-03-09 11:21"),
        ("PT-1002", "Exam_1101", "2026-05-23 10:47"),
        ("PT-1002", "Exam_1102", "2026-06-26 11:54"),
    ]
