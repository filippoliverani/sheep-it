# Worktrees

Git worktrees as first-class spaces, made by [worktrunk](https://worktrunk.dev) instead of Herdr's own worktree dialog, so worktrunk's hooks run and checkouts land where it puts them. When a repo's main checkout is open as a space, the sidebar lists every worktree of the repo under it, whoever created it, with its branch state, pull request, ticket and any `prs` agent run working in it. Part of sheep-it, with Work, Pull requests and Agent limits.

![Worktrees](preview.png)

## What you see

- **Sidebar** (`worktree-support`): Herdr's spaces list, with each repo's worktrees nested under its checkout. A worktree with a space open is a normal space row; one without is a dimmer bare row. A repo's chevron folds its worktrees; folded, it shows their count beside it and keeps the row of the space you are in.
  - A place where a `prs` agent run is working shows a turning ring (Herdr's `mods/workspace-chrome/spinner.svg`, `.spin(900)`) and `reviewing`, `triaging`, `fixing` or `QA` (several joined with ` · `) on its second line, in the theme's `ansi3`, matched by the run's worktree path, this computer's places only; it goes when the run stops running.
  - A click on a label opens that run in `prs` alone (props `{ review | address | qa: <url>, alone: true }`, 0.92 × 0.85), the newest run when two of one kind share the place; not in demo mode.
  - The narrow rail shows no marker.
- `preview.png` shows the sidebar's demo rows.
- **Worktree rows**, on a second line and only when there is something to say: branch (left out when it is `main` or `master`, or when the space's name already holds it as a word, as in `#7 me/fix-cart`), ahead/behind counted against the main checkout's branch, uncommitted changes, time since last activity (newest first), and for GitHub repos the pull request number in its state's colour, with a CI mark while open, and the ticket key `work` found for that pull request (left out when the row's name holds it).
- **Menu** (`worktree-actions`), a popup on right-click.
  - For a worktree: Go to space or Open as space, Open as tab in the repo's space, Show changes (Herdr's `changes` in a new tab of the worktree's space, opening a space first when it has none), an entry per editor found on this computer (VS Code, Cursor; on another machine only those with a CLI, over its SSH remote), Show in Work (when `work` has looked and the worktree is on this machine; opens `work` on that row's details alone, with props `{ at: { path, space }, alone: true }`), Read in Pull requests (when the worktree has a pull request and `prs` runs; opens `prs` on its details alone, with props `{ select: <url>, alone: true }`), Open pull request, Copy path, Reveal in Finder (Open in file manager off macOS, through `xdg-open`; neither on another machine), Close space, then Remove worktree… when the repo defines its command, else Herdr's own Remove worktree when the worktree has a space.
  - For a top-level space: the editor and path entries; Show in Work and Read in Pull requests, on the same conditions; New worktree and Open worktree only when its folder is in a git repo; Herdr's Remove worktree when the space is itself a linked worktree; Rename, Close space.
- **Dialog** (`worktree-new`), 440 by 240: "New worktree" with `Esc` on the right (it closes on a click, with a hover background, as in Herdr's `help`), a "Branch" field with an accent border while focused, a line under it with the folder, then the progress, or the error in red, and Cancel and "Create or open" (`Working…` while worktrunk runs) buttons (the dialog opens a branch that exists; the button is dimmed while the field is empty or worktrunk runs).
- **Tab bar** (`worktree-tabs`) and **+ menu** (`worktree-new-menu`): Herdr's own, unchanged to the eye.
- **Sidebar header** (`worktree-chrome`, optional): Herdr's own, with this project's 20px sheep and "Sheep-it" in place of Herdr's logo and name.

All colours are the theme's, except the avatar palette inherited from Herdr's `spaces`.

## How it behaves

- Click a row to go to its space; click a bare worktree to open it as a space. Drag to reorder. Right-click for the menu. In the menu, `↑` `↓` move, `⏎` runs, `esc` closes.
- **New worktree**: type a branch, `⏎`.
  - A branch that already has a worktree is not made again: its space is selected, or one is opened on it.
  - A branch that exists, locally or on any remote, is switched to with `wt switch <branch>`.
  - A remote's branch typed with the remote's name (`origin/feat`) is switched to by its own name (`feat`), unless a local branch has the typed name.
  - A new name is created with `wt switch --create <branch>`.
  - A name starting with `-`, `@`, or one `git check-ref-format --branch` refuses or rewrites (`@{-1}`) is refused with the error line.
  - The result opens as a space.
  - `Esc` or Cancel while worktrunk runs closes the dialog; the worktree is still made, but no space opens.
- **Remove worktree…** appears only when the repo defines it: `git config herdr.worktreeRemove '<command>'`, with `{path}` and `{branch}` filled in and quoted. It asks first, then runs the command in a new tab.
- A click on a pull request number opens `work` as a dialog 0.92 by 0.85 of the window, with props `{ select: "p:<url>" }`, only when `work` is installed (`shared("work.data")` is set, as for the menu's Show in Work); without it the number is not clickable.
- **For this space**: `⌘⌥K` and the palette entry "Work: the ticket of this space" open the details of the ticket of the space you are in: `work`, as a dialog 0.6 of the window wide showing the details alone, with props `{ at: { path, space }, alone: true }` (the folder of the space's first terminal, else the space's folder, and the space id).
  - `work` shows the space's ticket, else its worktree's own row, else closes with the toast `Nothing in Work for this space`.
  - `⌘⌥G` and "Pull requests: the pull request of this space" do the same with `prs`, which finds the listed pull request whose worktree holds that folder, else closes with a toast.
  - Both are `worktree-tabs` commands (`worktree-tabs.ticket`, `worktree-tabs.pr`): a command reaches shown copies only, and the tab bar is shown when the sidebar is hidden (`⌘B`).
  - A second press closes the dialog the first opened and opens a new one.
  - A toast says why when nothing opens: "Work looks at this computer's worktrees only" (or "Pull requests looks at…") on a space on another machine (the menu hides Show in Work there too), "Work has nothing yet" (or "Pull requests has nothing yet") before that mod has looked or without it.
- A repo on another machine keeps Herdr's own worktree dialog: worktrunk runs locally only.

## Built from

Six mods, all `"place": "none"`: a layout or another mod puts them.

- `mods/worktree-support/`: a modified copy of Herdr's `spaces` (0.1.11). The layout uses it as the sidebar list in place of `spaces`. With props `{ demo: true }`, and during `herdr-app check`, it draws the built-in spaces, worktrees and pull requests in `demo.js` (`shop`, `ABC-1`, `example.com`), with a running agent review on `me/spike` and a ready QA run on `me/ABC-2-checkout`, and runs no program, timer or watch. `runs.js` holds `runningIn`, which labels the `prs` runs working in a place and names the dialog that opens each, with a `node --test` test beside it.
- `mods/worktree-actions/`: the menu, opened by `worktree-support` as a popup with props `{ path, branch, machine, repoSpace, repoName, space, main, remove, pr, editors }`, or `{ kind: "space", path, machine, space, editors, git, linked, pr }` for a top-level space (`pr`: the URL of the pull request on its branch, or null).
- `mods/worktree-new/`: the dialog, opened with props `{ folder }` (any folder in the repo). `branch.js` holds the "does this branch exist" rule and `targetOf`, what `wt switch` gets for the typed name (run as `wt switch [--create] <branch> --no-cd --yes --format json`, allowed 5 minutes for worktrunk's blocking hooks), with a `node --test` test beside it that runs real `git`.
- `mods/worktree-tabs/`: a copy of Herdr's `tabs` (0.1.18) whose `+` opens `worktree-new-menu`, which reads its window-button icons (`win-*.svg`, copied unmodified) from its own folder, and which listens with `nextCommand()` for `ticket` and `pr` (above, "For this space"); its `mod.json` adds the two palette entries. The layout uses it as the tab bar in place of `tabs`.
- `mods/worktree-new-menu/`: Herdr's `new-menu`, extended, not copied. Copy your installed `~/.config/herdr-app/mods/new-menu/main.js` into this folder as `new-menu-base.js`, unedited, and copy it again after every Herdr update. `main.js` imports its default export, subclasses it and overrides `row(id, icon, name, action, ...rest)`: for the row with id `worktree` on a space of this machine it passes an action that opens `worktree-new` (`openOverlay({ mod: "worktree-new", kind: "dialog", width: 440, height: 240, props: { folder } })`, `folder` the focused pane's folder, else the space's) and calls `super.row`; every other row goes to `super.row` untouched.
- `mods/worktree-chrome/`: a copy of Herdr's `workspace-chrome` (0.1.21) whose header draws `mods/worktree-chrome/sheep.png` and the name "Sheep-it". It still reads its other icons from `mods/workspace-chrome/`, which ships with the app. Leave it out to keep Herdr's logo and name.
- `herdr` functions: `spaces`, `machines`, `panes`, `run`, `openOverlay`, `closeOverlay`, `exec`, `hc`, `home`, `theme`, `shared`, `setShared`, `watchFolder`, `window`, `layout`, `props`, `checking`, `nextCommand`, `notify`, `settings`, `updates`.
- Shared state read: `work.data`, for ticket keys (absent, the rows simply have none) and to know that `work` runs. `prs.data`, only to know that `prs` runs. `prs.reviews`, `prs.address` and `prs.qa`, the entries whose `status` is `running`, for their `worktree`, `kind` (absent means `review`) and `started`; absent, no marker.
- Shared state the copies keep from Herdr's originals: `space.colors` (`worktree-support`), `sidebar.width` and `sidebar.collapsed` (`worktree-chrome`), `workspace.panels`, read only (`worktree-tabs`).
- Shared state written besides: `worktree-support.request`, by `worktree-actions` only: `{ id, at, action: "changes", path, machine }` for Show changes, which needs a space id the menu cannot wait for (it closes first). `worktree-support` acts on a request under 5 seconds old and ignores the one already there when it starts.
- Programs: `git`, `wt` (worktrunk), `gh` for pull request state, `herdr-app` for Show changes on a worktree with no space, `which` and `test` to find editors, and `open`, `xdg-open` or the editor's own command from the menu.
- `keys.json`: `cmd-alt-k` sends `worktree-tabs.ticket`, `cmd-alt-g` sends `worktree-tabs.pr`. Those are macOS keys: on Linux, or where they are taken, pick others when merging it.
- In the layout: replace the block showing `spaces` with `worktree-support`, and the one showing `tabs` with `worktree-tabs`. For the sheep, the sidebar's header block shows `worktree-chrome` in place of `workspace-chrome`; the footer block (props `{ "footer": true }`) stays on `workspace-chrome`.

## Watch out

- The three copies (`worktree-support`, `worktree-tabs`, `worktree-chrome`) are not updated with the app. After a Herdr update, compare each with its source (`cloned_from` in its `mod.json`; in this repository `sh scripts/sync.sh` reports when `tabs` or `workspace-chrome` changed) and carry the few changed lines over to a fresh clone. They are Apache-2.0, like Herdr; `NOTICE` at the repo root lists what changed.
- `worktree-new-menu` does not load without `new-menu-base.js`: `herdr-app check` then prints ``cannot resolve module `./new-menu-base.js` ``.
- Herdr's own `worktree` mod and the `worktrees.directory` setting are not used for local repos.
- "Branch exists" must look at remotes too. A branch that exists only on `origin` and gets `--create` is branched from the default branch and tracks nothing.
- Read the new worktree's path from `wt switch --format json`, not from a guess at worktrunk's naming.
- `worktree-support` polls: machines every 15 s, new spaces every 250 ms, and the git of repos in view every 60 s while the window is in front. These come from `spaces`; keep them as they are. Pull requests are its own: `gh pr list` (the 50 newest in any state, so a worktree on an older pull request shows no number) at most once a minute per repo, when its worktrees are listed again, and only when `origin` is on GitHub.
- The run marker follows `prs`'s index and adds no timer of its own: a run that died while no `prs` copy was running stays marked until `prs` next reads its folder.

## Done when

- `herdr-app check` prints `check passed` for each of the six mods.
- `node --test mods/*/*.test.js` reports no failures.
- With `{ demo: true }`, `worktree-support` shows `shop` with three worktrees under it and `docs`, the `me/spike` row shows the ring and `reviewing`, and it runs nothing.
- A repo with two worktrees shows both under its checkout in the sidebar, one line each for branch state.
- New worktree with a new name opens a space on a checkout that `git worktree list` shows.
- New worktree with the name of a branch that already has a worktree selects that space and creates nothing.
- `herdr-app do worktree-tabs.ticket` on a worktree space opens `work` on its ticket's details alone, with the sidebar shown or hidden.
