process.env.TZ = "UTC";
import test from "node:test";
import assert from "node:assert/strict";
import { SOURCES, noneOf } from "./sources.js";
import { viewOf } from "./usage.js";

const { look } = SOURCES.claude;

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

// What each CLI printed in the probes of 2026-12-16 (memory/context/agent-cli-facts.md), trimmed.
const ran = (code, stdout, stderr = "") => async () => ({ code, stdout, stderr });
const io = (run) => ({ run, get: never, timeout: never, now: clock });
const CODEX_ANSWER = [
  { id: 1, result: { userAgent: "probe/0.177.4", codexHome: "/home/me/.codex" } },
  { method: "account/updated", params: { authMode: "chatgpt", planType: "free" } },
  { id: 2, result: {
    ordinaryUsageAllowed: true,
    rateLimits: { limitId: "codex", limitName: null, primary: { usedPercent: 3, windowDurationMins: 43200, resetsAt: 1799835581 }, secondary: null, planType: "free" },
    rateLimitsByLimitId: { codex: { limitId: "codex", limitName: null, primary: { usedPercent: 3, windowDurationMins: 43200, resetsAt: 1799835581 }, secondary: { usedPercent: 81, windowDurationMins: 300, resetsAt: 1799000000 }, planType: "free" } },
  } },
].map((l) => JSON.stringify(l)).join("\n");
const COPILOT_USER = JSON.stringify({
  copilot_plan: "business", quota_reset_date_utc: "2027-01-01T00:00:00.000Z",
  quota_snapshots: {
    chat: { quota_id: "chat", unlimited: true, percent_remaining: 100.0, entitlement: 0, remaining: 0, quota_reset_at: 0 },
    completions: { quota_id: "completions", unlimited: true, percent_remaining: 100.0, entitlement: 0, remaining: 0, quota_reset_at: 0 },
    premium_interactions: { quota_id: "premium_interactions", unlimited: false, percent_remaining: 9.1, entitlement: 10000, remaining: 912, quota_reset_at: 0 },
  },
});
const AGY_USAGE = JSON.stringify({
  conversation_id: "", status: "SUCCESS", response: "Gemini Models\tWeekly Limit Remaining\t95%\t2026-12-23T17:19:29Z\n", num_turns: 0,
  command: { name: "usage", data: { groups: [{ name: "Gemini Models", buckets: [{ id: "gemini-weekly", name: "Weekly Limit Remaining", window: "weekly", remaining_fraction: 0.9512135982513428, reset_time: "2026-12-23T17:19:29Z" }] }] } },
});
const GROK_USAGE = JSON.stringify({ status: "ok", plan: "Free", period: "weekly", usedPercent: 20.0, resetsAt: "2026-12-23T17:25:24Z", payAsYouGo: { mode: "unlimited", usedCents: 0 }, partialFailure: null });

const shown = (data) => data.limits.map(({ name, percent, resetsAt }) => ({ name, percent, resetsAt }));

test("codex turns its usage into limit rows", async () => {
  const data = await SOURCES.codex.look(null, io(ran(0, CODEX_ANSWER)));
  assert.deepEqual(shown(data), [
    { name: "30 days", percent: 3, resetsAt: 1799835581000 },
    { name: "5 hours", percent: 81, resetsAt: 1799000000000 },
  ]);
  assert.equal(data.error, null);
  assert.equal(data.got, NOW);
});

test("codex signed out says so", async () => {
  const stdout = JSON.stringify({ error: { code: -32600, message: "codex account authentication required to read rate limits" }, id: 2 });
  const data = await SOURCES.codex.look(null, io(ran(0, stdout)));
  assert.deepEqual(data.error, { kind: "signed-out", detail: "codex account authentication required to read rate limits" });
});

test("copilot turns its usage into limit rows", async () => {
  const data = await SOURCES.copilot.look(null, io(ran(0, COPILOT_USER)));
  assert.deepEqual(shown(data), [{ name: "Premium requests", percent: 90.9, resetsAt: Date.parse("2027-01-01T00:00:00.000Z") }]);
});

