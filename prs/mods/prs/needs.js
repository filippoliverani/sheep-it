const said = (pr) => [...pr.comments, ...pr.threads.map((t) => t.last).filter(Boolean)];

export const heardOf = (pr, me) => [...said(pr), ...pr.reviews].filter((c) => c.author !== me).map((c) => c.at).reduce((a, b) => (b > a ? b : a), "") || null;

function reReview(pr) {
  const mine = pr.myReview;
  if (!mine) return false;
  if (pr.head !== mine.commit) return true;
  return said(pr).some((c) => c.author === pr.author && c.at > mine.at);
}

function mentioned(pr, me) {
  const name = new RegExp(`@${me.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`, "i");
  const last = said(pr).filter((c) => c.author === me).map((c) => c.at).concat(pr.myReview?.at ?? "")
    .reduce((a, b) => (b > a ? b : a), "");
  return [...said(pr), ...pr.reviews].some((c) => c.author !== me && c.at > last && name.test(c.body ?? ""));
}

function ready(pr) {
  const approved = pr.review === "APPROVED" || (pr.review === null && pr.requested.length === 0 && !pr.teamRequested);
  const green = pr.ci === "SUCCESS" || pr.ci === null;
  return !pr.draft && green && pr.mergeable === "MERGEABLE" && pr.mergeState === "CLEAN" && approved;
}

export function classify(pr, me) {
  const reasons = [];
  if (pr.mine) {
    if (pr.review === "CHANGES_REQUESTED") reasons.push("changes-requested");
    if (pr.threads.some((t) => !t.resolved && !t.outdated && t.last && t.last.author !== me)) reasons.push("unanswered-comments");
    if (pr.ci === "FAILURE" || pr.ci === "ERROR") reasons.push("ci-failed");
    if (pr.mergeable === "CONFLICTING") reasons.push("conflict");
    if (!reasons.length && ready(pr)) reasons.push("ready");
  } else if (pr.requested.includes(me)) reasons.push("review-requested");
  else if (reReview(pr)) reasons.push("re-review");
  if (mentioned(pr, me)) reasons.push("mention");
  if (reasons.length) return { group: "needs", reasons };
  if (!pr.mine) return null;
  const pending = pr.draft ? "draft" : pr.ci === "PENDING" || pr.ci === "EXPECTED" ? "ci-pending" : "review-pending";
  return { group: "waiting", reasons: [pending] };
}

function keysOf(item) {
  const keys = [];
  if (item.reasons.includes("review-requested")) keys.push(["request", `request:${item.url}:${item.myReviewAt ?? "first"}`]);
  if (item.reasons.includes("ready")) keys.push(["ready", `ready:${item.url}:${item.head}`]);
  if (item.mine && item.reasons.includes("ci-failed")) keys.push(["ci", `ci:${item.url}:${item.head}`]);
  return keys;
}

export function alertsOf(seen, items) {
  const now = items.flatMap((item) => keysOf(item).map(([kind, key]) => ({ key, kind, item })));
  const fresh = now.filter((a) => !(seen ?? []).includes(a.key));
  const listed = (key) => items.some((i) => key.includes(`:${i.url}:`));
  return { alerts: seen === null ? [] : fresh, seen: [...(seen ?? []).filter(listed), ...fresh.map((a) => a.key)] };
}

export function unreadOf(prev, opened, items, alerts) {
  const asking = items.flatMap(keysOf).map(([, key]) => key);
  const kept = opened > (prev?.at ?? 0) ? [] : (prev?.unread ?? []).filter((key) => asking.includes(key));
  return [...kept, ...alerts.map((a) => a.key)];
}

export function ageOf(iso, now = Date.now()) {
  const h = (now - Date.parse(iso)) / 3600000;
  if (h < 1) return "now";
  if (h < 24) return `${Math.floor(h)}h`;
  if (h < 24 * 7) return `${Math.floor(h / 24)}d`;
  return `${Math.floor(h / 24 / 7)}w`;
}

export function matching(items, filter, labelOf = (r) => r) {
  const f = filter.trim().toLowerCase();
  if (!f) return items;
  return items.filter((i) => [i.title, i.repo, `#${i.number}`, i.author, i.branch, i.project, ...(i.reasons ?? []), ...(i.reasons ?? []).map(labelOf)]
    .some((s) => s && String(s).toLowerCase().includes(f)));
}

