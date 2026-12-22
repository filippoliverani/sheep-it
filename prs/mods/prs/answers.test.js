import test from "node:test";
import assert from "node:assert/strict";
import { triageOf, DEMO_COMMENTS, DEMO_TRIAGE } from "./address.js";
import { prefillOf, decisionsOf, chose, canChoose, canRerun, outlineOf, tallyOf, stageOf, discardableOf, stepsOf, startOf, plansOf, conversationOf, submitOf, answersFor } from "./answers.js";

// The demo triage: c1 and c2 confirmed with a plan, c3 refuted, c4 unproven with a plan (a review body), c5 a bot notice.
const TRIAGE = triageOf({ code: "0", stdout: JSON.stringify(DEMO_TRIAGE), stderr: "", out: null }, DEMO_COMMENTS).triage;
const fresh = { run: "t3", items: {}, rerequest: true, opened: 0, submitted: null };
const byId = (decisions) => Object.fromEntries(decisions.map((d) => [d.id, d]));

test("a confirmed comment with a plan starts as Fix, a refuted one as Reply only, a notice with no reply as Skip", () => {
  assert.deepEqual(Object.values(byId(decisionsOf(TRIAGE, fresh))).map((d) => [d.id, d.choice]), [["c3", "reply"], ["c2", "fix"], ["c4", "fix"], ["c1", "fix"], ["c5", "skip"]]);
  assert.deepEqual(prefillOf({ verdict: "confirmed", reply: "Yes.", plan: "" }), { choice: "reply", reply: "Yes.", plan: "" });
  assert.deepEqual(prefillOf({ verdict: "unproven", reply: "", plan: "Do it." }), { choice: "fix", reply: "", plan: "Do it." });
  assert.deepEqual(prefillOf({ verdict: "none", reply: "Thanks!", plan: "" }), { choice: "reply", reply: "Thanks!", plan: "" });
});

test("an edited reply is kept and marks the comment touched", () => {
  const entry = chose(fresh, "c1", { reply: "Fixed, thanks." });
  assert.deepEqual(entry.items, { c1: { reply: "Fixed, thanks.", touched: true } });
  const c1 = byId(decisionsOf(TRIAGE, entry)).c1;
  assert.deepEqual([c1.choice, c1.reply, c1.touched, c1.proposed.reply], ["fix", "Fixed, thanks.", true, "Right, pending refunds were counted. It sums only completed ones now."]);
});

test("using the proposal forgets my edit, and keeping mine only clears the carried mark", () => {
  const carried = { ...fresh, items: { c1: { reply: "Mine.", touched: true, aside: true }, c2: { choice: "skip", touched: true } } };
  assert.deepEqual(chose(carried, "c1", { keep: true }).items, { c1: { reply: "Mine.", touched: true }, c2: { choice: "skip", touched: true } });
  assert.deepEqual(chose(carried, "c1", { use: "proposed" }).items, { c2: { choice: "skip", touched: true } });
  assert.deepEqual(chose(carried, "c1", { choice: "reply" }).items.c1, { reply: "Mine.", touched: true, choice: "reply" });
});

test("once fixes started a comment cannot enter or leave Fix, and Reply only and Skip still swap", () => {
  const d = byId(decisionsOf(TRIAGE, fresh));
  assert.equal(canChoose(d.c1, "skip", false), true);
  assert.equal(canChoose(d.c1, "skip", true), false);
  assert.equal(canChoose(d.c3, "fix", true), false);
  assert.equal(canChoose(d.c3, "skip", true), true);
  assert.equal(canChoose(d.c5, "reply", true), true);
});

test("the outline lists threads, then review bodies, then the conversation, and leaves empty groups out", () => {
  const rows = outlineOf(decisionsOf(TRIAGE, fresh), null).rows;
  assert.deepEqual(rows.map((r) => (r.kind === "comment" ? r.id : r.kind === "head" ? `${r.title} ${r.count}` : r.kind)), ["overview", "Threads 3", "c3", "c2", "c1", "Reviews 1", "c4", "Conversation 1", "c5"]);
  const threadsOnly = decisionsOf({ ...TRIAGE, items: TRIAGE.items.filter((i) => i.comment.kind === "thread") }, fresh);
  assert.deepEqual(outlineOf(threadsOnly, null).rows.filter((r) => r.kind === "head").map((r) => r.title), ["Threads"]);
});

