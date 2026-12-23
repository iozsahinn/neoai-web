import subprocess

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.scenarios import SCENARIOS, choose_scenario

NODES = {"lungSliding", "aLinesSlidingPresent", "bProfile", "doubleLungPoint",
         "aLinesSlidingAbsent", "lungPoint", "bilateralConsolidation", "shredSign"}


@pytest.fixture(scope="session")
def mp4(tmp_path_factory):
    path = tmp_path_factory.mktemp("video") / "v.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=512x512:rate=30:duration=1",
                    "-pix_fmt", "yuv420p", str(path)], check=True)
    return path.read_bytes()


class Videos:
    def __init__(self, body):
        self.bodies = {}
        self.default = body
        self.requested = []

    def __call__(self, request):
        self.requested.append(str(request.url))
        body = self.bodies.get(request.url.path, self.default)
        return httpx.Response(404) if body is None else httpx.Response(200, content=body)


@pytest.fixture
def videos(mp4):
    return Videos(mp4)


@pytest.fixture
def client(videos):
    return TestClient(create_app(transport=httpx.MockTransport(videos)))


def request(study="1.2.3", analysis="a", regions=("R1", "R2", "R3")):
    return {"analysisId": analysis, "studyUid": study,
            "videos": [{"region": r, "url": f"http://gateway/{r}.mp4?signature=gizli"} for r in regions]}


def test_returns_eight_probabilities_marked_as_mock(client):
    response = client.post("/analyze", json=request())
    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body["nodeProbabilities"]) == NODES
    assert all(0 <= p <= 1 for p in body["nodeProbabilities"].values())
    assert body["isMock"] is True and body["modelVersion"] == "mock-1"


def test_same_study_gives_same_result(client):
    first = client.post("/analyze", json=request(analysis="a")).json()
    assert client.post("/analyze", json=request(analysis="b")).json() == first


def test_every_scenario_can_be_chosen():
    assert {id(choose_scenario(f"1.2.{i}")) for i in range(100)} == {id(s) for s in SCENARIOS}
    assert all(set(s) == NODES for s in SCENARIOS)


def test_every_video_is_downloaded(client, videos):
    client.post("/analyze", json=request())
    assert sorted(videos.requested) == [f"http://gateway/{r}.mp4?signature=gizli" for r in ("R1", "R2", "R3")]


def test_video_without_frames_is_422(client, monkeypatch):
    monkeypatch.setattr("app.main.subprocess.run", lambda *a, **k: subprocess.CompletedProcess(a, 0, stdout="0\n"))
    assert client.post("/analyze", json=request()).status_code == 422


@pytest.mark.parametrize("body", [b"not a video", None])
def test_unreadable_video_is_422(client, videos, body):
    videos.bodies["/R3.mp4"] = body
    response = client.post("/analyze", json=request())
    assert response.status_code == 422
    assert "R3" in response.text and "gizli" not in response.text


def test_boxes_reference_sent_regions_only(client):
    boxes = client.post("/analyze", json=request(regions=("R2", "R5"))).json()["boxes"]
    assert {box["region"] for box in boxes} == {"R2", "R5"}
    for box in boxes:
        assert 0 <= box["frameIndex"] < 30
        assert box["x"] >= 0 and box["x"] + box["width"] <= 512
        assert box["y"] >= 0 and box["y"] + box["height"] <= 512
        assert 0 <= box["confidence"] <= 1


def test_empty_video_list_is_422(client):
    assert client.post("/analyze", json=request(regions=())).status_code == 422


def test_unknown_region_is_422(client):
    assert client.post("/analyze", json=request(regions=("R9",))).status_code == 422
