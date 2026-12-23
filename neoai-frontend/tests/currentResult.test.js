import assert from "node:assert/strict";
import { test } from "node:test";
import { FAILED, NO_ANALYSIS, UNAVAILABLE, resolveCurrentResult, resolveShownValues } from "../src/utils/currentResult.js";
import { buildClassification } from "../src/utils/diseaseClassification.js";
import { DEFAULT_AI_PROBABILITIES, PRESET_SCENARIOS } from "../src/utils/lusDecisionTreeEngine.js";

const { rds, ttn, ptx } = Object.fromEntries(Object.entries(PRESET_SCENARIOS).map(([id, { values }]) => [id, values]));
const older = { status: "completed", analysisId: "a1", createdAt: "2026-12-20T07:00:00Z", nodeProbabilities: rds };
const newer = { status: "completed", analysisId: "a2", createdAt: "2026-12-20T08:00:00Z", nodeProbabilities: rds };
const found = (result) => ({ isLoaded: true, result });
const lookupFailed = { isLoaded: false };

test("a result replaced elsewhere is not shown again", () => {
  assert.equal(resolveCurrentResult(older, found(newer)).analysisId, "a2");
  assert.equal(resolveCurrentResult(older, found(newer)).isPreviousResult, false);
  // The given result was just read, so it is still better than nothing
  assert.equal(resolveCurrentResult(older, lookupFailed).analysisId, "a1");
});

test("a failed run falls back to the last result and says so", () => {
  const failed = { ...FAILED, createdAt: "2026-12-20T07:30:00Z" };
  assert.deepEqual(resolveCurrentResult(failed, found(older)), { ...older, isPreviousResult: true });
  assert.equal(resolveCurrentResult(failed, found(newer)).isPreviousResult, false);
  assert.equal(resolveCurrentResult(failed, found(undefined)).status, "failed");
  assert.equal(resolveCurrentResult(failed, lookupFailed).status, "failed");
});

test("a lookup error is neither a failed analysis nor a missing one", () => {
  assert.equal(resolveCurrentResult(null, lookupFailed), UNAVAILABLE);
  assert.equal(resolveCurrentResult(UNAVAILABLE, lookupFailed), UNAVAILABLE);
  assert.equal(resolveCurrentResult(UNAVAILABLE, found(undefined)), UNAVAILABLE);
  assert.equal(resolveCurrentResult(null, found(undefined)), NO_ANALYSIS);
  assert.equal(resolveCurrentResult(null, found(older)).analysisId, "a1");
  assert.equal(buildClassification(UNAVAILABLE, "unknown")[0].note, "Could not load the saved result");
});

test("values changed before the result arrived never hide or replace a stored result", () => {
  const adjustment = { nodeProbabilities: ttn };
  const draft = { values: { ...DEFAULT_AI_PROBABILITIES, bProfile: 0.1 }, analysisId: null };
  const shown = resolveShownValues({ draft, analysis: older, adjustment });
  assert.equal(shown.nodeProbs, ttn);
  assert.equal(shown.isAdjusted, true);
  assert.equal(shown.isSimulated, false);
  assert.equal(resolveShownValues({ draft, analysis: older, adjustment: null }).nodeProbs, rds);
});

test("the page's own change is shown before the stored one", () => {
  const input = { analysis: older, adjustment: { nodeProbabilities: ttn } };
  assert.equal(resolveShownValues({ ...input, draft: { values: ptx, analysisId: "a1" } }).nodeProbs, ptx);
  const backToAi = resolveShownValues({ ...input, draft: { values: null, analysisId: "a1" } });
  assert.equal(backToAi.nodeProbs, rds);
  assert.equal(backToAi.isAdjusted, false);
});

test("without a result changes are only a simulation", () => {
  const untouched = resolveShownValues({ draft: null, analysis: NO_ANALYSIS });
  assert.equal(untouched.nodeProbs, DEFAULT_AI_PROBABILITIES);
  assert.equal(untouched.isSimulated, true);
  const afterFailure = resolveShownValues({ draft: { values: ttn, analysisId: null }, analysis: FAILED });
  assert.equal(afterFailure.nodeProbs, ttn);
  assert.equal(afterFailure.isSimulated, true);
  assert.equal(resolveShownValues({ draft: null, analysis: FAILED }).isSimulated, false);
});
