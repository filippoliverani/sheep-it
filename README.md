# sheep-it

<img src="logo.png" alt="A sheep waving a flag that says Sheep it!" width="220">

[sheep-it.filippoliverani.com](https://sheep-it.filippoliverani.com)

Sheep-it is a set of [Herdr](https://herdr.dev) mods to go from a ticket to a merged pull request without leaving the app. Tickets from Jira or Linear, GitHub pull requests with their review threads, and worktrees, each one key away from an agent working on it. Your agents' plan limits are one key away too, so you know how much is left before you start one.

## What's inside

Four packages in Herdr's sharing format. Each has its mods under `mods/`, a `RECIPE.md` (the brief to build it from scratch), a `preview.png` and, where it needs keys, a `keys.json`.

| Package | Mods | What it does |
|---|---|---|
| [`work/`](work/RECIPE.md) | `work` | Tickets from your issue tracker, pull requests, worktrees and spaces in one list. Starts a ticket in a new worktree with an agent. |
| [`prs/`](prs/RECIPE.md) | `prs` | Pull requests split into "Needs me" and "Waiting on others", with review threads, reply, quote reply to a comment or review, resolve, approve, merge and archive, and a failed check's log on `f`. `⇧R` has an agent review a pull request in the background, and you pick which of its comments to post. `⇧F` on your own pull request has an agent check your reviewers' comments, and another fix the ones you pick before one Submit pushes and replies. `⇧Q` has an agent walk a pull request's QA steps in its worktree, and the steps you pick go into the review you post. A status-row copy keeps count and posts alerts. |
| [`worktrees/`](worktrees/RECIPE.md) | `worktree-support`, `worktree-actions`, `worktree-new`, `worktree-tabs`, `worktree-new-menu`, `worktree-chrome` | Worktrees made by worktrunk as spaces: a sidebar that lists them under their repo, a menu, and a New worktree dialog. |
| [`limits/`](limits/RECIPE.md) | `limits` | Plan limits of Claude Code, and of the other agents you list, on one key: each limit with a bar, its percentage, its reset time and where steady use would be by now, plus whether usage credits are on, one tab per agent. A status-row copy shows each agent's limit nearest its cap all the time. |

| `work` | `prs` | `worktrees` | `limits` |
|---|---|---|---|
| ![The work dialog: tickets with their pull requests and worktrees](work/preview.png) | ![The prs dialog: pull requests that need me, with review threads](prs/preview.png) | ![The worktree-support sidebar: worktrees under their repo](worktrees/preview.png) | ![The limits dialog: Claude's session and weekly limits, each bar with a tick at the even pace](limits/preview.png) |

`plugins/` holds the same tools for Herdr the terminal multiplexer (not the desktop app), as plugins that run the mods' own files and use fzf for their lists:

| Plugin | What it does |
|---|---|
| [`plugins/work`](plugins/work/README.md) | The `work` list in a popup: go to, start or move a ticket, a `$ticket` token on each workspace in the sidebar, and an action that opens it on the focused workspace's ticket. |
| [`plugins/prs`](plugins/prs/README.md) | The `prs` list in a popup, with review threads, reply, quote reply to a comment or review, resolve, approve, merge and archive. Alerts come as Herdr toasts, the sidebar gets `$pr`, `$pr_state`, `$ci` and `$review` tokens, and an action opens it on the focused workspace's pull request. |
| [`plugins/worktrees`](plugins/worktrees/README.md) | A New worktree popup that makes or reuses a worktrunk worktree and opens its workspace. Herdr's own sidebar groups worktrees under their repo. |
| [`plugins/limits`](plugins/limits/README.md) | Plan limits of Claude Code, and of the other agents you list, in a popup, the same rows as the `limits` mod. |

Each package opens on the key its `keys.json` binds: `⌘K` for `work`, `⇧⌘G` for `prs`, `⌘U` for `limits`. The `worktrees` mods show in the sidebar, the tab bar and the window chrome, with `⌘⌥K` and `⌘⌥G` below.

Each package works alone. Installed together:

- the `worktrees` sidebar shows each space's ticket key from `work`, and a click on its pull request number opens that pull request in `work`;
- the sidebar's menu, `⌘⌥K` and `⌘⌥G` open the ticket or the pull request of the space you are in;
- the sidebar marks a worktree where a `prs` agent is reviewing, triaging, fixing or running QA, and a click on the mark opens that run in `prs`;
- `⌘G` on a pull request in `work` opens it in `prs`.

## Requirements

- Herdr desktop app (built on 0.1.21, earlier versions are untested), and Herdr 0.9.5 or later for the plugins
- `git`, [`gh`](https://cli.github.com) (logged in) and `wt` (worktrunk)
- `diffnav` (with `delta`) for `d` in `prs`, or any diff viewer set as `diff` in its `config.js`
- Optional: `acli` (the Atlassian CLI, logged in), only for the Jira tracker in the `work` mod. The Linear tracker needs a personal API key and no program
- For the plugins: `node` 22.15 or later and `fzf` 0.59 or later
- `node` also runs the tests
- An agent CLI signed in for the agent review, the address review and the QA run: Claude Code by default, or Codex, opencode, GitHub Copilot, Antigravity or Grok through `cli` in `prs`. `limits` needs Claude Code, or the CLIs of the agents you list

The mods run programs and reach the network. They call `git`, `gh`, `wt`, `acli` and the diff viewer that `diff` names in `prs` on your machine and open links in your browser. `work` calls Linear's API when the Linear tracker is configured. `limits` reads Claude Code's sign-in token (from the macOS Keychain, else `~/.claude/.credentials.json`) and sends it to `api.anthropic.com` only. For the other agents you list, `limits` asks each one's CLI, which uses its own sign-in: `codex app-server` (OpenAI), `gh api /copilot_internal/user` (GitHub), `agy usage --json` (Google) and `grok usage --json`.

Replying, resolving, approving, merging and moving a ticket write to GitHub and your issue tracker. The address review's Submit force-pushes your branch, posts replies and a comment, and asks for reviews, each only after a second key. Its triage agent reads comments anyone can write, so it runs read-only where the CLI has a read-only mode (every bundled preset but Antigravity's), else only after a second key. A QA run executes the pull request's code (its tests, its scripts, its app) with your permissions, so every start asks a second key, and it writes nothing to GitHub.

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

Each plugin installs from its folder in this repo. `herdr plugin install` clones the whole repository, which the plugins need: they import `plugins/lib` and the mods' files.

```sh
herdr plugin install filippoliverani/sheep-it/plugins/work
herdr plugin install filippoliverani/sheep-it/plugins/prs
herdr plugin install filippoliverani/sheep-it/plugins/worktrees
herdr plugin install filippoliverani/sheep-it/plugins/limits
```

## Configure

`work` and `prs` read a `config.js` that is not in the repo, because it names your issue tracker, repos and local paths. Until it exists, each mod's dialog says so and runs nothing. Create each from its example:

```sh
cd ~/.config/herdr-app/mods
cp work/config.example.js work/config.js
cp prs/config.example.js prs/config.js
```

In `work`, `trackers` lists where tickets come from and `repos` the local checkouts:

- The example uses the Jira tracker from `jira.js` and the Linear one from `linear.js`.
- Another tracker is an object with the members listed under "Watch out" in `work/RECIPE.md`.
- Leave `trackers` empty to list pull requests and worktrees only.

Projects are not configured. The list shows the Jira projects and Linear teams of your open assigned tickets, discovered from the trackers.

In `prs`, `projects` lists the repos to look at, each with its local checkout or `null`. A pull request of a repo with no checkout opens in the browser, and it gets no worktree and no agent review (`⇧R`). The agent review needs no settings: it runs Claude Code (`claude -p`) with the bundled prompt, and `cli` picks another agent CLI's preset (`codex`, `opencode`, `copilot`, `agy`, `grok`). The address review (`⇧F`) needs none either, and an optional `address` block overrides its prompts and commands. Its fix run edits files and runs your tests under your CLI's permissions (for Claude Code, your default mode), so check they allow both (the recipe has the details). A Codex fix run cannot commit.

The QA run (`⇧Q`) needs no settings either. Its bundled prompt takes the steps from the pull request and the ticket it links, or writes them from the diff, and a `qa` block can point it at your own prompt or skill. Like the fix run, it can only run what your CLI allows without asking, so allow your test and browser commands, or those steps come back blocked. Set `editor` to open a finding's file from the review, and `diff` to show a diff on `d` in a viewer other than `diffnav`.

The `work` and `prs` plugins each read a `config.js` in their mod's format, from the plugin's config directory (`herdr plugin config-dir sheep-it.work` or `sheep-it.prs` prints it). Copy the plugin's `config.example.js` there, or link the mod's `config.js` there so the mod and the plugin read one file. Each plugin's README has the commands, its keys and its sidebar tokens.

`limits` needs no `config.js`: without one it shows Claude alone. To show other agents, copy `limits/config.example.js` to `limits/config.js` and list them in `agents` (the names `cli` takes in `prs`, the first opens first). A layout block with props `{ "pill": true }` puts each agent's tightest limit in the status row and looks every `refreshMs`, ten minutes unless `config.js` says otherwise, while the window is shown. The `limits` plugin reads the same file from `herdr plugin config-dir sheep-it.limits`.

The mods only show up where a layout or a key puts them. Each `RECIPE.md` says which layout blocks its package expects.

## Develop

To work on the mods, clone the repo and link each mod into the app's home, so that saving a file reloads it in the running app:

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

`sh scripts/check.sh` runs both for every mod, with the copied-file, syntax, lint and shell-script checks CI makes, and builds the promo site in `site/` (its check against this README, then Astro). To run it before every push: `ln -s ../../scripts/check.sh .git/hooks/pre-push` (with a global `core.hooksPath`, your global `pre-push` has to call the repo's). As a hook it checks the working tree, not the commits being pushed, so uncommitted changes count.

`AGENTS.md` has the conventions for working on these mods and plugins.

## License

Apache-2.0, see `LICENSE`. `worktree-support`, `worktree-tabs` and `worktree-chrome` are modified copies of mods shipped with [Herdr](https://github.com/herdrdev/herdr-app), also Apache-2.0. `NOTICE` lists what changed in each. `worktree-new-menu` extends Herdr's `new-menu` from a copy of your installed file that is not in this repository. This project is not affiliated with Herdr.
