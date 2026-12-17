import test from "node:test";
import assert from "node:assert/strict";
import { linesOf, hunkAt, decided, keptOnLeave, tally, outlineOf, startAt, elide, payloadOf, entryFor, DEMO_PATCH } from "./drafts.js";

const finding = (id, severity, path, line, comment = `comment ${id}`) => ({ id, severity, confidence: "confirmed", path, line, title: `title ${id}`, analysis: "why", comment });
const REVIEW = {
  explanation: "what", summary: "judgement", verdict: "comment", body: "Thanks.",
  findings: [finding("f0", "nit", "a.rb", 2), finding("f1", "blocking", "a.rb", 3), finding("f2", "blocking", "b.rb", 90)],
  pointers: [{ id: "p0", path: "c.rb", line: 5, title: "Read this", reason: "because" }],
};
const LINES = { "a.rb": [1, 2, 3], "b.rb": [10, 11] };
const fresh = () => ({ run: "r1", drafts: {}, aside: [], body: null, verdict: null, opened: 0, posted: null });

test("an added and a context line are on the diff, a line past the hunk is not", () => {
  const lines = linesOf(DEMO_PATCH);
  assert.deepEqual(lines["app/models/order.rb"], [38, 39, 40, 41, 42]);
  assert.deepEqual(lines["app/models/cart.rb"], [12, 13, 14, 15, 16]);
  assert.equal(lines["app/models/order.rb"].includes(88), false);
});

test("a renamed file is found under its new path", () => {
  const patch = [
    "diff --git a/old/name.rb b/new/name.rb",
    "similarity index 90%",
    "rename from old/name.rb",
    "rename to new/name.rb",
    "--- a/old/name.rb",
    "+++ b/new/name.rb",
    "@@ -1,2 +1,2 @@",
    " keep",
    "-gone",
    "+came",
    "diff --git a/dead.rb b/dead.rb",
    "deleted file mode 100644",
    "--- a/dead.rb",
    "+++ /dev/null",
    "@@ -1 +0,0 @@",
    "-bye",
  ].join("\n");
  assert.deepEqual(linesOf(patch), { "new/name.rb": [1, 2] });
});

test("the hunk for a line ends at that line", () => {
  assert.equal(hunkAt(DEMO_PATCH, "app/models/cart.rb", 14),
    "@@ -12,4 +12,5 @@ class Cart\n   # The sum of the items, in the cart's currency.\n   def total\n-    items.sum(&:price)\n+    items.map(&:price).reduce(:+)");
  assert.equal(hunkAt(DEMO_PATCH, "app/models/order.rb", 88), null);
});

test("edit means keep", () => {
  const entry = decided(fresh(), "f0", "edit", "Better words?");
  assert.deepEqual(entry.drafts.f0, { state: "edited", text: "Better words?" });
  assert.equal(tally(REVIEW, entry, LINES).kept, 1);
});

test("undo puts a set-aside draft back to undecided with its text", () => {
  const entry = { ...fresh(), aside: [{ id: "a0", path: "z.rb", line: 1, text: "older", state: "undecided" }] };
  const kept = decided(entry, "a0", "keep");
  assert.equal(tally(REVIEW, kept, LINES).kept, 1);
  assert.deepEqual(decided(kept, "a0", "undo").aside, [{ id: "a0", path: "z.rb", line: 1, text: "older", state: "undecided" }]);
});

test("an empty edit drops the draft", () => {
  assert.deepEqual(decided(fresh(), "f0", "edit", "  \n").drafts.f0, { state: "dropped" });
});

test("leaving an open edit keeps a changed text, and neither an unchanged nor an emptied one", () => {
  assert.equal(keptOnLeave("comment f0", "My words."), true);
  assert.equal(keptOnLeave("", "A comment on a pointer."), true);
  assert.equal(keptOnLeave("comment f0", "comment f0"), false);
  assert.equal(keptOnLeave("comment f0", "  \n"), false);
});

test("undecided drafts are counted for the submit warning", () => {
  let entry = decided(fresh(), "f0", "keep");
  entry = decided(entry, "f2", "keep");
  entry = decided(entry, "f1", "drop");
  entry = decided(entry, "f1", "undo");
  assert.deepEqual(tally(REVIEW, entry, LINES), { kept: 2, inline: 1, inBody: 1, undecided: 1, dropped: 0, total: 3 });
});

test("the outline lists blocking before nits and leaves empty groups out", () => {
  const { rows, submit } = outlineOf(REVIEW, decided(fresh(), "f1", "keep"), LINES);
  assert.deepEqual(rows.map((r) => (r.kind === "head" ? `${r.title} ${r.count}` : `${r.kind} ${r.id} ${r.state ?? ""}`.trim())),
    ["overview overview", "Blocking 2", "finding f1 kept", "finding f2 undecided", "Nits 1", "finding f0 undecided", "Read yourself 1", "pointer p0 undecided"]);
  assert.equal(rows.find((r) => r.id === "f2").onDiff, false);
  assert.equal(submit.tally.kept, 1);
});

