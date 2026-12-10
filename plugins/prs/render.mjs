// What the popup shows, as text: fzf rows for the list, the header, and the
// right column (fzf's preview), laid out as main.js in the prs mod draws them.
// Colours are the 16 terminal colours; the terminal's theme decides them.
import { config } from "../../prs/mods/prs/settings.js";
import { apart, matching, changedSince, whatChanged, ageOf } from "../../prs/mods/prs/needs.js";
import { checksShown, commentsHeading } from "../../prs/mods/prs/details.js";
import { SOURCES } from "../../prs/mods/prs/data.js";
import { problemsOf, waitOf } from "../../prs/mods/prs/problems.js";
import { langOf, langNamed, tokens, hunkRows, segments } from "../../prs/mods/prs/code.js";
import { dim, bold, fg, cut, pad, width as cells } from "../lib/ansi.mjs";

const REASONS = {
  "review-requested": ["review", "blue"],
  "re-review": ["re-review", "blue"],
  "changes-requested": ["changes", "red"],
  "unanswered-comments": ["comments", "dim"],
  "ci-failed": ["CI failed", "red"],
  conflict: ["conflict", "red"],
  ready: ["ready", "green"],
  mention: ["mention", "dim"],
  draft: ["draft", "dim"],
  "ci-pending": ["CI pending", "dim"],
  "review-pending": ["in review", "dim"],
};
const ORDER = Object.keys(REASONS);
const GROUPS = [["needs", "Needs me"], ["waiting", "Waiting on others"]];
const CI = { SUCCESS: ["✓", "green"], FAILURE: ["✗", "red"], PENDING: ["◌", "yellow"] };
const REVIEW = { APPROVED: ["✓", "green"], CHANGES_REQUESTED: ["✗", "red"] };
const SYNTAX = { keyword: "magenta", string: "green", comment: "dim", number: "red", constant: "yellow" };
const ACCENT = "blue";
const HUNK_LINES = 6;

export const labelOf = (reason) => REASONS[reason]?.[0] ?? reason;
const paint = (colour, text) => (colour === "dim" ? dim(text) : fg(colour)(text));

