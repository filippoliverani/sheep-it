import test from "node:test";
import assert from "node:assert/strict";
import { askOf, refusalOf, reviewTab, spaceAt, targetsOf } from "./target.js";

const agent = (address, space, status, seq) => ({ address, space, status, seq, app: "claude-code", program: { name: "Claude Code" } });

test("the agents of the worktree's space, a blocked one last", () => {
  const all = [agent("t1", "s1", "blocked", 9), agent("t2", "s2", "idle", 8), agent("t3", "s1", "idle", 3)];
  assert.deepEqual(targetsOf(all, "s1"), [
    { address: "t3", name: "Claude Code", status: "idle" },
    { address: "t1", name: "Claude Code", status: "blocked" },
  ]);
});

test("the button says who gets the notes, or what starts", () => {
  const target = { name: "Claude Code" };
  assert.deepEqual(askOf({ target, at: 0, count: 1, starts: null }), { button: "Send to Claude Code", line: null, can: "send" });
  assert.equal(askOf({ target, at: 1, count: 2, starts: null }).line, "2 of 2 agents here · tab for the next");
  assert.equal(askOf({ target: null, at: 0, count: 0, starts: "Claude Code" }).can, "start");
  const none = askOf({ target: null, at: 0, count: 0, starts: null });
  assert.equal(none.can, "copy");
  assert.equal(none.button, null);
});

test("a space is found by a folder inside its worktree", () => {
  const space = { id: "s1", folder: "/tmp/shop.12", machine: null, tabs: [] };
  assert.equal(spaceAt("/tmp/shop.12", [space], []), space);
  assert.equal(spaceAt("/tmp/shop.12", [{ ...space, machine: "vps" }], []), null);
});

test("a review already open is found by its tab", () => {
  assert.equal(reviewTab({ tabs: [{ id: "c1", name: "review", named: true }] }).id, "c1");
  assert.equal(reviewTab({ tabs: [{ id: "c1", name: "review", named: false }] }), null);
});

test("a refused send says why in words, not in hc's JSON", () => {
  const refused = (error) => ({ code: 1, stdout: "", stderr: JSON.stringify({ error }) });
  assert.equal(refusalOf(refused({ kind: "blocked", message: "blocked" }), "Claude Code"), "Claude Code is waiting for an answer · answer it, then ⏎ again");
  assert.equal(refusalOf(refused({ kind: "not_found", message: 'no terminal "t9"' }), "Claude Code"), 'no terminal "t9"');
  assert.equal(refusalOf({ code: 1, stdout: "", stderr: "core is not running\nmore" }, "Claude Code"), "core is not running");
});
