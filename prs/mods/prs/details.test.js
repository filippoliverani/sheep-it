import test from "node:test";
import assert from "node:assert/strict";
import { afterRefresh, checksShown, stampOf, carried, due, newestFirst, commentsHeading, commentIds, deploymentOf, web, conversation, saidOf, folds, foldLabel, toggledAll, readable, visible, quoteOf, spotAt, spotsCount, quoteReplyOf, answered } from "./details.js";

test("a forced refresh drops a failed and a fetched detail, and keeps one still loading", () => {
  const details = {
    "https://github.com/o/r/pull/1": { error: "gh: rate limited" },
    "https://github.com/o/r/pull/2": { body: "", threads: [] },
    "https://github.com/o/r/pull/3": { loading: true },
  };
  assert.deepEqual(afterRefresh(details), { "https://github.com/o/r/pull/3": { loading: true } });
});

const check = (name, state) => ({ name, state });

test("passed and running checks are counted, only a failed one is named", () => {
  const checks = [check("rspec", "FAILURE"), check("lint", "SUCCESS"), check("build", "SUCCESS"), check("deploy", "PENDING"), check("scan", "FAILURE")];
  assert.deepEqual(checksShown(checks), [
    { state: "FAILURE", label: "rspec", key: "rspec" }, { state: "FAILURE", label: "scan", key: "scan" },
    { state: "PENDING", label: "1 running" }, { state: "SUCCESS", label: "2 passed" },
  ]);
});

test("two failed checks of one name are told apart by their Actions job, a check with no job by its name", () => {
  const checks = [{ name: "test", state: "FAILURE", job: 1 }, { name: "test", state: "FAILURE", job: 2 }, { name: "ci/build", state: "FAILURE", job: null }];
  assert.deepEqual(checksShown(checks).map((c) => c.key), [1, 2, "ci/build"]);
});

test("all green is one entry, and no checks is none", () => {
  assert.deepEqual(checksShown([check("lint", "SUCCESS")]), [{ state: "SUCCESS", label: "1 passed" }]);
  assert.deepEqual(checksShown([]), []);
  assert.deepEqual(checksShown(undefined), []);
});

test("past six failed checks the rest are counted", () => {
  const shown = checksShown(Array.from({ length: 8 }, (_, n) => check(`job-${n}`, "FAILURE")));
  assert.deepEqual(shown.map((c) => c.label), ["job-0", "job-1", "job-2", "job-3", "job-4", "job-5", "2 more failed"]);
  assert.equal(shown.at(-1).key, undefined);
});

const deployed = (environment, state, createdAt, status, environmentUrl) => ({ environment, state, createdAt, latestStatus: { state: status, environmentUrl } });

test("the newest active or successful deployment with a web address is the one linked", () => {
  const nodes = [
    deployed("staging", "INACTIVE", "2026-12-01T09:00:00Z", "INACTIVE", "https://old.example.com"),
    deployed("review-app", "ACTIVE", "2026-12-01T10:00:00Z", "SUCCESS", "https://pr-5.example.com"),
    deployed("review-app", "ACTIVE", "2026-12-01T08:00:00Z", "SUCCESS", "https://older.example.com"),
  ];
  assert.deepEqual(deploymentOf(nodes), { environment: "review-app", url: "https://pr-5.example.com" });
});

test("no deployment, none live, or one with no address gives nothing", () => {
  assert.equal(deploymentOf([]), null);
  assert.equal(deploymentOf(undefined), null);
  assert.equal(deploymentOf([deployed("staging", "INACTIVE", "2026-12-01T09:00:00Z", "INACTIVE", "https://a.example.com"), deployed("staging", "FAILURE", "2026-12-01T10:00:00Z", "FAILURE", "https://b.example.com")]), null);
  assert.equal(deploymentOf([deployed("review", "ACTIVE", "2026-12-01T10:00:00Z", "SUCCESS", null)]), null);
});

test("an address that is not http or https is not linked", () => {
  assert.equal(web("javascript:alert(1)"), null);
  assert.equal(web("file:///etc/passwd"), null);
  assert.equal(web("not a url"), null);
  assert.equal(web(null), null);
  assert.equal(web("https://example.com/x"), "https://example.com/x");
  assert.equal(deploymentOf([deployed("review", "ACTIVE", "2026-12-01T10:00:00Z", "SUCCESS", "ftp://example.com")]), null);
});

