# Work Switcher (Herdr plugin)

A popup listing your open tickets, grouped by project, each with the pull requests and worktrees whose branch or title names it, then the pull requests and worktrees that name no ticket of yours. A row with a workspace open on it is marked `●`, a worktree with no workspace `○`; a ticket with rows under it leaves the mark to them. Where the list is 48 cells or wider, a ticket's status follows a mark for its stage: `–` for backlog and to do, a yellow `•` for started, a green `•` for done. The selected row is shown on the right: a ticket's facts, description and comments, or a pull request's repo, branch, review and CI. A look in the background puts `$ticket` on the sidebar row of each workspace whose worktree is on a ticket's branch.

It is the terminal version of the `work` mod in this repository and uses the mod's own files for loading and sorting, so both show the same list. Tickets come from Jira (through `acli`) and Linear. The mod's GitHub issues tracker is not supported here: the list cuts an issue's key before its number, and an issue can start in the checkout of another repo. Pull requests from GitHub (through `gh`), worktrees from `git` in the checkouts you list.

## Requirements

- Herdr 0.9.5 or later, on macOS or Linux
- node 22.15 or later
- fzf 0.59 or later
- `gh` (logged in), `git` and `wt` ([worktrunk](https://worktrunk.dev))
- `acli` (logged in) for Jira tickets, or a personal API key for Linear

The plugin finds these programs on the PATH Herdr starts plugins with, and in `/opt/homebrew/bin` and `/usr/local/bin`, which it adds.

## Install

```sh
herdr plugin install filippoliverani/sheep-it/plugins/work
```

The plugin imports files from elsewhere in the repository (`plugins/lib` and the `work` mod), so it needs a whole checkout. `herdr plugin install` clones the whole repository. `herdr plugin link /path/to/sheep-it/plugins/work` also works, from a clone.

## Configure

The settings are a `config.js` in the plugin's config dir, in the mod's format. Copy the example from the plugin's folder (`plugin_root` in `herdr plugin list --plugin sheep-it.work --json`; the command needs `jq`), then edit it:

```sh
root=$(herdr plugin list --plugin sheep-it.work --json | jq -r '.result.plugins[0].plugin_root')
cp "$root/config.example.js" "$(herdr plugin config-dir sheep-it.work)/config.js"
```

`trackers` is where tickets come from, and `repos` lists your local checkouts. `agent` is the command that starts a ticket; its program must be an agent `herdr agent start` knows, not a script of your own. The plugin ignores `refreshMs`. The `/start` messages are slash commands: write plain text if your agent has no such command.

If you also use the mod, link its `config.js` there instead, so the two read the same file:

```sh
ln -s /path/to/sheep-it/work/mods/work/config.js "$(herdr plugin config-dir sheep-it.work)/config.js"
```

Its `./jira.js` and `./linear.js` imports load from the mod's folder. Until `config.js` exists, the popup says how to make one and nothing runs: no look, no `gh`, `acli` or Linear call.

## Keys

Herdr binds plugin keys in its `config.toml`:

```toml
[[keys.command]]
key = "prefix+t"
type = "plugin_action"
command = "sheep-it.work.pick"
description = "work"

[[keys.command]]
key = "prefix+shift+t"
type = "plugin_action"
command = "sheep-it.work.panel"
description = "work side panel"

[[keys.command]]
key = "prefix+alt+t"
type = "plugin_action"
command = "sheep-it.work.here"
description = "work: this workspace's ticket"
```

`prefix+shift+t` is also Herdr's default key to rename a tab: change one of the two.

The `here` action opens the popup on the ticket of the focused workspace: a workspace named after the ticket's key, a worktree whose branch holds the key, or the worktree of a pull request that names it. With no ticket, it opens on that worktree's own row. When the kept scope hides the row, the popup shows all scopes. With nothing there, the header says `Nothing in Work Switcher for this workspace` until the popup closes.

## Sidebar token

A look reports `$ticket` (`ABC-1`) on each workspace whose worktree's branch names a ticket key, or whose branch has a pull request whose title does, and clears it on the others:

```toml
[ui.sidebar.spaces]
rows = [
  ["state_icon", "workspace"],
  ["branch", "git_status"],
  ["$ticket"],
]
```

## Keys in the popup

Typing filters the list, as in the mod: a ticket stays with its pull requests and worktrees when either matches. With a scope chosen, matches from elsewhere follow under `In other projects`.

| Key | Does |
|---|---|
| `↑` `↓`, `ctrl-j` `ctrl-k` | move |
| `⏎` | go to the row's workspace. With none, open one on its worktree; with no worktree, make one with `wt switch pr:N` first. A pull request of a repo not in `config.js` opens in the browser. A ticket nobody started starts the agent (as `ctrl-n`), or opens its tracker page when `config.js` lists no checkout |
| `ctrl-n` | start the selected ticket: the agent in `config.js`, in a new workspace on a checkout, with the tracker's `startTask` (else the shared one). With several checkouts a second list asks which, on the one last used for that project; `esc` there starts nothing |
| `ctrl-t` | move the selected ticket: a second list shows its project's other statuses, then `Move ABC-1 to Done? y/N`. Only `y` moves it |
| `ctrl-g` | open the selected pull request in the PR Inbox plugin (`sheep-it.prs`); shown only when that plugin is installed and enabled |
| `ctrl-o` | open the ticket or pull request in the browser |
| `ctrl-f` / `alt-f` | the next / previous scope: All, each project, Other. The choice is kept |
| `alt-↓` / `alt-↑` | the first row of the next / previous group |
| `ctrl-r` | look again, and read every project's name and statuses and every ticket again |
| `esc` | close |

The header lists only the keys that act on the selected row.

## Side panel

The `panel` action opens the same list in a split pane, without the right column. After it acts on a row it lists again; `esc` closes it.

## When it looks

The plugin has no process of its own. It looks when Herdr starts, on the `refresh` action, when the popup opens on rows older than 30 seconds, on `ctrl-r`, after it moves a ticket or makes a worktree, and on Herdr events (a workspace focused, an agent's status changed, a worktree created, opened or removed), at most once every 2 minutes. The look reads a project's name and statuses when it first sees the project, once a day after that, and on `ctrl-r`. A source that fails keeps its last rows, and the header says what failed and what to do.

To look on a timer as well, run `herdr plugin action invoke sheep-it.work.refresh` from cron or launchd, as the PR Inbox plugin's README shows.

## Limits

- Moving a ticket writes to the tracker, and starting one runs a real agent in a new workspace.
- Starting a ticket always makes a new workspace, named after the ticket. A workspace whose name starts with a ticket's key marks that ticket `●`, unless it has pull requests or worktrees under it.
- The look reports `$ticket` only for workspaces on a linked worktree of a checkout in `config.js`, never for the main checkout.
- A popup cannot open another popup, so `ctrl-g` closes this one, and the `handoff` action opens PR Inbox a moment later.
- The pull requests listed are your own open ones, and under a ticket the open ones by others that name it, as in the mod. A look reads 50 tickets per tracker, 50 of your pull requests and the 100 most recently updated by others.
- The `here` action looks for the workspace's row when the popup opens and once more after the look the popup starts, not after later looks. The side panel ignores it.
