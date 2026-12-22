import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { commentsOf, latestOf, handledOf, triageOf, fixOf, blockedOf, runningBeside, pushArgsOf, rerequestOf, addressStatusOf, addressOpens, canAddress, heardSince, patchFiles, DEMO_COMMENTS, DEMO_TRIAGE, DEMO_FIX } from "./address.js";

const MIN = 60000;
const user = (login) => ({ login, __typename: "User" });
const bot = (login) => ({ login, __typename: "Bot" });
const at = (hhmm) => `2026-12-01T${hhmm}:00Z`;
const url = (n) => `https://github.com/acme/shop/pull/3#${n}`;
const said = (author, time, body, hunk = null) => ({ author, body, createdAt: at(time), url: url(`c-${time}`), diffHunk: hunk });
const thread = (id, comments, extra = {}) => ({ id, isResolved: false, isOutdated: false, path: "app/models/order.rb", line: 41, comments: { nodes: comments }, ...extra });

// The shape probe A2 (2026-12-16) read from GitHub: each thread reply is a COMMENTED review with an empty body.
const RAW = {
  number: 3, headRefName: "me/demo-3", headRefOid: "c3c3c3c",
  reviews: { nodes: [
    { id: "R1", author: user("alice"), state: "CHANGES_REQUESTED", body: "Name the refund limit.", submittedAt: at("09:00"), url: url("r1") },
    { id: "R2", author: user("me"), state: "COMMENTED", body: "", submittedAt: at("09:30"), url: url("r2") },
    { id: "R3", author: user("bob"), state: "COMMENTED", body: "", submittedAt: at("09:40"), url: url("r3") },
    { id: "R4", author: user("carol"), state: "PENDING", body: "Not sent yet.", submittedAt: null, url: url("r4") },
  ] },
  comments: { nodes: [
    { id: "IC1", author: user("bob"), body: "An old question.", createdAt: "2026-11-30T10:00:00Z", url: url("ic1") },
    { id: "IC2", author: user("me"), body: "Answered in the threads.", createdAt: at("08:00"), url: url("ic2") },
    { id: "IC3", author: bot("deploy-bot"), body: "Deployed to preview.", createdAt: at("10:00"), url: url("ic3") },
  ] },
  reviewThreads: { nodes: [
    thread("T1", [{ ...said(user("alice"), "07:00", "Count only completed refunds?", "@@ -38,4 +38,5 @@"), author: user("alice") }, { ...said(null, "07:30", "+1"), author: user("bob") }]),
    thread("T2", [{ ...said(null, "07:00", "Typo."), author: user("alice") }], { isResolved: true }),
    thread("T3", [{ ...said(null, "07:00", "Stale."), author: user("bob") }], { isOutdated: true, line: null }),
    thread("T4", [{ ...said(null, "07:00", "Why?"), author: user("alice") }, { ...said(null, "07:10", "Because."), author: user("me") }]),
    thread("T5", [{ ...said(null, "07:20", "Possible N+1.", "@@ -12 +12 @@"), author: bot("review-bot") }], { path: "app/models/cart.rb", line: 14 }),
  ] },
};

test("an unresolved thread whose last word is someone else's is addressed; a resolved, outdated or answered one is not", () => {
  const threads = commentsOf(RAW, "me").filter((c) => c.kind === "thread");
  assert.deepEqual(threads.map((c) => c.id), ["T5", "T1"]);
  assert.deepEqual(threads[1], {
    id: "T1", kind: "thread", author: "bob", bot: false, url: url("c-07:30"), at: at("07:30"), body: "+1",
    path: "app/models/order.rb", line: 41, hunk: "@@ -38,4 +38,5 @@",
    thread: [{ author: "alice", bot: false, at: at("07:00"), body: "Count only completed refunds?" }, { author: "bob", bot: false, at: at("07:30"), body: "+1" }],
  });
});