export function age(ms, now = Date.now()) {
  const s = (now - ms) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

const ago = (iso) => { const a = ageOf(iso); return a === "now" ? "just now" : `${a} ago`; };

function itemRow(i, since, archived, width) {
  const marked = !archived && changedSince(i, since);
  const [label, colour] = REASONS[i.reasons[0]] ?? [i.reasons[0], "dim"];
  const tail = [!i.mine && dim(`by ${i.author}`), paint(archived ? "dim" : colour, label), i.group === "waiting" && dim(ageOf(i.updatedAt))].filter(Boolean).join(" ");
  const title = `${i.repo.split("/").pop()} · ${i.title}`;
  const number = (i.draft || archived ? dim : fg("green"))(`#${i.number}`);
  const room = Math.max(10, width - 12 - cells(tail));
  const shown = archived ? dim(title) : marked ? bold(title) : title;
  return ["item", i.url, `  ${marked ? fg(ACCENT)("●") : " "} ${pad(number, 6)} ${pad(shown, room)} ${tail}`];
}

function section(rows, key, items, since, archived, width) {
  const known = config.projects.map((p) => p.name);
  const rank = (name) => (known.includes(name) ? known.indexOf(name) : known.length);
  const projects = [...new Set(items.map((i) => i.project))].sort((a, b) => rank(a) - rank(b));
  for (const name of projects) {
    rows.push(["head", `p:${key}:${name}`, dim(` ${name}`)]);
    const listed = items.filter((i) => i.project === name)
      .sort((a, b) => ORDER.indexOf(a.reasons[0]) - ORDER.indexOf(b.reasons[0]) || b.updatedAt.localeCompare(a.updatedAt));
    for (const item of listed) rows.push(itemRow(item, since, archived, width));
  }
}

// Rows of [kind, id, text]: kind "head" for group and project lines, which no
// action acts on, "item" for a pull request, whose id is its URL.
export function listRows(data, archived, since, filter = "", showArchived = false, width = 72) {
  const { open, archived: hidden } = apart(matching(data?.items ?? [], filter, labelOf), archived ?? {});
  const rows = [];
  for (const [group, title] of GROUPS) {
    const mine = open.filter((i) => i.group === group);
    if (!mine.length) continue;
    const changed = mine.filter((i) => changedSince(i, since)).length;
    rows.push(["head", `h:${group}`, `${bold(`${title} ${mine.length}`)}${changed ? fg(ACCENT)(` · ${changed} changed`) : ""}`]);
    section(rows, group, mine, since, false, width);
  }
  if (hidden.length) {
    rows.push(["head", "h:archived", bold(`Archived ${hidden.length}`)]);
    if (showArchived) section(rows, "archived", hidden, since, true, width);
  }
  return rows;
}

export const KEYS = ["⏎ go", "o browser", "d diff", "n next changed", "x archive", "X show archived", "y copy command", "r refresh", "/ filter", "esc close"];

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

const words = (text, width, paint = (t) => t) => flow(text.split(" "), width, " ").map(paint);

export function header(data, archived, since, note = null, width = 72, shown = KEYS) {
  const keys = flow(shown, width).map(dim);
  if (!data) return [bold("Pull requests"), dim("Loading…"), ...keys].join("\n");
  const { open, archived: hidden } = apart(data.items ?? [], archived ?? {});
  const needs = open.filter((i) => i.group === "needs").length;
  const changed = open.filter((i) => changedSince(i, since)).length;
  const counts = [bold("Pull requests"), `${needs} need me`, `${open.length - needs} waiting`, changed > 0 && fg(ACCENT)(`${changed} changed`), hidden.length > 0 && `${hidden.length} archived`, data.at && dim(`looked ${age(data.at)}`)];
  const lines = flow(counts.filter(Boolean), width);
  const problems = problemsOf(data.errors ?? [], "r", SOURCES);
  for (const p of problems) {
    lines.push(...words(`${paint(p.quiet ? "yellow" : "red", "!")} ${p.text}`, width));
    if (p.fix) lines.push(...words(p.fix, width, dim));
    if (p.kind !== "other") lines.push(cut(dim(p.raw), width));
  }
  if (problems.length) {
    const kept = data.items?.length ? `Rows are from ${age(data.stale ?? data.at)}.` : "Nothing to show until a refresh works.";
    const slow = waitOf(problems.map((p) => p.kind), data.fails ?? 1, config.refreshMs) > config.refreshMs;
    lines.push(...words(slow ? `${kept} Checking less often until this is fixed.` : kept, width, dim));
  }
  if (note) lines.push(...words(note, width, fg("yellow")));
  lines.push(...keys);
  return lines.join("\n");
}

const code = (text, lang) => tokens(text, lang).map((t) => (t.kind ? paint(SYNTAX[t.kind], t.text) : t.text)).join("");

function prose(markdown, width, lang = null, indent = "  ") {
  return segments(markdown).flatMap((part) => {
    if (part.kind === "text") return part.text.split("\n").map((line) => `${indent}${line}`);
    const known = langNamed(part.info) ?? lang;
    return part.lines.map((line) => cut(`${indent}${dim("│")} ${code(line, known)}`, width));
  });
}

function rule(text, width) {
  return `${dim("──")} ${text} ${dim("─".repeat(Math.max(0, width - cells(text) - 4)))}`;
}

const numberCell = (n) => dim(String(n ?? "").padStart(4));
const SIGN = { "+": "green", "-": "red", " ": "dim" };

function card(th, width, full = false) {
  const open = !th.resolved && !th.outdated;
  const count = `${th.comments.length} ${th.comments.length === 1 ? "comment" : "comments"}`;
  const head = [`${th.path}${th.line ? `:${th.line}` : ""}`, !open && dim(count), th.resolved && fg("green")("Resolved"), th.outdated && !th.resolved && dim("Outdated")];
  const lines = [rule(head.filter(Boolean).join("  "), width)];
  if (!open && !full) return lines;
  const lang = langOf(th.path);
  for (const row of hunkRows(th.hunk, HUNK_LINES)) {
    lines.push(cut(`${numberCell(row.old)} ${numberCell(row.new)} ${paint(SIGN[row.kind], row.kind === " " ? " " : row.kind)} ${code(row.text, lang)}`, width));
  }
  for (const c of th.comments) {
    lines.push(`  ${bold(c.author || "ghost")} ${dim(ago(c.at))}`, ...prose(c.body ?? "", width, lang, "    "));
  }
  return lines;
}

// The right column for one pull request. `detail` is what data.js's detail()
// returned, `{ error }` when it failed, or null while it is not loaded.
export function detailText(item, detail, width = 80, { since = 0, archived = false } = {}) {
  const d = detail ?? {};
  const name = (text) => fg(ACCENT)(text);
  const lines = [
    `${bold(item.title)} ${dim(`#${item.number}`)}`,
    [item.draft ? dim("Draft") : fg("green")("Open"), bold(item.author), "wants to merge into", d.base && `${name(d.base)} from`, name(item.branch), dim(`· ${item.repo}`), d.facts && dim(`· ${d.facts}`)].filter(Boolean).join(" "),
    [
      ...item.reasons.map((r) => paint(REASONS[r]?.[1] ?? "dim", labelOf(r))),
      ...(d.reviews ?? []).map((r) => `${paint(REVIEW[r.state]?.[1] ?? "dim", REVIEW[r.state]?.[0] ?? "·")} ${r.who}`),
      ...checksShown(d.checks).map((c) => `${paint(CI[c.state][1], CI[c.state][0])} ${c.label}`),
    ].join("  "),
  ];
  if (archived) lines.push(dim("Archived: hidden until something changes · x lists it again"));
  else if (changedSince(item, since)) lines.push(`${fg(ACCENT)("●")} ${dim(`${whatChanged(item, labelOf)} · ${age(item.changed.at)}`)}`);
  lines.push("");
  if (!detail) lines.push(dim("Loading…"));
  if (d.error) lines.push(fg("red")(d.error));
  if (d.facts) lines.push(rule(`${bold(item.author)} ${dim("opened this pull request")}`, width), ...prose(d.body?.trim() || "No description.", width), "");
  for (const th of d.threads ?? []) lines.push(...card(th, width), "");
  if (commentsHeading(d)) lines.push(dim(commentsHeading(d)), "");
  for (const c of d.comments ?? []) lines.push(rule(`${bold(c.author || "ghost")} ${dim(`commented ${ago(c.at)}`)}`, width), ...prose(c.body ?? "", width), "");
  return lines.join("\n");
}

// Rows of ["thread", thread id, text] for the threads of one pull request, in
// the order detail() returns them: open ones first.
export function threadRows(detail, width = 72) {
  return (detail?.threads ?? []).map((th) => {
    const last = th.comments.at(-1);
    const tag = th.resolved ? fg("green")("Resolved") : th.outdated ? dim("Outdated") : "";
    const where = `${th.path}${th.line ? `:${th.line}` : ""}`;
    const said = last ? `${bold(last.author || "ghost")} ${(last.body ?? "").split("\n")[0]}` : "";
    const room = Math.max(10, width - 4 - cells(tag));
    return ["thread", th.id, `  ${pad(`${th.resolved || th.outdated ? dim(where) : where}  ${said}`, room)} ${tag}`];
  });
}

// The preview of one thread: its whole card, resolved and outdated ones too.
export function threadText(item, th, width = 80) {
  return [`${bold(item.title)} ${dim(`#${item.number}`)}`, "", ...card(th, width, true)].join("\n");
}

export function threadsHeader(item, detail, width = 72, shown = []) {
  const threads = detail?.threads ?? [];
  const open = threads.filter((t) => !t.resolved && !t.outdated).length;
  const title = cut(`${bold(`Threads on #${item.number}`)} ${item.title}`, width);
  return [title, dim(`${open} open · ${threads.length} in all`), ...flow(shown, width).map(dim)].join("\n");
}
