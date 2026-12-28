process.env.TZ = "UTC";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fill, launchOf, probeOf, isRun, stopOf, fitsRead, statusOf, opens, nearOf, readyUnseen, resultOf, answerOf, startOf, catchUp, DEMO_REVIEW } from "./review.js";

const MIN = 60000;

const answer = (fields) => ({
  explanation: "Adds a bucket.", summary: "Fine.", verdict: "comment", body: "Thanks.", findings: [], pointers: [], ...fields,
});
// The shape `claude -p --output-format json --json-schema …` printed in probe A1 (2026-12-15), trimmed.
const CLAUDE = {
  type: "result", subtype: "success", is_error: false, duration_ms: 171073, num_turns: 6, result: "{\"explanation\":\"…\"}",
  session_id: "f94c365d-fe6e-4e6f-8aee-ede80bf7a1c5", total_cost_usd: 1.18, permission_denials: [],
  structured_output: answer({
    verdict: "approve",
    findings: [{ severity: "should-fix", confidence: "confirmed", path: "infra/plan.yml", line: 63, title: "Plan exit code is lost", analysis: "The pipe hides it.", comment: "Should this keep the exit code?" }],
    pointers: [{ path: "infra/plan.yml", line: 63, title: "Plan exit code and comment steps", reason: "Read how the plan result reaches the comment." }],
  }),
};

test("fill replaces known placeholders and leaves other braces", () => {
  assert.equal(fill('{"type":"object"} {url} {nope}', { url: "https://example.com/pr/1" }), '{"type":"object"} https://example.com/pr/1 {nope}');
  assert.equal(fill("--json-schema={schema}", { schema: '{"a":{"b":1}}' }), '--json-schema={"a":{"b":1}}');
});

test("the launcher returns before the agent finishes and leaves its exit code", async () => {
  const dir = mkdtempSync(join(tmpdir(), "prs-launch-"));
  writeFileSync(join(dir, "prompt.txt"), "hi");
  const { cmd, args } = launchOf(dir, ["sh", "-c", "sleep 1; cat; exit 3"]);
  const t0 = Date.now();
  execFileSync(cmd, args);
  assert.ok(Date.now() - t0 < 500, `returned after ${Date.now() - t0} ms`);
  assert.equal(existsSync(join(dir, "code")), false);
  for (let n = 0; n < 50 && !existsSync(join(dir, "code")); n++) await new Promise((done) => setTimeout(done, 100));
  assert.equal(readFileSync(join(dir, "code"), "utf8"), "3\n");
  assert.equal(readFileSync(join(dir, "stdout.json"), "utf8"), "hi");
  assert.match(readFileSync(join(dir, "pid"), "utf8"), /^\d+\n$/);
});

const until = async (ok) => { for (let n = 0; n < 50 && !ok(); n++) await new Promise((done) => setTimeout(done, 100)); };
const psOf = (pid) => { const { cmd, args } = probeOf(pid); return spawnSync(cmd, args, { encoding: "utf8" }).stdout; };
const gone = (pid) => { try { process.kill(pid, 0); return false; } catch { return true; } };

test("a run's pid is known by its folder; the same pid on another process is not the run", async () => {
  const dir = mkdtempSync(join(tmpdir(), "prs-probe-"));
  writeFileSync(join(dir, "prompt.txt"), "");
  const { cmd, args } = launchOf(dir, ["sleep", "5"]);
  execFileSync(cmd, args);
  const pid = Number(readFileSync(join(dir, "pid"), "utf8"));
  assert.equal(isRun(psOf(pid), dir), true);
  assert.equal(isRun(psOf(pid), dir.slice(0, -1)), false);
  assert.equal(isRun(psOf(process.pid), dir), false);
  execFileSync(stopOf(pid).cmd, stopOf(pid).args);
});

test("stopping a run kills the agent, not only the launcher's subshell", async () => {
  const dir = mkdtempSync(join(tmpdir(), "prs-stop-"));
  writeFileSync(join(dir, "prompt.txt"), "");
  const { cmd, args } = launchOf(dir, ["sh", "-c", `echo $$ > ${dir}/child; exec sleep 30`]);
  execFileSync(cmd, args);
  const pid = Number(readFileSync(join(dir, "pid"), "utf8"));
  await until(() => existsSync(join(dir, "child")));
  const child = Number(readFileSync(join(dir, "child"), "utf8"));
  assert.equal(gone(child), false);
  execFileSync(stopOf(pid).cmd, stopOf(pid).args);
  await until(() => gone(child) && gone(pid));
  assert.equal(gone(child), true);
  assert.equal(isRun(psOf(pid), dir), false);
});

