// Whether a branch exists, apart from main.js so a test can load it without herdr.

// Whether `branch` exists in the repo at `folder`: a local branch, or a remote's,
// which `wt switch` checks out as a local branch tracking it. `exec` is herdr's.
export async function branchExists(exec, folder, branch) {
  const refs = await exec("git", ["for-each-ref", "--count=1", "--format=%(refname)", `refs/heads/${branch}`, `refs/remotes/*/${branch}`], { cwd: folder });
  return refs.code === 0 && refs.stdout.trim() !== "";
}

const hasRef = async (exec, folder, ref) => {
  const r = await exec("git", ["for-each-ref", "--count=1", "--format=%(refname)", ref], { cwd: folder });
  return r.code === 0 && r.stdout.trim() === ref;
};

// What `wt switch` gets for the name typed: { branch, create }. A remote's
// branch typed with the remote's name (origin/feat) is switched to by its own
// name, as worktrunk tracks it; a local branch of that name wins. Throws for a
// name git would not take as typed: an option, `@`, or what check-ref-format
// refuses or rewrites (`@{-1}` becomes the previous branch).
export async function targetOf(exec, folder, typed) {
  const refused = new Error(`“${typed}” is not a branch name`);
  if (typed.startsWith("-") || typed === "@") throw refused;
  const valid = await exec("git", ["check-ref-format", "--branch", typed], { cwd: folder });
  if (valid.code !== 0 || valid.stdout.trim() !== typed) throw refused;
  if (!(await hasRef(exec, folder, `refs/heads/${typed}`)) && (await hasRef(exec, folder, `refs/remotes/${typed}`))) {
    return { branch: typed.slice(typed.indexOf("/") + 1), create: false };
  }
  return { branch: typed, create: !(await branchExists(exec, folder, typed)) };
}
