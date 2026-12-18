import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { classify, heardOf, alertsOf, unreadOf, matching, tokenOf, urlFor, stamped, changedSince, whatChanged, nextChanged, pillSays, archivedNow, apart, toggled, diffOf, showing, itemAt } from "./needs.js";

function pr(fields) {
  return {
    author: "alice", mine: false, draft: false, head: "c2",
    review: "REVIEW_REQUIRED", ci: "SUCCESS", mergeable: "MERGEABLE", mergeState: "BLOCKED",
    requested: [], teamRequested: false, myReview: null, threads: [], comments: [], reviews: [],
    ...fields,
  };
}

test("a team-only request is not a review I owe", () => {
  assert.equal(classify(pr({ teamRequested: true }), "me"), null);
  assert.deepEqual(classify(pr({ requested: ["me"], teamRequested: true }), "me"), { group: "needs", reasons: ["review-requested"] });
});

test("a head other than the commit I reviewed is a review I owe again, even one committed before my review", () => {
  const reviewed = { state: "APPROVED", at: "2026-12-01T12:00:00Z", commit: "c1" };
  assert.deepEqual(classify(pr({ head: "c2", myReview: reviewed }), "me"), { group: "needs", reasons: ["re-review"] });
  assert.equal(classify(pr({ head: "c1", myReview: reviewed }), "me"), null);
});

test("an author reply after my review is a review I owe again", () => {
  const reviewed = { state: "CHANGES_REQUESTED", at: "2026-12-01T12:00:00Z", commit: "c2" };
  const replied = { author: "alice", at: "2026-12-01T14:00:00Z" };
  assert.deepEqual(classify(pr({ myReview: reviewed, threads: [{ resolved: false, outdated: false, last: replied }] }), "me"), { group: "needs", reasons: ["re-review"] });
  assert.deepEqual(classify(pr({ myReview: reviewed, comments: [replied] }), "me"), { group: "needs", reasons: ["re-review"] });
  assert.equal(classify(pr({ myReview: reviewed, comments: [{ author: "bob", at: "2026-12-01T14:00:00Z" }] }), "me"), null);
});

test("my PR with an unresolved thread I have not answered is blocked on me, an outdated or resolved one is not", () => {
  const asked = { author: "bob", at: "2026-12-01T14:00:00Z" };
  const mine = { author: "me", mine: true, review: "REVIEW_REQUIRED", mergeState: "BLOCKED" };
  assert.deepEqual(classify(pr({ ...mine, threads: [{ resolved: false, outdated: false, last: asked }] }), "me"), { group: "needs", reasons: ["unanswered-comments"] });
  assert.deepEqual(classify(pr({ ...mine, threads: [{ resolved: true, outdated: false, last: asked }] }), "me"), { group: "waiting", reasons: ["review-pending"] });
  assert.deepEqual(classify(pr({ ...mine, threads: [{ resolved: false, outdated: true, last: asked }] }), "me"), { group: "waiting", reasons: ["review-pending"] });
  assert.deepEqual(classify(pr({ ...mine, threads: [{ resolved: false, outdated: false, last: { author: "me", at: "2026-12-01T15:00:00Z" } }] }), "me"), { group: "waiting", reasons: ["review-pending"] });
});

test("my approved, green, clean PR is ready to merge; the same PR with mergeable UNKNOWN is waiting", () => {
  const approved = { author: "me", mine: true, review: "APPROVED", ci: "SUCCESS" };
  assert.deepEqual(classify(pr({ ...approved, mergeable: "MERGEABLE", mergeState: "CLEAN" }), "me"), { group: "needs", reasons: ["ready"] });
  assert.deepEqual(classify(pr({ ...approved, mergeable: "UNKNOWN", mergeState: "UNKNOWN" }), "me"), { group: "waiting", reasons: ["review-pending"] });
});

test("my approved, clean PR in a repo without CI is ready to merge", () => {
  assert.deepEqual(classify(pr({ author: "me", mine: true, review: "APPROVED", ci: null, mergeState: "CLEAN" }), "me"), { group: "needs", reasons: ["ready"] });
});

test("my draft PR waits on others tagged draft", () => {
  assert.deepEqual(classify(pr({ author: "me", mine: true, draft: true, review: null, ci: "SUCCESS", mergeState: "DRAFT" }), "me"), { group: "waiting", reasons: ["draft"] });
});

