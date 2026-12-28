// Settings for the `work` mod. Copy to `config.js` (git-ignored) and edit.
// Saving `config.js` reloads the mod.

import { exec } from "herdr";
import { jira } from "./jira.js";
import { linear } from "./linear.js";
// import { github } from "./github.js"; // with the `github()` tracker below

// A secret, printed by a command, so no key is kept in this file.
const secret = (cmd, ...args) => async () => (await exec(cmd, args)).stdout.trim();

export default {
  // Where tickets come from. The list shows the Jira projects, Linear teams and
  // GitHub repos where you have open assigned tickets, under their own names,
  // with their own statuses: nothing about a project is written here. Leave `trackers`
  // empty to list pull requests and worktrees only, with no program called for
  // tickets. Another tracker is an object with the members listed under
  // "Watch out" in RECIPE.md. A tracker's own `startTask` replaces the shared one below.
  trackers: [
    // `jira` needs `acli`, logged in. Epics are left out of the list: they are
    // never worked on directly.
    jira({
      jql: "assignee = currentUser() AND statusCategory != Done AND issuetype != Epic ORDER BY updated DESC",
      url: "https://example.atlassian.net",
    }),
    // `linear` needs a personal API key. To keep it out of the environment, read it from
    // the system's store instead:
    //   macOS: `secret("security", "find-generic-password", "-s", "linear-api-key", "-w")`
    //   Linux: `secret("secret-tool", "lookup", "service", "linear-api-key")`
    linear({ workspace: "example", token: secret("printenv", "LINEAR_API_KEY"), startTask: "/start {key}" }),
    // `github` needs only `gh`, logged in. It lists the open issues assigned to you, under their repo. A pull request is
    // listed under the issue it closes ("Closes #12"), and a worktree under the issue its branch starts with the number
    // of (`12-fix-cart`, as GitHub's "Create a branch" names it). You can move an issue to Closed, and a closed one to Open.
    // `github` is for the mod only: the `work` plugin cuts the issues' numbers in its list. Another search:
    // `github({ search: "is:issue is:open assignee:@me label:bug" })`.
    // github(),
  ],
  // Local checkouts. A pull request or a GitHub issue of a repo not listed opens in the browser.
  // A ticket nobody started asks which one to start in when there are several.
  repos: ["/path/to/app", "/path/to/infra", "/path/to/playbook"],
  // Starting a ticket: this agent, in a new space on the repo, with this first message. Any agent CLI's argv works
  // (["codex"], ["opencode"]); `/start` is a Claude Code slash command: with another CLI, write the message as plain text.
  agent: ["claude"],
  startTask: "/start {key}",
  // How often an open copy looks again, while the window is visible.
  refreshMs: 120000,
};
