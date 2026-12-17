import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { readOf, READS, CLIS, writesSay, qaSay, cliOf, limitsSay } from "./agents.js";

// The shape `claude -p --output-format json --json-schema …` printed in probe A1 (2026-12-15), trimmed; the same literal as in review.test.js.
const CLAUDE = {
  type: "result", subtype: "success", is_error: false, result: "{\"explanation\":\"…\"}",
  session_id: "f94c365d-fe6e-4e6f-8aee-ede80bf7a1c5", structured_output: { summary: "Fine.", comments: [] },
};

// What each CLI printed in the probes of 2026-12-16 (memory/context/agent-cli-facts.md), trimmed to what a reader needs.
const ANSWER = '{"summary":"One comment, confirmed.","comments":[{"id":"c1","verdict":"confirmed"}]}';
const lines = (...objects) => objects.map((o) => JSON.stringify(o)).join("\n") + "\n";
const CODEX = lines(
  { type: "thread.started", thread_id: "01a27ff6-cbc9-7900-8732-b2777c1e0fb9" },
  { type: "turn.started" },
  { type: "item.completed", item: { id: "item_0", type: "agent_message", text: "I’ll check the repository guidance and the requested files." } },
  { type: "item.completed", item: { id: "item_1", type: "agent_message", text: ANSWER } },
  { type: "turn.completed", usage: { input_tokens: 90581, output_tokens: 1301 } },
);
const CODEX_FAILED = lines(
  { type: "thread.started", thread_id: "01a27ffa-2fbf-7273-8a00-742d8815b0e3" },
  { type: "item.completed", item: { id: "item_0", type: "error", message: "Model metadata for `no-such-model` not found. Defaulting to fallback metadata; this can degrade performance and cause issues." } },
  { type: "turn.started" },
  { type: "error", message: "The 'no-such-model' model is not supported when using Codex with a ChatGPT account." },
  { type: "turn.failed", error: { message: "The 'no-such-model' model is not supported when using Codex with a ChatGPT account." } },
);
const OPENCODE = lines(
  { type: "step_start", sessionID: "ses_d80093285ffe3K7s7y1ghWK9UH", part: { type: "step-start" } },
  { type: "tool_use", sessionID: "ses_d80093285ffe3K7s7y1ghWK9UH", part: { type: "tool", tool: "shell", state: { status: "completed" } } },
  { type: "text", sessionID: "ses_d80093285ffe3K7s7y1ghWK9UH", part: { type: "text", text: `The comment is correct: \`add()\` in \`calc.py\` subtracts. I changed no files.\n\n\`\`\`json\n${ANSWER}\n\`\`\`` } },
  { type: "step_finish", sessionID: "ses_d80093285ffe3K7s7y1ghWK9UH", part: { type: "step-finish" } },
);
const OPENCODE_FAILED = lines(
  { type: "error", sessionID: "ses_d80061ca5ffenrE92Df5osZNBI", error: { type: "provider.no-route", message: "Model unavailable: nope/no-such-model" } },
);
const COPILOT = lines(
  { type: "session.start", data: { sessionId: "1a24e568-2458-4eb8-a329-b27e616d9fe8", copilotVersion: "1.0.127" } },
  { type: "assistant.message", data: { content: "Checking calc.py.", toolRequests: [] } },
  { type: "assistant.message", data: { content: ANSWER, toolRequests: [] } },
  { type: "assistant.message", data: { content: "", toolRequests: [] } },
  { type: "result", sessionId: "1a24e568-2458-4eb8-a329-b27e616d9fe8", exitCode: 0, usage: {} },
);
const COPILOT_FAILED = lines(
  { type: "session.start", data: { sessionId: "b52bbf1f-a941-4ee0-ab3e-3066c07f1eb9" } },
  { type: "session.error", data: { errorType: "query", message: "Execution failed: Model \"no-such-model\" is not available." } },
  { type: "result", exitCode: 1, sessionId: "b52bbf1f-a941-4ee0-ab3e-3066c07f1eb9" },
);
const AGY = JSON.stringify({
  conversation_id: "72dc0259-76e8-40cb-95f7-be6f66e91c79", status: "SUCCESS", response: `Done.\n${ANSWER}\n`,
  num_turns: 2, structured_output: JSON.parse(ANSWER),
});
const AGY_FAILED = JSON.stringify({
  conversation_id: "", status: "ERROR", response: "",
  error: "invalid model selection (--model \"no-such-model\" --effort \"\"): model no-such-model is not recognized as a known model or custom model in settings",
  finished_reason: "error",
});
const GROK = JSON.stringify({
  text: `I'll check the review comment against \`calc.py\` and return the schema JSON without changing any files.\n\n${ANSWER}`,
  stopReason: "end_turn", sessionId: "69671b6c-25d8-47ea-a3fd-7ae76f9e013c", cwd: "/tmp/probe",
}, null, 2);
const GROK_FAILED = lines({ type: "error", message: "Couldn't create session: Invalid params: \"Cannot use this model: no-such-model. Available models: grok-4.7-medium\"" });

