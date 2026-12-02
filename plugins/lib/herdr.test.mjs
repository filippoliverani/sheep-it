import test from "node:test";
import assert from "node:assert/strict";
import { exec } from "./herdr.mjs";
import { problemOf } from "../../prs/mods/prs/problems.js";

test("a failing program resolves with its code and stderr", async () => {
  const r = await exec("sh", ["-c", "echo partial; echo 'gh: Bad credentials' >&2; exit 3"]);
  assert.deepEqual(r, { code: 3, stdout: "partial\n", stderr: "gh: Bad credentials\n" });
});

test("a missing program rejects, and problems.js says it is not installed", async () => {
  const e = await exec("sheep-it-no-such-program", ["--version"]).then(() => null, (e) => e);
  assert.ok(e, "exec resolved for a program that does not exist");
  assert.equal(problemOf(e.message, "r", {}).kind, "missing");
});
