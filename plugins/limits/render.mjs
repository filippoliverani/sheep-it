import { fg, dim, bold, pad, cut } from "../lib/ansi.mjs";

const COLOURS = { normal: fg("blue"), near: fg("yellow"), over: fg("red") };
const CELLS = 20;

function bar(row) {
  const filled = Math.floor(row.fill / (100 / CELLS));
  return COLOURS[row.level]("█".repeat(filled)) + dim("░".repeat(CELLS - filled));
}

function rowLines(row) {
  const tag = row.tag ? `  ${COLOURS[row.level](row.tag)}` : "";
  return [
    `${pad(row.name, 24)}${bar(row)} ${bold(row.percent.padStart(6))}${tag}`,
    ...(row.resets ? [dim(`  ${row.resets}`)] : []),
    ...(row.share ? [dim(`  ↳ ${row.share}`)] : []),
  ];
}

// `tabs`, with two or more agents listed: their `labels`, the `open` one's index, and `none`, the open agent's
// answer when it has no usage source (`noneOf` in the mod's sources.js), drawn instead of rows.
export function lines(view, cells, tabs = null) {
  const out = [];
  if (tabs?.labels.length > 1) out.push(tabs.labels.map((label, i) => (i === tabs.open ? bold(label) : dim(label))).join("   "), "");
  if (tabs?.none) {
    out.push(tabs.none.text, ...(tabs.none.fix ? [dim(`  ${tabs.none.fix}`)] : []));
    return out.map((line) => cut(line, cells));
  }
  if (view.problem) {
    const mark = view.problem.quiet ? fg("yellow")("!") : fg("red")("!");
    out.push(`${mark} ${view.problem.text}`, dim(`  ${view.problem.fix}`), "");
  }
  if (view.state === "loading") out.push(dim("Loading…"));
  if (view.state === "empty") out.push(dim("This account has no plan limits to show."));
  view.rows.forEach((row, i) => out.push(...(i ? [""] : []), ...rowLines(row)));
  if (view.credits) out.push("", dim(view.credits));
  if (view.updated) out.push(dim(view.updated));
  return out.map((line) => cut(line, cells));
}