test("a diff fits readTextFile up to 1 MiB of UTF-8, counted in bytes", () => {
  assert.equal(fitsRead("a".repeat(1024 * 1024)), true);
  assert.equal(fitsRead("a".repeat(1024 * 1024 + 1)), false);
  assert.equal(fitsRead("é".repeat(600000)), false);
});

test("a claude result with structured_output gives the review and its session", () => {
  assert.deepEqual(resultOf({ code: "0\n", stdout: JSON.stringify(CLAUDE), stderr: "", out: null }), {
    ok: true, session: "f94c365d-fe6e-4e6f-8aee-ede80bf7a1c5", unreadable: 0,
    review: {
      explanation: "Adds a bucket.", summary: "Fine.", verdict: "approve", body: "Thanks.",
      findings: [{ id: "f0", severity: "should-fix", confidence: "confirmed", path: "infra/plan.yml", line: 63, title: "Plan exit code is lost", analysis: "The pipe hides it.", comment: "Should this keep the exit code?" }],
      pointers: [{ id: "p0", path: "infra/plan.yml", line: 63, title: "Plan exit code and comment steps", reason: "Read how the plan result reaches the comment." }],
    },
  });
});

test("a run with no structured_output reads the out file", () => {
  const got = resultOf({ code: "0\n", stdout: "Done, the review is in the file.\n", stderr: "", out: JSON.stringify(answer({ summary: "From the file." })) });
  assert.equal(got.ok, true);
  assert.equal(got.review.summary, "From the file.");
  assert.equal(got.session, null);
  assert.deepEqual(resultOf({ code: "0\n", stdout: "{}", stderr: "", out: null }),
    { ok: false, reason: "The agent returned no review: none in its output and no {out} file", session: null });
});

test("a codex run's meta reads its JSONL: the thread id is the session and the answer comes from the {out} file", () => {
  const stdout = [
    { type: "thread.started", thread_id: "01a27ff6-cbc9-7900-8732-b2777c1e0fb9" },
    { type: "item.completed", item: { id: "item_0", type: "agent_message", text: "I will read the diff first." } },
    { type: "turn.completed", usage: {} },
  ].map((e) => JSON.stringify(e)).join("\n");
  const out = JSON.stringify(answer({ summary: "From codex." }));
  assert.deepEqual(answerOf({ code: "0\n", stdout, stderr: "", out, meta: '{"reads":"codex"}' }),
    { ok: true, answer: answer({ summary: "From codex." }), session: "01a27ff6-cbc9-7900-8732-b2777c1e0fb9" });
});

test("a run with no meta.json reads as claude", () => {
  assert.deepEqual(answerOf({ code: "0\n", stdout: JSON.stringify(CLAUDE), stderr: "", out: null, meta: null }),
    { ok: true, answer: CLAUDE.structured_output, session: "f94c365d-fe6e-4e6f-8aee-ede80bf7a1c5" });
});

test("a non-zero exit gives the agent's own reason and keeps the session", () => {
  assert.deepEqual(resultOf({ code: "1\n", stdout: JSON.stringify({ type: "result", is_error: true, result: "Credit balance is too low", session_id: "s1" }), stderr: "", out: null }),
    { ok: false, reason: "Credit balance is too low", session: "s1" });
  assert.deepEqual(resultOf({ code: "127\n", stdout: "", stderr: "warming up\nsh: claude: command not found\n", out: null }),
    { ok: false, reason: "sh: claude: command not found", session: null });
  assert.deepEqual(resultOf({ code: "2\n", stdout: "", stderr: "", out: null }), { ok: false, reason: "the agent exited with 2", session: null });
});

test("a finding without a line is left out and counted as unreadable, the rest kept", () => {
  const stdout = JSON.stringify({ ...CLAUDE, structured_output: answer({
    findings: [
      { severity: "nit", confidence: "plausible", path: "a.rb", title: "No line", analysis: "", comment: "" },
      { severity: "urgent", confidence: "sure", path: "b.rb", line: 4, title: "Kept", analysis: "x", comment: "y" },
    ],
    pointers: [{ path: "c.rb", line: 2, reason: "A pointer the agent gave no title, with a reason longer than sixty characters in all." }],
  }) });
  const got = resultOf({ code: "0", stdout, stderr: "", out: null });
  assert.equal(got.unreadable, 1);
  assert.deepEqual(got.review.findings, [{ id: "f0", severity: "should-fix", confidence: "plausible", path: "b.rb", line: 4, title: "Kept", analysis: "x", comment: "y" }]);
  assert.equal(got.review.pointers[0].title, "A pointer the agent gave no title, with a reason longer than");
});

