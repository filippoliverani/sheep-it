import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  movedOf, qaResultOf, countsOf, qaStatusOf, qaOpens, keptFor, toggledStep, qaOutlineOf, qaNoteOf, qaReportOf,
  DEMO_QA, DEMO_QA_RUN, DEMO_QA_KEPT,
} from "./qa.js";

const MIN = 60000;

const step = (fields) => ({ title: "Cart total rounds", expected: "19.99", status: "pass", evidence: "`rake test` passed", ...fields });
const files = (answer, extra = {}) => ({ code: "0", stdout: JSON.stringify({ type: "result", session_id: "s1", structured_output: answer }), stderr: null, out: null, meta: null, ...extra });

const REPORT = {
  summary: "Walked the description's steps.",
  steps: [
    { id: "s0", title: "Cart total rounds", expected: "19.99", status: "pass", evidence: "`rake test` passed" },
    { id: "s1", title: "A pending refund keeps the order settled", expected: "settled? is true", status: "fail", evidence: "printed `false`" },
    { id: "s2", title: "The badge shows", expected: "", status: "blocked", evidence: "needs the admin running" },
  ],
};
const RUN = { kind: "qa", run: "7", head: "c1a2b3c4d5e6", at: "c1a2b3c4d5e6", ended: "c1a2b3c4d5e6" };

test("a run whose worktree ended on another commit moved, from and to shortened", () => {
  assert.deepEqual(movedOf({ at: "c1a2b3c4d5e6", ended: "d4e5f6a7b8c9" }), { from: "c1a2b3c", to: "d4e5f6a" });
});

test("a run that ended where it started, or whose end is unknown, did not move", () => {
  assert.equal(movedOf({ at: "c1a2b3c4d5e6", ended: "c1a2b3c4d5e6" }), null);
  assert.equal(movedOf({ at: "c1a2b3c4d5e6", ended: null }), null);
  assert.equal(movedOf({ ended: "d4e5f6a7b8c9" }), null);
  assert.equal(movedOf(null), null);
});

test("a claude answer gives the steps with ids", () => {
  const answer = { summary: "Walked one.", steps: [step({ status: "fail" }), step({ title: "Second", expected: "", evidence: "" })] };
  assert.deepEqual(qaResultOf(files(answer)), {
    ok: true,
    report: { summary: "Walked one.", steps: [
      { id: "s0", title: "Cart total rounds", expected: "19.99", status: "fail", evidence: "`rake test` passed" },
      { id: "s1", title: "Second", expected: "", status: "pass", evidence: "" },
    ] },
    unreadable: 0,
    session: "s1",
  });
});

test("upper-case PASS is read as pass", () => {
  const got = qaResultOf(files({ summary: "", steps: [step({ status: "PASS" }), step({ status: "Blocked" })] }));
  assert.deepEqual(got.report.steps.map((s) => s.status), ["pass", "blocked"]);
  assert.equal(got.unreadable, 0);
});

test("a step with no title or an unknown status is left out and counted", () => {
  const got = qaResultOf(files({ summary: "", steps: [step({ title: "" }), step({ status: "maybe" }), "a string", step({ title: "Kept" })] }));
  assert.deepEqual(got.report.steps, [{ id: "s0", title: "Kept", expected: "19.99", status: "pass", evidence: "`rake test` passed" }]);
  assert.equal(got.unreadable, 3);
});

test("an answer with no steps list fails with a reason", () => {
  assert.deepEqual(qaResultOf(files({ summary: "Done." })), { ok: false, reason: "The agent's steps are not a list", session: "s1" });
  assert.deepEqual(qaResultOf(files({ steps: [] })), { ok: false, reason: "The agent's QA report has no summary", session: "s1" });
  assert.deepEqual(qaResultOf(files(null, { stdout: JSON.stringify({ type: "result", session_id: "s1" }) })),
    { ok: false, reason: "The agent returned no QA report: none in its output and no {out} file", session: "s1" });
});

