// The look, as refresh() in work/mods/work/main.js does it inside the app:
// tickets, pull requests and worktrees through the mod's load(), written to
// data.json, then `$ticket` on each workspace whose worktree branch, or that
// branch's pull request, names a ticket key. This file is the only writer of
// data.json. `node look.mjs [--again]`: --again also reads every project's
// name and statuses again.
import { existsSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { exec } from "../lib/herdr.mjs";
import * as state from "../lib/state.mjs";
import { createSession } from "../lib/session.mjs";
import { configure } from "../../work/mods/work/settings.js";
import { load, keyIn, fresh } from "../../work/mods/work/data.js";

export const MOD_DIR = fileURLToPath(new URL("../../work/mods/work", import.meta.url));
const SOURCE = "plugin:sheep-it.work";

// A look in an older shape, or made with other trackers, is not used, as in the mod.
export { fresh };

function real(path) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

// The look with each worktree at its real path: the session reports pane
// folders as real paths, and the mod compares them as strings.
export const onDisk = (data) => data && { ...data, trees: (data.trees ?? []).map((w) => ({ ...w, path: real(w.path) })) };

function placeOf(space, ps) {
  const tabs = new Set((space.tabs ?? []).map((t) => t.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || space.folder;
}

// Workspace id -> the ticket key its worktree is on, or null.
export function ticketsOn(data, sp, ps) {
  const keyOf = keyIn(data);
  const trees = onDisk(data).trees.sort((a, b) => b.path.length - a.path.length);
  return new Map(sp.map((s) => {
    const at = placeOf(s, ps);
    const tree = at ? trees.find((w) => at === w.path || at.startsWith(`${w.path}/`)) : null;
    if (!tree) return [s.id, null];
    const pr = data.prs.find((p) => !p.fork && p.repo === tree.repo && p.branch === tree.branch);
    return [s.id, keyOf(tree.branch) ?? pr?.key ?? null];
  }));
}

export async function look({ store, session, load, again = false }) {
  return store.locked("look", async () => {
    const before = fresh(await store.read("data"));
    // load() hands over a first look while it reads project names; both are
    // written, in order.
    let writing = Promise.resolve();
    const early = (first) => { writing = writing.then(() => store.write("data", first)); };
    const next = await load(before, again, early);
    await writing;
    await store.write("data", next);
    const { sp, ps } = await session.spacesAndPanes();
    const on = ticketsOn(next, sp, ps);
    for (const s of sp) await session.tokens(s.id, SOURCE, { ticket: on.get(s.id) });
    return next;
  });
}

// Loads config.js from the plugin's config dir, in the mod's format. Its
// `./jira.js` and `./linear.js` imports resolve in the mod folder (lib/register.mjs).
export async function boot() {
  process.env.SHEEP_MOD_DIR = MOD_DIR;
  const dir = process.env.HERDR_PLUGIN_CONFIG_DIR;
  const file = dir ? join(dir, "config.js") : null;
  if (!file || !existsSync(file)) return { file, missing: true, error: null };
  return { file, missing: false, error: await configure(() => import(pathToFileURL(file).href)) };
}

export async function run({ again = false } = {}) {
  // tick.sh's stamp: a look started from the picker counts too, so an event right after it does not start another.
  await state.touch("last-look");
  const { missing, error } = await boot();
  if (missing) return null;
  if (error) throw new Error(`config.js: ${error}`);
  return look({ store: state, session: createSession(exec), load, again });
}

if (process.argv[1] && real(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await run({ again: process.argv.includes("--again") });
}
