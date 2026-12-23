import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { clipSignature, rememberClips } from "../src/utils/clipVersions.js";

const exam = (...versions) => ({ videos: versions.map((version, i) => ({ region: `r${i + 1}`, version })) });

beforeEach(() => {
  const values = new Map();
  globalThis.window = {
    sessionStorage: { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
  };
});

test("first open and an unchanged reopen are not a change", () => {
  assert.equal(rememberClips("PT-1001", "Exam_1001", exam("a", "b")), false);
  assert.equal(rememberClips("PT-1001", "Exam_1001", exam("a", "b")), false);
});

test("a retaken clip is reported once", () => {
  rememberClips("PT-1001", "Exam_1001", exam("a", "b"));
  assert.equal(rememberClips("PT-1001", "Exam_1001", exam("a", "c")), true);
  assert.equal(rememberClips("PT-1001", "Exam_1001", exam("a", "c")), false);
});

test("examinations are tracked separately", () => {
  rememberClips("PT-1001", "Exam_1001", exam("a"));
  assert.equal(rememberClips("PT-1001", "Exam_1002", exam("b")), false);
  assert.notEqual(clipSignature(exam("a")), clipSignature(exam("b")));
});
