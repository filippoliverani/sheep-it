const words = (s) => new Set(s.split(" "));

const LANGS = {
  ruby: { line: ["#"], quotes: "\"'`", types: true, symbols: true,
    keywords: words("alias and begin break case class def defined? do else elsif end ensure for if in module next not or redo rescue retry return super then undef unless until when while yield require require_relative include extend private protected public raise attr_reader attr_writer attr_accessor"),
    literals: words("nil true false self") },
  js: { line: ["//"], block: true, quotes: "\"'`", types: true,
    keywords: words("async await break case catch class const continue default delete do else export extends finally for from function if import in instanceof let new of return static switch throw try typeof var void while yield interface type enum implements"),
    literals: words("null undefined true false this super") },
  python: { line: ["#"], quotes: "\"'", types: true,
    keywords: words("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield"),
    literals: words("None True False self") },
  yaml: { line: ["#"], quotes: "\"'", keys: true, keywords: words(""), literals: words("true false null yes no") },
  json: { line: [], quotes: "\"", keywords: words(""), literals: words("true false null") },
  shell: { line: ["#"], quotes: "\"'",
    keywords: words("case do done elif else esac exit export fi for function if in local return set then until while"), literals: words("true false") },
  hcl: { line: ["#", "//"], quotes: "\"",
    keywords: words("data for if in locals module output provider resource terraform variable"), literals: words("true false null") },
  sql: { line: ["--"], quotes: "'", fold: true,
    keywords: words("add alter and as asc by case create delete desc distinct drop else end from group having in index inner insert into is join left limit not on or order outer right select set table then union update values when where"),
    literals: words("null true false") },
};

const EXTENSIONS = {
  rb: "ruby", rake: "ruby", gemspec: "ruby", ru: "ruby",
  js: "js", jsx: "js", mjs: "js", cjs: "js", ts: "js", tsx: "js",
  py: "python", yml: "yaml", yaml: "yaml", json: "json",
  sh: "shell", bash: "shell", zsh: "shell",
  tf: "hcl", tfvars: "hcl", hcl: "hcl", tofu: "hcl", sql: "sql",
};
const NAMES = { Gemfile: "ruby", Rakefile: "ruby" };

const ALIASES = { javascript: "js", typescript: "js", node: "js", bash: "shell", zsh: "shell", console: "shell", terraform: "hcl", opentofu: "hcl", postgresql: "sql" };

export function langNamed(info) {
  const name = (info ?? "").trim().split(/\s+/)[0].toLowerCase();
  if (!name) return null;
  return LANGS[name] ? name : ALIASES[name] ?? EXTENSIONS[name] ?? null;
}

export function langOf(path) {
  const name = (path ?? "").split("/").pop();
  if (NAMES[name]) return NAMES[name];
  return name.includes(".") ? EXTENSIONS[name.split(".").pop().toLowerCase()] ?? null : null;
}

const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const SCANNERS = {};

function scanner(lang) {
  if (SCANNERS[lang]) return SCANNERS[lang];
  const l = LANGS[lang];
  const parts = [];
  if (l.block) parts.push("(?<comment>\\/\\*.*?(?:\\*\\/|$))");
  if (l.line.length) parts.push(`(?<line>(?:${l.line.map(escaped).join("|")}).*)`);
  parts.push(`(?<string>${[...l.quotes].map((q) => `${q}(?:\\\\.|[^${q}\\\\])*${q}?`).join("|")})`);
  if (l.symbols) parts.push("(?<symbol>(?<![:\\w]):[A-Za-z_]\\w*)");
  parts.push("(?<number>\\b\\d[\\d_]*(?:\\.\\d+)?\\b)", "(?<word>[A-Za-z_]\\w*[?!]?)");
  return (SCANNERS[lang] = new RegExp(parts.join("|"), "g"));
}

function kindOf(groups, l) {
  if (groups.comment !== undefined || groups.line !== undefined) return "comment";
  if (groups.string !== undefined) return "string";
  if (groups.symbol !== undefined) return "constant";
  if (groups.number !== undefined) return "number";
  const word = l.fold ? groups.word.toLowerCase() : groups.word;
  if (l.keywords.has(word)) return "keyword";
  if (l.literals.has(word) || (l.types && /^[A-Z]/.test(word))) return "constant";
  return null;
}

export function tokens(text, lang) {
  const l = LANGS[lang];
  if (!l) return [{ text, kind: null }];
  const out = [];
  const push = (part, kind) => {
    if (!part) return;
    const last = out[out.length - 1];
    if (last && last.kind === kind && kind === null) last.text += part;
    else out.push({ text: part, kind });
  };
  const key = l.keys ? /^(\s*(?:- )?)([\w./-]+)(?=:(?:\s|$))/.exec(text) : null;
  if (key) { push(key[1], null); push(key[2], "keyword"); }
  const from = key ? key[0].length : 0;
  let at = from;
  for (const m of text.slice(from).matchAll(scanner(lang))) {
    const start = from + m.index;
    push(text.slice(at, start), null);
    push(m[0], kindOf(m.groups, l));
    at = start + m[0].length;
  }
  push(text.slice(at), null);
  return out.length ? out : [{ text, kind: null }];
}

const untab = (text) => text.replace(/[^\t]*\t/g, (s) => s.slice(0, -1).padEnd(s.length - 1 - ((s.length - 1) % 4) + 4));

export function hunkRows(hunk, keep = 4) {
  let old = 0, next = 0;
  const rows = [];
  for (const line of (hunk ?? "").split("\n")) {
    const head = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (head) { old = Number(head[1]); next = Number(head[2]); continue; }
    const kind = line[0];
    const text = untab(line.slice(1));
    if (kind === "-") rows.push({ kind, old: old++, new: null, text });
    else if (kind === "+") rows.push({ kind, old: null, new: next++, text });
    else if (kind === " ") rows.push({ kind, old: old++, new: next++, text });
  }
  return rows.slice(-keep);
}

export function segments(markdown) {
  const out = [];
  let prose = [];
  let block = null;
  const flush = () => {
    if (prose.length && prose.some((l) => l.trim())) out.push({ kind: "text", text: prose.join("\n") });
    prose = [];
  };
  for (const line of (markdown ?? "").split("\n")) {
    if (block) {
      const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line);
      if (close && close[1][0] === block.mark[0] && close[1].length >= block.mark.length) {
        out.push({ kind: "code", info: block.info, lines: block.lines });
        block = null;
      } else block.lines.push(line.startsWith(block.indent) ? line.slice(block.indent.length) : line.trimStart());
      continue;
    }
    const open = /^( {0,3})(`{3,}|~{3,})([^`]*)$/.exec(line);
    if (open) {
      flush();
      block = { mark: open[2], indent: open[1], info: open[3].trim(), lines: [] };
    } else prose.push(line);
  }
  if (block) out.push({ kind: "code", info: block.info, lines: block.lines });
  flush();
  return out;
}
