// New worktree, made by worktrunk: asks for a branch in the focused pane's
// repo and opens its workspace. A branch with a worktree is not made again;
// otherwise `wt switch <branch>` runs (with `--create` when the branch is new),
// so worktrunk's hooks run. On failure the error stays until Enter.
// `new.mjs --open` is the action: it opens this script as the popup.
import { createInterface } from "node:readline/promises";

const NEEDS_CHECKOUT = "sheep-it: this plugin needs the whole repository checkout (plugins/lib and the mods are missing)";

async function modules() {
  try {
    const [{ exec }, { createSession }, { targetOf }, { treeIn }] = await Promise.all([
      import("herdr"),
      import("../lib/session.mjs"),
      import("../../worktrees/mods/worktree-new/branch.js"),
      import("../../prs/mods/prs/trees.js"),
    ]);
    return { exec, session: createSession(exec), targetOf, treeIn };
  } catch (e) {
    if (e?.code !== "ERR_MODULE_NOT_FOUND") throw e;
    console.error(NEEDS_CHECKOUT);
    process.exit(1);
  }
}

async function treeOn({ exec, treeIn }, folder, branch) {
  const r = await exec("git", ["worktree", "list", "--porcelain"], { cwd: folder });
  return r.code === 0 ? treeIn(r.stdout, { branch }) : null;
}

function switched(stdout) {
  try {
    return JSON.parse(stdout.slice(stdout.indexOf("{"), stdout.lastIndexOf("}") + 1)).path ?? null;
  } catch {
    return null;
  }
}

// The worktree's path and its branch, which is not what was typed for a remote's branch.
async function worktree(m, folder, typed) {
  const { branch, create } = await m.targetOf(m.exec, folder, typed);
  const existing = await treeOn(m, folder, branch);
  if (existing) return { path: existing, branch };
  const r = await m.exec("wt", ["switch", ...(create ? ["--create"] : []), branch, "--no-cd", "--yes", "--format", "json"], { cwd: folder, timeout: 300000 });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n").pop() || `wt exited with ${r.code}`);
  const path = switched(r.stdout) ?? (await treeOn(m, folder, branch));
  if (!path) throw new Error(`worktree made, but none is on ${branch}`);
  return { path, branch };
}

async function open(m) {
  const r = await m.exec(process.env.HERDR_BIN_PATH ?? "herdr", ["plugin", "pane", "open", "--plugin", "sheep-it.worktrees", "--entrypoint", "new"]);
  if (r.code !== 0) console.error((r.stderr || r.stdout).trim());
  process.exit(r.code);
}

async function popup(m) {
  const context = m.session.context();
  const folder = context?.focused_pane_cwd ?? context?.workspace_cwd;
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    if (!folder) throw new Error("No folder to start from: focus a pane in the repo.");
    const typed = (await prompt.question("branch: ")).trim();
    if (!typed) return;
    console.log(`Opening ${typed}…`);
    const { path, branch } = await worktree(m, folder, typed);
    await m.session.ensure(path, branch);
  } catch (e) {
    await prompt.question(`\n${e.message}\npress enter to close`);
    process.exitCode = 1;
  } finally {
    prompt.close();
  }
}

const m = await modules();
if (process.argv.includes("--open")) await open(m);
else await popup(m);
