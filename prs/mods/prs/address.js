// The address review's contract with GitHub and the agents: which comments to answer, what the triage and the
// fix run answer, when a run may start, what the push sends, who is asked again, and what the list says about a run.
// Imports neither `herdr` nor `gpui-kit`, so its rules run under node.
import { answerOf, spanOf, plural } from "./review.js";

const VERDICTS = ["confirmed", "refuted", "unproven", "none"];
const text = (v) => (typeof v === "string" ? v : "");
const firstLine = (v) => text(v).split("\n").find((l) => l.trim())?.trim() ?? "";
const loginOf = (author) => author?.login ?? "ghost";
const isBot = (author) => author?.__typename === "Bot";
const nodes = (x) => x?.nodes ?? [];
// The others' sent reviews with a body, and their conversation comments: what a triage lists besides threads.
const theirReviews = (raw, me) => nodes(raw.reviews).filter((r) => loginOf(r.author) !== me && r.state !== "PENDING" && text(r.body).trim());
const theirComments = (raw, me) => nodes(raw.comments).filter((c) => loginOf(c.author) !== me);
export const short = (sha) => String(sha ?? "").slice(0, 7);
export const replies = (n) => (n === 1 ? "1 reply" : `${n} replies`);

// The comments others left that are still to answer, oldest first, from the `ADDRESS` query's `resource` (runs.js).
// A thread counts while it is open and someone else spoke last; a review body or a conversation comment counts
// when it came after my latest conversation comment or non-empty review body, or after `after`, what a submitted
// round already read (`handledOf`), whichever is later.
export function commentsOf(raw, me, after = "") {
  const mine = [
    ...nodes(raw.comments).filter((c) => loginOf(c.author) === me).map((c) => c.createdAt),
    ...nodes(raw.reviews).filter((r) => loginOf(r.author) === me && r.state !== "PENDING" && text(r.body).trim()).map((r) => r.submittedAt),
  ].filter(Boolean).sort();
  const said = mine.at(-1) ?? "";
  const since = after > said ? after : said;
  // `comments` holds a thread's latest messages, `opening` its first, which a long thread leaves out of `comments`.
  const saidIn = (th) => [...nodes(th.opening).filter((o) => !nodes(th.comments).some((c) => c.url === o.url)), ...nodes(th.comments)];
  const threads = nodes(raw.reviewThreads).filter((th) => !th.isResolved && !th.isOutdated && nodes(th.comments).length && loginOf(nodes(th.comments).at(-1).author) !== me)
    .map((th) => {
      const said = saidIn(th);
      const last = said.at(-1);
      return {
        id: th.id, kind: "thread", author: loginOf(last.author), bot: isBot(last.author), url: last.url, at: last.createdAt, body: text(last.body),
        path: th.path, line: th.line ?? null, hunk: said[0].diffHunk ?? null,
        thread: said.map((c) => ({ author: loginOf(c.author), bot: isBot(c.author), at: c.createdAt, body: text(c.body) })),
      };
    });
  const reviews = theirReviews(raw, me).filter((r) => r.submittedAt > since)
    .map((r) => ({ id: r.id, kind: "review", author: loginOf(r.author), bot: isBot(r.author), url: r.url, at: r.submittedAt, body: r.body }));
  const conversation = theirComments(raw, me).filter((c) => c.createdAt > since)
    .map((c) => ({ id: c.id, kind: "conversation", author: loginOf(c.author), bot: isBot(c.author), url: c.url, at: c.createdAt, body: text(c.body) }));
  return [...threads, ...reviews, ...conversation].sort((a, b) => a.at.localeCompare(b.at));
}

// The time of the newest review body or conversation comment from someone else in `raw`, "" when there is none.
export const latestOf = (raw, me) => [...theirReviews(raw, me).map((r) => r.submittedAt), ...theirComments(raw, me).map((c) => c.createdAt)].filter(Boolean).sort().at(-1) ?? "";

