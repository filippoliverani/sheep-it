import { exec } from "herdr";
import { config, listingOf } from "./settings.js";
import { classify, heardOf } from "./needs.js";
import { treeIn } from "./trees.js";
import { conversation, deploymentOf } from "./details.js";
import { checkOf, jobOf, logOf } from "./checks.js";

export const SOURCES = { gh: { who: "GitHub", command: "gh auth login" } };

async function out(cmd, args, options = {}) {
  const r = await exec(cmd, args, { timeout: 60000, ...options }).catch((e) => { throw new Error(`${cmd}: ${e?.message ?? e}`); });
  if (r.code !== 0) throw new Error(`${cmd}: ${(r.stderr || r.stdout).trim().split("\n")[0]}`);
  return r.stdout;
}

const repos = () => config.projects.flatMap((p) => Object.keys(p.repos).map((name) => `repo:${p.owner}/${name}`)).join(" ");

const fields = `number title url isDraft headRefName headRefOid isCrossRepository reviewDecision mergeable mergeStateStatus updatedAt
  author{login} repository{nameWithOwner}
  reviewRequests(first:10){nodes{requestedReviewer{__typename ...on User{login}}}}
  viewerLatestReview{state submittedAt commit{oid}}
  commits(last:1){nodes{commit{statusCheckRollup{state}}}}
  reviewThreads(first:30){nodes{isResolved isOutdated comments(last:1){nodes{author{login} createdAt body}}}}
  comments(last:10){nodes{author{login} createdAt body}}
  reviews(last:100){nodes{author{login} submittedAt body}}`;

const search = (alias, qualifier) =>
  `${alias}: search(query:"is:pr is:open archived:false ${qualifier} ${repos()}", type:ISSUE, first:30){nodes{...on PullRequest{${fields}}}}`;

const queries = () => [search("found", "author:@me"), search("found", "user-review-requested:@me"), search("found", "reviewed-by:@me -author:@me"), search("found", "mentions:@me")].map((s) => `query { viewer{login} ${s} }`);

const comment = (c) => ({ author: c.author?.login ?? "", at: c.createdAt, body: c.body });

function normalize(n, me) {
  const commit = n.commits?.nodes?.[0]?.commit;
  const reviewers = (n.reviewRequests?.nodes ?? []).map((r) => r.requestedReviewer).filter(Boolean);
  const review = n.viewerLatestReview;
  return {
    author: n.author?.login ?? "",
    mine: n.author?.login === me,
    draft: n.isDraft,
    head: n.headRefOid,
    review: n.reviewDecision ?? null,
    ci: commit?.statusCheckRollup?.state ?? null,
    mergeable: n.mergeable,
    mergeState: n.mergeStateStatus,
    requested: reviewers.filter((r) => r.__typename === "User").map((r) => r.login),
    teamRequested: reviewers.some((r) => r.__typename === "Team"),
    myReview: review?.submittedAt ? { state: review.state, at: review.submittedAt, commit: review.commit?.oid ?? null } : null,
    threads: (n.reviewThreads?.nodes ?? []).map((t) => {
      const last = t.comments?.nodes?.[0];
      return { resolved: t.isResolved, outdated: t.isOutdated, last: last ? comment(last) : null };
    }),
    comments: (n.comments?.nodes ?? []).map(comment),
    reviews: (n.reviews?.nodes ?? []).filter((r) => r.submittedAt && r.body?.trim()).map((r) => ({ author: r.author?.login ?? "", at: r.submittedAt, body: r.body })),
  };
}

function projectOf(repo) {
  return listingOf(repo)?.project.name ?? repo.split("/")[0];
}

export async function load(prev) {
  try {
    const answers = await Promise.all(queries().map(async (q) => JSON.parse(await out("gh", ["api", "graphql", "-f", `query=${q}`])).data));
    const me = answers[0].viewer.login;
    const byUrl = new Map();
    for (const n of answers.flatMap((d) => d.found.nodes)) if (n.url) byUrl.set(n.url, n);
    const items = [];
    for (const n of byUrl.values()) {
      const pr = normalize(n, me);
      const verdict = classify(pr, me);
      if (!verdict) continue;
      const repo = n.repository.nameWithOwner;
      items.push({
        url: n.url, repo, project: projectOf(repo), number: n.number, title: n.title, branch: n.headRefName, head: n.headRefOid, fork: n.isCrossRepository,
        author: pr.author, mine: pr.mine, draft: pr.draft, updatedAt: n.updatedAt, review: pr.review, ci: pr.ci,
        myReviewAt: pr.myReview?.at ?? null, reviewed: pr.myReview?.commit ?? null, group: verdict.group, reasons: verdict.reasons, heard: heardOf(pr, me),
      });
    }
    return { at: Date.now(), me, items, errors: [], seen: prev?.seen ?? [] };
  } catch (e) {
    return { items: [], ...prev, stale: prev?.stale ?? prev?.at ?? null, fails: (prev?.fails ?? 0) + 1, at: Date.now(), errors: [String(e?.message ?? e)] };
  }
}