test("a non-zero exit fails with the agent's words", () => {
  const stdout = JSON.stringify({ type: "result", is_error: true, result: "Credit balance is too low", session_id: "s1" });
  assert.deepEqual(qaResultOf({ code: "1", stdout, stderr: "", out: null, meta: null }), { ok: false, reason: "Credit balance is too low", session: "s1" });
});

test("the counts are per result", () => {
  assert.deepEqual(countsOf(REPORT), { passed: 1, failed: 1, blocked: 1 });
});

const ready = (counts, extra = {}) => ({ ...RUN, status: "ready", started: 0, finished: 0, counts: { passed: 0, failed: 0, blocked: 0, unreadable: 0, ...counts }, ...extra });

test("a ready run with a failure shows ✗ and the failed count", () => {
  assert.deepEqual(qaStatusOf(ready({ passed: 3, failed: 1, blocked: 1 }), 12 * MIN), {
    glyph: "mark", mark: "✗", count: "1", color: "ansi1",
    tip: "QA ready · 3 passed · 1 failed · 1 blocked",
    line: "QA ready · 3 passed · 1 failed · 1 blocked · ran c1a2b3c 12m ago",
    action: "Open QA",
  });
});

test("blocked steps and no failure show – and the blocked count", () => {
  const s = qaStatusOf(ready({ passed: 2, blocked: 2 }), 12 * MIN);
  assert.deepEqual([s.mark, s.count, s.color], ["–", "2", "ansi3"]);
});

test("all passed shows ✓ and names only what is not zero", () => {
  const s = qaStatusOf(ready({ passed: 3 }), 12 * MIN);
  assert.deepEqual([s.mark, s.count, s.color], ["✓", null, "ansi2"]);
  assert.equal(s.line, "QA ready · 3 passed · ran c1a2b3c 12m ago");
  assert.equal(qaStatusOf(ready({}), 12 * MIN).line, "QA ready · no steps · ran c1a2b3c 12m ago");
  assert.equal(qaStatusOf(ready({ passed: 3, unreadable: 1 }), 12 * MIN).line, "QA ready · 3 passed · ran c1a2b3c 12m ago · 1 step unreadable, left out");
});

test("a ready run whose worktree moved keeps its mark and says so at the end of its line and tip", () => {
  const s = qaStatusOf(ready({ passed: 3 }, { ended: "d4e5f6a7b8c9" }), 12 * MIN);
  assert.equal(s.mark, "✓");
  assert.equal(s.line, "QA ready · 3 passed · ran c1a2b3c 12m ago · worktree moved during the run");
  assert.equal(s.tip, "QA ready · 3 passed · worktree moved during the run");
});

test("a running run says for how long", () => {
  assert.deepEqual(qaStatusOf({ ...RUN, status: "running", started: 0 }, 4 * MIN),
    { glyph: "spinner", count: null, color: "dim", tip: "QA running for 4m", line: "QA running · 4m", action: "Open QA" });
  assert.equal(qaStatusOf(null, 0), null);
});

test("a failed run says its first line", () => {
  assert.deepEqual(qaStatusOf({ ...RUN, status: "failed", reason: "\nnot signed in\nmore" }, 0),
    { glyph: "alert", count: null, color: "ansi1", tip: "QA failed: not signed in", line: "QA failed: not signed in", action: "Try again" });
  assert.equal(qaStatusOf({ ...RUN, status: "failed" }, 0).line, "QA failed: no reason given");
});

test("a running run opens, a failed one does not", () => {
  assert.equal(qaOpens({ status: "running" }), true);
  assert.equal(qaOpens({ status: "ready" }), true);
  assert.equal(qaOpens({ status: "failed" }), false);
  assert.equal(qaOpens(null), false);
});

test("a new run starts with nothing added and keeps when it was last opened", () => {
  const mine = { run: "6", kept: ["s1"], opened: 42 };
  assert.equal(keptFor(mine, "6"), mine);
  assert.deepEqual(keptFor(mine, "7"), { run: "7", kept: [], opened: 42 });
  assert.deepEqual(keptFor(null, "7"), { run: "7", kept: [], opened: 0 });
});