// A comment's own title when the agent gave none: the first line of what was asked, never a thread's latest "+1".
const titleOf = (comment) => firstLine(comment.thread?.[0]?.body ?? comment.body).replace(/`/g, "");

// The shape both runs answer in, the agent's `<noun>`: an object with a summary and a list of comments, or why not.
function commentsAnswerOf(files, noun) {
  const got = answerOf(files, `The agent returned no ${noun}: none in its output and no {out} file`);
  if (!got.ok) return got;
  const { answer: a, session } = got;
  if (!a || typeof a !== "object") return { ok: false, reason: `The agent's ${noun} is not a JSON object`, session };
  if (typeof a.summary !== "string") return { ok: false, reason: `The agent's ${noun} has no summary`, session };
  if (!Array.isArray(a.comments)) return { ok: false, reason: "The agent's comments are not a list", session };
  return got;
}

// The trust boundary for the triage: one item per input comment, in input order. Nothing downstream re-checks shapes.
export function triageOf(files, comments) {
  const got = commentsAnswerOf(files, "triage");
  if (!got.ok) return got;
  const { answer: a, session } = got;
  const ids = new Set(comments.map((c) => c.id));
  const byId = new Map();
  for (const c of a.comments) if (c && ids.has(c.id) && VERDICTS.includes(c.verdict) && !byId.has(c.id)) byId.set(c.id, c);
  const items = comments.map((comment) => {
    const c = byId.get(comment.id) ?? { verdict: "none", evidence: "The agent said nothing about this comment.", reply: "", plan: "" };
    return { id: comment.id, comment, title: firstLine(c.title) || titleOf(comment), verdict: c.verdict, evidence: text(c.evidence), reply: text(c.reply), plan: text(c.plan) };
  });
  return { ok: true, triage: { summary: a.summary, items }, session, unreadable: a.comments.length - byId.size, unanswered: comments.length - byId.size };
}

// The trust boundary for the fix run's report: one item per plan sent, in plan order.
export function fixOf(files, plans) {
  const got = commentsAnswerOf(files, "report");
  if (!got.ok) return got;
  const { answer: a, session } = got;
  const t = a.tests;
  if (!t || typeof t.command !== "string" || typeof t.passed !== "boolean" || typeof t.output !== "string") return { ok: false, reason: "The agent's report has no tests with command, passed and output", session };
  const byId = new Map(a.comments.filter((c) => c && typeof c.id === "string").map((c) => [c.id, c]));
  const items = plans.map(({ id }) => {
    const c = byId.get(id);
    if (!c) return { id, status: "not-fixed", summary: "The agent did not report on this comment.", files: [] };
    return { id, status: c.status === "fixed" ? "fixed" : "not-fixed", summary: text(c.summary), files: Array.isArray(c.files) ? c.files.filter((f) => typeof f === "string") : [] };
  });
  return { ok: true, report: { summary: a.summary, items, tests: { command: t.command, passed: t.passed, output: t.output } }, session };
}

const RUNNING = { review: "An agent review is running in this worktree", triage: "A triage run is running in this worktree", fix: "A fix run is running in this worktree", qa: "A QA run is running in this worktree" };

// Which running kinds keep a run of each kind from starting in their worktree. A QA run and a fix run keep apart:
// QA's builds can leave changed files a fix run would commit and Submit would push. QA starts beside a review or a triage.
const APART = { triage: ["review", "triage", "fix"], fix: ["review", "triage", "fix", "qa"], qa: ["fix"] };

// Why a run of `kind` may not start beside the runs already in `worktree`, or null. `runs` are the entries of prs.reviews, prs.address and prs.qa.
export function runningBeside({ kind, worktree, runs }) {
  const other = runs.find((r) => r?.status === "running" && r.worktree === worktree && APART[kind].includes(r.kind ?? "review"));
  return other ? RUNNING[other.kind ?? "review"] : null;
}

