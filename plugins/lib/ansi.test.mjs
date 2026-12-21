import test from "node:test";
import assert from "node:assert/strict";
import { cut, pad, fg, dim, bold, line } from "./ansi.mjs";

// This file asserts colour codes: a NO_COLOR in the shell that runs it must not decide the result.
delete process.env.NO_COLOR;

test("cut counts a wide character as two cells", () => {
  assert.equal(cut("ab日本語", 5), "ab日…");
  assert.equal(cut("ab日本", 6), "ab日本");
  assert.equal(cut("fix 🚀 now", 6), "fix …");
  assert.equal(pad("日本", 6), "日本  ");
});

test("colour codes take no cells", () => {
  assert.equal(pad(fg("red")("ab"), 4), "\x1b[31mab\x1b[39m  ");
});

test("NO_COLOR takes the colour and keeps bold and dim", (t) => {
  t.after(() => delete process.env.NO_COLOR);
  const red = fg("red");

  process.env.NO_COLOR = "1";

  assert.equal(red("ab"), "ab");
  assert.equal(fg("bright-blue")("ab"), "ab");
  assert.equal(dim("ab"), "\x1b[2mab\x1b[22m");
  assert.equal(bold("ab"), "\x1b[1mab\x1b[22m");
});

test("an empty NO_COLOR keeps the colour", (t) => {
  t.after(() => delete process.env.NO_COLOR);

  process.env.NO_COLOR = "";

  assert.equal(fg("red")("ab"), "\x1b[31mab\x1b[39m");
});

test("a line ends its tail on the right edge", () => {
  assert.equal(line("a label", ["who state ✓"], 24), "a label      who state ✓");
});

test("a line too narrow for its tail draws the fullest shorter tail that leaves the label ten cells", () => {
  const tails = ["who state ✓", "state ✓", "✓"];

  assert.equal(line("a long label", tails, 22), "a long la… who state ✓");
  assert.equal(line("a long label", tails, 20), "a long label state ✓");
  assert.equal(line("a long label", tails, 16), "a long label   ✓");
});

test("a line narrower than its barest tail gives the label's cells to the tail, then cuts the tail", () => {
  assert.equal(line("a long label", ["a long state"], 18), "a lo… a long state");
  assert.equal(line("a long label", ["a long state"], 10), "… a long …");
});
