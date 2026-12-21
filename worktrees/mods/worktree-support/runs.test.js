import test from "node:test";
import assert from "node:assert/strict";
import { runningIn } from "./runs.js";

const run = (worktree, status, kind, started = 0) => ({ ...(kind ? { kind } : {}), worktree, status, started });

test("a running review in the place is reviewing", () => {
  assert.deepEqual(runningIn("/w/a", [{ "https://example.com/1": run("/w/a", "running", "review") }, {}, {}]),
    [{ label: "reviewing", dialog: "review", url: "https://example.com/1" }]);
});

test("an entry with no kind is a review", () => {
  assert.deepEqual(runningIn("/w/a", [{ "https://example.com/1": run("/w/a", "running") }, {}, {}]),
    [{ label: "reviewing", dialog: "review", url: "https://example.com/1" }]);
});

test("ready and failed runs mark nothing", () => {
  const reviews = { "https://example.com/1": run("/w/a", "ready", "review"), "https://example.com/2": run("/w/a", "failed", "review") };
  assert.deepEqual(runningIn("/w/a", [reviews, {}, {}]), []);
});

test("a run in another place marks nothing", () => {
  assert.deepEqual(runningIn("/w/a", [{ "https://example.com/1": run("/w/b", "running", "review") }, {}, {}]), []);
});

test("a trailing slash on either path still matches", () => {
  assert.deepEqual(runningIn("/w/a", [{ "https://example.com/1": run("/w/a/", "running", "review") }, {}, {}]),
    [{ label: "reviewing", dialog: "review", url: "https://example.com/1" }]);
  assert.deepEqual(runningIn("/w/a/", [{ "https://example.com/1": run("/w/a", "running", "review") }, {}, {}]),
    [{ label: "reviewing", dialog: "review", url: "https://example.com/1" }]);
});

test("several kinds come in a fixed order, not the order given", () => {
  const qa = { "https://example.com/1": run("/w/a", "running", "qa") };
  const reviews = { "https://example.com/2": run("/w/a", "running", "review") };
  assert.deepEqual(runningIn("/w/a", [qa, {}, reviews]), [
    { label: "reviewing", dialog: "review", url: "https://example.com/2" },
    { label: "QA", dialog: "qa", url: "https://example.com/1" },
  ]);
});

test("a running triage is triaging and a running fix is fixing, both in the address dialog", () => {
  assert.deepEqual(runningIn("/w/a", [{}, { "https://example.com/1": run("/w/a", "running", "triage") }, {}]),
    [{ label: "triaging", dialog: "address", url: "https://example.com/1" }]);
  assert.deepEqual(runningIn("/w/a", [{}, { "https://example.com/1": run("/w/a", "running", "fix") }, {}]),
    [{ label: "fixing", dialog: "address", url: "https://example.com/1" }]);
});

test("two runs of one kind in the place show it once, opening the newest", () => {
  const newestFirst = { "https://example.com/1": run("/w/a", "running", "review", 200), "https://example.com/2": run("/w/a", "running", "review", 100) };
  assert.deepEqual(runningIn("/w/a", [newestFirst, {}, {}]), [{ label: "reviewing", dialog: "review", url: "https://example.com/1" }]);
  const newestLast = { "https://example.com/1": run("/w/a", "running", "review", 100), "https://example.com/2": run("/w/a", "running", "review", 200) };
  assert.deepEqual(runningIn("/w/a", [newestLast, {}, {}]), [{ label: "reviewing", dialog: "review", url: "https://example.com/2" }]);
});

test("no indexes yet, or no path, marks nothing", () => {
  assert.deepEqual(runningIn("/w/a", [undefined, undefined, undefined]), []);
  assert.deepEqual(runningIn(null, [{ "https://example.com/1": run("/w/a", "running", "review") }, {}, {}]), []);
});
