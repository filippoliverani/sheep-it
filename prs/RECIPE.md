# PR Inbox

The GitHub pull requests that need you, split from the ones waiting on others. A review someone asked for, a failed CI check or a mention each say why they are there. Read the review threads and the conversation, then reply, approve or merge without the browser. An agent can review a PR, answer your reviewers or walk the QA steps, and you choose what gets posted. Part of sheep-it, with Work Switcher, Worktree Sidebar and Agent Limits.

![PR Inbox](preview.png)

A dialog that lists the open GitHub pull requests that are yours or ask something of you, split into "Needs me" and "Waiting on others" and grouped by project. The selected one is read on the right: checks, reviews, review threads and the conversation, review bodies included. A small copy in the status row keeps count, posts a toast when something new needs you and puts on the Dock icon how many of those you have not looked at yet. ⇧R has an agent review a pull request in the background, and you keep, edit or drop its draft comments before posting one review. On your own pull request, ⇧F has an agent check each comment your reviewers left, you pick what to fix, another agent fixes it test-first, and one Submit pushes the fixes and posts the replies. ⇧Q has an agent walk a pull request's QA steps in its worktree, and the steps you pick go into the review you post.

## What you see

- **Dialog**, 92% of the window wide and 85% high, on the popover background.
- **Header**, the row `work` draws: a 28px icon, "PR Inbox" in 15px semibold (Herdr's dialog title size, the detail title's too), a 36px filter field (placeholder "/ to filter", its border in the accent colour while it has the keyboard), and on the right the time of the last look (`Updated 2m ago`), after a spinner while looking.
- **Left column**, 390px, a scrolling list.
  - Two group headings, "Needs me" and "Waiting on others", each with its count, on the rows' left edge, with 18px above every heading but the first.
  - Under each, a line per project in the dim colour, on the numbers' edge, with 8px above every one but a group's first, then one 26px row per pull request: the number (muted, dim on a draft) in a column as wide as the widest listed number (32px at least, measured over every listed pull request so a filter does not move the titles, growing when a number needs more), so every repo and title starts on one edge, the repo dim (`shop ·`), the title (muted; the foreground colour while selected), `by <author>` dim on someone else's, the agent-run slots (in [RECIPE-RUNS.md](RECIPE-RUNS.md)), the tag of its first reason in that reason's colour, and on a Waiting row its age, dim.
  - Projects follow the order of `config.js`; in each, rows go by their first reason, in the order of the tags below, then the newest update first. The tags: `review`, `re-review`, `changes`, `comments`, `CI failed`, `conflict`, `ready`, `mention`, `draft`, `CI pending`, `in review`.
  - A pull request that changed since the dialog was last opened has an accent dot before its number and its title in the foreground colour; its group heading counts them (`2 changed`), and the right column says what changed and when, under the reason tags (`Since you last looked: new commits · was CI pending · 12m ago`, or `New since you last looked`). What changed can also be `new comments`, `now a draft`, `no longer a draft` or `review changed`. Hovering a marked row says the same.
  - Last, when any pull request is archived, an "Archived" heading with its count and a muted `Show` (`Hide` while open; foreground on hover); the group is folded by default. Open, it lists the archived pull requests by project, number, title and tag all dim and with no dot, and the right column says `Archived: hidden until something changes · x lists it again` under the reason tags.
  - When every pull request is archived and the group is folded, the right column says `Nothing needs you, nothing is waiting. 4 archived pull requests are hidden until something changes on them: ⇧X shows them.`
