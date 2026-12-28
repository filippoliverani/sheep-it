# PR Inbox (Herdr plugin)

A popup listing the open GitHub pull requests that are yours or ask something of you, split into "Needs me" and "Waiting on others" and grouped by project. The selected pull request is shown on the right: why it is listed, its reviews and checks, its description, review threads, and the comments and review bodies, newest first (a bot's long one as one line). Hidden HTML comments (`<!-- -->`, such as a pull request template's) are not drawn in the description, the comments or the review threads. Everything else a person wrote is shown as written. A look in the background posts a toast when something new needs you, and puts `$pr`, `$pr_state`, `$ci` and `$review` on the sidebar row of each workspace that is on a listed pull request's worktree.

It is the terminal version of the `prs` mod in this repository and uses the mod's own files for loading, sorting, marking and writing, so both show the same list and send the same things. The agent runs of the mod (agent review, address review, QA run), its check log and its deployment link are not in the plugin. From the popup you can reply to a review thread, resolve it, quote-reply to a comment or review, approve and merge. Colleagues see every one of these. You can also hand a pull request to an agent on your machine. Resolve, approve and merge ask first and send only on `y`.

## Requirements

- Herdr 0.9.5 or later, on macOS or Linux
- node 22.15 or later
- fzf 0.59 or later
- `gh` (logged in), `git` and `wt` ([worktrunk](https://worktrunk.dev))
- `diffnav` with `delta`, or the viewer `diff` names
- For the alerts, toasts turned on in Herdr's `config.toml`. They are off by default:

  ```toml
  [ui.toast]
  delivery = "herdr"   # or "terminal", "system"
  ```

The plugin finds these programs on the PATH Herdr starts plugins with, and in `/opt/homebrew/bin` and `/usr/local/bin`, which it adds.

## Install

```sh
herdr plugin install filippoliverani/sheep-it/plugins/prs
```

The plugin imports files from elsewhere in the repository (`plugins/lib` and the `prs` mod), so it needs a whole checkout. `herdr plugin install` clones the whole repository. `herdr plugin link /path/to/sheep-it/plugins/prs` also works, from a clone.

## Configure

The settings are a `config.js` in the plugin's config dir, in the mod's format. Copy the example from the plugin's folder (`plugin_root` in `herdr plugin list --plugin sheep-it.prs --json`; the command needs `jq`), then edit it:

```sh
root=$(herdr plugin list --plugin sheep-it.prs --json | jq -r '.result.plugins[0].plugin_root')
cp "$root/config.example.js" "$(herdr plugin config-dir sheep-it.prs)/config.js"
```

`projects` lists the repos to look at, each with its local checkout or `null`, and how `M` merges in each project (`squash`, `merge` or `rebase`). `agent` is the command `a` starts; its program must be an agent `herdr agent start` knows, not a script of your own. The `/review` and `/fixup` messages in `tasks` are slash commands: write plain text if your agent has no such command.

If you also use the mod, link its `config.js` there instead, so the two read the same file:

```sh
ln -s /path/to/sheep-it/prs/mods/prs/config.js "$(herdr plugin config-dir sheep-it.prs)/config.js"
```

Until `config.js` exists, the popup says how to make one and nothing runs: no look, no `gh` call, no toast.

## Keys

Herdr binds plugin keys in its `config.toml`:

```toml
[[keys.command]]
key = "prefix+shift+p"
type = "plugin_action"
command = "sheep-it.prs.open"
description = "pull requests"

[[keys.command]]
key = "prefix+alt+p"
type = "plugin_action"
command = "sheep-it.prs.here"
description = "pull requests: this workspace's"
```

The `here` action opens the popup on the listed pull request whose worktree the focused workspace is in: the one whose `$pr` is on that workspace's sidebar row. With none, the popup opens as usual, and once it has looked the header says `No listed pull request is on this workspace`.

`prefix+shift+p` is also Herdr's default key to rename a pane: change one of the two.

## Sidebar tokens

Each workspace on a listed pull request's worktree gets these tokens. Show them with a `rows` setting in Herdr's `config.toml`, as in the example under the table:

| Token | Values |
|---|---|
| `$pr` | `#123` |
| `$pr_state` | `open`, `draft` |
| `$ci` | `ci-fail`, `ci-running`, `ci-pass` |
| `$review` | `approved`, `changes`, `needs-review` |

```toml
[ui.sidebar.spaces]
rows = [
  ["state_icon", "workspace"],
  ["branch", "git_status"],
  [
    "$pr",
    { token = "$pr_state", rules = [{ equals = "open", hide = true }, { equals = "draft", dim = true }] },
    { token = "$ci", rules = [{ equals = "ci-fail", fg = "#f38ba8", bold = true }, { equals = "ci-running", fg = "#f9e2af" }, { equals = "ci-pass", fg = "#a6e3a1" }] },
    { token = "$review", rules = [{ equals = "approved", fg = "#a6e3a1" }, { equals = "changes", fg = "#f38ba8" }, { equals = "needs-review", dim = true }] },
  ],
]
```

## Keys in the popup

| Key | Does |
|---|---|
| `j` `k` `↑` `↓` | move |
| `⏎` | go to the pull request's worktree, making it with `wt switch pr:N` when there is none; a repo with no local checkout in `config.js` opens the browser |
| `l` `→` | list the pull request's review threads and comments, each one's card or whole text on the right |
| `a` | hand the pull request to the agent in `config.js` (`agent`, else the one `cli` names), in the workspace open on its worktree (a new tab there) or else a new workspace, with the task in `tasks` for what it needs: a review, comments to address, or failing CI |
| `A` | approve someone else's pull request, after `y` |
| `M` | merge your pull request when it is ready, with the project's `merge` method, after `y` |
| `o` | open the pull request in the browser |
| `d` | show the diff in the viewer `diff` names (default `diffnav`), inside the popup. On a pull request pushed after your review, it shows only what changed since that review, or the whole diff when your review has been asked for again. Quitting the viewer returns to the list. When `gh` or the viewer fails, the popup says so and waits for enter |
| `n` | go to the next pull request that changed since the popup was last closed |
| `x` | archive the pull request until something changes on it; on an archived one, list it again |
| `X` | show or hide the archived ones |
| `y` | copy the command a problem names (`pbcopy`, `wl-copy` or `xclip`) |
| `z` | expand the bot reviews and comments drawn as one line each in the selected pull request. They are shown as plain text, with HTML comments and tags dropped and each collapsible section's title kept as a line. `z` again collapses them |
| `r` | look again, and load every detail again |
| `/` | filter: type part of what a row shows; `esc` clears the filter and gives the keys back |
| `esc` | close |

In the comments list (the review threads, then the comments and review bodies, newest first):

| Key | Does |
|---|---|
| `j` `k` `↑` `↓` | move |
| `c` | on a thread, reply: write it in `$EDITOR` (else `vi`), save and quit to send; an empty reply, or an editor that exits with an error, sends nothing. The text stays on disk until GitHub takes it, so the next `c` on that thread opens it again |
| `c` | on a comment or review, quote reply: `$EDITOR` opens on a quote of its first paragraph and a blank line; save and quit posts it as a new comment on the pull request. Nothing written under the quote, or an editor that exits with an error, sends nothing. The text stays on disk until GitHub takes it, so the next `c` on that comment opens it again, not a fresh quote |
| `x` | resolve the thread, after `y` |
| `r` | look again, and load every detail again |
| `h` `←` `esc` | back to the list |

The header lists only the keys that act on the selected row. At a question, any key other than `y` sends nothing.

Archived pull requests are kept on this machine only.

## When it looks

The plugin has no process of its own. It looks when Herdr starts, on the `refresh` action, each time the popup opens, on `r`, after a write you send, and on Herdr events (a workspace focused, an agent's status changed, a worktree created, opened or removed), at most once every 5 minutes. While looks keep failing they are spaced further apart, up to 30 minutes; with no connection, or with GitHub not answering, they keep the usual pace. `r`, the action and the popup always look at once.

To look every 5 minutes even when nothing happens in Herdr, run the `refresh` action from a timer. With cron:

```crontab
*/5 * * * * /path/to/herdr plugin action invoke sheep-it.prs.refresh >/dev/null 2>&1
```

With launchd on macOS, save this as `~/Library/LaunchAgents/com.example.sheep-it-prs.plist` and run `launchctl load` on it:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.example.sheep-it-prs</string>
  <key>ProgramArguments</key>
  <array>
    <string>/path/to/herdr</string>
    <string>plugin</string><string>action</string><string>invoke</string><string>sheep-it.prs.refresh</string>
  </array>
  <key>StartInterval</key><integer>300</integer>
</dict>
</plist>
```

## Limits

- Alerts are posted for review requested, ready to merge and my CI failed, once each. The first look after install posts none. A toast cannot be clicked: the popup opens on the newest pull request you were alerted about and have not looked at yet.
- One more toast says when GitHub needs you (signed out, `gh` not installed, an unknown failure). Alerts are paused until a look works again.
- Herdr drops a toast when no client is attached. A dropped alert is posted again at the next look. Alerts from one look are posted about a second apart, because Herdr shows only the first of several toasts sent within a second.
- There is no count in a status row and no Dock badge. The counts are in the popup's header.
- The plugin reports tokens only for pull requests in the repos of `config.js` that have a local checkout. It never reports them for a pull request from a fork, whose branch name says nothing about the local branch.
- Each GitHub search stops at 30 results without saying so. One look costs about 45 of GitHub's 5000 GraphQL points an hour.
- The `here` action finds only listed pull requests: not a merged one, not one that asks nothing of you and is not yours, not one from a fork, and not one in a repo with no local checkout in `config.js`.
- Code is coloured for Ruby, JavaScript and TypeScript, Python, YAML, JSON, shell, HCL and SQL, one line at a time, as in the mod.
