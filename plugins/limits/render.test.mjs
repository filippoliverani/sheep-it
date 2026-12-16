process.env.TZ = "UTC";
import test from "node:test";
import assert from "node:assert/strict";
import { lines } from "./render.mjs";
import { viewOf, demo } from "../../limits/mods/limits/usage.js";

const NOW = Date.parse("2026-12-04T14:56:00Z");
const plain = (text) => text.replace(/\x1b\[[0-9;]*m/g, "");

test("a row over its limit says so in words, not only in red", () => {
  const shown = lines(viewOf(demo("near", NOW).claude, NOW), 80).map(plain);
  const row = shown.find((line) => line.startsWith("Weekly (all models)"));
  assert.match(row, /████████████████████ +100% +limit reached/);
  assert.ok(shown.some((line) => /112% +limit reached/.test(line)));
});

test("one agent draws no tab line", () => {
  assert.deepEqual(lines(viewOf(demo("empty", NOW).claude, NOW), 80, { labels: ["Claude"], open: 0, none: null }).map(plain),
    ["This account has no plan limits to show.", "Updated just now"]);
});

test("two agents draw their labels with the open one bold", () => {
  const shown = lines(viewOf(demo("tabs", NOW).codex, NOW), 80, { labels: ["Claude", "Codex"], open: 1, none: null });
  assert.equal(shown[0], "\x1b[2mClaude\x1b[22m   \x1b[1mCodex\x1b[22m");
  assert.equal(shown[1], "");
});

test("a tab with no source draws its answer", () => {
  const none = { text: "opencode publishes no plan usage this pane can read.", fix: "Its limits are its provider's." };
  assert.deepEqual(lines(viewOf(null, NOW), 80, { labels: ["opencode", "Claude"], open: 0, none }).map(plain),
    ["opencode   Claude", "", "opencode publishes no plan usage this pane can read.", "  Its limits are its provider's."]);
});

test("a failed look prints what to do", () => {
  const shown = lines(viewOf(demo("failed", NOW).claude, NOW), 80).map(plain);
  assert.deepEqual(shown.slice(0, 2), ["! Claude Code's sign-in has expired.", "  Start claude once so it renews it, then press r."]);
});