test("a mention I answered later is not a mention", () => {
  const named = { author: "bob", at: "2026-12-01T14:00:00Z", body: "@Me can you check the migration?" };
  assert.deepEqual(classify(pr({ comments: [named] }), "me"), { group: "needs", reasons: ["mention"] });
  assert.equal(classify(pr({ comments: [named, { author: "me", at: "2026-12-01T15:00:00Z", body: "Done" }] }), "me"), null);
  assert.equal(classify(pr({ comments: [named], myReview: { state: "COMMENTED", at: "2026-12-01T15:00:00Z", commit: "c2" } }), "me"), null);
});

test("a mention in a review's body is a mention until I answer", () => {
  const named = { author: "bob", at: "2026-12-01T14:00:00Z", body: "Looks good, @Me can you check the migration?" };
  assert.deepEqual(classify(pr({ reviews: [named] }), "me"), { group: "needs", reasons: ["mention"] });
  assert.equal(classify(pr({ reviews: [named], comments: [{ author: "me", at: "2026-12-01T15:00:00Z", body: "Done" }] }), "me"), null);
  assert.equal(classify(pr({ reviews: [named], myReview: { state: "COMMENTED", at: "2026-12-01T15:00:00Z", commit: "c2" } }), "me"), null);
  assert.equal(classify(pr({ reviews: [{ ...named, author: "me" }] }), "me"), null);
});

test("a mention in a thread's last comment is a mention on any listed pull request", () => {
  const asked = { resolved: false, outdated: false, last: { author: "bob", at: "2026-12-01T14:00:00Z", body: "@me is this still needed?" } };
  assert.deepEqual(classify(pr({ threads: [asked] }), "me"), { group: "needs", reasons: ["mention"] });
  assert.deepEqual(classify(pr({ author: "me", mine: true, threads: [asked] }), "me").reasons, ["unanswered-comments", "mention"]);
  assert.equal(classify(pr({ threads: [asked], comments: [{ author: "me", at: "2026-12-01T15:00:00Z", body: "No" }] }), "me"), null);
});

test("a review's body by someone else is a new comment", () => {
  const named = { author: "bob", at: "2026-12-01T14:00:00Z", body: "Looks good." };
  assert.equal(heardOf(pr({ reviews: [named] }), "me"), "2026-12-01T14:00:00Z");
  assert.equal(heardOf(pr({ reviews: [{ ...named, author: "me" }] }), "me"), null);
  assert.equal(heardOf(pr({ reviews: [named], comments: [{ author: "carol", at: "2026-12-01T16:00:00Z" }] }), "me"), "2026-12-01T16:00:00Z");
});

test("the author's review body after my review does not ask for a re-review", () => {
  const reviewed = { state: "COMMENTED", at: "2026-12-01T10:00:00Z", commit: "c1" };
  assert.equal(classify(pr({ author: "bob", head: "c1", myReview: reviewed, reviews: [{ author: "bob", at: "2026-12-01T14:00:00Z", body: "Replied inline." }] }), "me"), null);
});

test("naming a longer login is not a mention of mine", () => {
  const said = (body) => pr({ comments: [{ author: "bob", at: "2026-12-01T14:00:00Z", body }] });
  assert.equal(classify(said("@anna can you check?"), "ann"), null);
  assert.equal(classify(said("@ann-b can you check?"), "ann"), null);
  assert.deepEqual(classify(said("thanks @Ann."), "ann"), { group: "needs", reasons: ["mention"] });
});

test("someone else's PR that asks nothing of me is not listed", () => {
  const busy = { review: "CHANGES_REQUESTED", ci: "FAILURE", mergeable: "CONFLICTING", requested: ["carol"],
    threads: [{ resolved: false, outdated: false, last: { author: "bob", at: "2026-12-01T14:00:00Z", body: "@carol why?" } }] };
  assert.equal(classify(pr(busy), "me"), null);
  assert.deepEqual(classify(pr({ ...busy, requested: ["carol", "me"] }), "me"), { group: "needs", reasons: ["review-requested"] });
});

