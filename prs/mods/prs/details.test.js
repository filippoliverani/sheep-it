import test from "node:test";
import assert from "node:assert/strict";
import { afterRefresh, checksShown, stampOf, carried, due, newestFirst, commentsHeading, commentIds, deploymentOf, web } from "./details.js";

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
