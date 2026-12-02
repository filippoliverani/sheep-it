import test from "node:test";
import assert from "node:assert/strict";
import { byCategory, stageOf } from "./statuses.js";

const item = (name, category) => ({ key: "ABC-1", fields: { status: { name, statusCategory: { key: category } } } });

test("statuses come in progress first, then to do, then done", () => {
  const items = [item("Done", "done"), item("To Do", "new"), item("Odd", "unknown"), item("In Progress", "indeterminate")];
  assert.deepEqual(byCategory(items), ["In Progress", "To Do", "Done", "Odd"]);
});

test("inside a category statuses are in name order, each once", () => {
  const items = [item("Review", "indeterminate"), item("Blocked", "indeterminate"), item("Review", "indeterminate"), item("Coding", "indeterminate")];
  assert.deepEqual(byCategory(items), ["Blocked", "Coding", "Review"]);
});

test("an item without a status is skipped", () => {
  const items = [{ key: "ABC-2", fields: {} }, { key: "ABC-3" }, item("To Do", "new")];
  assert.deepEqual(byCategory(items), ["To Do"]);
});

test("Jira's status categories give a stage: new to do, indeterminate started, done done", () => {
  assert.equal(stageOf("new"), "todo");
  assert.equal(stageOf("indeterminate"), "started");
  assert.equal(stageOf("done"), "done");
});

test("Linear's state types give a stage: triage and backlog backlog, unstarted to do, started started, completed and canceled done", () => {
  assert.equal(stageOf("triage"), "backlog");
  assert.equal(stageOf("backlog"), "backlog");
  assert.equal(stageOf("unstarted"), "todo");
  assert.equal(stageOf("started"), "started");
  assert.equal(stageOf("completed"), "done");
  assert.equal(stageOf("canceled"), "done");
});

test("an unknown or missing category has no stage", () => {
  assert.equal(stageOf("unknown"), null);
  assert.equal(stageOf(undefined), null);
});
