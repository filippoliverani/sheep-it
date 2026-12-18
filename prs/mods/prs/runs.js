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

// Writes the run's inputs (`{ <file name>: text }`), starts the agent in `worktree` and returns its pid; the agent keeps running after this.
export async function launch({ dir, worktree, prompt, inputs, meta, argv }) {
  await out("mkdir", ["-p", dir]);
  await writeTextFile(`${dir}/prompt.txt`, prompt, null);
  for (const [name, text] of Object.entries(inputs)) await writeTextFile(`${dir}/${name}`, text, null);
  await writeTextFile(`${dir}/meta.json`, JSON.stringify(meta, null, 2), null);
  const { cmd, args } = launchOf(dir, argv);
  await out(cmd, args, { cwd: worktree });
  return Number((await readTextFile(`${dir}/pid`))?.trim());
}

export async function runFiles(dir) {
  const [code, stdout, stderr, answer, meta] = await Promise.all(["code", "stdout.json", "stderr.txt", "out.json", "meta.json"].map((f) => readTextFile(`${dir}/${f}`)));
  return { code, stdout, stderr, out: answer, meta };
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

export const gitIn = (path) => (args) => exec("git", args, { cwd: path, timeout: 60000 }).catch(() => null);

// A real write: one review on GitHub. `exec` has no stdin, so the payload goes through a file in the run's folder.
export async function postReview(repo, number, payload, dir) {
  const file = `${dir}/review-${Date.now()}.json`;
  await writeTextFile(file, JSON.stringify(payload), null);
  await out("gh", ["api", `repos/${repo}/pulls/${number}/reviews`, "--method", "POST", "--input", file]);
}

// What an address review reads from GitHub: the reviews, conversation comments and review threads (probe A2, 2026-12-16).
const ADDRESS = "query($url:URI!){resource(url:$url){...on PullRequest{ number headRefName headRefOid "
  + "reviews(last:100){nodes{id author{login __typename} state body submittedAt url}} "
  + "comments(last:100){nodes{id author{login __typename} body createdAt url}} "
  + "reviewThreads(first:100){nodes{id isResolved isOutdated path line opening:comments(first:1){nodes{author{login __typename} body createdAt url diffHunk}} "
  + "comments(last:50){nodes{author{login __typename} body createdAt url diffHunk}}}} }}}";

export async function addressInput(url) {
  const said = JSON.parse(await out("gh", ["api", "graphql", "-f", `query=${ADDRESS}`, "-f", `url=${url}`]));
  if (!said?.data?.resource) throw new Error(`gh: no pull request at ${url}`);
  return said.data.resource;
}

// A fix run stopped mid-rebase leaves a rebase in progress on a detached HEAD, which `status --porcelain` does not show.
export async function worktreeState(path) {
  const status = await exec("git", ["status", "--porcelain"], { cwd: path }).catch(() => null);
  const branch = await exec("git", ["symbolic-ref", "-q", "HEAD"], { cwd: path }).catch(() => null);
  const where = await exec("git", ["rev-parse", "--path-format=absolute", "--git-path", "rebase-merge/head-name", "--git-path", "rebase-apply/head-name"], { cwd: path }).catch(() => null);
  const marks = where?.code === 0 ? where.stdout.split("\n").filter(Boolean) : [];
  const rebasing = (await Promise.all(marks.map((f) => readTextFile(f)))).some((t) => t !== null);
  return { head: await headOf(path), dirty: status?.code !== 0 || Boolean(status.stdout.trim()), detached: branch?.code !== 0, rebasing };
}

// The branch checked out in `path` and where it pushes; each part null when git has none.
export async function upstreamOf(path) {
  const branch = (await out("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: path })).trim();
  const get = async (name) => {
    const r = await exec("git", ["config", `branch.${branch}.${name}`], { cwd: path }).catch(() => null);
    return r?.code === 0 ? r.stdout.trim() || null : null;
  };
  return { branch, remote: await get("remote"), pushRemote: await get("pushRemote"), merge: await get("merge") };
}

export async function diffSince(path, from) {
  return out("git", ["diff", from, "HEAD"], { cwd: path });
}

// Real writes, each run only after its confirming second key: the reset of ⇧D, and Submit's push, comment and re-request.
export async function resetTo(path, sha) {
  await exec("git", ["rebase", "--abort"], { cwd: path }).catch(() => null);
  await out("git", ["reset", "--hard", sha], { cwd: path });
}

export async function push(path, args) {
  await out("git", args, { cwd: path, timeout: 120000 });
}

export async function postComment(url, body, dir) {
  const file = `${dir}/comment-${Date.now()}.md`;
  await writeTextFile(file, body, null);
  await out("gh", ["pr", "comment", url, "--body-file", file]);
}

export async function requestReviews(repo, number, logins) {
  await out("gh", ["api", `repos/${repo}/pulls/${number}/requested_reviewers`, "--method", "POST", ...logins.flatMap((l) => ["-f", `reviewers[]=${l}`])]);
}

export async function commitsSince(repo, from, to) {
  const said = (await out("gh", ["api", `repos/${repo}/compare/${from}...${to}`, "--jq", ".ahead_by"]).catch(() => "")).trim();
  return /^\d+$/.test(said) ? Number(said) : null;
}