// Why a triage or fix run may not start in the worktree, or null.
export function blockedOf({ kind, rebasing, detached, dirty, at, head, worktree, runs, number }) {
  if (rebasing) return `The worktree of #${number} is in the middle of a rebase: finish or abort it first`;
  if (detached) return `The worktree of #${number} has no branch checked out: check out its branch first`;
  if (dirty) return `The worktree of #${number} has uncommitted changes: commit or stash them first`;
  if (at !== head) return `The worktree is at ${short(at)}, the pull request at ${short(head)}: bring it to the head first`;
  return runningBeside({ kind, worktree, runs });
}

// The force-push, as git's argv: leased on the exact commit the fixes started from, to the pull request's head branch
// as GitHub names it. Never the local branch's upstream: a branch made from main tracks main.
export function pushArgsOf({ remote, pushRemote, prBranch, fork, expected }) {
  if (!remote && !pushRemote) return { error: "The worktree's branch has no remote: push it once from a terminal" };
  if (fork && !pushRemote) return { error: "The pull request comes from a fork and the worktree's branch has no push remote: push it from a terminal" };
  const ref = `refs/heads/${prBranch}`;
  const to = pushRemote || remote;
  return { args: ["push", `--force-with-lease=${ref}:${expected}`, to, `HEAD:${ref}`], to: `${to}/${prBranch}` };
}

// Whom Submit asks to review again: each person whose latest sent review asks for changes or comments.
// Bots are listed apart: GitHub's requested_reviewers takes people and teams.
// A thread reply is a COMMENTED review with an empty body (probe A2), so one after an approval keeps the approval.
export function rerequestOf(reviews, me) {
  const latest = new Map();
  const sent = reviews.filter((r) => r.state !== "PENDING" && r.submittedAt).sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  for (const r of sent) {
    const was = latest.get(loginOf(r.author));
    if (was?.state === "APPROVED" && r.state === "COMMENTED" && !text(r.body).trim()) continue;
    latest.set(loginOf(r.author), r);
  }
  const asking = [...latest.values()].filter((r) => ["CHANGES_REQUESTED", "COMMENTED"].includes(r.state) && loginOf(r.author) !== me);
  return { request: asking.filter((r) => !isBot(r.author)).map((r) => loginOf(r.author)), bots: asking.filter((r) => isBot(r.author)).map((r) => loginOf(r.author)) };
}

// The triage run a prs.address entry stands on: a fix run carries its triage, which prs.answers is keyed by.
export const triageRunOf = (entry) => (entry.kind === "fix" ? entry.triage?.run : entry.run);

// Whether `answers`, a prs.answers entry, is the finished Submit of the triage run `entry` stands on.
const submittedFor = (entry, answers) => Boolean(answers?.submitted?.at) && answers.run === triageRunOf(entry);

// The time up to which a submitted round already read review bodies and conversation comments: the next triage's
// cutoff. A round re-run before its Submit keeps the cutoff it read with (`after`); one submitted moves it to the
// newest it read (`latest`). A fix entry stands on its triage.
export function handledOf(entry, answers) {
  const triage = entry?.kind === "fix" ? entry.triage : entry;
  if (!triage) return "";
  const after = triage.after ?? "";
  const latest = triage.latest ?? "";
  return submittedFor(entry, answers) && latest > after ? latest : after;
}

// Whether someone else spoke after this address review was submitted: its prs.answers entry is the same triage run's
// and its Submit finished. `heard` is the item's from prs.data, an ISO time; `submitted.at` is ms.
export const heardSince = (entry, answers, heard) => Boolean(entry && heard && submittedFor(entry, answers) && Date.parse(heard) > answers.submitted.at);

