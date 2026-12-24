import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { getActiveWorkflowContext, getWorkflowSteps, setActiveWorkflowContext } from "../src/utils/workflowState.js";

beforeEach(() => {
  const values = new Map();
  globalThis.window = {
    sessionStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key)
    }
  };
  setActiveWorkflowContext({ patientId: "PT-1001", examinationId: "Exam_1001", analysisId: "a1" });
});

test("analysis id is kept for the same examination", () => {
  setActiveWorkflowContext({ patientId: "PT-1001", examinationId: "Exam_1001" });
  assert.equal(getActiveWorkflowContext().analysisId, "a1");
});

test("a new analysis replaces the old one", () => {
  setActiveWorkflowContext({ patientId: "PT-1001", examinationId: "Exam_1001", analysisId: "a2" });
  assert.equal(getActiveWorkflowContext().analysisId, "a2");
});

test("analysis id is dropped when the examination or patient changes", () => {
  setActiveWorkflowContext({ patientId: "PT-1001", examinationId: "Exam_1002" });
  assert.equal(getActiveWorkflowContext().analysisId, null);
  setActiveWorkflowContext({ patientId: "PT-1001", examinationId: "Exam_1002", analysisId: "a3" });
  setActiveWorkflowContext({ patientId: "PT-1002", examinationId: "Exam_1002" });
  assert.equal(getActiveWorkflowContext().analysisId, null);
});

test("only the signal workflows have an AI module step", () => {
  const keys = (...args) => getWorkflowSteps(...args).map((step) => step.key);
  assert.deepEqual(keys("/preprocessing/PT-1001/Exam_1001", "Exam_1001"), ["query", "selection", "preprocessing", "reporting"]);
  assert.ok(keys("/preprocessing-ecg-pulse-oximeter/PT-1001/x", undefined).includes("ai-module"));
  assert.ok(keys("/report/REP-1", "PO_Exam_1").includes("ai-module"));
  assert.ok(keys("/report/REP-EPO-3001").includes("ai-module"));
  assert.ok(!keys("/report/REP-2001").includes("ai-module"));
});
