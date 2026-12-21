import { config } from "../../prs/mods/prs/settings.js";
import { apart, matching, changedSince, whatChanged, ageOf } from "../../prs/mods/prs/needs.js";
import { checksShown, commentsHeading, commentIds, saidOf, folds, readable, visible } from "../../prs/mods/prs/details.js";
import { SOURCES } from "../../prs/mods/prs/data.js";
import { problemsOf, waitOf } from "../../prs/mods/prs/problems.js";
import { langOf, langNamed, tokens, hunkRows, segments } from "../../prs/mods/prs/code.js";
import { dim, bold, fg, cut, pad, line, width as cells } from "../lib/ansi.mjs";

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
// What a row draws before its title: the changed dot, a space, the six cells of the number column, a space.
const LEAD = 9;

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
  const by = !i.mine && dim(`by ${i.author}`);
  const reason = paint(archived ? "dim" : colour, label);
  const waited = i.group === "waiting" && dim(ageOf(i.updatedAt));
  // Fullest first: a narrow list loses the author, then the age, and keeps the reason.
  const tails = [[by, reason, waited], [reason, waited], [reason]].map((parts) => parts.filter(Boolean).join(" "));
  // Colour is for state, so a number takes none; the repo is dim before the title it qualifies.
  const repo = dim(`${i.repo.split("/").pop()} ·`);
  const number = i.draft || archived ? dim(`#${i.number}`) : `#${i.number}`;
  const title = archived ? dim(i.title) : marked ? bold(i.title) : i.title;
  return ["item", i.url, line(`${marked ? fg(ACCENT)("●") : " "} ${pad(number, 6)} ${repo} ${title}`, tails, width, LEAD + 10)];
}

function section(rows, key, items, since, archived, width) {
  const known = config.projects.map((p) => p.name);
  const rank = (name) => (known.includes(name) ? known.indexOf(name) : known.length);
  const projects = [...new Set(items.map((i) => i.project))].sort((a, b) => rank(a) - rank(b));
  for (const name of projects) {
    // Three levels, each one step in: a group heading, a project line on the numbers' column, then the rows.
    rows.push(["head", `p:${key}:${name}`, dim(`  ${name}`)]);
    const listed = items.filter((i) => i.project === name)
      .sort((a, b) => ORDER.indexOf(a.reasons[0]) - ORDER.indexOf(b.reasons[0]) || b.updatedAt.localeCompare(a.updatedAt));
    for (const item of listed) rows.push(itemRow(item, since, archived, width));
  }
}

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

function prose(markdown, width, lang = null, indent = "  ", tidy = visible) {
  const lines = segments(markdown).flatMap((part) => {
    if (part.kind === "text") return tidy(part.text).split("\n").map((line) => `${indent}${line}`);
    const known = langNamed(part.info) ?? lang;
    return part.lines.map((line) => cut(`${indent}${dim("│")} ${code(line, known)}`, width));
  });
  const from = lines.findIndex((l) => l.trim());
  return from < 0 ? [] : lines.slice(from, lines.findLastIndex((l) => l.trim()) + 1);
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

const titleOf = (item) => `${bold(item.title)} ${dim(`#${item.number}`)}`;

const described = (body, width) => {
  const lines = prose(body ?? "", width);
  return lines.length ? lines : prose("No description.", width);
};

export function detailText(item, detail, width = 80, { since = 0, archived = false, expanded = false } = {}) {
  const d = detail ?? {};
  const name = (text) => fg(ACCENT)(text);
  const lines = [
    titleOf(item),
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
  if (d.facts) lines.push(rule(`${bold(item.author)} ${dim("opened this pull request")}`, width), ...described(d.body, width), "");
  for (const th of d.threads ?? []) lines.push(...card(th, width), "");
  if (commentsHeading(d)) lines.push(dim(commentsHeading(d)), "");
  for (const c of d.comments ?? []) lines.push(...entryLines(c, width, expanded), "");
  return lines.join("\n");
}

// Who said it and how, as a comment's row and its rule line both start.
function byline(c) {
  const mark = REVIEW[c.state];
  return [bold(c.author || "ghost"), c.bot && dim("(bot)"), mark && paint(mark[1], mark[0]), dim(`${saidOf(c)} ${ago(c.at)}`)].filter(Boolean).join(" ");
}

function entryLines(c, width, expanded) {
  const lines = [rule(byline(c), width)];
  if (folds(c) && !expanded) lines.push(cut(`  ${[c.gist, dim(`${c.lines} lines`)].filter(Boolean).join(dim(" · "))}`, width));
  else lines.push(...prose(c.body ?? "", width, null, "  ", c.bot ? readable : visible));
  return lines;
}

// One row per thing a reply can go to, in the order of `spotAt`: the threads, then the comments newest first.
export function zoneRows(detail, width = 72) {
  const threads = (detail?.threads ?? []).map((th) => {
    const last = th.comments.at(-1);
    const tag = th.resolved ? fg("green")("Resolved") : th.outdated ? dim("Outdated") : "";
    const where = `${th.path}${th.line ? `:${th.line}` : ""}`;
    const said = last ? `${bold(last.author || "ghost")} ${(last.body ?? "").split("\n")[0]}` : "";
    const room = Math.max(10, width - 4 - cells(tag));
    return ["thread", th.id, `  ${pad(`${th.resolved || th.outdated ? dim(where) : where}  ${said}`, room)} ${tag}`];
  });
  const comments = detail?.comments ?? [];
  const ids = commentIds(comments);
  return [...threads, ...comments.map((c, m) => {
    const first = folds(c) ? c.gist : ((c.bot ? readable : visible)(c.body).split("\n").find((l) => l.trim()) ?? "").trim();
    return ["comment", ids[m], `  ${pad(`${byline(c)}  ${first}`, width - 2)}`];
  })];
}

export function threadText(item, th, width = 80) {
  return [titleOf(item), "", ...card(th, width, true)].join("\n");
}

export function commentText(item, entry, width = 80) {
  return [titleOf(item), "", ...entryLines(entry, width, true)].join("\n");
}

const counted = (n, one) => n > 0 && `${n} ${one}${n === 1 ? "" : "s"}`;

export function zoneHeader(item, detail, width = 72, shown = []) {
  const threads = detail?.threads ?? [];
  const open = threads.filter((t) => !t.resolved && !t.outdated).length;
  const title = cut(`${bold(`Comments on #${item.number}`)} ${item.title}`, width);
  const counts = [counted(open, "open thread"), counted(threads.length, "thread"), counted(detail?.comments?.length ?? 0, "comment")].filter(Boolean).join(" · ");
  return [title, dim(counts), ...flow(shown, width).map(dim)].join("\n");
}
