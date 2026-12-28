import { rowsOf, slugOf, projectOf, SOURCES } from "../../work/mods/work/data.js";
import { problemsOf } from "../../work/mods/work/problems.js";
import { dim, bold, fg, cut, pad, line, width as cells } from "../lib/ansi.mjs";

const CI = { SUCCESS: ["✓", "green"], FAILURE: ["✗", "red"], ERROR: ["✗", "red"], PENDING: ["◌", "yellow"], EXPECTED: ["◌", "yellow"] };
// A ticket's stage, before its status: a dash until it starts, then a dot. Neither is a ring, which says worktree (○) or pending (◌).
const STAGE = { backlog: ["–", "dim"], todo: ["–", "dim"], started: ["•", "yellow"], done: ["•", "green"] };
const REVIEW = { APPROVED: ["approved", "green"], CHANGES_REQUESTED: ["changes", "red"], REVIEW_REQUIRED: ["needs review", "dim"] };
const ACCENT = "blue";
// The key column: a ticket's key, or the number or branch mark of a row with no ticket, so every title starts on one column.
const KEY_W = 9;
// A list narrower than this has no room for that column on the rows under a ticket and outside one: they keep a short indent.
const ROOMY = 48;

const paint = (colour, text) => (colour === "dim" ? dim(text) : fg(colour)(text));
// Where a row lives. Nothing when there is nothing to say, so every row's last mark ends on the list's right edge.
const mark = (space, tree) => (space ? "●" : tree ? dim("○") : "");

export function age(ms, now = Date.now()) {
  const s = (now - ms) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

// A row's tail, fullest first: each next one drops the part before it, so the last part, the row's state, goes last.
const tailsOf = (parts) => { const shown = parts.filter(Boolean); return shown.length ? shown.map((_, i) => shown.slice(i).join(" ")) : [""]; };

function rowText(r, width) {
  if (r.kind === "project") {
    const facts = [r.key, r.count > 0 && String(r.count)].filter(Boolean).join(" ");
    return ` ${[bold(r.title), facts && dim(facts)].filter(Boolean).join(" ")}`;
  }
  if (r.kind === "ticket") {
    const t = r.ticket;
    const lit = r.space ?? r.kids.find((k) => k.space)?.space ?? null;
    const stage = width >= ROOMY && STAGE[t.stage];
    const tails = tailsOf([stage && paint(stage[1], stage[0]), t.status && (r.listed ? t.status : dim(t.status)), !r.kids.length && mark(lit, null)]);
    return line(` ${pad(t.key, KEY_W)} ${t.summary}`, tails, width);
  }
  const p = r.pr;
  const ci = p && CI[p.ci];
  const review = p && REVIEW[p.review];
  // Colour is for state, so a number takes none. A row under a ticket hangs from the summary's column; one with no
  // ticket puts its number or branch mark in the key column, its repo dim before the title.
  const label = r.child || !p ? slugOf((r.tree ?? p).branch) : `${dim(`${p.repo.split("/").pop()} ·`)} ${p.title}`;
  const head = p ? (p.draft ? dim(`#${p.number}`) : `#${p.number}`) : dim("⎇");
  const roomy = width >= ROOMY;
  const lead = r.child ? `${" ".repeat(roomy ? KEY_W + 2 : 5)}${head}` : ` ${roomy ? pad(head, KEY_W) : head}`;
  const tails = tailsOf([p?.linked && p.author && dim(cut(p.author, 16)), p?.draft && dim("draft"), review && paint(review[1], review[0]), ci && paint(ci[1], ci[0]), mark(r.space, r.tree)]);
  return line(`${lead} ${label}`, tails, width);
}

export function listRows(data, filter, scope, sp, ps, width = 72) {
  return rowsOf(data, filter, sp, ps, scope).map((r) => [r.kind, r.id, rowText(r, width)]);
}

export function chips(scopes, chosen) {
  if (scopes.length < 2) return "";
  const all = [["All", scopes.reduce((n, s) => n + s.count, 0), null], ...scopes.map((s) => [s.key || "Other", s.count, s.key])];
  return all.map(([label, count, key]) => (key === chosen ? `${bold(fg(ACCENT)(label))} ${count}` : `${label} ${dim(String(count))}`)).join("  ");
}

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

export function header(data, chipsLine, keys, width = 72, note = null) {
  const shown = [...(note ? words(note, width, fg("yellow")) : []), ...flow(keys, width).map(dim)];
  if (!data) return [bold("Work Switcher"), dim("Loading…"), ...shown].join("\n");
  const lines = [[bold("Work Switcher"), data.reading ? dim("reading projects…") : "", data.at ? dim(`looked ${age(data.at)}`) : ""].filter(Boolean).join("  ")];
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
