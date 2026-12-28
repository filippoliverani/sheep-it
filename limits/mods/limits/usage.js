import { SOURCES, CLAUDE_WINDOWS, labelOf } from "./sources.js";

const words = (text) => String(text).replaceAll("_", " ");

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const TAGS = { over: "limit reached", near: "near limit", normal: null };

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

// The share of a limit's window already gone, 0 to 100: where even use would be by now. Null when the window's
// length or reset is unknown, or they disagree. prs/mods/prs/review.js holds a copy; a change here needs that one too.
export function paceOf(limit, now) {
  const left = limit.resetsAt == null ? NaN : limit.resetsAt - now;
  if (!(limit.window > 0) || !(left > 0) || left > limit.window) return null;
  return Math.round((1 - left / limit.window) * 1000) / 10;
}

// Under this much of a window gone, in percent, a forecast says more about the first minutes than about the window.
const MIN_PACE = 5;

// When the limit reaches 100% if use goes on at the window's average rate so far; null when it lasts to its reset, is
// already reached, or it is too early to say. prs/mods/prs/review.js holds a copy; a change here needs that one too.
export function runOutOf(limit, at) {
  const pace = paceOf(limit, at);
  if (pace == null || pace < MIN_PACE || !(limit.percent > 0) || limit.percent >= 100) return null;
  const gone = limit.window - (limit.resetsAt - at);
  const out = Math.round(at + (gone * (100 - limit.percent)) / limit.percent);
  return out < limit.resetsAt ? out : null;
}

function rowOf(limit, index, now, at) {
  const value = Math.round(limit.percent * 10) / 10;
  const percent = `${value}%`;
  const level = levelOf(value, limit.severity);
  const tag = TAGS[level];
  const pace = limit.resetsAt > now ? paceOf(limit, at) : null;
  const even = pace == null ? "" : `even pace ${Math.round(pace)}%`;
  const out = limit.resetsAt > now ? runOutOf(limit, at) : null;
  const ahead = out > now;
  const lasts = pace >= MIN_PACE && value < 100 && out == null;
  return {
    id: `l${index}`,
    name: limit.name,
    percent,
    value,
    fill: Math.min(100, Math.max(0, value)),
    pace,
    level,
    tag,
    label: `${limit.name}: ${percent}${tag ? `, ${tag}` : ""}${even ? `, ${even}` : ""}${ahead ? `, runs out ${stampOf(out)} at this rate` : ""}`,
    resets: [resetsOf(limit.resetsAt, now), even].filter(Boolean).join(" · "),
    runsOut: ahead ? `runs out ${stampOf(out)} · ${distanceOf(out - now)} at this rate` : null,
    lasts,
    share: limit.share ? `${limit.share.used}% of weekly used, allowance ${limit.share.allowance}%` : null,
  };
}

function creditsLine(credits) {
  if (!credits) return null;
  return credits.on ? "Usage credits: on" : `Usage credits: off (${words(credits.reason ?? "disabled")})`;
}

function problemOf(error, problems) {
  if (!error) return null;
  const [text, fix] = problems.table[error.kind] ?? [error.detail, "Press r to try again."];
  return { text, fix, detail: error.detail, quiet: problems.quiet.includes(error.kind) };
}

function updatedOf(got, now) {
  if (got == null) return "";
  const minutes = Math.floor((now - got) / 60000);
  if (minutes < 1) return "Updated just now";
  if (minutes < 60) return `Updated ${minutes} min ago`;
  if (minutes < 1440) return `Updated ${Math.floor(minutes / 60)} h ago`;
  return `Updated ${Math.floor(minutes / 1440)} d ago`;
}

export function viewOf(data, now, problems = SOURCES.claude.problems) {
  if (!data) return { state: "loading", rows: [], credits: null, problem: null, updated: "" };
  const rows = (data.limits ?? []).map((limit, index) => rowOf(limit, index, now, data.got ?? now));
  return {
    state: rows.length ? "ready" : data.error ? "failed" : "empty",
    rows,
    credits: creditsLine(data.credits),
    problem: problemOf(data.error, problems),
    updated: updatedOf(data.got, now),
  };
}

export const due = (data, now) => !data || now - data.at >= 10000;

// Whether the status-row pill, which looks every `every` ms, should look now: on the third round after a rate limit,
// whose stamp comes after the earlier agents' looks in its round.
export const pollDue = (data, now, every) => (data?.error?.kind === "rate" ? now - data.at >= 2.5 * every : due(data, now));

const RANK = { over: 2, near: 1, normal: 0 };
const nearer = (a, b) => RANK[a.level] - RANK[b.level] || a.value - b.value;

// The status-row pill: each listed agent that has a source, at the limit nearest its cap, and what the tooltip says.
export function pillOf(agents, all, now) {
  const parts = agents.filter((name) => SOURCES[name]).map((name) => {
    const view = viewOf(all?.[name] ?? null, now, SOURCES[name].problems);
    const top = view.rows.reduce((best, row) => (best && nearer(best, row) >= 0 ? best : row), null);
    const label = labelOf(name);
    const said = top ? [top.label, view.updated, view.problem?.text] : [view.problem?.text ?? (view.state === "loading" ? "loading" : "no plan limits")];
    return {
      name,
      label,
      state: view.state,
      percent: top ? `${Math.floor(top.value)}%` : null,
      fill: top?.fill ?? 0,
      level: top?.level ?? "normal",
      problem: view.problem ? (view.problem.quiet ? "quiet" : "loud") : null,
      says: `${label}: ${said.filter(Boolean).join(", ")}`,
    };
  });
  return { parts, says: [...parts.map((p) => p.says), "click to open"].join(" \u00b7 ") };
}

const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const limit = (kind, name, percent, resetsAt, share = null, window = CLAUDE_WINDOWS[kind] ?? null) => ({ kind, name, percent, severity: "normal", resetsAt, share, window });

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

// The agents a demo lists, first opened first: the demos never read config.js.
const DEMO_AGENTS = { tabs: ["claude", "codex"], none: ["opencode", "claude"] };

export const demoAgents = (kind) => DEMO_AGENTS[kind] ?? ["claude"];

// `limits.data` for a demo: one entry per agent name.
export function demo(kind, now) {
  if (kind === "loading") return null;
  if (kind === "tabs") {
    return {
      claude: DEMOS.full(now),
      codex: { at: now, got: now, error: null, credits: null, limits: [limit("secondary", "5 hours", 86, now + 2 * HOUR, null, 5 * HOUR), limit("primary", "30 days", 41, now + 18 * DAY, null, 30 * DAY)] },
    };
  }
  return { claude: (DEMOS[kind] ?? DEMOS.full)(now) };
}
