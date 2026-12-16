process.env.TZ = "UTC";
import test from "node:test";
import assert from "node:assert/strict";
import { viewOf, due, demo, demoAgents } from "./usage.js";

const NOW = Date.parse("2026-12-04T14:56:00Z");

function limit(fields) {
  return { kind: "session", name: "Session (5h)", percent: 57.8, severity: "normal", resetsAt: null, share: null, ...fields };
}

function data(fields) {
  return { at: NOW, got: NOW, limits: [limit({})], credits: null, error: null, ...fields };
}

const rowOf = (fields) => viewOf(data({ limits: [limit(fields)] }), NOW).rows[0];

test("a limit under 80 is normal", () => {
  const row = rowOf({ percent: 79.9 });
  assert.equal(row.level, "normal");
  assert.equal(row.tag, null);
  assert.equal(row.label, "Session (5h): 79.9%");
});

test("a limit from 80 is near", () => {
  const row = rowOf({ percent: 80 });
  assert.equal(row.level, "near");
  assert.equal(row.tag, "near limit");
  assert.equal(row.label, "Session (5h): 80%, near limit");
});

test("a limit from 100 is reached", () => {
  const row = rowOf({ percent: 100 });
  assert.equal(row.level, "over");
  assert.equal(row.tag, "limit reached");
});

test("a limit over 100 fills the bar and keeps its number", () => {
  const row = rowOf({ percent: 112 });
  assert.equal(row.fill, 100);
  assert.equal(row.percent, "112%");
});

test("a severity other than normal counts as near", () => {
  assert.equal(rowOf({ percent: 20, severity: "warning" }).level, "near");
});

test("the reset line gives the local time and the distance", () => {
  assert.equal(rowOf({ resetsAt: Date.parse("2026-12-04T17:10:00Z") }).resets, "resets Fri 04 Dec 17:10 · in 2 h 14 min");
});

test("a reset time that has passed reads resetting now", () => {
  assert.equal(rowOf({ resetsAt: NOW - 1000 }).resets, "resetting now");
});

test("a limit with no reset time has no reset line", () => {
  assert.equal(rowOf({ resetsAt: null }).resets, "");
});

test("the credits line says on, or off with the reason in words", () => {
  assert.equal(viewOf(data({ credits: { on: true, reason: null } }), NOW).credits, "Usage credits: on");
  assert.equal(viewOf(data({ credits: { on: false, reason: "out_of_credits" } }), NOW).credits, "Usage credits: off (out of credits)");
  assert.equal(viewOf(data({ credits: { on: false, reason: null } }), NOW).credits, "Usage credits: off (disabled)");
  assert.equal(viewOf(data({ credits: null }), NOW).credits, null);
});

test("no data yet is loading", () => {
  assert.equal(viewOf(null, NOW).state, "loading");
});

test("no limits is empty", () => {
  const view = viewOf(data({ limits: [] }), NOW);
  assert.equal(view.state, "empty");
  assert.equal(view.problem, null);
});

test("no limits with an error is failed", () => {
  const view = viewOf(data({ limits: [], got: null, error: { kind: "offline", detail: "fetch failed" } }), NOW);
  assert.equal(view.state, "failed");
  assert.equal(view.problem.text, "No connection to api.anthropic.com.");
  assert.equal(view.problem.quiet, true);
});

test("a failed look over old rows keeps them and says what failed", () => {
  const view = viewOf(data({ got: NOW - 12 * 60000, error: { kind: "offline", detail: "fetch failed" } }), NOW);
  assert.equal(view.state, "ready");
  assert.equal(view.rows.length, 1);
  assert.equal(view.problem.detail, "fetch failed");
  assert.equal(view.updated, "Updated 12 min ago");
});

test("an expired sign-in tells the person to start claude", () => {
  const view = viewOf(data({ limits: [], got: null, error: { kind: "expired", detail: "HTTP 401" } }), NOW);
  assert.match(view.problem.fix, /claude/);
  assert.equal(view.problem.quiet, false);
});

test("a look is due after ten seconds", () => {
  assert.equal(due({ at: NOW - 9999 }, NOW), false);
  assert.equal(due({ at: NOW - 10000 }, NOW), true);
});

test("a look is due when there is none", () => {
  assert.equal(due(null, NOW), true);
});

test("the full demo draws three calm limits", () => {
  const view = viewOf(demo("full", NOW).claude, NOW);
  assert.equal(view.state, "ready");
  assert.deepEqual(view.rows.map((r) => r.name), ["Session (5h)", "Weekly (all models)", "Weekly (Fable)"]);
  assert.equal(view.rows[0].resets, "resets Fri 04 Dec 17:10 · in 2 h 14 min");
  assert.deepEqual(viewOf(demo(true, NOW).claude, NOW), view);
});

test("the near demo draws a near and a reached limit", () => {
  const view = viewOf(demo("near", NOW).claude, NOW);
  assert.deepEqual(view.rows.map((r) => r.tag), ["near limit", "limit reached", "limit reached"]);
  assert.equal(view.credits, "Usage credits: on");
});

test("the long demo draws six limits with the longest strings", () => {
  const view = viewOf(demo("long", NOW).claude, NOW);
  assert.equal(view.rows.length, 6);
  assert.ok(view.rows.some((r) => r.resets === ""));
  assert.ok(view.rows.some((r) => r.name === "Monthly pool"));
  assert.equal(view.credits, "Usage credits: off (spend limit reached for this billing period)");
});

test("the empty demo draws no limits and no problem", () => {
  const view = viewOf(demo("empty", NOW).claude, NOW);
  assert.equal(view.state, "empty");
  assert.equal(view.problem, null);
});

test("the failed demo draws an expired sign-in", () => {
  const view = viewOf(demo("failed", NOW).claude, NOW);
  assert.equal(view.state, "failed");
  assert.equal(view.problem.text, "Claude Code's sign-in has expired.");
});

test("the stale demo draws old rows under a problem", () => {
  const view = viewOf(demo("stale", NOW).claude, NOW);
  assert.equal(view.state, "ready");
  assert.equal(view.rows.length, 3);
  assert.equal(view.problem.text, "No connection to api.anthropic.com.");
  assert.equal(view.updated, "Updated 12 min ago");
});

test("the loading demo has no data", () => {
  assert.equal(demo("loading", NOW), null);
});

test("the tabs demo lists Claude and Codex, each with its rows", () => {
  assert.deepEqual(demoAgents("tabs"), ["claude", "codex"]);
  const data = demo("tabs", NOW);
  assert.deepEqual(viewOf(data.claude, NOW).rows.map((r) => r.name), ["Session (5h)", "Weekly (all models)", "Weekly (Fable)"]);
  assert.deepEqual(viewOf(data.codex, NOW).rows.map((r) => [r.name, r.tag]), [["5 hours", "near limit"], ["30 days", null]]);
});

test("the none demo opens on an agent with no source", () => {
  assert.deepEqual(demoAgents("none"), ["opencode", "claude"]);
  assert.deepEqual(Object.keys(demo("none", NOW)), ["claude"]);
});
