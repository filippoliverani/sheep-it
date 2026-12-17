// The QA run's contract: the answer it reads back, what the list says about a run, and the steps the person adds to the
// agent review's body. Imports neither `herdr` nor `gpui-kit`, so its rules run under node.
import { answerOf, spanOf, plural, firstLine } from "./review.js";
import { short } from "./address.js";

const STATUSES = ["pass", "fail", "blocked"];
// The dialog's groups, in the order the reviewer needs them; the label also heads a step in the note.
const GROUPS = [["fail", "Failed"], ["blocked", "Blocked"], ["pass", "Passed"]];
const LABEL = Object.fromEntries(GROUPS);
const text = (v) => (typeof v === "string" ? v : "");
const known = (sha) => typeof sha === "string" && sha !== "";

// Whether the worktree's commit changed while the run ran. A commit git could not read is not known, so no move is claimed.
export function movedOf(entry) {
  const { at, ended } = entry ?? {};
  return known(at) && known(ended) && at !== ended ? { from: short(at), to: short(ended) } : null;
}

// The trust boundary: the agent's answer, checked once. Nothing downstream re-checks its shape.
function reportOf(answer) {
  if (!answer || typeof answer !== "object") return { reason: "The agent's QA report is not a JSON object" };
  if (typeof answer.summary !== "string") return { reason: "The agent's QA report has no summary" };
  if (!Array.isArray(answer.steps)) return { reason: "The agent's steps are not a list" };
  // run-qa writes its statuses upper-case.
  const readable = answer.steps
    .map((s) => (s && typeof s === "object" ? { ...s, status: text(s.status).toLowerCase() } : null))
    .filter((s) => s && text(s.title).trim() && STATUSES.includes(s.status));
  const steps = readable.map((s, n) => ({ id: `s${n}`, title: s.title, expected: text(s.expected), status: s.status, evidence: text(s.evidence) }));
  return { report: { summary: answer.summary, steps }, unreadable: answer.steps.length - steps.length };
}

// A finished run's files read into the QA report, or the reason there is none.
export function qaResultOf(files) {
  const got = answerOf(files, "The agent returned no QA report: none in its output and no {out} file");
  if (!got.ok) return got;
  const { report, unreadable, reason } = reportOf(got.answer);
  return report ? { ok: true, report, unreadable, session: got.session } : { ok: false, reason, session: got.session };
}

export function countsOf(report) {
  const count = (status) => report.steps.filter((s) => s.status === status).length;
  return { passed: count("pass"), failed: count("fail"), blocked: count("blocked") };
}

// What the list says about a pull request's QA run, in the shape `statusOf` returns. The mark is the worst result,
// whether or not the worktree moved: the words say that.
export function qaStatusOf(entry, now) {
  if (!entry) return null;
  if (entry.status === "running") {
    const span = spanOf(now - entry.started);
    return { glyph: "spinner", count: null, color: "dim", tip: `QA running for ${span}`, line: `QA running · ${span}`, action: "Open QA" };
  }
  if (entry.status === "failed") {
    const said = `QA failed: ${firstLine(entry.reason) || "no reason given"}`;
    return { glyph: "alert", count: null, color: "ansi1", tip: said, line: said, action: "Try again" };
  }
  const { passed = 0, failed = 0, blocked = 0, unreadable = 0 } = entry.counts ?? {};
  const mark = failed ? { mark: "✗", count: String(failed), color: "ansi1" }
    : blocked ? { mark: "–", count: String(blocked), color: "ansi3" }
      : { mark: "✓", count: null, color: "ansi2" };
  const results = [passed && `${passed} passed`, failed && `${failed} failed`, blocked && `${blocked} blocked`].filter(Boolean);
  const tally = results.length ? results : ["no steps"];
  const after = [unreadable && `${plural(unreadable, "step")} unreadable, left out`, movedOf(entry) && "worktree moved during the run"].filter(Boolean);
  const ran = `ran ${short(entry.head)} ${spanOf(now - entry.finished)} ago`;
  return {
    glyph: "mark", ...mark,
    tip: ["QA ready", ...tally, ...after].join(" · "),
    line: ["QA ready", ...tally, ran, ...after].join(" · "),
    action: "Open QA",
  };
}

// Whether ⇧Q on a row opens the QA dialog rather than starting a run; a failed run is retried from the list.
export const qaOpens = (entry) => entry?.status === "running" || entry?.status === "ready";

// The person's `prs.qaKept` entry for run `run`. A re-run forgets the added steps: its step ids are another run's.
export function keptFor(entry, run) {
  return entry?.run === run ? entry : { run, kept: [], opened: entry?.opened ?? 0 };
}

export function toggledStep(entry, id) {
  const kept = entry.kept.includes(id) ? entry.kept.filter((k) => k !== id) : [...entry.kept, id];
  return { ...entry, kept };
}