test("on a thread longer than one page, the last word is the latest message and the title and hunk come from the first", () => {
  const first = said(user("alice"), "06:00", "Count only completed refunds?", "@@ -38,4 +38,5 @@");
  const later = [said(user("me"), "07:00", "Done."), said(user("bob"), "07:30", "One more thing.")];
  const raw = { ...RAW, reviewThreads: { nodes: [{ ...thread("T9", later), opening: { nodes: [first] } }] } };
  const [t] = commentsOf(raw, "me").filter((c) => c.kind === "thread");
  assert.equal(t.body, "One more thing.");
  assert.equal(t.hunk, "@@ -38,4 +38,5 @@");
  assert.deepEqual(t.thread.map((c) => c.body), ["Count only completed refunds?", "Done.", "One more thing."]);
  const short = { ...RAW, reviewThreads: { nodes: [{ ...thread("T9", [first, ...later]), opening: { nodes: [first] } }] } };
  assert.deepEqual(commentsOf(short, "me")[0].thread.map((c) => c.body), ["Count only completed refunds?", "Done.", "One more thing."]);
});

test("review bodies and conversation comments count only after my last conversation comment", () => {
  assert.deepEqual(commentsOf(RAW, "me").filter((c) => c.kind !== "thread").map((c) => c.id), ["R1", "IC3"]);
  const later = { ...RAW, reviews: { nodes: [...RAW.reviews.nodes, { id: "R5", author: user("me"), state: "COMMENTED", body: "Thanks, all answered.", submittedAt: at("09:50"), url: url("r5") }] } };
  assert.deepEqual(commentsOf(later, "me").filter((c) => c.kind !== "thread").map((c) => c.id), ["IC3"]);
});

const R6 = { id: "R6", author: bot("review-bot"), state: "COMMENTED", body: "Summary.", submittedAt: at("10:06"), url: url("r6") };

test("the newest review body or conversation comment from someone else is what a triage read up to", () => {
  assert.equal(latestOf(RAW, "me"), "2026-12-01T10:00:00Z");
  assert.equal(latestOf({ ...RAW, reviews: { nodes: [...RAW.reviews.nodes, R6] } }, "me"), "2026-12-01T10:06:00Z");
  assert.equal(latestOf({ ...RAW, reviews: { nodes: [] }, comments: { nodes: [RAW.comments.nodes[1]] } }, "me"), "");
});

test("a triage after a submitted round reads only the review bodies and conversation comments that came after it", () => {
  const rest = (raw, after) => commentsOf(raw, "me", after).filter((c) => c.kind !== "thread").map((c) => c.id);
  assert.deepEqual(rest(RAW, at("10:00")), []);
  assert.deepEqual(commentsOf(RAW, "me", at("10:00")).map((c) => c.id), ["T5", "T1"]);
  const arrived = {
    ...RAW,
    comments: { nodes: [...RAW.comments.nodes, { id: "IC4", author: user("bob"), body: "One more.", createdAt: at("10:05"), url: url("ic4") }] },
    reviews: { nodes: [...RAW.reviews.nodes, R6] },
  };
  assert.deepEqual(rest(arrived, at("10:00")), ["IC4", "R6"]);
  assert.deepEqual(rest(RAW, at("07:00")), ["R1", "IC3"]);
  const later = { ...RAW, reviews: { nodes: [...RAW.reviews.nodes, { id: "R5", author: user("me"), state: "COMMENTED", body: "Thanks, all answered.", submittedAt: at("09:50"), url: url("r5") }] } };
  assert.deepEqual(rest(later, at("09:00")), ["IC3"]);
  assert.deepEqual(rest(RAW, ""), ["R1", "IC3"]);
});