const URL1 = "https://github.com/o/r/pull/1";
const URL2 = "https://github.com/o/r/pull/2";
const item = (extra = {}) => ({ url: URL1, updatedAt: "2026-12-01T10:00:00Z", head: "abc", ci: "SUCCESS", review: "REVIEW_REQUIRED", ...extra });
const loaded = (at = item()) => ({ facts: "+1 −0 · 1 files", threads: [], stamp: stampOf(at) });

test("a detail kept from the last open is reused while its pull request has not changed", () => {
  const kept = carried({ [URL1]: loaded() }, [item()]);
  assert.equal(due(kept[URL1], item()), false);
});

test("a detail is loaded again after a push, a new comment, a CI result or a review", () => {
  const entry = loaded();
  assert.equal(due(entry, item({ head: "def" })), true);
  assert.equal(due(entry, item({ updatedAt: "2026-12-01T11:00:00Z" })), true);
  assert.equal(due(entry, item({ ci: "FAILURE" })), true);
  assert.equal(due(entry, item({ review: "APPROVED" })), true);
});

test("a detail still loading is not asked for twice", () => {
  assert.equal(due({ ...loaded(item({ head: "old" })), loading: true }, item()), false);
  assert.equal(due({ loading: true }, item()), false);
});

test("a failed detail is not retried until its pull request changes", () => {
  const failed = { loading: false, error: "gh: HTTP 502", stamp: stampOf(item()) };
  assert.equal(due(failed, item()), false);
  assert.equal(due(failed, item({ head: "def" })), true);
});

test("a detail that was loading when the dialog closed is kept and loaded again at the next open", () => {
  const closing = { ...loaded(item({ head: "old" })), loading: true };
  const kept = carried({ [URL1]: closing }, [item()]);
  assert.deepEqual(kept, { [URL1]: loaded(item({ head: "old" })) });
  assert.equal(due(kept[URL1], item()), true);
});

test("a detail with nothing loaded, and one whose pull request left the list, are not carried", () => {
  const cache = {
    [URL1]: { loading: true },
    [URL2]: loaded(item({ url: URL2 })),
    "https://github.com/o/r/pull/3": { loading: false, error: "gh: HTTP 502", stamp: stampOf(item()) },
  };
  assert.deepEqual(carried(cache, [item(), item({ url: "https://github.com/o/r/pull/3" })]), {});
});

test("a kept detail whose last update failed still says so at the next open", () => {
  const failed = { ...loaded(), error: "gh: HTTP 502" };
  const kept = carried({ [URL1]: failed }, [item()]);
  assert.equal(kept[URL1].error, "gh: HTTP 502");
  assert.equal(due(kept[URL1], item()), false);
});

test("conversation comments are listed newest first, without touching the list given", () => {
  const given = [
    { author: "alice", at: "2026-12-01T09:00:00Z", body: "Nine." },
    { author: "bob", at: "2026-12-01T11:00:00Z", body: "Eleven." },
    { author: "me", at: "2026-12-01T10:00:00Z", body: "Ten." },
  ];
  assert.deepEqual(newestFirst(given), [
    { author: "bob", at: "2026-12-01T11:00:00Z", body: "Eleven." },
    { author: "me", at: "2026-12-01T10:00:00Z", body: "Ten." },
    { author: "alice", at: "2026-12-01T09:00:00Z", body: "Nine." },
  ]);
  assert.deepEqual(given, [
    { author: "alice", at: "2026-12-01T09:00:00Z", body: "Nine." },
    { author: "bob", at: "2026-12-01T11:00:00Z", body: "Eleven." },
    { author: "me", at: "2026-12-01T10:00:00Z", body: "Ten." },
  ]);
  assert.deepEqual(newestFirst(undefined), []);
});

test("the comments heading names the order, and says when only the newest were read", () => {
  const one = { author: "alice", at: "2026-12-01T09:00:00Z", body: "Nine." };
  const three = [one, one, one];
  assert.equal(commentsHeading({ comments: [] }), "");
  assert.equal(commentsHeading({ comments: [one] }), "Comments (1)");
  assert.equal(commentsHeading({ comments: three, commentsTotal: 3 }), "Comments (3) · newest first");
  assert.equal(commentsHeading({ comments: three, commentsTotal: 47 }), "Comments · newest 3 of 47");
  assert.equal(commentsHeading({ comments: three }), "Comments (3) · newest first");
  assert.equal(commentsHeading(undefined), "");
});

