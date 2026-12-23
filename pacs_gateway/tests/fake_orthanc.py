"""Orthanc'ın kullandığımız REST uçlarının bellekte çalışan karşılığı."""

import json
import time
from pathlib import Path

import httpx

MP4 = (Path(__file__).parent.parent / "seed" / "videos" / "r1.mp4").read_bytes()
H264 = "1.2.840.10008.1.2.4.102"


class FakeOrthanc:
    def __init__(self):
        self.studies = {}
        self.instances = {}
        self.calls = []
        self.queries = []
        self.instance_numbers = {}
        self.down = False
        self.break_download = False
        self.delay = 0

    def add(self, uid, patient, exam, date, time_, regions):
        self.studies[uid] = dict(patient=patient, exam=exam, date=date, time=time_, series=[])
        for region in regions:
            self.add_series(uid, region, f"{uid}-{region}")

    def add_series(self, uid, region, instance, time_="090000", body=MP4, syntax=H264):
        self.studies[uid]["series"].append(dict(region=region, instance=instance, time=time_))
        self.instances[instance] = (body, syntax)

    def downloads(self):
        return [path for path in self.calls if path.endswith("/raw")]

    def __call__(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        self.calls.append(path)
        if self.down:
            raise httpx.ConnectError("down", request=request)
        if path == "/tools/find":
            self.queries.append(json.loads(request.content))
            return httpx.Response(200, json=self.find(self.queries[-1]))
        _, _, instance, *rest = path.split("/")
        body, syntax = self.instances[instance]
        if rest == ["metadata", "TransferSyntax"]:
            return httpx.Response(200, text=syntax)
        assert rest == ["frames", "0", "raw"]
        time.sleep(self.delay)
        if self.break_download:
            def broken():
                yield body[:100]
                raise httpx.ReadError("broken", request=request)
            return httpx.Response(200, content=broken())
        return httpx.Response(200, content=body)

    def find(self, body):
        query = body["Query"]
        if body["Level"] == "Instance":
            series = next(x for s in self.studies.values() for x in s["series"]
                          if x["instance"] == query["SeriesInstanceUID"])
            return [{"ID": i, "MainDicomTags": {"InstanceNumber": self.instance_numbers[i]}}
                    for i in series["instances"]]
        found = {uid: s for uid, s in self.studies.items()
                 if query.get("PatientID", s["patient"]) == s["patient"]
                 and query.get("StudyInstanceUID", uid) == uid}
        if body["Level"] == "Study":
            return [{"MainDicomTags": {"StudyInstanceUID": uid, "AccessionNumber": s["exam"],
                                       "StudyDate": s["date"], "StudyTime": s["time"]}}
                    for uid, s in found.items()]
        return [{"MainDicomTags": {"SeriesDescription": x["region"], "SeriesDate": s["date"], "SeriesTime": x["time"],
                                   "SeriesInstanceUID": x["instance"]},
                 "ParentStudy": uid, "Instances": x.get("instances", [x["instance"]])}
                for uid, s in found.items() for x in s["series"]]
