export function adf(node, depth = 0) {
  if (!node) return "";
  const kids = (n, sep = "") => (n.content ?? []).map((c) => adf(c, depth)).join(sep);
  const item = (n, mark) => {
    const [first, ...rest] = (n.content ?? []).map((c) => (c.type === "bulletList" || c.type === "orderedList" || c.type === "taskList" ? adf(c, depth + 1) : adf(c, depth).trim()));
    return `${"  ".repeat(depth)}${mark} ${first ?? ""}${rest.length ? `\n${rest.join("\n")}` : ""}`;
  };
  switch (node.type) {
    case "doc": return kids(node, "\n\n").replace(/\n{3,}/g, "\n\n").trim();
    case "paragraph": return kids(node);
    case "heading": return `${"#".repeat(Math.min(6, (node.attrs?.level ?? 2) + 1))} ${kids(node)}`;
    case "text": {
      let s = node.text ?? "";
      for (const m of node.marks ?? []) {
        if (m.type === "code") s = `\`${s}\``;
        else if (m.type === "strong") s = `**${s}**`;
        else if (m.type === "em") s = `*${s}*`;
        else if (m.type === "strike") s = `~~${s}~~`;
        else if (m.type === "link") s = `[${s}](${m.attrs?.href ?? ""})`;
      }
      return s;
    }
    case "hardBreak": return "  \n";
    case "bulletList": return (node.content ?? []).map((c) => item(c, "-")).join("\n");
    case "orderedList": return (node.content ?? []).map((c) => item(c, "1.")).join("\n");
    case "taskList": return (node.content ?? []).map((c) => item(c, c.attrs?.state === "DONE" ? "- [x]" : "- [ ]")).join("\n");
    case "listItem": case "taskItem": return kids(node);
    case "codeBlock": return `\`\`\`${node.attrs?.language ?? ""}\n${(node.content ?? []).map((c) => c.text ?? "").join("")}\n\`\`\``;
    case "blockquote": return kids(node, "\n\n").split("\n").map((l) => `> ${l}`).join("\n");
    case "panel": return kids(node, "\n\n").split("\n").map((l) => `> ${l}`).join("\n");
    case "rule": return "---";
    case "mention": return `**${node.attrs?.text ?? "@someone"}**`;
    case "emoji": return node.attrs?.text ?? node.attrs?.shortName ?? "";
    case "inlineCard": case "blockCard": return node.attrs?.url ? `<${node.attrs.url}>` : "";
    case "mediaSingle": case "mediaGroup": case "media": return "*(attachment)*";
    case "table": return (node.content ?? []).map((row, i) => {
      const cells = (row.content ?? []).map((c) => kids(c, " ").replace(/\n/g, " ").replace(/\|/g, "\\|"));
      return `| ${cells.join(" | ")} |${i === 0 ? `\n|${cells.map(() => " --- ").join("|")}|` : ""}`;
    }).join("\n");
    default: return kids(node, node.content?.some((c) => c.type === "paragraph") ? "\n\n" : "");
  }
}