test("two comments by one author in the same second get distinct ids, and the others keep their time and author", () => {
  const ids = commentIds([
    { author: "bot", at: "2026-12-01T11:00:00Z", body: "Deployed." },
    { author: "bot", at: "2026-12-01T11:00:00Z", body: "Deployed again." },
    { author: "alice", at: "2026-12-01T09:00:00Z", body: "Nine." },
  ]);
  assert.deepEqual(ids, ["2026-12-01T11:00:00Z-bot", "2026-12-01T11:00:00Z-bot#2", "2026-12-01T09:00:00Z-alice"]);
  assert.deepEqual(commentIds(undefined), []);
});

test("a review's body is listed among the conversation comments, newest first, with its verdict", () => {
  const alice = { author: "alice", at: "2026-12-01T09:00:00Z", body: "Nine.", bot: false };
  const bob = { author: "bob", at: "2026-12-01T11:00:00Z", body: "Eleven.", bot: false };
  const carol = { author: "carol", at: "2026-12-01T10:00:00Z", body: "Thanks for these improvements.", state: "APPROVED", bot: false };
  assert.deepEqual(conversation({ comments: [alice, bob], commentsTotal: 2, reviews: [carol] }), {
    comments: [
      { author: "bob", at: "2026-12-01T11:00:00Z", body: "Eleven.", bot: false },
      { author: "carol", at: "2026-12-01T10:00:00Z", body: "Thanks for these improvements.", state: "APPROVED", bot: false },
      { author: "alice", at: "2026-12-01T09:00:00Z", body: "Nine.", bot: false },
    ],
    commentsTotal: 3,
  });
});

test("a thread reply's empty review and my unsent review are not listed", () => {
  const alice = { author: "alice", at: "2026-12-01T09:00:00Z", body: "Nine.", bot: false };
  const reviews = [
    { author: "bob", at: "2026-12-01T10:00:00Z", body: "", state: "COMMENTED", bot: false },
    { author: "bob", at: "2026-12-01T10:05:00Z", body: "  \n", state: "COMMENTED", bot: false },
    { author: "me", at: null, body: "Draft.", state: "PENDING", bot: false },
  ];
  assert.deepEqual(conversation({ comments: [alice], commentsTotal: 1, reviews }), {
    comments: [{ author: "alice", at: "2026-12-01T09:00:00Z", body: "Nine.", bot: false }],
    commentsTotal: 1,
  });
});

test("a bot's long review keeps its body and gets its first readable line and its line count", () => {
  const review = (at, body) => ({ author: "review-bot", at, body, state: "COMMENTED", bot: true });
  const heading = "<!-- generated:v1 -->\n<!-- layout:v1 -->\n## Actionable comments\n<details>\n<summary>Prompt</summary>\n\nLong text.\n</details>\n\n---";
  const bold = "<!-- generated:v1 -->\n**2 actionable comments inline** · <sub><picture><source media=\"(prefers-color-scheme: dark)\" srcset=\"https://example.com/a.svg\"></picture></sub>\n<details>\n<summary>More</summary>\nx\n</details>";
  const markup = "<!-- generated:v1 -->\n<details>\n<summary>All</summary>\nx\n</details>";
  const short = "Deployed.\n\nhttps://example.com/preview";
  const { comments } = conversation({ reviews: [
    review("2026-12-01T04:00:00Z", heading), review("2026-12-01T03:00:00Z", bold), review("2026-12-01T02:00:00Z", markup), review("2026-12-01T01:00:00Z", short),
  ] });
  assert.equal(comments[0].gist, "Actionable comments");
  assert.equal(comments[0].lines, 10);
  assert.equal(comments[0].body, heading);
  assert.equal(comments[1].gist, "2 actionable comments inline");
  assert.equal(comments[1].lines, 6);
  assert.equal(comments[1].body, bold);
  assert.equal(comments[2].gist, "x");
  assert.equal(comments[2].lines, 5);
  assert.equal(comments[2].body, markup);
  assert.equal("gist" in comments[3], false);
  assert.equal("lines" in comments[3], false);
  assert.equal(comments[3].body, short);
});

