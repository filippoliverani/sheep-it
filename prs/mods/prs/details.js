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
