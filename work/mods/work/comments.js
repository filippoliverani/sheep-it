const day = (iso) => (iso ?? "").slice(0, 10);

// `comments` are `{ author, at, body }` with `body` already Markdown; `total` is the tracker's count when it gives one, `more` is true when it holds more than were read.
export function commentsMd(comments, { total, more = total > comments.length } = {}, who) {
  const parts = [];
  if (comments.length) {
    const newest = [...comments].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const heading = total > comments.length ? `Comments · newest ${comments.length} of ${total}` : `Comments (${comments.length})${comments.length > 1 ? " · newest first" : ""}`;
    parts.push("---", `### ${heading}`, ...newest.map((c) => `**${c.author ?? "?"}** · ${day(c.at)}\n\n${c.body}`));
  }
  if (more) parts.push(`*Only ${comments.length} comments are shown: the rest are in ${who}.*`);
  return parts.join("\n\n");
}
