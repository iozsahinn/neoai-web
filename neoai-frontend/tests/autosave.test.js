import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { createAutosave } from "../src/utils/autosave.js";

let saves;
let statuses;
let autosave;

// Lets promise callbacks run; timers are mocked, setImmediate is not
const settle = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout"] });
  saves = [];
  statuses = [];
  autosave = createAutosave({
    save: (value) =>
      new Promise((resolve, reject) => {
        saves.push({ value, resolve: () => resolve(`saved ${value}`), reject });
      }),
    onStatus: (status, details) => statuses.push([status, details])
  });
});

afterEach(() => mock.timers.reset());

const values = () => saves.map((save) => save.value);
const names = () => statuses.map(([status]) => status);

test("only the last value of a quick series is saved", async () => {
  autosave.schedule("a");
  mock.timers.tick(600);
  autosave.schedule("b");
  mock.timers.tick(600);
  autosave.schedule("c");
  mock.timers.tick(999);
  assert.deepEqual(values(), []);
  mock.timers.tick(1);
  assert.deepEqual(values(), ["c"]);
  assert.equal(autosave.hasUnsaved(), true);

  saves[0].resolve();
  await settle();
  assert.equal(autosave.hasUnsaved(), false);
  assert.deepEqual(statuses.at(-1), ["saved", { result: "saved c" }]);
});

test("requests never overlap and the newest value wins", async () => {
  autosave.schedule("a");
  mock.timers.tick(1000);
  autosave.schedule("b");
  mock.timers.tick(1000);
  autosave.schedule("c");
  mock.timers.tick(1000);
  assert.deepEqual(values(), ["a"]);

  saves[0].resolve();
  await settle();
  assert.deepEqual(values(), ["a", "c"]);
  // "a" is stored, but the doctor already sees "c"
  assert.equal(names().includes("saved"), false);
  saves[1].resolve();
  await settle();
  assert.equal(names().at(-1), "saved");
});

test("a change made during a save still waits for the pause", async () => {
  autosave.schedule("a");
  mock.timers.tick(1000);
  autosave.schedule("b");
  saves[0].resolve();
  await settle();
  assert.deepEqual(values(), ["a"]);
  mock.timers.tick(1000);
  assert.deepEqual(values(), ["a", "b"]);
});

test("null waits its turn behind a running save", async () => {
  autosave.schedule("a");
  mock.timers.tick(1000);
  autosave.schedule(null);
  autosave.flush();
  assert.deepEqual(values(), ["a"]);
  saves[0].resolve();
  await settle();
  assert.deepEqual(values(), ["a", null]);
});

test("flush saves at once and resolves when nothing is left", async () => {
  let isDone = false;
  autosave.schedule("a");
  autosave.flush().then(() => (isDone = true));
  assert.deepEqual(values(), ["a"]);
  autosave.schedule("b");
  autosave.flush();
  saves[0].resolve();
  await settle();
  assert.equal(isDone, false);
  saves[1].resolve();
  await settle();
  assert.equal(isDone, true);
  mock.timers.tick(5000);
  assert.deepEqual(values(), ["a", "b"]);
});

test("flush without a change sends nothing", async () => {
  await autosave.flush();
  assert.deepEqual(values(), []);
  assert.deepEqual(statuses, []);
});

test("a failed value is kept and retry sends it again", async () => {
  const error = new Error("offline");
  autosave.schedule("a");
  const flushed = autosave.flush();
  saves[0].reject(error);
  await flushed;
  assert.deepEqual(statuses.at(-1), ["error", { error }]);
  assert.equal(autosave.hasUnsaved(), true);

  autosave.retry();
  assert.deepEqual(values(), ["a", "a"]);
  saves[1].resolve();
  await settle();
  assert.equal(autosave.hasUnsaved(), false);
});

test("a newer value replaces the failed one", async () => {
  autosave.schedule("a");
  autosave.flush();
  autosave.schedule("b");
  saves[0].reject(new Error("offline"));
  await settle();
  mock.timers.tick(1000);
  assert.deepEqual(values(), ["a", "b"]);
});
