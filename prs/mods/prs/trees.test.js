import test from "node:test";
import assert from "node:assert/strict";
import { treeIn } from "./trees.js";

const LISTING = [
  "worktree /src/shop\nHEAD a1\nbranch refs/heads/main",
  "worktree /src/shop.fix-it\nHEAD b2\nbranch refs/heads/me/fix-it",
  "",
].join("\n\n");

test("a PR from the repo is found on the worktree on its branch", () => {
  assert.equal(treeIn(LISTING, { branch: "me/fix-it", fork: false }), "/src/shop.fix-it");
});

test("a fork's PR from its main is not found on the main checkout", () => {
  assert.equal(treeIn(LISTING, { branch: "main", fork: true }), null);
});
