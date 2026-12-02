// Claude's plan limits, read the way Claude Code's /usage reads them: the OAuth
// token Claude Code keeps (macOS Keychain, else its credentials file) sent to an
// undocumented endpoint that can change without notice. No imports, so the app
// and node both load it. The token stays inside `look`: never in what it returns.

const ENDPOINT = "https://api.anthropic.com/api/oauth/usage";
const KEYCHAIN = ["find-generic-password", "-s", "Claude Code-credentials", "-w"];
const CREDENTIALS = 'cat "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/.credentials.json"';
const WAIT = 20000;

function tokenIn(stdout) {
  try {
    const token = JSON.parse(stdout)?.claudeAiOauth?.accessToken;
    return typeof token === "string" && token ? token : null;
  } catch {
    return null;
  }
}

async function tokenFrom(run) {
  const read = async (command, args) => {
    try {
      const r = await run(command, args, { timeout: 10000 });
      return r.code === 0 ? tokenIn(r.stdout) : null;
    } catch {
      return null;
    }
  };
  return (await read("security", KEYCHAIN)) ?? (await read("sh", ["-c", CREDENTIALS]));
}

const words = (text) => String(text).replaceAll("_", " ");
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function nameOf(limit) {
  switch (limit.kind) {
    case "session": return "Session (5h)";
    case "weekly_all": return "Weekly (all models)";
    case "weekly_scoped": return `Weekly (${limit.scope?.model?.display_name ?? limit.scope?.surface ?? "scoped"})`;
    default: return capital(words(limit.kind ?? "limit"));
  }
}

// `resets_at` carries six fractional digits; not every runtime parses more than three.
function whenOf(iso) {
  if (typeof iso !== "string") return null;
  const ms = Date.parse(iso.replace(/(\.\d{3})\d+/, "$1"));
  return Number.isNaN(ms) ? null : ms;
}

function limitsOf(body) {
  const shares = Array.isArray(body.weekly_scoped_shares) ? body.weekly_scoped_shares : [];
  return body.limits.flatMap((limit, index) => {
    const percent = limit?.percent_precise ?? limit?.percent;
    if (typeof percent !== "number") return [];
    const share = shares.find((s) => s?.limit_index === index);
    return [{
      kind: limit.kind,
      name: nameOf(limit),
      percent,
      severity: limit.severity ?? null,
      resetsAt: whenOf(limit.resets_at),
      share: share ? { used: share.used_percent_of_weekly, allowance: share.allowance_percent_of_weekly } : null,
    }];
  });
}

const creditsOf = (extra) => (extra == null ? null : { on: Boolean(extra.is_enabled), reason: extra.disabled_reason ?? null });

function failed(prev, at, kind, detail) {
  return { limits: [], credits: null, got: null, ...prev, at, error: { kind, detail } };
}

function kindOf(status) {
  if (status === 401 || status === 403) return "expired";
  if (status === 429) return "rate";
  if (status >= 500) return "down";
  return "other";
}

