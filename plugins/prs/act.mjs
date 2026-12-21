import { DEMO } from "../../prs/mods/prs/data.js";
import { quoteReplyOf, answered } from "../../prs/mods/prs/details.js";

export const canApprove = (item) => Boolean(item) && !item.mine;

export const canMerge = (item, method) => Boolean(item) && item.mine && item.reasons.includes("ready") && Boolean(method);

export function handoffOf(item) {
  const has = (...reasons) => reasons.some((r) => item.reasons.includes(r));
  if (!item.mine) return has("review-requested", "re-review") ? ["review", "review"] : null;
  if (has("ci-failed")) return ["ci", "fix CI"];
  if (has("changes-requested", "unanswered-comments")) return ["comments", "address comments"];
  return null;
}

const where = (thread) => `${thread.path}${thread.line ? `:${thread.line}` : ""}`;

export function confirmText(kind, item, thread = null, method = null) {
  const pr = `#${item.number} ${item.repo}`;
  if (kind === "approve") return `Approve ${pr}? y/N`;
  if (kind === "merge") return `Merge ${pr} with ${method}? y/N`;
  if (kind === "resolve") return `Resolve the thread on ${where(thread)} of ${pr}? y/N`;
  throw new Error(`nothing to confirm for ${kind}`);
}

const isDemo = (item) => DEMO.items.some((d) => d.url === item.url);

function refusal(kind, item, thread, method, entry) {
  if (!item) return "That pull request is not listed any more";
  if (isDemo(item)) return "Demo rows send nothing to GitHub";
  if (kind === "reply" && !thread?.canReply) return "You cannot reply to this thread";
  if (kind === "comment" && !entry) return "That comment is not listed any more";
  if (kind === "resolve" && (!thread?.canResolve || thread.resolved)) return "This thread cannot be resolved";
  if (kind === "approve" && !canApprove(item)) return "You cannot approve your own pull request";
  if (kind === "merge" && !canMerge(item, method)) return `#${item.number} is not ready to merge${method ? "" : " (no merge method for its project in config.js)"}`;
  return null;
}

const AGAIN = "c opens your reply again";
const EDITOR_FAILED = { sent: false, note: `The editor exited with an error: nothing was sent  ·  ${AGAIN}` };

// A write that fails says the kept reply opens again.
async function keeping(write) {
  try {
    await write();
  } catch (e) {
    throw new Error(`${e?.message ?? e}\n${AGAIN}`);
  }
}

// A reply is kept on disk by `compose` until `posted` forgets it, so a failed editor or a refused send loses nothing.
// A quote reply posts a conversation comment on `subject`, the pull request's node id, and is kept under `key`.
export async function run(kind, { item, thread = null, method = null, entry = null, subject = null, key = null }, { writers, ask, compose, posted, look }) {
  const refused = refusal(kind, item, thread, method, entry);
  if (refused) return { sent: false, note: refused };
  if (kind === "reply") {
    const body = await compose(thread.id);
    if (body === null) return EDITOR_FAILED;
    if (!body.trim()) return { sent: false, note: "An empty reply is not sent" };
    await keeping(() => writers.reply(thread.id, body));
    await posted(thread.id);
  } else if (kind === "comment") {
    const body = await compose(key, quoteReplyOf(entry));
    if (body === null) return EDITOR_FAILED;
    if (!answered(body)) return { sent: false, note: `Nothing written under the quote: not sent  ·  ${AGAIN}` };
    await keeping(() => writers.comment(subject, body));
    await posted(key);
  } else {
    if ((await ask(confirmText(kind, item, thread, method))).toLowerCase() !== "y") return { sent: false, note: null };
    if (kind === "resolve") await writers.resolve(thread.id);
    else if (kind === "approve") await writers.approve(item.url);
    else if (kind === "merge") await writers.merge(item.url, method);
    else throw new Error(`unknown write ${kind}`);
  }
  await look(item.url);
  return { sent: true, note: null };
}
