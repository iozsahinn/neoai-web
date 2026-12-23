import assert from "node:assert/strict";
import { test } from "node:test";
import { compareClips } from "../src/utils/analysisClips.js";

const exam = (clips) => ({ videos: Object.entries(clips).map(([region, version]) => ({ region, version })) });

test("same clips match whatever the region's letter case", () => {
  assert.equal(compareClips({ R1: "v1", R2: "v2" }, exam({ r2: "v2", r1: "v1" })), "match");
});

test("a retaken, added or removed clip is a change", () => {
  assert.equal(compareClips({ R1: "v1" }, exam({ r1: "v9" })), "changed");
  assert.equal(compareClips({ R1: "v1" }, exam({ r1: "v1", r2: "v2" })), "changed");
  assert.equal(compareClips({ R1: "v1", R2: "v2" }, exam({ r1: "v1" })), "changed");
});

test("without versions or examination nothing is claimed", () => {
  assert.equal(compareClips(undefined, exam({ r1: "v1" })), "unknown");
  assert.equal(compareClips({ R1: "v1" }, null), "unknown");
});