// What the list says about a pull request's address review, in `statusOf`'s shape (review.js).
// `entry` is its prs.address entry, `answers` its prs.answers entry, `heard` the item's.
export function addressStatusOf(entry, answers, now, heard = null) {
  if (!entry) return null;
  if (submittedFor(entry, answers)) {
    const sent = answers.submitted;
    const span = spanOf(now - sent.at);
    const said = `Addressed ${span} ago`;
    const more = [sent.pushed && "pushed", sent.replies?.length && replies(sent.replies.length), sent.requested?.length && `re-requested ${sent.requested.join(", ")}`].filter(Boolean);
    if (heardSince(entry, answers, heard)) {
      return { glyph: "check", count: null, color: "accent", tip: `${said} · new comments since`, line: [said, "new comments since", ...more].join(" · "), action: "Triage new comments" };
    }
    return { glyph: "check", count: null, color: "dim", tip: said, line: [said, ...more].join(" · "), action: "Open" };
  }
  const step = entry.kind === "fix" ? "fixes" : "triage";
  if (entry.status === "running") {
    const span = spanOf(now - entry.started);
    const what = `${entry.kind === "fix" ? "Fixing" : "Triaging"} ${plural(entry.asked ?? 0, "comment")}`;
    return { glyph: "spinner", count: span, color: "dim", tip: `${what} for ${span}`, line: `Address review: ${what.toLowerCase()} · ${span}`, action: "Open" };
  }
  if (entry.status === "failed") {
    const said = `Address review: ${step} failed · ${firstLine(entry.reason) || "no reason given"}`;
    return { glyph: "alert", count: step, color: "ansi1", tip: said, line: said, action: entry.kind === "fix" ? "Open" : "Try again" };
  }
  if (entry.kind === "fix") {
    const { fixed = 0, notFixed = 0, passed = false } = entry.counts ?? {};
    const tests = passed ? "tests pass" : "tests fail";
    return {
      glyph: "compare", count: String(fixed), color: "accent", tip: `Fixes ready: ${fixed} fixed, ${tests}`,
      line: ["Address review: fixes ready", `${fixed} fixed`, notFixed && `${notFixed} not fixed`, tests].filter(Boolean).join(" · "), action: "Check and submit",
    };
  }
  const { comments = 0, fix = 0, reply = 0, unreadable = 0, unanswered = 0 } = entry.counts ?? {};
  return {
    glyph: "pen", count: String(comments), color: "accent", tip: `Triage ready: ${plural(comments, "comment")}, ${fix} to fix, ${reply} to reply`,
    line: [
      "Address review: triage ready", plural(comments, "comment"), `${fix} to fix`, `${reply} to reply`, `triaged ${short(entry.head)} ${spanOf(now - entry.finished)} ago`,
      unanswered && `${unanswered} not answered by the agent`, unreadable && `${plural(unreadable, "answer")} unreadable, left out`,
    ].filter(Boolean).join(" · "),
    action: "Decide",
  };
}

// Whether ⇧F opens the address dialog (a run to follow, decisions to make, a failed fix to clear) rather than starting a triage.
// A submitted one someone spoke after starts a triage instead.
export const addressOpens = (entry, answers = null, heard = null) => !heardSince(entry, answers, heard) && (entry?.status === "running" || entry?.status === "ready" || (entry?.status === "failed" && entry.kind === "fix"));

// Whether ⇧F is offered: on my own pull request, with something to answer or a run already there.
export const canAddress = (item, entry) => Boolean(item?.mine) && (item.reasons.includes("unanswered-comments") || item.reasons.includes("changes-requested") || Boolean(item.heard) || Boolean(entry));

