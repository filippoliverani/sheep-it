// The person's side of an agent review: which drafts they keep, edit or drop, where each would land, and the outline.
// Imports neither `herdr` nor `gpui-kit`, so its rules run under node. Every function returns a new value.

// Walks a unified diff: calls `on(path, kind, newLine, text, header)` for each line inside a hunk.
function walk(patch, on) {
  let path = null;
  let next = 0;
  let header = null;
  for (const line of (patch ?? "").split("\n")) {
    if (line.startsWith("diff --git ")) { path = null; header = null; continue; }
    if (!header && line.startsWith("+++ ")) {
      const named = line.slice(4).trim();
      path = named === "/dev/null" ? null : named.replace(/^b\//, "");
      continue;
    }
    const head = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(line);
    if (head) { next = Number(head[1]); header = line; on(path, "@", null, line, header); continue; }
    if (!header || !path) continue;
    const kind = line[0];
    if (kind === "+" || kind === " ") on(path, kind, next++, line, header);
    else if (kind === "-") on(path, kind, null, line, header);
  }
}

// The new-side lines of each file that a review comment can sit on: context and added lines inside its hunks.
export function linesOf(patch) {
  const out = {};
  walk(patch, (path, kind, line) => {
    if (!path) return;
    out[path] ??= [];
    if (line !== null) out[path].push(line);
  });
  return out;
}

// The hunk holding `line` of `path`, from its `@@` header down to that line; null when the line is off the diff.
export function hunkAt(patch, path, line) {
  let lines = [];
  let found = null;
  walk(patch, (p, kind, at, text) => {
    if (found !== null || p !== path) return;
    if (kind === "@") lines = [];
    lines.push(text);
    if (at === line) found = lines.join("\n");
  });
  return found;
}

const SEVERITIES = [["blocking", "Blocking"], ["should-fix", "Should fix"], ["nit", "Nits"]];

const stateOf = (entry, id) => entry?.drafts?.[id]?.state ?? "undecided";
const onDiff = (lines, path, line) => Boolean(lines?.[path]?.includes(line));

// The draft an action leaves: kept, dropped (an empty edit too) or edited with its text; null for undo.
function draftAfter(action, text) {
  if (action === "keep") return { state: "kept" };
  if (action === "drop" || (action === "edit" && !text.trim())) return { state: "dropped" };
  if (action === "edit") return { state: "edited", text };
  return null;
}

// A new entry with the person's decision on draft `id`: keep, drop, edit (with its text; empty means drop) or undo.
// A set-aside draft (`a…`) carries its state on itself; undo puts it back to undecided.
export function decided(entry, id, action, text = "") {
  const draft = draftAfter(action, text);
  if (id.startsWith("a")) {
    return { ...entry, aside: (entry.aside ?? []).map((a) => (a.id !== id ? a : { ...a, state: draft?.state ?? "undecided", text: draft?.text ?? a.text })) };
  }
  const drafts = { ...entry.drafts };
  if (draft) drafts[id] = draft;
  else delete drafts[id];
  return { ...entry, drafts };
}

// Whether leaving an open edit any way but a discard (another row, a reload, the dialog closing) saves its text:
// only when the person changed it and left something. An unchanged text changes nothing, and only ⌘⏎ drops a draft.
export const keptOnLeave = (opened, value) => value !== opened && Boolean(value.trim());

// Every draft with its state, place and text: each finding (undecided when the person said nothing),
// each pointer the person wrote a comment on, and each draft set aside from an earlier run.
export function draftsOf(review, entry, lines) {
  const out = [];
  for (const f of review.findings) {
    const d = entry?.drafts?.[f.id];
    out.push({ id: f.id, kind: "finding", path: f.path, line: f.line, state: stateOf(entry, f.id), text: d?.text ?? f.comment, onDiff: onDiff(lines, f.path, f.line) });
  }
  for (const p of review.pointers) {
    const d = entry?.drafts?.[p.id];
    if (d) out.push({ id: p.id, kind: "pointer", path: p.path, line: p.line, state: d.state, text: d.text ?? "", onDiff: onDiff(lines, p.path, p.line) });
  }
  for (const a of entry?.aside ?? []) out.push({ id: a.id, kind: "aside", path: a.path, line: a.line, state: a.state, text: a.text, onDiff: onDiff(lines, a.path, a.line) });
  return out;
}

export const posts = (d) => d.state === "kept" || d.state === "edited";

// The drafts a re-run sets aside: every one going to be posted, and every earlier set-aside one not dropped.
export function carriedOf(review, entry) {
  return draftsOf(review, entry, {}).filter((d) => posts(d) || (d.kind === "aside" && d.state !== "dropped"));
}

export function tally(review, entry, lines) {
  const all = draftsOf(review, entry, lines);
  const kept = all.filter(posts);
  return {
    kept: kept.length,
    inline: kept.filter((d) => d.onDiff).length,
    inBody: kept.filter((d) => !d.onDiff).length,
    undecided: all.filter((d) => d.state === "undecided").length,
    dropped: all.filter((d) => d.state === "dropped").length,
    total: all.length,
  };
}

// The review dialog's left column: Overview, findings by severity, the pointers, the set-aside drafts; and the Submit row.
export function outlineOf(review, entry, lines) {
  const rows = [{ kind: "overview", id: "overview" }];
  for (const [severity, title] of SEVERITIES) {
    const mine = review.findings.filter((f) => f.severity === severity);
    if (!mine.length) continue;
    rows.push({ kind: "head", id: `h-${severity}`, title, count: mine.length, severity });
    for (const f of mine) rows.push({ kind: "finding", id: f.id, finding: f, state: stateOf(entry, f.id), onDiff: onDiff(lines, f.path, f.line) });
  }
  if (review.pointers.length) {
    rows.push({ kind: "head", id: "h-pointers", title: "Read yourself", count: review.pointers.length, severity: null });
    for (const p of review.pointers) rows.push({ kind: "pointer", id: p.id, pointer: p, state: stateOf(entry, p.id), onDiff: onDiff(lines, p.path, p.line) });
  }
  const aside = entry?.aside ?? [];
  if (aside.length) {
    rows.push({ kind: "head", id: "h-aside", title: "Set aside from the earlier review", count: aside.length, severity: null });
    for (const a of aside) rows.push({ kind: "aside", id: a.id, aside: a, state: a.state, onDiff: onDiff(lines, a.path, a.line) });
  }
  return { rows, submit: { tally: tally(review, entry, lines), posted: entry?.posted ?? null } };
}

// The row to select on open: Overview the first time, else the first finding still undecided, else Overview.
export function startAt(rows, entry) {
  if (!entry || (!Object.keys(entry.drafts ?? {}).length && !entry.opened)) return 0;
  const at = rows.findIndex((r) => r.kind === "finding" && r.state === "undecided");
  return at < 0 ? 0 : at;
}

const EVENTS = { approve: "APPROVE", "request-changes": "REQUEST_CHANGES", comment: "COMMENT" };

// A kept draft off the diff, as it goes in the review body.
export const bodyLineOf = (d) => `\`${d.path}:${d.line}\` ${d.text}`;

// The one GitHub review the person submits: kept and edited drafts only, inline when on the diff, else in the body.
// GitHub refuses Approve and Request changes on your own pull request, so `mine` posts a Comment.
// `extra` is markdown that ends the body: the QA steps the person added.
export function payloadOf({ review, entry, lines, commit, mine, extra = "" }) {
  const kept = draftsOf(review, entry, lines).filter(posts);
  const own = (entry?.body ?? review.body).trim();
  const body = [own, ...kept.filter((d) => !d.onDiff).map(bodyLineOf), extra.trim()].filter(Boolean).join("\n\n");
  const comments = kept.filter((d) => d.onDiff).map((d) => ({ path: d.path, line: d.line, side: "RIGHT", body: d.text }));
  if (!body && !comments.length) return { error: "Nothing to post: keep a draft or write a body" };
  const event = mine ? "COMMENT" : EVENTS[entry?.verdict ?? review.verdict];
  return { payload: { commit_id: commit, event, body, comments } };
}

// The person's entry for run `run`. A new run sets aside the drafts `carriedOf` names, undecided: their lines are
// the old run's, so each is decided again against the new diff. Undecided and dropped findings are forgotten.
// A posted entry carries nothing: its drafts are on GitHub already.
export function entryFor(entry, run, previous) {
  if (entry?.run === run) return entry;
  const fresh = { run, drafts: {}, aside: [], body: null, verdict: null, opened: entry?.opened ?? 0, posted: null };
  if (!entry || entry.posted || !previous) return fresh;
  const all = carriedOf(previous, entry);
  const carried = [...all.filter((d) => d.kind === "aside"), ...all.filter((d) => d.kind !== "aside")].map(({ path, line, text }) => ({ path, line, text, state: "undecided" }));
  return { ...fresh, aside: carried.map((d, n) => ({ id: `a${n}`, ...d })) };
}

// A file's name, middle-elided past `max` characters with its extension kept: `20261201…orders.rb`.
export function elide(path, max = 20) {
  const name = path.split("/").pop();
  if (name.length <= max) return name;
  const dot = name.lastIndexOf(".");
  const head = Math.floor((max - 3) / 2);
  const tail = Math.max(max - 3 - head, dot > 0 ? name.length - dot : 0);
  return `${name.slice(0, head)}…${name.slice(-tail)}`;
}

export const DEMO_PATCH = [
  "diff --git a/app/models/order.rb b/app/models/order.rb",
  "--- a/app/models/order.rb",
  "+++ b/app/models/order.rb",
  "@@ -38,4 +38,5 @@ class Order",
  "   # Paid and not refunded.",
  "   def settled?",
  "-    Order.where(id: id, state: \"paid\").first",
  "+    order = Order.where(id: id, state: :paid).first",
  "+    order.present? && refunds.sum(:amount) < 100",
  "   end",
  "diff --git a/app/models/cart.rb b/app/models/cart.rb",
  "--- a/app/models/cart.rb",
  "+++ b/app/models/cart.rb",
  "@@ -12,4 +12,5 @@ class Cart",
  "   # The sum of the items, in the cart's currency.",
  "   def total",
  "-    items.sum(&:price)",
  "+    items.map(&:price).reduce(:+)",
  "+      .round(2)",
  "   end",
  "",
].join("\n");
