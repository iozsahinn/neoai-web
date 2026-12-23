import assert from "node:assert/strict";
import { test } from "node:test";
import {
  describeResultCell,
  extractNodeProbabilities,
  findAnalysisId,
  formatDateTime,
  missingRegionsNote,
  sourceLabel,
  summarizeResult,
  toAnalysisResult
} from "../src/utils/analysisResult.js";
import { PRESET_SCENARIOS, computeDiagnosisProbabilities } from "../src/utils/lusDecisionTreeEngine.js";

const values = PRESET_SCENARIOS.rds.values;

test("returns only the tree nodes of a valid result", () => {
  assert.deepEqual(extractNodeProbabilities({ nodeProbabilities: { ...values, extra: 1 } }), values);
});

test("incomplete or out-of-range result is rejected", () => {
  const { shredSign, ...incomplete } = values;
  assert.equal(extractNodeProbabilities({ nodeProbabilities: incomplete }), null);
  assert.equal(extractNodeProbabilities({ nodeProbabilities: { ...values, bProfile: 1.2 } }), null);
  assert.equal(extractNodeProbabilities({ nodeProbabilities: { ...values, bProfile: "0.5" } }), null);
  assert.equal(extractNodeProbabilities(null), null);
});

test("every mock scenario sums to 1", () => {
  for (const scenario of Object.values(PRESET_SCENARIOS)) {
    assert.ok(Math.abs(computeDiagnosisProbabilities(scenario.values).checksum - 1) < 1e-9, scenario.id);
  }
});

test("analysis id is used only for the examination it belongs to", () => {
  const target = { patientId: "PT-1001", examinationId: "Exam_1001" };
  assert.equal(findAnalysisId(target, { ...target, analysisId: "a1" }), "a1");
  assert.equal(findAnalysisId(target, { ...target, patientId: "PT-1002", analysisId: "a1" }), null);
  assert.equal(findAnalysisId(target, { ...target, examinationId: "Exam_1002", analysisId: "a1" }), null);
  assert.equal(findAnalysisId(target, null), null);
});

test("label names the source of the shown values", () => {
  assert.equal(sourceLabel({ isSimulated: true, isMock: true }), "Simulated values");
  assert.equal(sourceLabel({ isSimulated: false, isMock: true }), "Mock AI result");
  assert.equal(sourceLabel({ isSimulated: false, isMock: false }), "AI result");
  assert.equal(sourceLabel({ isSimulated: false, isAdjusted: true, isMock: true }), "Adjusted by doctor");
  assert.equal(sourceLabel({ isSimulated: true, isAdjusted: true, isMock: true }), "Simulated values");
});

test("regions the AI did not see are named", () => {
  assert.equal(missingRegionsNote(["R1", "R2", "R3", "R4", "R5", "R6"]), "");
  assert.equal(missingRegionsNote(["R1", "R2", "R4", "R6"]), "Not analysed: R3, R5");
  assert.equal(missingRegionsNote(undefined), "");
});

const ttn = PRESET_SCENARIOS.ttn.values;
const adjustedAt = "2026-12-20T07:22:00Z";
const completedDto = (changes = {}) => ({
  analysisUuid: "a1",
  status: "COMPLETED",
  createdAt: "2026-12-20T07:15:00Z",
  resultData: { isMock: true, nodeProbabilities: values, analyzedRegions: ["R1"], clipVersions: { R1: "v1" } },
  adjustment: null,
  ...changes
});
const adjustedDto = completedDto({ adjustment: { nodeProbabilities: ttn, adjustedBy: "A B", adjustedAt } });

test("adjustment is kept apart from the AI result", () => {
  const result = toAnalysisResult(adjustedDto);
  assert.equal(result.status, "completed");
  assert.equal(result.analysisId, "a1");
  assert.deepEqual(result.clipVersions, { R1: "v1" });
  assert.deepEqual(result.nodeProbabilities, values);
  assert.deepEqual(result.adjustment, { nodeProbabilities: ttn, adjustedBy: "A B", adjustedAt });
});

test("missing or broken adjustment leaves the AI result usable", () => {
  assert.equal(toAnalysisResult(completedDto()).adjustment, null);
  const broken = toAnalysisResult(completedDto({ adjustment: { nodeProbabilities: { bProfile: 2 }, adjustedBy: "A B" } }));
  assert.equal(broken.adjustment, null);
  assert.equal(broken.status, "completed");
});

test("unfinished, failed and broken analyses are not results", () => {
  assert.equal(toAnalysisResult({ status: "PROCESSING" }).status, "running");
  assert.equal(toAnalysisResult({ status: "FAILED" }).status, "failed");
  assert.equal(toAnalysisResult(completedDto({ resultData: {} })).status, "failed");
});

test("summary names the AI and the doctor's diagnosis", () => {
  assert.deepEqual(summarizeResult(toAnalysisResult(adjustedDto)), {
    ai: { diagnosis: "RDS", probability: "80%" },
    doctor: { diagnosis: "TTN", probability: "67%" }
  });
  assert.equal(summarizeResult(toAnalysisResult(completedDto())).doctor, null);
  assert.equal(summarizeResult(toAnalysisResult({ status: "FAILED" })), null);
});

test("a pneumothorax is not listed as a confirmed result", () => {
  const listed = (changes) =>
    summarizeResult(toAnalysisResult(completedDto({ resultData: { nodeProbabilities: { ...values, ...changes } } }))).ai
      .diagnosis;
  const ptx = { lungSliding: 0, aLinesSlidingAbsent: 1 };
  assert.equal(listed({ ...ptx, lungPoint: 1 }), "Pneumothorax");
  assert.equal(listed({ ...ptx, lungPoint: 0 }), "Possible pneumothorax");
});

test("dates are shown in the doctor's time zone", () => {
  const previous = process.env.TZ;
  process.env.TZ = "Europe/Istanbul";
  assert.equal(formatDateTime("2026-12-20T07:15:00Z"), "20-12-2026 10:15");
  if (previous === undefined) delete process.env.TZ;
  else process.env.TZ = previous;
  assert.equal(formatDateTime(null), "Unknown date");
});

test("a failed lookup never looks like an examination without analysis", () => {
  const result = toAnalysisResult(adjustedDto);
  assert.equal(describeResultCell({ status: "error", result: undefined }).kind, "error");
  assert.equal(describeResultCell({ status: "loading", result: undefined }).kind, "loading");
  assert.equal(describeResultCell({ status: "ready", result: undefined }).kind, "none");
  assert.deepEqual(describeResultCell({ status: "ready", result }), { kind: "result", summary: summarizeResult(result) });
});
