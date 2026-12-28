// The agent review's contract: the command it runs, the answer it reads back, and what the list says about a run.
// Imports neither `herdr` nor `gpui-kit`, so its rules run under node.
import { readOf, READS_BEFORE, writesSay, qaSay, limitsSay } from "./agents.js";

// Each `{name}` of `vars` becomes its value; other braces stay (a schema or a prompt has its own).
// One argv element in, one out: a title or URL cannot split into more arguments.
export function fill(text, vars) {
  return text.replace(/\{(\w+)\}/g, (all, name) => (Object.hasOwn(vars, name) ? String(vars[name]) : all));
}

// Starts the agent in the background and returns at once: `exec` is capped at 10 minutes and dies with its copy.
// `set -m` puts the run in its own process group, so it outlives the dialog, a reload and the app (probe A1).
// It runs under bash: dash (Linux's `sh`) turns `set -m` off without a terminal, leaving the run in the app's group.
// `code` is renamed into place, so it is never read half-written.
export const LAUNCH = `dir=$1; shift
set -m
( "$@" < "$dir/prompt.txt" > "$dir/stdout.json" 2> "$dir/stderr.txt"
  echo $? > "$dir/code.tmp" && mv "$dir/code.tmp" "$dir/code" ) < /dev/null > /dev/null 2>&1 &
echo $! > "$dir/pid"`;

export function launchOf(dir, argv) {
  return { cmd: "bash", args: ["-c", LAUNCH, "bash", dir, ...argv] };
}

// A run's subshell keeps the launcher's arguments, its folder among them: `ps` names them, empty when the pid is gone.
export const probeOf = (pid) => ({ cmd: "ps", args: ["-ww", "-o", "args=", "-p", String(pid)] });

// Whether `ps` output names the run in `dir`. A pid reused by another process (after a reboot) does not,
// and neither does a run whose folder only starts with `dir`.
export function isRun(ps, dir) {
  return ` ${String(ps ?? "").replace(/\s+/g, " ").trim()} `.includes(` ${dir} `);
}

// Kills the run's process group: `set -m` made the subshell its leader, so the agent goes with it.
export const stopOf = (pid) => ({ cmd: "kill", args: ["--", `-${pid}`] });

// `readTextFile` reads at most 1 MiB of UTF-8, so a longer diff could not be read back by the review dialog.
export function fitsRead(text) {
  let bytes = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0);
    bytes += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return bytes <= 1024 * 1024;
}

const parsed = (text) => { try { return JSON.parse(text); } catch { return null; } };
const lastLine = (text) => String(text ?? "").split("\n").map((l) => l.trim()).filter(Boolean).pop() ?? "";
const SEVERITY = ["blocking", "should-fix", "nit"];
const CONFIDENCE = ["confirmed", "plausible"];
const VERDICT = ["approve", "request-changes", "comment"];
const text = (v) => (typeof v === "string" ? v : "");
const placed = (x) => x && typeof x === "object" && typeof x.path === "string" && Number.isInteger(x.line) && x.line >= 1;

// The trust boundary: the agent's answer, checked once. Nothing downstream re-checks its shape.
function reviewOf(answer) {
  if (!answer || typeof answer !== "object") return { reason: "The agent's review is not a JSON object" };
  for (const field of ["explanation", "summary", "body"]) if (typeof answer[field] !== "string") return { reason: `The agent's review has no ${field}` };
  if (!VERDICT.includes(answer.verdict)) return { reason: `The agent's verdict is ${JSON.stringify(answer.verdict)}, not approve, request-changes or comment` };
  for (const field of ["findings", "pointers"]) if (!Array.isArray(answer[field])) return { reason: `The agent's ${field} are not a list` };
  const findings = answer.findings.filter(placed).map((f, n) => ({
    id: `f${n}`, severity: SEVERITY.includes(f.severity) ? f.severity : "should-fix", confidence: CONFIDENCE.includes(f.confidence) ? f.confidence : "plausible",
    path: f.path, line: f.line, title: text(f.title), analysis: text(f.analysis), comment: text(f.comment),
  }));
  const pointers = answer.pointers.filter(placed).map((p, n) => ({
    id: `p${n}`, path: p.path, line: p.line, title: text(p.title) || text(p.reason).slice(0, 60).trimEnd(), reason: text(p.reason),
  }));
  const unreadable = answer.findings.length - findings.length + answer.pointers.length - pointers.length;
  return { review: { explanation: answer.explanation, summary: answer.summary, verdict: answer.verdict, body: answer.body, findings, pointers }, unreadable };
}