test("claude's result gives its session, its text and structured_output", () => {
  assert.deepEqual(readOf("claude", JSON.stringify(CLAUDE)), {
    session: "f94c365d-fe6e-4e6f-8aee-ede80bf7a1c5", error: null, said: "{\"explanation\":\"…\"}", answer: { summary: "Fine.", comments: [] },
  });
});

test("claude's is_error with an empty result gives the subtype", () => {
  assert.deepEqual(readOf("claude", JSON.stringify({ type: "result", subtype: "error_max_turns", is_error: true, result: "", session_id: "s1" })),
    { session: "s1", error: "error_max_turns", said: null, answer: null });
});

test("codex's output gives its thread as the session and its last message parsed", () => {
  assert.deepEqual(readOf("codex", CODEX), {
    session: "01a27ff6-cbc9-7900-8732-b2777c1e0fb9", error: null, said: ANSWER, answer: { summary: "One comment, confirmed.", comments: [{ id: "c1", verdict: "confirmed" }] },
  });
});

test("codex's failure gives its message as the error", () => {
  assert.deepEqual(readOf("codex", CODEX_FAILED), {
    session: "01a27ffa-2fbf-7273-8a00-742d8815b0e3", error: "The 'no-such-model' model is not supported when using Codex with a ChatGPT account.", said: null, answer: null,
  });
});

test("a banner line before codex's JSONL is skipped", () => {
  assert.equal(readOf("codex", `Reading prompt from stdin...\n${CODEX}`).session, "01a27ff6-cbc9-7900-8732-b2777c1e0fb9");
});

test("opencode's output gives its session and the JSON fenced in its last text", () => {
  const got = readOf("opencode", OPENCODE);
  assert.equal(got.session, "ses_d80093285ffe3K7s7y1ghWK9UH");
  assert.equal(got.error, null);
  assert.deepEqual(got.answer, { summary: "One comment, confirmed.", comments: [{ id: "c1", verdict: "confirmed" }] });
});

test("opencode's failure gives its message as the error", () => {
  assert.deepEqual(readOf("opencode", OPENCODE_FAILED), { session: "ses_d80061ca5ffenrE92Df5osZNBI", error: "Model unavailable: nope/no-such-model", said: null, answer: null });
});

test("copilot's output gives its session and its last non-empty message parsed", () => {
  assert.deepEqual(readOf("copilot", COPILOT), {
    session: "1a24e568-2458-4eb8-a329-b27e616d9fe8", error: null, said: ANSWER, answer: { summary: "One comment, confirmed.", comments: [{ id: "c1", verdict: "confirmed" }] },
  });
});

test("copilot's failure gives its message as the error", () => {
  assert.deepEqual(readOf("copilot", COPILOT_FAILED), {
    session: "b52bbf1f-a941-4ee0-ab3e-3066c07f1eb9", error: "Execution failed: Model \"no-such-model\" is not available.", said: null, answer: null,
  });
});

test("agy's output gives its conversation as the session and its structured_output", () => {
  assert.deepEqual(readOf("agy", AGY), {
    session: "72dc0259-76e8-40cb-95f7-be6f66e91c79", error: null, said: `Done.\n${ANSWER}`, answer: { summary: "One comment, confirmed.", comments: [{ id: "c1", verdict: "confirmed" }] },
  });
});

test("agy's failure gives its message as the error and no session", () => {
  assert.deepEqual(readOf("agy", AGY_FAILED), {
    session: null, error: "invalid model selection (--model \"no-such-model\" --effort \"\"): model no-such-model is not recognized as a known model or custom model in settings", said: null, answer: null,
  });
});

test("grok's output gives its session and the JSON after its prose", () => {
  const got = readOf("grok", GROK);
  assert.equal(got.session, "69671b6c-25d8-47ea-a3fd-7ae76f9e013c");
  assert.equal(got.error, null);
  assert.deepEqual(got.answer, { summary: "One comment, confirmed.", comments: [{ id: "c1", verdict: "confirmed" }] });
});

test("grok's failure gives its message as the error", () => {
  assert.deepEqual(readOf("grok", GROK_FAILED), {
    session: null, error: "Couldn't create session: Invalid params: \"Cannot use this model: no-such-model. Available models: grok-4.7-medium\"", said: null, answer: null,
  });
});

test("text reads a bare JSON stdout as the answer and has no session", () => {
  assert.deepEqual(readOf("text", `${ANSWER}\n`), { session: null, error: null, said: ANSWER, answer: { summary: "One comment, confirmed.", comments: [{ id: "c1", verdict: "confirmed" }] } });
  assert.deepEqual(readOf("text", "I could not do it.\n"), { session: null, error: null, said: "I could not do it.", answer: null });
});