test("what was heard is the latest comment by someone else, never mine", () => {
  const thread = (author, at) => ({ resolved: false, outdated: false, last: { author, at } });
  const talked = pr({
    comments: [{ author: "bob", at: "2026-12-01T10:00:00Z" }, { author: "me", at: "2026-12-01T16:00:00Z" }],
    threads: [thread("carol", "2026-12-01T12:00:00Z"), thread("me", "2026-12-01T17:00:00Z"), { resolved: false, outdated: false, last: null }],
  });
  assert.equal(heardOf(talked, "me"), "2026-12-01T12:00:00Z");
  assert.equal(heardOf(pr({ comments: [{ author: "me", at: "2026-12-01T16:00:00Z" }] }), "me"), null);
});

function item(fields) {
  return { url: "https://github.com/acme/shop/pull/7", head: "c1", mine: false, myReviewAt: null, group: "needs", reasons: [], ...fields };
}

const kinds = (result) => result.alerts.map((a) => a.kind);

test("a named review request alerts once, not on the next look", () => {
  const asked = [item({ reasons: ["review-requested"] })];
  const first = alertsOf([], asked);
  assert.deepEqual(kinds(first), ["request"]);
  assert.equal(first.alerts[0].item, asked[0]);
  assert.deepEqual(kinds(alertsOf(first.seen, asked)), []);
});

test("a re-request after my review alerts again", () => {
  const first = alertsOf([], [item({ reasons: ["review-requested"] })]);
  const again = alertsOf(first.seen, [item({ myReviewAt: "2026-12-01T12:00:00Z", reasons: ["review-requested"] })]);
  assert.deepEqual(kinds(again), ["request"]);
});

test("ready, then UNKNOWN, then ready on the same commit alerts once", () => {
  const ready = [item({ mine: true, reasons: ["ready"] })];
  const first = alertsOf([], ready);
  assert.deepEqual(kinds(first), ["ready"]);
  const unknown = alertsOf(first.seen, [item({ mine: true, group: "waiting", reasons: ["review-pending"] })]);
  assert.deepEqual(kinds(unknown), []);
  assert.deepEqual(kinds(alertsOf(unknown.seen, ready)), []);
});

test("CI failing again after a new push alerts again", () => {
  const first = alertsOf([], [item({ mine: true, head: "c1", reasons: ["ci-failed"] })]);
  assert.deepEqual(kinds(first), ["ci"]);
  assert.deepEqual(kinds(alertsOf(first.seen, [item({ mine: true, head: "c2", reasons: ["ci-failed"] })])), ["ci"]);
});

test("a mention or a new comment produces no alert", () => {
  const named = [item({ reasons: ["mention"] }), item({ url: "https://github.com/acme/shop/pull/8", mine: true, reasons: ["unanswered-comments"] })];
  assert.deepEqual(alertsOf([], named).alerts, []);
});

test("the first look alerts on nothing", () => {
  const listed = [item({ reasons: ["review-requested"] }), item({ url: "https://github.com/acme/shop/pull/8", mine: true, reasons: ["ci-failed"] })];
  const first = alertsOf(null, listed);
  assert.deepEqual(first.alerts, []);
  assert.deepEqual(kinds(alertsOf(first.seen, listed)), []);
});

test("an alert stays unread until its pull request stops asking", () => {
  const asked = [item({ reasons: ["review-requested"] })];
  const unread = unreadOf({ at: 100, unread: [] }, 0, asked, alertsOf([], asked).alerts);
  assert.deepEqual(unread, ["request:https://github.com/acme/shop/pull/7:first"]);
  assert.deepEqual(unreadOf({ at: 200, unread }, 0, asked, []), unread);
  assert.deepEqual(unreadOf({ at: 200, unread }, 0, [item({ myReviewAt: "2026-12-01T12:00:00Z", reasons: ["re-review"] })], []), []);
});

test("opening the dialog after the last look leaves only this look's alerts unread", () => {
  const failed = item({ url: "https://github.com/acme/shop/pull/8", mine: true, reasons: ["ci-failed"] });
  const listed = [item({ reasons: ["review-requested"] }), failed];
  const prev = { at: 100, unread: ["request:https://github.com/acme/shop/pull/7:first"] };
  const alerts = [{ key: "ci:https://github.com/acme/shop/pull/8:c1", kind: "ci", item: failed }];
  assert.deepEqual(unreadOf(prev, 150, listed, alerts), ["ci:https://github.com/acme/shop/pull/8:c1"]);
  assert.deepEqual(unreadOf(prev, 50, listed, alerts), ["request:https://github.com/acme/shop/pull/7:first", "ci:https://github.com/acme/shop/pull/8:c1"]);
});

