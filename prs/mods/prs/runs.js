// The machine side of an agent review: the pull request's head and diff, a run's folder, its process, posting.
// Not in data.js: the terminal plugins import data.js, and their `herdr` shim has only `exec`.
import { exec, readTextFile, writeTextFile } from "herdr";
import { launchOf, probeOf, isRun, stopOf } from "./review.js";

// gh's first line on failure, as `out()` in data.js says it.
async function out(cmd, args, options = {}) {
  const r = await exec(cmd, args, { timeout: 60000, ...options }).catch((e) => { throw new Error(`${cmd}: ${e?.message ?? e}`); });
  if (r.code !== 0) throw new Error(`${cmd}: ${(r.stderr || r.stdout).trim().split("\n")[0]}`);
  return r.stdout;
}

export async function pullOf(url) {
  const head = (await out("gh", ["pr", "view", url, "--json", "headRefOid", "--jq", ".headRefOid"])).trim();
  const patch = await out("gh", ["pr", "diff", url]);
  return { head, patch };
}

// Writes the run's inputs, starts the agent in `worktree` and returns its pid; the agent keeps running after this.
export async function launch({ dir, worktree, prompt, patch, meta, argv }) {
  await out("mkdir", ["-p", dir]);
  await writeTextFile(`${dir}/prompt.txt`, prompt, null);
  await writeTextFile(`${dir}/diff.patch`, patch, null);
  await writeTextFile(`${dir}/meta.json`, JSON.stringify(meta, null, 2), null);
  const { cmd, args } = launchOf(dir, argv);
  await out(cmd, args, { cwd: worktree });
  return Number((await readTextFile(`${dir}/pid`))?.trim());
}

export async function runFiles(dir) {
  const [code, stdout, stderr, answer] = await Promise.all(["code", "stdout.json", "stderr.txt", "out.json"].map((f) => readTextFile(`${dir}/${f}`)));
  return { code, stdout, stderr, out: answer };
}

// Whether the run in `dir` still runs as `pid`: a pid another process took since is not that run.
export async function alive(pid, dir) {
  const { cmd, args } = probeOf(pid);
  const r = await exec(cmd, args).catch(() => null);
  return r?.code === 0 && isRun(r.stdout, dir);
}

// Kills a run that still runs, the agent with it; a pid another process took since is left alone.
export async function stop(pid, dir) {
  if (!(await alive(pid, dir))) return;
  const { cmd, args } = stopOf(pid);
  await out(cmd, args);
}

export async function headOf(path) {
  const r = await exec("git", ["rev-parse", "HEAD"], { cwd: path }).catch(() => null);
  return r?.code === 0 ? r.stdout.trim() : null;
}

// A real write: one review on GitHub. `exec` has no stdin, so the payload goes through a file in the run's folder.
export async function postReview(repo, number, payload, dir) {
  const file = `${dir}/review-${Date.now()}.json`;
  await writeTextFile(file, JSON.stringify(payload), null);
  await out("gh", ["api", `repos/${repo}/pulls/${number}/reviews`, "--method", "POST", "--input", file]);
}

export async function commitsSince(repo, from, to) {
  const said = (await out("gh", ["api", `repos/${repo}/compare/${from}...${to}`, "--jq", ".ahead_by"]).catch(() => "")).trim();
  return /^\d+$/.test(said) ? Number(said) : null;
}