test("what a round handled is what it read once it is submitted, else what the round before it handled", () => {
  const first = { kind: "triage", run: "100", status: "ready", after: "", latest: at("10:00") };
  const sent = { run: "100", submitted: { replies: ["T1"], at: NOW } };
  assert.equal(handledOf(null, null), "");
  assert.equal(handledOf(first, null), "");
  assert.equal(handledOf(first, sent), "2026-12-01T10:00:00Z");
  assert.equal(handledOf(first, { ...sent, run: "99" }), "");
  assert.equal(handledOf(first, { run: "100", submitted: { failed: { step: "reply", reason: "x" } } }), "");
  assert.equal(handledOf({ kind: "fix", run: "200", status: "ready", triage: first }, sent), "2026-12-01T10:00:00Z");
  const second = { kind: "triage", run: "300", status: "ready", after: at("10:00"), latest: at("10:06") };
  assert.equal(handledOf(second, null), "2026-12-01T10:00:00Z");
  assert.equal(handledOf(second, { run: "300", submitted: { at: NOW } }), "2026-12-01T10:06:00Z");
  assert.equal(handledOf({ ...second, latest: "" }, { run: "300", submitted: { at: NOW } }), "2026-12-01T10:00:00Z");
  assert.equal(handledOf({ kind: "triage", run: "100", status: "ready" }, sent), "");
});

test("a bot's comment is marked as a bot's", () => {
  const byId = Object.fromEntries(commentsOf(RAW, "me").map((c) => [c.id, c.bot]));
  assert.deepEqual(byId, { T1: false, T5: true, R1: false, IC3: true });
});

test("an empty review body is not a comment", () => {
  assert.equal(commentsOf(RAW, "me").some((c) => c.id === "R3" || c.id === "R2"), false);
});

const COMMENTS = commentsOf(RAW, "me");
const stdout = (answer) => JSON.stringify({ type: "result", is_error: false, session_id: "s1", structured_output: answer });
const ran = (answer) => ({ code: "0", stdout: stdout(answer), stderr: "", out: null });

test("a triage answers every comment in input order, a missing one counted as unanswered", () => {
  const got = triageOf(ran({ summary: "Two to fix.", comments: [
    { id: "R1", title: "Name the limit", verdict: "unproven", evidence: "order.rb:41", reply: "Done.", plan: "Use a constant." },
    { id: "T1", title: "Count completed refunds\nand more", verdict: "confirmed", evidence: "order.rb:41 sums all", reply: "Right.", plan: "Sum completed only." },
    { id: "T5", title: "N+1", verdict: "refuted", evidence: "preloaded", reply: "Preloaded.", plan: "" },
  ] }), COMMENTS);
  assert.equal(got.ok, true);
  assert.equal(got.session, "s1");
  assert.equal(got.unanswered, 1);
  assert.equal(got.unreadable, 0);
  assert.deepEqual(got.triage.items.map((i) => [i.id, i.title, i.verdict]), [["T5", "N+1", "refuted"], ["T1", "Count completed refunds", "confirmed"], ["R1", "Name the limit", "unproven"], ["IC3", "Deployed to preview.", "none"]]);
  assert.deepEqual(got.triage.items[3], { id: "IC3", comment: COMMENTS[3], title: "Deployed to preview.", verdict: "none", evidence: "The agent said nothing about this comment.", reply: "", plan: "" });
});

test("an answer for an unknown id is left out and counted", () => {
  const got = triageOf(ran({ summary: "", comments: [
    { id: "T9", title: "Made up", verdict: "confirmed", evidence: "", reply: "Yes.", plan: "" },
    { id: "T1", title: "x", verdict: "maybe", evidence: "", reply: "", plan: "" },
  ] }), COMMENTS);
  assert.equal(got.unreadable, 2);
  assert.equal(got.unanswered, 4);
  assert.equal(got.triage.items.some((i) => i.id === "T9"), false);
});

test("a comment the agent left untitled is titled by the first line of the thread's first message", () => {
  const got = triageOf(ran({ summary: "", comments: [{ id: "T1", title: "  ", verdict: "confirmed", evidence: "", reply: "", plan: "" }] }), COMMENTS);
  assert.equal(got.triage.items.find((i) => i.id === "T1").title, "Count only completed refunds?");
});

test("a triage with no comments list names the field", () => {
  assert.deepEqual(triageOf(ran({ summary: "x", comments: "none" }), COMMENTS), { ok: false, reason: "The agent's comments are not a list", session: "s1" });
});