const ITEMS = [
  { title: "Fix the cart", repo: "acme/shop", number: 7, author: "alice", branch: "alice/fix-cart", project: "Product", reasons: ["ci-failed"] },
  { title: "Write the docs", repo: "acme/notes", number: 12, author: "bob", branch: "bob/docs", project: "Internal", reasons: ["review-requested"] },
];
const numbers = (list) => list.map((i) => i.number);

test("an empty filter keeps every item", () => {
  assert.equal(matching(ITEMS, "  "), ITEMS);
});

test("a filter finds an item by title, repo, number, author, branch, project or reason, ignoring case", () => {
  assert.deepEqual(numbers(matching(ITEMS, "CART")), [7]);
  assert.deepEqual(numbers(matching(ITEMS, "acme/notes")), [12]);
  assert.deepEqual(numbers(matching(ITEMS, "#12")), [12]);
  assert.deepEqual(numbers(matching(ITEMS, "Alice")), [7]);
  assert.deepEqual(numbers(matching(ITEMS, "bob/docs")), [12]);
  assert.deepEqual(numbers(matching(ITEMS, "internal")), [12]);
  assert.deepEqual(numbers(matching(ITEMS, "review-requested")), [12]);
});

test("a reason is found by the words its tag shows", () => {
  const labelOf = (r) => ({ "ci-failed": "CI failed" })[r] ?? r;
  assert.deepEqual(numbers(matching(ITEMS, "ci failed", labelOf)), [7]);
});

test("an item without an author or a branch still filters", () => {
  const bare = { title: "Bare", repo: "acme/shop", number: 3, author: null, branch: undefined, reasons: [] };
  assert.deepEqual(numbers(matching([bare, ...ITEMS], "bare")), [3]);
});

test("a toast's token finds its pull request among the listed ones, and nothing once it left the list", () => {
  const listed = [{ url: "https://github.com/acme/shop/pull/7" }, { url: "https://github.com/acme/shop/pull/8" }];
  assert.equal(urlFor(tokenOf("https://github.com/acme/shop/pull/8"), listed), "https://github.com/acme/shop/pull/8");
  assert.equal(urlFor(tokenOf("https://github.com/acme/shop/pull/9"), listed), null);
});

test("a token holds only letters and digits", () => {
  assert.match(tokenOf("https://github.com/acme/shop/pull/7"), /^[a-z0-9]+$/);
});

const looked = (fields) => item({ group: "waiting", reasons: ["review-pending"], review: "REVIEW_REQUIRED", ...fields });

test("the first look marks nothing", () => {
  assert.equal(stamped(null, [looked()], 100)[0].changed, undefined);
});

test("a row that asks something else than at the look before is stamped with what it asked", () => {
  const [now] = stamped([looked()], [looked({ group: "needs", reasons: ["ready"] })], 200);
  assert.deepEqual(now.changed, { at: 200, was: ["review-pending"], pushed: false });
});

test("a row that did not change keeps its older stamp", () => {
  const first = stamped([looked()], [looked({ review: "APPROVED" })], 200);
  const [again] = stamped(first, [looked({ review: "APPROVED" })], 300);
  assert.equal(again.changed.at, 200);
});

test("a pull request new to the list is stamped as new, a new head as pushed", () => {
  const [kept, added] = stamped([looked()], [looked({ head: "c2" }), looked({ url: "https://github.com/acme/shop/pull/8" })], 200);
  assert.deepEqual(kept.changed, { at: 200, was: ["review-pending"], pushed: true });
  assert.deepEqual(added.changed, { at: 200, was: null, pushed: false });
});

test("a comment by someone else stamps the row", () => {
  const [now] = stamped([looked({ heard: "2026-12-01T10:00:00Z" })], [looked({ heard: "2026-12-01T12:00:00Z" })], 200);
  assert.deepEqual(now.changed, { at: 200, was: ["review-pending"], pushed: false, heard: true });
  assert.equal(whatChanged(now), "Since you last looked: new comments");
});

