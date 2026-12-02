// Runs fzf on rows of tab-separated fields, the first `hidden` of them ids the
// person does not see. The person's own FZF_DEFAULT_OPTS are left out: they
// would change the popup's height, borders and keys.
import { spawn } from "node:child_process";

const field = (value) => String(value ?? "").replace(/[\t\n\r]+/g, " ");

// The text fzf reads: one line per row, fields joined by tabs. A `reload(…)`
// command prints the same.
export const format = (rows) => rows.map((row) => row.map(field).join("\t")).join("\n");

export function pick(rows, { hidden = 1, expect = [], args = [] } = {}) {
  const env = { ...process.env, PATH: `${process.env.PATH ?? ""}:/opt/homebrew/bin:/usr/local/bin` };
  delete env.FZF_DEFAULT_OPTS;
  delete env.FZF_DEFAULT_OPTS_FILE;
  const options = ["--ansi", "--delimiter", "\t", "--with-nth", `${hidden + 1}..`, ...args];
  if (expect.length) options.push("--expect", expect.join(","));
  return new Promise((resolve, reject) => {
    const child = spawn("fzf", options, { env, stdio: ["pipe", "pipe", "inherit"] });
    let out = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.on("error", (e) => reject(new Error(`fzf: ${e.message}`)));
    child.on("close", (code) => {
      if (code === 1 || code === 130) return resolve(null);
      if (code !== 0) return reject(new Error(`fzf: exited ${code}`));
      const lines = out.replace(/\n$/, "").split("\n");
      const key = expect.length ? lines.shift() : "";
      resolve({ key, fields: (lines[0] ?? "").split("\t") });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(format(rows));
  });
}