export function tokenOf(url) {
  let h = 5381;
  for (const c of url) h = (h * 33 + c.codePointAt(0)) >>> 0;
  return h.toString(36);
}

export const urlFor = (token, items) => items.find((i) => tokenOf(i.url) === token)?.url ?? null;

const shape = (i) => [i.group, i.reasons.join(","), i.head, i.review].join("|");
const louder = (b, i) => b.heard !== undefined && (i.heard ?? "") > (b.heard ?? "");
const flipped = (b, i) => b.draft !== undefined && b.draft !== i.draft;

export function stamped(before, items, now, own = null) {
  if (!before) return items;
  const was = new Map(before.map((i) => [i.url, i]));
  return items.map((i) => {
    const b = was.get(i.url);
    if (!b) return { ...i, changed: { at: now, was: null, pushed: false } };
    if (i.url === own || (shape(b) === shape(i) && !louder(b, i) && !flipped(b, i))) return { ...i, changed: b.changed };
    return { ...i, changed: { at: now, was: b.reasons, pushed: b.head !== i.head, ...(louder(b, i) && { heard: true }), ...(flipped(b, i) && { draft: true }) } };
  });
}

export const changedSince = (item, since) => (item.changed?.at ?? 0) > (since ?? 0);

export function whatChanged(item, labelOf = (r) => r) {
  const c = item.changed;
  if (!c) return "";
  if (!c.was) return "New since you last looked";
  const parts = [];
  if (c.pushed) parts.push("new commits");
  if (c.heard) parts.push("new comments");
  if (c.draft) parts.push(item.draft ? "now a draft" : "no longer a draft");
  if (c.was.join() !== item.reasons.join()) parts.push(`was ${c.was.map(labelOf).join(", ")}`);
  return `Since you last looked: ${parts.join(" · ") || "review changed"}`;
}

export function nextChanged(items, current, since) {
  const from = items.findIndex((i) => i.url === current);
  const turn = [...items.slice(from + 1), ...items.slice(0, from + 1)];
  return turn.find((i) => changedSince(i, since))?.url ?? null;
}

export const pillSays = (needs, waiting, changed, problems = [], archived = 0) =>
  [`${needs} need me`, `${waiting} waiting`, changed > 0 && `${changed} changed since you last looked`, archived > 0 && `${archived} archived`, ...problems, "click to open"].filter(Boolean).join(" · ");

export const archivedNow = (item, archived) => item.url in (archived ?? {}) && (item.changed?.at ?? 0) <= archived[item.url];

export function apart(items, archived) {
  return { open: items.filter((i) => !archivedNow(i, archived)), archived: items.filter((i) => archivedNow(i, archived)) };
}

export function toggled(archived, items, url, now) {
  const kept = Object.fromEntries(apart(items, archived).archived.map((i) => [i.url, archived[i.url]]));
  if (url in kept) delete kept[url]; else kept[url] = now;
  return kept;
}

export function diffOf(item) {
  const since = item.reasons.includes("re-review") && Boolean(item.reviewed) && item.reviewed !== item.head;
  const source = since ? ["gh", "api", "-H", "Accept: application/vnd.github.diff", `repos/${item.repo}/compare/${item.reviewed}...${item.head}`] : ["gh", "pr", "diff", item.url];
  return { since, source };
}

const quoted = (s) => `'${String(s).replaceAll("'", "'\\''")}'`;

export function showing(source, viewer) {
  const script = [
    `f=$(mktemp) || exit 1`,
    `trap 'rm -f "$f"' EXIT`,
    `if ${source.map(quoted).join(" ")} > "$f" && "$@" < "$f"; then exit 0; fi`,
    `printf '\\nThe diff did not open: see the line above. The viewer is \`diff\` in config.js. Press enter to close. '`,
    "read -r _",
    "exit 1",
  ].join("; ");
  return ["sh", "-c", script, "sh", ...viewer];
}

// paths: pull request url -> its worktree's top folder.
export function itemAt(items, paths, path) {
  if (!path) return null;
  return items.find((i) => paths[i.url] && (path === paths[i.url] || path.startsWith(`${paths[i.url]}/`))) ?? null;
}