const triageIndex = (status) => ({ kind: "triage", run: "t3", head: "c3", status });
const fixIndex = (status) => ({ kind: "fix", run: "f3", head: "c3", status, fixed: "d4", triage: triageIndex("ready") });

test("the stage follows the run and Submit", () => {
  assert.equal(stageOf(triageIndex("running"), null), "triaging");
  assert.equal(stageOf(triageIndex("failed"), null), "triage-failed");
  assert.equal(stageOf(triageIndex("ready"), fresh), "deciding");
  assert.equal(stageOf(fixIndex("running"), fresh), "fixing");
  assert.equal(stageOf(fixIndex("failed"), fresh), "fix-failed");
  assert.equal(stageOf(fixIndex("ready"), fresh), "checking");
  assert.equal(stageOf(fixIndex("ready"), { ...fresh, submitted: { replies: [], comment: true, requested: null, at: 5 } }), "submitted");
  assert.equal(stageOf(triageIndex("ready"), { ...fresh, submitted: { replies: ["c3"], comment: false, requested: null, at: 5 } }), "submitted");
  assert.equal(stageOf(triageIndex("ready"), { ...fresh, run: "t2", submitted: { replies: [], comment: true, requested: null, at: 5 } }), "deciding");
});

test("the fixes can be thrown away after the fix run, until Submit has pushed them", () => {
  assert.equal(discardableOf(fixIndex("ready"), fresh), true);
  assert.equal(discardableOf(fixIndex("failed"), fresh), true);
  assert.equal(discardableOf(fixIndex("running"), fresh), false);
  assert.equal(discardableOf(triageIndex("ready"), fresh), false);
  assert.equal(discardableOf({ ...fixIndex("ready"), triage: null }, fresh), false);
  const pushedThenFailed = { ...fresh, submitted: { replies: [], comment: false, requested: null, pushed: "d4", failed: { step: "reply", reason: "gh: 502" } } };
  assert.equal(stageOf(fixIndex("ready"), pushedThenFailed), "checking");
  assert.equal(discardableOf(fixIndex("ready"), pushedThenFailed), false);
});

test("a row is flagged with the one thing that needs a look, a missing plan first", () => {
  let entry = chose(fresh, "c2", { plan: "" });
  entry = chose(entry, "c2", { reply: "" });
  entry = chose(entry, "c3", { reply: "" });
  entry = { ...entry, items: { ...entry.items, c1: { reply: "Mine.", touched: true, aside: true } } };
  const flags = Object.fromEntries(outlineOf(decisionsOf(TRIAGE, entry), null).rows.filter((r) => r.kind === "comment").map((r) => [r.id, r.flag]));
  assert.deepEqual(flags, { c3: "no reply", c2: "no plan", c1: "carried", c4: "unproven", c5: null });
  assert.deepEqual(tallyOf(decisionsOf(TRIAGE, entry), null), { fix: 3, reply: 1, skip: 1, aside: 1, noPlan: 1, noReply: 2, notFixed: 0 });
});

const REPORT = { summary: "", tests: { command: "bin/rspec", passed: true, output: "ok" }, items: [
  { id: "c1", status: "fixed", summary: "", files: [] }, { id: "c2", status: "fixed", summary: "", files: [] }, { id: "c4", status: "not-fixed", summary: "", files: [] }] };

test("after the fixes a Fix row is marked fixed or not fixed", () => {
  const rows = outlineOf(decisionsOf(TRIAGE, fresh), REPORT).rows.filter((r) => r.kind === "comment");
  assert.deepEqual(rows.map((r) => [r.id, r.mark, r.flag]), [["c3", "reply", null], ["c2", "fixed", null], ["c1", "fixed", null], ["c4", "not-fixed", "not fixed"], ["c5", "skip", null]]);
  assert.equal(tallyOf(decisionsOf(TRIAGE, fresh), REPORT).notFixed, 1);
});