test("a bot's markup reads as plain text, with each section's title on its own line", () => {
  const body = "<!-- generated:v1 -->\n\n<a href=\"https://example.com/stack\"><img src=\"https://example.com/badge.svg\"></a>\n\n> [!NOTE]\n> ## Reviews paused\n\n<details>\n<summary>&nbsp;&nbsp;<sub><picture><source media=\"(prefers-color-scheme: dark)\" srcset=\"https://example.com/a.svg\"></picture></sub> Prompt for agents</summary><blockquote>\n\nReturn `Array<String>` when a &lt; b &amp;&amp; c, see <https://example.com/docs>.<br>Then stop.\n\n</blockquote></details>";
  assert.equal(readable(body), "> [!NOTE]\n> ## Reviews paused\n\n   Prompt for agents\n\nReturn `Array<String>` when a < b && c, see <https://example.com/docs>. Then stop.");
  assert.equal(readable(null), "");
});

const gistOfBot = (body) => conversation({ comments: [{ author: "review-bot", at: "2026-12-01T09:00:00Z", bot: true, body }], commentsTotal: 1 }).comments[0].gist;

test("a folded bot entry skips an alert marker and reads the block's first line", () => {
  assert.equal(gistOfBot("\n\n> [!CAUTION]\n> Some comments are outside the diff.\n>\n> <details>\n> <summary>Outside diff range comments (3)</summary>\n> x\n> </details>"), "Some comments are outside the diff.");
  assert.equal(gistOfBot("<!-- generated:v1 -->\n\n> [!IMPORTANT]\n> ## Review skipped\n>\n> Bot user detected.\n> To trigger a single review, invoke the `@review-bot review` command."), "Review skipped");
});

test("a folded bot entry skips a help tip and reads the first sentence inside the section", () => {
  assert.equal(gistOfBot("<details>\n<summary>Walkthrough</summary>\n\n## Walkthrough\n\nThe change enforces one purchase per unit.\n\n</details>\n\n---\n\n<sub>Comment `@review-bot help` to get the list of available commands.</sub>"), "The change enforces one purchase per unit.");
});

test("a folded bot entry with only a section title reads that title", () => {
  assert.equal(gistOfBot("<!-- generated:v1 -->\n<details>\n<summary>All</summary>\n\n</details>\n\n"), "All");
  assert.equal(gistOfBot("<!-- a -->\n<!-- b -->\n<!-- c -->\n<!-- d -->"), "");
});

test("a bot's long conversation comment folds as its review does, and a person's never does", () => {
  const table = "## Coverage\n\n| file | lines |\n| --- | --- |\n| a.rb | 91% |";
  const bot = { author: "deploy-bot", at: "2026-12-01T11:00:00Z", bot: true, body: table };
  const alice = { author: "alice", at: "2026-12-01T10:00:00Z", bot: false, body: table };
  const { comments } = conversation({ comments: [bot, alice], commentsTotal: 2 });
  assert.deepEqual(comments, [
    { author: "deploy-bot", at: "2026-12-01T11:00:00Z", bot: true, body: table, gist: "Coverage", lines: 5 },
    { author: "alice", at: "2026-12-01T10:00:00Z", bot: false, body: table },
  ]);
});

test("when only the newest comments were read, older review bodies are left out and still counted", () => {
  const comments = [
    { author: "alice", at: "2026-12-01T10:00:00Z", body: "Ten.", bot: false },
    { author: "bob", at: "2026-12-01T11:00:00Z", body: "Eleven.", bot: false },
  ];
  const reviews = [
    { author: "carol", at: "2026-12-01T08:00:00Z", body: "Eight.", state: "COMMENTED", bot: false },
    { author: "carol", at: "2026-12-01T10:30:00Z", body: "Half past ten.", state: "APPROVED", bot: false },
  ];
  const cut = conversation({ comments, commentsTotal: 47, reviews });
  assert.deepEqual(cut.comments.map((c) => c.at), ["2026-12-01T11:00:00Z", "2026-12-01T10:30:00Z", "2026-12-01T10:00:00Z"]);
  assert.equal(cut.commentsTotal, 49);
  const whole = conversation({ comments, commentsTotal: 2, reviews });
  assert.deepEqual(whole.comments.map((c) => c.at), ["2026-12-01T11:00:00Z", "2026-12-01T10:30:00Z", "2026-12-01T10:00:00Z", "2026-12-01T08:00:00Z"]);
  assert.equal(whole.commentsTotal, 4);
});