const DETAIL = `query($url:URI!){resource(url:$url){...on PullRequest{
  id body additions deletions changedFiles baseRefName
  comments(last:30){totalCount nodes{author{login __typename} createdAt body}}
  latestReviews(first:20){nodes{author{login} state}}
  reviews(last:100){nodes{author{login __typename} state submittedAt body}}
  commits(last:1){nodes{commit{statusCheckRollup{contexts(first:50){nodes{__typename ...on CheckRun{name status conclusion databaseId detailsUrl checkSuite{app{slug}}} ...on StatusContext{context state targetUrl}}}} deployments(last:10){nodes{environment state createdAt latestStatus{state environmentUrl}}}}}}
  reviewThreads(first:100){nodes{id isResolved isOutdated path line viewerCanReply viewerCanResolve opening:comments(first:1){nodes{diffHunk}} comments(first:50){nodes{author{login} createdAt body}}}}
}}}`;

const isBot = (author) => author?.__typename === "Bot";

export async function detail(url) {
  const p = JSON.parse(await out("gh", ["api", "graphql", "-f", `query=${DETAIL}`, "-f", `url=${url}`])).data?.resource;
  if (!p) throw new Error("gh: pull request not found");
  const rank = { FAILURE: 0, PENDING: 1, SUCCESS: 2 };
  const head = p.commits?.nodes?.[0]?.commit;
  const threads = (p.reviewThreads?.nodes ?? []).map((t) => ({
    id: t.id, resolved: t.isResolved, outdated: t.isOutdated, path: t.path, line: t.line, hunk: t.opening?.nodes?.[0]?.diffHunk ?? null,
    canReply: t.viewerCanReply, canResolve: t.viewerCanResolve, comments: (t.comments?.nodes ?? []).map(comment),
  }));
  return {
    id: p.id,
    body: p.body ?? "",
    base: p.baseRefName,
    facts: `+${p.additions} −${p.deletions} · ${p.changedFiles} files`,
    checks: (head?.statusCheckRollup?.contexts?.nodes ?? []).map(checkOf).sort((a, b) => rank[a.state] - rank[b.state]),
    deployment: deploymentOf(head?.deployments?.nodes),
    reviews: (p.latestReviews?.nodes ?? []).map((r) => ({ who: r.author?.login ?? "?", state: r.state })),
    ...conversation({
      comments: (p.comments?.nodes ?? []).map((c) => ({ ...comment(c), bot: isBot(c.author) })),
      commentsTotal: p.comments?.totalCount,
      reviews: (p.reviews?.nodes ?? []).map((r) => ({ author: r.author?.login ?? "", at: r.submittedAt, body: r.body ?? "", state: r.state, bot: isBot(r.author) })),
    }),
    threads: [...threads.filter((t) => !t.resolved && !t.outdated), ...threads.filter((t) => t.resolved || t.outdated)],
  };
}

// A failed Actions job: its steps from the jobs endpoint and the end of its log. A log gh refuses (a run still going,
// a log GitHub dropped) comes back as `problem`, with the steps still there. Read-only.
export async function checkLog(repo, job) {
  const meta = jobOf(JSON.parse(await out("gh", ["api", `repos/${repo}/actions/jobs/${job}`])));
  const log = await out("gh", ["run", "view", "--repo", repo, "--job", String(job), "--log-failed"], { timeout: 120000 }).then(logOf, (e) => ({ ...logOf(""), problem: String(e?.message ?? e) }));
  return { problem: null, ...meta, ...log };
}

const REPLY = "mutation($id:ID!,$body:String!){addPullRequestReviewThreadReply(input:{pullRequestReviewThreadId:$id,body:$body}){comment{id}}}";
const RESOLVE = "mutation($id:ID!){resolveReviewThread(input:{threadId:$id}){thread{isResolved}}}";
const COMMENT = "mutation($id:ID!,$body:String!){addComment(input:{subjectId:$id,body:$body}){commentEdge{node{id}}}}";

export async function reply(threadId, body) {
  if (!body.trim()) throw new Error("an empty reply is not sent");
  await out("gh", ["api", "graphql", "-f", `query=${REPLY}`, "-f", `id=${threadId}`, "-f", `body=${body}`]);
}

