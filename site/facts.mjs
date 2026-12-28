// Every string here must appear in README.md as written: `npm run build` fails, naming it, when one
// does not. Change README.md and this file together. No other kind of value goes in this file.

export const packages = {
  work: "Add the mod at https://github.com/filippoliverani/sheep-it/tree/main/work",
  prs: "Add the mod at https://github.com/filippoliverani/sheep-it/tree/main/prs",
  worktrees: "Add the mod at https://github.com/filippoliverani/sheep-it/tree/main/worktrees",
  limits: "Add the mod at https://github.com/filippoliverani/sheep-it/tree/main/limits",
};

export const plugins = {
  work: "herdr plugin install filippoliverani/sheep-it/plugins/work",
  prs: "herdr plugin install filippoliverani/sheep-it/plugins/prs",
  worktrees: "herdr plugin install filippoliverani/sheep-it/plugins/worktrees",
  limits: "herdr plugin install filippoliverani/sheep-it/plugins/limits",
};

// Each item is README fragments the page joins with ": ".
export const requirements = [
  ["Herdr desktop app (built on 0.1.21, earlier versions are untested), and Herdr 0.9.5 or later for the plugins"],
  ["`git`, [`gh`](https://cli.github.com) (logged in) and `wt` (worktrunk)"],
  ["For Jira tickets, `acli` (the Atlassian CLI, logged in). Linear tickets need a personal API key and no program. GitHub issues need nothing more than `gh`"],
  ["For the plugins: `node` 22.15 or later, and `fzf` 0.59 or later for `work` and `prs`"],
  ["An agent CLI signed in", "Claude Code by default, or Codex, opencode, GitHub Copilot, Antigravity or Grok"],
  ["`work` and `prs` each need a `config.js` in the mod's folder, because it names your issue tracker, repos and local paths"],
];
