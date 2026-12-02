// What the picker shows, as text: fzf rows for the list, the header with the
// scope chips, and the right column (fzf's preview), laid out as main.js in
// the work mod draws them. Colours are the 16 terminal colours.
import { rowsOf, slugOf, projectOf, SOURCES } from "../../work/mods/work/data.js";
import { problemsOf } from "../../work/mods/work/problems.js";
import { dim, bold, fg, cut, pad, width as cells } from "../lib/ansi.mjs";

const CI = { SUCCESS: ["✓", "green"], FAILURE: ["✗", "red"], ERROR: ["✗", "red"], PENDING: ["◌", "yellow"], EXPECTED: ["◌", "yellow"] };
const REVIEW = { APPROVED: ["approved", "green"], CHANGES_REQUESTED: ["changes", "red"], REVIEW_REQUIRED: ["needs review", "dim"] };
const ACCENT = "blue";

const paint = (colour, text) => (colour === "dim" ? dim(text) : fg(colour)(text));
const mark = (space, tree) => (space ? "●" : tree ? dim("○") : " ");

export function age(ms, now = Date.now()) {
  const s = (now - ms) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

function line(left, tail, width) {
  return `${pad(left, Math.max(10, width - 1 - cells(tail)))} ${tail}`;
}

function rowText(r, width) {
  if (r.kind === "project") return dim(bold([r.title, r.key, r.count > 0 && String(r.count)].filter(Boolean).join(" ")));
  if (r.kind === "ticket") {
    const t = r.ticket;
    const lit = r.space ?? r.kids.find((k) => k.space)?.space ?? null;
    const tail = [t.status && (r.listed ? t.status : dim(t.status)), !r.kids.length && mark(lit, null)].filter(Boolean).join(" ");
    return line(` ${pad(fg(ACCENT)(t.key), 9)} ${t.summary}`, tail, width);
  }
  const p = r.pr;
  const ci = p && CI[p.ci];
  const review = p && REVIEW[p.review];
  const label = r.child || !p ? slugOf((r.tree ?? p).branch) : `${p.repo.split("/").pop()} · ${p.title}`;
  const head = p ? (p.draft ? dim : fg("green"))(`#${p.number}`) : dim("⎇");
  const tail = [p?.linked && p.author && dim(cut(p.author, 16)), p?.draft && dim("draft"), review && paint(review[1], review[0]), ci && paint(ci[1], ci[0]), mark(r.space, r.tree)].filter(Boolean).join(" ");
  return line(`${r.child ? "     " : " "}${head} ${label}`, tail, width);
}

// Rows of [kind, id, text]: kind "project" for a head, which no key acts on,
// else "ticket", "pr" or "tree", whose id is the mod's row id.
export function listRows(data, filter, scope, sp, ps, width = 72) {
  return rowsOf(data, filter, sp, ps, scope).map((r) => [r.kind, r.id, rowText(r, width)]);
}

// "All 6  ABC 2  DEF 1  Other 3", the chosen one bold; nothing with fewer than two scopes.
export function chips(scopes, chosen) {
  if (scopes.length < 2) return "";
  const all = [["All", scopes.reduce((n, s) => n + s.count, 0), null], ...scopes.map((s) => [s.key || "Other", s.count, s.key])];
  return all.map(([label, count, key]) => (key === chosen ? `${bold(fg(ACCENT)(label))} ${count}` : `${label} ${dim(String(count))}`)).join("  ");
}

// Parts joined by `sep`, a new line wherever the next part would pass `width`.
function flow(parts, width, sep = " · ") {
  const lines = [];
  for (const part of parts) {
    const last = lines.length - 1;
    if (last >= 0 && cells(lines[last] + sep + part) <= width) lines[last] += sep + part;
    else lines.push(part);
  }
  return lines;
}

const words = (text, width, colour = (t) => t) => flow(text.split(" "), width, " ").map(colour);

export function header(data, chipsLine, keys, width = 72) {
  const shown = flow(keys, width).map(dim);
  if (!data) return [bold("Work"), dim("Loading…"), ...shown].join("\n");
  const lines = [[bold("Work"), data.reading ? dim("reading projects…") : "", data.at ? dim(`looked ${age(data.at)}`) : ""].filter(Boolean).join("  ")];
  if (chipsLine) lines.push(chipsLine);
  const problems = problemsOf(data.errors ?? [], "ctrl-r", SOURCES);
  for (const p of problems) {
    lines.push(...words(`${paint(p.quiet ? "yellow" : "red", "!")} ${p.text}`, width));
    if (p.fix) lines.push(...words(p.fix, width, dim));
    if (p.kind !== "other") lines.push(cut(dim(p.raw), width));
  }
  if (problems.length) lines.push(dim("A source that failed keeps its last rows."));
  lines.push(...shown);
  return lines.join("\n");
}

const whereOf = (row) => (row.space ? `● open in workspace ${row.space.name ? `“${row.space.name}”` : row.space.id}` : row.tree ? "○ worktree without a workspace" : "no worktree yet");

// The right column for one row. `detail` is what ticketDetail() returned,
// `{ error }` when it failed, or null for a row that is not a ticket.
export function detailText(row, data, detail = null, width = 80) {
  const p = row.pr;
  if (row.kind === "ticket") {
    const t = row.ticket;
    const facts = [projectOf(data, t)?.name ?? t.project, t.type, t.priority, t.status].filter(Boolean);
    const lines = [`${bold(t.summary)} ${dim(t.key)}`, dim(facts.join("  ·  ")), ""];
    if (detail?.error) lines.push(fg("red")(detail.error));
    if (detail?.md) lines.push(detail.md);
    return lines.join("\n");
  }
  const [title, tag] = p ? [p.title, `#${p.number}`] : [row.tree.branch, null];
  const facts = p ? [p.repo, p.branch, p.linked && p.author ? `by ${p.author}` : null, p.draft ? "draft" : null, REVIEW[p.review]?.[0], CI[p.ci] && paint(CI[p.ci][1], CI[p.ci][0])] : [row.tree.repo, row.tree.path];
  return [`${bold(title)}${tag ? ` ${dim(tag)}` : ""}`, facts.filter(Boolean).join(dim("  ·  ")), dim(cut(whereOf(row), width))].join("\n");
}