test("an unknown format says its name", () => {
  assert.deepEqual(readOf("aider", "{}"), { session: null, error: "the agent's output format \"aider\" is unknown", said: null, answer: null });
});

test("null stdout gives four nulls for every reader", () => {
  for (const reads of READS) assert.deepEqual(readOf(reads, null), { session: null, error: null, said: null, answer: null }, reads);
});

test("claude's preset is today's commands", () => {
  const { label, short, agent, reads, readOnly, review, triage, fix, resume } = CLIS.claude;
  assert.deepEqual({ label, short, agent, reads, readOnly, review, triage, fix, resume }, {
    label: "Claude Code", short: "Claude", agent: ["claude"], reads: "claude", readOnly: true,
    review: ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}"],
    triage: ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}", "--tools", "Read,Grep,Glob", "--allowedTools", "Read,Grep,Glob"],
    fix: ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}"],
    resume: ["claude", "--resume", "{session}"],
  });
});

// Each flag refused a file write in the probes of 2026-12-16; `claude -p` denies anything that would ask, so its review needs none.
const READ_ONLY = { claude: "--allowedTools", codex: "read-only", opencode: "plan", copilot: "--deny-tool=write", grok: "read_file,grep,list_dir" };

test("a read-only preset carries its flag on review and triage", () => {
  for (const [name, preset] of Object.entries(CLIS)) {
    if (!preset.readOnly) continue;
    assert.ok(preset.triage.includes(READ_ONLY[name]), `${name} triage`);
    if (name !== "claude") assert.ok(preset.review.includes(READ_ONLY[name]), `${name} review`);
  }
});

test("every preset has a qa command that carries no read-only flag", () => {
  for (const [name, preset] of Object.entries(CLIS)) {
    assert.ok(Array.isArray(preset.qa) && preset.qa.length, `${name} qa`);
    if (name !== "claude") assert.ok(!preset.qa.includes(READ_ONLY[name]), `${name} qa`);
  }
});

// Headless copilot denies the shell unless a flag allows it; with this one it ran the test in the probe of 2026-12-17.
test("copilot's qa command allows the shell and nothing wider", () => {
  assert.deepEqual(CLIS.copilot.qa, ["copilot", "--output-format", "json", "--allow-tool=shell"]);
});

test("the QA question names the pull request and the CLI", () => {
  assert.equal(qaSay("codex", 12), "QA runs the code of #12 and its commands in the worktree, and reads text others wrote: Codex is not held to read-only");
});

test("the presets are the six names", () => {
  assert.deepEqual(Object.keys(CLIS), ["claude", "codex", "opencode", "copilot", "agy", "grok"]);
});

test("every preset's reads names a reader", () => {
  for (const [name, preset] of Object.entries(CLIS)) assert.ok(READS.includes(preset.reads), name);
});

test("a CLI with no read-only mode is named in the warning", () => {
  assert.equal(writesSay("grok", "triage"), "Grok has no read-only mode: this triage can edit files and run commands in the worktree, and it reads text others wrote");
});

test("an unknown cli is named as typed", () => {
  assert.equal(writesSay("x", "review"), "x has no read-only mode: this review can edit files and run commands in the worktree, and it reads text others wrote");
});

test("a claude path is claude", () => {
  assert.equal(cliOf(["/opt/homebrew/bin/claude", "-p"]), "claude");
});

test("codex exec is codex", () => {
  assert.equal(cliOf(["codex", "exec"]), "codex");
});

test("an unknown program is its own name", () => {
  assert.equal(cliOf(["/usr/bin/aider"]), "aider");
});

test("claude's question is today's", () => {
  assert.equal(limitsSay("claude", { names: ["Session (5h) 84%"], age: "3 min ago" }), "Claude limits: Session (5h) 84% (3 min ago)");
});

test("codex's names Codex", () => {
  assert.equal(limitsSay("codex", { names: ["30 days 91%", "Week 80%"], age: "1m ago" }), "Codex limits: 30 days 91%, Week 80% (1m ago)");
});

test("no prs file but agents.js names the claude program", () => {
  const dir = new URL(".", import.meta.url);
  // config.js is the person's own settings (git-ignored), where naming a program is the point.
  const files = readdirSync(dir).filter((f) => f.endsWith(".js") && !["agents.js", "config.js", "config.example.js"].includes(f) && !f.endsWith(".test.js"));
  const naming = files.filter((f) => /["'`]claude["'`]/.test(readFileSync(new URL(f, dir), "utf8")));
  assert.deepEqual(naming, [], `name the claude program only in agents.js: ${naming.join(", ")}`);
});
