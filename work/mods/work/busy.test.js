import test from "node:test";
import assert from "node:assert/strict";
import { buttonOf } from "./busy.js";

test("with nothing running, a button is ready under its own label", () => {
  assert.deepEqual(buttonOf(null, "post", "Post review"), { state: "ready", label: "Post review" });
});

test("the button whose action runs says what it is doing", () => {
  assert.deepEqual(buttonOf({ id: "post", says: "Posting review on #12…" }, "post", "Post review"), { state: "working", label: "Posting…" });
  assert.deepEqual(buttonOf({ id: "go", says: "Opening…" }, "go", "Open"), { state: "working", label: "Opening…" });
});

test("every other button that waits for it is blocked, also when a key with no button started it", () => {
  assert.deepEqual(buttonOf({ id: "move ABC-1 Done", says: "Moving ABC-1 to Done…" }, "move ABC-2 Done", "Done"), { state: "blocked", label: "Done" });
  assert.deepEqual(buttonOf({ says: "Merging #12…" }, "post", "Post review"), { state: "blocked", label: "Post review" });
});
