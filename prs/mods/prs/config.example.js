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
  // Handing a PR off: this agent, in the PR's worktree.
  agent: ["claude"],
  // The agent's first message, by what the PR needs. `{url}` is the PR's URL.
  tasks: {
    review: "/review",
    comments: "/fixup address the unresolved review comments on {url}",
    ci: "/fixup CI fails on {url}: find the failing job and fix it",
  },
  // Agent review (⇧R): a headless agent reviews the PR in its worktree and answers in review.schema.json.
  // Leave `review` out to use the bundled prompt and `claude -p`. Each part of `command` is one argument:
  // `{schema}` is the schema as JSON, `{url}` the PR's URL, `{out}` a file an agent that cannot print
  // structured output writes its JSON to. The prompt goes to the command on stdin; it also knows `{head}`
  // and `{diff}`, the diff saved at `{head}` when the run started (a fresh `gh pr diff` may be newer).
  // `resume` (t in the review) opens the agent's session again; `{session}` is its id.
  review: {
    prompt: "Review {url} and answer in the schema you are given.",
    command: ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}"],
    resume: ["claude", "--resume", "{session}"],
  },
  // Address review (⇧F, on your own PR): a headless triage checks each comment others left and drafts a reply
  // and a fix plan; you decide, then one headless fix run commits the fixes without pushing, and Submit pushes and posts.
  // Leave `address` out to use the bundled prompts. The triage prompt knows `{url} {head} {diff} {comments} {out}`,
  // the fix prompt `{url} {head} {plans} {out}`; the commands know `{schema} {url} {out}`, as for `review`.
  // The triage gets only Read, Grep and Glob, since the comments it reads come from anyone who can comment.
  // The fix run edits, runs your tests and commits: your Claude settings must allow `git` and your test command,
  // since a headless run is denied anything that would ask. `resume` (t) opens a run's session; `{session}` is its id.
  address: {
    triage: {
      prompt: "Check each comment in {comments} against the code and answer in the schema you are given.",
      command: ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}", "--tools", "Read,Grep,Glob", "--allowedTools", "Read,Grep,Glob"],
    },
    fix: {
      prompt: "Apply each plan in {plans} test-first, fold the fixes into their commits, never push, and answer in the schema you are given.",
      command: ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}"],
    },
    resume: ["claude", "--resume", "{session}"],
  },
  // ⏎ on a finding opens its file in this editor, in the PR's worktree. `{path}` is absolute.
  // Leave it out (null) and ⏎ says how to set it.
  editor: ["zed", "{path}:{line}"],
  // How often the status-row copy looks again (one look costs about 40 of 5000 GitHub points an hour).
  refreshMs: 300000,
};
