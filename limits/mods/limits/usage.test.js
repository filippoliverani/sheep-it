process.env.TZ = "UTC";
import test from "node:test";
import assert from "node:assert/strict";
import { look, viewOf, due, demo } from "./usage.js";

const TOKEN = "sk-ant-oat01-secret";
const KEYCHAIN = JSON.stringify({ claudeAiOauth: { accessToken: TOKEN, expiresAt: 0 } });
const NOW = Date.parse("2026-12-04T14:56:00Z");

const RESPONSE = {
  limits: [
    { kind: "session", percent: 58, percent_precise: 57.8, severity: "normal", is_active: true, group: "session", scope: null, resets_at: "2026-12-04T17:10:00.263146+00:00" },
    { kind: "weekly_all", percent: 26, percent_precise: 25.8, severity: "normal", is_active: true, group: "weekly", scope: null, resets_at: "2026-12-10T13:00:00.000000+00:00" },
    { kind: "weekly_scoped", percent: 31, percent_precise: 31.2, severity: "normal", is_active: true, group: "weekly", scope: { model: { display_name: "Fable" }, surface: "claude_code" }, resets_at: "2026-12-10T13:00:00.000000+00:00" },
  ],
  weekly_scoped_shares: [{ limit_index: 2, used_percent_of_weekly: 16, allowance_percent_of_weekly: 50 }],
  extra_usage: { is_enabled: false, disabled_reason: "out_of_credits" },
};

function keychain(stdout = KEYCHAIN) {
  return async (command) => {
    if (command === "security") return { code: 0, stdout, stderr: "" };
    return { code: 1, stdout: "", stderr: "No such file or directory" };
  };
}

function answer(status, body) {
  return async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });
}

const never = () => new Promise(() => {});
const clock = () => NOW;

test("look names each limit and attaches the share", async () => {
  const data = await look(null, { run: keychain(), get: answer(200, RESPONSE), timeout: never, now: clock });
  assert.deepEqual(data.limits.map((l) => [l.kind, l.name, l.percent, l.share]), [
    ["session", "Session (5h)", 57.8, null],
    ["weekly_all", "Weekly (all models)", 25.8, null],
    ["weekly_scoped", "Weekly (Fable)", 31.2, { used: 16, allowance: 50 }],
  ]);
  assert.deepEqual(data.credits, { on: false, reason: "out_of_credits" });
  assert.equal(data.error, null);
  assert.equal(data.got, NOW);
});

test("look keeps the token out of what it returns", async () => {
  const sent = [];
  const get = async (url, options) => {
    sent.push(options.headers.Authorization);
    throw new Error(`request to ${url} with Bearer ${TOKEN} failed`);
  };
  const data = await look(null, { run: keychain(), get, timeout: never, now: clock });
  assert.deepEqual(sent, [`Bearer ${TOKEN}`]);
  assert.equal(data.error.kind, "offline");
  assert.ok(!JSON.stringify(data).includes(TOKEN));
});

test("look reads the credentials file when the Keychain has nothing", async () => {
  const run = async (command) => {
    if (command === "security") throw new Error("security: not found");
    return { code: 0, stdout: KEYCHAIN, stderr: "" };
  };
  const sent = [];
  const get = async (url, options) => { sent.push(options.headers.Authorization); return answer(200, RESPONSE)(); };
  const data = await look(null, { run, get, timeout: never, now: clock });
  assert.deepEqual(sent, [`Bearer ${TOKEN}`]);
  assert.equal(data.limits.length, 3);
});

test("look says signed out without asking the endpoint when there is no token", async () => {
  let asked = 0;
  const get = async () => { asked += 1; return answer(200, RESPONSE)(); };
  const run = async () => ({ code: 44, stdout: "", stderr: "The specified item could not be found in the keychain." });
  const data = await look(null, { run, get, timeout: never, now: clock });
  assert.equal(asked, 0);
  assert.equal(data.error.kind, "signed-out");
});

test("look says the sign-in expired on 401", async () => {
  const body = { type: "error", error: { type: "authentication_error", message: "Invalid bearer token" } };
  const data = await look(null, { run: keychain(), get: answer(401, body), timeout: never, now: clock });
  assert.equal(data.error.kind, "expired");
});

test("look says rate limited on 429", async () => {
  const data = await look(null, { run: keychain(), get: answer(429, {}), timeout: never, now: clock });
  assert.equal(data.error.kind, "rate");
});