test("toggling adds a step, toggling again takes it out", () => {
  const mine = { run: "7", kept: ["s0"], opened: 1 };
  const added = toggledStep(mine, "s2");
  assert.deepEqual(added, { run: "7", kept: ["s0", "s2"], opened: 1 });
  assert.deepEqual(toggledStep(added, "s2"), mine);
  assert.deepEqual(mine.kept, ["s0"]);
});

test("failed steps come first, then blocked, then passed, and an empty group has no heading", () => {
  assert.deepEqual(qaOutlineOf(REPORT, { kept: ["s1"] }).map((r) => r.id), ["overview", "h-fail", "s1", "h-blocked", "s2", "h-pass", "s0"]);
  const rows = qaOutlineOf({ summary: "", steps: [REPORT.steps[0]] }, null);
  assert.deepEqual(rows.map((r) => r.id), ["overview", "h-pass", "s0"]);
  assert.deepEqual(rows[1], { kind: "head", id: "h-pass", title: "Passed", count: 1, status: "pass" });
  assert.equal(qaOutlineOf(REPORT, { kept: ["s1"] })[2].kept, true);
  assert.equal(rows[2].kept, false);
});

test("the note holds only the added steps, failed first, under the commit", () => {
  assert.equal(qaNoteOf(REPORT, { run: "7", kept: ["s0", "s1"], opened: 0 }, RUN),
    "**QA** at `c1a2b3c`\n\n"
    + "**Failed: A pending refund keeps the order settled**\n\nExpected: settled? is true\n\nprinted `false`\n\n"
    + "**Passed: Cart total rounds**\n\nExpected: 19.99\n\n`rake test` passed");
});

test("with nothing added there is no note", () => {
  assert.equal(qaNoteOf(REPORT, { run: "7", kept: [], opened: 0 }, RUN), null);
  assert.equal(qaNoteOf(REPORT, null, RUN), null);
});

test("the report holds the summary and every step", () => {
  assert.equal(qaReportOf(REPORT, RUN),
    "**QA** at `c1a2b3c`\n\nWalked the description's steps.\n\n"
    + "**Failed: A pending refund keeps the order settled**\n\nExpected: settled? is true\n\nprinted `false`\n\n"
    + "**Blocked: The badge shows**\n\nneeds the admin running\n\n"
    + "**Passed: Cart total rounds**\n\nExpected: 19.99\n\n`rake test` passed");
});

test("the note of a run whose worktree moved says so in its heading", () => {
  const note = qaNoteOf(REPORT, { run: "7", kept: ["s2"], opened: 0 }, { ...RUN, ended: "d4e5f6a7b8c9" });
  assert.equal(note.split("\n")[0], "**QA** at `c1a2b3c` · the worktree moved to `d4e5f6a` during the run, so a step may have walked either commit");
});

test("the demo answer reads as 5 steps, 1 unreadable, and matches the schema's required fields", () => {
  const got = qaResultOf({ code: "0", stdout: JSON.stringify(DEMO_QA_RUN), stderr: null, out: null, meta: null });
  assert.equal(got.report.steps.length, 5);
  assert.equal(got.unreadable, 1);
  const schema = JSON.parse(readFileSync(new URL("./qa.schema.json", import.meta.url), "utf8"));
  const required = [...schema.properties.steps.items.required].sort();
  for (const raw of DEMO_QA_RUN.structured_output.steps.filter((s) => s.status !== "maybe")) assert.deepEqual(Object.keys(raw).sort(), required);
  assert.deepEqual(Object.keys(DEMO_QA_RUN.structured_output).sort(), [...schema.required].sort());
  assert.equal(got.report.steps[0].status, "fail");
  assert.deepEqual(DEMO_QA_KEPT, { run: "1", kept: ["s0"], opened: 1 });
  assert.deepEqual(countsOf(got.report), { passed: 3, failed: 1, blocked: 1 });
  assert.deepEqual(DEMO_QA["https://example.com/pr/1"].counts, { passed: 3, failed: 1, blocked: 1, unreadable: 1 });
  assert.deepEqual(["https://example.com/pr/1", "https://example.com/pr/2", "https://example.com/pr/5"].map((u) => DEMO_QA[u].status), ["ready", "running", "failed"]);
});
