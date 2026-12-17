import test from "node:test";
import assert from "node:assert/strict";
import { checkOf, failedAt, failedOf, jobOf, logOf, siteOf } from "./checks.js";

const JOB_URL = "https://example.com/acme/shop/actions/runs/1/job/2";
const run = (fields) => ({ __typename: "CheckRun", name: "rspec", status: "COMPLETED", conclusion: "FAILURE", databaseId: 2, detailsUrl: JOB_URL, checkSuite: { app: { slug: "github-actions" } }, ...fields });

test("a failed GitHub Actions check carries its job id and its page", () => {
  assert.deepEqual(checkOf(run({})), { name: "rspec", state: "FAILURE", url: JOB_URL, job: 2 });
});

test("a check run of another app and a status context have a page and no job", () => {
  assert.deepEqual(checkOf(run({ checkSuite: { app: { slug: "circleci-checks" } } })), { name: "rspec", state: "FAILURE", url: JOB_URL, job: null });
  const status = { __typename: "StatusContext", context: "ci/circleci: build", state: "FAILURE", targetUrl: "https://example.com/build/9" };
  assert.deepEqual(checkOf(status), { name: "ci/circleci: build", state: "FAILURE", url: "https://example.com/build/9", job: null });
  assert.equal(checkOf({ ...status, targetUrl: "javascript:x" }).url, null);
});

test("failed checks keep their order", () => {
  const checks = [["a", "FAILURE"], ["b", "SUCCESS"], ["c", "PENDING"], ["d", "FAILURE"]].map(([name, state]) => ({ name, state }));
  assert.deepEqual(failedOf(checks).map((c) => c.name), ["a", "d"]);
  assert.deepEqual(failedOf(undefined), []);
});

const twoTests = [{ name: "lint", state: "SUCCESS", job: 9 }, { name: "test", state: "FAILURE", job: 1 }, { name: "test", state: "FAILURE", job: 2 }];

test("the failed check shown is the one whose key was picked, even when another failed check has its name", () => {
  const { check, n } = failedAt(twoTests, 2);
  assert.deepEqual(check, { name: "test", state: "FAILURE", job: 2 });
  assert.equal(n, 2);
});

test("a key no failed check has any more shows the first failed check", () => {
  const { check, n } = failedAt(twoTests, 7);
  assert.deepEqual(check, { name: "test", state: "FAILURE", job: 1 });
  assert.equal(n, 1);
});

// The jobs endpoint's answer for the probed job (2026-12-17), its steps as they came.
const JOB = {
  name: "check",
  steps: [
    ["Set up job", "success", 1], ["Run actions/checkout@11d5960a326750d5838078e36cf38b85af677262", "success", 2], ["Workflow security", "success", 3],
    ["Run actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020", "success", 4], ["Tests", "failure", 5], ["JavaScript syntax", "skipped", 6],
    ["Copied files", "skipped", 7], ["Shell scripts", "skipped", 8], ["Post Run actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020", "skipped", 14],
    ["Post Workflow security", "success", 15], ["Post Run actions/checkout@11d5960a326750d5838078e36cf38b85af677262", "success", 16], ["Complete job", "success", 17],
  ].map(([name, conclusion, number]) => ({ name, conclusion, number })),
};

test("a job's steps keep their order and say how each ended", () => {
  const job = jobOf(JOB);
  assert.equal(job.title, "check");
  assert.equal(job.steps.length, 12);
  const pairs = job.steps.map((s) => [s.name, s.state]);
  assert.deepEqual(pairs[0], ["Set up job", "SUCCESS"]);
  assert.deepEqual(pairs[4], ["Tests", "FAILURE"]);
  assert.deepEqual(pairs[5], ["JavaScript syntax", "SKIPPED"]);
  const states = jobOf({ name: "x", steps: [{ name: "a", conclusion: null }, { name: "b", conclusion: "cancelled" }, { name: "c", conclusion: "timed_out" }] }).steps.map((s) => s.state);
  assert.deepEqual(states, ["PENDING", "FAILURE", "FAILURE"]);
  assert.deepEqual(jobOf({ name: "x" }).steps, []);
});

const gh = (text, step = "UNKNOWN STEP") => `check\t${step}\t2026-12-16T18:53:10.8542250Z ${text}`;

test("the log drops gh's job and step columns, the timestamp and the BOM", () => {
  const stdout = "check\tUNKNOWN STEP\t\uFEFF2026-12-16T18:52:56.5286916Z Current runner version: '2.33'\ncheck\tTests\t2026-12-16T18:53:10.8542250Z ##[error]Process completed with exit code 1.\n";
  assert.deepEqual(logOf(stdout).lines, [
    { text: "Current runner version: '2.33'", kind: null },
    { text: "Error: Process completed with exit code 1.", kind: "error" },
  ]);
});

test("workflow markers read as GitHub draws them", () => {
  const log = logOf([gh("##[group]Run bundle exec rspec"), gh("##[warning]slow"), gh("##[endgroup]"), gh("done")].join("\n"));
  assert.deepEqual(log.lines, [
    { text: "Run bundle exec rspec", kind: "group" },
    { text: "Warning: slow", kind: "warning" },
    { text: "done", kind: null },
  ]);
  assert.equal(log.total, 3);
});

const numbered = (n, error = null) => Array.from({ length: n }, (_, i) => gh(i + 1 === error ? "##[error]boom" : `line ${i + 1}`)).join("\n");

test("the window ends at the last error line and is 160 lines long", () => {
  const log = logOf(numbered(300, 281));
  assert.equal(log.lines.length, 160);
  assert.equal(log.lines[0].text, "line 122");
  assert.deepEqual(log.lines.at(-1), { text: "Error: boom", kind: "error" });
  assert.equal(log.total, 300);
  assert.equal(log.cut, true);
});

test("a log with no error line shows its last 160 lines, a short one all of them, an empty one none", () => {
  const long = logOf(numbered(200));
  assert.equal(long.lines.at(-1).text, "line 200");
  assert.equal(long.cut, true);
  const short = logOf(numbered(3));
  assert.equal(short.lines.length, 3);
  assert.equal(short.cut, false);
  assert.deepEqual(logOf(""), { lines: [], total: 0, cut: false });
});

test("colour codes are removed", () => {
  assert.equal(logOf(gh("\u001b[31mFAIL\u001b[0m spec/a_spec.rb")).lines[0].text, "FAIL spec/a_spec.rb");
});

test("a check's site is named for its button", () => {
  assert.equal(siteOf("https://github.com/acme/shop/actions/runs/1/job/2"), "GitHub");
  assert.equal(siteOf("https://app.circleci.com/pipelines/x"), "app.circleci.com");
  assert.equal(siteOf("https://www.example.com/a"), "example.com");
  assert.equal(siteOf(null), null);
});
