import { exec } from "herdr";
import { config } from "./settings.js";
import { slugOf, rowsOf, landingAt, scopesOf, scopeFor, jump, homesFor, repoFor, keyFinder, patternOf, ticketsOf, missing, projectsFrom, linkedTo, repoSlugOf, freshLook, nestedNumbers, ticketOn, shortKey } from "./rows.js";
import { treeIn } from "./trees.js";
import { source as jiraSource } from "./jira.js";
import { source as linearSource } from "./linear.js";
import { ticketView, detailView } from "./comments.js";

export const trackerOf = (ticket) => config.trackers[ticket.tracker] ?? null;
export const projectOf = (data, ticket) => data?.projects?.find((p) => p.key === ticket.project) ?? null;
export const keyIn = (data) => keyFinder(patternOf(data?.keys ?? []));
export const keyOn = (data, place) => ticketOn(place, keyIn(data), data?.tickets ?? []);
export { slugOf, rowsOf, landingAt, scopesOf, scopeFor, jump, homesFor, repoFor, nestedNumbers, shortKey };
export const fresh = (data) => freshLook(data, config.trackers);

export const SOURCES = {
  gh: { who: "GitHub", command: "gh auth login" },
  ...Object.fromEntries([jiraSource, linearSource].map(({ program, ...s }) => [program, s])),
};

async function out(cmd, args, options = {}) {
  const r = await exec(cmd, args, { timeout: 60000, ...options }).catch((e) => { throw new Error(`${cmd}: ${e?.message ?? e}`); });
  if (r.code !== 0) throw new Error(`${cmd}: ${(r.stderr || r.stdout).trim().split("\n")[0]}`);
  return r.stdout;
}

const PR = `number title url isDraft headRefName isCrossRepository reviewDecision updatedAt author{login} repository{nameWithOwner}
  closingIssuesReferences(first:5){nodes{number repository{nameWithOwner}}}
  commits(last:1){nodes{commit{statusCheckRollup{state}}}}`;
const QUERY = `query {
  mine: search(query:"is:pr is:open author:@me archived:false", type:ISSUE, first:50){nodes{...on PullRequest{${PR}}}}
}`;
const THEIRS = (slugs) => `query { found: search(query:"is:pr is:open archived:false -author:@me sort:updated-desc ${slugs.map((s) => `repo:${s}`).join(" ")}", type:ISSUE, first:100){nodes{...on PullRequest{${PR}}}} }`;

function pr(n) {
  return {
    repo: n.repository.nameWithOwner,
    number: n.number,
    title: n.title,
    url: n.url,
    draft: n.isDraft,
    branch: n.headRefName,
    fork: n.isCrossRepository,
    review: n.reviewDecision ?? null,
    ci: n.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state ?? null,
    author: n.author?.login ?? "",
    closes: (n.closingIssuesReferences?.nodes ?? []).filter(Boolean).map((i) => `${i.repository.nameWithOwner}#${i.number}`),
  };
}

async function prs() {
  const d = JSON.parse(await out("gh", ["api", "graphql", "-f", `query=${QUERY}`])).data;
  return d.mine.nodes.filter((n) => n.url).map(pr);
}

async function theirs(slugs) {
  const ok = slugs.filter((s) => /^[\w.-]+\/[\w.-]+$/.test(s));
  if (!ok.length) return [];
  const d = JSON.parse(await out("gh", ["api", "graphql", "-f", `query=${THEIRS(ok)}`])).data;
  return d.found.nodes.filter((n) => n.url).map(pr);
}

