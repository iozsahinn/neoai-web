import assert from "node:assert/strict";
import { test } from "node:test";
import { buildClassification } from "../src/utils/diseaseClassification.js";
import { PRESET_SCENARIOS } from "../src/utils/lusDecisionTreeEngine.js";

const untouched = {
  status: "completed",
  nodeProbabilities: PRESET_SCENARIOS.rds.values,
  isMock: true,
  analyzedRegions: ["R1", "R2", "R4", "R5", "R6"],
  adjustment: null
};
const adjusted = {
  ...untouched,
  adjustment: { nodeProbabilities: PRESET_SCENARIOS.ttn.values, adjustedBy: "A B", adjustedAt: "2026-12-20T07:22:00Z" }
};

test("report shows both results under their own title", () => {
  const [ai, doctor] = buildClassification(adjusted, "match");
  assert.equal(ai.title, "AI result");
  assert.equal(ai.note, "Mock AI result. Not analysed: R3");
  assert.equal(ai.rows[0].id, "rds");
  assert.equal(ai.rows[0].probability, "80.4%");
  assert.equal(doctor.title, "Doctor's result");
  assert.match(doctor.note, /^Adjusted by A B, \d{2}-12-2026 /);
  assert.equal(doctor.rows[0].id, "ttn");
});

test("report without an adjustment shows only the AI result", () => {
  assert.deepEqual(buildClassification(untouched, "match").map((section) => section.title), ["AI result"]);
});

test("report uses no result that does not match the current videos", () => {
  for (const [state, note] of [["changed", /earlier videos/], ["unknown", /cannot be checked/]]) {
    const sections = buildClassification(adjusted, state);
    assert.equal(sections.length, 1);
    assert.deepEqual(sections[0].rows, []);
    assert.match(sections[0].note, note);
  }
});

test("missing results say why", () => {
  const note = (status) => buildClassification({ status, nodeProbabilities: null }, "unknown")[0].note;
  assert.equal(note("none"), "No AI result");
  assert.equal(note("running"), "AI analysis is running…");
  assert.equal(note("loading"), "Loading the saved result…");
  assert.equal(note("failed"), "AI analysis failed");
});
