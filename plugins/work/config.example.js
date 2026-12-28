// Settings for the `work` plugin. Copy to `config.js` in the plugin's config dir
// (`herdr plugin config-dir sheep-it.work`) and edit. The format is the mod's:
// `./jira.js` and `./linear.js` load from the mod's folder.

import { exec } from "herdr";
import { jira } from "./jira.js";
import { linear } from "./linear.js";

// A secret, printed by a command, so no key is kept in this file.
const secret = (cmd, ...args) => async () => (await exec(cmd, args)).stdout.trim();

export default {
  // Where tickets come from. The list shows the Jira projects and Linear teams
  // where you have open assigned tickets, under their own names, with their
  // own statuses: nothing about a project is written here. Leave `trackers`
  // empty to list pull requests and worktrees only, with no program called for
  // tickets. Another tracker is an object with the members listed under
  // "Watch out" in work/RECIPE.md. A tracker's own `startTask` replaces the shared one below.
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
  ],
  // Local checkouts. A pull request of a repo not listed opens in the browser.
  // A ticket nobody started asks which one to start in when there are several.
  repos: ["/path/to/app", "/path/to/infra", "/path/to/playbook"],
  // Starting a ticket: this agent, in a new workspace on the repo, with this first message. The program must be
  // an agent `herdr agent start` knows (["codex"], ["opencode"]), not a script of your own.
  // `/start` is a Claude Code slash command: with another CLI, write the message as plain text.
  agent: ["claude"],
  startTask: "/start {key}",
  // Used by the mod only: the plugin looks on Herdr events, at most every 2 minutes.
  refreshMs: 120000,
};