test("copilot signed out says so", async () => {
  const data = await SOURCES.copilot.look(null, io(ran(1, "", "gh: Bad credentials (HTTP 401)")));
  assert.deepEqual(data.error, { kind: "expired", detail: "gh: Bad credentials (HTTP 401)" });
});

test("agy turns its usage into limit rows", async () => {
  const data = await SOURCES.agy.look(null, io(ran(0, AGY_USAGE)));
  assert.deepEqual(shown(data), [{ name: "Gemini Models", percent: 4.878640174865723, resetsAt: Date.parse("2026-12-23T17:19:29Z") }]);
});

test("agy signed out says so", async () => {
  const data = await SOURCES.agy.look(null, io(ran(1, "", "Error: Please sign in to view account usage. Launch the CLI without arguments to sign in.\n")));
  assert.deepEqual(data.error, { kind: "signed-out", detail: "Error: Please sign in to view account usage. Launch the CLI without arguments to sign in." });
});

test("grok turns its usage into limit rows", async () => {
  const data = await SOURCES.grok.look(null, io(ran(0, GROK_USAGE)));
  assert.deepEqual(shown(data), [{ name: "Weekly (Free)", percent: 20, resetsAt: Date.parse("2026-12-23T17:25:24Z") }]);
});

test("grok signed out says so", async () => {
  const data = await SOURCES.grok.look(null, io(ran(1, "", "Error: Not signed in. To authenticate without a browser, run:\n  grok login --device-code\n")));
  assert.deepEqual(data.error, { kind: "signed-out", detail: "Error: Not signed in. To authenticate without a browser, run:" });
});

test("claude's session is a 5 hour window and its weekly limits 7 days", async () => {
  const data = await look(null, { run: keychain(), get: answer(200, RESPONSE), timeout: never, now: clock });
  assert.deepEqual(data.limits.map((l) => l.window), [18000000, 604800000, 604800000]);
  const pool = await look(null, { run: keychain(), get: answer(200, { limits: [{ kind: "monthly_pool", percent: 7 }] }), timeout: never, now: clock });
  assert.equal(pool.limits[0].window, null);
});

test("codex takes the window from windowDurationMins", async () => {
  const data = await SOURCES.codex.look(null, io(ran(0, CODEX_ANSWER)));
  assert.deepEqual(data.limits.map((l) => l.window), [2592000000, 18000000]);
  const unknown = CODEX_ANSWER.replace('"windowDurationMins":300', '"windowDurationMins":null');
  const other = await SOURCES.codex.look(null, io(ran(0, unknown)));
  assert.equal(other.limits[1].window, null);
});

test("a weekly bucket of antigravity and a weekly period of grok are 7 days, copilot and any other period have none", async () => {
  assert.equal((await SOURCES.agy.look(null, io(ran(0, AGY_USAGE)))).limits[0].window, 604800000);
  assert.equal((await SOURCES.grok.look(null, io(ran(0, GROK_USAGE)))).limits[0].window, 604800000);
  assert.equal((await SOURCES.copilot.look(null, io(ran(0, COPILOT_USER)))).limits[0].window, null);
  const monthly = GROK_USAGE.replace('"period":"weekly"', '"period":"monthly"');
  assert.equal((await SOURCES.grok.look(null, io(ran(0, monthly)))).limits[0].window, null);
});

test("a CLI with no source says so in its own name", () => {
  assert.deepEqual(noneOf("opencode"), {
    label: "opencode", text: "opencode publishes no plan usage this pane can read.", fix: "Its limits are those of the provider it signs in with: list that agent instead, copilot for GitHub Copilot.",
  });
});

test("an unknown name is shown as typed", () => {
  assert.deepEqual(noneOf("aider"), { label: "aider", text: "aider publishes no plan usage this pane can read.", fix: null });
});
