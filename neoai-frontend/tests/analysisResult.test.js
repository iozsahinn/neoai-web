import assert from "node:assert/strict";
import { test } from "node:test";
import { extractNodeProbabilities, findAnalysisId, missingRegionsNote, sourceLabel } from "../src/utils/analysisResult.js";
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
});

test("regions the AI did not see are named", () => {
  assert.equal(missingRegionsNote(["R1", "R2", "R3", "R4", "R5", "R6"]), "");
  assert.equal(missingRegionsNote(["R1", "R2", "R4", "R6"]), "Not analysed: R3, R5");
  assert.equal(missingRegionsNote(undefined), "");
});