test("the first open lands on the overview, a later one on the first undecided draft", () => {
  const { rows } = outlineOf(REVIEW, decided(fresh(), "f1", "keep"), LINES);
  assert.equal(startAt(rows, null), 0);
  assert.equal(rows[startAt(rows, { ...decided(fresh(), "f1", "keep"), opened: 5 })].id, "f2");
  const all = ["f0", "f1", "f2"].reduce((e, id) => decided(e, id, "keep"), { ...fresh(), opened: 5 });
  assert.equal(startAt(outlineOf(REVIEW, all, LINES).rows, all), 0);
});

test("a long migration name is elided in the middle and keeps its extension", () => {
  assert.equal(elide("db/migrate/20261201_add_state_to_orders.rb"), "20261201…orders.rb");
  assert.equal(elide("app/models/order.rb"), "order.rb");
});

test("kept drafts on the diff become inline comments, off-diff ones go in the body", () => {
  let entry = decided(fresh(), "f1", "keep");
  entry = decided(entry, "f2", "edit", "Is 90 right?");
  entry = { ...entry, verdict: "request-changes" };
  assert.deepEqual(payloadOf({ review: REVIEW, entry, lines: LINES, commit: "abc123", mine: false }), { payload: {
    commit_id: "abc123", event: "REQUEST_CHANGES",
    body: "Thanks.\n\n`b.rb:90` Is 90 right?",
    comments: [{ path: "a.rb", line: 3, side: "RIGHT", body: "comment f1" }],
  } });
});

test("undecided and dropped drafts are not posted", () => {
  const entry = { ...decided(fresh(), "f1", "drop"), body: "Only this." };
  assert.deepEqual(payloadOf({ review: REVIEW, entry, lines: LINES, commit: "abc123", mine: false }),
    { payload: { commit_id: "abc123", event: "COMMENT", body: "Only this.", comments: [] } });
});

test("your own pull request posts as a comment", () => {
  const entry = { ...decided(fresh(), "f1", "keep"), verdict: "approve" };
  assert.equal(payloadOf({ review: REVIEW, entry, lines: LINES, commit: "abc123", mine: true }).payload.event, "COMMENT");
  assert.equal(payloadOf({ review: REVIEW, entry, lines: LINES, commit: "abc123", mine: false }).payload.event, "APPROVE");
});

test("an empty review is refused", () => {
  const entry = { ...decided(fresh(), "f1", "drop"), body: "  " };
  assert.deepEqual(payloadOf({ review: REVIEW, entry, lines: LINES, commit: "abc123", mine: false }), { error: "Nothing to post: keep a draft or write a body" });
});

test("a QA note goes at the end of the body", () => {
  let entry = decided(fresh(), "f2", "edit", "Is 90 right?");
  entry = { ...entry, verdict: "request-changes" };
  const extra = "**QA** at `abc1234`\n\n**Failed: Refunds**\n\nprinted `false`\n";
  assert.equal(payloadOf({ review: REVIEW, entry, lines: LINES, commit: "abc123", mine: false, extra }).payload.body,
    "Thanks.\n\n`b.rb:90` Is 90 right?\n\n**QA** at `abc1234`\n\n**Failed: Refunds**\n\nprinted `false`");
  assert.equal(payloadOf({ review: REVIEW, entry, lines: LINES, commit: "abc123", mine: false, extra: "" }).payload.body, "Thanks.\n\n`b.rb:90` Is 90 right?");
});

test("a QA note alone is enough to post", () => {
  const entry = { ...decided(fresh(), "f1", "drop"), body: "  " };
  assert.deepEqual(payloadOf({ review: REVIEW, entry, lines: LINES, commit: "abc123", mine: false, extra: "**QA** at `abc1234`" }),
    { payload: { commit_id: "abc123", event: "COMMENT", body: "**QA** at `abc1234`", comments: [] } });
});

test("a re-run sets kept and edited drafts aside as undecided, keeps set-aside ones not dropped, and forgets undecided and dropped findings", () => {
  let old = { ...fresh(), opened: 7, body: "Mine.", verdict: "approve", aside: [
    { id: "a0", path: "z.rb", line: 1, text: "older", state: "kept" },
    { id: "a1", path: "z.rb", line: 2, text: "gone", state: "dropped" },
    { id: "a2", path: "z.rb", line: 3, text: "not looked at", state: "undecided" },
  ] };
  old = decided(old, "f0", "keep");
  old = decided(old, "f1", "edit", "My words.");
  old = decided(old, "f2", "drop");
  old = decided(old, "p0", "edit", "Look here.");
  assert.equal(entryFor(old, "r1", REVIEW), old);
  assert.deepEqual(entryFor(old, "r2", REVIEW), {
    run: "r2", drafts: {}, body: null, verdict: null, opened: 7, posted: null,
    aside: [
      { id: "a0", path: "z.rb", line: 1, text: "older", state: "undecided" },
      { id: "a1", path: "z.rb", line: 3, text: "not looked at", state: "undecided" },
      { id: "a2", path: "a.rb", line: 2, text: "comment f0", state: "undecided" },
      { id: "a3", path: "a.rb", line: 3, text: "My words.", state: "undecided" },
      { id: "a4", path: "c.rb", line: 5, text: "Look here.", state: "undecided" },
    ],
  });
  assert.deepEqual(entryFor(null, "r1", null), fresh());
  assert.deepEqual(entryFor({ ...old, posted: { at: 9, run: "r1" } }, "r2", REVIEW).aside, []);
});
