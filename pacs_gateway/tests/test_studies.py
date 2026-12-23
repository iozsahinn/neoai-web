import os
import time
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.config import Settings
from app.store import StudyStore
from fake_orthanc import MP4, FakeOrthanc

KEY = {"X-Service-Key": "key"}
UID = "1.2.3"
ALL = ["R1", "R2", "R3", "R4", "R5", "R6"]


@pytest.fixture
def orthanc():
    fake = FakeOrthanc()
    fake.add(UID, "PT-1001", "Exam_1001", "20260103", "090700", ALL)
    fake.add("1.2.4", "PT-1001", "Exam_1002", "20260206", "101400", ["R2", "R1", "M-MODE"])
    fake.add("1.2.5", "PT-1002", "Exam_1101", "20260523", "104700", ["R1"])
    return fake


@pytest.fixture
def client(tmp_path, orthanc):
    settings = Settings(orthanc_url="http://orthanc", orthanc_user="gateway", orthanc_password="p",
                        service_key="key", link_secret="secret", data_dir=tmp_path,
                        allowed_origins=("http://localhost:5173",))
    return TestClient(create_app(settings, transport=httpx.MockTransport(orthanc)))


def prepare(client, uid=UID):
    response = client.post(f"/studies/{uid}/prepare", headers=KEY)
    assert response.status_code == 200, response.text
    return response.json()


def region_of(body, region):
    return next(video for video in body["videos"] if video["region"] == region)


@pytest.mark.parametrize("headers", [{}, {"X-Service-Key": "wrong"}])
def test_wrong_service_key_is_401(client, orthanc, headers):
    assert client.get("/patients/PT-1001/studies", headers=headers).status_code == 401
    assert client.post(f"/studies/{UID}/prepare", headers=headers).status_code == 401
    assert orthanc.calls == []


@pytest.mark.parametrize("patient_id", ["*", "PT-100%3F", "PT-1001%5CPT-1002", "a" * 65])
def test_wildcard_patient_id_is_400(client, orthanc, patient_id):
    assert client.get(f"/patients/{patient_id}/studies", headers=KEY).status_code == 400
    assert orthanc.calls == []


def test_lists_studies_newest_first_with_regions(client):
    assert client.get("/patients/PT-1001/studies", headers=KEY).json() == [
        {"studyUid": "1.2.4", "examinationId": "Exam_1002", "dateTime": "2026-02-06T10:14:00",
         "regions": ["R1", "R2"]},
        {"studyUid": UID, "examinationId": "Exam_1001", "dateTime": "2026-01-03T09:07:00", "regions": ALL},
    ]


def test_unknown_patient_returns_empty_list(client):
    response = client.get("/patients/PT-9999/studies", headers=KEY)
    assert (response.status_code, response.json()) == (200, [])


def test_prepare_returns_working_links(client):
    body = prepare(client)
    assert body["studyUid"] == UID
    assert 3500 < body["expiresAt"] - time.time() <= 3600
    assert [video["region"] for video in body["videos"]] == ALL
    video = body["videos"][0]
    assert video["status"] == "ready"
    assert video["sizeBytes"] == len(MP4)
    assert video["durationSeconds"] == pytest.approx(4.77, abs=0.01)
    assert client.get(video["videoPath"]).content == MP4
    assert client.get(video["thumbnailPath"]).content.startswith(b"\xff\xd8")


def test_unknown_study_is_404(client):
    assert client.post("/studies/9.9/prepare", headers=KEY).status_code == 404


def test_invalid_study_uid_is_400(client):
    assert client.post("/studies/abc/prepare", headers=KEY).status_code == 400


def test_second_prepare_downloads_nothing(client, orthanc):
    prepare(client)
    prepare(client)
    assert len(orthanc.downloads()) == 6


def test_parallel_prepare_downloads_once(client, orthanc):
    orthanc.delay = 0.05
    with ThreadPoolExecutor(2) as pool:
        list(pool.map(lambda _: prepare(client), range(2)))
    assert len(orthanc.downloads()) == 6


def test_changed_instance_is_downloaded_again(client, orthanc):
    prepare(client)
    series = orthanc.studies[UID]["series"][0]
    series["instance"] = "new"
    orthanc.instances["new"] = (MP4 + b"\0\0", "1.2.840.10008.1.2.4.102")
    assert region_of(prepare(client), "R1")["sizeBytes"] == len(MP4) + 2
    assert len(orthanc.downloads()) == 7


