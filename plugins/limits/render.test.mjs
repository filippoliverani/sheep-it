process.env.TZ = "UTC";
import test from "node:test";
import assert from "node:assert/strict";
import { lines } from "./render.mjs";
import { viewOf, demo } from "../../limits/mods/limits/usage.js";

const NOW = Date.parse("2026-12-04T14:56:00Z");
const plain = (text) => text.replace(/\x1b\[[0-9;]*m/g, "");

test("a row over its limit says so in words, not only in red", () => {
  const shown = lines(viewOf(demo("near", NOW), NOW), 80).map(plain);
  const row = shown.find((line) => line.startsWith("Weekly (all models)"));
  assert.match(row, /████████████████████ +100% +limit reached/);
  assert.ok(shown.some((line) => /112% +limit reached/.test(line)));
});

test("a failed look prints what to do", () => {
  const shown = lines(viewOf(demo("failed", NOW), NOW), 80).map(plain);
  assert.deepEqual(shown.slice(0, 2), ["! Claude Code's sign-in has expired.", "  Start claude once so it renews it, then press r."]);
});
