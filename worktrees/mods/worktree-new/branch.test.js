// Run with: node --test worktrees/mods/worktree-new/branch.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { branchExists, targetOf } from "./branch.js";

// herdr's exec, on node.
async function exec(cmd, args, { cwd }) {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8" });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

function git(cwd, ...args) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
}

// A clone of a repo with `main` and `feat`, on `main`, with no local `feat`.
function clone() {
  const root = mkdtempSync(join(tmpdir(), "worktree-new-"));
  const origin = join(root, "origin");
  git(root, "init", "--quiet", "--initial-branch=main", origin);
  git(origin, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "--allow-empty", "-m", "init");
  git(origin, "branch", "feat");
  git(root, "clone", "--quiet", origin, "repo");
  return join(root, "repo");
}

test("a branch only local exists", async () => {
  const repo = clone();
  git(repo, "branch", "mine");
  assert.equal(await branchExists(exec, repo, "mine"), true);
});

test("a branch only on origin exists, so it is switched to and tracks origin", async () => {
  assert.equal(await branchExists(exec, clone(), "feat"), true);
});

test("a branch on no remote is new", async () => {
  assert.equal(await branchExists(exec, clone(), "brand-new"), false);
});

test("a remote's branch typed with the remote's name is switched to by its own name", async () => {
  assert.deepEqual(await targetOf(exec, clone(), "origin/feat"), { branch: "feat", create: false });
});

test("a name no branch has is created, and one a branch has is not", async () => {
  const repo = clone();
  assert.deepEqual(await targetOf(exec, repo, "brand-new"), { branch: "brand-new", create: true });
  assert.deepEqual(await targetOf(exec, repo, "feat"), { branch: "feat", create: false });
});

test("a name git would not take as typed is refused", async () => {
  const repo = clone();
  for (const typed of ["-f", "a..b", "@", "@{-1}"]) {
    await assert.rejects(targetOf(exec, repo, typed), /not a branch name/, typed);
  }
});