// The dialog's rows: the overview, then each group with a step, its head first, the steps in the agent's order.
export function qaOutlineOf(report, entry) {
  const steps = report?.steps ?? [];
  const kept = entry?.kept ?? [];
  const rows = [{ kind: "overview", id: "overview" }];
  for (const [status, title] of GROUPS) {
    const group = steps.filter((s) => s.status === status);
    if (!group.length) continue;
    rows.push({ kind: "head", id: `h-${status}`, title, count: group.length, status });
    for (const step of group) rows.push({ kind: "step", id: step.id, step, kept: kept.includes(step.id) });
  }
  return rows;
}

function headingOf(run) {
  const moved = movedOf(run);
  const where = moved ? ` · the worktree moved to \`${moved.to}\` during the run, so a step may have walked either commit` : "";
  return `**QA** at \`${short(run?.head)}\`${where}`;
}

const stepOf = (s) => [`**${LABEL[s.status]}: ${s.title}**`, s.expected && `Expected: ${s.expected}`, s.evidence].filter(Boolean).join("\n\n");

const ordered = (report) => qaOutlineOf(report, null).filter((r) => r.kind === "step").map((r) => r.step);

// The markdown pulled into the agent review's body: the steps the person added, in outline order, with no tally.
export function qaNoteOf(report, kept, run) {
  const steps = ordered(report).filter((s) => kept?.kept.includes(s.id));
  return steps.length ? [headingOf(run), ...steps.map(stepOf)].join("\n\n") : null;
}

// The whole report as markdown, for the clipboard.
export function qaReportOf(report, run) {
  return [headingOf(run), report.summary.trim(), ...ordered(report).map(stepOf)].filter(Boolean).join("\n\n");
}

const LOADED = Date.now();

// `prs.qa` for the demo rows: #1 ready, #2 running, #5 failed.
export const DEMO_QA = {
  "https://example.com/pr/1": {
    kind: "qa", run: "1", dir: null, worktree: null, head: "c1a2b3c4d5e6", at: "c1a2b3c4d5e6", ended: "c1a2b3c4d5e6",
    started: LOADED - 18 * 60000, finished: LOADED - 10 * 60000, pid: 0, status: "ready", session: "demo",
    counts: { passed: 3, failed: 1, blocked: 1, unreadable: 1 },
  },
  "https://example.com/pr/2": { kind: "qa", run: "2", dir: null, worktree: null, head: "c2", at: "c2", started: LOADED - 3 * 60000, pid: 0, status: "running" },
  "https://example.com/pr/5": {
    kind: "qa", run: "5", dir: null, worktree: null, head: "c5", at: "c5", ended: "c5", started: LOADED - 9 * 60000, finished: LOADED - 6 * 60000,
    pid: 0, status: "failed", reason: "the agent exited with 1", session: null,
  },
};

// What the default CLI prints for the demo pull request #1: the failed step first, so it is `s0`; the last step is unreadable.
export const DEMO_QA_RUN = {
  type: "result",
  session_id: "demo",
  structured_output: {
    summary: "The pull request's description lists five QA steps for the new **settled** rule and the cart total. I walked them in the worktree with the test suite and `bin/rails runner`. "
      + "One fails: a pending refund still counts against the order. The order page's badge needs the admin running, so it is blocked.",
    steps: [
      { title: "An order with a pending refund stays settled", expected: "An order with a pending refund of 120: `settled?` is true.", status: "fail",
        evidence: "`bin/rails runner 'p Order.find(42).settled?'` printed `false`: `refunds.sum(:amount)` counts the pending refund." },
      { title: "The settled badge shows on the order page", expected: "The order page of a settled order shows a green **Settled** badge.", status: "blocked",
        evidence: "Needs the admin running with a signed-in user; no server or session is available in the worktree." },
      { title: "Cart total rounds to two decimals", expected: "Three items at 6.333 make a total of `19.00`.", status: "pass",
        evidence: "`bin/rails test test/models/cart_test.rb`\n\n```\n8 runs, 14 assertions, 0 failures, 0 errors, 0 skips\n```" },
      { title: "A paid order with no refunds is settled", expected: "`settled?` is true.", status: "pass",
        evidence: "`bin/rails runner 'p Order.find(7).settled?'` printed `true`." },
      { title: "The settle job skips unsettled orders", expected: "`SettleJob` leaves an order with 150 in refunds alone.", status: "pass",
        evidence: "`bin/rails test test/jobs/settle_job_test.rb`: `3 runs, 5 assertions, 0 failures`." },
      { title: "The refund email names the order", expected: "", status: "maybe", evidence: "" },
    ],
  },
};

// `prs.qaKept` of the demo #1: its failed step is added to the review.
export const DEMO_QA_KEPT = { run: "1", kept: ["s0"], opened: 1 };