def test_latest_of_two_series_for_same_region_wins(client, orthanc):
    orthanc.studies[UID]["series"].insert(0, dict(region="R3", instance="late", time="235900"))
    orthanc.instances["late"] = (MP4 + b"\0\0\0\0", "1.2.840.10008.1.2.4.102")
    assert region_of(prepare(client), "R3")["sizeBytes"] == len(MP4) + 4


@pytest.mark.parametrize("body, syntax", [
    (b"\xff\xd8 jpeg", "1.2.840.10008.1.2.4.50"),
    (b"not an mp4 file", "1.2.840.10008.1.2.4.102"),
    (b"\0\0\0\x18ftypmp42 but no video", "1.2.840.10008.1.2.4.102"),
])
def test_non_mp4_instance_is_unsupported(client, orthanc, body, syntax):
    orthanc.instances[f"{UID}-R2"] = (body, syntax)
    result = prepare(client)
    assert region_of(result, "R2") == {"region": "R2", "status": "unsupported"}
    assert region_of(result, "R1")["status"] == "ready"


def test_failed_download_leaves_no_partial_file(client, orthanc, tmp_path):
    orthanc.break_download = True
    assert client.post(f"/studies/{UID}/prepare", headers=KEY).status_code == 503
    assert [p for p in tmp_path.rglob("*") if p.is_file()] == []
    orthanc.break_download = False
    assert region_of(prepare(client), "R1")["status"] == "ready"


def test_orthanc_down_is_503(client, orthanc):
    orthanc.down = True
    assert client.get("/patients/PT-1001/studies", headers=KEY).status_code == 503
    assert client.post(f"/studies/{UID}/prepare", headers=KEY).status_code == 503


def test_cleanup_removes_only_idle_studies(client, tmp_path):
    prepare(client)
    prepare(client, "1.2.4")
    now = time.time()
    os.utime(tmp_path / UID, (now - 25 * 3600,) * 2)
    os.utime(tmp_path / "1.2.4", (now - 23 * 3600,) * 2)
    client.app.state.store.cleanup(now)
    assert sorted(p.name for p in tmp_path.iterdir()) == ["1.2.4"]
    assert region_of(prepare(client), "R1")["status"] == "ready"


def test_patient_id_is_matched_exactly(client, orthanc):
    # DICOM'da PT-1001 ile pt-1001 farklı hastalardır
    assert client.get("/patients/pt-1001/studies", headers=KEY).json() == []
    assert orthanc.queries and all(query.get("CaseSensitive") for query in orthanc.queries)


def test_highest_instance_number_wins_within_one_series(client, orthanc):
    series = orthanc.studies[UID]["series"][2]
    series["instances"] = ["retake", series["instance"]]  # Orthanc sıra garantisi vermez
    orthanc.instances["retake"] = (MP4 + b"\0\0", "1.2.840.10008.1.2.4.102")
    orthanc.instance_numbers = {"retake": "10", series["instance"]: "9"}
    assert region_of(prepare(client), "R3")["sizeBytes"] == len(MP4) + 2


@pytest.mark.parametrize("date", ["", "bozuk"])
def test_study_without_a_date_does_not_hide_the_others(client, orthanc, date):
    orthanc.studies["1.2.4"]["date"] = date
    studies = client.get("/patients/PT-1001/studies", headers=KEY).json()
    assert [(s["examinationId"], s["dateTime"]) for s in studies] == [
        ("Exam_1001", "2026-01-03T09:07:00"), ("Exam_1002", None)]


def test_prepared_video_carries_its_pacs_version(client, orthanc):
    first = region_of(prepare(client), "R1")["version"]
    orthanc.studies[UID]["series"][0]["instance"] = "new"
    orthanc.instances["new"] = (MP4, "1.2.840.10008.1.2.4.102")
    assert region_of(prepare(client), "R1")["version"] == "new" != first


def test_temporary_processing_failure_is_retried_on_next_open(client, monkeypatch):
    real = StudyStore._make_thumbnail
    monkeypatch.setattr(StudyStore, "_make_thumbnail", staticmethod(lambda *_: False))
    assert region_of(prepare(client), "R1")["status"] == "unsupported"
    monkeypatch.setattr(StudyStore, "_make_thumbnail", staticmethod(real))
    assert region_of(prepare(client), "R1")["status"] == "ready"