// Walks `required`, `enum` and the types the way claude --json-schema checks them, for the fields the demo uses.
function conforms(schema, value, where = "") {
  if (schema.type === "object") {
    assert.equal(typeof value, "object", where);
    for (const k of schema.required ?? []) assert.ok(Object.hasOwn(value, k), `${where}.${k} missing`);
    for (const k of Object.keys(value)) assert.ok(schema.properties[k], `${where}.${k} not in the schema`);
    for (const [k, v] of Object.entries(value)) conforms(schema.properties[k], v, `${where}.${k}`);
  } else if (schema.type === "array") {
    assert.ok(Array.isArray(value), where);
    value.forEach((v, n) => conforms(schema.items, v, `${where}[${n}]`));
  } else {
    assert.equal(typeof value, schema.type === "integer" ? "number" : schema.type, where);
    if (schema.enum) assert.ok(schema.enum.includes(value), `${where} ${value}`);
  }
}

test("the demo triage satisfies triage.schema.json", () => {
  conforms(JSON.parse(readFileSync(new URL("./triage.schema.json", import.meta.url))), DEMO_TRIAGE.structured_output);
  const got = triageOf({ code: "0", stdout: JSON.stringify(DEMO_TRIAGE), stderr: "", out: null }, DEMO_COMMENTS);
  assert.deepEqual([got.ok, got.unanswered, got.unreadable], [true, 0, 0]);
});

test("a fix report keeps the tests' verdict and names the comments it did not fix", () => {
  const got = fixOf(ran({ summary: "One fixed.", comments: [
    { id: "T1", status: "fixed", summary: "Sums completed.", files: ["app/models/order.rb"] },
    { id: "T9", status: "fixed", summary: "Not asked.", files: [] },
  ], tests: { command: "bin/rspec", passed: false, output: "1 failure" } }), [{ id: "T1" }, { id: "R1" }]);
  assert.deepEqual(got, { ok: true, session: "s1", report: {
    summary: "One fixed.",
    items: [{ id: "T1", status: "fixed", summary: "Sums completed.", files: ["app/models/order.rb"] }, { id: "R1", status: "not-fixed", summary: "The agent did not report on this comment.", files: [] }],
    tests: { command: "bin/rspec", passed: false, output: "1 failure" },
  } });
});

test("the demo fix report satisfies fix.schema.json", () => {
  conforms(JSON.parse(readFileSync(new URL("./fix.schema.json", import.meta.url))), DEMO_FIX.structured_output);
});

test("the live diff splits by file and hunk, and a deleted file is left out", () => {
  const patch = ["diff --git a/a.rb b/a.rb", "index 1..2 100644", "--- a/a.rb", "+++ b/a.rb", "@@ -1,2 +1,2 @@", "-x", "+y", "@@ -9 +9 @@", " z",
    "diff --git a/gone.rb b/gone.rb", "--- a/gone.rb", "+++ /dev/null", "@@ -1 +0,0 @@", "-old",
    "diff --git a/b.rb b/b.rb", "--- a/b.rb", "+++ b/b.rb", "@@ -3 +3 @@", "+new"].join("\n");
  assert.deepEqual(patchFiles(patch), [{ path: "a.rb", hunks: ["@@ -1,2 +1,2 @@\n-x\n+y", "@@ -9 +9 @@\n z"] }, { path: "b.rb", hunks: ["@@ -3 +3 @@\n+new"] }]);
});

