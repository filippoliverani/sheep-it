// A list's number column, in pixels at the list's text size: wide enough for the widest `#N` (about 0.55em for `#` and
// 0.6em a digit, measured on a capture), and never narrower than three digits, so a list of small numbers keeps its
// usual edge. The same file in prs and work: `cmp` them.
export const numberWidth = (numbers, size = 12.8) =>
  Math.max(32, Math.ceil(size * (0.55 + 0.6 * Math.max(0, ...numbers.map((n) => String(n).length)))));