test("the demo review satisfies review.schema.json", () => {
  const schema = JSON.parse(readFileSync(new URL("./review.schema.json", import.meta.url), "utf8"));
  const problems = [];
  const check = (value, s, at) => {
    if (s.enum && !s.enum.includes(value)) problems.push(`${at}: ${value} not in ${s.enum}`);
    if (s.type === "string" && typeof value !== "string") problems.push(`${at}: not a string`);
    if (s.type === "integer" && (!Number.isInteger(value) || value < (s.minimum ?? -Infinity))) problems.push(`${at}: not an integer ≥ ${s.minimum}`);
    if (s.type === "array") (Array.isArray(value) ? value : problems.push(`${at}: not an array`) && []).forEach((v, n) => check(v, s.items, `${at}[${n}]`));
    if (s.type === "object") {
      for (const key of s.required) if (!(key in value)) problems.push(`${at}: no ${key}`);
      for (const key of Object.keys(value)) {
        if (s.properties[key]) check(value[key], s.properties[key], `${at}.${key}`);
        else problems.push(`${at}: extra ${key}`);
      }
    }
  };
  check(DEMO_REVIEW.structured_output, schema, "review");
  assert.deepEqual(problems, []);
  assert.equal(resultOf({ code: "0", stdout: JSON.stringify(DEMO_REVIEW), stderr: "", out: null }).unreadable, 0);
});

test("a running review reads its minutes, a failed one its reason", () => {
  const now = 1800000000000;
  assert.deepEqual(statusOf({ status: "running", started: now - 4 * MIN - 5000 }, now),
    { glyph: "spinner", count: "4m", color: "dim", tip: "Agent review running for 4m", line: "Agent review running · 4m", action: "Open review" });
  assert.deepEqual(statusOf({ status: "failed", reason: "claude: not signed in\nrun /login", started: now - 9 * MIN, finished: now - MIN }, now),
    { glyph: "alert", count: "agent", color: "ansi1", tip: "Agent review failed: claude: not signed in", line: "Agent review failed: claude: not signed in", action: "Try again" });
  assert.equal(statusOf(undefined, now), null);
});

test("a running or ready review opens; a failed one or none starts a run instead", () => {
  assert.equal(opens({ status: "running", started: 1 }), true);
  assert.equal(opens({ status: "ready", finished: 2 }), true);
  assert.equal(opens({ status: "failed", reason: "stopped by you" }), false);
  assert.equal(opens(undefined), false);
});

test("a ready review counts its findings and names the unreadable ones", () => {
  const now = 1800000000000;
  const entry = { status: "ready", head: "c1a2b3c4d5e6", started: now - 20 * MIN, finished: now - 12 * MIN, counts: { findings: 3, pointers: 1, unreadable: 1 } };
  assert.deepEqual(statusOf(entry, now), {
    glyph: "pen", count: "3", color: "accent", tip: "Agent review ready: 3 findings, 1 pointer",
    line: "Agent review ready · 3 findings · 1 pointer · reviewed c1a2b3c 12m ago · 1 item unreadable, left out", action: "Open review",
  });
});

test("a limit at 80% or with a warning severity is near", () => {
  const now = 1800000000000;
  const limits = { got: now - 2 * 60 * MIN, limits: [
    { name: "Session", percent: 40, severity: "normal" },
    { name: "Weekly", percent: 84.04, severity: "normal" },
    { name: "Weekly (Opus)", percent: 61, severity: "warning" },
  ] };
  assert.deepEqual(nearOf(limits, now), { names: ["Weekly 84%", "Weekly (Opus) 61%"], age: "2h ago" });
  assert.equal(nearOf({ got: now, limits: [{ name: "Session", percent: 79.9, severity: "normal" }] }, now), null);
});

const H = 60 * MIN;
const AHEAD_OF = (now, fields = {}) => ({ got: now, limits: [{ name: "Weekly", percent: 45, severity: "normal", window: 168 * H, resetsAt: now + 117.6 * H, ...fields }] });

test("a limit under 80% but 10 points ahead of even pace is named, with when it runs out", () => {
  const now = 1800000000000;
  assert.deepEqual(nearOf(AHEAD_OF(now), now), { names: ["Weekly 45%, runs out Sun 17 Jan 21:36 at this rate"], age: "<1m ago" });
});