- **Problem block**, above the list when the last look failed: what happened in plain words (`GitHub: not signed in.`), what to do (``Run `gh auth login` in a terminal, then press r.``), the program's own line dim under it (a failure it does not know is that line alone), and how old the rows are. A yellow `!` for what passes by itself (no connection, not answering, rate limit), red for what needs you; then the pill carries a red `!` too. `Copy` puts the command on the clipboard (`y` does the same) and `Try again` refreshes (a dim `Trying…` that cannot be clicked while a look runs); when the rows are kept it says how old they are, and `Checking less often until this is fixed.` while the status-row copy has slowed down.
- **Right column**: the selected pull request, laid out like its GitHub page.
  - Title and number; a line with an Open or Draft tag, "author wants to merge into `base` from `branch`", the repo and the size; a line of reason tags, then a dim "Reviews" before the reviews and a dim "Checks" before the checks, where failed checks are named (6 at most, then `2 more failed`) and running and passed ones are counted (`Checks ✗ rspec  ◌ 1 running  ✓ 14 passed`), then, when the head commit has one, a dim "Deployment" and the environment's name with `↗` (`Deployment review-app ↗`), muted, the foreground colour and a hover background under the pointer, cut with `…` past 24 characters; a click opens it, as `⇧O` does, and its tooltip names the address.
  - The deployment is the head commit's newest one that is active or whose latest status succeeded and whose address is `http` or `https`; with none, nothing is drawn. The list row never shows it.
  - One fixed line when the detail is not current: "Loading…", "Updating…" over a kept detail, or in red what failed and `r tries again`.
  - Below, scrolling: the description in a headed box, then one card per review thread, the open ones before the resolved and outdated ones, then a dim line naming the conversation and its order (`Comments (3) · newest first`; `Comments (1)` for one; `Comments · newest 30 of 47` when the pull request has more than the 30 read), then the conversation comments and the reviews that have a body (a thread reply and an unsent review have none), newest first and counted together, each in a headed box.
  - A comment's box says `commented`, and a review's says `approved`, `requested changes` or `reviewed` (`reviewed, since dismissed` for a dismissed one), with the header line's `✓` or `✗` in its colour before it.
  - A bot's review or comment longer than 3 lines is the box's header alone: the `bot` tag, the first readable line of its body in muted, cut with `…`, and a quiet `Expand 11 lines` at the right. That line skips an alert marker such as `[!NOTE]`, a rule and a bot's tip naming one of its commands, and when all the text sits in collapsible sections it comes from inside them. A click anywhere on that header (hover fill, tooltip `Expand this comment`) draws the whole body under it and turns the label into `Collapse`. A person's text is never folded.
  - The mouse selects the title, the author, the repo, a thread's file path, the prose of the description and comments, and a load error, and `⌘C` copies the selection; they keep their size, weight, font and colour.
  - A click on `#number` or on a branch pill copies it whole (`#42`, the branch name): a hand pointer, a hover (a background behind `#number`, the foreground colour on a pill's text) and a `Copy …` tooltip, and the footer says `Copied …` until the next key.
  - Left of `#number`, a small muted `Copy link` copies the pull request's full URL (`https://github.com/acme/shop/pull/42`), as `u` does: the same pointer, tooltip and footer line, its text in the foreground colour on hover. List rows and diff hunks cannot be selected.
- **Check log** (`f`, or a click on a failed check's name on the checks line, which has the `#number`'s hover background and the tooltip `Show the check log of <name>`): the right column, below the header, shows the failed check instead of the pull request; the list stays on the left, and with `alone` it is the whole dialog.
  - First a muted back link, `‹ #5  CI is red` in 11.5px (the title truncated; a click goes back).
  - Then the head: a red `✗` and the job's name as the 15px title, `2 of 3 failed` in dim when more than one check failed, and at the right, when there are log lines to show, a muted `Open on GitHub` (`Open on <host>` for another site).
  - Then the job's steps in order, wrapping, 11.5px, each with its mark (`✓` green, `✗` red, `◌` yellow, `–` dim) and its name, the failed step in the foreground colour and the rest dim.
  - Then the log in a code-block box: a 22px header with the dim `Last 160 of 412 lines, up to the last error` (`<n> lines` when it all fits) and a muted `Copy` that copies the lines shown and turns `Copied`; under it the lines in the code font, 11.5px on 20px rows, scrolling both ways and opened on the last line.
  - The log is cut to the 160 lines that end at the last error line, since cleanup follows the failure; gh's job and step columns, timestamps, colour codes and `##[endgroup]` lines are dropped, `##[error]x` reads `Error: x` in red, `##[warning]x` reads `Warning: x` in yellow, and `##[group]x` reads `x` in semibold, as GitHub draws them.
  - While the log loads, a spinner and `Reading the log from GitHub…` take the box's place.
  - When the jobs call fails: `Could not read this job from GitHub.`, gh's first line dimmed under it and a solid `Try again`.
  - When gh gives no log (a run still going, a log GitHub dropped): the steps, `GitHub gave no log for this job.`, gh's first line dimmed, and a solid `Open on GitHub`.
  - A check of another app (CircleCI, a status) has no log here: `This check runs on <host>, where its log is.` and a solid `Open on <host>`.
  - When a refresh turns the check green, the pane shows the first check still failing, or says `No check is failing on #5 now.` and `esc goes back`.
- **Thread card**: a header with file and line; the last 6 lines of the thread's diff hunk in the code font, with both line numbers, the sign, a green or red tint on added and removed lines, and syntax colours; then each comment under an initial in a circle, the author and its age; a thread's comments run oldest first, the reply box under the last.
  - A fenced code block in a comment or the description is drawn the same way, in the language its fence names (a `suggestion` in the file's).
  - Such a block has a 22px header in its own background, over a rule: the language as the fence writes it, dim in the code font (nothing for a bare fence), and at the right a muted `Copy` (the foreground colour on hover) that puts the block's text on the clipboard and turns `Copied` until another pull request is selected or the list is refreshed; the code rows scroll sideways under it.
  - A resolved or outdated thread is only its header, with a tag and a comment count, until it is selected.
- **Agent runs on a row and their dialogs** (agent review, address review, QA run): in [RECIPE-RUNS.md](RECIPE-RUNS.md), "What you see".
- **Footer**, one dim line: the keys that do something on the selected row, most needed first (`⏎ open worktree` or `⏎ open in browser`, then approve or merge, then the check log, the agent review, the address review and the QA run, then the rest, `j k move` last). Only keys that would act are shown, except that `d diff` and `o browser` stay when no row is selected. A key that does not fit is left out whole from the end, never cut; `? all keys` and `esc close` are pinned right, and `?` lays every key out on as many lines as they need (`? fewer keys` folds them back). The review, address and QA dialogs' footers do the same. A question the footer asks reads `<question>  ·  <keys that answer it>  ·  esc cancel` (`Resolve this thread?  ·  ⏎ confirm  ·  x again  ·  esc cancel`).
- **Status-row copy** (props `{ "badge": true }`): a 28px-high pill reading `3 need me · 4 waiting`, right-aligned, dim when nothing needs you. Click opens the dialog. The pill has a spinner while it looks, a dot while a pull request changed since you last looked, a red `!` while a source needs you, and says both in its tooltip. Archived pull requests are not counted; the tooltip says how many there are (`3 archived`).

## How it behaves

### Which group a pull request is in

A pull request is under **Needs me** for any of these reasons, shown as tags:

- mine: changes requested, an unresolved thread that is not outdated and whose last comment is not mine, CI failed, a merge conflict, or, with none of those, ready to merge (not a draft, mergeable, clean, CI green or no CI at all, and approved or with no review asked for);
- someone else's: my review is requested directly, or a re-review is owed (the head is no longer the commit I reviewed, or the author commented since);
- either: I am mentioned (`@login`, in any case; `@login-2` or `@loginx` is someone else) in a conversation comment, a thread's last comment or a review's body, and have not answered since. This holds on every listed pull request, since every search reads those bodies.

Every other pull request of mine is under **Waiting on others**, tagged `draft`, `in review` or `CI pending`. A pull request that is neither mine nor asks anything of me is not listed. Nor is one that is not mine, not asked of me and not reviewed by me, where I am named only in a review's body or a review thread: no search returns it.

### Keys

Keys in the list:

| Key | Does |
|---|---|
| `j` `k` `↑` `↓` | move |
| `⏎` | go to the pull request's worktree, making it with `wt switch pr:N` when there is none; a repo with no local checkout in `config.js` opens the browser |
| `o` | open the pull request in the browser |
| `⇧O` | open the head commit's deployment (hinted `⇧O open deployment` only when there is one) |
| `u` | copy the pull request's full URL; the footer says `Copied <url>` until the next key (a click on `Copy link` does the same) |
| `d` | show the diff in the viewer `diff` names (default `diffnav`), in a new terminal tab of the shown space named `#N diff`. On a pull request pushed after your review, it shows only what changed since that review, and the footer says `d diff since my review`; when your review has been asked for again, it shows the whole diff. The dialog closes, and the tab stays on a shell after the viewer quits. When `gh` or the viewer fails, the tab says so and waits for enter |
| `n` | go to the next changed pull request |
| `x` | archive the pull request: it leaves the list and the pill's counts until something changes on it; on an archived one, list it again |
| `⇧X` | show or hide the archived ones (a click on `Show` / `Hide` does the same) |
| `y` | copy the command a problem names |
| `a` | hand it to the agent in `config.js` (`agent`), in the pull request's worktree (a new tab in the space open there, else a new space), with the first message from `tasks` for what it needs: review, address comments, or fix CI. Needs a local checkout |
| `r` | look again, and forget every loaded detail |
| `/` | filter: type part of a title, repo, `#number`, author, branch, project or tag; `↑` `↓` move; `⏎` keeps the filter and gives the keys back to the list; `esc` clears it |
| `l` `→` / `h` `←` | into the comments: the review threads, then the conversation comments and review bodies, newest first, one cursor over all of them (`j k move`; the selected card or box has the accent border and scrolls into view, a folded bot box stays folded) / back to the list. The list's footer shows `l comments` when the pull request has a thread or a comment |
| `c` / `x` | in the comments, on a thread: reply (`⌘⏎` sends, `Ctrl+⏎` off macOS; `esc` discards, twice when the box has text; an empty reply is not sent) / resolve. On a comment or review body: quote reply (`c quote reply`; `x` does nothing). The box opens under its body (under its header when folded) on `> ` and the first paragraph, cut at 300 characters, then a blank line, with the cursor at the end; a long bot body quotes its gist line, folded or not, a short one its readable text, and one that is all markup opens empty. `⌘⏎` posts it as a new conversation comment on the pull request (GraphQL `addComment`); with no line outside the quote nothing is sent and the footer says `Write a reply under the quote`. `esc` closes an untouched quote at once. A reply goes to what it was opened on, even when a look re-sorts the threads and comments meanwhile; when its pull request left the list, nothing is sent and the footer says so. Moving on keeps the text unsent (see Text boxes below) |
| `⇧A` / `⇧M` | approve someone else's pull request / merge your own when it is ready, with its project's `merge` method (no method in `config.js`, no merge) |
| `z` | expand every bot review and comment drawn as one line in the selected pull request, or collapse them when all are open. The footer says `z expand bot comments` or `z collapse bot comments`, and only when there is one. In the check log pane `z` does nothing |
| `f` | open the check log of the first failed check (hinted `f check log` only when a check failed). In the pane: `j` `k` `↓` `↑` scroll the log 5 lines, `n` goes to the next failed check (wrapping; hinted with two or more), `o` opens the check's page, `y` copies the lines shown, `r` reads the log again, and `h`, `←`, `f` or `esc` go back (the footer's `esc back`); `l` closes the pane and enters the threads; `x` does nothing. The log is read with `gh api repos/<repo>/actions/jobs/<id>` and `gh run view --repo <repo> --job <id> --log-failed` when the pane first shows a check, and kept until the dialog closes or `r`. Other keys (`⏎`, `⇧R`, `⇧F`, `⇧O`, `u`, `?`) work as on the pull request |
| `⇧R` | agent review: start one in the pull request's worktree, open it while it runs or once ready (`open review`, as the detail line's `Open review` does), retry a failed one. Stopping a run happens in the review dialog. Starting and retrying are shown when the repo has a local checkout in `config.js` |
| `⇧F` | address review, on your own pull request with comments to answer (unanswered comments, changes requested, or any comment or review body from someone else that the look read, `heard`) or an address review already there: start a triage, open it while it runs or once ready (`open address review`, as the detail line's `Open`, `Decide` and `Check and submit` do), retry a failed triage; once a submitted one has a comment or review body from someone else after the Submit, start a new triage (`triage new comments`). Starting and retrying are shown when the repo has a local checkout in `config.js` |
| `⇧Q` | QA run: start one in the pull request's worktree (a second `⇧Q` confirms, unless `qa.readOnly` is true), open it while it runs or once ready (`open QA`, as the detail line's `Open QA` does), retry a failed one (`retry QA`). Shown when the repo has a local checkout in `config.js` |
| `?` | show every key the footer has, on as many lines as they need; again to fold them back (also in the review, address and QA dialogs, but not while a text box is open) |
| `esc` | clear the filter, else close |

