import { config } from "../../work/mods/work/settings.js";
import { keyIn, slugOf, treeOn, trackerOf, projectOf, repoFor, landingAt } from "../../work/mods/work/data.js";

export const NOTHING_HERE = "Nothing in Work Switcher for this workspace";

export function landOn(rows, at, final) {
  const landed = landingAt(rows, at, final);
  if (!landed) return {};
  return landed.id ? { at: null, jump: landed.id, wanted: landed.id, note: null } : { at: null, note: NOTHING_HERE };
}

export const kidOf = (row) => row.kids.find((k) => k.space) ?? (row.space ? null : row.kids.find((k) => k.tree) ?? row.kids[0]) ?? null;

export const urlOf = (row) => (row.kind === "ticket" ? trackerOf(row.ticket)?.url?.(row.ticket.key) ?? null : row.pr?.url ?? null);

export const siteOf = (row) => (row.kind === "ticket" && trackerOf(row.ticket)?.name) || "browser";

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

export async function start(ticket, homes, { session, choose, last = {}, remember }) {
  if (!homes.length) throw new Error("config.js lists no local checkout");
  const repo = homes.length === 1 ? homes[0] : await choose(homes, repoFor(homes, last[ticket.project]));
  if (!repo) return null;
  await remember({ ...last, [ticket.project]: repo.path });
  const task = (trackerOf(ticket)?.startTask ?? config.startTask).replaceAll("{key}", ticket.key);
  return session.startAgent(repo.path, ticket.key, config.agent, task);
}

export async function move(ticket, statuses, { choose, ask, transition }) {
  if (!statuses.length) return { moved: false, note: `${ticket.key} cannot be moved from here` };
  const status = await choose(statuses);
  if (!status) return { moved: false, note: null };
  if ((await ask(`Move ${ticket.key} to ${status}? y/N`)).toLowerCase() !== "y") return { moved: false, note: null };
  await transition(ticket.key, status);
  return { moved: true, note: null };
}
