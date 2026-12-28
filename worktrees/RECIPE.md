# Worktree Sidebar

Every git worktree of a repo in Herdr's sidebar, under its main checkout, whoever created it. Each row shows its branch state, its pull request, its ticket and the agent run working in it. New worktrees are made by [worktrunk](https://worktrunk.dev), so its hooks run. `⌘⌥R` reviews a worktree's changes in a tool of your choice and hands your notes to its agent. Part of sheep-it, with Work Switcher, PR Inbox and Agent Limits.

![Worktree Sidebar](preview.png)

## What you see

- **Sidebar** (`worktree-support`): Herdr's spaces list, with each repo's worktrees nested under its checkout. A worktree with a space open is a normal space row; one without is a dimmer bare row. A repo's chevron folds its worktrees; folded, it shows their count beside it and keeps the row of the space you are in.
  - A place where a `prs` agent run is working shows a turning ring (Herdr's `mods/workspace-chrome/spinner.svg`, `.spin(900)`) and `reviewing`, `triaging`, `fixing` or `QA` (several joined with ` · `) on its second line, in the theme's `ansi3`, matched by the run's worktree path, this computer's places only; it goes when the run stops running.
  - A click on a label opens that run in `prs` alone (props `{ review | address | qa: <url>, alone: true }`, 0.92 × 0.85), the newest run when two of one kind share the place; not in demo mode.
  - The narrow rail shows no marker.
- **Worktree rows**, on a second line and only when there is something to say: branch (left out when it is `main` or `master`, or when the space's name already holds it as a word, as in `#7 me/fix-cart`), ahead/behind counted against the main checkout's branch, uncommitted changes, time since last activity (newest first), and for GitHub repos the pull request number in its state's colour, with a CI mark while open, and the ticket key `work` found for that pull request (left out when the row's name holds it). A space that is not a worktree has the line too, with its repo's name when it differs from the space's, and its ahead/behind is against its upstream.
- **Menu** (`worktree-actions`), a popup on right-click.
  - For a worktree: Go to space or Open as space, Open as tab in the repo's space, Show changes (Herdr's `changes` in a new tab of the worktree's space, opening a space first when it has none), Review changes (opens `worktree-review` on it; not on another machine), an entry per editor found on this computer (VS Code, Cursor; on another machine only those with a CLI, over its SSH remote), Show in Work Switcher (when `work` has looked and the worktree is on this machine; opens `work` on that row's details alone, with props `{ at: { path, space }, alone: true }`), Read in PR Inbox (when the worktree has a pull request and `prs` runs; opens `prs` on its details alone, with props `{ select: <url>, alone: true }`), Open pull request, Copy path, Reveal in Finder (Open in file manager off macOS, through `xdg-open`; neither on another machine), Close space, then Remove worktree… when the repo defines its command, else Herdr's own Remove worktree when the worktree has a space.
  - For a top-level space: the editor and path entries; Review changes, when its folder is in a git repo on this machine; Show in Work Switcher and Read in PR Inbox, on the same conditions; New worktree and Open worktree only when its folder is in a git repo; Herdr's Remove worktree when the space is itself a linked worktree; Rename, Close space.
  - A menu taller than its popup scrolls, and `↑` `↓` keep the chosen row in view.
