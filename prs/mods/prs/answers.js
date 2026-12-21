// The person's side of an address review: a choice, a reply and a fix plan per comment over the triage's proposal,
// the dialog's outline and stage, what the fix run receives, and what Submit pushes and posts.
// Imports neither `herdr` nor `gpui-kit`, so its rules run under node.
import { pushArgsOf, rerequestOf, triageRunOf, short, replies as repliesSaid } from "./address.js";

const filled = (s) => Boolean(String(s ?? "").trim());
const without = (obj, key) => Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

// The triage's proposal for one item: a claim to fix with a plan is Fix, else a reply when there is one to send.
export function prefillOf({ verdict, reply, plan }) {
  const choice = (verdict === "confirmed" || verdict === "unproven") ? (filled(plan) ? "fix" : "reply")
    : verdict === "refuted" ? "reply" : filled(reply) ? "reply" : "skip";
  return { choice, reply, plan };
}

// One decision per triage item: the person's choice and texts (prs.answers) over the proposal.
export function decisionsOf(triage, entry) {
  return triage.items.map((item) => {
    const mine = entry?.items?.[item.id] ?? {};
    const proposed = prefillOf(item);
    return {
      id: item.id, comment: item.comment, title: item.title, verdict: item.verdict, evidence: item.evidence, proposed,
      choice: mine.choice ?? proposed.choice, reply: mine.reply ?? proposed.reply, plan: mine.plan ?? proposed.plan,
      aside: Boolean(mine.aside), touched: Boolean(mine.touched),
    };
  });
}

// The answers entry after one change on a comment. `{ use: "proposed" }` forgets the person's version;
// `{ keep: true }` only clears the carried-over mark; anything else is merged and marks the comment touched.
export function chose(entry, id, change) {
  const items = entry.items ?? {};
  if (change.use === "proposed") return { ...entry, items: without(items, id) };
  if (change.keep) return items[id] ? { ...entry, items: { ...items, [id]: without(items[id], "aside") } } : entry;
  return { ...entry, items: { ...items, [id]: { ...without(items[id] ?? {}, "aside"), ...change, touched: true } } };
}