// A conversation comment on the pull request whose node id is `subjectId`.
export async function commentOn(subjectId, body) {
  if (!body.trim()) throw new Error("an empty comment is not sent");
  await out("gh", ["api", "graphql", "-f", `query=${COMMENT}`, "-f", `id=${subjectId}`, "-f", `body=${body}`]);
}

export async function resolve(threadId) {
  await out("gh", ["api", "graphql", "-f", `query=${RESOLVE}`, "-f", `id=${threadId}`]);
}

export async function approve(url) {
  await out("gh", ["pr", "review", url, "--approve"]);
}

export async function merge(url, method) {
  await out("gh", ["pr", "merge", url, `--${method}`]);
}

export async function treeOn(repoPath, pr) {
  const r = await exec("git", ["worktree", "list", "--porcelain"], { cwd: repoPath }).catch(() => null);
  if (!r || r.code !== 0) return null;
  return treeIn(r.stdout, pr);
}

export async function treesOf(items) {
  const listings = {};
  const paths = {};
  for (const item of items) {
    const repo = listingOf(item.repo)?.checkout;
    if (!repo) continue;
    listings[repo] ??= await exec("git", ["worktree", "list", "--porcelain"], { cwd: repo }).then((r) => (r.code === 0 ? r.stdout : ""), () => "");
    const path = treeIn(listings[repo], item);
    if (path) paths[item.url] = path;
  }
  return paths;
}

export function spaceAt(path, sp, ps) {
  return sp.filter((s) => !s.machine).find((s) => {
    const tabs = new Set((s.tabs ?? []).map((c) => c.id));
    const at = ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
    return at === path || at?.startsWith(`${path}/`);
  }) ?? null;
}

export async function worktreeFor(repoPath, item) {
  let path = await treeOn(repoPath, item);
  if (path) return path;
  const r = await exec("wt", ["switch", `pr:${item.number}`, "--no-cd", "--yes", "--format", "json"], { cwd: repoPath, timeout: 300000 });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n").pop());
  try { path = JSON.parse(r.stdout.slice(r.stdout.indexOf("{"), r.stdout.lastIndexOf("}") + 1)).path; } catch {}
  path ??= await treeOn(repoPath, item);
  if (!path) throw new Error(`worktree made, but none is on ${item.branch}`);
  return path;
}

const demo = (n, fields) => ({
  url: `https://example.com/pr/${n}`, repo: "acme/shop", project: "Acme", number: n, title: `Demo ${n}`, branch: `me/demo-${n}`, head: `c${n}`,
  author: "me", mine: true, draft: false, updatedAt: "2026-12-01T10:00:00Z", review: "REVIEW_REQUIRED", ci: "SUCCESS", group: "needs", reasons: [],
  ...fields,
});

export const DEMO = {
  at: 0,
  stale: Date.now() - 720000,
  me: "me",
  errors: ["gh: error connecting to api.github.com"],
  seen: [],
  items: [
    demo(1, { title: "Review someone asked of me", author: "alice", mine: false, reasons: ["review-requested"] }),
    demo(2, { title: "Pushed after my review", author: "bob", mine: false, reasons: ["re-review"], changed: { at: Date.now() - 720000, was: null, pushed: false } }),
    demo(3, { title: "Changes requested on mine", review: "CHANGES_REQUESTED", reasons: ["changes-requested", "unanswered-comments"] }),
    demo(4, { title: "A question waiting on me", reasons: ["unanswered-comments"] }),
    demo(5, { title: "CI is red", ci: "FAILURE", reasons: ["ci-failed"] }),
    demo(482, { title: "Conflicts with main", reasons: ["conflict"] }),
    demo(7, { title: "Approved and green", review: "APPROVED", reasons: ["ready"], changed: { at: Date.now() - 720000, was: ["ci-pending"], pushed: true } }),
    demo(8, { repo: "other/tools", project: "Other", title: "Someone named me", author: "carol", mine: false, reasons: ["mention"] }),
    demo(12345, { repo: "other/tools", project: "Other", title: "Still a draft", draft: true, group: "waiting", reasons: ["draft"] }),
    demo(10, { repo: "other/tools", project: "Other", title: "CI running", ci: "PENDING", group: "waiting", reasons: ["ci-pending"] }),
    demo(11, { title: "Waiting for a reviewer", group: "waiting", reasons: ["review-pending"] }),
    demo(12, { repo: "other/tools", project: "Other", title: "An old draft that named me", author: "dave", mine: false, draft: true, reasons: ["mention"] }),
  ],
};

