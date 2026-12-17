// Where each agent's plan usage comes from: one source per agent name, each a `look` and the words for its problems.
// Imports neither `herdr` nor `gpui-kit`, so its rules run under node. The shapes come from real reads (memory/context/agent-cli-facts.md).
// A source's credential stays inside its `look`: never in what it returns.

// Claude: the endpoint is undocumented and can change without notice. The token stays inside `look`: never in what it returns.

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

const HOUR = 3600000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
export const CLAUDE_WINDOWS = { session: 5 * HOUR, weekly_all: WEEK, weekly_scoped: WEEK };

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
      window: CLAUDE_WINDOWS[limit.kind] ?? null,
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

async function look(prev, { run, get, timeout, now = Date.now }) {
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

const PROBLEMS = {
  "signed-out": ["Claude Code is not signed in on this machine.", "Run claude in a terminal and /login, then press r."],
  expired: ["Claude Code's sign-in has expired.", "Start claude once so it renews it, then press r."],
  rate: ["The usage endpoint is rate limited.", "Wait a few minutes, then press r."],
  offline: ["No connection to api.anthropic.com.", "Check the network, then press r."],
  down: ["The usage endpoint is not answering.", "Try again in a minute with r."],
  changed: ["The usage endpoint answered in a shape this mod does not know.", "It is undocumented and may have changed. /usage in Claude Code still shows the limits."],
};
const QUIET = ["rate", "offline", "down"];

// The other agents' CLIs read their own sign-in and print their usage, so no credential passes through these sources.

const parsed = (text) => { try { return JSON.parse(text); } catch { return null; } };
const firstLine = (text) => String(text ?? "").split("\n").map((l) => l.trim()).find(Boolean) ?? "";
const row = (kind, name, percent, resetsAt, window = null) => ({ kind, name, percent, severity: null, resetsAt: Number.isFinite(resetsAt) ? resetsAt : null, share: null, window });

// Runs `command` and hands its output to `read`, which returns the limits or a failure `{ kind, detail }`.
// `failure(r)` says what a non-zero exit means.
function cliSource(command, args, read, failure) {
  return async (prev, { run, now = Date.now }) => {
    const at = now();
    const fail = (kind, detail) => failed(prev, at, kind, String(detail));
    try {
      const r = await run(command, args, { timeout: WAIT });
      if (r.code !== 0) return fail(failure(r), firstLine(r.stderr) || firstLine(r.stdout) || `${command} exited with ${r.code}`);
      const got = read(r.stdout);
      if (got.kind) return fail(got.kind, got.detail);
      return { at, got: at, limits: got, credits: null, error: null };
    } catch (e) {
      return fail("other", e?.message ?? e);
    }
  };
}

// Codex: its app-server answers `account/rateLimits/read` over stdin and stdout, and stops when stdin closes,
// so the requests are piped in and stdin held open for a few seconds.
const CODEX_ASK = `( printf '%s\\n' '{"id":1,"method":"initialize","params":{"clientInfo":{"name":"sheep-it","version":"0"}}}' '{"method":"initialized"}' '{"id":2,"method":"account/rateLimits/read"}'; sleep 5 ) | codex app-server`;

function windowOf(mins) {
  if (mins === 10080) return "Weekly";
  if (mins % 1440 === 0) return `${mins / 1440} days`;
  if (mins % 60 === 0) return `${mins / 60} hours`;
  return `${mins} min`;
}

function codexLimits(stdout) {
  const answer = String(stdout ?? "").split("\n").map(parsed).find((l) => l?.id === 2);
  if (!answer) return { kind: "changed", detail: "no answer to account/rateLimits/read" };
  if (answer.error) return { kind: /authentication/i.test(answer.error.message ?? "") ? "signed-out" : "other", detail: answer.error.message ?? "an error" };
  const snapshots = Object.values(answer.result?.rateLimitsByLimitId ?? {});
  const all = snapshots.length ? snapshots : [answer.result?.rateLimits].filter(Boolean);
  if (!all.length) return { kind: "changed", detail: "no rate limits in the answer" };
  return all.flatMap((s) => ["primary", "secondary"].flatMap((which) => {
    const w = s[which];
    if (typeof w?.usedPercent !== "number") return [];
    const name = Number.isInteger(w.windowDurationMins) ? windowOf(w.windowDurationMins) : capital(which);
    const window = Number.isInteger(w.windowDurationMins) && w.windowDurationMins > 0 ? w.windowDurationMins * 60000 : null;
    return [row(which, s.limitName ? `${s.limitName} ${name}` : name, w.usedPercent, typeof w.resetsAt === "number" ? w.resetsAt * 1000 : null, window)];
  }));
}

// Copilot: GitHub's endpoint behind the Copilot clients, through gh and gh's own sign-in.
function copilotLimits(stdout) {
  const body = parsed(stdout);
  if (!body?.quota_snapshots || typeof body.quota_snapshots !== "object") return { kind: "changed", detail: "no quota_snapshots in the answer" };
  return Object.values(body.quota_snapshots).filter((q) => q?.unlimited === false && typeof q.percent_remaining === "number").map((q) => row(
    q.quota_id,
    q.quota_id === "premium_interactions" ? "Premium requests" : capital(words(q.quota_id ?? "quota")),
    Math.round((100 - q.percent_remaining) * 1000) / 1000,
    q.quota_reset_at > 0 ? q.quota_reset_at * 1000 : Date.parse(body.quota_reset_date_utc),
  ));
}

const copilotFailure = (r) => (/401|Bad credentials/.test(r.stderr + r.stdout) ? "expired" : /gh auth login|not logged in/i.test(r.stderr) ? "signed-out" : /connect|network|timeout/i.test(r.stderr) ? "offline" : "other");

function agyLimits(stdout) {
  const groups = parsed(stdout)?.command?.data?.groups;
  if (!Array.isArray(groups)) return { kind: "changed", detail: "no usage groups in the answer" };
  return groups.flatMap((g) => (Array.isArray(g?.buckets) ? g.buckets : []).flatMap((b) => {
    if (typeof b?.remaining_fraction !== "number") return [];
    const name = g.buckets.length > 1 ? `${g.name} (${b.window ?? b.name})` : g.name;
    return [row(b.id, name, (1 - b.remaining_fraction) * 100, Date.parse(b.reset_time), b.window === "weekly" ? WEEK : null)];
  }));
}

function grokLimits(stdout) {
  const body = parsed(stdout);
  if (!body && /managed by your team/i.test(stdout)) return [];
  if (body?.status !== "ok" || typeof body.usedPercent !== "number") return { kind: "changed", detail: `status ${JSON.stringify(body?.status ?? null)}` };
  return [row(body.period, `${capital(String(body.period ?? "plan"))} (${body.plan})`, body.usedPercent, Date.parse(body.resetsAt), body.period === "weekly" ? WEEK : null)];
}

const signedOut = (pattern) => (r) => (pattern.test(r.stderr) ? "signed-out" : "other");

// What each source's problems say, naming its CLI and the command that fixes it.
function problemsOf(label, signIn, shows) {
  return {
    table: {
      "signed-out": [`${label} is not signed in on this machine.`, `${signIn}, then press r.`],
      expired: [`${label}'s sign-in has expired.`, `${signIn}, then press r.`],
      offline: ["No connection.", "Check the network, then press r."],
      down: [`${label} did not answer in time.`, "Try again in a minute with r."],
      changed: [`${label} answered in a shape this mod does not know.`, `It may have changed. ${shows}`],
    },
    quiet: QUIET,
  };
}

export const SOURCES = {
  claude: { look, problems: { table: PROBLEMS, quiet: QUIET } },
  codex: {
    look: cliSource("sh", ["-c", CODEX_ASK], codexLimits, () => "other"),
    problems: problemsOf("Codex", "Run codex in a terminal and sign in", "/status in Codex still shows the limits."),
  },
  copilot: {
    look: cliSource("gh", ["api", "/copilot_internal/user"], copilotLimits, copilotFailure),
    problems: problemsOf("GitHub Copilot", "Run gh auth login", "/usage in Copilot still shows the limits."),
  },
  agy: {
    look: cliSource("agy", ["usage", "--json"], agyLimits, signedOut(/sign in/i)),
    problems: problemsOf("Antigravity", "Run agy login", "agy usage still shows the limits."),
  },
  grok: {
    look: cliSource("grok", ["usage", "--json"], grokLimits, signedOut(/not signed in/i)),
    problems: problemsOf("Grok", "Run grok login", "grok usage still shows the limits."),
  },
};

// The labels of the agent names `prs`'s `cli` takes; the same names as its presets (a copy: a mod cannot import another's files).
const LABELS = { claude: "Claude", codex: "Codex", opencode: "opencode", copilot: "Copilot", agy: "Antigravity", grok: "Grok" };
const WHERE = { opencode: "Its limits are those of the provider it signs in with: list that agent instead, copilot for GitHub Copilot." };

// The name an agent's tab shows.
export const labelOf = (name) => LABELS[name] ?? name;

// The answer in the tab of a listed agent with no source.
export function noneOf(name) {
  const label = labelOf(name);
  return { label, text: `${label} publishes no plan usage this pane can read.`, fix: WHERE[name] ?? null };
}
