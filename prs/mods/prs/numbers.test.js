import test from "node:test";
import assert from "node:assert/strict";
import { numberWidth } from "./numbers.js";

test("the number column is as wide as the widest number, so every title starts on one edge", () => {
  assert.equal(numberWidth([]), 32);
  assert.equal(numberWidth([1, 12, 482]), 32);
  assert.equal(numberWidth([7, 12345]), 46);
});
