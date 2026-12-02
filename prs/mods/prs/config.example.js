// Settings for the `prs` mod. Copy to `config.js` (git-ignored) and edit.
// Saving `config.js` reloads the mod.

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
  // Handing a PR off: this agent, in the PR's worktree.
  agent: ["claude"],
  // The agent's first message, by what the PR needs. `{url}` is the PR's URL.
  tasks: {
    review: "/review",
    comments: "/fixup address the unresolved review comments on {url}",
    ci: "/fixup CI fails on {url}: find the failing job and fix it",
  },
  // How often the status-row copy looks again (one look costs about 40 of 5000 GitHub points an hour).
  refreshMs: 300000,
};
