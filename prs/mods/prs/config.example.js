// Settings for the `prs` mod. Copy to `config.js` (git-ignored) and edit.
// Saving `config.js` reloads the mod.

export default {
  // The repos looked at, by project. A repo's value is its local checkout, or
  // null: a PR of a repo without one opens in the browser instead, with no worktree and no agent review.
  // `merge` is how a PR of that project is merged: "squash", "merge" or "rebase".
  projects: [
    { name: "Product", owner: "example-org", merge: "squash", repos: {
      app: "/path/to/app",
      infra: "/path/to/infra",
      docs: null } },
    { name: "Internal", owner: "example-team", merge: "merge", repos: { playbook: null } },
  ],
  // The agent CLI the hand-off and the headless runs below use: "claude" (Claude Code, the default), "codex",
  // "opencode", "copilot", "agy" (Antigravity) or "grok". Each is a preset of commands, resume and output format.
  // Every preset but "agy" makes the review and the triage read-only with that CLI's own flag. "agy" and a command of your
  // own have `readOnly: false`, unless you set it, and then each run asks for a second key first.
  cli: "claude",
  // Handing a PR off: this agent, in the PR's worktree. Leave it out to use the CLI `cli` names.
  // The `/review` and `/fixup` tasks are Claude Code slash commands: with another CLI, write them as plain text.
  // agent: ["claude"],
  // The agent's first message, by what the PR needs. `{url}` is the PR's URL.
  tasks: {
    review: "/review",
    comments: "/fixup address the unresolved review comments on {url}",
    ci: "/fixup CI fails on {url}: find the failing job and fix it",
  },
  // Agent review (⇧R): a headless agent reviews the PR in its worktree and answers in review.schema.json.
  // Leave `review` out to use the bundled prompt and the preset's command. Each part of `command` is one argument:
  // `{schema}` is the schema as JSON, `{schemaFile}` a file holding it, `{url}` the PR's URL, `{out}` a file an agent
  // that cannot print structured output writes its JSON to, `{prompt}` the prompt for a CLI that ignores stdin.
  // The prompt goes to the command on stdin; it also knows `{head}`, `{schemaFile}`, `{out}` and `{diff}`, the diff
  // saved at `{head}` when the run started (a fresh `gh pr diff` may be newer).
  // A command of your own overrides the preset for that run kind: `reads` names its output format (a preset's
  // name, or "text" for any other CLI, which then answers through `{out}`). Claude's review and triage can only read and
  // search files, so a prompt that calls a skill or runs commands needs a command of your own. `readOnly: true` says the command
  // that runs, yours or the preset's, is read-only. `resume` (t in the review) opens the agent's session again; `{session}` is its id.
  // review: {
  //   prompt: "Review {url} and answer in the schema you are given.",
  //   command: ["my-agent", "--print"],
  //   reads: "text",
  //   readOnly: false,
  //   resume: ["my-agent", "--resume", "{session}"],
  // },
  // Address review (⇧F, on your own PR): a headless triage checks each comment others left and drafts a reply
  // and a fix plan; you decide, then one headless fix run commits the fixes without pushing, and Submit pushes and posts.
  // Leave `address` out to use the bundled prompts. The triage prompt knows `{url} {head} {diff} {comments} {schemaFile} {out}`,
  // the fix prompt `{url} {head} {plans} {schemaFile} {out}`; the commands know the same placeholders as for `review`.
  // The triage runs read-only, since the comments it reads come from anyone who can comment.
  // The fix run edits, runs your tests and commits: the fix run's CLI must allow `git` and your test command
  // without asking, since a headless run is denied anything that would ask. Codex's sandbox keeps `.git`
  // read-only, so a Codex fix run runs without it (`-s danger-full-access`) and can write anywhere you can. `resume` (t) opens a run's session; `{session}` is its id.
  // address: {
  //   triage: { prompt: "Check each comment in {comments} against the code and answer in the schema you are given." },
  //   fix: { prompt: "Apply each plan in {plans} test-first, fold the fixes into their commits, never push, and answer in the schema you are given." },
  // },
  // QA run (⇧Q): a headless agent walks the pull request's QA steps in its worktree and answers in qa.schema.json,
  // one result per step: pass, fail or blocked, with evidence. It posts nothing; you add steps to the agent review's
  // body from its dialog. Leave `qa` out to use the bundled prompt, which takes the steps from the pull request's
  // description and its ticket, or writes them from the diff, and walks what it can in the worktree. Your own prompt
  // may call a skill or slash command your CLI has. The prompt knows `{url} {head} {diff} {schemaFile} {out}`; the command
  // knows the same placeholders as for `review`. A QA run executes the pull request's code and commands, so every
  // start asks a second ⇧Q; `readOnly: true` says the command that runs, yours or the preset's, is sandboxed and skips it.
  // A headless run is denied anything that would ask: the CLI must allow the shell and browser commands your steps
  // need, or those steps come back blocked. A QA run starts beside a review or a triage, but
  // never beside a fix run, whose commits could take in QA's build output; when the worktree's commit changed while
  // it ran, its result says so. `resume` (t) opens the run's session.
  // qa: {
  //   prompt: "Walk the QA steps of {url} in this checkout and answer in the schema you are given.",
  //   command: ["my-agent", "--print"],
  //   reads: "text",
  //   readOnly: false,
  //   resume: ["my-agent", "--resume", "{session}"],
  // },
  // ⏎ on a finding opens its file in this editor, in the PR's worktree. `{path}` is absolute.
  // Leave it out (null) and ⏎ says how to set it.
  editor: ["zed", "{path}:{line}"],
  // d shows the pull request's diff in this viewer, in a terminal tab. The diff arrives on stdin (`gh pr diff`,
  // or only what was pushed since your review). `diffnav` needs `delta`. Others that work:
  // ["delta", "--paging=always"], ["hunk", "patch", "-"], ["tuicr", "--stdin"].
  diff: ["diffnav"],
  // How often the status-row copy looks again (one look costs about 45 of 5000 GitHub points an hour).
  refreshMs: 300000,
};
