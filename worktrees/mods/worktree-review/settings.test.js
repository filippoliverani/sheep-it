import test from "node:test";
import assert from "node:assert/strict";
import { config, configure } from "./settings.js";

const TUICR = { command: ["tuicr", "--stdout", "-w", "-r", "{base}..HEAD"], notes: ["cat", "{printed}"] };
const missing = (e) => () => Promise.reject(e);
const mine = (settings) => () => Promise.resolve({ default: settings });

test("no config.js is tuicr", async () => {
  // Node names a missing module by its code; Herdr's import only in words.
  assert.equal(await configure(missing(Object.assign(new Error("Cannot find module"), { code: "ERR_MODULE_NOT_FOUND" }))), null);
  assert.deepEqual(config.review, TUICR);
  assert.equal(await configure(missing(new Error("cannot resolve module `./config.js` from `/mods/worktree-review/settings.js?v=3`"))), null);
  assert.deepEqual(config.review, TUICR);
});

test("a tool of your own without notes only looks", async () => {
  assert.equal(await configure(mine({ review: { command: ["hunk", "diff"] } })), null);
  assert.deepEqual(config.review, { command: ["hunk", "diff"], notes: null });
});

test("a command that is not a list of words is refused and the setting stays", async () => {
  await configure(mine({ review: { command: ["hunk", "diff"] } }));
  assert.equal(typeof (await configure(mine({ review: { command: "tuicr -w" } }))), "string");
  assert.deepEqual(config.review.command, ["hunk", "diff"]);
});

test("notes that are not a list of words are refused", async () => {
  assert.equal(typeof (await configure(mine({ review: { command: ["tuicr"], notes: "stdout" } }))), "string");
});
