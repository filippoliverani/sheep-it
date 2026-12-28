// Fails when a word from a git-ignored config.js (a client's org, repo, path, ticket prefix or site) appears in
// a file git would commit. It names the file and the config line, never the word: its output may land in a log.
// Usage: node scripts/leaks.mjs (run by scripts/check.sh). CI has no config.js, so it checks nothing there.
// A word the config.example.js files do not have counts as private. A public one (a language, a tool) goes on its
// own line in the clone's untracked .git/info/leaks-allow, which every worktree of the clone reads.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const CONFIGS = ["prs/mods/prs/config.js", "work/mods/work/config.js", "worktrees/mods/worktree-review/config.js"];

const tokensOf = (line) => (line.match(/[\w.~/@+-]+/g) ?? []).map((t) => t.replace(/^\/\//, "").replace(/[./-]+$/, ""));
const piecesOf = (token) => [token, ...token.split(/[^\w-]+/)];
const comment = (line) => /^\s*\/\//.test(line);

// A string literal or an object key, in the order they appear on the line; strings first, so a colon inside one is no key.
const PARTS = /"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`([^`]*)`|([\w-]+)\s*:/g;
// An upper-case code in prose, such as a ticket prefix; `LINEAR_API_KEY` is a name, not a code.
const CODES = /(?<![\w-])[A-Z][A-Z0-9]+(?![\w])/g;

// The names a config line holds: its keys, its strings with no space (an owner, a repo, a path, a site) and
// their pieces, and the upper-case codes in a string of prose (an agent prompt, a JQL query). The rest of prose
// is left out, as the common words it is made of would flood the check.
function namesOf(line) {
  return [...line.matchAll(PARTS)].flatMap(([, dq, sq, bq, key]) => {
    if (key !== undefined) return [key];
    const text = dq ?? sq ?? bq;
    return /\s/.test(text) ? text.match(CODES) ?? [] : tokensOf(text).flatMap(piecesOf);
  });
}

// Every word and piece of a source, to subtract the examples' words from a config's.
export function wordsOf(source) {
  return new Set(source.split("\n").filter((l) => !comment(l)).flatMap(tokensOf).flatMap(piecesOf));
}

// The names of a config that its examples do not have, each with the first line it is on.
export function termsOf(source, known) {
  const terms = new Map();
  source.split("\n").forEach((line, i) => {
    if (comment(line)) return;
    for (const term of namesOf(line)) {
      if (term.length < 3 || /^\d+$/.test(term) || known.has(term) || terms.has(term)) continue;
      terms.set(term, i + 1);
    }
  });
  return [...terms].map(([term, line]) => ({ term, line }));
}

const git = (...args) => spawnSync("git", args, { encoding: "utf8" });

// `file:count` for each file in the working tree (tracked or not ignored) and in the index that has the word.
function hitsOf(term) {
  const found = [];
  for (const [where, flag] of [["working tree", "--untracked"], ["staged", "--cached"]]) {
    const r = git("grep", flag, "-I", "-F", "-w", "-c", "-e", term);
    if (r.status > 1) throw new Error(`git grep failed: ${r.stderr.trim()}`);
    for (const hit of r.stdout.split("\n").filter(Boolean)) found.push(`${where} ${hit}`);
  }
  return found;
}

function main() {
  process.chdir(git("rev-parse", "--show-toplevel").stdout.trim());
  const configs = CONFIGS.filter((f) => existsSync(f));
  if (configs.length === 0) return console.log("leaks: no config.js, nothing to check");
  const examples = git("ls-files", "*config.example.js").stdout.split("\n").filter(Boolean);
  const allow = `${git("rev-parse", "--path-format=absolute", "--git-common-dir").stdout.trim()}/info/leaks-allow`;
  const allowed = existsSync(allow) ? readFileSync(allow, "utf8").split("\n").map((w) => w.trim()) : [];
  const known = new Set([...examples.flatMap((f) => [...wordsOf(readFileSync(f, "utf8"))]), ...allowed]);
  let leaked = false;
  for (const config of configs) {
    for (const { term, line } of termsOf(readFileSync(config, "utf8"), known)) {
      for (const hit of hitsOf(term)) {
        console.error(`leaks: ${hit} match(es) of the word on line ${line} of ${config}`);
        leaked = true;
      }
    }
  }
  if (leaked) {
    console.error(`leaks: take each word out of those files, or, when it is public, add it on its own line to ${allow}`);
    process.exitCode = 1;
  }
}

const real = (path) => { try { return realpathSync(path); } catch { return null; } };
if (process.argv[1] && real(process.argv[1]) === fileURLToPath(import.meta.url)) main();