test("a draft turned ready stamps the row", () => {
  const [now] = stamped([looked({ draft: true })], [looked({ draft: false })], 200);
  assert.deepEqual(now.changed, { at: 200, was: ["review-pending"], pushed: false, draft: true });
  assert.equal(whatChanged(now), "Since you last looked: no longer a draft");
});

test("a row from before comments were heard is not stamped for them", () => {
  const [now] = stamped([looked()], [looked({ heard: "2026-12-01T12:00:00Z" })], 200);
  assert.equal(now.changed, undefined);
});

test("the row I acted on myself is not stamped", () => {
  const url = "https://github.com/acme/shop/pull/7";
  assert.equal(stamped([looked()], [looked({ review: "APPROVED" })], 200, url)[0].changed, undefined);
});

test("a row stamped after the dialog was last opened is changed, one stamped before is not", () => {
  const marked = looked({ changed: { at: 200, was: null, pushed: false } });
  assert.equal(changedSince(marked, 150), true);
  assert.equal(changedSince(marked, 200), false);
  assert.equal(changedSince(looked(), 0), false);
});

test("what changed reads as new, as new commits, and as what it was, in the words its tag shows", () => {
  const labelOf = (r) => ({ "ci-pending": "CI pending", ready: "ready" })[r] ?? r;
  assert.equal(whatChanged(looked({ changed: { at: 1, was: null, pushed: false } }), labelOf), "New since you last looked");
  assert.equal(whatChanged(looked({ reasons: ["ready"], changed: { at: 1, was: ["ci-pending"], pushed: true } }), labelOf),
    "Since you last looked: new commits · was CI pending");
  assert.equal(whatChanged(looked({ changed: { at: 1, was: ["review-pending"], pushed: false } }), labelOf), "Since you last looked: review changed");
});

test("next changed wraps past the end and is nothing when no row changed", () => {
  const at = (n, changed) => looked({ url: `https://github.com/acme/shop/pull/${n}`, changed });
  const stamp = { at: 200, was: null, pushed: false };
  const items = [at(1, stamp), at(2), at(3, stamp)];
  assert.equal(nextChanged(items, "https://github.com/acme/shop/pull/1", 100), "https://github.com/acme/shop/pull/3");
  assert.equal(nextChanged(items, "https://github.com/acme/shop/pull/3", 100), "https://github.com/acme/shop/pull/1");
  assert.equal(nextChanged(items, "https://github.com/acme/shop/pull/1", 300), null);
});

test("the pill's tooltip says the counts, what changed and what failed, and leaves out what is zero", () => {
  assert.equal(pillSays(3, 2, 0), "3 need me · 2 waiting · click to open");
  assert.equal(pillSays(3, 2, 2, ["GitHub: not signed in."]), "3 need me · 2 waiting · 2 changed since you last looked · GitHub: not signed in. · click to open");
  assert.equal(pillSays(1, 0, 0, [], 3), "1 need me · 0 waiting · 3 archived · click to open");
});

test("an archived pull request is apart from the list until a look stamps it after it was archived", () => {
  const at = (n, changed) => looked({ url: `https://github.com/acme/shop/pull/${n}`, changed });
  const listed = at(1, { at: 100, was: null, pushed: false });
  const before = at(2, { at: 100, was: null, pushed: false });
  const after = at(3, { at: 300, was: ["mention"], pushed: false, heard: true });
  const unstamped = at(4);
  const archived = { "https://github.com/acme/shop/pull/2": 200, "https://github.com/acme/shop/pull/3": 200, "https://github.com/acme/shop/pull/4": 200 };
  const { open, archived: put } = apart([listed, before, after, unstamped], archived);
  assert.deepEqual(open.map((i) => i.url), ["https://github.com/acme/shop/pull/1", "https://github.com/acme/shop/pull/3"]);
  assert.deepEqual(put.map((i) => i.url), ["https://github.com/acme/shop/pull/2", "https://github.com/acme/shop/pull/4"]);
  assert.equal(archivedNow(listed, undefined), false);
});

