// The popup's writes to GitHub: reply, resolve, approve, merge. Colleagues see
// every one, so resolve, approve and merge send nothing unless the person
// types y at the question, an empty reply is not sent, and demo rows send
// nothing. The writers, the question and the look after a write are passed
// in, so tests never call gh.
import { DEMO } from "../../prs/mods/prs/data.js";

export const canApprove = (item) => Boolean(item) && !item.mine;

export const canMerge = (item, method) => Boolean(item) && item.mine && item.reasons.includes("ready") && Boolean(method);

// What handing a pull request to the agent asks of it, as the mod decides:
// [the config.tasks key, the words in the key hint], or null.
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

function refusal(kind, item, thread, method) {
  if (!item) return "That pull request is not listed any more";
  if (isDemo(item)) return "Demo rows send nothing to GitHub";
  if (kind === "reply" && !thread?.canReply) return "You cannot reply to this thread";
  if (kind === "resolve" && (!thread?.canResolve || thread.resolved)) return "This thread cannot be resolved";
  if (kind === "approve" && !canApprove(item)) return "You cannot approve your own pull request";
  if (kind === "merge" && !canMerge(item, method)) return `#${item.number} is not ready to merge${method ? "" : " (no merge method for its project in config.js)"}`;
  return null;
}

// Returns { sent, note }: note says why nothing was sent, and is null when the
// person answered no. `compose()` asks for the reply's text, after the checks.
export async function run(kind, { item, thread = null, method = null }, { writers, ask, compose, look }) {
  const refused = refusal(kind, item, thread, method);
  if (refused) return { sent: false, note: refused };
  if (kind === "reply") {
    const body = await compose();
    if (!body.trim()) return { sent: false, note: "An empty reply is not sent" };
    await writers.reply(thread.id, body);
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