test("the steps leave Fix out when nothing is set to Fix and mark a failed fix run", () => {
  const some = { fix: 2 };
  const none = { fix: 0 };
  assert.deepEqual(stepsOf("deciding", none), [{ name: "Triage", state: "done" }, { name: "Decide", state: "now" }, { name: "Submit", state: "later" }]);
  assert.deepEqual(stepsOf("deciding", some), [{ name: "Triage", state: "done" }, { name: "Decide", state: "now" }, { name: "Fix", state: "later" }, { name: "Submit", state: "later" }]);
  assert.deepEqual(stepsOf("fix-failed", some), [{ name: "Triage", state: "done" }, { name: "Decide", state: "done" }, { name: "Fix", state: "failed" }, { name: "Submit", state: "later" }]);
  assert.deepEqual(stepsOf("submitted", none), [{ name: "Triage", state: "done" }, { name: "Decide", state: "done" }, { name: "Submit", state: "done" }]);
  assert.deepEqual(stepsOf("triaging", none), [{ name: "Triage", state: "now" }, { name: "Decide", state: "later" }, { name: "Fix", state: "later" }, { name: "Submit", state: "later" }]);
});

test("the dialog opens on the first flagged comment while deciding and on Overview while checking", () => {
  const rows = outlineOf(decisionsOf(TRIAGE, fresh), null).rows;
  assert.equal(startOf(rows, "deciding"), "c4");
  assert.equal(startOf(outlineOf(decisionsOf({ ...TRIAGE, items: TRIAGE.items.filter((i) => i.verdict !== "unproven") }, fresh), null).rows, "deciding"), "c3");
  assert.equal(startOf(rows, "checking"), "overview");
  assert.equal(startOf(rows, "fixing"), "pinned");
  assert.equal(startOf(rows, "submitted"), "pinned");
});

test("only comments set to Fix reach the fix run, and a Fix without a plan stops it", () => {
  const got = plansOf(decisionsOf(TRIAGE, chose(fresh, "c4", { choice: "skip" })));
  assert.deepEqual(got.plans.map((p) => p.id), ["c2", "c1"]);
  assert.deepEqual(got.plans[0], { id: "c2", kind: "thread", author: "bob", path: "app/models/cart.rb", line: 15, text: "What happens on an empty cart?",
    thread: [{ author: "bob", bot: false, at: "2026-12-01T10:00:00Z", body: "What happens on an empty cart?" }], plan: "In `Cart#total`, use `items.sum(&:price).round(2)`.\n\nTest first: `Cart.new.total` is 0." });
  assert.deepEqual(plansOf(decisionsOf(TRIAGE, chose(fresh, "c2", { plan: " " }))), { error: "Write a fix plan for “An empty cart raises on total” (p) before running fixes" });
  let none = fresh;
  for (const id of ["c1", "c2", "c4"]) none = chose(none, id, { choice: "reply" });
  assert.deepEqual(plansOf(decisionsOf(TRIAGE, none)), { error: "Nothing is set to Fix" });
});

test("the conversation comment quotes each answered review body and comment and leaves skipped ones out", () => {
  assert.equal(conversationOf(decisionsOf(TRIAGE, fresh)),
    "> The settled rule reads much better. Before this goes in I'd like the refund limit to stop being a bare 100: finance changes it every year and nobody will find it here.\n\n"
    + "Agreed, the limit is a named constant now, next to the other finance settings.");
  const both = chose(chose(fresh, "c5", { choice: "reply" }), "c5", { reply: "Thanks." });
  assert.equal(conversationOf(decisionsOf(TRIAGE, both)).split("\n\n").length, 4);
  assert.equal(conversationOf(decisionsOf(TRIAGE, chose(fresh, "c4", { choice: "skip" }))), null);
});

const UPSTREAM = { remote: "origin", pushRemote: null };
const PR = { branch: "me/demo-3", fork: false };
const REVIEWERS = [{ author: { login: "alice", __typename: "User" }, state: "CHANGES_REQUESTED", submittedAt: "2026-12-01T10:30:00Z" },
  { author: { login: "review-bot", __typename: "Bot" }, state: "COMMENTED", submittedAt: "2026-12-01T09:00:00Z" }];
const args = (over = {}) => ({ decisions: decisionsOf(TRIAGE, fresh), entry: fresh, index: fixIndex("ready"), report: REPORT, state: { head: "d4", dirty: false }, upstream: UPSTREAM, pr: PR, reviewers: REVIEWERS, me: "me", ...over });

