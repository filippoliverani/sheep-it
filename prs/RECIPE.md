# Pull requests

A dialog that lists the open GitHub pull requests that are yours or ask something of you, split into "Needs me" and "Waiting on others" and grouped by project. The selected one is read on the right: checks, reviews and review threads. A small copy in the status row keeps count, posts a toast when something new needs you and puts on the Dock icon how many of those you have not looked at yet. Part of sheep-it, with Work, Worktrees and Claude limits.

![Pull requests](preview.png)

## What you see

- **Dialog**, 92% of the window wide and 85% high, on the popover background.
- **Header**, the row `work` draws: a 28px icon, "Pull requests" in 14px semibold, a 36px filter field (placeholder "/ to filter", its border in the accent colour while it has the keyboard), and on the right a spinner while looking, else the time of the last look (`Updated 2m ago`).
- **Left column**, a scrolling list. Two group headings, "Needs me" and "Waiting on others", each with its count. Under each, a line per project, then one row per pull request: number, title, and tags for why it is there. A pull request that changed since the dialog was last opened has an accent dot before its number and its title in the foreground colour; its group heading counts them (`2 changed`), and the right column says what changed and when, under the reason tags (`Since you last looked: new commits · was CI pending · 12m ago`, or `New since you last looked`). Hovering a marked row says the same. Last, when any pull request is archived, an "Archived" heading with its count and an accent `Show` (`Hide` while open); the group is folded by default. Open, it lists the archived pull requests by project, number, title and tag all dim and with no dot, and the right column says `Archived: hidden until something changes · x lists it again` under the reason tags. When every pull request is archived and the group is folded, the right column says `Nothing needs you, nothing is waiting. 4 archived pull requests are hidden until something changes on them: ⇧X shows them.`
- **Problem block**, above the list when the last look failed: what happened in plain words (`GitHub: not signed in.`), what to do (`Run gh auth login in a terminal, then press r.`), the program's own line dim under it, and how old the rows are. A yellow `!` for what passes by itself (no connection, not answering, rate limit), red for what needs you; then the pill carries a red `!` too. `Copy` puts the command on the clipboard (`y` does the same) and `Try again` refreshes; when the rows are kept it says how old they are, and `Checking less often until this is fixed.` while the status-row copy has slowed down.
- **Right column**: the selected pull request, laid out like its GitHub page. Title and number; a line with an Open or Draft tag, "author wants to merge into `base` from `branch`", the repo and the size; a line of reason tags, then a dim "Reviews" before the reviews and a dim "Checks" before the checks, where a failed check is named and running and passed ones are counted (`Checks ✗ rspec  ◌ 1 running  ✓ 14 passed`). One fixed line when the detail is not current: "Loading…", "Updating…" over a kept detail, or in red what failed and `r tries again`. Below, scrolling: the description in a headed box, then one card per review thread, then a dim line naming the conversation and its order (`Comments (3) · newest first`; `Comments (1)` for one; `Comments · newest 30 of 47` when the pull request has more than the 30 read), then each conversation comment in a headed box, newest first. The mouse selects the title, the author, the repo, a thread's file path, the prose of the description and comments, and a load error, and `⌘C` copies the selection; they keep their size, weight, font and colour. A click on `#number` or on a branch pill copies it whole (`#42`, the branch name): a hand pointer, a hover (a background behind `#number`, the foreground colour on a pill's text) and a `Copy …` tooltip, and the footer says `Copied …` until the next key. Left of `#number`, a small accent `Copy link` copies the pull request's full URL (`https://github.com/acme/shop/pull/42`), as `u` does: the same pointer, tooltip and footer line, its text in the foreground colour on hover. List rows and diff hunks cannot be selected.
- **Thread card**: a header with file and line; the last 6 lines of the thread's diff hunk in the code font, with both line numbers, the sign, a green or red tint on added and removed lines, and syntax colours; then each comment under an initial in a circle, the author and its age; a thread's comments run oldest first, the reply box under the last. A fenced code block in a comment or the description is drawn the same way, in the language its fence names (a `suggestion` in the file's). Such a block has a 22px header in its own background, over a rule: the language as the fence writes it, dim in the code font (nothing for a bare fence), and at the right an accent `Copy` that puts the block's text on the clipboard and turns `Copied` until another pull request is selected or the list is refreshed; the code rows scroll sideways under it. A resolved or outdated thread is only its header, with a tag and a comment count, until it is selected.
- **Footer**, one dim line: the keys that do something on the selected row. Only keys that would act are shown.
- **Status-row copy** (props `{ "badge": true }`): a 28px-high pill reading `3 need me · 4 waiting`, right-aligned, dim when nothing needs you. Click opens the dialog. The pill has a dot while a pull request changed since you last looked, a red `!` while a source needs you, and says both in its tooltip. Archived pull requests are not counted; the tooltip says how many there are (`3 archived`).

All colours are the theme's.

## How it behaves

A pull request is under **Needs me** for any of these reasons, shown as tags:

- mine: changes requested, an unresolved thread whose last comment is not mine, CI failed, a merge conflict, or ready to merge (approved, mergeable, clean, CI green or no CI at all);
- someone else's: my review is requested directly, or a re-review is owed (the head is no longer the commit I reviewed, or the author commented since);
- either: I am mentioned (`@login`, in any case; `@login-2` or `@loginx` is someone else) and have not answered since.

Every other pull request of mine is under **Waiting on others**, tagged `draft`, `review pending` or `CI pending`. A pull request that is neither mine nor asks anything of me is not listed.

Keys in the dialog:

| Key | Does |
|---|---|
| `j` `k` `↑` `↓` | move |
| `⏎` | go to the pull request's worktree, making it with `wt switch pr:N` when there is none; a repo with no local checkout in `config.js` opens the browser |
| `o` | open the pull request in the browser |
| `u` | copy the pull request's full URL; the footer says `Copied <url>` until the next key (a click on `Copy link` does the same) |
| `d` | open the diff on GitHub; on a pull request pushed after your review, only the commits since that review (the footer then says `d diff since my review`) |
| `n` | go to the next changed pull request |
| `x` | archive the pull request: it leaves the list and the pill's counts until something changes on it; on an archived one, list it again |
| `⇧X` | show or hide the archived ones (a click on `Show` / `Hide` does the same) |
| `y` | copy the command a problem names |
| `a` | hand it to the agent in `config.js`, in the pull request's worktree, with the first message for what it needs: review, address comments, or fix CI |
| `r` | look again, and forget every loaded detail |
| `/` | filter: type part of a title, repo, `#number`, author, branch, project or tag; `↑` `↓` move; `⏎` keeps the filter and gives the keys back to the list; `esc` clears it |
| `l` `→` / `h` `←` | into the review threads / back to the list |
| `c` / `x` | in threads: reply (`⌘⏎` sends, `Ctrl+⏎` off macOS; `esc` cancels) / resolve. The reply goes to the thread it was opened on, even when a look re-sorts the threads meanwhile; when its pull request left the list, nothing is sent and the footer says so |
| `⇧A` / `⇧M` | approve / merge with the project's method |
| `esc` | clear the filter, else close |

Hints are written for the platform: `⇧X` and `⌘⏎` on macOS, `Shift+X` and `Ctrl+⏎` elsewhere (`window().platform`).

A click selects a row; a second click on it goes, as `⏎` does.

Resolve, approve and merge ask for a second key before anything is sent, because colleagues see them. While a confirmation is pending, `esc` cancels it without closing.

Alerts, posted once each by whichever copy's look finds them first (usually the status-row copy, the only one that looks on a timer; the dialog looks when opened, on `r` and after a write): review requested, ready to merge, my CI failed. Each alert says the repo under its title. The first look after install posts none. A click on an alert opens the dialog on its pull request; when the dialog is already open, it selects that pull request there instead, clearing the filter.

Changed means: new to the list, or its group, reasons, head commit or review decision differ from the look before, or someone else commented, or it stopped or started being a draft. A change I make from the dialog does not count. The marks stay until the dialog is next opened. Closing the dialog counts as having looked: what changed while it was open is not marked at the next open, and the Dock badge is cleared.

Archived is kept on this machine only and is not sent to GitHub. An archived pull request is listed again at the first look that finds it changed, in the meaning above, or when it left the list and returns. Alerts are unaffected. After `x` the next row is selected, and the footer says what happened until the next key. Demo rows cannot be archived.

A source that needs you (signed out, not installed, an unknown failure) posts one toast per failure, from the status-row copy, and that copy then refreshes less often: twice the wait after each failed refresh, 30 minutes at most, 10 minutes at least on a rate limit. `r` and `Try again` always refresh at once; opening the dialog does too, unless the last look is under 30 seconds old.

## Built from

- One mod, `mods/prs/`. `mod.json`: `"place": "none"`, a dialog overlay, one palette entry running `mod.open {name: "prs"}`.
- `main.js`: the view. Props `{ select: <url> }` opens on that pull request and scrolls to it, which is how the `work` mod sends one here; a URL that is not listed says so in the footer, and an archived one opens the Archived group. Props `{ at: { path } }` opens on the listed pull request whose worktree holds that folder: `treesOf` in `data.js` runs `git worktree list` once in each repo's `checkout`, `itemAt` in `needs.js` picks the pull request, first from the stored look and, when that finds none and the look is older than 30s, from a new one; with none the footer says `No listed pull request is on this space`. With `alone: true` beside `at` or `select`, the dialog is the right column only, with no header, filter or list: `j` `k`, `x`, `n`, `/` and `⇧X` do nothing in it and leave the footer, the thread keys work as before (`h` reads `back`), and it says `Looking for this space’s pull request…` until the pull request is found; with none it closes and a toast says `No listed pull request for this space` (`That pull request is not listed` for a `select`). The opener gives it a narrower dialog (0.6 of the window's width); in demo mode `alone` shows the first row. The badge copy listens with `nextCommand()` for `show-<token>`, the command an alert's click runs, and opens the dialog with props `{ select }`; `tokenOf` in `needs.js` makes the token. An open dialog hears the same command, selects the row itself and writes `prs.shown`; the badge copy opens a dialog only when none answered within 150ms. `close()` writes `prs.opened` a second time. Props `{ badge: true }` draws the pill and is the only copy that polls, every `refreshMs`, hidden or not. Props `{ demo: true }` shows built-in rows with the default settings and calls nothing. Loaded details are kept between opens on `globalThis["sheep-it.prs.details"]` (an overlay's own state dies when it closes, and `globalThis` is shared by every mod until the app restarts, hence the namespaced key). A kept detail is shown without a call while its row's `updatedAt`, head commit, CI state and review decision are unchanged (`stampOf`, `carried` and `due` in `details.js`); otherwise it is shown and replaced when the new one arrives, with "Updating…" above the threads. A kept detail whose last update failed keeps its error between opens, so the "Could not update" line stays until `r` or a change on the pull request loads it again.
- `settings.js`: the settings, `config.js` over defaults; `tasks` is merged key by key, so a `config.js` naming one task keeps the others. `listingOf` finds a repo in `config.js` ignoring case, as GitHub does. `init()` loads `config.js` with `configure()`, a dynamic `import()` (Herdr allows no top-level `await`), so the mod loads without one. With its `node --test` test.
- `data.js`: four GitHub searches (`author:@me`, `user-review-requested:@me`, `reviewed-by:@me -author:@me`, `mentions:@me`), each its own `gh api graphql` call and all four sent together, because one query holding them all can pass the roughly 10 s after which GitHub answers HTTP 502; `first: 30` each, restricted to the repos in `config.js`; detail, reply, resolve, approve and merge through `gh`.
- `problems.js`: the classes of a failed look, with its test; the same file is in `work`. Who a program is and how to sign in again come from `SOURCES` in `data.js` (here only `gh`), passed to every `problemsOf` call.
- `plain.js`: `html(text)`, a text escaped for a `TextView.html` (`&`, `<`, `>`, and a run of spaces kept as wide as written), so a title is shown as written and can be selected; with its test. The same file is in `work`.
- `needs.js` (with `matching`, the filter rule, `stamped`, `diffOf`, and `archivedNow`, `apart` and `toggled` for archiving), `trees.js`, `details.js`, `code.js` (hunk lines and the tokens to colour): the rules, as plain functions with `node --test` tests beside them. They import neither `herdr` nor `gpui-kit`.
- `herdr` functions: `theme`, `settings`, `window`, `props`, `shared`, `setShared`, `nextCommand`, `notify`, `setBadge`, `openOverlay`, `closeOverlay`, `run` (`space.new`, `tab.new`, `space.select`), `spaces`, `panes`, `checking`, `exec`, `appHome`.
- Shared state: `prs.data`, written only by `look()` in `main.js`. It holds the items, the list of alerts already posted (`seen`) and the alerts not looked at yet (`unread`). Each item carries `changed: { at, was, pushed, heard, draft }`, set by `stamped` in `needs.js`; the dialog compares `changed.at` with the `prs.opened` it found when it opened. Each item also carries `reviewed`, the commit of your latest review, and `heard`, when someone else last commented. On a failed look, `stale` is when the last one worked, `fails` counts failed refreshes in a row, and `told` is the kind of failure already announced. `prs.opened`, written only by the dialog's `init()` and `close()`, is when the dialog was last opened or closed. `prs.shown` is written only by the dialog when it takes an alert's click. `prs.archived`, `{ <url>: <ms when archived> }`, is written only by the dialog's `archive()`; a pull request is archived while its entry exists and its `changed.at` is not later.
- Dock badge: the number of unread alerts, not the "Needs me" count (the pill shows that). An alert is unread from the look that posts it until the dialog is opened or its pull request stops asking for the same thing (`unreadOf` in `needs.js`). Opening the dialog clears the badge at once; nothing shows on the first look.
- Programs: `gh` (logged in), `git`, `wt` (worktrunk).
- `keys.json`: `cmd-shift-g` opens the dialog. That is a macOS key: on Linux, or where `cmd-shift-g` is already taken, pick another key when merging it.
- For the count and the alerts, the layout needs one always-shown block: `{ "mod": "prs", "props": { "badge": true }, "size": 170 }` beside the status bar.

