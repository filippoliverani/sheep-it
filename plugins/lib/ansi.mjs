const COLOURS = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white"];
const ESCAPE = /\x1b\[[0-9;]*m/y;
const WIDE = /[\u{1100}-\u{115f}\u{2e80}-\u{303e}\u{3041}-\u{33ff}\u{3400}-\u{4dbf}\u{4e00}-\u{9fff}\u{a000}-\u{a4cf}\u{ac00}-\u{d7a3}\u{f900}-\u{faff}\u{fe30}-\u{fe4f}\u{ff00}-\u{ff60}\u{ffe0}-\u{ffe6}\u{20000}-\u{3fffd}]|\p{Emoji_Presentation}/u;
const ZERO = /\p{Mn}|\p{Me}|[\u{200d}\u{fe00}-\u{fe0f}]/u;

export const dim = (text) => `\x1b[2m${text}\x1b[22m`;
export const bold = (text) => `\x1b[1m${text}\x1b[22m`;

export function fg(name) {
  const bright = name.startsWith("bright-");
  const index = COLOURS.indexOf(bright ? name.slice(7) : name);
  if (index < 0) throw new Error(`no terminal colour ${name}`);
  const code = (bright ? 90 : 30) + index;
  // no-color.org: a NO_COLOR that is set and not empty takes the colour only; bold and dim stay.
  return (text) => (process.env.NO_COLOR ? text : `\x1b[${code}m${text}\x1b[39m`);
}

function cellsOf(char) {
  if (ZERO.test(char)) return 0;
  return WIDE.test(char) ? 2 : 1;
}

function pieces(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    ESCAPE.lastIndex = i;
    const escape = ESCAPE.exec(text);
    if (escape) {
      out.push({ text: escape[0], cells: 0 });
      i += escape[0].length;
      continue;
    }
    const char = String.fromCodePoint(text.codePointAt(i));
    out.push({ text: char, cells: cellsOf(char) });
    i += char.length;
  }
  return out;
}

export function width(text) {
  return pieces(text).reduce((sum, p) => sum + p.cells, 0);
}

export function cut(text, cells) {
  if (width(text) <= cells) return text;
  let out = "";
  let used = 0;
  let coloured = false;
  for (const p of pieces(text)) {
    if (p.cells === 0) {
      out += p.text;
      coloured ||= p.text.startsWith("\x1b");
      continue;
    }
    if (used + p.cells > cells - 1) break;
    out += p.text;
    used += p.cells;
  }
  return `${out}…${coloured ? "\x1b[0m" : ""}`;
}

export function pad(text, cells) {
  const shown = cut(text, cells);
  return shown + " ".repeat(Math.max(0, cells - width(shown)));
}

// A list row: its label, then a tail ending on the right edge. `tails` runs from the fullest to the barest. The first
// that leaves the label `keep` cells is drawn; when none does, the barest takes the label's cells, and is cut last.
export function line(left, tails, cells, keep = 10) {
  const tail = tails.find((t) => cells - 1 - width(t) >= keep) ?? cut(tails.at(-1), Math.max(1, cells - 2));
  return `${pad(left, Math.max(1, cells - 1 - width(tail)))} ${tail}`;
}
