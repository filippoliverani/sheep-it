const day = (iso) => (iso ?? "").slice(0, 10);

// `comments` are `{ author, at, body }` with `body` already Markdown; `more` is true when the tracker holds more than were read.
export function commentsMd(comments, more, who) {
  const parts = [];
  if (comments.length) {
    const newest = [...comments].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    parts.push("---", `### Comments (${comments.length})${comments.length > 1 ? " · newest first" : ""}`, ...newest.map((c) => `**${c.author ?? "?"}** · ${day(c.at)}\n\n${c.body}`));
  }
  if (more) parts.push(`*Only ${comments.length} comments are shown: the rest are in ${who}.*`);
  return parts.join("\n\n");
}
