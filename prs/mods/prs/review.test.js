import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fill, launchOf, probeOf, isRun, stopOf, fitsRead, statusOf, opens, nearOf, readyUnseen, resultOf, DEMO_REVIEW } from "./review.js";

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
    { ok: false, reason: "The agent returned no review: no structured_output and no {out} file", session: null });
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
      for (const key of Object.keys(value)) s.properties[key] ? check(value[key], s.properties[key], `${at}.${key}`) : problems.push(`${at}: extra ${key}`);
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