test("a rebase in progress, a detached HEAD, a dirty worktree, another commit or another run in it blocks the start, in that order", () => {
  const base = { rebasing: false, detached: false, dirty: false, at: "c3c3c3c9", head: "c3c3c3c9", worktree: "/wt/3", runs: [], number: 3, kind: "fix" };
  const review = { kind: "review", status: "running", worktree: "/wt/3" };
  assert.equal(blockedOf(base), null);
  assert.equal(blockedOf({ ...base, rebasing: true, detached: true, dirty: true }), "The worktree of #3 is in the middle of a rebase: finish or abort it first");
  assert.equal(blockedOf({ ...base, detached: true, dirty: true }), "The worktree of #3 has no branch checked out: check out its branch first");
  assert.equal(blockedOf({ ...base, dirty: true, at: "abc1234ff", runs: [review] }), "The worktree of #3 has uncommitted changes: commit or stash them first");
  assert.equal(blockedOf({ ...base, at: "abc1234ff", runs: [review] }), "The worktree is at abc1234, the pull request at c3c3c3c: bring it to the head first");
  assert.equal(blockedOf({ ...base, runs: [review] }), "An agent review is running in this worktree");
  assert.equal(blockedOf({ ...base, runs: [{ status: "running", worktree: "/wt/3" }] }), "An agent review is running in this worktree");
  assert.equal(blockedOf({ ...base, runs: [{ kind: "fix", status: "running", worktree: "/wt/3" }] }), "A fix run is running in this worktree");
  assert.equal(blockedOf({ ...base, runs: [{ kind: "triage", status: "running", worktree: "/wt/3" }] }), "A triage run is running in this worktree");
  assert.equal(blockedOf({ ...base, runs: [{ kind: "fix", status: "ready", worktree: "/wt/3" }, { kind: "fix", status: "running", worktree: "/wt/4" }] }), null);
});

test("a QA run and a fix run keep apart in a worktree, and QA starts beside a review or a triage", () => {
  const qa = { kind: "qa", status: "running", worktree: "/wt/3" };
  const fix = { kind: "fix", status: "running", worktree: "/wt/3" };
  const base = { rebasing: false, detached: false, dirty: false, at: "c3c3c3c9", head: "c3c3c3c9", worktree: "/wt/3", number: 3 };
  assert.equal(blockedOf({ ...base, kind: "triage", runs: [qa] }), null);
  assert.equal(blockedOf({ ...base, kind: "fix", runs: [qa] }), "A QA run is running in this worktree");
  assert.equal(runningBeside({ kind: "qa", worktree: "/wt/3", runs: [fix] }), "A fix run is running in this worktree");
  assert.equal(runningBeside({ kind: "qa", worktree: "/wt/3", runs: [{ ...fix, worktree: "/wt/4" }, { ...fix, status: "ready" }] }), null);
  for (const kind of ["review", "triage", "qa"]) assert.equal(runningBeside({ kind: "qa", worktree: "/wt/3", runs: [{ kind, status: "running", worktree: "/wt/3" }] }), null);
});

test("the push leases the head the fixes started from, on the pull request's own branch", () => {
  const upstream = { remote: "origin", pushRemote: null, prBranch: "me/demo-3", fork: false, expected: "c3c3c3c9" };
  assert.deepEqual(pushArgsOf(upstream), { args: ["push", "--force-with-lease=refs/heads/me/demo-3:c3c3c3c9", "origin", "HEAD:refs/heads/me/demo-3"], to: "origin/me/demo-3" });
  assert.deepEqual(pushArgsOf({ ...upstream, pushRemote: "mine" }), { args: ["push", "--force-with-lease=refs/heads/me/demo-3:c3c3c3c9", "mine", "HEAD:refs/heads/me/demo-3"], to: "mine/me/demo-3" });
});

test("a branch that tracks main still pushes to the pull request's branch, never to main", () => {
  assert.deepEqual(pushArgsOf({ remote: "origin", pushRemote: null, merge: "refs/heads/main", prBranch: "me/demo-3", fork: false, expected: "c3" }).args,
    ["push", "--force-with-lease=refs/heads/me/demo-3:c3", "origin", "HEAD:refs/heads/me/demo-3"]);
});

test("a branch with no remote, or a fork with no push remote, is not pushed", () => {
  assert.deepEqual(pushArgsOf({ remote: null, pushRemote: null, prBranch: "me/demo-3", fork: false, expected: "c3" }), { error: "The worktree's branch has no remote: push it once from a terminal" });
  assert.deepEqual(pushArgsOf({ remote: "origin", pushRemote: null, prBranch: "main", fork: true, expected: "c3" }), { error: "The pull request comes from a fork and the worktree's branch has no push remote: push it from a terminal" });
});