test("skipped comments post nothing, replies go to their threads, review bodies are answered in one comment", () => {
  assert.deepEqual(submitOf(args()), {
    push: { args: ["push", "--force-with-lease=refs/heads/me/demo-3:c3", "origin", "HEAD:refs/heads/me/demo-3"], to: "origin/me/demo-3" },
    replies: [
      { id: "c3", thread: "c3", body: "Not an N+1: `CartsController#index` preloads `items` (`carts_controller.rb:12`)." },
      { id: "c2", thread: "c2", body: "It raised. `total` is 0 for an empty cart now." },
      { id: "c1", thread: "c1", body: "Right, pending refunds were counted. It sums only completed ones now." },
    ],
    comment: "> The settled rule reads much better. Before this goes in I'd like the refund limit to stop being a bare 100: finance changes it every year and nobody will find it here.\n\nAgreed, the limit is a named constant now, next to the other finance settings.",
    request: ["alice"], bots: ["review-bot"], warn: null, label: "Push and post",
  });
});

test("a failed fix run, failing tests or a dirty worktree push and post nothing", () => {
  assert.deepEqual(submitOf(args({ index: fixIndex("failed") })), { error: "The fix run failed: nothing can be pushed" });
  assert.deepEqual(submitOf(args({ report: { ...REPORT, tests: { ...REPORT.tests, passed: false } } })), { error: "Tests failed: t resumes the session to fix them, or ⇧D throws the fixes away" });
  assert.equal(submitOf(args({ report: { ...REPORT, tests: { ...REPORT.tests, passed: false } }, state: { head: "e5", dirty: false } })).warn, "Tests not run since HEAD moved from d4 to e5");
  assert.deepEqual(submitOf(args({ state: { head: "d4", dirty: true } })), { error: "The worktree has uncommitted changes: commit them in the session (t) first" });
  assert.deepEqual(submitOf(args({ state: { head: "c3", dirty: false } })), { error: "Nothing was committed for the comments set to Fix" });
  assert.deepEqual(submitOf(args({ upstream: { ...UPSTREAM, remote: null } })), { error: "The worktree's branch has no remote: push it once from a terminal" });
});

test("a retry skips what already landed", () => {
  const entry = { ...fresh, submitted: { pushed: "d4", replies: ["c3"], comment: false, requested: null, failed: { step: "reply", reason: "gh: timeout" } } };
  const got = submitOf(args({ entry }));
  assert.equal(got.push, null);
  assert.deepEqual(got.replies.map((r) => r.id), ["c2", "c1"]);
  assert.equal(typeof got.comment, "string");
  assert.deepEqual(got.request, ["alice"]);
  assert.equal(got.label, "Retry the rest");
  const done = { ...fresh, submitted: { pushed: "d4", replies: ["c3", "c2", "c1"], comment: true, requested: ["alice"] } };
  assert.deepEqual(submitOf(args({ entry: done })), { error: "Nothing to push or post" });
});

test("with re-request off nobody is asked", () => {
  const got = submitOf(args({ entry: { ...fresh, rerequest: false } }));
  assert.deepEqual([got.request, got.bots], [[], ["review-bot"]]);
});

test("a reply-only round pushes nothing", () => {
  let entry = fresh;
  for (const id of ["c1", "c2", "c4"]) entry = chose(entry, id, { choice: "reply" });
  const got = submitOf(args({ decisions: decisionsOf(TRIAGE, entry), entry, index: triageIndex("ready"), report: null, state: { head: "c3", dirty: false } }));
  assert.equal(got.push, null);
  assert.equal(got.replies.length, 3);
  assert.equal(got.warn, null);
  assert.equal(got.label, "Post 3 replies and 1 comment");
});

test("a re-triage carries touched decisions aside, drops untouched ones and comments no longer open", () => {
  const old = { run: "t2", items: { c1: { reply: "Mine.", touched: true }, c9: { choice: "skip", touched: true }, c2: { choice: "fix" } }, rerequest: false, opened: 7, submitted: null };
  assert.deepEqual(answersFor(old, "t3", TRIAGE), { run: "t3", items: { c1: { reply: "Mine.", touched: true, aside: true } }, rerequest: false, opened: 7, submitted: null });
  assert.equal(answersFor(old, "t2", TRIAGE), old);
  assert.deepEqual(answersFor(null, "t3", TRIAGE), fresh);
});

test("a re-run of the triage is offered while deciding and once submitted", () => {
  assert.equal(canRerun("deciding"), true);
  assert.equal(canRerun("submitted"), true);
  assert.equal(canRerun("checking"), false);
  assert.equal(canRerun("fixing"), false);
  assert.equal(canRerun("triaging"), false);
});
