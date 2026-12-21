const day = (iso) => (iso ?? "").slice(0, 10);

export function when(iso, now = Date.now()) {
  if (!iso) return "";
  const h = (now - Date.parse(iso)) / 3600000;
  if (h < 1) return "just now";
  if (h < 24) return `${Math.floor(h)}h ago`;
  if (h < 24 * 7) return `${Math.floor(h / 24)}d ago`;
  if (h < 24 * 7 * 8) return `${Math.floor(h / 24 / 7)}w ago`;
  return `on ${day(iso)}`;
}

function commentsOf(comments, { total, more = total > comments.length } = {}, who) {
  const seen = {};
  const newest = [...comments].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).map((c) => {
    const key = `${c.at}-${c.author ?? "?"}`;
    seen[key] = (seen[key] ?? 0) + 1;
    return { ...c, id: seen[key] > 1 ? `${key}#${seen[key]}` : key };
  });
  const n = comments.length;
  const heading = !n ? "" : total > n ? `Comments · newest ${n} of ${total}` : `Comments (${n})${n > 1 ? " · newest first" : ""}`;
  return { heading, comments: newest, note: more ? `Only ${n} comments are shown: the rest are in ${who}.` : "" };
}

export function commentsMd(comments, cut, who) {
  const c = commentsOf(comments, cut, who);
  const parts = [];
  if (c.heading) parts.push("---", `### ${c.heading}`, ...c.comments.map((x) => `**${x.author ?? "?"}** · ${day(x.at)}\n\n${x.body}`));
  if (c.note) parts.push(`*${c.note}*`);
  return parts.join("\n\n");
}

export const ticketMd = ({ description, comments = [], total, more, who }) =>
  [description || "*No description.*", commentsMd(comments, { total, more }, who)].filter(Boolean).join("\n\n");

export function ticketView(parts) {
  const { comments = [], total, more, who } = parts;
  return { description: parts.description ?? "", ...commentsOf(comments, { total, more }, who), md: ticketMd(parts) };
}

// A tracker with no `parts` gives one Markdown text (`detail`): it is the whole description, comments included.
export const detailView = (md = "") => ({ description: md, md });
