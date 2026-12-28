process.env.TZ = "UTC";
import test from "node:test";
import assert from "node:assert/strict";
import { viewOf, due, demo, demoAgents, paceOf, pillOf, pollDue } from "./usage.js";

const NOW = Date.parse("2026-12-04T14:56:00Z");

function limit(fields) {
  return { kind: "session", name: "Session (5h)", percent: 57.8, severity: "normal", resetsAt: null, share: null, ...fields };
}

function data(fields) {
  return { at: NOW, got: NOW, limits: [limit({})], credits: null, error: null, ...fields };
}

// A 5-hour window with 2 h 14 min left.
const SESSION = { window: 5 * 3600000, resetsAt: Date.parse("2026-12-04T17:10:00Z") };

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

test("the pace is the share of the window already gone", () => {
  assert.equal(paceOf({ window: 18000000, resetsAt: NOW + 2 * 3600000 }, NOW), 60);
  assert.equal(paceOf({ window: 18000000, resetsAt: NOW + 4.5 * 3600000 }, NOW), 10);
});

test("no pace without a window length, without a reset time, after the reset, or when the reset is further than the window", () => {
  assert.equal(paceOf({ window: null, resetsAt: NOW + 3600000 }, NOW), null);
  assert.equal(paceOf({ window: 18000000, resetsAt: null }, NOW), null);
  assert.equal(paceOf({ window: 18000000, resetsAt: NOW - 1000 }, NOW), null);
  assert.equal(paceOf({ window: 18000000, resetsAt: NOW + 6 * 3600000 }, NOW), null);
});

test("the pace is taken at the look, and a window reset since has none", () => {
  const row = (resetsAt) => viewOf({ got: NOW - 3600000, limits: [{ name: "Session (5h)", percent: 50, severity: "normal", window: 18000000, resetsAt }] }, NOW).rows[0];
  assert.equal(row(NOW + 2 * 3600000).pace, 40);
  assert.equal(row(NOW - 1).pace, null);
});

test("the row says the even pace in words", () => {
  const row = rowOf({ percent: 80, window: 18000000, resetsAt: NOW + 2 * 3600000 });
  assert.equal(row.pace, 60);
  assert.equal(row.label, "Session (5h): 80%, near limit, even pace 60%, runs out Fri 04 Dec 15:41 at this rate");
  assert.ok(row.resets.endsWith(" · even pace 60%"));
  assert.equal(rowOf({ percent: 80 }).label, "Session (5h): 80%, near limit");
  const odd = rowOf({ window: 300 * 60000, resetsAt: NOW + 134 * 60000 });
  assert.equal(odd.pace, 55.3);
  assert.ok(odd.resets.endsWith(" · even pace 55%"));
});

test("a limit ahead of its pace says when it runs out", () => {
  assert.equal(rowOf({ percent: 80, ...SESSION }).runsOut, "runs out Fri 04 Dec 15:37 · in 41 min at this rate");
});

test("a limit that lasts to its reset has no forecast", () => {
  const row = rowOf({ percent: 50, ...SESSION });
  assert.equal(row.runsOut, null);
  assert.equal(row.lasts, true);
});

test("a limit at its cap or minutes into its window is not said to last", () => {
  assert.equal(rowOf({ percent: 100, ...SESSION }).lasts, false);
  assert.equal(rowOf({ percent: 10, window: 5 * 3600000, resetsAt: NOW + 290 * 60000 }).lasts, false);
});

test("no forecast in the first twentieth of a window, at the cap, or with nothing used", () => {
  assert.equal(rowOf({ percent: 10, window: 5 * 3600000, resetsAt: NOW + 290 * 60000 }).runsOut, null);
  assert.equal(rowOf({ percent: 100, ...SESSION }).runsOut, null);
  assert.equal(rowOf({ percent: 0, ...SESSION }).runsOut, null);
});

test("a forecast already behind now is dropped", () => {
  const old = data({ got: NOW - 2 * 3600000, limits: [limit({ percent: 55, window: 5 * 3600000, resetsAt: NOW + 3600000 })] });
  assert.equal(viewOf(old, NOW).rows[0].runsOut, null);
});

test("the label says the forecast", () => {
  assert.ok(rowOf({ percent: 80, ...SESSION }).label.endsWith(", runs out Fri 04 Dec 15:37 at this rate"));
});