export const DEMO_ARCHIVED = { "https://example.com/pr/12": 1 };

export const DEMO_DETAIL = {
  id: "demo",
  body: "What this pull request changes, in **Markdown**.\n\n```ruby\nOrder.paid.find_each(&:settle!)\n```",
  base: "main",
  facts: "+120 −40 · 6 files",
  checks: [
    { name: "rspec", state: "FAILURE", url: "https://example.com/acme/shop/actions/runs/1/job/2", job: 2 },
    { name: "lint", state: "SUCCESS", url: "https://example.com/acme/shop/actions/runs/1/job/3", job: 3 },
  ],
  deployment: { environment: "review-app", url: "https://example.com/preview" },
  reviews: [{ who: "alice", state: "CHANGES_REQUESTED" }],
  ...conversation({
    comments: [{ author: "bob", at: "2026-12-01T11:00:00Z", body: "Green on my side.", bot: false }, { author: "alice", at: "2026-12-01T09:00:00Z", body: "Looks close.", bot: false }],
    reviews: [
      { author: "alice", at: "2026-12-01T10:30:00Z", state: "CHANGES_REQUESTED", bot: false, body: "The refund path needs a test before this merges." },
      { author: "review-bot", at: "2026-12-01T09:30:00Z", state: "COMMENTED", bot: true, body: "<!-- generated:v1 -->\n> [!NOTE]\n> **2 actionable comments inline**\n\n<details>\n<summary>Prompt for agents</summary>\n\nIn `app/models/order.rb`, cover the refund path with a spec.\n</details>\n\n<sub>Comment `@review-bot help` to list the commands.</sub>" },
    ],
  }),
  threads: [
    { id: "t1", resolved: false, outdated: false, path: "app/models/order.rb", line: 42, canReply: true, canResolve: true,
      hunk: "@@ -38,6 +38,7 @@ class Order\n   # Paid and not refunded.\n   def settled?\n-    Order.where(id: id, state: \"paid\").first\n+    order = Order.where(id: id, state: :paid).first\n+    order.present? && refunds.sum(:amount) < 100",
      comments: [{ author: "alice", at: "2026-12-01T09:00:00Z", body: "Why not `find_by`?" }, { author: "me", at: "2026-12-01T10:00:00Z", body: "It reads better, done." }] },
    { id: "t2", resolved: true, outdated: false, path: "app/models/cart.rb", line: 7, canReply: true, canResolve: true,
      hunk: "@@ -5,3 +5,3 @@\n-  TOTAL = \"totl\"\n+  TOTAL = \"total\"",
      comments: [{ author: "alice", at: "2026-12-01T09:00:00Z", body: "Typo." }, { author: "me", at: "2026-12-01T10:00:00Z", body: "Fixed." }] },
    { id: "t3", resolved: false, outdated: true, path: "README.md", line: null, canReply: true, canResolve: true, hunk: null,
      comments: [{ author: "bob", at: "2026-12-01T08:00:00Z", body: "Stale note." }] },
  ],
};

// The demo's check log, of `checkLog`'s shape: the failed rspec job of DEMO_DETAIL.
export const DEMO_LOG = {
  title: "rspec",
  problem: null,
  steps: [["Set up job", "SUCCESS"], ["Run actions/checkout", "SUCCESS"], ["Run bundle exec rspec", "FAILURE"], ["Upload coverage", "SKIPPED"], ["Complete job", "SUCCESS"]]
    .map(([name, state]) => ({ name, state })),
  total: 412,
  cut: true,
  lines: [
    { text: "Run bundle exec rspec", kind: "group" },
    { text: "Randomized with seed 41807", kind: null },
    { text: "Failures:", kind: null },
    { text: "  1) Order#settled? counts pending refunds", kind: null },
    { text: "     Failure/Error: expect(order).not_to be_settled", kind: null },
    { text: "       expected `#<Order id: 7, state: \"paid\", total_cents: 4200, currency: \"EUR\", refunds_count: 1>.settled?` to be falsey, got true", kind: null },
    { text: "     # ./spec/models/order_spec.rb:42:in `block (3 levels) in <top (required)>'", kind: null },
    { text: "Finished in 38.21 seconds (files took 4.1 seconds to load)", kind: null },
    { text: "1204 examples, 1 failure", kind: null },
    { text: "Failed examples:", kind: null },
    { text: "rspec ./spec/models/order_spec.rb:38 # Order#settled? counts pending refunds", kind: null },
    { text: "Error: Process completed with exit code 1.", kind: "error" },
  ],
};
