// The agent CLIs a headless run can start: how each one's output reads back.
// Imports nothing, so its rules run under node. The shapes come from real runs (memory/context/agent-cli-facts.md).

const parsed = (text) => { try { return JSON.parse(text); } catch { return null; } };
const object = (v) => (v && typeof v === "object" ? v : null);
const string = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
const jsonl = (stdout) => String(stdout ?? "").split("\n").map(parsed).filter(object);
const last = (list) => list[list.length - 1] ?? null;

// The JSON an agent answered with: all of its text, else the last ```json block, else from its first `{` to its last `}`.
// Agents with no schema flag put a sentence before the answer.
function jsonIn(text) {
  if (text == null) return null;
  const fenced = last([...text.matchAll(/```(?:json)?\s*\n([\s\S]*?)\n\s*```/g)])?.[1];
  const braced = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  for (const candidate of [text, fenced, braced]) {
    const got = candidate ? object(parsed(candidate)) : null;
    if (got) return got;
  }
  return null;
}

const NOTHING = { session: null, error: null, said: null, answer: null };

// Each reader takes a run's stdout (a string or null) and returns { session, error, said, answer }, each null when absent.
const READERS = {
  claude(stdout) {
    const o = object(parsed(stdout));
    if (!o) return NOTHING;
    const said = string(o.result);
    return {
      session: string(o.session_id),
      error: o.is_error ? said || string(o.subtype) || "the agent reported an error" : null,
      said,
      answer: o.structured_output ?? null,
    };
  },
  codex(stdout) {
    const events = jsonl(stdout);
    const said = string(last(events.filter((e) => e.item?.type === "agent_message"))?.item.text);
    const failed = last(events.filter((e) => e.type === "turn.failed" || e.type === "error"));
    return {
      session: string(events.find((e) => e.type === "thread.started")?.thread_id),
      error: failed ? string(failed.error?.message ?? failed.message) ?? "the agent reported an error" : null,
      said,
      answer: jsonIn(said),
    };
  },
  opencode(stdout) {
    const events = jsonl(stdout);
    const said = string(last(events.filter((e) => e.type === "text"))?.part?.text);
    const failed = last(events.filter((e) => e.type === "error"));
    return {
      session: string(events.find((e) => e.sessionID)?.sessionID),
      error: failed ? string(failed.error?.message ?? failed.error?.data?.message) ?? "the agent reported an error" : null,
      said,
      answer: jsonIn(said),
    };
  },
  copilot(stdout) {
    const events = jsonl(stdout);
    const said = string(last(events.filter((e) => e.type === "assistant.message" && string(e.data?.content)))?.data.content);
    const failed = last(events.filter((e) => e.type === "session.error"));
    return {
      session: string(events.find((e) => e.type === "result")?.sessionId) ?? string(events.find((e) => e.type === "session.start")?.data?.sessionId),
      error: failed ? string(failed.data?.message) ?? "the agent reported an error" : null,
      said,
      answer: jsonIn(said),
    };
  },
  agy(stdout) {
    const o = object(parsed(stdout));
    if (!o) return NOTHING;
    return {
      session: string(o.conversation_id),
      error: o.status === "ERROR" ? string(o.error) ?? "the agent reported an error" : null,
      said: string(o.response),
      answer: o.structured_output ?? null,
    };
  },
  grok(stdout) {
    const o = object(parsed(stdout)) ?? last(jsonl(stdout));
    if (!o) return NOTHING;
    const said = string(o.text);
    return {
      session: string(o.sessionId),
      error: o.type === "error" ? string(o.message) ?? "the agent reported an error" : null,
      said,
      answer: jsonIn(said),
    };
  },
  text(stdout) {
    if (stdout == null) return NOTHING;
    return { session: null, error: null, said: last(String(stdout).split("\n").map((l) => l.trim()).filter(Boolean)), answer: jsonIn(String(stdout)) };
  },
};

export const READS = Object.keys(READERS);

// The output format of a run whose meta.json names none: every run started before formats were recorded was Claude's.
export const READS_BEFORE = "claude";