test("review is re-requested from people whose latest review asks for changes or comments, not after an approval or a thread reply that follows it, never from me or a bot", () => {
  const r = (login, state, time, kind = user, body = "Some words.") => ({ author: kind(login), state, body, submittedAt: at(time) });
  const reviews = [
    r("alice", "CHANGES_REQUESTED", "09:00"),
    r("bob", "COMMENTED", "08:00"), r("bob", "APPROVED", "09:00"),
    r("carol", "APPROVED", "08:00"), r("carol", "COMMENTED", "09:00"),
    r("frank", "APPROVED", "08:00"), r("frank", "COMMENTED", "09:00", user, ""),
    r("grace", "CHANGES_REQUESTED", "08:00"), r("grace", "COMMENTED", "09:00", user, ""),
    r("dave", "DISMISSED", "09:00"),
    r("erin", "COMMENTED", "09:00"), r("erin", "PENDING", "10:00"),
    r("me", "COMMENTED", "09:00"),
    r("review-bot", "COMMENTED", "09:00", bot),
  ];
  assert.deepEqual(rerequestOf(reviews, "me"), { request: ["carol", "grace", "alice", "erin"], bots: ["review-bot"] });
});

const NOW = Date.parse("2026-12-01T12:00:00Z");
const triageEntry = { kind: "triage", run: "100", head: "c3c3c3c9", started: NOW - 10 * MIN, asked: 5, pid: 1 };

test("a running triage reads its minutes, a ready fix its fixed count and test result", () => {
  assert.deepEqual(addressStatusOf({ ...triageEntry, status: "running" }, null, NOW),
    { glyph: "spinner", count: "10m", color: "dim", tip: "Triaging 5 comments for 10m", line: "Address review: triaging 5 comments · 10m", action: "Open" });
  const ready = { ...triageEntry, status: "ready", finished: NOW - 3 * MIN, counts: { comments: 5, fix: 3, reply: 1, unreadable: 1, unanswered: 2 } };
  assert.deepEqual(addressStatusOf(ready, null, NOW), {
    glyph: "pen", count: "5", color: "accent", tip: "Triage ready: 5 comments, 3 to fix, 1 to reply",
    line: "Address review: triage ready · 5 comments · 3 to fix · 1 to reply · triaged c3c3c3c 3m ago · 2 not answered by the agent · 1 answer unreadable, left out", action: "Decide",
  });
  const fixing = { kind: "fix", run: "200", head: "c3c3c3c9", started: NOW - 6 * MIN, asked: 3, status: "running", triage: ready };
  assert.deepEqual(addressStatusOf(fixing, null, NOW),
    { glyph: "spinner", count: "6m", color: "dim", tip: "Fixing 3 comments for 6m", line: "Address review: fixing 3 comments · 6m", action: "Open" });
  assert.deepEqual(addressStatusOf({ ...fixing, status: "ready", counts: { fixed: 2, notFixed: 1, passed: true } }, null, NOW),
    { glyph: "compare", count: "2", color: "accent", tip: "Fixes ready: 2 fixed, tests pass", line: "Address review: fixes ready · 2 fixed · 1 not fixed · tests pass", action: "Check and submit" });
  assert.deepEqual(addressStatusOf({ ...fixing, status: "ready", counts: { fixed: 3, notFixed: 0, passed: false } }, null, NOW),
    { glyph: "compare", count: "3", color: "accent", tip: "Fixes ready: 3 fixed, tests fail", line: "Address review: fixes ready · 3 fixed · tests fail", action: "Check and submit" });
  const answers = { run: "100", submitted: { pushed: "d4", replies: ["T1", "T5"], comment: true, requested: ["alice"], at: NOW - 3 * MIN } };
  assert.deepEqual(addressStatusOf({ ...fixing, status: "ready", counts: { fixed: 3, notFixed: 0, passed: true } }, answers, NOW),
    { glyph: "check", count: null, color: "dim", tip: "Addressed 3m ago", line: "Addressed 3m ago · pushed · 2 replies · re-requested alice", action: "Open" });
  assert.equal(addressStatusOf(ready, { ...answers, run: "99" }, NOW).glyph, "pen");
});