test("a limit less than 10 points ahead, or with no window length, is not named", () => {
  const now = 1800000000000;
  assert.equal(nearOf(AHEAD_OF(now, { percent: 39 }), now), null);
  assert.equal(nearOf(AHEAD_OF(now, { window: null }), now), null);
});

test("pace is taken at the look, and a window that has reset since gives no warning", () => {
  const now = 1800000000000;
  const session = (resetsAt) => ({ got: now - 2 * H, limits: [{ name: "Session", percent: 55, severity: "normal", window: 5 * H, resetsAt }] });
  assert.deepEqual(nearOf(session(now + H), now), { names: ["Session 55%, ahead of even pace 40%"], age: "2h ago" });
  assert.equal(nearOf(session(now - 1), now), null);
});

test("near wins over ahead", () => {
  const now = 1800000000000;
  assert.deepEqual(nearOf(AHEAD_OF(now, { percent: 85 }), now).names, ["Weekly 85%"]);
});

test("no limits data gives no warning", () => {
  assert.equal(nearOf(null, 1800000000000), null);
  assert.equal(nearOf({ got: null, limits: [] }, 1800000000000), null);
});

test("a ready review counts until its dialog is opened", () => {
  const reviews = {
    "https://example.com/pr/1": { status: "ready", finished: 2000 },
    "https://example.com/pr/2": { status: "ready", finished: 2000 },
    "https://example.com/pr/3": { status: "running", started: 1000 },
  };
  assert.equal(readyUnseen(reviews, null), 2);
  assert.equal(readyUnseen(reviews, { "https://example.com/pr/1": { opened: 3000 } }), 1);
  assert.equal(readyUnseen(null, null), 0);
});

const NOW = 10_000_000;
const CLEAR = { number: 12, now: NOW, readOnly: true, cli: "claude", limits: null };
const NEAR = { limits: [{ name: "Session", percent: 85 }], got: NOW - 120_000 };

test("a start with nothing to ask goes", () => {
  assert.deepEqual(startOf("review", CLEAR), { go: true });
  assert.deepEqual(startOf("address", CLEAR), { go: true });
});

test("a start on a running review asks to stop it, and stops it once confirmed", () => {
  const entry = { status: "running", started: NOW - 240_000 };
  assert.deepEqual(startOf("review", { ...CLEAR, entry }), { ask: "review-stop", say: "Reviewing #12 · 4m. Stop it?" });
  assert.deepEqual(startOf("review", { ...CLEAR, entry, ok: { "review-stop": true } }), { stop: true });
});

test("a start on a running triage or fix names which one it stops", () => {
  const started = NOW - 30_000;
  assert.deepEqual(startOf("address", { ...CLEAR, entry: { status: "running", kind: "triage", started } }), { ask: "address-stop", say: "Triaging #12 · <1m. Stop it?" });
  assert.deepEqual(startOf("address", { ...CLEAR, entry: { status: "running", kind: "fix", started } }), { ask: "address-stop", say: "Fixing #12 · <1m. Stop it?" });
  assert.deepEqual(startOf("address", { ...CLEAR, entry: { status: "running", kind: "fix", started }, ok: { "address-stop": true } }), { stop: true });
});

test("a finished run is no reason to ask", () => {
  assert.deepEqual(startOf("review", { ...CLEAR, entry: { status: "ready" } }), { go: true });
});

test("a review re-run says how many drafts it sets aside", () => {
  assert.deepEqual(startOf("review", { ...CLEAR, redo: 1 }), { ask: "review-aside", say: "Re-run the review of #12? 1 draft is set aside for it, to decide again; undecided findings and dropped drafts are not carried over" });
  assert.deepEqual(startOf("review", { ...CLEAR, redo: 3 }).say, "Re-run the review of #12? 3 drafts are set aside for it, to decide again; undecided findings and dropped drafts are not carried over");
  assert.deepEqual(startOf("review", { ...CLEAR, redo: 3, ok: { "review-aside": true } }), { go: true });
});

test("a triage re-run says how many decisions carry over", () => {
  assert.deepEqual(startOf("address", { ...CLEAR, redo: 1 }), { ask: "address-aside", say: "Re-run the triage of #12? 1 decision carries over, marked to check again" });
  assert.deepEqual(startOf("address", { ...CLEAR, redo: 2 }).say, "Re-run the triage of #12? 2 decisions carry over, marked to check again");
});

