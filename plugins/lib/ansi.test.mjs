import test from "node:test";
import assert from "node:assert/strict";
import { cut, pad, fg } from "./ansi.mjs";

test("cut counts a wide character as two cells", () => {
  assert.equal(cut("ab日本語", 5), "ab日…");
  assert.equal(cut("ab日本", 6), "ab日本");
  assert.equal(cut("fix 🚀 now", 6), "fix …");
  assert.equal(pad("日本", 6), "日本  ");
});

test("colour codes take no cells", () => {
  assert.equal(pad(fg("red")("ab"), 4), "\x1b[31mab\x1b[39m  ");
});
