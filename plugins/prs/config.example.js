// Settings for the `prs` plugin. Copy to `config.js` in the plugin's config dir
// (`herdr plugin config-dir sheep-it.prs`) and edit. The format is the mod's.

export default {
  // The repos looked at, by project. A repo's value is its local checkout, or
  // null: a PR of a repo without one opens in the browser instead.
  // `merge` is how a PR of that project is merged: "squash", "merge" or "rebase".
  projects: [
    { name: "Product", owner: "example-org", merge: "squash", repos: {
      app: "/path/to/app",
      infra: "/path/to/infra",
      docs: null } },
    { name: "Internal", owner: "example-team", merge: "merge", repos: { playbook: null } },
  ],
  // Handing a PR off: this agent, in the PR's worktree. The program must be an agent `herdr agent start` knows
  // (["codex"], ["opencode"]), not a script of your own.
  // The `/review` and `/fixup` tasks below are Claude Code slash commands: with another CLI, write them as plain text.
  agent: ["claude"],
  // The agent's first message, by what the PR needs. `{url}` is the PR's URL.
  tasks: {
    review: "/review",
    comments: "/fixup address the unresolved review comments on {url}",
    ci: "/fixup CI fails on {url}: find the failing job and fix it",
  },
  // d shows the pull request's diff in this viewer, inside the popup. The diff arrives on stdin (`gh pr diff`,
  // or only what was pushed since your review). `diffnav` needs `delta`. Others that work:
  // ["delta", "--paging=always"], ["hunk", "patch", "-"], ["tuicr", "--stdin"].
  diff: ["diffnav"],
  // While looks keep failing, they are spaced from this up to 30 minutes (one look costs about 45 of 5000 GitHub points an hour).
  refreshMs: 300000,
};
