import assert from "node:assert/strict";
import { test } from "node:test";
import { mapExamination, mapSummary, needsRefresh } from "../src/utils/examinationMapper.js";
import { resolveReportTarget } from "../src/utils/reportTarget.js";

const detail = {
  id: "Exam_1001",
  patientId: "PT-1001",
  date: "2026-01-03T09:07:00",
  expiresAt: 1000,
  videos: [
    { region: "R1", name: "Exam_1001-R1", status: "ready", version: "i1", url: "http://v", thumbnailUrl: "http://t", durationSeconds: 4.77 },
    { region: "R2", name: "Exam_1001-R2", status: "unsupported", url: null, thumbnailUrl: null, durationSeconds: null }
  ]
};

test("maps backend detail to the shape pages use", () => {
  const exam = mapExamination(detail, { r1: { comment: "Left lobe sweep", rdsScore: 3 } });
  assert.equal(exam.id, "Exam_1001");
  assert.equal(exam.date, "2026-01-03 09:07");
  assert.equal(exam.expiresAt, 1000);
  assert.deepEqual(exam.unsupportedRegions, ["r2"]);
  assert.deepEqual(exam.videos, [
    {
      name: "Exam_1001-R1",
      version: "i1",
      region: "r1",
      duration: "00:05",
      thumbnail: "http://t",
      videoUrl: "http://v",
      comment: "Left lobe sweep",
      rdsScore: 3
    }
  ]);
});

test("maps summary rows", () => {
  assert.deepEqual(mapSummary({ id: "Exam_1001", date: "2026-01-03T09:07:00", regions: ["R1", "R2"] }), {
    id: "Exam_1001",
    date: "2026-01-03 09:07",
    videoCount: 2
  });
});

test("needsRefresh is true under five minutes", () => {
  assert.equal(needsRefresh({ expiresAt: 1299 }, 1000), true);
  assert.equal(needsRefresh({ expiresAt: 1301 }, 1000), false);
});

test("report target prefers route state, then the active workflow, then the report", () => {
  const report = { patientId: "PT-1001", examinationId: "Exam_1001" };
  const context = { patientId: "PT-1002", examinationId: "Exam_1101" };
  assert.deepEqual(resolveReportTarget({ patientId: "PT-1002", examinationId: "Exam_1102" }, context, report), {
    patientId: "PT-1002",
    examinationId: "Exam_1102",
    isLus: true
  });
  assert.deepEqual(resolveReportTarget(null, context, report), { ...context, isLus: true });
  assert.deepEqual(resolveReportTarget(null, null, report), { ...report, isLus: true });
});

test("signal examinations are not looked up in PACS and do not leak into lung reports", () => {
  const signal = { patientId: "PT-1001", examinationId: "EPO_Exam_1001" };
  const lungReport = { patientId: "PT-1001", examinationId: "Exam_1001" };
  assert.equal(resolveReportTarget(null, signal, signal).isLus, false);
  assert.deepEqual(resolveReportTarget(null, signal, lungReport), { ...lungReport, isLus: true });
  assert.deepEqual(resolveReportTarget(null, lungReport, signal), { ...signal, isLus: false });
});

test("a missing examination date does not break the list", () => {
  assert.equal(mapSummary({ id: "Exam_1", date: null, regions: [] }).date, "Unknown date");
});