- **Dialog** (`worktree-new`), 440 by 240: "New worktree" with `Esc` on the right (it closes on a click, with a hover background, as in Herdr's `help`), a "Branch" field with an accent border while focused, a line under it with the folder, then the progress, or the error in red, and Cancel and "Create or open" (`Working…` while worktrunk runs) buttons (the dialog opens a branch that exists; the button is dimmed while the field is empty or worktrunk runs).
- **Review notes** (`worktree-review`), a dialog 560 by 440, shown when a review left notes: "Review notes" and the branch, then the notes in the terminal's font, exactly as they go out and selectable, then one button on the right ("Send to Claude Code", say), then the keys. A refusal or an answer replaces the keys, a refusal in the theme's `ansi1`. Left of the button, a line says `1 of 2 agents here · tab for the next`, or `No agent is running in this worktree` (`… and none is installed`). With no notes waiting it shows "Opening tuicr…" for a moment and closes, or says what stopped it: `The worktree-review config.js could not be read.`, `This folder is not a git checkout.`, `git could not read this worktree.`, `Herdr could not open a space on this worktree.` or `The review could not be opened.`
- **Tab bar** (`worktree-tabs`) and **+ menu** (`worktree-new-menu`): Herdr's own, unchanged to the eye.
- **Sidebar header** (`worktree-chrome`, optional): Herdr's own, with this project's 20px sheep and "Sheep-it" in place of Herdr's logo and name.

All colours are the theme's, except the avatar palette inherited from Herdr's `spaces`.

## How it behaves

- Click a row to go to its space; click a bare worktree to open it as a space. Drag to reorder spaces; a repo's worktrees stay in order of activity. Right-click for the menu. In the menu, `↑` `↓` move, `⏎` runs, `esc` closes.
- **New worktree**: type a branch, `⏎`.
  - A branch that already has a worktree is not made again: its space is selected, or one is opened on it.
  - A branch that exists, locally or on any remote, is switched to with `wt switch <branch>`.
  - A remote's branch typed with the remote's name (`origin/feat`) is switched to by its own name (`feat`), unless a local branch has the typed name.
  - A new name is created with `wt switch --create <branch>`.
  - A name starting with `-`, `@`, or one `git check-ref-format --branch` refuses or rewrites (`@{-1}`) is refused with the error line.
  - The result opens as a space.
  - `Esc` or Cancel while worktrunk runs closes the dialog; the worktree is still made, but no space opens.
- **Remove worktree…** appears only when the repo defines it: `git config herdr.worktreeRemove '<command>'`, with `{path}` and `{branch}` filled in and quoted. It asks first, then runs the command in a new tab.
- A click on a pull request number opens `work` as a dialog 0.92 by 0.85 of the window, with props `{ select: "p:<url>" }`, only when `work` is installed (`shared("work.data")` is set, as for the menu's Show in Work Switcher); without it the number is not clickable.
- **For this space**: `⌘⌥K` and the palette entry "Work Switcher: the ticket of this space" open the details of the ticket of the space you are in: `work`, as a dialog 0.6 of the window wide showing the details alone, with props `{ at: { path, space }, alone: true }` (the folder of the space's first terminal, else the space's folder, and the space id).
  - `work` shows the space's ticket, else its worktree's own row, else closes with the toast `Nothing in Work Switcher for this space`.
  - `⌘⌥G` and "PR Inbox: the pull request of this space" do the same with `prs`, which finds the listed pull request whose worktree holds that folder, else closes with a toast.
  - Both are `worktree-tabs` commands (`worktree-tabs.ticket`, `worktree-tabs.pr`): a command reaches shown copies only, and the tab bar is shown when the sidebar is hidden (`⌘B`).
  - A second press closes the dialog the first opened and opens a new one.
  - A toast says why when nothing opens: "Work Switcher looks at this computer's worktrees only" (or "PR Inbox looks at…") on a space on another machine (the menu hides Show in Work Switcher there too), "Work Switcher has nothing yet" (or "PR Inbox has nothing yet") before that mod has looked or without it.
- **Review changes**: `⌘⌥R` (`mod.open:worktree-review`), the palette entry "Review changes: the worktree of this space" and the menu row do the first of these that applies to the worktree:
  - notes wait from an earlier review: the dialog shows them;
  - a tab named `review` is open in its space: that tab is selected;
  - otherwise the review tool opens in a new tab named `review`, in the worktree's folder, opening a space first when it has none.
- **The review tool** is `review` in the optional `config.js`: `command`, a list of words, opens it, and `notes`, optional, prints your notes when it quits. Both take `{base}` and `{printed}`.
  - `{base}` is the commit where the branch left the main checkout's branch. When the main checkout has none (a bare repo, a detached `HEAD`) or is the one under review, the repo's default branch takes its place: `origin/HEAD`, else `main` or `master`. On the default branch itself, or with none of them, `{base}` is `HEAD`. `{printed}` is a file holding what `command` printed; naming it in `notes` keeps that output off the screen.
  - The default is `tuicr --stdout -w -r {base}..HEAD` with `cat {printed}`: the branch's commits and its uncommitted and untracked changes. In tuicr, `:commits` narrows that to the uncommitted ones, `ZZ` quits and hands the review over, `:q` quits without.
- **When the tool quits**, the tab's script runs `notes`. Text is kept for the worktree, in place of older notes, the tab closes and the dialog opens on it. No text closes the tab, opens nothing and leaves older notes waiting. A `notes` command that fails and prints nothing counts as no text. A `command` that fails leaves the tab open, with a line saying so, until you press enter. So does a dialog that cannot open: `Your notes are saved. Press ⌘⌥R to send them. Press enter to close.`
- **In the dialog**: `⏎` does what the button says, `tab` goes to the next agent when the space has several (first comes one that is not waiting for an answer, then the one that changed last), `y` copies, `r` opens the tool again, `x` twice discards (`Discard these notes?  ·  x again to discard  ·  esc keep`; any other key keeps them), `j` `k` or the arrows scroll, `esc` keeps the notes for the next `⌘⌥R`. While a send runs no key does anything, `esc` included: the send would go on without the dialog and leave its notes waiting. The button has three cases:
  - an agent runs in the worktree's space: "Send to <agent>". It goes through `hc send`, as one message, then the agent's terminal is shown. An agent waiting for an answer refuses it: the dialog says so and keeps the notes;
  - none runs but one is installed: "Start <agent> with these notes", in a new tab, or in a new space when the worktree has none;
  - none is installed: no button, and `⏎` does nothing. The other keys work.
- tuicr's review holds every comment of its session, so a comment the agent has addressed goes out again next time unless you delete it in tuicr.
- Review looks at this computer's worktrees only, and says so on a space on another machine.
- A repo on another machine keeps Herdr's own worktree dialog: worktrunk runs locally only.

## Built from

Seven mods, all `"place": "none"`: a layout or another mod puts them.

- `mods/worktree-support/`: a modified copy of Herdr's `spaces` (0.1.11). The layout uses it as the sidebar list in place of `spaces`. With props `{ demo: true }`, and during `herdr-app check`, it draws the built-in spaces, worktrees and pull requests in `demo.js` (`shop`, `ABC-1`, `example.com`), with a running agent review on `me/spike` and a ready QA run on `me/ABC-2-checkout`, and runs no program, timer or watch. `runs.js` holds `runningIn`, which labels the `prs` runs working in a place and names the dialog that opens each, with a `node --test` test beside it.
- `mods/worktree-actions/`: the menu, opened by `worktree-support` as a popup with props `{ path, branch, machine, repoSpace, repoName, space, main, remove, pr, editors }`, or `{ kind: "space", path, machine, space, editors, git, linked, pr }` for a top-level space (`pr`: the URL of the pull request on its branch, or null).
- `mods/worktree-new/`: the dialog, opened with props `{ folder }` (any folder in the repo). `branch.js` holds the "does this branch exist" rule and `targetOf`, what `wt switch` gets for the typed name (run as `wt switch [--create] <branch> --no-cd --yes --format json`, allowed 5 minutes for worktrunk's blocking hooks), with a `node --test` test beside it that runs real `git`.
- `mods/worktree-tabs/`: a copy of Herdr's `tabs` (0.1.18) whose `+` opens `worktree-new-menu`, which reads its window-button icons (`win-*.svg`, copied unmodified) from its own folder, and which listens with `nextCommand()` for `ticket` and `pr` (above, "For this space"); its `mod.json` adds the two palette entries. The layout uses it as the tab bar in place of `tabs`.
- `mods/worktree-new-menu/`: Herdr's `new-menu`, extended, not copied. Copy your installed `~/.config/herdr-app/mods/new-menu/main.js` into this folder as `new-menu-base.js`, unedited, and copy it again after every Herdr update. `main.js` imports its default export, subclasses it and overrides `row(id, icon, name, action, ...rest)`: for the row with id `worktree` on a space of this machine it passes an action that opens `worktree-new` (`openOverlay({ mod: "worktree-new", kind: "dialog", width: 440, height: 240, props: { folder } })`, `folder` the focused pane's folder, else the space's) and calls `super.row`; every other row goes to `super.row` untouched.
- `mods/worktree-review/`: the review launcher and its dialog, opened with props `{ path, space }` from the menu and with none from the key (then the focused terminal's folder). `settings.js` (the defaults and the reader of `config.js`), `launch.js` (`{name}` filling, the main checkout's branch, the commit `{base}` stands for, the file names, the tab's `sh` script) and `target.js` (the worktree's space and agents, what the button says, the open review tab) import neither `herdr` nor `gpui-kit` and have `node --test` tests beside them. Per worktree it keeps two files under `<appHome()>/worktree-review/`: `<path>.md`, the notes waiting, and `<path>.out`, what the tool printed, removed when it quits; `<path>` is the worktree's, through `encodeURIComponent`. Demo props: `true`, `several`, `none`, `copy`, `refused`, `error`, `opening`.
- `mods/worktree-chrome/`: a copy of Herdr's `workspace-chrome` (0.1.21) whose header draws `mods/worktree-chrome/sheep.png` and the name "Sheep-it". It still reads its other icons from `mods/workspace-chrome/`, which ships with the app. Leave it out to keep Herdr's logo and name.
- `herdr` functions: `spaces`, `machines`, `panes`, `run`, `openOverlay`, `closeOverlay`, `exec`, `hc`, `home`, `theme`, `shared`, `setShared`, `watchFolder`, `window`, `layout`, `props`, `checking`, `nextCommand`, `notify`, `settings`, `updates`, and in `worktree-review` `focused`, `agents`, `knownAgents`, `readTextFile`, `writeTextFile`, `appHome`.
- Shared state read: `work.data`, for ticket keys (absent, the rows simply have none) and to know that `work` runs. `prs.data`, only to know that `prs` runs. `prs.reviews`, `prs.address` and `prs.qa`, the entries whose `status` is `running`, for their `worktree`, `kind` (absent means `review`) and `started`; absent, no marker.
- Shared state the copies keep from Herdr's originals: `space.colors` (`worktree-support`), `sidebar.width` and `sidebar.collapsed` (`worktree-chrome`), `workspace.panels`, read only (`worktree-tabs`).
- Shared state written besides: `worktree-support.request`, by `worktree-actions` only: `{ id, at, action: "changes", path, machine }` for Show changes, which needs a space id the menu cannot wait for (it closes first). `worktree-support` acts on a request under 5 seconds old and ignores the one already there when it starts.
- Programs: `git`, `wt` (worktrunk), `gh` for pull request state, `herdr-app` for Show changes on a worktree with no space, `which` and `test` to find editors, and `open`, `xdg-open` or the editor's own command from the menu. For a review: `git` (read only), `sh`, `herdr-app` (to open a space when the worktree has none, and, from the script, to open the dialog and close the tab) and the review tool, `tuicr` unless `config.js` names another.
- `keys.json`: `cmd-alt-k` sends `worktree-tabs.ticket`, `cmd-alt-g` sends `worktree-tabs.pr`, `cmd-alt-r` sends `mod.open:worktree-review`. Those are macOS keys: on Linux, or where they are taken, pick others when merging it.
- In the layout: replace the block showing `spaces` with `worktree-support`, and the one showing `tabs` with `worktree-tabs`. For the sheep, the sidebar's header block shows `worktree-chrome` in place of `workspace-chrome`; the footer block (props `{ "footer": true }`) stays on `workspace-chrome`.

## Watch out

- The three copies (`worktree-support`, `worktree-tabs`, `worktree-chrome`) are not updated with the app. After a Herdr update, compare each with its source (`cloned_from` in its `mod.json`; in this repository `sh scripts/sync.sh` reports when `tabs` or `workspace-chrome` changed) and carry the few changed lines over to a fresh clone. They are Apache-2.0, like Herdr; `NOTICE` at the repo root lists what changed.
- `worktree-new-menu` does not load without `new-menu-base.js`: `herdr-app check` then prints ``cannot resolve module `./new-menu-base.js` ``.
- Herdr's own `worktree` mod and the `worktrees.directory` setting never make a worktree in a local repo. Open worktree and Herdr's Remove worktree still open that mod.
- "Branch exists" must look at remotes too. A branch that exists only on `origin` and gets `--create` is branched from the default branch and tracks nothing.
- Read the new worktree's path from `wt switch --format json`, not from a guess at worktrunk's naming.
- `worktree-support` polls: machines every 15 s, new spaces every 250 ms, and the git of repos in view every 60 s while the window is in front. These come from `spaces`; keep them as they are. Pull requests are its own: `gh pr list` (the 50 newest in any state, so a worktree on an older pull request shows no number) at most once a minute per repo, when its worktrees are listed again, and only when `origin` is on GitHub.
- The run marker follows `prs`'s index and adds no timer of its own: a run that died while no `prs` copy was running stays marked until `prs` next reads its folder.
- A review writes nothing to the worktree, the index or any ref.
- The review dialog starts its first program from a `cx.timer.after(0, …)`, never straight from `init()`: opened from the menu, which closes itself, a program started in `init()` is cancelled with the menu and its promise never settles.
- A worktree's notes file is all the review tab and the app share, and it has two writers: the script in `launch.js` puts notes in, `main.js` empties it, only after a send that worked, the start of an agent with the notes (which nothing confirms) or a discard, and only if the text is still the one it showed.
- A `review` in `config.js` is taken whole: without its own `notes` it hands nothing over, and never gets tuicr's.
- `worktree-review` has no twin among the terminal plugins.
- `HEIGHTS` in `worktree-actions` copies the heights `worktree-support` opens the menu at, less the border: change both together, or the last rows are cut off.

## Done when

- `herdr-app check` prints `check passed` for each of the seven mods.
- `node --test mods/*/*.test.js` reports no failures.
- With `{ demo: true }`, `worktree-support` shows `shop` with three worktrees under it and `docs`, the `me/spike` row shows the ring and `reviewing`, and it runs nothing.
- A repo with two worktrees shows both under its checkout in the sidebar, one line each for branch state.
- New worktree with a new name opens a space on a checkout that `git worktree list` shows.
- New worktree with the name of a branch that already has a worktree selects that space and creates nothing.
- `herdr-app do worktree-tabs.ticket` on a worktree space opens `work` on its ticket's details alone, with the sidebar shown or hidden.
- `⌘⌥R` on a worktree space opens a `review` tab; a comment exported with `ZZ` closes it and shows the notes; `git status` prints the same before and after.
