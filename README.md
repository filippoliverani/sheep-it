# sheep-it

<img src="logo.png" alt="A sheep waving a flag that says Sheep it!" width="220">

[sheep-it.filippoliverani.com](https://sheep-it.filippoliverani.com)

Sheep-it takes you from a ticket to a merged pull request without leaving [Herdr](https://herdr.dev), the desktop app for terminals and coding agents. It is four packages of mods: your Jira, Linear or GitHub tickets, your GitHub pull requests with their review threads, a sidebar of worktrees, and how much is left of your agents' plan limits. You can start an agent from any ticket, and from a pull request that needs work.

The same tools also run as plugins for Herdr the terminal multiplexer.

## What's inside

| Package | Opens with | What it does |
|---|---|---|
| [Work Switcher](work/RECIPE.md), `work/` | `⌘K` | Lists your tickets with their pull requests, worktrees and spaces. Enter goes to a row's space, or opens one. On a ticket nobody started, it opens a space on the repo with an agent working on the ticket. |
| [PR Inbox](prs/RECIPE.md), `prs/` | `⇧⌘G` | Splits open pull requests into "Needs me" and "Waiting on others". Read review threads and a failed check's log, then reply, quote reply, resolve, approve, merge or archive. Agents can review a pull request, answer your reviewers or walk the QA steps ([how](#agent-runs-in-prs)). A status-row copy keeps count and posts alerts. |
| [Worktree Sidebar](worktrees/RECIPE.md), `worktrees/` | the sidebar, `⌘⌥K`, `⌘⌥G`, `⌘⌥R` | Lists worktrees under their repo in the sidebar, with a menu and a New worktree dialog that makes them with [worktrunk](https://worktrunk.dev). `⌘⌥K` and `⌘⌥G` open the ticket and the pull request of the space you are in, in `work` and `prs`. `⌘⌥R` reviews its changes before there is a pull request, in [tuicr](https://tuicr.dev) or the tool you set, and sends your notes to its agent. |
| [Agent Limits](limits/RECIPE.md), `limits/` | `⌘U` | Shows the plan limits of Claude Code, and of the other agents you list: each limit's percentage, its reset time, where steady use would be by now and when it would run out at this rate, plus whether usage credits are on. A status-row copy shows each agent's limit nearest its cap. |

| `work` | `prs` | `worktrees` | `limits` |
|---|---|---|---|
| ![The work dialog: tickets with their pull requests and worktrees](work/screenshot.png) | ![The prs dialog: pull requests that need me, with review threads](prs/screenshot.png) | ![The worktree-support sidebar: worktrees under their repo](worktrees/screenshot.png) | ![The limits dialog: Claude's session and weekly limits, each bar with a tick at the even pace](limits/screenshot.png) |

Each package works alone. Installed together:

- the `worktrees` sidebar shows each space's ticket key from `work`, and a click on its pull request number opens that pull request in `work`;
- the sidebar's menu opens the ticket or the pull request of a worktree;
- the sidebar marks a worktree where a `prs` agent is reviewing, triaging, fixing or running QA, and a click on the mark opens that run in `prs`;
- `⌘G` on a pull request in `work` opens it in `prs`;
- `prs` asks before it starts an agent whose plan limit, read by `limits`, is near its cap or well ahead of steady use.

The plugins run the mods' own files in the terminal:

| Plugin | What it does |
|---|---|
| [`plugins/work`](plugins/work/README.md) | The `work` list in a popup: go to, start or move a Jira or Linear ticket. GitHub issues are supported in the mod only. Puts a `$ticket` token on workspaces in the sidebar. |
| [`plugins/prs`](plugins/prs/README.md) | The `prs` list in a popup, without the agent runs. Alerts come as Herdr toasts, and the sidebar gets `$pr`, `$pr_state`, `$ci` and `$review` tokens. |
| [`plugins/worktrees`](plugins/worktrees/README.md) | A New worktree popup that makes or reuses a worktrunk worktree and opens its workspace. Herdr's own sidebar groups worktrees under their repo. |
| [`plugins/limits`](plugins/limits/README.md) | The `limits` rows in a popup, without the forecast of when a limit runs out. |

## Requirements

- Herdr desktop app (built on 0.1.21, earlier versions are untested), and Herdr 0.9.5 or later for the plugins
- `git`, [`gh`](https://cli.github.com) (logged in) and `wt` (worktrunk)
- `diffnav` (with `delta`) for `d` in `prs`, or any diff viewer set as `diff` in its `config.js`
- `tuicr` for `⌘⌥R` in `worktrees`, or any review tool set as `review` in `worktree-review`'s `config.js`
- For Jira tickets, `acli` (the Atlassian CLI, logged in). Linear tickets need a personal API key and no program. GitHub issues need nothing more than `gh`
- An agent CLI signed in, for starting tickets and for the agent runs in `prs`: Claude Code by default, or Codex, opencode, GitHub Copilot, Antigravity or Grok
- For the plugins: `node` 22.15 or later, and `fzf` 0.59 or later for `work` and `prs`

`limits` on its own needs only Claude Code, or the CLIs of the agents you list (`gh` for Copilot).

Built and used on macOS. The Linux paths (`xdg-open`, the `Ctrl` key labels) are untested, and the `keys.json` files bind macOS `cmd` keys: pick other keys when merging them elsewhere.

## Install

Ask your agent in Herdr to add a package, with the package's folder on GitHub:

```
Add the mod at https://github.com/filippoliverani/sheep-it/tree/main/work
Add the mod at https://github.com/filippoliverani/sheep-it/tree/main/prs
Add the mod at https://github.com/filippoliverani/sheep-it/tree/main/worktrees
Add the mod at https://github.com/filippoliverani/sheep-it/tree/main/limits
```

This is how Herdr adds a shared mod. The agent reads the recipe, copies the package's mods into `~/.config/herdr-app/mods/`, merges its `keys.json` into yours and checks each mod. A name you already use is renamed, never overwritten.

Install a plugin with the `herdr` command. It clones the whole repository, which the plugins need: they import `plugins/lib` and the mods' files.

```sh
herdr plugin install filippoliverani/sheep-it/plugins/work
herdr plugin install filippoliverani/sheep-it/plugins/prs
herdr plugin install filippoliverani/sheep-it/plugins/worktrees
herdr plugin install filippoliverani/sheep-it/plugins/limits
```

Then bind its keys and, for `work` and `prs`, write its `config.js`. Each plugin's README shows how. `herdr plugin update` updates the installed plugins.

## Configure

`work` and `prs` each need a `config.js` in the mod's folder, because it names your issue tracker, repos and local paths. Until it exists, the dialog says so and runs nothing. Saving the file reloads the mod.

`~/.config/herdr-app/mods/work/config.js`:

```js
import { jira } from "./jira.js";

export default {
  trackers: [
    jira({
      jql: "assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC",
      url: "https://example.atlassian.net",
    }),
  ],
  repos: ["/path/to/app"],
};
```

`trackers` is where tickets come from, and `repos` lists your local checkouts. You don't list projects: the mod finds the Jira projects, Linear teams and GitHub repos of your open assigned tickets. With `trackers: []` it shows pull requests and worktrees only.

`~/.config/herdr-app/mods/prs/config.js`:

```js
export default {
  projects: [
    { name: "Product", owner: "example-org", merge: "squash", repos: {
      app: "/path/to/app",
      docs: null } },
  ],
};
```

`projects` lists the repos to look at, each with its local checkout or `null`. A pull request of a repo with no checkout opens in the browser, and gets no worktree and no agent. `merge` is how `⇧M` merges: `squash`, `merge` or `rebase`.

Now `⌘K` lists your tickets and `⇧⌘G` your pull requests.

The `config.example.js` in each mod's folder explains every setting, Linear and GitHub issues included. Copy the parts you need:

- Its `/start`, `/review` and `/fixup` messages are slash commands. Write plain text if your agent has no such command.
- Its `review`, `address` and `qa` blocks are commented out, so runs use the bundled prompts. Uncomment one to write your own.
- Another tracker is an object with the members listed under "Watch out" in [`work/RECIPE.md`](work/RECIPE.md#watch-out).

`limits` needs no `config.js`: without one it shows Claude alone. To show other agents, copy its `config.example.js` to `config.js` and list them in `agents`, by the names `cli` takes in `prs`. The first one opens first.

`worktree-review` needs none either: without one, `⌘⌥R` opens tuicr on the commits and uncommitted changes of the branch. To use another review tool, copy its `config.example.js` to `config.js` and set `review`: the command that opens the tool and, if it keeps notes, the command that prints them.

### Layout blocks

The dialogs open on their keys. These parts show only where your layout has a block for them, and each recipe gives the block:

- The `prs` status-row copy. It is the only copy that looks on a timer, so without it alerts wait until you open the dialog.
- The `limits` status-row copy. It looks every ten minutes (`refreshMs` in `config.js`) while the window is shown.
- The `work` side panel.
- `worktree-support` in place of Herdr's `spaces`, `worktree-tabs` in place of `tabs`, and optionally `worktree-chrome` in the sidebar's header. `⌘⌥K` and `⌘⌥G` need `worktree-tabs`.

## Agent runs in `prs`

Each run works in the pull request's worktree, in the background, so the repo needs a local checkout. A run goes on when you close the dialog or quit the app.

| Key | On | What happens |
|---|---|---|
| `⇧R` | any pull request | An agent reviews it. You keep, edit or drop each of its comments, then post one review. |
| `⇧F` | your own | An agent checks each comment your reviewers left, and drafts a reply and a fix plan. You pick what to fix, another agent fixes it test-first, and one Submit pushes the fixes and posts the replies. |
| `⇧Q` | any pull request | An agent walks the QA steps from the pull request or the ticket it links, or writes them from the diff. The steps you pick go into the review you post. |

They need no settings: they run Claude Code (`claude -p`) with the bundled prompts. `cli` picks another agent CLI: `codex`, `opencode`, `copilot`, `agy` or `grok`. Set `editor` to open a finding's file from the review.

A headless run is denied anything its CLI would ask you about. For the fix run, allow `git` and your test command. For a QA run, allow your test and browser commands, or those steps come back blocked.

## What it runs and what it writes

The mods run `git`, `gh`, `wt`, `acli`, your agent CLI, your editor, your diff viewer and your review tool on your machine, and open links in your browser. `work` calls Linear's API when you configure the Linear tracker.

`limits` reads Claude Code's sign-in token (from the macOS Keychain, else `~/.claude/.credentials.json`) and sends it to `api.anthropic.com` only. For the other agents you list, `limits` asks each one's CLI, which uses its own sign-in: `codex app-server` (OpenAI), `gh api /copilot_internal/user` (GitHub), `agy usage --json` (Google) and `grok usage --json`.

Replying, resolving, approving, merging, posting an agent review and moving a ticket write to GitHub and your issue tracker. All of them but a reply ask for a second key or click first.

Agent runs have your CLI's permissions, and they read text that others wrote:

- The agent review and the triage, the first step of `⇧F`, are read-only on every bundled CLI but Antigravity, which asks for a second key. Claude's can only read and search files.
- The fix run edits files, runs your tests and commits. Codex's runs outside its sandbox, so it can write anywhere you can.
- `⇧F`'s Submit force-pushes your branch, posts the replies and a comment, and asks for reviews, after a second key.
- A QA run executes the pull request's code (its tests, its scripts, its app), so every start asks for a second key. It writes nothing to GitHub.

## Develop

Each package folder has its mods under `mods/`, a `RECIPE.md` (the brief to build it from scratch; `prs` continues in `RECIPE-RUNS.md`), a `screenshot.png`, the `preview.png` the Herdr gallery shows, and a `keys.json`. To work on the mods, clone the repo and link each mod into the app's home, so that saving a file reloads it in the running app:

```sh
git clone https://github.com/filippoliverani/sheep-it.git
cd sheep-it

for mod in "$PWD"/*/mods/*/; do
  dest=~/.config/herdr-app/mods/"$(basename "$mod")"
  if [ -e "$dest" ]; then echo "skipped $dest: the name is taken"; else ln -s "${mod%/}" "$dest"; fi
done

herdr plugin link "$PWD/plugins/work"
herdr plugin link "$PWD/plugins/prs"
herdr plugin link "$PWD/plugins/worktrees"
herdr plugin link "$PWD/plugins/limits"
sh scripts/sync.sh   # copies Herdr's new-menu for worktree-new-menu to extend, run it again after a Herdr update
```

Then merge each package's `keys.json` into `~/.config/herdr-app/keys.json`.

After every change:

```sh
herdr-app check ~/.config/herdr-app/mods/<name>   # each mod you touched
node --test prs/mods/prs/*.test.js work/mods/work/*.test.js worktrees/mods/*/*.test.js limits/mods/limits/*.test.js plugins/lib/*.test.mjs plugins/*/*.test.mjs scripts/*.test.mjs site/*.test.mjs   # from the repo root
```

`sh scripts/check.sh` runs both for every mod, with the copied-file, syntax, lint and shell-script checks CI makes. It also fails when a name from your `config.js` is in a file git would commit, or when a `RECIPE.md` is over 64000 bytes, since Herdr's gallery leaves out a package whose recipe is over 64 KB. And it builds the promo site in `site/` (its check against this README, then Astro). To run it before every push: `ln -s ../../scripts/check.sh .git/hooks/pre-push` (with a global `core.hooksPath`, your global `pre-push` has to call the repo's). As a hook it checks the working tree, not the commits being pushed, so uncommitted changes count.

`AGENTS.md` has the conventions for working on these mods and plugins.

## License

Apache-2.0, see `LICENSE`. `worktree-support`, `worktree-tabs` and `worktree-chrome` are modified copies of mods shipped with [Herdr](https://github.com/herdrdev/herdr-app), also Apache-2.0. `NOTICE` lists what changed in each. `worktree-new-menu` extends Herdr's `new-menu` from a copy of your installed file that is not in this repository. This project is not affiliated with Herdr.