test("archiving a row adds it, archiving it again lists it", () => {
  const listed = [looked({ url: "https://github.com/acme/shop/pull/1" }), looked({ url: "https://github.com/acme/shop/pull/2" })];
  const once = toggled(undefined, listed, "https://github.com/acme/shop/pull/1", 500);
  assert.deepEqual(once, { "https://github.com/acme/shop/pull/1": 500 });
  const twice = toggled(once, listed, "https://github.com/acme/shop/pull/2", 600);
  assert.deepEqual(twice, { "https://github.com/acme/shop/pull/1": 500, "https://github.com/acme/shop/pull/2": 600 });
  assert.deepEqual(toggled(twice, listed, "https://github.com/acme/shop/pull/1", 700), { "https://github.com/acme/shop/pull/2": 600 });
  assert.deepEqual(once, { "https://github.com/acme/shop/pull/1": 500 });
});

test("archiving forgets pull requests that left the list or changed since", () => {
  const kept = looked({ url: "https://github.com/acme/shop/pull/1", changed: { at: 100, was: null, pushed: false } });
  const changed = looked({ url: "https://github.com/acme/shop/pull/2", changed: { at: 300, was: ["mention"], pushed: true } });
  const fresh = looked({ url: "https://github.com/acme/shop/pull/4" });
  const archived = { "https://github.com/acme/shop/pull/1": 200, "https://github.com/acme/shop/pull/2": 200, "https://github.com/acme/shop/pull/3": 200 };
  assert.deepEqual(toggled(archived, [kept, changed, fresh], "https://github.com/acme/shop/pull/4", 400),
    { "https://github.com/acme/shop/pull/1": 200, "https://github.com/acme/shop/pull/4": 400 });
});

test("a re-review asked by a comment alone, a pull request I never reviewed and my own read the whole diff", () => {
  const whole = { since: false, source: ["gh", "pr", "diff", "https://github.com/acme/shop/pull/7"] };
  assert.deepEqual(diffOf(item({ head: "c1", reviewed: "c1", reasons: ["re-review"] })), whole);
  assert.deepEqual(diffOf(item({ head: "c2", reviewed: null, reasons: ["review-requested"] })), whole);
  assert.deepEqual(diffOf(item({ head: "c2", mine: true, reasons: ["ci-failed"] })), whole);
});

test("the diff is read with gh pr diff, and from the compare of the two commits after a push since my review", () => {
  const pushed = item({ repo: "acme/shop", head: "c2", reviewed: "c1", reasons: ["re-review"] });
  assert.deepEqual(diffOf(pushed), { since: true, source: ["gh", "api", "-H", "Accept: application/vnd.github.diff", "repos/acme/shop/compare/c1...c2"] });
  const asked = item({ repo: "acme/shop", head: "c2", reviewed: null, reasons: ["review-requested"] });
  assert.deepEqual(diffOf(asked).source, ["gh", "pr", "diff", "https://github.com/acme/shop/pull/7"]);
});

test("the viewer is given what the source printed", () => {
  const [cmd, ...args] = showing(["printf", "a 'quoted' $HOME line\\n"], ["cat"]);
  const r = spawnSync(cmd, args, { input: "", encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "a 'quoted' $HOME line\n");
});

test("a source that fails never starts the viewer", () => {
  const [cmd, ...args] = showing(["sh", "-c", "exit 3"], ["sh", "-c", "echo VIEWER"]);
  const r = spawnSync(cmd, args, { input: "", encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.equal(r.stdout.includes("VIEWER"), false);
});

test("the pull request of a folder is the listed one whose worktree holds it", () => {
  const seven = item({ url: "https://github.com/acme/shop/pull/7" });
  const eight = item({ url: "https://github.com/acme/shop/pull/8" });
  const paths = { [seven.url]: "/code/shop.fix", [eight.url]: "/code/shop.fixes" };
  assert.equal(itemAt([seven, eight], paths, "/code/shop.fix"), seven);
  assert.equal(itemAt([seven, eight], paths, "/code/shop.fixes/app/models"), eight);
});

test("a folder in no listed pull request's worktree, or no folder, has none", () => {
  const seven = item({ url: "https://github.com/acme/shop/pull/7" });
  assert.equal(itemAt([seven], { [seven.url]: "/code/shop.fix" }, "/code/shop"), null);
  assert.equal(itemAt([seven], {}, "/code/shop.fix"), null);
  assert.equal(itemAt([seven], { [seven.url]: "/code/shop.fix" }, null), null);
});
