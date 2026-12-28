// What the review tab runs, and where its notes wait. Imports neither `herdr` nor `gpui-kit`, so its rules run under node.

const quoted = (s) => `'${String(s).replaceAll("'", "'\\''")}'`;
const line = (words) => words.map(quoted).join(" ");

// Each `{name}` of `values` becomes its value; any other brace stays.
export const filled = (words, values) =>
  words.map((w) => w.replace(/\{(\w+)\}/g, (all, name) => (Object.hasOwn(values, name) ? values[name] : all)));

// The branch of the worktree at `top`, and the main checkout's when it is another: `git worktree list --porcelain`
// lists the main checkout first.
export function placeIn(porcelain, top) {
  const blocks = porcelain.split("\n\n").map((block) => {
    const lines = block.split("\n");
    const after = (word) => lines.find((l) => l.startsWith(`${word} `))?.slice(word.length + 1) ?? null;
    return { path: after("worktree"), branch: after("branch")?.replace(/^refs\/heads\//, "") ?? null };
  });
  const branch = blocks.find((b) => b.path === top)?.branch ?? null;
  const main = blocks[0].branch;
  return { branch, main: main === branch ? null : main };
}

// The commit where the branch left the main checkout's branch, else the repo's default one: `origin/HEAD`, `main` or
// `master`. Null on the default branch itself, or when none of them is there. `git` runs git in the worktree.
export async function baseOf(git, { branch, main }) {
  const said = async (...args) => { const r = await git(...args); return r.code === 0 ? r.stdout.trim() : null; };
  const from = main ?? await defaultOf(said, branch);
  return from && await said("merge-base", from, "HEAD");
}

async function defaultOf(said, branch) {
  const remote = await said("symbolic-ref", "-q", "--short", "refs/remotes/origin/HEAD");
  for (const name of [remote, "main", "master"]) {
    // origin/HEAD can name a branch that was renamed or removed since.
    if (!name || await said("rev-parse", "-q", "--verify", `${name}^{commit}`) === null) continue;
    return name === branch || name === `origin/${branch}` ? null : name;
  }
  return null;
}

export function filesFor(home, top) {
  const at = `${home}/worktree-review/${encodeURIComponent(top)}`;
  return { notes: `${at}.md`, printed: `${at}.out` };
}

const say = (text) => `printf '\\n%s ' ${quoted(text)}; read -r _`;

// The argv of the review tab: the tool, then the notes command. Notes with text replace those waiting in `files.notes`
// and `open` shows them; an empty answer leaves the waiting ones alone. `close` ends the tab's own terminal, which
// takes the tab with it; null leaves the tab on a shell.
export function launchOf({ review, base, files, open, close }) {
  const values = { base: base ?? "HEAD", printed: files.printed };
  const captured = Boolean(review.notes?.some((w) => w.includes("{printed}")));
  const end = close ? `if [ -n "\${HC_TERMINAL_ID:-}" ]; then ${line(close)} "$HC_TERMINAL_ID"; fi` : ":";
  const tidy = captured ? `rm -f ${quoted(files.printed)}` : ":";
  const notes = quoted(files.notes);
  const fresh = quoted(`${files.notes}.new`);
  const script = [
    review.notes ? `mkdir -p ${quoted(files.notes.slice(0, files.notes.lastIndexOf("/")))}` : ":",
    `${line(filled(review.command, values))}${captured ? ` > ${quoted(files.printed)}` : ""}`,
    "code=$?",
    `if [ "$code" -ne 0 ]; then ${tidy}; ${say("The review tool ended with exit CODE: the reason is above. To use another tool, set review.command in worktree-review's config.js. Press enter to close.").replace("CODE", `'"$code"'`)}; ${end}; exit 1; fi`,
    ...(review.notes ? [
      `${line(filled(review.notes, values))} > ${fresh}`,
      `if grep -q '[^[:space:]]' ${fresh}; then mv -f ${fresh} ${notes}; ${line(open)} > /dev/null || { ${say("Your notes are saved. Press ⌘⌥R to send them. Press enter to close.")}; }; else rm -f ${fresh}; fi`,
    ] : []),
    tidy,
    end,
  ];
  return ["sh", "-c", script.join("\n")];
}