test("the demo rows carry a pace", () => {
  assert.deepEqual(viewOf(demo("full", NOW).claude, NOW).rows.map((r) => r.pace), [55.3, 15.5, 15.5]);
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
  assert.equal(view.rows[0].resets, "resets Fri 04 Dec 17:10 · in 2 h 14 min · even pace 55%");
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

test("the pill shows each agent at the limit nearest its cap", () => {
  const pill = pillOf(["claude", "codex"], demo("tabs", NOW), NOW);
  assert.deepEqual(pill.parts.map((p) => [p.label, p.state, p.percent, p.fill, p.level]), [
    ["Claude", "ready", "57%", 57.8, "normal"],
    ["Codex", "ready", "86%", 86, "near"],
  ]);
  assert.equal(pill.says, "Claude: Session (5h): 57.8%, even pace 55%, runs out Fri 04 Dec 16:57 at this rate, Updated just now · Codex: 5 hours: 86%, near limit, even pace 60%, runs out Fri 04 Dec 15:25 at this rate, Updated just now · click to open");
});

test("the pill ranks a limit the endpoint calls near above a higher calm one", () => {
  const all = { claude: data({ limits: [limit({ percent: 70 }), limit({ name: "Weekly (all models)", percent: 20, severity: "warning" })] }) };
  assert.equal(pillOf(["claude"], all, NOW).parts[0].percent, "20%");
});

test("the pill shows the highest of two reached limits", () => {
  assert.deepEqual(pillOf(["claude"], demo("near", NOW), NOW).parts.map((p) => [p.percent, p.level]), [["112%", "over"]]);
});

test("the pill's whole number never reaches a level its limit has not", () => {
  const at = (percent) => pillOf(["claude"], { claude: data({ limits: [limit({ percent })] }) }, NOW).parts[0];
  assert.deepEqual([at(99.5), at(79.6)].map((p) => [p.percent, p.level]), [["99%", "near"], ["79%", "normal"]]);
});

test("the pill leaves out an agent with no usage source", () => {
  const pill = pillOf(["opencode", "claude"], demo("none", NOW), NOW);
  assert.deepEqual(pill.parts.map((p) => p.label), ["Claude"]);
});

test("the pill of an agent never looked at is loading", () => {
  const pill = pillOf(["claude"], null, NOW);
  assert.deepEqual(pill.parts.map((p) => [p.state, p.percent]), [["loading", null]]);
  assert.equal(pill.says, "Claude: loading · click to open");
});

test("the pill of a failed look with nothing kept says the problem, loud when it needs the person", () => {
  const part = pillOf(["claude"], demo("failed", NOW), NOW).parts[0];
  assert.deepEqual([part.state, part.percent, part.problem], ["failed", null, "loud"]);
  assert.equal(part.says, "Claude: Claude Code's sign-in has expired.");
});

test("the pill of a stale reading keeps its number, says how old it is and why", () => {
  const part = pillOf(["claude"], demo("stale", NOW), NOW).parts[0];
  assert.deepEqual([part.state, part.percent, part.problem], ["ready", "57%", "quiet"]);
  assert.equal(part.says, "Claude: Session (5h): 57.8%, even pace 51%, runs out Fri 04 Dec 16:36 at this rate, Updated 12 min ago, No connection to api.anthropic.com.");
});

test("the pill of an account with no limits says so", () => {
  const part = pillOf(["claude"], demo("empty", NOW), NOW).parts[0];
  assert.deepEqual([part.state, part.percent], ["empty", null]);
  assert.equal(part.says, "Claude: no plan limits");
});

test("a poll looks when there is no reading or the last is older than ten seconds", () => {
  assert.equal(pollDue(null, NOW, 300000), true);
  assert.equal(pollDue(data({ at: NOW - 9000 }), NOW, 300000), false);
  assert.equal(pollDue(data({ at: NOW - 10000 }), NOW, 300000), true);
});

test("a poll waits three rounds after a rate limit", () => {
  const limited = (ago) => data({ at: NOW - ago, error: { kind: "rate", detail: "HTTP 429" } });
  assert.equal(pollDue(limited(600000), NOW, 300000), false);
  assert.equal(pollDue(limited(900000), NOW, 300000), true);
});

test("a poll looks on the third round after a rate limit stamped after earlier agents' looks", () => {
  const limited = (ago) => data({ at: NOW - ago, error: { kind: "rate", detail: "HTTP 429" } });
  assert.equal(pollDue(limited(900000 - 5000), NOW, 300000), true);
});