async function trees() {
  const repos = [];
  const list = [];
  const seen = new Set();
  for (const path of config.repos) {
    if (seen.has(path)) continue;
    seen.add(path);
    const origin = await exec("git", ["remote", "get-url", "origin"], { cwd: path }).catch(() => null);
    if (!origin || origin.code !== 0) continue;
    const slug = repoSlugOf(origin.stdout);
    repos.push({ path, slug });
    const r = await exec("git", ["worktree", "list", "--porcelain"], { cwd: path }).catch(() => null);
    if (!r || r.code !== 0) continue;
    for (const block of r.stdout.split("\n\n").slice(1)) {
      const lines = block.split("\n");
      const at = lines.find((l) => l.startsWith("worktree "))?.slice(9);
      const branch = lines.find((l) => l.startsWith("branch "))?.slice(7).replace(/^refs\/heads\//, "");
      if (at && branch && !lines.some((l) => l.startsWith("prunable"))) list.push({ repo: slug, path: at, branch });
    }
  }
  return { repos, trees: list };
}

export async function treeOn(repoPath, pr) {
  const r = await exec("git", ["worktree", "list", "--porcelain"], { cwd: repoPath }).catch(() => null);
  if (!r || r.code !== 0) return null;
  return treeIn(r.stdout, pr);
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

export async function load(prev, again = false, early = null) {
  const trackers = config.trackers;
  const found = trees();
  const others = trackers.length ? found.then(({ repos }) => theirs(repos.map((r) => r.slug))) : Promise.resolve([]);
  const [p, w, o, ...t] = await Promise.allSettled([prs(), found, others, ...trackers.map((x) => x.tickets())]);
  const merged = ticketsOf(t, prev?.tickets);
  const now = Date.now();
  const want = [...missing(merged.tickets, prev?.projects, now, again)];
  const look = (read, failed) => {
    const projects = projectsFrom(merged.tickets, read, prev?.projects, now);
    const keys = [...new Set([...(prev?.keys ?? []), ...projects.map((x) => x.key)])];
    const keyOf = keyFinder(patternOf(keys));
    const errors = [...failed, p, w, ...(w.status === "fulfilled" ? [o] : [])].filter((r) => r.status === "rejected").map((r) => String(r.reason?.message ?? r.reason));
    const own = p.status === "fulfilled" ? p.value : (prev?.prs ?? []).filter((x) => !x.linked);
    const linked = linkedTo(o.status === "fulfilled" ? o.value : (prev?.prs ?? []).filter((x) => x.linked), merged.tickets, keyOf);
    return {
      v: 3,
      at: now,
      trackers: trackers.map((x) => x.name),
      projects,
      keys,
      tickets: merged.tickets,
      prs: [...own.map((x) => ({ ...x, key: ticketOn(x, keyOf, merged.tickets) })), ...linked],
      repos: w.status === "fulfilled" ? w.value.repos : prev?.repos ?? [],
      trees: w.status === "fulfilled" ? w.value.trees : prev?.trees ?? [],
      errors: [...merged.errors, ...errors],
    };
  };
  if (early && want.length) early({ ...look([], []), reading: true });
  const asked = await Promise.allSettled(want.map(async ([i, keys]) => (await trackers[i]?.projects?.(keys)) ?? []));
  const read = asked.flatMap((r, n) => (r.status === "fulfilled" ? r.value.map((x) => ({ ...x, tracker: want[n][0] })) : []));
  return look(read, asked);
}

export async function ticketDetail(ticket) {
  const parts = await trackerOf(ticket)?.parts?.(ticket.key);
  return parts ? ticketView(parts) : detailView((await trackerOf(ticket)?.detail?.(ticket.key)) ?? "");
}

export const DEMO_DETAIL = ticketView({ description: "What the ticket asks for, in **Markdown**.\n\n- the first thing it needs\n- the second", who: "Jira", comments: [
  { author: "alice", at: "2026-12-01T09:00:00Z", body: "A comment on it." },
  { author: "bob", at: "2026-12-08T11:00:00Z", body: "A later answer, with `code` in it." },
] });

export const DEMO_TRACKERS = [{ name: "Jira", icon: "mods/work/logo-jira.svg" }, { name: "Linear", icon: "mods/work/logo-linear.svg" }];

export const DEMO = {
  v: 3,
  at: 0,
  errors: ["acli: ✗ Error: unauthorized: use 'acli [product] auth login' to authenticate"],
  projects: [
    { key: "ABC", name: "Acme", statuses: ["In Progress", "To Do"], tracker: 0, at: 0 },
    { key: "DEF", name: "Internal", statuses: ["Todo"], tracker: 1, at: 0 },
  ],
  keys: ["ABC", "DEF"],
  repos: [{ path: "/tmp/demo", slug: "acme/shop" }, { path: "/tmp/notes", slug: "acme/notes" }],
  tickets: [
    { key: "ABC-1", summary: "A ticket with a pull request", status: "In Progress", stage: "started", type: "Bug", priority: "High", project: "ABC", tracker: 0 },
    { key: "ABC-2", summary: "A ticket nobody started", status: "To Do", stage: "todo", type: "Task", priority: "Low", project: "ABC", tracker: 0 },
    { key: "DEF-1", summary: "A ticket from another tracker", status: "Todo", stage: "todo", type: "", priority: "", project: "DEF", tracker: 1 },
  ],
  prs: [
    { repo: "acme/shop", number: 7, title: "[ABC-1] Fix it", url: "https://example.com/7", draft: false, branch: "me/fix-it", review: "APPROVED", ci: "SUCCESS", author: "me", key: "ABC-1" },
    { repo: "acme/shop", number: 8, title: "Chore", url: "https://example.com/8", draft: true, branch: "me/chore", review: "CHANGES_REQUESTED", ci: "FAILURE", author: "me", key: null },
    { repo: "other/tools", number: 9, title: "Somewhere else", url: "https://example.com/9", draft: false, branch: "me/else", review: null, ci: "PENDING", author: "me", key: null },
    { repo: "acme/shop", number: 10, title: "[ABC-1] Review it", url: "https://example.com/10", draft: false, branch: "alice/abc-1-review", review: "REVIEW_REQUIRED", ci: "PENDING", author: "alice", key: "ABC-1", linked: true },
  ],
  trees: [
    { repo: "acme/shop", path: "/tmp/demo.fix-it", branch: "me/fix-it" },
    { repo: "acme/shop", path: "/tmp/demo.abc-1-more", branch: "me/ABC-1/more" },
    { repo: "acme/shop", path: "/tmp/demo.spike", branch: "me/spike" },
  ],
};