// A finished run's files (strings, or null when absent) read into the agent's answer, or the reason there is none.
// `none` is the reason when the agent finished without an answer; each run kind names what it expected.
// `meta` is the run's meta.json, which names its output format (`reads`).
export function answerOf({ code, stdout, stderr, out, meta }, none = "The agent returned no review: none in its output and no {out} file") {
  const reads = parsed(meta)?.reads ?? READS_BEFORE;
  const { session, error, said, answer: given } = readOf(reads, stdout);
  const exit = String(code ?? "").trim();
  if (exit !== "0") return { ok: false, reason: error || said || lastLine(stderr) || `the agent exited with ${exit || "no code"}`, session };
  if (error) return { ok: false, reason: error, session };
  const answer = given ?? parsed(out);
  if (!answer) return { ok: false, reason: none, session };
  return { ok: true, answer, session };
}

// A finished run's files read into the review, or the reason there is none.
export function resultOf(files) {
  const got = answerOf(files);
  if (!got.ok) return got;
  const { review, unreadable, reason } = reviewOf(got.answer);
  return review ? { ok: true, review, session: got.session, unreadable } : { ok: false, reason, session: got.session };
}

// `<1m`, `4m`, `2h`: how long ago, or for how long.
export function spanOf(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h`;
}

export const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
export const firstLine = (text) => String(text ?? "").split("\n").find((l) => l.trim())?.trim() ?? "";

// What the list says about a pull request's agent review: a glyph and count on the row, words on its detail.
// `entry` is its `prs.reviews` entry, with `posted` from `prs.drafts` added by the caller.
export function statusOf(entry, now) {
  if (!entry) return null;
  if (entry.status === "running") {
    const span = spanOf(now - entry.started);
    return { glyph: "spinner", count: span, color: "dim", tip: `Agent review running for ${span}`, line: `Agent review running · ${span}`, action: "Open review" };
  }
  if (entry.status === "failed") {
    const said = `Agent review failed: ${firstLine(entry.reason) || "no reason given"}`;
    return { glyph: "alert", count: "agent", color: "ansi1", tip: said, line: said, action: "Try again" };
  }
  if (entry.posted) {
    const said = `Agent review posted ${spanOf(now - entry.posted.at)} ago`;
    return { glyph: "check", count: null, color: "dim", tip: said, line: said, action: "Open review" };
  }
  const { findings = 0, pointers = 0, unreadable = 0 } = entry.counts ?? {};
  const unread = unreadable ? ` · ${plural(unreadable, "item")} unreadable, left out` : "";
  return {
    glyph: "pen", count: String(findings), color: "accent",
    tip: `Agent review ready: ${plural(findings, "finding")}, ${plural(pointers, "pointer")}`,
    line: `Agent review ready · ${plural(findings, "finding")} · ${plural(pointers, "pointer")} · reviewed ${String(entry.head ?? "").slice(0, 7)} ${spanOf(now - entry.finished)} ago${unread}`,
    action: "Open review",
  };
}

// Whether ⇧R on a row opens the review dialog (a run to follow, or a review to read) rather than starting a run.
// Stopping a running review happens in that dialog, where its elapsed time and commit are in view.
export const opens = (entry) => entry?.status === "running" || entry?.status === "ready";

// Same rule as `levelOf` in limits/mods/limits/usage.js; a change there needs this one too.
const near = (l) => Math.round(l.percent * 10) / 10 >= 80 || (typeof l.severity === "string" && l.severity !== "normal");

// Same rule as `paceOf` in limits/mods/limits/usage.js; a change there needs this one too.
function paceOf(limit, now) {
  const left = limit.resetsAt == null ? NaN : limit.resetsAt - now;
  if (!(limit.window > 0) || !(left > 0) || left > limit.window) return null;
  return Math.round((1 - left / limit.window) * 1000) / 10;
}

// Same rule as `runOutOf` and `MIN_PACE` in limits/mods/limits/usage.js; a change there needs this one too.
const MIN_PACE = 5;
function runOutOf(limit, at) {
  const pace = paceOf(limit, at);
  if (pace == null || pace < MIN_PACE || !(limit.percent > 0) || limit.percent >= 100) return null;
  const gone = limit.window - (limit.resetsAt - at);
  const out = Math.round(at + (gone * (100 - limit.percent)) / limit.percent);
  return out < limit.resetsAt ? out : null;
}

// Same words as `stampOf` in limits/mods/limits/usage.js; a change there needs this one too.
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n) => String(n).padStart(2, "0");
function stampOf(ms) {
  const d = new Date(ms);
  return `${DAYS[d.getDay()]} ${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// How far past even pace, in points, a limit under 80% must be to be named. prs's own margin: limits draws the tick only.
const AHEAD = 10;

// The limits of the CLI the command runs near or past their cap in `limits.data`, or well ahead of even pace at the time
// of the look (with when they run out at that rate, else the even pace), with how old that look is; null when none or no data.
export function nearOf(limits, now) {
  const seen = limits?.got ?? limits?.at;
  const at = seen ?? now;
  const said = (l) => {
    const percent = Math.round(l.percent);
    if (near(l)) return `${l.name} ${percent}%`;
    const pace = l.resetsAt > now ? paceOf(l, at) : null;
    if (pace == null || percent - pace < AHEAD) return null;
    const out = runOutOf(l, at);
    return out != null && out > now ? `${l.name} ${percent}%, runs out ${stampOf(out)} at this rate` : `${l.name} ${percent}%, ahead of even pace ${Math.round(pace)}%`;
  };
  const names = (limits?.limits ?? []).map(said).filter(Boolean);
  if (!names.length) return null;
  return { names, age: seen ? `${spanOf(now - seen)} ago` : "age unknown" };
}

// The runs started from the list: ⇧R an agent review, ⇧F an address review (its triage), ⇧Q a QA run. `again` says what
// the second key does after a question; after any other question it starts the run. `writes`, when given, is the
// question before a run whose command is not read-only.
export const STARTS = {
  review: {
    letter: "R", run: "review", starts: "starts the review", again: { "review-tree": "reviews anyway", "review-stop": "stops it" },
    doing: () => "Reviewing",
    redo: (n, number) => `Re-run the review of #${number}? ${n} ${n === 1 ? "draft is" : "drafts are"} set aside for it, to decide again; undecided findings and dropped drafts are not carried over`,
  },
  address: {
    letter: "F", run: "triage", starts: "starts the triage", again: { "address-stop": "stops it", "address-aside": "re-runs the triage" },
    doing: (entry) => (entry.kind === "fix" ? "Fixing" : "Triaging"),
    redo: (n, number) => `Re-run the triage of #${number}? ${n} ${n === 1 ? "decision carries" : "decisions carry"} over, marked to check again`,
  },
  qa: {
    letter: "Q", run: "QA run", starts: "starts QA", again: { "qa-tree": "runs QA anyway", "qa-stop": "stops it", "qa-aside": "re-runs QA" },
    doing: () => "Running QA on",
    redo: (n, number) => `Re-run QA of #${number}? ${n} ${n === 1 ? "step you added to the review is" : "steps you added to the review are"} forgotten`,
    writes: qaSay,
  },
};

// What a start of `name` does next, one question at a time: stop the run already going, then confirm a re-run, a CLI
// with no read-only mode, a CLI near its limits; else go. `ok` holds the questions already confirmed; `redo` counts what
// a re-run sets aside or carries over. `cli` is the program the command runs, and `limits` that program's entry in
// `limits.data`.
export function startOf(name, { entry, ok = {}, redo = 0, number, now, readOnly, cli, limits }) {
  const start = STARTS[name];
  if (entry?.status === "running") return ok[`${name}-stop`] ? { stop: true } : { ask: `${name}-stop`, say: `${start.doing(entry)} #${number} · ${spanOf(now - entry.started)}. Stop it?` };
  if (redo && !ok[`${name}-aside`]) return { ask: `${name}-aside`, say: start.redo(redo, number) };
  if (!readOnly && !ok[`${name}-writes`]) return { ask: `${name}-writes`, say: start.writes ? start.writes(cli, number) : writesSay(cli, start.run) };
  const near = nearOf(limits, now);
  if (near && !ok[name]) return { ask: name, say: limitsSay(cli, near) };
  return { go: true };
}

// Moves a reused worktree to `head` when that loses nothing. Null when it is there now, else why it was left alone.
// `pr` is the pull request's `branch` (`headRefName`) and `fork`: the fetch takes that branch from the worktree
// branch's remote, never `branch.<b>.merge`, which is main for a branch made from main. A fork's `headRefName` names
// no branch of that remote, so a fork's worktree fetches its upstream, the one `wt switch pr:N` set.
export async function catchUp(git, { head, beside, pr }) {
  if (beside) return "another run is in it";
  const said = async (args) => { const r = await git(args); return r?.code === 0 ? r.stdout.trim() : null; };
  const branch = await said(["symbolic-ref", "-q", "--short", "HEAD"]);
  if (!branch) return "it has no branch checked out";
  if ((await said(["status", "--porcelain"])) !== "") return "it has uncommitted changes";
  const remote = await said(["config", `branch.${branch}.remote`]);
  const merge = pr.fork ? await said(["config", `branch.${branch}.merge`]) : `refs/heads/${pr.branch}`;
  if (!remote || !merge) return "its branch has no upstream";
  const pushed = pr.fork ? "@{upstream}" : `refs/remotes/${remote}/${pr.branch}`;
  const ahead = await said(["rev-list", "--count", `${pushed}..HEAD`]);   // before the fetch
  if ((await said(["fetch", remote, merge])) === null) return "the fetch failed";
  const fits = (await git(["merge-base", "--is-ancestor", "HEAD", head]))?.code;   // 0 behind it, 1 diverged, else unknown commit
  if (fits !== 0 && fits !== 1) return "the fetch did not bring that commit";
  if (fits === 1 && ahead === null) return `git cannot tell whether its commits were pushed: it never fetched ${pr.fork ? "its upstream" : pr.branch}`;
  if (fits === 1 && ahead !== "0") return "it has commits that were not pushed";
  await git(fits === 0 ? ["merge", "--ff-only", head] : ["reset", "--keep", head]);
  return (await said(["rev-parse", "HEAD"])) === head ? null : "git could not move it";
}

// Ready reviews whose dialog has not been opened since they finished: they count on the Dock badge.
export function readyUnseen(reviews, drafts) {
  return Object.entries(reviews ?? {}).filter(([url, r]) => r.status === "ready" && r.finished > (drafts?.[url]?.opened ?? 0)).length;
}

// What `claude -p` prints for the demo pull request #1; its on-diff findings sit inside `DEMO_PATCH` (drafts.js).
export const DEMO_REVIEW = {
  type: "result",
  session_id: "demo",
  structured_output: {
    explanation: "This changes when an order counts as **settled**. Before, an order was settled as soon as it was paid. Now it also has to have less than 100 in refunds.\n\n"
      + "The cart's total is computed with `reduce` and rounded to two decimals, so prices with long fractions no longer show as `19.999999`.",
    summary: "The settled rule is the change that matters, and it has one bug: pending refunds count as if they were paid out. The cart change breaks on an empty cart. The rest is small.",
    verdict: "request-changes",
    body: "Thanks, the new rule reads much clearer than the old query. Two things before this can go in: pending refunds, and the empty cart. Details inline.",
    findings: [
      { severity: "blocking", confidence: "confirmed", path: "app/models/order.rb", line: 41, title: "A pending refund makes the order unsettled",
        analysis: "`refunds.sum(:amount)` sums every refund, including ones still `pending`. A refund that is requested but not paid out pushes the total past 100, so `settled?` turns false and `SettleJob` skips the order until the refund clears.",
        comment: "Should this count only refunds that went through? Something like:\n\n```ruby\nrefunds.completed.sum(:amount) < 100\n```" },
      { severity: "should-fix", confidence: "confirmed", path: "app/models/cart.rb", line: 16, title: "An empty cart raises on total",
        analysis: "`[].reduce(:+)` is `nil`, so `.round(2)` raises `NoMethodError` for a cart with no items. The old `sum` returned 0.",
        comment: "What happens on an empty cart? `reduce(:+)` gives `nil` there. `items.sum(&:price).round(2)` keeps the 0." },
      { severity: "nit", confidence: "plausible", path: "app/models/order.rb", line: 88, title: "The paid scope is defined twice",
        analysis: "`scope :paid` already exists at line 88; the query in `settled?` repeats it.",
        comment: "Could `settled?` use the `paid` scope from line 88?" },
    ],
    pointers: [
      { path: "app/jobs/settle_job.rb", line: 12, title: "Runs once per paid order", reason: "Calls `settled?` for every paid order: the new `refunds` query now runs once per order." },
      { path: "db/migrate/20261201_add_state_to_orders.rb", line: 7, title: "Default state of existing rows", reason: "Existing rows get `paid` as their default state. Check that matches what is in production." },
    ],
  },
};

// Lines around the demo review's off-diff finding and pointers, which a real review reads from the worktree.
export const DEMO_FILES = {
  "app/models/order.rb": { from: 86, lines: ["  def refundable?", "    settled? && created_at > 30.days.ago", "  scope :paid, -> { where(state: :paid) }", "  end", ""] },
  "app/jobs/settle_job.rb": { from: 10, lines: ["  def perform", "    Order.paid.find_each do |order|", "      order.settle! if order.settled?", "    end", "  end"] },
  "db/migrate/20261201_add_state_to_orders.rb": { from: 5, lines: ["  def change", "    add_column :orders, :state, :string,", "      null: false, default: \"paid\"", "  end", "end"] },
};

const LOADED = Date.now();

// `prs.reviews` for the demo rows: #1 ready, #2 running, #8 failed.
export const DEMO_REVIEWS = {
  "https://example.com/pr/1": { run: "1", dir: null, worktree: null, head: "c1a2b3c4d5e6", started: LOADED - 20 * 60000, finished: LOADED - 12 * 60000, pid: 0, status: "ready", session: "demo", counts: { findings: 3, pointers: 2, unreadable: 1 } },
  "https://example.com/pr/2": { run: "2", dir: null, worktree: null, head: "c2", started: LOADED - 4 * 60000, pid: 0, status: "running" },
  "https://example.com/pr/8": { run: "8", dir: null, worktree: null, head: "c8", started: LOADED - 9 * 60000, finished: LOADED - 2 * 60000, pid: 0, status: "failed", reason: "claude: not signed in", session: null },
};
