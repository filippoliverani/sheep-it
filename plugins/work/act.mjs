// What the picker does with a row, as main.js in the work mod does it: go to
// its workspace (making the worktree first through worktrunk), start the agent
// on a ticket, move a ticket. Moving is a real tracker write, so it happens
// only after the person typed y. The session, programs, questions and tracker
// are passed in, so tests run none of them.
import { config } from "../../work/mods/work/settings.js";
import { keyIn, slugOf, treeOn, trackerOf, projectOf, repoFor } from "../../work/mods/work/data.js";

// The row a ticket's Enter acts on: its pull request or worktree with a
// workspace, else, when the ticket has no workspace of its own, its first
// worktree, else its first pull request (main.js:157).
export const kidOf = (row) => row.kids.find((k) => k.space) ?? (row.space ? null : row.kids.find((k) => k.tree) ?? row.kids[0]) ?? null;

export const urlOf = (row) => (row.kind === "ticket" ? trackerOf(row.ticket)?.url?.(row.ticket.key) ?? null : row.pr?.url ?? null);

export const siteOf = (row) => (row.kind === "ticket" && trackerOf(row.ticket)?.name) || "browser";

// What Enter does on the row, in the header's words (main.js:155-164).
export function verbOf(row, data) {
  const homes = data?.repos ?? [];
  if (row.kind === "ticket") {
    const kid = kidOf(row);
    if (kid) return verbOf(kid, data);
    if (row.space) return "go to workspace";
    return !homes.length && urlOf(row) ? `open in ${siteOf(row)}` : `start with ${config.agent[0]}${homes.length > 1 ? " in…" : ""}`;
  }
  if (row.space) return "go to workspace";
  if (row.tree) return "open a workspace on its worktree";
  return homes.some((r) => r.slug === row.pr.repo) ? "make the worktree and open" : "open in browser";
}

// The statuses a ticket can be moved to; none while project names are being
// read, or when its tracker cannot move tickets (main.js:353).
export function movesOf(ticket, data) {
  if (data?.reading || !trackerOf(ticket)?.transition) return [];
  return (projectOf(data, ticket)?.statuses ?? []).filter((s) => s !== ticket.status);
}

// The worktree of a pull request with none yet: `wt switch pr:N`, so
// worktrunk's hooks run; a fork's pull request is never looked up by branch.
async function worktreeOf(repo, pr, { exec, say }) {
  const path = await treeOn(repo.path, pr);
  if (path) return path;
  say(`Making a worktree for #${pr.number}…`);
  const r = await exec("wt", ["switch", `pr:${pr.number}`, "--no-cd", "--yes", "--format", "json"], { cwd: repo.path, timeout: 300000 });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n").pop());
  let made = null;
  try { made = JSON.parse(r.stdout.slice(r.stdout.indexOf("{"), r.stdout.lastIndexOf("}") + 1)).path; } catch {}
  made ??= await treeOn(repo.path, pr);
  if (!made) throw new Error(`worktree made, but none is on ${pr.branch}`);
  return made;
}

// Enter (main.js:166-204). `deps`: session, exec, browse(url), say(text),
// start(ticket), looked() after a worktree was made.
export async function go(row, data, deps) {
  if (!row || row.kind === "project") return;
  if (row.kind === "ticket") {
    const kid = kidOf(row);
    if (kid) return go(kid, data, deps);
    if (row.space) return deps.session.focus(row.space.id);
    const link = urlOf(row);
    if (!(data.repos ?? []).length && link) return deps.browse(link);
    return deps.start(row.ticket);
  }
  if (row.space) return deps.session.focus(row.space.id);
  const branch = (row.tree ?? row.pr).branch;
  const name = [row.pr?.key ?? keyIn(data)(branch), slugOf(branch)].filter(Boolean).join(" ");
  if (row.tree) return deps.session.ensure(row.tree.path, name);
  const repo = data.repos.find((r) => r.slug === row.pr.repo);
  if (!repo) return deps.browse(row.pr.url);
  deps.say(`Opening #${row.pr.number}…`);
  await deps.session.ensure(await worktreeOf(repo, row.pr, deps), name);
  await deps.looked?.();
}

// Starts the agent on a ticket in a new workspace on a checkout
// (main.js:210-224). With several checkouts, `choose(repos, at)` asks which,
// on the one last used for the ticket's project, and nothing starts until one
// is chosen. `last` and `remember` are repos.json.
export async function start(ticket, homes, { session, choose, last = {}, remember }) {
  if (!homes.length) throw new Error("config.js lists no local checkout");
  const repo = homes.length === 1 ? homes[0] : await choose(homes, repoFor(homes, last[ticket.project]));
  if (!repo) return null;
  await remember({ ...last, [ticket.project]: repo.path });
  const task = (trackerOf(ticket)?.startTask ?? config.startTask).replaceAll("{key}", ticket.key);
  return session.startAgent(repo.path, ticket.key, config.agent, task);
}

// Moves a ticket to one of `statuses`: `choose(statuses)` asks which, then
// `ask()` asks y/N, and only y calls `transition(key, status)`.
export async function move(ticket, statuses, { choose, ask, transition }) {
  if (!statuses.length) return { moved: false, note: `${ticket.key} cannot be moved from here` };
  const status = await choose(statuses);
  if (!status) return { moved: false, note: null };
  if ((await ask(`Move ${ticket.key} to ${status}? y/N`)).toLowerCase() !== "y") return { moved: false, note: null };
  await transition(ticket.key, status);
  return { moved: true, note: null };
}