Keys in the review dialog (the letters are `KEYS` in `review-view.js`; `a`, `u` and `x` mean something else in the list, and the footer always says which):

| Key | Does |
|---|---|
| `j` `k` `↑` `↓` | move through the outline and the Submit row |
| `a` / `x` / `u` | keep / drop / undo (back to undecided) the selected draft |
| `e` | edit the draft in a code-font box (`⌘⏎` saves, and an empty text saved so drops it; `esc` discards, twice when the text changed; moving on saves, see Text boxes below); on a pointer, write a comment on its line; on Submit, edit the review body |
| `⏎` | open the file at the line in `editor`; on Submit, post (a second `⏎` confirms) |
| `t` | resume the agent's session in a terminal tab in the worktree, and close the dialog and the list under it, as `d` does |
| `d` | show the diff the agent reviewed (its run's `diff.patch`) in the viewer `diff` names, in a new terminal tab of the shown space named `#N diff`, and closes the dialog and the list under it, which would hide the tab |
| `⇧S` | go to the Submit row |
| `1` `2` `3` | on Submit: Comment / Approve / Request changes |
| `⇧R` | re-run the review; while it runs, stop it (a second `⇧R` confirms); after a failure, try again |
| `o` | open the pull request on GitHub |
| `esc` | cancel what is pending, else back to the list (`esc back`), or close when a toast opened it alone (`esc close`) |

Keys in the address dialog (`a` and `u` keep the review dialog's sense; `r` means refresh in the list, and the footer always says which):

| Key | Does |
|---|---|
| `j` `k` `↑` `↓` | move through the outline and the pinned row |
| `1` `2` `3` | Fix / Reply only / Skip on the selected comment. Choosing Fix with no plan opens the plan editor. Once a fix run started, a comment can neither enter nor leave Fix (until `⇧D` or a re-triage); Reply only and Skip still swap |
| `e` / `p` | edit the reply / the fix plan (before the fix run) in a code-font box (`⌘⏎` saves; `esc` discards, twice when the text changed; moving on saves, see Text boxes below) |
| `u` / `a` | on a comment you changed: back to the triage's proposal / on a carried-over one: keep yours |
| `⏎` | on a thread: open the file at the line in `editor`; on the pinned row: run fixes or Submit (a second `⏎` confirms) |
| `t` | resume the latest run's session in a terminal tab in the worktree, and close the dialog and the list under it |
| `⇧S` | go to the pinned row |
| `⇧F` | re-run the triage (asks when decisions carry over; shown while deciding, on a failed fix run and once submitted, where it does not ask); while a run runs, stop it (a second `⇧F` confirms); after a failed triage, try again |
| `⇧D` | after the fix run, or when it failed: throw every fix away, resetting the worktree to the commit the run started from (a second `⇧D` confirms); gone once Submit's push landed, even if a later step failed |
| `r` | on Submit: re-request review on or off |
| `o` | open the pull request on GitHub |
| `esc` | cancel what is pending, else back to the list, or close when a toast opened it alone |

Keys in the QA dialog (`a` keeps the review dialog's sense):

| Key | Does |
|---|---|
| `j` `k` `↑` `↓` | move through the steps; group headings are skipped |
| `a` | on a step: add it to the review, or take it out again (`a add to review` / `a take out of review`) |
| `y` | copy the whole report as markdown; the footer says `Copied the QA report (5 steps)` |
| `t` | resume the run's session in a terminal tab in the worktree (`qa.resume`), and close the dialog and the list under it |
| `o` | open the pull request on GitHub |
| `⇧Q` | re-run QA (asks when steps you added would be forgotten); while it runs, stop it (a second `⇧Q` confirms); after a failure, try again |
| `esc` | cancel what is pending, else back to the list, or close when a toast opened it alone |

Hints are written for the platform: `⇧X` and `⌘⏎` on macOS, `Shift+X` and `Ctrl+⏎` elsewhere (`window().platform`).

A click selects a row; a second click on it goes, as `⏎` does.

Resolve, approve and merge ask for a second key before anything is sent, because colleagues see them. While a confirmation is pending, `esc` cancels it without closing.

### Text boxes

Typed text is dropped only by a discard the person asked for.

- In the review and address dialogs, leaving an open draft, review body, reply or fix plan any other way saves it where decisions live (`prs.drafts`, `prs.answers`): a click on another row or on the pinned row, opening the other box of the same comment, a run that reloads under the dialog, the dialog closing (a click beside it included), and `Post`, `Run fixes` or Submit, which save the open text before they read it.
- In the address dialog, a box open when a run reloads under it opens again on its saved text, if its comment can still take it.
- A save on a click on another row says so in the footer (`Edit saved on order.rb:41`, `Reply saved on cart.rb:16`) until the next key.
- Only a changed, non-empty text is saved this way: a look at a draft leaves it as it was (a finding stays undecided, a reply is not marked as yours), and an emptied box drops nothing until `⌘⏎`.
- `e` is refused while a run loads.
- `esc`, or `Cancel`, closes an unchanged box at once; on a changed one it asks first, in yellow, `Discard your changes?  ·  esc again discards  ·  ⌘⏎ saves`, `Cancel` turning a yellow `Discard`, and any typed key takes the question back.
- While a box is edited its header shows `Save ⌘⏎` and `Cancel esc` where `Keep` `Edit` `Drop` sit, the keys dim, and the footer says `⌘⏎ save  ·  esc discard  ·  moving on saves`.
- These boxes grow with their text from 6 to 16 rows.
- The list's reply box, for a thread reply or a quote reply, grows with its text from 4 to 16 rows.
- The reply box cannot save without sending, so moving on (another row, the dialog closing, a click on the selected row) keeps the text unsent for its thread or comment, in memory beside the cached details (`globalThis["sheep-it.prs.unsent"]`, by thread id or by `<url>|<comment id>`): the footer says `Reply kept, not sent  ·  c on its thread opens it again` (`c on its comment opens it again` for a quote reply), the card's or box's header says `✎ Unsent reply` (left of `Expand N lines` on a folded box), and `c` opens it with the text, not a fresh quote; sending it or discarding it forgets it.
- An untouched quote is not typed text: moving on keeps nothing.
- The reply box's footer says `⌘⏎ send  ·  esc discard  ·  kept if you move on`, and `esc` on a box with text asks `Discard this reply?` first.

### Alerts

Alerts, posted once each by whichever copy's look finds them first (usually the status-row copy, the only one that looks on a timer; the dialog looks when opened, on `r` and after a write): review requested, ready to merge, my CI failed. They read `Review requested: #7 <title>`, `Ready to merge: #7 <title>` and `CI failed: #7 <title>`, with the repo under the title. The first look after install posts none. A click on an alert opens the dialog on its pull request; when the dialog is already open, it selects that pull request there instead, clearing the filter, unless a reply box is open: then the footer says `Finish or cancel the reply first`.

A source that needs you (signed out, not installed, an unknown failure) posts one toast from the status-row copy when it starts failing that way (`told` holds the kind announced; the toast is titled `PR Inbox: <what happened>` and says `Alerts are paused. Click to see what to do.`, and its click sends `show` with no token, which opens the dialog), and that copy then refreshes less often: the usual wait after the first failure, then twice the wait after each one more, 30 minutes at most. A rate limit waits 10 minutes at least; no connection and GitHub not answering keep the usual `refreshMs`. `r` and `Try again` always refresh at once; opening the dialog does too, unless the last look is under 30 seconds old.

### Changed and archived

Changed means: new to the list, or its group, reasons, head commit or review decision differ from the look before, or someone else commented or left a review with a body, or it stopped or started being a draft. A change I make from the dialog does not count. The marks stay until the dialog is next opened. Closing the dialog counts as having looked: what changed while it was open is not marked at the next open, and the alerts leave the Dock badge.

Archived is kept on this machine only and is not sent to GitHub. An archived pull request is listed again at the first look that finds it changed, in the meaning above, or when it left the list and returns. Alerts are unaffected. After `x` the next row is selected, and the footer says what happened until the next key. Demo rows cannot be archived.

### Agent runs

The agent review (`⇧R`), the address review (`⇧F`) and the QA run (`⇧Q`) are in [RECIPE-RUNS.md](RECIPE-RUNS.md), "How it behaves".

## Built from

- One mod, `mods/prs/`. `mod.json`: `"place": "none"`, a dialog overlay, one palette entry running `mod.open {name: "prs"}`.
- `main.js`: the view.
  - Props `{ select: <url> }` opens on that pull request and scrolls to it, which is how the `work` mod sends one here; a URL that is not listed says so in the footer, and an archived one opens the Archived group.
  - Props `{ at: { path } }` opens on the listed pull request whose worktree holds that folder: `treesOf` in `data.js` runs `git worktree list` once in each repo's `checkout`, `itemAt` in `needs.js` picks the pull request, first from the stored look and, when that finds none and the look is older than 30s, from a new one; with none the footer says `No listed pull request is on this space`.
  - With `alone: true` beside `at` or `select`, the dialog is the right column only, with no header, filter or list: `j` `k`, `x`, `n`, `/` and `⇧X` do nothing in it and leave the footer, the thread keys work as before (`h` reads `back`), and it says `Looking for this space’s pull request…` until the pull request is found; with none it closes and a toast says `No listed pull request for this space` (`That pull request is not listed` for a `select`). The opener gives it a narrower dialog (0.6 of the window's width); in demo mode `alone` shows the first row.
  - The badge copy listens with `nextCommand()` for `show-<token>`, the command an alert's click runs, and opens the dialog with props `{ select }`; `tokenOf` in `needs.js` makes the token. An open dialog hears the same command, selects the row itself and writes `prs.shown`; the badge copy opens a dialog only when none answered within 150ms.
  - `close()` writes `prs.opened` a second time.
  - Props `{ badge: true }` draws the pill and is the only copy that polls, every `refreshMs`, hidden or not.
  - Props `{ demo: true }` shows built-in rows with the default settings and calls nothing.
  - Loaded details are kept between opens on `globalThis["sheep-it.prs.details"]` (an overlay's own state dies when it closes, and `globalThis` is shared by every mod until the app restarts, hence the namespaced key). A kept detail is shown without a call while its row's `updatedAt`, head commit, CI state and review decision are unchanged (`stampOf`, `carried` and `due` in `details.js`); otherwise it is shown and replaced when the new one arrives, with "Updating…" above the threads. A kept detail whose last update failed keeps its error between opens, so the "Could not update" line stays until `r` or a change on the pull request loads it again.
- `overlay` and `under` are props too: the dialog's own overlay id, and the id of the list a run dialog is stacked on, so `t` and `d` can close both.
- The run files (`review-view.js`, `address-view.js`, `qa-view.js`, `review.js`, `address.js`, `qa.js`, `agents.js`, `drafts.js`, `runs.js`, `answers.js`, `address-panes.js`, the four schemas and the run folders): in [RECIPE-RUNS.md](RECIPE-RUNS.md), "Built from".
- `settings.js`, with its `node --test` test: the settings, `config.js` over defaults.
  - `projects` (default none): each `{ name, owner, merge, repos: { <name>: <checkout path or null> } }`, `merge` being `squash`, `merge` or `rebase`; a repo with `null` opens in the browser, with no worktree and no runs.
  - `agent` (the hand-off's argv, default the preset's) and `tasks` (its first message by need, `{url}` filled: `review`, default `Review {url}`; `comments`, `Address the unresolved review comments on {url}`; `ci`, `CI fails on {url}: find the failing job and fix it`).
  - `cli` (default `claude`) picks a preset from `agents.js`, which fills `agent`, the commands, `reads`, `readOnly` and `resume` below; a name not in `CLIS` is refused with the six names, and so is a `reads` no reader has, and `config` stays as it was.
  - `config.js` is merged over the preset: `tasks`, `review` and `qa` key by key, so a `config.js` naming one task or only `review.prompt` keeps the others.
  - `review.prompt` (default: a plain-English prompt naming the schema's fields and pointing at `{diff}`, ending with the fallback "write JSON matching the schema in {schemaFile} to {out}"; `{url}`, `{head}`, `{out}`, `{schemaFile}`, `{diff}`, the run's `diff.patch`), `review.command` (Claude's: `claude -p --model opus --output-format json --json-schema {schema} --tools Read,Grep,Glob --allowedTools Read,Grep,Glob`, so what it reads cannot make it edit or run anything; the commands know `{schema}` inline, `{schemaFile}` the run's `schema.json`, `{url}`, `{out}` and `{prompt}`), `review.reads` (the output format, a reader's name), `review.readOnly`, `review.resume` (Claude's: `claude --resume {session}`).
  - `address` is merged two levels deep: `address.triage.prompt` and `address.fix.prompt` (defaults: plain-English prompts naming each schema's fields, with the same fallback; `{url}`, `{head}`, `{out}`, `{schemaFile}`; the triage's input files `{diff}` and `{comments}`, the fix run's `{plans}`), `address.triage.command` (Claude's: the review's), `address.triage.reads` and `.readOnly`, `address.fix.command` (Claude's: the review's without the two tool flags, so the run takes your Claude default mode) and `.reads`, `address.resume`.
  - A command of your own gets `reads: "text"` and `readOnly: false` unless it sets its own, so a writable command is never taken for the preset's read-only one.
  - `qa.prompt` (default: the bundled QA prompt; `{url}`, `{head}`, `{out}`, `{schemaFile}`, `{diff}`), `qa.command` (the preset's `qa`), `qa.reads`, `qa.resume`, and `qa.readOnly`, false whatever the preset and true only from `config.js`.
  - `launchRun` in `main.js` writes `reads` into the run's `meta.json`.
  - `editor` (default none; `config.example.js` shows `["zed", "{path}:{line}"]`, `{path}` absolute).
  - `diff` (default `["diffnav"]`), the viewer `d` gives the diff to, a list of words; anything else is refused.
  - `refreshMs` (default 300000, 5 minutes), the status-row copy's wait between looks.
  - `listingOf` finds a repo in `config.js` ignoring case, as GitHub does.
  - `init()` loads `config.js` with `configure()`, a dynamic `import()` (Herdr allows no top-level `await`), so the mod loads without one.
- `data.js`: four GitHub searches (`author:@me`, `user-review-requested:@me`, `reviewed-by:@me -author:@me`, `mentions:@me`), each its own `gh api graphql` call and all four sent together, because one query holding them all can pass the roughly 10 s after which GitHub answers HTTP 502; `first: 30` each, restricted to the repos in `config.js`.
  - Every search reads the body of the last comment of each of the first 30 threads, of the last 10 conversation comments and of the last 100 reviews.
  - GitHub's `mentions:` search finds neither a mention in a review thread's comment nor one in a review's body, so both count only on a pull request one of the other three searches returns (mine, asked of me, reviewed by me). A mention older than the last 100 reviews, or in a thread comment that is no longer the thread's last, is not seen.
  - Detail, reply, quote reply (`commentOn`, GraphQL `addComment` on the pull request's node id), resolve, approve and merge through `gh`.
- `busy.js`, with its test: `buttonOf`, what a button shows while an action runs; the same file is in `work`.
- `problems.js`: the classes of a failed look, with its test; the same file is in `work`. Who a program is and how to sign in again come from `SOURCES` in `data.js` (here only `gh`), passed to every `problemsOf` call.
- `numbers.js`, with its test: `numberWidth`, the width of a list's number column; the same file is in `work`.
- `keys.js`: the platform's name for `⇧`, `shifted` (whether a key press is one `⇧` letter) and `confirmLine`, the footer's question.
- `plain.js`: `html(text)`, a text escaped for a `TextView.html` (`&`, `<`, `>`, and a run of spaces kept as wide as written), so a title is shown as written and can be selected; with its test. The same file is in `work`.
- `checks.js`, with its test: `checkState`, `checkOf` (a check from the detail query, whose `CheckRun` asks `databaseId detailsUrl checkSuite{app{slug}}` and `StatusContext` asks `targetUrl`: its page through `web`, and its job id only for a `github-actions` check run), `failedOf`, `jobOf` (the jobs endpoint's steps and how each ended), `logOf` (gh's log as the lines shown, the window up to the last error), `siteOf` (the host a button names) and `MARKS` (the check and step marks the checks line and the pane share). `checkLog(repo, job)` in `data.js` runs the two read-only `gh` calls; a refused log comes back as `problem`, with the steps. `checks-view.js` draws the pane (`Checks`, built by `main.js` with itself and lent its widgets) and is the only place that fetches a log. Props `{ demo: "log" }` open the demo row "CI is red" on its check log, from `DEMO_LOG` in `data.js`.
- `needs.js` (with `matching`, the filter rule, `stamped`, `diffOf`, which names the read-only `gh` command that prints the diff (`gh pr diff`, or the compare of the reviewed commit and the head), `showing`, the one `sh` command that gives it to the viewer on stdin and waits for enter when either fails, and `archivedNow`, `apart` and `toggled` for archiving), `trees.js`, `details.js` (with `conversation`, which merges the review bodies read with `reviews(last:100)` into the conversation comments and gives a bot's body over 3 lines its `gist` and `lines`; `readable`, a bot's markup as plain text (comments and tags dropped, a section's title kept as a line), used by the gist, by a quote reply and by the terminal plugin; `visible`, a person's text without its hidden comments, used by a quote reply, and by the terminal plugin for the description and people's comments; `saidOf`, `folds`, `foldLabel` and `toggledAll`, the words and the fold rule the mod and the plugin share; `spotsCount` and `spotAt`, the one cursor over the threads and then the comments, `quoteOf` (also used by `answers.js`), `quoteReplyOf`, the quote a reply opens on, and `answered`, whether a reply says anything under its quote; `deploymentOf`, the deployment rule over the detail query's `deployments(last:10)` on the head commit, and `web`, which lets only an `http` or `https` address through), `code.js` (hunk lines and the tokens to colour): the rules, as plain functions with `node --test` tests beside them. They import neither `herdr` nor `gpui-kit`.
- `herdr` functions: `theme`, `settings`, `window`, `props`, `shared`, `setShared`, `nextCommand`, `notify`, `setBadge`, `openOverlay`, `closeOverlay`, `run` (`space.new`, `tab.new`, `space.select`), `spaces`, `panes`, `checking`, `exec`, `appHome`, `home`, `readTextFile`, `writeTextFile`.
- Shared state:
  - `prs.data`, written only by `look()` in `main.js`. It holds the items, the list of alerts already posted (`seen`) and the alerts not looked at yet (`unread`). Each item carries `changed: { at, was, pushed, heard, draft }`, set by `stamped` in `needs.js`; the dialog compares `changed.at` with the `prs.opened` it found when it opened. Each item also carries `reviewed`, the commit of your latest review, and `heard`, when someone else last commented or left a review with a body. On a failed look, `stale` is when the last one worked, `fails` counts failed refreshes in a row, and `told` is the kind of failure already announced.
  - `prs.opened`, written only by the dialog's `init()` and `close()`, is when the dialog was last opened or closed.
  - `prs.shown` is written only by the dialog when it takes the click of an alert or of a run's toast.
  - `prs.archived`, `{ <url>: <ms when archived> }`, is written only by the dialog's `archive()`; a pull request is archived while its entry exists and its `changed.at` is not later.
  - `prs.reviews`, `{ <url>: { kind, run, dir, worktree, head, started, pid, status, finished, reason, session, counts } }` (`kind` `review`), the index of agent reviews (never the review itself), is written only by `track()` in `main.js`, which reads the key again just before writing; starting, scanning, stopping a run and throwing fixes away all call it.
  - `prs.drafts`, `{ <url>: { run, drafts, aside, body, verdict, opened, posted } }`, the person's decisions, is written only by `save()` in `review-view.js`.
  - `prs.address`, the same index for address runs, one entry per pull request (`kind` `triage` or `fix`, plus `asked`; a triage entry also keeps `after`, the cutoff it read review bodies and conversation comments with, and `latest`, the newest of them its read held; a fix entry keeps the ready `triage` entry it started from and `fixed`, the head it left), is written only by that `track()` too.
  - `prs.answers`, `{ <url>: { run, items: { <id>: { choice, reply, plan, touched, aside } }, rerequest, opened, submitted } }`, the person's decisions and what Submit already did, is written only by `save()` in `address-view.js`.
  - `prs.qa`, the same index for QA runs (`kind` `qa`, plus `at`, the worktree's commit at the start, and `ended`, its commit when the run was read as finished), is written only by that `track()` too. `worktree-support` reads `prs.reviews`, `prs.address` and `prs.qa` to mark the place a run works in; it never writes them.
  - `prs.qaKept`, `{ <url>: { run, kept: [<step id>], opened } }`, the steps the person added and when the QA dialog was last opened, is written only by `save()` in `qa-view.js`; the review dialog reads `prs.qa` and `prs.qaKept` and never writes them.
  - `limits.data` (the `limits` mod's) is read before a start, never written.
- Dock badge: the number of unread alerts plus ready agent reviews, triages, fix runs and QA runs not opened since they finished, not the "Needs me" count (the pill shows that). An alert is unread from the look that posts it until the dialog is opened or its pull request stops asking for the same thing (`unreadOf` in `needs.js`). Opening the list takes the alerts off the badge at once, opening a review takes that review off; nothing shows on the first look. `dock()` in `main.js` sets it.
- Programs: `gh` (logged in), `git`, `wt` (worktrunk); for `d`, `diffnav` and `delta`, or the viewer `diff` names; for the agent and address reviews, the CLI `cli` names, signed in (`claude` by default; `codex`, `opencode`, `copilot`, `agy` or `grok`), or the programs `review.command`, `address.*.command` and `qa.command` name, and `bash` (the launcher), `sh`, `ps`, `kill`, `mkdir`, `mktemp`, `cat`.
- `keys.json`: `cmd-shift-g` opens the dialog. That is a macOS key: on Linux, or where `cmd-shift-g` is already taken, pick another key when merging it.
- For the count and the alerts, the layout needs one always-shown block: `{ "mod": "prs", "props": { "badge": true }, "size": 170 }` beside the status bar.

## Watch out

- The mod starts its first look from a `cx.timer.after(0, …)`, never straight from `init()`: opened from a menu that closes itself (`worktree-actions` does), a look started in `init()` is cancelled with the menu, its promise never settles, and the dialog stays on the old rows. The details of a row wait for that timer too: a request made by the first draw is lost the same way.
- `gh run view --job <id> --log-failed` returned the whole job's log, not the failed step's, every line `<job>\tUNKNOWN STEP\t<timestamp> <text>` (2026-12-17), and the last `##[error]` line was 19 lines before the end. Hence step names from the jobs endpoint and the cut at the last error. A run still in progress, an expired log and a log over the app's 8 MiB `exec` cap were not tried.
- `config.js` is not in the repo. Without it the dialog says to copy `config.example.js` to `config.js` in the mod's folder, the pill reads `PR Inbox: no config.js`, and nothing runs: no look, no timer, no alert. Saving `config.js` reloads the mod. A `config.js` that fails to load shows its error under the same message.
- A block in a hidden column never starts, and only the badge copy polls. Put it somewhere always shown, or there are no alerts.
- `notify()` draws a toast inside the window. Nothing reaches the system notification centre; the Dock badge is the only sign while the window is hidden.
- An alert's click needs the status-row copy in the layout: without it, and with the dialog closed, the click does nothing.
- A pull request from a fork is never looked up by branch name: its head branch can be `main`. It always goes through `wt switch pr:N`.
- "Re-review owed" compares commits, not dates. GitHub has no push time, and a commit's own date can be older than your review.
- A push that only merges the base branch still asks for a re-review.
- Each search stops at 30 results without saying so.
- The kit has no highlighter for plain rows, so `code.js` colours a line by itself, for Ruby, JavaScript and TypeScript, Python, YAML, JSON, shell, HCL and SQL. Any other file is shown uncoloured, and a string or comment spanning lines is coloured on its first line only. The Markdown view does not colour code at all, so `code.js` also cuts fenced blocks out of a comment for `main.js` to draw; a fence inside a quote or a list is left to the Markdown view, uncoloured.
- Pictures load from the app's folder only: authors are an initial, not their GitHub avatar.
- One look costs about 45 of GitHub's 5000 GraphQL points an hour.
- **While an action runs**, one at a time per dialog, the footer says it in the working colour (`Posting review on #12…`), the button that started it turns raised with a spinner and its verb (`Posting…`), and every other button that waits for it is dimmed; none of them can be clicked. Buttons that act at once (copy, open) keep working. A confirmation cannot be asked for meanwhile, so a failed post has to be confirmed again with two presses.
- Reply, quote reply, resolve, approve and merge are real, and so is posting an agent review. Demo rows send nothing and open no space, tab or run: the footer says so. `o` and `⇧O` still open their `example.com` address in the browser. A demo review keeps its decisions in memory only.
- What to watch in an agent run (permissions, the worktree it reuses, Submit's push): in [RECIPE-RUNS.md](RECIPE-RUNS.md), "Watch out".

## Done when

- `herdr-app check ~/.config/herdr-app/mods/prs` prints `check passed`.
- `node --test mods/prs/*.test.js` reports no failures.
- Without `config.js`, the dialog shows how to make one, the pill says `PR Inbox: no config.js`, and no program runs.
- With `{ demo: true }`, the dialog shows both groups, a selected pull request with checks and threads, and a footer listing its keys, each drawn brighter than its label, ordered by what the row most needs (`⏎` first, `j k move` last), with `? all keys` and `esc close` pinned right so a narrow window never hides it; the list ends with `Archived 1` and `Show`.
- With `{ demo: true }`, the checks line ends `Deployment review-app ↗`, and the footer lists `f check log` and `⇧O open deployment`.
- With `{ demo: "log" }`, the right column is the check log of #5: the back link `‹ #5  CI is red`, `✗ rspec` with `Open on <host>` at the right, five steps with only `Run bundle exec rspec` bright, a box headed `Last 12 of 412 lines, up to the last error` and `Copy`, the `Error:` line last and red, a long line running under the box's edge, and the footer `j k scroll · o open on <host> · y copy log · r reload log … esc back`.
- With `{ demo: "comments" }`, the right column starts at `Comments (4) · newest first`: bob's comment, alice's review with a red `✗` and `requested changes`, review-bot's review as one line ending `Expand 11 lines`, alice's comment, and the footer lists `z expand bot comments`; with `{ demo: "expanded" }` that row ends `Collapse`, its body is drawn, and the footer says `z collapse bot comments`. With `{ demo: "reply" }`, bob's box has the accent border and holds the quote box on `> Green on my side.`, and the footer says `⌘⏎ send  ·  esc discard  ·  kept if you move on`.
- The status-row pill shows two counts that match the dialog's groups.
- `r` after a failed detail loads it again without reopening the dialog.
- The demo rows of the agent runs: in [RECIPE-RUNS.md](RECIPE-RUNS.md), "Done when".
- With `GH_TOKEN=bad`, the dialog says to run `gh auth login`.