// Once a fix run started, a comment can neither enter nor leave Fix: the commits already match the Fix set.
export const canChoose = (decision, choice, started) => !started || (decision.choice !== "fix" && choice !== "fix");
export const CHOICES = [["fix", "Fix"], ["reply", "Reply only"], ["skip", "Skip"]];
export const STARTED = ["fixing", "fix-failed", "checking", "submitted"];
export const bare = (text) => String(text ?? "").split("\n")[0].replace(/`/g, "");

const HEADS = [["thread", "Threads"], ["review", "Reviews"], ["conversation", "Conversation"]];

// The one word a row needs a look for, or null.
function flagOf(d, fixed, report) {
  if (d.choice === "fix" && !filled(d.plan)) return "no plan";
  if (fixed?.status === "not-fixed") return "not fixed";
  if ((d.choice === "fix" || d.choice === "reply") && !filled(d.reply)) return "no reply";
  if (d.aside) return "carried";
  if (d.verdict === "unproven" && !report) return "unproven";
  return null;
}

// The dialog's outline: Overview, then each kind of comment under its head; empty kinds are left out.
export function outlineOf(decisions, report) {
  const rows = [{ kind: "overview", id: "overview" }];
  for (const [kind, title] of HEADS) {
    const mine = decisions.filter((d) => d.comment.kind === kind);
    if (!mine.length) continue;
    rows.push({ kind: "head", id: `h:${kind}`, title, count: mine.length });
    for (const d of mine) {
      const fixed = report?.items.find((i) => i.id === d.id) ?? null;
      rows.push({ kind: "comment", id: d.id, decision: d, fixed, mark: fixed ? fixed.status : d.choice, flag: flagOf(d, fixed, report) });
    }
  }
  return { rows };
}

export function tallyOf(decisions, report = null) {
  const count = (ok) => decisions.filter(ok).length;
  return {
    fix: count((d) => d.choice === "fix"), reply: count((d) => d.choice === "reply"), skip: count((d) => d.choice === "skip"), aside: count((d) => d.aside),
    noPlan: count((d) => d.choice === "fix" && !filled(d.plan)), noReply: count((d) => d.choice !== "skip" && !filled(d.reply)),
    notFixed: report ? report.items.filter((i) => i.status === "not-fixed").length : 0,
  };
}

// Where the address review stands, from its prs.address entry and its prs.answers entry.
export function stageOf(index, entry) {
  if (!index) return "triaging";
  if (index.status === "running") return index.kind === "fix" ? "fixing" : "triaging";
  if (index.status === "failed") return index.kind === "fix" ? "fix-failed" : "triage-failed";
  if (entry?.submitted?.at && entry.run === triageRunOf(index)) return "submitted";
  return index.kind === "fix" ? "checking" : "deciding";
}

// ⇧D resets the worktree, so it stops once Submit's push put the fixes on the remote, even if a later step failed.
export function discardableOf(index, entry) {
  return ["checking", "fix-failed"].includes(stageOf(index, entry)) && Boolean(index?.triage) && !entry?.submitted?.pushed;
}

const NOW = { triaging: "Triage", "triage-failed": "Triage", deciding: "Decide", fixing: "Fix", "fix-failed": "Fix", checking: "Submit", submitted: null };

// The header's step line. Fix is left out of a round that sets nothing to Fix.
export function stepsOf(stage, tally) {
  const names = ["Triage", "Decide", "Fix", "Submit"].filter((n) => n !== "Fix" || tally.fix > 0 || !["deciding", "submitted"].includes(stage));
  const now = NOW[stage];
  const at = now === null ? names.length : names.indexOf(now);
  return names.map((name, k) => ({ name, state: k < at ? "done" : k > at ? "later" : stage.endsWith("failed") ? "failed" : "now" }));
}

export function startOf(rows, stage) {
  if (stage === "deciding") {
    const comments = rows.filter((r) => r.kind === "comment");
    return (comments.find((r) => r.flag) ?? comments[0])?.id ?? "overview";
  }
  if (stage === "fixing" || stage === "fix-failed" || stage === "submitted") return "pinned";
  return "overview";
}

// The fix run's input: every comment set to Fix with its plan, or why it cannot start.
export function plansOf(decisions) {
  const fix = decisions.filter((d) => d.choice === "fix");
  if (!fix.length) return { error: "Nothing is set to Fix" };
  const bare = fix.find((d) => !filled(d.plan));
  if (bare) return { error: `Write a fix plan for “${bare.title}” (p) before running fixes` };
  return { plans: fix.map(({ id, comment: c, plan }) => ({ id, kind: c.kind, author: c.author, path: c.path ?? null, line: c.line ?? null, text: c.body, thread: c.thread ?? null, plan })) };
}

// The first paragraph of a comment as a Markdown quote, cut at 300 characters.
export function quoteOf(body) {
  const first = String(body ?? "").trim().split(/\n\s*\n/)[0];
  const cut = first.length > 300 ? `${first.slice(0, 300)}…` : first;
  return cut.split("\n").map((l) => `> ${l}`).join("\n");
}

// The one conversation comment: a quote and the reply for each answered review body or conversation comment, oldest first.
export function conversationOf(decisions) {
  const answered = decisions.filter((d) => d.comment.kind !== "thread" && d.choice !== "skip" && filled(d.reply))
    .sort((a, b) => a.comment.at.localeCompare(b.comment.at));
  return answered.length ? answered.map((d) => `${quoteOf(d.comment.body)}\n\n${d.reply.trim()}`).join("\n\n") : null;
}

// What Submit sends, step by step, minus what already landed; or why it cannot run.
// `index` is the prs.address entry (the fix run, or the triage in a reply-only round), `state` the worktree's.
export function submitOf({ decisions, entry, index, report, state, upstream, pr, reviewers, me }) {
  const sent = entry.submitted ?? null;
  const fixing = decisions.some((d) => d.choice === "fix");
  if (index.kind === "fix" && index.status === "failed") return { error: "The fix run failed: nothing can be pushed" };
  if (report?.tests.passed === false && state.head === index.fixed) return { error: "Tests failed: t resumes the session to fix them, or ⇧D throws the fixes away" };
  if (state.dirty) return { error: "The worktree has uncommitted changes: commit them in the session (t) first" };
  if (fixing && state.head === index.head) return { error: "Nothing was committed for the comments set to Fix" };
  let push = null;
  if (fixing && !sent?.pushed) {
    const got = pushArgsOf({ ...upstream, prBranch: pr.branch, fork: pr.fork, expected: index.head });
    if (got.error) return { error: got.error };
    push = got;
  }
  const replies = decisions.filter((d) => d.comment.kind === "thread" && d.choice !== "skip" && filled(d.reply) && !sent?.replies?.includes(d.id))
    .map((d) => ({ id: d.id, thread: d.id, body: d.reply.trim() }));
  const comment = sent?.comment ? null : conversationOf(decisions);
  const asked = rerequestOf(reviewers, me);
  const request = entry.rerequest !== false && !sent?.requested ? asked.request : [];
  if (!push && !replies.length && !comment && !request.length) return { error: "Nothing to push or post" };
  const warn = index.fixed && state.head !== index.fixed ? `Tests not run since HEAD moved from ${short(index.fixed)} to ${short(state.head)}` : null;
  const landed = Boolean(sent && (sent.pushed || sent.replies?.length || sent.comment || sent.requested));
  const what = [replies.length && repliesSaid(replies.length), comment && "1 comment"].filter(Boolean).join(" and ");
  const label = landed ? "Retry the rest" : push ? (what ? "Push and post" : "Push") : what ? `Post ${what}` : "Re-request review";
  return { push, replies, comment, request, bots: asked.bots, warn, label };
}

// The answers entry for a triage run: the same entry for the same run; for a new run, each comment the person
// touched carries over, marked aside to check again, and the rest follows the new triage.
export function answersFor(entry, run, triage) {
  if (entry?.run === run) return entry;
  const open = new Set(triage.items.map((i) => i.id));
  const items = Object.fromEntries(Object.entries(entry?.items ?? {}).filter(([id, d]) => d.touched && open.has(id)).map(([id, d]) => [id, { ...d, aside: true }]));
  return { run, items, rerequest: entry?.rerequest ?? true, opened: entry?.opened ?? 0, submitted: null };
}