test("a CLI with no read-only mode is asked about, named by the program the command runs", () => {
  const agy = { ...CLEAR, readOnly: false, cli: "agy" };
  assert.deepEqual(startOf("review", agy), { ask: "review-writes", say: "Antigravity has no read-only mode: this review can edit files and run commands in the worktree, and it reads text others wrote" });
  assert.deepEqual(startOf("address", agy), { ask: "address-writes", say: "Antigravity has no read-only mode: this triage can edit files and run commands in the worktree, and it reads text others wrote" });
  assert.deepEqual(startOf("review", { ...agy, ok: { "review-writes": true } }), { go: true });
  assert.deepEqual(startOf("address", { ...CLEAR, readOnly: false, cli: "my-agent" }).say, "my-agent has no read-only mode: this triage can edit files and run commands in the worktree, and it reads text others wrote");
});

test("a CLI near its limits is asked about, named by the program the command runs", () => {
  assert.deepEqual(startOf("review", { ...CLEAR, cli: "codex", limits: NEAR }), { ask: "review", say: "Codex limits: Session 85% (2m ago)" });
  assert.deepEqual(startOf("address", { ...CLEAR, cli: "codex", limits: NEAR }), { ask: "address", say: "Codex limits: Session 85% (2m ago)" });
  assert.deepEqual(startOf("address", { ...CLEAR, cli: "codex", limits: NEAR, ok: { address: true } }), { go: true });
});

test("a CLI ahead of even pace is asked about in the words limits prints", () => {
  assert.deepEqual(startOf("review", { ...CLEAR, cli: "claude", limits: AHEAD_OF(NOW) }), { ask: "review", say: "Claude limits: Weekly 45%, runs out Sat 03 Jan 16:22 at this rate (<1m ago)" });
});

test("a start asks one question at a time: stop, then re-run, then write access, then limits", () => {
  const all = { ...CLEAR, entry: { status: "running", kind: "triage", started: NOW }, redo: 1, readOnly: false, cli: "agy", limits: NEAR };
  assert.equal(startOf("address", all).ask, "address-stop");
  assert.equal(startOf("address", { ...all, entry: null }).ask, "address-aside");
  assert.equal(startOf("address", { ...all, entry: null, ok: { "address-aside": true } }).ask, "address-writes");
  assert.equal(startOf("address", { ...all, entry: null, ok: { "address-aside": true, "address-writes": true } }).ask, "address");
});

test("a QA start asks before running the pull request's code", () => {
  assert.deepEqual(startOf("qa", { ...CLEAR, readOnly: false }),
    { ask: "qa-writes", say: "QA runs the code of #12 and its commands in the worktree, and reads text others wrote: Claude Code is not held to read-only" });
});

test("a confirmed QA start goes", () => {
  assert.deepEqual(startOf("qa", { ...CLEAR, readOnly: false, ok: { "qa-writes": true } }), { go: true });
});

test("a QA re-run with added steps asks first", () => {
  assert.deepEqual(startOf("qa", { ...CLEAR, readOnly: false, redo: 2 }), { ask: "qa-aside", say: "Re-run QA of #12? 2 steps you added to the review are forgotten" });
  assert.equal(startOf("qa", { ...CLEAR, readOnly: false, redo: 1 }).say, "Re-run QA of #12? 1 step you added to the review is forgotten");
});

test("a running QA run asks to stop", () => {
  assert.deepEqual(startOf("qa", { ...CLEAR, entry: { status: "running", kind: "qa", started: NOW - 240_000 } }), { ask: "qa-stop", say: "Running QA on #12 · 4m. Stop it?" });
});

const roots = [];
after(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));