test("a comment's line says what its author did", () => {
  assert.equal(saidOf({}), "commented");
  assert.equal(saidOf({ state: "APPROVED" }), "approved");
  assert.equal(saidOf({ state: "CHANGES_REQUESTED" }), "requested changes");
  assert.equal(saidOf({ state: "COMMENTED" }), "reviewed");
  assert.equal(saidOf({ state: "DISMISSED" }), "reviewed, since dismissed");
});

test("an entry folds when it has a gist, an empty one too", () => {
  assert.equal(folds({ gist: "" }), true);
  assert.equal(folds({ gist: "x" }), true);
  assert.equal(folds({ body: "x" }), false);
  assert.equal(folds(undefined), false);
});

test("the key opens every folded entry, and closes them all once all are open", () => {
  const given = new Set(["a"]);
  assert.deepEqual(toggledAll(new Set(), ["a", "b"]), new Set(["a", "b"]));
  assert.deepEqual(toggledAll(given, ["a", "b"]), new Set(["a", "b"]));
  assert.deepEqual(toggledAll(new Set(["a", "b", "c"]), ["a", "b"]), new Set(["c"]));
  assert.deepEqual(toggledAll(given, []), new Set(["a"]));
  assert.deepEqual(given, new Set(["a"]));
  assert.equal(foldLabel(false), "expand bot comments");
  assert.equal(foldLabel(true), "collapse bot comments");
});

test("a person's text loses its hidden comments and nothing else", () => {
  assert.equal(
    visible("<!-- Describe the change -->\n\n## What\n\nFixes <details> in `Array<String>`. <!-- note\nto self -->Done.\n\n<!-- checklist -->\n\nKeep `<!-- this -->`."),
    "\n\n## What\n\nFixes <details> in `Array<String>`. Done.\n\nKeep `<!-- this -->`.",
  );
  assert.equal(visible("a <!-- open"), "a <!-- open");
  assert.equal(visible(null), "");
});

test("a quote is the first paragraph of a comment, cut at 300 characters", () => {
  assert.equal(quoteOf(`${"a".repeat(310)}\nsecond line\n\nNext paragraph.`), `> ${"a".repeat(300)}…`);
  assert.equal(quoteOf("One\ntwo\n\nThree"), "> One\n> two");
});

const BOB = { author: "bob", at: "2026-12-01T11:00:00Z", body: "Green on my side.", bot: false };
const ALICE = { author: "alice", at: "2026-12-01T10:30:00Z", state: "CHANGES_REQUESTED", body: "The refund path needs a test before this merges.", bot: false };

test("the cursor walks the threads, then the comments newest first", () => {
  const t1 = { id: "t1" };
  const t2 = { id: "t2" };
  const d = { threads: [t1, t2], comments: [BOB, ALICE] };
  assert.equal(spotsCount(d), 4);
  assert.deepEqual(spotAt(d, 1), { kind: "thread", thread: t2 });
  assert.deepEqual(spotAt(d, 2), { kind: "comment", comment: BOB, id: "2026-12-01T11:00:00Z-bob" });
  assert.equal(spotAt(d, 4), null);
});

test("with no threads the cursor starts on the newest comment", () => {
  assert.equal(spotAt({ threads: [], comments: [BOB] }, 0).kind, "comment");
});

test("a quote reply quotes a person's first paragraph and leaves a line to write on", () => {
  assert.equal(quoteReplyOf({ body: "Looks close.<!-- x -->\n\nSecond.", bot: false }), "> Looks close.\n\n");
});

test("a quote reply quotes a folded bot entry's gist, never its markup", () => {
  const body = "<!-- generated:v1 -->\n> [!NOTE]\n> **2 actionable comments inline**\n\n<details>\n<summary>Prompt for agents</summary>\n\nIn `app/models/order.rb`, cover the refund path with a spec.\n</details>\n\n<sub>Comment `@review-bot help` to list the commands.</sub>";
  const [entry] = conversation({ reviews: [{ author: "review-bot", at: "2026-12-01T09:30:00Z", state: "COMMENTED", bot: true, body }] }).comments;
  assert.equal(quoteReplyOf(entry), "> 2 actionable comments inline\n\n");
  assert.equal(quoteReplyOf({ body: "<!-- only -->", bot: true }), "");
});

test("a reply with nothing under the quote says nothing", () => {
  assert.equal(answered("> Looks close.\n\n"), false);
  assert.equal(answered("  >a\n>b"), false);
  assert.equal(answered("> Looks close.\n\nAdded the test."), true);
  assert.equal(answered("No quote at all"), true);
});