test("an address review someone spoke after is triaged again, not opened", () => {
  const ready = { ...triageEntry, status: "ready", finished: NOW - 5 * MIN, counts: { comments: 5, fix: 3, reply: 1, unreadable: 0, unanswered: 0 } };
  const done = { kind: "fix", run: "200", head: "c3c3c3c9", started: NOW - 6 * MIN, asked: 3, status: "ready", triage: ready, counts: { fixed: 3, notFixed: 0, passed: true } };
  const answers = { run: "100", submitted: { pushed: "d4", replies: ["T1", "T5"], comment: true, requested: ["alice"], at: NOW - 3 * MIN } };
  const after = "2026-12-01T11:58:00Z";
  const before = "2026-12-01T11:50:00Z";
  assert.equal(heardSince(done, answers, after), true);
  assert.equal(heardSince(done, answers, before), false);
  assert.equal(heardSince(done, answers, null), false);
  assert.equal(heardSince(done, { ...answers, run: "99" }, after), false);
  assert.equal(heardSince(done, { run: "100", submitted: { failed: { step: "reply", reason: "x" } } }, after), false);
  assert.equal(heardSince(null, answers, after), false);
  assert.equal(addressOpens(done, answers, after), false);
  assert.equal(addressOpens(done, answers, before), true);
  assert.equal(addressOpens(done, null, after), true);
  assert.deepEqual(addressStatusOf(done, answers, NOW, after), {
    glyph: "check", count: null, color: "accent", tip: "Addressed 3m ago · new comments since",
    line: "Addressed 3m ago · new comments since · pushed · 2 replies · re-requested alice", action: "Triage new comments",
  });
  assert.deepEqual(addressStatusOf(done, answers, NOW, before),
    { glyph: "check", count: null, color: "dim", tip: "Addressed 3m ago", line: "Addressed 3m ago · pushed · 2 replies · re-requested alice", action: "Open" });
});

test("a failed run names the step that failed", () => {
  assert.deepEqual(addressStatusOf({ ...triageEntry, status: "failed", reason: "claude: not signed in\nmore" }, null, NOW),
    { glyph: "alert", count: "triage", color: "ansi1", tip: "Address review: triage failed · claude: not signed in", line: "Address review: triage failed · claude: not signed in", action: "Try again" });
  assert.deepEqual(addressStatusOf({ kind: "fix", status: "failed", reason: "", started: NOW, triage: triageEntry }, null, NOW),
    { glyph: "alert", count: "fixes", color: "ansi1", tip: "Address review: fixes failed · no reason given", line: "Address review: fixes failed · no reason given", action: "Open" });
  assert.equal(addressOpens({ kind: "fix", status: "failed" }), true);
  assert.equal(addressOpens({ kind: "triage", status: "failed" }), false);
  assert.equal(addressOpens({ kind: "triage", status: "ready" }), true);
  assert.equal(addressOpens(null), false);
});

test("⇧F shows on my pull request with something to address, never on someone else's", () => {
  const item = (fields) => ({ mine: true, reasons: [], heard: null, ...fields });
  assert.equal(canAddress(item({ reasons: ["unanswered-comments"] }), null), true);
  assert.equal(canAddress(item({ reasons: ["changes-requested"] }), null), true);
  assert.equal(canAddress(item({ heard: "2026-12-01T09:00:00Z" }), null), true);
  assert.equal(canAddress(item({}), { kind: "triage", status: "ready" }), true);
  assert.equal(canAddress(item({ reasons: ["ci-failed"] }), null), false);
  assert.equal(canAddress(item({ mine: false, reasons: ["unanswered-comments"] }), null), false);
});