// An origin, an author pushing `feat`, and `me`: a clone on `feat` tracking it, like a pull request's worktree.
function trio() {
  const root = mkdtempSync(join(tmpdir(), "prs-catchup-"));
  roots.push(root);
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "A", GIT_AUTHOR_EMAIL: "a@example.com", GIT_COMMITTER_NAME: "A", GIT_COMMITTER_EMAIL: "a@example.com" };
  const run = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: "pipe" }).trim();
  const [origin, author, me] = ["origin.git", "author", "me"].map((name) => join(root, name));
  run(root, "init", "-q", "--bare", "-b", "main", origin);
  run(root, "clone", "-q", origin, author);
  run(author, "commit", "-q", "--allow-empty", "-m", "start");
  run(author, "push", "-q", "origin", "HEAD:main");
  run(author, "checkout", "-q", "-b", "feat");
  writeFileSync(join(author, "a.txt"), "one\n");
  run(author, "add", "a.txt");
  run(author, "commit", "-q", "-m", "one");
  run(author, "push", "-q", "-u", "origin", "feat");
  run(root, "clone", "-q", "-b", "feat", origin, me);
  const push = (text, ...flags) => {
    writeFileSync(join(author, "a.txt"), text);
    run(author, "commit", "-q", "-a", ...flags, "-m", text.trim());
    run(author, "push", "-q", "--force", "origin", "feat");
    return run(author, "rev-parse", "HEAD");
  };
  const git = async (args) => {
    const r = spawnSync("git", args, { cwd: me, env, encoding: "utf8" });
    return { code: r.status, stdout: r.stdout };
  };
  return { me, run, push, git, headOf: () => run(me, "rev-parse", "HEAD") };
}

// The pull request `trio` pushes: GitHub's `headRefName` and `isCrossRepository`.
const FEAT = { branch: "feat", fork: false };

test("a clean worktree behind the pull request is fast-forwarded to its head", async () => {
  const { push, git, headOf } = trio();
  const head = push("two\n");
  assert.equal(await catchUp(git, { head, beside: false, pr: FEAT }), null);
  assert.equal(headOf(), head);
});

test("after a force-push a clean worktree with nothing unpushed is moved to the new head", async () => {
  const { push, git, headOf } = trio();
  const head = push("one, amended\n", "--amend");
  assert.equal(await catchUp(git, { head, beside: false, pr: FEAT }), null);
  assert.equal(headOf(), head);
});

test("a worktree with an untracked file is left where it is", async () => {
  const { me, push, git, headOf } = trio();
  const was = headOf();
  const head = push("two\n");
  writeFileSync(join(me, "notes.txt"), "mine\n");
  assert.equal(await catchUp(git, { head, beside: false, pr: FEAT }), "it has uncommitted changes");
  assert.equal(headOf(), was);
  assert.equal(readFileSync(join(me, "notes.txt"), "utf8"), "mine\n");
});

test("a worktree with a commit that was never pushed is left where it is after a force-push", async () => {
  const { me, run, push, git, headOf } = trio();
  run(me, "commit", "-q", "--allow-empty", "-m", "mine");
  const mine = headOf();
  const head = push("one, amended\n", "--amend");
  assert.equal(await catchUp(git, { head, beside: false, pr: FEAT }), "it has commits that were not pushed");
  assert.equal(headOf(), mine);
});

test("a worktree another run is in is left where it is", async () => {
  const { push, git, headOf } = trio();
  const was = headOf();
  const head = push("two\n");
  assert.equal(await catchUp(git, { head, beside: true, pr: FEAT }), "another run is in it");
  assert.equal(headOf(), was);
});

// A worktree branch made from main tracks main, not the pull request's branch.
test("a clean worktree whose branch tracks main is fast-forwarded from the pull request's branch", async () => {
  const { me, run, push, git, headOf } = trio();
  run(me, "branch", "-q", "--set-upstream-to=origin/main");
  const head = push("two\n");
  assert.equal(await catchUp(git, { head, beside: false, pr: FEAT }), null);
  assert.equal(headOf(), head);
});

test("after a force-push a worktree whose branch tracks main, with nothing unpushed, is moved to the new head", async () => {
  const { me, run, push, git, headOf } = trio();
  run(me, "branch", "-q", "--set-upstream-to=origin/main");
  const head = push("one, amended\n", "--amend");
  assert.equal(await catchUp(git, { head, beside: false, pr: FEAT }), null);
  assert.equal(headOf(), head);
});

test("after a force-push a worktree that never fetched the pull request's branch is left where it is, saying why", async () => {
  const { me, run, push, git, headOf } = trio();
  run(me, "branch", "-q", "--set-upstream-to=origin/main");
  run(me, "update-ref", "-d", "refs/remotes/origin/feat");
  const was = headOf();
  const head = push("one, amended\n", "--amend");
  assert.equal(await catchUp(git, { head, beside: false, pr: FEAT }), "git cannot tell whether its commits were pushed: it never fetched feat");
  assert.equal(headOf(), was);
});

test("a fork's pull request catches up from the branch's upstream, never a branch of the same name", async () => {
  const { push, git, headOf } = trio();
  const head = push("two\n");
  assert.equal(await catchUp(git, { head, beside: false, pr: { branch: "main", fork: true } }), null);
  assert.equal(headOf(), head);
});