// One preset per CLI: `label` names it in the write-access question, `short` in the limits question, `agent` is the hand-off's argv,
// and `review`, `triage`, `fix` and `qa` are the headless runs' commands.
// `readOnly` is true when `review` and `triage` carry the CLI's own read-only flag. A preset sets no model where the CLI has a default.
// Codex's `workspace-write` sandbox keeps a worktree's `.git` read-only, so its fix run, which must commit, runs unsandboxed
// (`danger-full-access`); requests for approval are still refused (2026-12-16).
// Antigravity ignores stdin, so its prompt goes in as an argument. Its read-only candidates (`--mode plan`, `--sandbox`)
// refused a write but also left the answer empty, so it runs without one and asks a second key (2026-12-16).
// Grok's `--permission-mode plan` put the answer in a plan instead of its text, so it gets read-only tools instead.
// A QA run must run the pull request's tests and scripts: `qa` is the least privileged argv that ran a shell command
// headless in the probe of 2026-12-17, else the `fix` argv. Headless Copilot denies the shell unless allowed, so its
// `qa` pre-approves shell commands only (`--allow-tool=shell`, re-probed 2026-12-17); Grok was not probed (usage limit).
const CLAUDE_RUN = ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}"];
const CLAUDE_READ = [...CLAUDE_RUN, "--tools", "Read,Grep,Glob", "--allowedTools", "Read,Grep,Glob"];
const CODEX_RUN = ["codex", "exec", "--json", "--output-schema", "{schemaFile}", "-o", "{out}"];
const AGY_RUN = ["agy", "-p", "{prompt}", "--output-format", "json", "--json-schema", "{schemaFile}"];

export const DEFAULT_CLI = "claude";

export const CLIS = {
  claude: {
    label: "Claude Code", short: "Claude", agent: ["claude"], reads: "claude", readOnly: true,
    review: CLAUDE_READ, triage: CLAUDE_READ, fix: CLAUDE_RUN, qa: CLAUDE_RUN,
    resume: ["claude", "--resume", "{session}"],
  },
  codex: {
    label: "Codex", short: "Codex", agent: ["codex"], reads: "codex", readOnly: true,
    review: [...CODEX_RUN, "-s", "read-only", "-"], triage: [...CODEX_RUN, "-s", "read-only", "-"], fix: [...CODEX_RUN, "-s", "danger-full-access", "-"],
    qa: [...CODEX_RUN, "-s", "workspace-write", "-"],
    resume: ["codex", "resume", "{session}"],
  },
  opencode: {
    label: "opencode", short: "opencode", agent: ["opencode"], reads: "opencode", readOnly: true,
    review: ["opencode", "run", "--format", "json", "--agent", "plan"], triage: ["opencode", "run", "--format", "json", "--agent", "plan"], fix: ["opencode", "run", "--format", "json"], qa: ["opencode", "run", "--format", "json"],
    resume: ["opencode", "--session", "{session}"],
  },
  copilot: {
    label: "GitHub Copilot", short: "Copilot", agent: ["copilot"], reads: "copilot", readOnly: true,
    review: ["copilot", "--output-format", "json", "--deny-tool=write", "--deny-tool=shell"], triage: ["copilot", "--output-format", "json", "--deny-tool=write", "--deny-tool=shell"], fix: ["copilot", "--output-format", "json"], qa: ["copilot", "--output-format", "json", "--allow-tool=shell"],
    resume: ["copilot", "--resume={session}"],
  },
  agy: {
    label: "Antigravity", short: "Antigravity", agent: ["agy"], reads: "agy", readOnly: false,
    review: AGY_RUN, triage: AGY_RUN, fix: AGY_RUN, qa: AGY_RUN,
    resume: ["agy", "--conversation", "{session}"],
  },
  grok: {
    label: "Grok", short: "Grok", agent: ["grok"], reads: "grok", readOnly: true,
    review: ["grok", "--output-format", "json", "--tools", "read_file,grep,list_dir", "-p"], triage: ["grok", "--output-format", "json", "--tools", "read_file,grep,list_dir", "-p"], fix: ["grok", "--output-format", "json", "-p"], qa: ["grok", "--output-format", "json", "-p"],
    resume: ["grok", "--resume={session}"],
  },
};

export function readOf(reads, stdout) {
  if (!Object.hasOwn(READERS, reads)) return { ...NOTHING, error: `the agent's output format "${reads}" is unknown` };
  return READERS[reads](stdout);
}

// The second-key question before a review or triage that runs without a read-only mode.
export function writesSay(cli, run) {
  return `${CLIS[cli]?.label ?? cli} has no read-only mode: this ${run} can edit files and run commands in the worktree, and it reads text others wrote`;
}

// The second-key question before every QA run whose command is not held to read-only: it runs the pull request's code.
export function qaSay(cli, number) {
  return `QA runs the code of #${number} and its commands in the worktree, and reads text others wrote: ${CLIS[cli]?.label ?? cli} is not held to read-only`;
}

const program = (path) => String(path ?? "").split("/").pop();

// Which CLI an argv runs, by its program's name: a command of your own running claude is Claude's, whatever `cli` says.
// The name is the key of that CLI's entry in `limits.data`.
export function cliOf(argv) {
  const name = program(argv?.[0]);
  return Object.keys(CLIS).find((cli) => program(CLIS[cli].agent[0]) === name) ?? name;
}

// The question before a run whose CLI is near its plan limits.
export function limitsSay(cli, near) {
  return `${CLIS[cli]?.short ?? cli} limits: ${near.names.join(", ")} (${near.age})`;
}
