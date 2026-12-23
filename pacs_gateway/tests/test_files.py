import os
import time

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.links import sign_path
from app.main import create_app

DATA = bytes(range(256)) * 4


def settings(tmp_path, **changes):
    values = dict(orthanc_url="http://orthanc", orthanc_user="gateway", orthanc_password="p",
                  service_key="key", link_secret="secret", data_dir=tmp_path,
                  allowed_origins=("http://localhost:5173",))
    return Settings(**{**values, **changes})


@pytest.fixture
def client(tmp_path):
    study = tmp_path / "1.2.3"
    study.mkdir()
    (study / "R1.mp4").write_bytes(DATA)
    (study / "R1.jpg").write_bytes(b"jpg")
    return TestClient(create_app(settings(tmp_path)))


def signed(path, expires_in=60):
    return sign_path(path, int(time.time()) + expires_in, "secret")


def test_valid_link_returns_video(client):
    response = client.get(signed("/files/1.2.3/R1.mp4"))
    assert response.status_code == 200
    assert response.headers["content-type"] == "video/mp4"
    assert response.headers["cache-control"] == "private"
    assert response.content == DATA


def test_thumbnail_is_served(client):
    assert client.get(signed("/files/1.2.3/R1.jpg")).headers["content-type"] == "image/jpeg"


def test_range_request(client):
    response = client.get(signed("/files/1.2.3/R1.mp4"), headers={"Range": "bytes=10-19"})
    assert response.status_code == 206
    assert response.content == DATA[10:20]


def test_expired_link_is_403(client):
    assert client.get(signed("/files/1.2.3/R1.mp4", expires_in=-1)).status_code == 403


def test_signature_of_other_region_is_403(client):
    link = signed("/files/1.2.3/R1.mp4").replace("R1.mp4", "R2.mp4")
    assert client.get(link).status_code == 403


def test_unsigned_request_is_403(client):
    assert client.get("/files/1.2.3/R1.mp4").status_code == 403


@pytest.mark.parametrize("path", [
    "/files/1.2.3/R7.mp4", "/files/..%2F1/R1.mp4", "/files/abc/R1.mp4", "/files/1.2.3/R1.txt",
    "/files/1.2.3/manifest.json",
])
def test_invalid_path_is_404(client, path):
    assert client.get(signed(path)).status_code == 404


def test_missing_copy_is_404(client):
    assert client.get(signed("/files/1.2.3/R2.mp4")).status_code == 404


def test_reading_marks_study_as_used(client, tmp_path):
    os.utime(tmp_path / "1.2.3", (1, 1))
    client.get(signed("/files/1.2.3/R1.mp4"))
    assert (tmp_path / "1.2.3").stat().st_mtime > time.time() - 60


def test_cors_allows_frontend_only(client):
    def allowed(origin):
        return client.get(signed("/files/1.2.3/R1.mp4"), headers={"Origin": origin}).headers.get(
            "access-control-allow-origin")

    assert allowed("http://localhost:5173") == "http://localhost:5173"
    assert allowed("http://evil.test") is None


@pytest.mark.parametrize("name", ["link_secret", "service_key", "orthanc_password"])
def test_empty_secret_stops_startup(tmp_path, name):
    with pytest.raises(ValueError, match=name):
        settings(tmp_path, **{name: ""})