// The next `limits.data`. Never rejects: a failure keeps `prev`'s limits and sets `error`.
export async function look(prev, { run, get, timeout, now = Date.now }) {
  const at = now();
  let token = null;
  const fail = (kind, detail) => failed(prev, at, kind, token ? String(detail).replaceAll(token, "…") : String(detail));
  try {
    token = await tokenFrom(run);
    if (!token) return fail("signed-out", "no token");
    const headers = { Authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20" };
    const res = await Promise.race([
      get(ENDPOINT, { headers }).then((r) => ({ r }), (e) => ({ e })),
      timeout(WAIT).then(() => null),
    ]);
    if (!res) return fail("down", `no answer in ${WAIT / 1000} s`);
    if (res.e) return fail("offline", res.e?.message ?? res.e);
    if (!res.r.ok) return fail(kindOf(res.r.status), `HTTP ${res.r.status}`);
    const body = await res.r.json().catch(() => null);
    if (!Array.isArray(body?.limits)) return fail("changed", "no limits list in the answer");
    return { at, got: at, limits: limitsOf(body), credits: creditsOf(body.extra_usage), error: null };
  } catch (e) {
    return fail("other", e?.message ?? e);
  }
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const TAGS = { over: "limit reached", near: "near limit", normal: null };
const PROBLEMS = {
  "signed-out": ["Claude Code is not signed in on this machine.", "Run claude in a terminal and /login, then press r."],
  expired: ["Claude Code's sign-in has expired.", "Start claude once so it renews it, then press r."],
  rate: ["The usage endpoint is rate limited.", "Wait a few minutes, then press r."],
  offline: ["No connection to api.anthropic.com.", "Check the network, then press r."],
  down: ["The usage endpoint is not answering.", "Try again in a minute with r."],
  changed: ["The usage endpoint answered in a shape this mod does not know.", "It is undocumented and may have changed. /usage in Claude Code still shows the limits."],
};
const QUIET = ["rate", "offline", "down"];

const pad = (n) => String(n).padStart(2, "0");

function stampOf(ms) {
  const d = new Date(ms);
  return `${DAYS[d.getDay()]} ${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function distanceOf(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "in under a minute";
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `in ${hours} h ${minutes % 60} min`;
  return `in ${Math.floor(hours / 24)} d ${hours % 24} h`;
}

function resetsOf(resetsAt, now) {
  if (resetsAt == null) return "";
  if (resetsAt <= now) return "resetting now";
  return `resets ${stampOf(resetsAt)} · ${distanceOf(resetsAt - now)}`;
}

function levelOf(value, severity) {
  if (value >= 100) return "over";
  if (value >= 80 || (typeof severity === "string" && severity !== "normal")) return "near";
  return "normal";
}

function rowOf(limit, index, now) {
  const value = Math.round(limit.percent * 10) / 10;
  const percent = `${value}%`;
  const level = levelOf(value, limit.severity);
  const tag = TAGS[level];
  return {
    id: `l${index}`,
    name: limit.name,
    percent,
    fill: Math.min(100, Math.max(0, value)),
    level,
    tag,
    label: `${limit.name}: ${percent}${tag ? `, ${tag}` : ""}`,
    resets: resetsOf(limit.resetsAt, now),
    share: limit.share ? `${limit.share.used}% of weekly used, allowance ${limit.share.allowance}%` : null,
  };
}

function creditsLine(credits) {
  if (!credits) return null;
  return credits.on ? "Usage credits: on" : `Usage credits: off (${words(credits.reason ?? "disabled")})`;
}

function problemOf(error) {
  if (!error) return null;
  const [text, fix] = PROBLEMS[error.kind] ?? [error.detail, "Press r to try again."];
  return { text, fix, detail: error.detail, quiet: QUIET.includes(error.kind) };
}

function updatedOf(got, now) {
  if (got == null) return "";
  const minutes = Math.floor((now - got) / 60000);
  if (minutes < 1) return "Updated just now";
  if (minutes < 60) return `Updated ${minutes} min ago`;
  if (minutes < 1440) return `Updated ${Math.floor(minutes / 60)} h ago`;
  return `Updated ${Math.floor(minutes / 1440)} d ago`;
}

// Every string the dialog draws, from `limits.data` and the time it is drawn at.
export function viewOf(data, now) {
  if (!data) return { state: "loading", rows: [], credits: null, problem: null, updated: "" };
  const rows = (data.limits ?? []).map((limit, index) => rowOf(limit, index, now));
  return {
    state: rows.length ? "ready" : data.error ? "failed" : "empty",
    rows,
    credits: creditsLine(data.credits),
    problem: problemOf(data.error),
    updated: updatedOf(data.got, now),
  };
}

// An open within ten seconds of the last look draws what is there; `r` always looks.
export const due = (data, now) => !data || now - data.at >= 10000;

const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const limit = (kind, name, percent, resetsAt, share = null) => ({ kind, name, percent, severity: "normal", resetsAt, share });

function fullOf(now) {
  return [
    limit("session", "Session (5h)", 57.8, now + 2 * HOUR + 14 * MINUTE),
    limit("weekly_all", "Weekly (all models)", 25.8, now + 5 * DAY + 22 * HOUR),
    limit("weekly_scoped", "Weekly (Fable)", 31.2, now + 5 * DAY + 22 * HOUR, { used: 16, allowance: 50 }),
  ];
}

const DEMOS = {
  full: (now) => ({ at: now, got: now, limits: fullOf(now), credits: { on: false, reason: "out_of_credits" }, error: null }),
  near: (now) => ({
    at: now, got: now, error: null,
    limits: [
      limit("session", "Session (5h)", 84.2, now + 47 * MINUTE),
      limit("weekly_all", "Weekly (all models)", 100, now + 2 * DAY + 3 * HOUR),
      limit("weekly_scoped", "Weekly (Fable)", 112, now + 2 * DAY + 3 * HOUR, { used: 50, allowance: 50 }),
    ],
    credits: { on: true, reason: null },
  }),
  long: (now) => ({
    at: now, got: now, error: null,
    limits: [
      ...fullOf(now),
      limit("weekly_scoped", "Weekly (Claude Sonnet with a one million token context window)", 33.3, now + 5 * DAY + 22 * HOUR, { used: 12, allowance: 25 }),
      limit("monthly_pool", "Monthly pool", 7, now + 26 * DAY + 4 * HOUR),
      limit("burst", "Burst", 0, null),
    ],
    credits: { on: false, reason: "spend_limit_reached_for_this_billing_period" },
  }),
  empty: (now) => ({ at: now, got: now, limits: [], credits: null, error: null }),
  failed: (now) => ({ at: now, got: null, limits: [], credits: null, error: { kind: "expired", detail: "HTTP 401" } }),
  stale: (now) => ({ ...DEMOS.full(now), got: now - 12 * MINUTE, error: { kind: "offline", detail: "fetch failed" } }),
};

// Built-in `limits.data` for previews and `herdr-app check`; `true` is `full`, `loading` is no data yet.
export function demo(kind, now) {
  if (kind === "loading") return null;
  return (DEMOS[kind] ?? DEMOS.full)(now);
}
