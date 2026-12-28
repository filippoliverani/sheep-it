// Who gets the notes. Imports neither `herdr` nor `gpui-kit`, so its rules run under node.

// Same rule as `spaceAt` in work/mods/work/data.js and prs/mods/prs/data.js; a change there needs this one too.
export function spaceAt(path, sp, ps) {
  return sp.filter((s) => !s.machine).find((s) => {
    const tabs = new Set((s.tabs ?? []).map((c) => c.id));
    const at = ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
    return at === path || at?.startsWith(`${path}/`);
  }) ?? null;
}

// The agents of one space, the one to offer first: not waiting for an answer, and changed most recently.
export function targetsOf(agents, spaceId) {
  const waits = (a) => (a.status === "blocked" ? 1 : 0);
  return agents.filter((a) => a.space === spaceId)
    .sort((a, b) => waits(a) - waits(b) || (b.seq ?? 0) - (a.seq ?? 0))
    .map((a) => ({ address: a.address, name: a.program?.name ?? a.app ?? "agent", status: a.status }));
}

// What the button row says and what ⏎ does. `starts` is the agent a start would run, null when none is installed.
export function askOf({ target, at, count, starts }) {
  if (target) return { button: `Send to ${target.name}`, line: count > 1 ? `${at + 1} of ${count} agents here · tab for the next` : null, can: "send" };
  if (starts) return { button: `Start ${starts} with these notes`, line: "No agent is running in this worktree", can: "start" };
  return { button: null, line: "No agent is running in this worktree and none is installed", can: "copy" };
}

export const reviewTab = (space) => space?.tabs?.find((c) => c.named && c.name === "review") ?? null;

// Why `hc send` typed nothing. Run by a mod it answers in JSON, `{ error: { kind, message } }`.
export function refusalOf({ stderr, stdout }, name) {
  const said = (stderr || stdout).trim();
  let error = null;
  try { error = JSON.parse(said).error; } catch {}
  if (error?.kind === "blocked") return `${name} is waiting for an answer · answer it, then ⏎ again`;
  return error?.message ?? said.split("\n")[0];
}
