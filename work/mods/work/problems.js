// What a failed source says, in plain words, and what to do about it. Kept
// byte for byte the same in `prs` and `work`: a mod cannot import another's files.
// A message starts with its program (`gh: …`). Each mod passes `sources`, the
// programs it runs: { who, command } or { who, hint } for signing in again,
// so a new tracker changes its own mod's table and not this file.

const KINDS = [
  ["rate", /rate limit|HTTP 429/i],
  ["auth", /HTTP 401|bad credentials|auth login|unauthorized|authentication required|not authenticated|no API key/i],
  ["offline", /error connecting|could not resolve host|no such host|dial tcp|connection refused|network is unreachable|fetch failed|ENOTFOUND|ECONNREFUSED/i],
  ["down", /timed out|timeout|deadline exceeded|HTTP 50[0234]/i],
  ["missing", /ENOENT|No such file or directory|not found|not installed/i],
];

const TOOLS = { git: { who: "git" }, wt: { who: "worktrunk" } };
const QUIET = ["rate", "offline", "down"];

const SAYS = {
  rate: () => "rate limit reached.",
  auth: () => "not signed in.",
  offline: () => "no connection.",
  down: () => "not answering.",
  missing: (program) => `${program} is not installed, or not on the app's PATH.`,
};

function fixOf(kind, source, again) {
  if (kind === "rate") return `Wait a few minutes, then press ${again}.`;
  if (kind === "auth" && source?.command) return `Run \`${source.command}\` in a terminal, then press ${again}.`;
  if (kind === "auth" && source?.hint) return `${source.hint}, then press ${again}.`;
  if (kind === "auth") return `Sign in again, then press ${again}.`;
  if (kind === "offline") return `Check the network, then press ${again}.`;
  if (kind === "down") return `Try again in a minute with ${again}.`;
  if (kind === "missing") return `Install it, then press ${again}.`;
  return null;
}

export function problemOf(message, again, sources) {
  const program = message.match(/^([\w-]+): /)?.[1];
  const source = sources[program] ?? TOOLS[program];
  const kind = (program && KINDS.find(([, pattern]) => pattern.test(message))?.[0]) || "other";
  if (kind === "other") return { kind, who: null, says: message, fix: null, command: null, raw: message, quiet: false };
  return {
    kind,
    who: source?.who ?? program,
    says: SAYS[kind](program),
    fix: fixOf(kind, source, again),
    command: kind === "auth" ? source?.command ?? null : null,
    raw: message,
    quiet: QUIET.includes(kind),
  };
}

export function problemsOf(messages, again, sources) {
  const merged = [];
  for (const p of messages.map((m) => problemOf(m, again, sources))) {
    const same = merged.find((m) => m.kind === p.kind && m.says === p.says && m.fix === p.fix);
    if (same && !same.whos.includes(p.who)) same.whos.push(p.who);
    if (!same) merged.push({ ...p, whos: [p.who] });
  }
  return merged.map(({ kind, whos, says, fix, command, raw, quiet }) => ({
    kind,
    text: kind === "missing" || kind === "other" ? says : `${whos.join(", ")}: ${says}`,
    fix,
    command,
    raw,
    quiet,
  }));
}

export const loudest = (problems) => problems.find((p) => !p.quiet) ?? null;

export function waitOf(kinds, fails, every) {
  if (kinds.every((k) => k === "offline" || k === "down")) return every;
  if (kinds.includes("rate")) return Math.max(every, 600000);
  return Math.max(every, Math.min(every * 2 ** Math.max(0, fails - 1), 1800000));
}
