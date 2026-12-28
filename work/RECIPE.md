# Work Switcher

Your Jira, Linear and GitHub tickets in one list. Each shows its pull requests, its git worktrees and the spaces open on them. Type to filter, press Enter to go there. A ticket nobody started opens a new space with an agent already on it. Part of sheep-it, with PR Inbox, Worktree Sidebar and Agent Limits.

![Work Switcher](preview.png)

## What you see

- **Dialog**, 92% of the window wide and 85% high, on the popover background.
- **Top row**: a 28px icon, the name "Work Switcher" at 15px semibold (Herdr's dialog title size, the detail title's too), then a 36px search field (placeholder `Ticket, pull request, branch, project…`) with an accent border (the look of Herdr's own picker), then the time of the last look (`Updated 2m ago`; the side panel shows the bare age), after a spinner while looking.
- **Left column**, 390px, a scrolling list by project.
  - The projects are the Jira projects, Linear teams and GitHub repos of my open assigned tickets, ordered by their tracker's place in `config.js` and then by name; each head is the tracker's mark (when the tracker gives one), then the tracker's own name for the project in the muted colour, then its key (left out when it is the name, as for a repo) and the count of its tickets in the dim one, 11px semibold, on the rows' left edge; a head after the first has 12px above it, and a list with no project (no tracker, or nothing assigned) draws no head.
  - Inside it come its tickets, sorted by that project's status order (an unlisted status last), then the pull requests and worktrees whose key names a ticket of that project that is not listed.
  - The status order is the tracker's: Linear's by state type (started, unstarted, backlog, triage, completed, cancelled) and the team's own position inside a type; Jira's by status category (in progress, to do, done) and by name inside a category; GitHub's is Open, then Closed.
  - A last head, "Other" (no count), holds pull requests and worktrees whose key names no listed project, or that have no key.
- **Scope bar**: with two groups or more ("Other" counts as a group), one row of chips above the list (under the error block), in the dialog's left column and in the side panel: "All" with the sum of the other chips' counts, then one chip per project reading its tracker's mark (when the tracker gives one), its key and its ticket count, then "Other" with its row count when it has rows.
  - 11px, 24px high, 6px corners; the chosen chip on the selected colour with foreground text, semibold, the others dim with the hover colour; the counts dim on every chip, the mark in the chip's own text colour. In the dialog a dim `⌘F next` sits at the right end.
  - The chips wrap.
  - With nothing typed, a scope leaves that group's rows. Typed text searches every project: the scope's matches first under their head, the rest under one head "In other projects".
  - A dialog opened on a row the scope would hide shows all projects for that open and does not change the stored scope.
  - Changing scope keeps the selected row when it is still listed.
  - The choice is kept across restarts and the panel and every dialog show the same one.
- **Rows**: every title starts on one edge, after a 76px key column.
  - A ticket row has its key (a GitHub issue's as `#12`, since its head names the repo; muted, the foreground colour while selected) and its summary in the foreground colour and, in the dialog only, its status as a tag at the right, 11px, cut at 96px, muted for a status the project lists and dim for one it does not, after an 8px mark for the ticket's stage: a dash (8 by 2px) in the dim colour for backlog and to do, a dot filled with ANSI yellow for started and ANSI green for done, none when the tracker gives no stage, and never a ring, which on this list says worktree (`○`) or pending CI (`◌`).
  - Under a ticket, indented to the summary's edge so they hang from it (in the side panel by 22px instead, Herdr's sidebar indent, so a branch name keeps its room at 260px), its pull requests and bare worktrees, number or branch mark then the last segment of the branch (`fix-it` for `me/fix-it`), in the muted colour; the number or mark sits in a column as wide as the widest number of a pull request listed under a ticket (32px at least, growing when a number needs more), so every branch under a ticket starts on one edge, whatever is filtered out.
  - A pull request or worktree with no ticket puts its number or branch mark in the key column and its title in the foreground colour (muted for a draft), a pull request's repo dim before it (`shop ·`).
  - A mark at the row's right end says where it lives: `●` a space is open on it (the foreground colour when it is the active space, else the accent), `○` (dim) a worktree exists with no space; with neither it takes no room.
  - A ticket with rows under it has no mark of its own: they carry it.
  - Pull request rows end, before the mark, with the author of someone else's pull request (dim, 11px, cut at 96px), `draft` (dim, 11px) on a draft, the review state (11px, dialog only: `approved` green, `changes` red, `needs review` dim) and the CI state (`✓` green, `✗` red, `◌` yellow).
  - So the last thing on every row (the mark, else the CI state, else the status) ends on one right edge, 12px from the column's, where the scope bar's `⌘F next` ends too.
- **Right column**: the selected row.
  - For a ticket, its summary as the title at 15px with its tracker's mark (14px) and its key (`#12` for an issue) at the right in the dim colour, then its project, type, priority and status.
    - Then a row of buttons whose labels are actions: the main action (what Enter does, filled; "Start with <agent> in…" on a ticket nobody started when there are several checkouts), New session (left out when the main action already starts the ticket or opens its tracker page), Read in PR Inbox (on a pull request, when the `prs` mod is installed) and Open in <tracker> ("Open in Jira": the tracker's `name`, else "browser"; always "Open in browser" on a pull request), which is left out when the main action opens that same page; when `config.js` lists several local checkouts, "New session in" and one button per checkout in place of New session, none filled.
    - While a start is armed on that ticket, a vertical list under the label "Start in" replaces those buttons: one 26px line per checkout, 12px, 6px corners, the armed one on the selected colour with a `›` before it and a dim `⏎` at its right, the others with the hover colour.
    - Under them "Move to" and one button per other status of the ticket's project.
    - Below, scrolling: a dim "Loading…" while the ticket is read, or in red `Could not load this ticket: <first line> · ⌘R tries again`, then its description rendered as Markdown (a dim "No description." when it has none), then, when it has comments, a rule and a dim 11.5px line naming them and their order (`Comments (3) · newest first`; `Comments (1)` for one; `Comments · newest 50 of 80` when the tracker gives a total above the count read), then one box per comment, newest first, drawn as `prs` draws a conversation comment: an 8px-rounded bordered box whose 32px raised header has the author's initial in a 20px circle, the name in semibold and a dim `commented 2d ago` (`just now` under an hour, then hours, days, weeks, and past 8 weeks `commented on 2026-01-03`), over the comment's Markdown.
    - Last, when the tracker holds more than were read, a dim line `Only 50 comments are shown: the rest are in Jira.`.
  - For a pull request, its title with `#number` at the right, then repo, branch, `by <author>` on someone else's, `draft` and the review state, then where it lives (`● open in space “<name>”`, `○ worktree without a space` or `no worktree yet`), and the same buttons.
  - For a bare worktree, its branch as the title, then repo, path and where it lives.
  - A pull request is read and acted on in the `prs` mod, not here.
  - The mouse selects the title, the facts line, the description, the comments and a load error, and `⌘C` copies the selection; they keep their size, weight and colour.
  - A click on the key or `#number` copies it whole: it has a hand pointer, a hover background and a `Copy ABC-1` tooltip, and the footer says `Copied ABC-1` until the next key. An issue's copies as `acme/shop#12`. List rows cannot be selected.
- **Errors**: a source that failed is named in a block above the list, on the raised colour; it keeps its last rows. The error block says what happened and what to do per source (`Jira: not signed in.` and the command to run), merges sources that fail the same way (`GitHub, Jira: no connection.`), and keeps a message it does not know whole. Under a known failure the program's own line stays, dim and cut to one line. The `!` is yellow for what passes by itself (no connection, not answering, rate limit), red otherwise. `Copy` and `Try again` in the error block: `Copy` puts the command a remedy names on the clipboard, `Try again` does what `⌘R` does (a dim `Trying…` that cannot be clicked while a look runs).
- **Empty list**: the list column says why: still loading, nothing matches the filter, or nothing assigned and nothing open.
- **Footer**, one dim line: the keys, and a legend for the two marks (`● space open   ○ worktree only`). A question it asks is ANSI yellow, and work in progress (`Opening #7…`, `Moving ABC-1 to Done…`) is in the working colour.
- **As a side panel** (props `{ "panel": true }`): the list alone under a 34px header with an 18px icon, "Work Switcher", and `Refresh` (what `⌘R` does) and `Open` (the dialog) buttons. It shows no stage mark, status or review state.

All colours are the theme's.

## How it behaves

### What owns what

A ticket owns the pull requests whose title or branch names its key, the worktrees whose branch names it (one a pull request already holds excepted), and a space whose name starts with its key. Nobody writes a GitHub issue's key in a branch or a title, so an issue owns instead the pull requests that close it ("Closes #12", as GitHub records it; the first 5 a pull request closes) and the pull requests and worktrees of its own repo whose branch starts with its number (`12-fix-cart` or `me/12-fix-cart`, as GitHub's "Create a branch" names one), only while the issue is in the list; a Jira or Linear key in the title or branch wins over both. A pull request owns the worktree on its branch in its repo; a pull request from a fork owns none. A worktree owns the space whose first terminal is inside it.

### Keys

| Key | Does |
|---|---|
| typing | filter, ignoring case: a ticket by key, summary, status, type or project; a pull request by title, branch, repo, `#number`, key or author; a worktree by branch or repo. A ticket that matches brings its branches along; a branch that matches brings its ticket, without the ticket's other branches; a project's name or key leaves that project |
| `↑` `↓`, `Ctrl+J` `Ctrl+K` | move |
| `⌘K` | close: the key that opened the dialog |
| `⏎` | go (see below) |
| `⌘O` | open the ticket or pull request in the browser |
| `⌘G` | open the selected pull request in the `prs` mod's dialog |
| `⌘N` | start the selected ticket |
| `⌘R` | look again, read every project's name and statuses again, and read the selected ticket again |
| `⌘F` / `⇧⌘F` | the next / previous scope: All, each project, Other (with two groups or more) |
| `⌥↓` / `⌥↑` | the first row of the next / previous group |
| `⏎` or a second click, with a move armed | move the ticket |
| `↑` `↓`, with a start armed | arm the start on the previous or next checkout |
| `⏎`, with a start armed | start the ticket in the armed checkout |
| `esc` | cancel an armed move or start, else clear the search field's text, else close |

Off macOS, `⌘` is `Ctrl`: the mod takes either, and the footer names the one for the platform. The footer draws each key brighter than its label, in order of need (`⏎ go`, `⌘N new session`, `⌘G pull request` when `prs` is installed, `⌘O` with the selected ticket's tracker name (`⌘O Jira`), else `⌘O browser`, `⌘F next project` with two scopes or more, `⌘R refresh`, `↑↓ move`); a key that does not fit is left out whole from the end, never cut; the legend and `esc close` are pinned right and never clipped. A question the footer asks reads `<question>  ·  <keys that answer it>  ·  esc cancel` (`Move ABC-1 to Done?  ·  ⏎ confirm  ·  click again  ·  esc cancel`), as in `prs`. `⌘K` is the exception: it closes only with the platform key itself, since `Ctrl+K` moves.

### Enter, and starting a ticket

Enter goes to the space on that row.

- With no space, it opens one on the worktree, named `<key> <branch's last segment>`, or selects a space already inside it.
- With no worktree, it makes one first with `wt switch pr:N`, so worktrunk's hooks run.
- On a ticket with rows under it, Enter acts on the first of them with a space, else (when the ticket has no space of its own) the first with a worktree, else the first.
- A pull request of a repo with no local checkout opens in the browser.
- A ticket nobody started opens a space on the first repo of `config.js`, named after the ticket, running the configured agent with its tracker's first message, else the shared one; when `config.js` lists no local checkout, it opens the ticket's tracker page instead, and `⌘N` only says `config.js lists no local checkout.` in a toast.
- A GitHub issue starts in a checkout of its own repo only (`homesFor` in `rows.js`, by the `owner/name` of `origin`, ignoring case): the others are not offered, and with none listed Enter opens the issue in the browser and `⌘N` says `config.js lists no checkout of acme/shop.`.
- With several checkouts to start in, Enter, `⌘N` and the main button ("Start with <agent> in…") arm a start instead, on the checkout last used for that ticket's project, else the first: the "Start in" list shows it and the footer reads `Start ABC-2 in <repo>?  ·  ⏎ start  ·  ↑↓ other repo  ·  esc cancel`; `↑`/`↓` move it through the checkouts, wrapping, Enter starts, Escape cancels without closing, and any other key cancels.
- A click on a line of "Start in" or on a checkout's button under "New session in" starts there at once.
- With several checkouts, no agent starts before the person has seen the checkout named. With one, Enter and `⌘N` start in it at once.

### Clicks, and opening on a row or a place

- In the panel a single click goes, except on a ticket nobody started, which opens the dialog on it; in the dialog a click selects and a second click goes.
- A right click on a row, in either, opens a dialog on it.
- A dialog opened on a row (props `{ select }`, the row's id: `t:<key>`, `p:<pull request url>` or `w:<worktree path>`) selects it and scrolls to it.
- A dialog opened on a place (props `{ at: { path, space } }`, a folder in a worktree (its top folder or one below it) and a space id, either may be null) opens on the ticket whose space or worktree that is, else on the pull request or worktree row that holds the folder, scrolled to and on all projects if the stored scope hides it; with no row it keeps the first row and the footer says `Nothing in Work Switcher for this space` until the next key or typed letter.
- The place is resolved once: at once when the stored look holds it, else when the running look is in. So a later look does not move the selection; `landingAt` and `rowAt` in `rows.js` decide, for the `work` plugin too.
- With `alone: true` beside `at` or `select`, the dialog is the right column only, with no header, search box or list: the keys that move between rows or projects do nothing and leave the footer, `⏎` acts on the row shown, a ticket's pull requests and worktrees are listed in a box under its buttons (a click reads the pull request alone in `prs`, or goes to the worktree when the row has none or `prs` is missing), `⌘G` reads the ticket's first pull request and is in the footer only when there is one, and while the place is being resolved it says `Looking for this space’s ticket…` (`This row left Work Switcher.` once its row is gone, or for a `select` that is not listed); with `at` and no row it closes and a toast says `Nothing in Work Switcher for this space`.
- The opener gives it a narrower dialog (0.6 of the window's width).
- Demo mode and the panel ignore `at`; in demo mode `alone` shows the first row.

### When it looks

An open copy looks again every `refreshMs` while the window is visible, and not while it is hidden; a look another copy stored within 90% of that period counts, so a panel and a dialog do not both look. Opening a copy looks unless the stored look is under 30 seconds old. Looks can overlap (the timer, `⌘R`, after a worktree is made, after a move): a look never replaces one that started after it. A look still running after 3 minutes no longer holds back the next one, since Herdr's `fetch` has no timeout.

## Built from

- One mod, `mods/work/`. `mod.json`: `"place": "none"`, a dialog overlay, one palette entry running `mod.open {name: "work"}`.
- `main.js`: the view, in both shapes. Props `{ panel: true }` is the list alone; props `{ demo: true }` shows built-in rows with the default settings and calls nothing: Enter and `⌘G` do nothing there.
- `settings.js`: the settings, `config.js` over defaults. `init()` loads `config.js` with `configure()`, a dynamic `import()` (Herdr allows no top-level `await`), so the mod loads without one. With its `node --test` test.
- `data.js`: tickets from each tracker in `config.js` (a tracker that fails keeps its last tickets and its error is shown), my pull requests (50 at most) and the others' through two `gh api graphql` searches, the second only when a tracker is set, worktrees through `git worktree list --porcelain` in each repo of `config.js` (the main checkout, prunable worktrees and those with no branch checked out left out; a repo whose `origin` cannot be read is skipped), whose `owner/name` is the last two path segments of its `origin` URL (any host, an SSH alias too).
  - A pull request's worktree is found by `worktreeFor`, the same as in `prs`.
  - A project's name and statuses are read through its tracker's `projects(keys)` when the project is first seen, when its entry is 24 hours old and on `⌘R`; the other looks reuse the entry.
  - The look is `{ v: 3, at, started, trackers, projects: [{ key, name, statuses, tracker, at }], keys, tickets: [{ …, project, tracker }], prs, repos: [{ path, slug }], trees, errors }`: `projects` lists only projects with a ticket, `keys` every project key ever discovered, `tracker` an index in `config.js`'s `trackers`, `trackers` their names in that order, `started` when the look began.
  - A look that has projects to read is stored twice: first with tickets, pull requests and worktrees and `reading: true`, an unread project named by its key; then complete.
  - "Move to" is not offered from a look with `reading`.
  - An older look, or one made with other trackers or the same in another order, is not drawn and is replaced at once (`freshLook` in `rows.js`).
- `busy.js`, with its test: `buttonOf`, what a button shows while an action runs; the same file is in `prs`.
- `numbers.js`, with its test: `numberWidth`, the width of a list's number column; the same file is in `prs`.
- `problems.js`: the classes of a failed source, with its test; the same file is in `prs`. Who a program is and how to sign in again come from `SOURCES` in `data.js`: `gh`, and each tracker module's exported `source`.
- `trees.js`: the worktree a pull request is on, from `git worktree list --porcelain`, with its test; the same file is in `prs`.
- `rows.js`: the join, the filter, the scope rules (`scopesOf`, `scopeFor`, `jump`), the ticket a pull request or worktree names (`ticketOn`), a key's project and its short form (`projectIn`, `shortKey`), the row a place belongs to (`rowAt`: a ticket over its own pull request or worktree row; `landingAt`: that row, or wait for a look, or nothing), the key pattern built from the project keys, which projects a look reads, a repo's `owner/name` (`repoSlugOf`) and whether a stored look is usable (`freshLook`), as plain functions with a `node --test` test beside them. It imports neither `herdr` nor `gpui-kit`.
- `plain.js`: `html(text)`, a text escaped for a `TextView.html` (`&`, `<`, `>`, and a run of spaces kept as wide as written), so a title is shown as written and can be selected; with its test. The same file is in `prs`.
- `comments.js`: `ticketView(parts)` turns what a tracker's `parts(key)` read into what the mod draws, `{ description, heading, comments, note, md }`: the comments newest first with an `id` each (time and author, `#2` on a repeat), the heading and the cut-off note as plain text, and `md`, the whole ticket as one Markdown text (`ticketMd`), which the plugin prints; `ticketDetail` in `data.js` returns it, or for a tracker with only `detail`, `detailView(md)`: `{ description: md, md }`. `when(iso)` is a comment's age for its byline. `commentsMd(comments, { total, more }, who)`, a ticket's comments (`{ author, at, body }`, the body already Markdown) as Markdown for the three trackers: newest first by their time, under a heading that says so (`### Comments (3) · newest first`, `### Comments (1)` for one; `### Comments · newest N of T` when the tracker's `total` is above the count read, as in `prs`), and when `more` is true (by default, when `total` is above the count read) a last line `Only N comments are shown: the rest are in <who>.`, N being the count read. It imports nothing and has its `node --test` test beside it.
- `jira.js`: `jira({ jql, url, startTask })`, the tracker for Jira. `tickets()` runs `acli jira workitem search --jql … --limit 50 --json`, `parts(key)` gives `{ description, comments, total, who }` for the mod and `detail(key)` the same as one Markdown text (`ticketMd`); it runs `acli jira workitem view` and turns Jira's document format into Markdown (`adf.js`, with its test), the comments through `commentsMd` with the answer's `total`, so a cut-off list says `newest N of T` (Jira's embedded `comment` field keeps the latest 5000; `acli jira workitem comment list --order -created` pins that end too but gives no dates and a plain-text body), `transition(key, status)` runs `acli jira workitem transition --key … --status … --yes`, `url(key)` is `<url>/browse/<key>`. A ticket's project is its key up to the last `-`. `projects(keys)` runs, per key, `acli jira project view --key … --json` for the name and `acli jira workitem search --jql 'project = "<key>" AND updated >= -30d ORDER BY updated DESC' --fields key,status --limit 50 --json` for the statuses, ordered by `statuses.js` (with its test).
- `linear.js`: `linear({ workspace, token, startTask, fetch })`, the tracker for Linear (`fetch` defaults to the global one; the test passes a fake), through `fetch` to `https://api.linear.app/graphql` with the key bare in `Authorization`. `tickets()` asks `viewer.assignedIssues` (state type not `completed` or `canceled`, newest update first, 50 at most); `parts(key)` gives `{ description, comments, more, who }` for the mod and `detail(key)` the same as one Markdown text (`ticketMd`); it reads the issue's description and comments, already Markdown, the comments through `commentsMd`, asked as `comments(first: 50, orderBy: createdAt)` (Linear pages newest first, so `first` is the newest end and `last` the oldest) and cut off when `pageInfo.hasNextPage`, which gives no total; `transition(key, status)` finds the team's state with that name, ignoring case, and sends `issueUpdate` with its id; `url(key)` is `https://linear.app/<workspace>/issue/<key>`. A ticket's project is its team's key; `projects(keys)` asks `teams(filter: { key: { in: keys } })` for each team's name and states, and sends nothing for no key. It imports only `statuses.js` and `comments.js`, has its `node --test` test beside it, and throws a failed call, a lost connection or an empty answer too, as `linear: …` (a status its team lacks, a move Linear did not make and an error of your `token` function keep their own words). `token` is a function returning a personal API key.
- `github.js`: `github({ search, startTask })`, the tracker for GitHub issues, over `issues.js` (the questions it asks and how the answers read, pure, with its `node --test` test). `tickets()` runs one `gh api graphql` search (`is:issue is:open assignee:@me archived:false sort:updated-desc` unless `search` replaces it, 50 at most; pull requests a search finds are left out), `projects(keys)` runs nothing (a repo is named by its `owner/name`, its statuses are `Open` and `Closed`), `parts(key)` reads the body and the latest 50 comments, `transition(key, status)` runs `gh issue close <N> -R <owner>/<name>` for `Closed` and `gh issue reopen` for `Open` (offered on a closed issue, which only a `search` of yours lists), and refuses any other status, `url(key)` is the issue's page. An issue's type is its GitHub issue type, if any, and it has no priority. It is for this mod only: the `work` plugin's list cuts an issue's key before its number, its `$ticket` token does not read an issue from a branch, and it starts one in any checkout.
- `herdr` functions: `spaces`, `panes`, `run` (`space.new`, `space.select`), `exec`, `theme`, `props`, `shared`, `setShared`, `openOverlay`, `closeOverlay`, `notify`, `checking`, `window`, `appHome`.
- Shared state: `work.data`, one look read by every copy. The `worktree-support` sidebar reads it to show the ticket key of a worktree's pull request, and `worktree-actions` to know that this mod runs. `work.filter`, the scope: a project key, `""` for Other, or null, persisted by Herdr, written by `work` only and read by every copy; ignored while it names no listed group (and left stored, so it applies again when the project returns), and never read or written in demo mode. `work.repos`, `{ <project key>: <checkout path> }`: written by `work` on every start outside demo mode, read when a start is armed, ignored when the path is no longer in `config.js`.
- Programs: `gh` (logged in; with `github()` it also closes or reopens an issue, `gh issue close` and `gh issue reopen`, on a confirmed move), `git`, `wt` (worktrunk), and `acli` (logged in) only when a tracker is `jira`. Linear needs no program, only the key.
- `keys.json`: `cmd-k` opens the dialog. That is a macOS key: on Linux, or where `cmd-k` is already taken, pick another key when merging it.
- For the side panel, a layout block `{ "mod": "work", "props": { "panel": true } }`.

## Watch out

- The mod starts its first look from a `cx.timer.after(0, …)`, never straight from `init()`: opened from a menu that closes itself (`worktree-actions` does), a look started in `init()` is cancelled with the menu, its promise never settles, and the dialog stays on the old rows. The details of a row wait for that timer too: a request made by the first draw is lost the same way.
- `config.js` is not in the repo. Without it the dialog and the side panel say to copy `config.example.js` to `config.js` in the mod's folder, and nothing runs: no program, no timer. Saving `config.js` reloads the mod. A `config.js` that fails to load shows its error under the same message.
- Settings are `{ trackers, repos, agent, startTask, refreshMs }`, defaulting to `[]`, `[]`, `["claude"]` (the argv of the agent a start runs), `"Start work on {key}"` (the first message, `{key}` replaced by the ticket's key) and `120000`. Nothing about a project is configured: projects, their names, their statuses and the ticket-key pattern come from the trackers. With no `trackers` no program is called for tickets and the list shows pull requests and worktrees only, with no head over them.
- A tracker is an object in `config.js`'s `trackers`:
  - `tickets()` returns `[{ key, summary, status, stage, type, priority, project }]` (`key`: `PROJECT-N`, or `owner/repo#N` for an issue, drawn `#N` in the list; `project`: the key of its Jira project or Linear team, or a GitHub repo's `owner/name`; `stage`, optional: `backlog`, `todo`, `started` or `done`, from Jira's status category, Linear's state type or whether the issue is open)
  - `projects(keys)` returns `[{ key, name, statuses }]` with the statuses in list order.
  - `parts(key)` returns `{ description, comments: [{ author, at, body }], total, more, who }` (Markdown bodies; `total` or `more` optional), which the mod draws through `ticketView`.
  - `detail(key)` returns the same as one Markdown text, used only when a tracker has no `parts` and drawn whole in the description's place (`detailView`).
  - `transition(key, status)` throws when the ticket did not move.
  - `url(key)` returns the ticket's page.
  - `startTask` replaces the shared first message for its tickets.
  - `name` names the tracker on the open button and the `⌘O` hint.
  - `icon` is the path of an SVG under `mods/work/` drawn as its mark, tinted with the text beside it (`jira()`, `linear()` and `github()` give theirs).
  - A tracker module also exports `source`, unless its program is already in `SOURCES`, as `gh` is: `{ program, who, command }` or `{ program, who, hint }`: the prefix of its errors, its name, and how to sign in again; `data.js` lists it in `SOURCES`.
  - Only `tickets` is required: without `projects`, or when it fails, a project keeps the name and statuses last read; with none, it is named by its key, its statuses are those on its tickets in the order met, and the next look asks again (a failure is shown in the error block); without `transition` a ticket shows no move buttons, without `url` no Open in … button, without `name` the button says "browser", without `icon` no mark and no space for one.
  - `main.js` never names a tracker, and `data.js` only in `SOURCES` and in the demo's two stand-ins, which give the demo its marks.
  - Project keys are assumed unique across trackers.
  - Changing or reordering `trackers` discards the stored look; two trackers of the same name swapped are not noticed.
- Jira's status list is a sample: the statuses of the project's 50 most recently updated items of the last 30 days, ordered by category and by name, because `acli` does not expose a project's workflow. A status no recent item is in is not offered until one is.
- A project is listed only while it has an open ticket assigned to me. Its key stays recognised afterwards (`keys` in the look), so a pull request naming it keeps its ticket key (a GitHub repo's does not: an issue is matched only while it is listed); on a fresh install a project never seen with an open ticket is not recognised.
- Worktrees are never made with `git worktree add`: worktrunk's hooks would not run. Ask `git worktree list` first and reuse one that exists.
- My own open pull requests are listed, and under each of my tickets the open pull requests by others that belong to it (see "What owns what"), in the repos of `config.js`'s checkouts (the 100 most recently updated; found with one more search, `-author:@me`, and matched by `linkedTo` in `rows.js`). They carry `linked: true` in the look. A review someone asks of me is in the `prs` mod; a worktree on someone else's pull request shows under the project its branch names, else under Other.
- `⌘G` and the Read in PR Inbox button need the `prs` mod: they show once shared `prs.data` exists, which that mod writes on its first look. They open it with `openOverlay({ mod: "prs", …, props: { select: <url> } })`. Without it a pull request is read in the browser.
- A pull request from a fork is never looked up by branch name; it goes through `wt switch pr:N`.
- Epics are left out by the example `jql`: they are not worked on directly.
- Each tracker's ticket search stops at 50, and so does the search for my own pull requests.
- The Linear key is never written in `config.js`: `config.js` gives a function that runs a command printing it (the example's `secret`). The mod reaches the network when a tracker is `linear`. Linear lists issues assigned to me that are not completed or cancelled, 50 at most; it has no issue type.
- A start with several checkouts is armed like a move: one press arms, a second starts; arming a start cancels an armed move and the other way round.
- **While an action runs**, one at a time per dialog, the footer says it in the working colour (`Moving ABC-1 to Done…`), the button that started it turns raised with a spinner and its verb (`Moving…`), and every other button that waits for it is dimmed; none of them can be clicked. Buttons that act at once (New session, Read in PR Inbox, open in browser) keep working.
- Moving a ticket to another status is real. The first press on a status arms it: the button reads `Confirm <status>` and the footer asks. Enter or a second click on that button confirms; Escape cancels without closing; typing or moving the selection cancels too.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/work` prints `check passed`.
- `node --test mods/work/*.test.js` reports no failures.
- Without `config.js`, the dialog and the side panel show how to make one, and no program runs.
- With `{ demo: true }`, the dialog shows the heads "Acme ABC 2" with the Jira mark, "Internal DEF 1" with the Linear mark and "Other" with none, a ticket with its pull request indented under it and its status at the right, and the chips "All 6", "ABC 2", "DEF 1" and "Other 3" above the list.
- Typing part of a ticket key leaves that ticket and its branches.
- Enter on a row with `●` selects that space and closes the dialog.
- With `{ panel: true }`, the list shows without the search field or the right column.
- Opened with `{ at }` on a worktree whose branch names a listed ticket, that ticket is selected.
