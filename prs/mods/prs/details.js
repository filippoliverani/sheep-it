export function afterRefresh(details) {
  return Object.fromEntries(Object.entries(details).filter(([, d]) => d.loading));
}

// What tells a check from another: two workflows may each have a job of one name, so an Actions check goes by its job.
export const keyOf = (c) => c.job ?? c.name;

export function checksShown(checks, most = 6) {
  const of = (state) => (checks ?? []).filter((c) => c.state === state);
  const failed = of("FAILURE");
  const out = failed.slice(0, most).map((c) => ({ state: "FAILURE", label: c.name, key: keyOf(c) }));
  if (failed.length > most) out.push({ state: "FAILURE", label: `${failed.length - most} more failed` });
  if (of("PENDING").length) out.push({ state: "PENDING", label: `${of("PENDING").length} running` });
  if (of("SUCCESS").length) out.push({ state: "SUCCESS", label: `${of("SUCCESS").length} passed` });
  return out;
}

// The address when it is a web page (http or https), else null: a deployment's address is written by whoever may deploy.
export function web(url) {
  try {
    const { protocol } = new URL(url);
    return protocol === "http:" || protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

// The head commit's newest deployment that is active or succeeded and has a web address.
export function deploymentOf(nodes) {
  const live = (nodes ?? []).filter((d) => (d?.state === "ACTIVE" || d?.latestStatus?.state === "SUCCESS") && web(d.latestStatus?.environmentUrl));
  const newest = live.reduce((a, d) => (!a || d.createdAt > a.createdAt ? d : a), null);
  return newest ? { environment: newest.environment, url: newest.latestStatus.environmentUrl } : null;
}

export const stampOf = (item) => [item.updatedAt, item.head, item.ci, item.review].join("|");

const filled = (entry) => Object.keys(entry).some((k) => !["loading", "error", "stamp"].includes(k));

export function carried(cache, items) {
  const listed = new Set(items.map((i) => i.url));
  return Object.fromEntries(Object.entries(cache ?? {})
    .filter(([url, entry]) => listed.has(url) && entry.stamp && filled(entry))
    .map(([url, { loading, ...kept }]) => [url, kept]));
}

export function due(entry, item) {
  if (!entry) return true;
  return !entry.loading && Boolean(entry.stamp) && entry.stamp !== stampOf(item);
}

export const newestFirst = (comments) => [...(comments ?? [])].sort((a, b) => b.at.localeCompare(a.at));

// Keyed by time and author, not position, so an id stays put when a newer comment lands on top; `#` cannot be in a login.
export function commentIds(comments) {
  const seen = new Map();
  return (comments ?? []).map((c) => {
    const id = `${c.at}-${c.author}`;
    const n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    return n > 1 ? `${id}#${n}` : id;
  });
}

export function commentsHeading({ comments = [], commentsTotal = comments.length } = {}) {
  if (!comments.length) return "";
  if (commentsTotal > comments.length) return `Comments · newest ${comments.length} of ${commentsTotal}`;
  if (comments.length === 1) return "Comments (1)";
  return `Comments (${comments.length}) · newest first`;
}

// The first paragraph of a comment as a Markdown quote, cut at 300 characters.
export function quoteOf(body) {
  const first = String(body ?? "").trim().split(/\n\s*\n/)[0];
  const cut = first.length > 300 ? `${first.slice(0, 300)}…` : first;
  return cut.split("\n").map((l) => `> ${l}`).join("\n");
}

const SAID = { APPROVED: "approved", CHANGES_REQUESTED: "requested changes", COMMENTED: "reviewed", DISMISSED: "reviewed, since dismissed" };

export const saidOf = (entry) => (entry?.state ? SAID[entry.state] ?? "reviewed" : "commented");

const TAG = /<\/?(?:details|summary|picture|source|img|a|sub|sup|dl|dd|dt|ol|ul|li|p|div|span|strong|em|b|i|blockquote|br|hr|h[1-6]|table|thead|tbody|tr|td|th|code|pre|kbd)\b[^>]*>/gi;
const blank = (line) => !line.replace(/^[>\s]+$/, "");

// A person's text is shown without its hidden comments and with everything else as written.
export const visible = (text) => String(text ?? "").replace(/(`[^`\n]*`)|<!--[\s\S]*?-->/g, (_, code) => code ?? "").replace(/\n{3,}/g, "\n\n");

// What a bot's markup says once its HTML is gone: comments and tags dropped, a collapsible section's title kept as a line.
export function readable(text) {
  return String(text ?? "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<summary[^>]*>([\s\S]*?)<\/summary>/gi, "\n$1\n")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(TAG, "")
    .replaceAll("&nbsp;", " ").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", "\"").replaceAll("&amp;", "&")
    .split("\n").map((l) => l.trimEnd()).filter((l, i, all) => !blank(l) || !blank(all[i - 1] ?? "")).join("\n").trim();
}

const MARKER = /^\[![A-Z]+\]$/;
// A bot's tip names one of its commands, as in "Comment `@review-bot help` to list the commands."
const TIP = /`@[\w-]+(\[bot\])? [^`]+`/;
const said = (text) => readable(text).split("\n")
  .map((l) => l.replace(/^(>\s*)+/, "").trim().replace(/^#+\s*/, "").replace(/^- \[ \] /, "").replaceAll("*", "").replace(/·$/, "").trim())
  .find((l) => l && !/^-+$/.test(l) && !MARKER.test(l) && !TIP.test(l));

function gistOf(body) {
  const outside = body.replace(/<details[\s\S]*<\/details>/i, "");
  const inside = body.replace(/<summary[^>]*>[\s\S]*?<\/summary>/gi, "").split("\n").filter((l) => !/^[>\s]*#/.test(l)).join("\n");
  return said(outside) ?? said(inside) ?? said(body) ?? "";
}

const FOLD_OVER = 3;

function folded(entry) {
  const lines = entry.body.split("\n").length;
  return entry.bot && lines > FOLD_OVER ? { ...entry, gist: gistOf(entry.body), lines } : entry;
}

// A thread reply is a review with an empty body and a pending review is my unsent one, so neither is listed.
// A bot's body over 3 lines (98 to 224 lines of markup measured) is drawn as its first readable line until it is opened.
// With more than 100 reviews (`reviews(last:100)`) older bodies are unread and `commentsTotal` undercounts.
export function conversation({ comments = [], commentsTotal, reviews = [] }) {
  const said = reviews.filter((r) => r.state !== "PENDING" && r.body?.trim());
  const cut = commentsTotal > comments.length ? comments.reduce((a, c) => (c.at < a ? c.at : a), comments[0]?.at ?? "") : "";
  return {
    comments: newestFirst([...comments, ...said.filter((r) => r.at >= cut)].map(folded)),
    commentsTotal: (commentsTotal ?? comments.length) + said.length,
  };
}

export const folds = (entry) => entry?.gist != null;

export const foldLabel = (open) => (open ? "collapse bot comments" : "expand bot comments");

export function toggledAll(open, keys) {
  if (!keys.length) return new Set(open);
  return keys.every((k) => open.has(k)) ? new Set([...open].filter((k) => !keys.includes(k))) : new Set([...open, ...keys]);
}

// One cursor over everything a reply can go to, in the order drawn: the review threads, then the comments newest first.
export const spotsCount = (d) => (d?.threads?.length ?? 0) + (d?.comments?.length ?? 0);

export function spotAt(d, n) {
  const threads = d?.threads ?? [];
  if (n >= 0 && n < threads.length) return { kind: "thread", thread: threads[n] };
  const m = n - threads.length;
  const comments = d?.comments ?? [];
  return m >= 0 && m < comments.length ? { kind: "comment", comment: comments[m], id: commentIds(comments)[m] } : null;
}

// A folded bot entry quotes its gist: its readable text still carries `> [!NOTE]`, which would quote as `> > [!NOTE]`.
export function quoteReplyOf(entry) {
  const text = folds(entry) ? entry.gist : entry.bot ? readable(entry.body) : visible(entry.body);
  return text.trim() ? `${quoteOf(text)}\n\n` : "";
}

// Whether a quote reply says anything: some line that is not blank and not part of a quote.
export const answered = (body) => String(body ?? "").split("\n").some((l) => l.trim() && !l.trimStart().startsWith(">"));