## Watch out

- `config.js` is not in the repo. Without it the dialog says to copy `config.example.js` to `config.js` in the mod's folder, the pill reads `Pull requests: no config.js`, and nothing runs: no look, no timer, no alert. Saving `config.js` reloads the mod. A `config.js` that fails to load shows its error under the same message.
- A block in a hidden column never starts, and only the badge copy polls. Put it somewhere always shown, or there are no alerts.
- `notify()` draws a toast inside the window. Nothing reaches the system notification centre; the Dock badge is the only sign while the window is hidden.
- An alert's click needs the status-row copy in the layout: without it, and with the dialog closed, the click does nothing.
- A pull request from a fork is never looked up by branch name: its head branch can be `main`. It always goes through `wt switch pr:N`.
- "Re-review owed" compares commits, not dates. GitHub has no push time, and a commit's own date can be older than your review.
- A push that only merges the base branch still asks for a re-review.
- Each search stops at 30 results without saying so.
- The kit has no highlighter for plain rows, so `code.js` colours a line by itself, for Ruby, JavaScript and TypeScript, Python, YAML, JSON, shell, HCL and SQL. Any other file is shown uncoloured, and a string or comment spanning lines is coloured on its first line only. The Markdown view does not colour code at all, so `code.js` also cuts fenced blocks out of a comment for `main.js` to draw; a fence inside a quote or a list is left to the Markdown view, uncoloured.
- Pictures load from the app's folder only: authors are an initial, not their GitHub avatar.
- One look costs about 40 of GitHub's 5000 GraphQL points an hour.
- Reply, resolve, approve and merge are real. Demo rows send and open nothing: the footer says so.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/prs` prints `check passed`.
- `node --test mods/prs/*.test.js` reports no failures.
- Without `config.js`, the dialog shows how to make one, the pill says `Pull requests: no config.js`, and no program runs.
- With `{ demo: true }`, the dialog shows both groups, a selected pull request with checks and threads, and a footer listing its keys, each drawn brighter than its label, ordered by what the row most needs (`⏎` first, `r refresh` last), with `esc close` pinned right so a narrow window never hides it; the list ends with `Archived 1` and `Show`.
- The status-row pill shows two counts that match the dialog's groups.
- `r` after a failed detail loads it again without reopening the dialog.
- With `GH_TOKEN=bad`, the dialog says to run `gh auth login`.