// A `git diff` split by file: each changed file with its hunks, each hunk from its `@@` line. A deleted file is left out.
export function patchFiles(patch) {
  const files = [];
  let file = null;
  let header = false;
  for (const line of String(patch ?? "").split("\n")) {
    if (line.startsWith("diff --git ")) { file = null; header = true; continue; }
    if (header && line.startsWith("+++ ")) {
      const named = line.slice(4).trim();
      file = { path: named === "/dev/null" ? null : named.replace(/^b\//, ""), hunks: [] };
      files.push(file);
      header = false;
      continue;
    }
    if (!file || header) continue;
    if (line.startsWith("@@")) file.hunks.push(line);
    else if (file.hunks.length) file.hunks[file.hunks.length - 1] += `\n${line}`;
  }
  return files.filter((f) => f.path);
}

const ORDER_HUNK ="@@ -38,4 +38,5 @@ class Order\n   # Paid and not refunded.\n   def settled?\n-    Order.where(id: id, state: \"paid\").first\n+    order = Order.where(id: id, state: :paid).first\n+    order.present? && refunds.sum(:amount) < 100\n   end";
const CART_HUNK = "@@ -12,4 +12,5 @@ class Cart\n   # The sum of the items, in the cart's currency.\n   def total\n-    items.sum(&:price)\n+    items.map(&:price).reduce(:+)\n+      .round(2)\n   end";
const said = (author, at, body, bot = false) => ({ author, bot, at, body });

// The comments to address on the demo pull requests #3 and #4, as `commentsOf` returns them.
export const DEMO_COMMENTS = [
  { id: "c3", kind: "thread", author: "review-bot", bot: true, url: "https://example.com/pr/3#c3", at: "2026-12-01T09:00:00Z", body: "Possible N+1 query: `items` is loaded once per cart when totals are listed.",
    path: "app/models/cart.rb", line: 14, hunk: CART_HUNK, thread: [said("review-bot", "2026-12-01T09:00:00Z", "Possible N+1 query: `items` is loaded once per cart when totals are listed.", true)] },
  { id: "c2", kind: "thread", author: "bob", bot: false, url: "https://example.com/pr/3#c2", at: "2026-12-01T10:00:00Z", body: "What happens on an empty cart?",
    path: "app/models/cart.rb", line: 15, hunk: CART_HUNK, thread: [said("bob", "2026-12-01T10:00:00Z", "What happens on an empty cart?")] },
  { id: "c4", kind: "review", author: "alice", bot: false, url: "https://example.com/pr/3#c4", at: "2026-12-01T10:30:00Z",
    body: "The settled rule reads much better. Before this goes in I'd like the refund limit to stop being a bare 100: finance changes it every year and nobody will find it here.\n\nThe rest is in the threads." },
  { id: "c1", kind: "thread", author: "bob", bot: false, url: "https://example.com/pr/3#c1", at: "2026-12-01T11:00:00Z", body: "We hit this in the settle job last month.",
    path: "app/models/order.rb", line: 41, hunk: ORDER_HUNK, thread: [
      said("alice", "2026-12-01T10:00:00Z", "Shouldn't this count only refunds that went through? A pending refund pushes the sum past 100 and the order stops being settled."),
      said("bob", "2026-12-01T11:00:00Z", "We hit this in the settle job last month.")] },
  { id: "c5", kind: "conversation", author: "deploy-bot", bot: true, url: "https://example.com/pr/3#c5", at: "2026-12-01T11:30:00Z", body: "Deployed to the preview environment: https://example.com/preview/3" },
];

// What `claude -p` prints for the demo triage: every verdict at least once.
export const DEMO_TRIAGE = {
  type: "result",
  session_id: "demo",
  structured_output: {
    summary: "Two comments point at real bugs: pending refunds count against the limit, and an empty cart raises on `total`. alice's review asks for the refund limit to be named, which the code cannot confirm or refute. The N+1 the bot reports is already preloaded, and the deploy notice needs no answer.",
    comments: [
      { id: "c1", title: "Count only refunds that went through", verdict: "confirmed",
        evidence: "`refunds.sum(:amount)` at `app/models/order.rb:41` sums every refund. A refund in state `pending` with amount 150 makes `settled?` false for a paid order.",
        reply: "Right, pending refunds were counted. It sums only completed ones now.",
        plan: "In `Order#settled?`, sum `refunds.completed` instead of every refund.\n\nTest first: a paid order with one pending refund of 150 is still settled." },
      { id: "c2", title: "An empty cart raises on total", verdict: "confirmed",
        evidence: "`[].reduce(:+)` is `nil`, so `.round(2)` at `app/models/cart.rb:15` raises `NoMethodError` for a cart with no items.",
        reply: "It raised. `total` is 0 for an empty cart now.",
        plan: "In `Cart#total`, use `items.sum(&:price).round(2)`.\n\nTest first: `Cart.new.total` is 0." },
      { id: "c3", title: "Possible N+1 on a cart's items", verdict: "refuted",
        evidence: "`CartsController#index` preloads them: `Cart.includes(:items)` at `app/controllers/carts_controller.rb:12`. No other caller lists totals.",
        reply: "Not an N+1: `CartsController#index` preloads `items` (`carts_controller.rb:12`).", plan: "" },
      { id: "c4", title: "Name the refund limit", verdict: "unproven",
        evidence: "The literal `100` is at `app/models/order.rb:41`. Nothing in the repo says the limit changes yearly, so this is not confirmed or refuted from the code.",
        reply: "Agreed, the limit is a named constant now, next to the other finance settings.",
        plan: "Move the literal `100` in `Order#settled?` to `Order::REFUND_LIMIT`.\n\nNo behaviour change, so no new test: the existing `settled?` examples cover it." },
      { id: "c5", title: "Preview deploy notice", verdict: "none", evidence: "A deploy notice: there is no claim to check.", reply: "", plan: "" },
    ],
  },
};

// What `claude -p` prints for the demo fix run on #3: two fixed, one not, tests passing.
export const DEMO_FIX = {
  type: "result",
  session_id: "demo",
  structured_output: {
    summary: "Fixed the pending refunds and the empty cart, each test-first and folded into the commit that introduced the code. The refund limit was left: it is also read by the finance export, outside this pull request.",
    comments: [
      { id: "c1", status: "fixed", summary: "`settled?` sums `refunds.completed`. One new example in `order_spec.rb` failed before the change and passes now.", files: ["app/models/order.rb"] },
      { id: "c2", status: "fixed", summary: "`total` uses `sum`, which is 0 for no items. One new example in `cart_spec.rb`.", files: ["app/models/cart.rb"] },
      { id: "c4", status: "not-fixed", summary: "The literal 100 is also read by `FinanceExport` outside this pull request; naming it there is a change of its own.", files: [] },
    ],
    tests: { command: "bin/rspec spec/models/order_spec.rb spec/models/cart_spec.rb", passed: true, output: "Finished in 0.41 seconds\n14 examples, 0 failures" },
  },
};

// `git diff <head> HEAD` in the demo worktree of #3 after its fix run.
export const DEMO_FIX_PATCH = [
  "diff --git a/app/models/order.rb b/app/models/order.rb",
  "--- a/app/models/order.rb",
  "+++ b/app/models/order.rb",
  "@@ -39,4 +39,4 @@ class Order",
  "   def settled?",
  "     order = Order.where(id: id, state: :paid).first",
  "-    order.present? && refunds.sum(:amount) < 100",
  "+    order.present? && refunds.completed.sum(:amount) < 100",
  "   end",
  "diff --git a/app/models/cart.rb b/app/models/cart.rb",
  "--- a/app/models/cart.rb",
  "+++ b/app/models/cart.rb",
  "@@ -13,5 +13,4 @@ class Cart",
  "   def total",
  "-    items.map(&:price).reduce(:+)",
  "-      .round(2)",
  "+    items.sum(&:price).round(2)",
  "   end",
].join("\n");

const LOADED = Date.now();
const demoTriage = (n) => ({
  kind: "triage", run: `t${n}`, dir: null, worktree: null, head: `c${n}`, started: LOADED - 30 * 60000, finished: LOADED - 26 * 60000, pid: 0, status: "ready", session: "demo",
  asked: 5, counts: { comments: 5, fix: 3, reply: 1, unreadable: 0, unanswered: 0 },
});

// `prs.address` for the demo rows: #3 fixes ready (its triage inside), #4 triage ready.
export const DEMO_ADDRESS = {
  "https://example.com/pr/3": { kind: "fix", run: "f3", dir: null, worktree: null, head: "c3", started: LOADED - 20 * 60000, finished: LOADED - 14 * 60000, pid: 0, status: "ready", session: "demo",
    asked: 3, counts: { fixed: 2, notFixed: 1, passed: true }, triage: demoTriage(3), fixed: "c3f1x3d" },
  "https://example.com/pr/4": demoTriage(4),
};