test("look says offline when the request cannot be made", async () => {
  const get = async () => { throw new TypeError("fetch failed"); };
  const data = await look(null, { run: keychain(), get, timeout: never, now: clock });
  assert.deepEqual(data.error, { kind: "offline", detail: "fetch failed" });
});

test("look gives up when the endpoint does not answer in time", async () => {
  const data = await look(null, { run: keychain(), get: never, timeout: async () => {}, now: clock });
  assert.equal(data.error.kind, "down");
});

test("look says the shape changed when there is no limits list", async () => {
  const data = await look(null, { run: keychain(), get: answer(200, { usage: [] }), timeout: never, now: clock });
  assert.equal(data.error.kind, "changed");
  assert.deepEqual(data.limits, []);
});

test("look keeps the last limits when a look fails", async () => {
  const before = await look(null, { run: keychain(), get: answer(200, RESPONSE), timeout: never, now: () => NOW - 60000 });
  const get = async () => { throw new TypeError("fetch failed"); };
  const data = await look(before, { run: keychain(), get, timeout: never, now: clock });
  assert.deepEqual(data.limits, before.limits);
  assert.equal(data.got, NOW - 60000);
  assert.equal(data.at, NOW);
  assert.equal(data.error.kind, "offline");
});

test("look reads a reset time with six fractional digits", async () => {
  const data = await look(null, { run: keychain(), get: answer(200, RESPONSE), timeout: never, now: clock });
  assert.equal(data.limits[0].resetsAt, Date.parse("2026-12-04T17:10:00.263Z"));
});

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

test("a scoped limit is named by its model", async () => {
  const body = { limits: [{ kind: "weekly_scoped", percent: 3, scope: { model: { display_name: "Fable" }, surface: "claude_code" } }] };
  const d = await look(null, { run: keychain(), get: answer(200, body), timeout: never, now: clock });
  assert.equal(viewOf(d, NOW).rows[0].name, "Weekly (Fable)");
});

test("a scoped limit with no model is named by its surface", async () => {
  const body = { limits: [{ kind: "weekly_scoped", percent: 3, scope: { surface: "claude_code" } }] };
  const d = await look(null, { run: keychain(), get: answer(200, body), timeout: never, now: clock });
  assert.equal(viewOf(d, NOW).rows[0].name, "Weekly (claude_code)");
});

test("an unknown kind is shown in words", async () => {
  const body = { limits: [{ kind: "monthly_pool", percent: 7 }] };
  const d = await look(null, { run: keychain(), get: answer(200, body), timeout: never, now: clock });
  assert.equal(viewOf(d, NOW).rows[0].name, "Monthly pool");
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
  const view = viewOf(demo("full", NOW), NOW);
  assert.equal(view.state, "ready");
  assert.deepEqual(view.rows.map((r) => r.name), ["Session (5h)", "Weekly (all models)", "Weekly (Fable)"]);
  assert.equal(view.rows[0].resets, "resets Fri 04 Dec 17:10 · in 2 h 14 min");
  assert.deepEqual(viewOf(demo(true, NOW), NOW), view);
});

test("the near demo draws a near and a reached limit", () => {
  const view = viewOf(demo("near", NOW), NOW);
  assert.deepEqual(view.rows.map((r) => r.tag), ["near limit", "limit reached", "limit reached"]);
  assert.equal(view.credits, "Usage credits: on");
});

test("the long demo draws six limits with the longest strings", () => {
  const view = viewOf(demo("long", NOW), NOW);
  assert.equal(view.rows.length, 6);
  assert.ok(view.rows.some((r) => r.resets === ""));
  assert.ok(view.rows.some((r) => r.name === "Monthly pool"));
  assert.equal(view.credits, "Usage credits: off (spend limit reached for this billing period)");
});

test("the empty demo draws no limits and no problem", () => {
  const view = viewOf(demo("empty", NOW), NOW);
  assert.equal(view.state, "empty");
  assert.equal(view.problem, null);
});

test("the failed demo draws an expired sign-in", () => {
  const view = viewOf(demo("failed", NOW), NOW);
  assert.equal(view.state, "failed");
  assert.equal(view.problem.text, "Claude Code's sign-in has expired.");
});

test("the stale demo draws old rows under a problem", () => {
  const view = viewOf(demo("stale", NOW), NOW);
  assert.equal(view.state, "ready");
  assert.equal(view.rows.length, 3);
  assert.equal(view.problem.text, "No connection to api.anthropic.com.");
  assert.equal(view.updated, "Updated 12 min ago");
});

test("the loading demo has no data", () => {
  assert.equal(demo("loading", NOW), null);
});
