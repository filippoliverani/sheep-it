# Agent Limits

How much of your coding agents' plan limits is used, and when each would run out at this rate. Claude Code by default; Codex, GitHub Copilot, Antigravity and Grok when you list them. Each limit has a bar and its reset time, starting with Claude's 5-hour session and weekly limits, and a line says when it runs out if that comes before the reset. It is what `/usage` in Claude Code shows, one key away, without starting an agent. Part of sheep-it, with Work Switcher, PR Inbox and Worktree Sidebar.

![Agent Limits](preview.png)

## What you see

- **Dialog**, 460 wide and 440 high (three limits fit, each with its forecast), on the popover background.
- **Header**: "Claude limits" in 15px semibold on the left; on the right, in 11px dim, a spinner while a look runs, else when the last look worked (`Updated just now`, `Updated 12 min ago`). Close is hinted once, in the footer.
- **Problem block**, under the header when the last look failed: a raised box (radius 7) with a `!` (yellow when it passes by itself: rate limit, no connection, not answering; red when it needs you: signed out, sign-in expired, a changed answer, or a failure it does not know, whose own words are the first line over `Press r to try again.`), what happened in plain words, what to do in dim, the raw detail in dim (truncated, full text as tooltip; left out when it repeats the first line), and an accent `Try again` (a dim `Trying…` that cannot be clicked while a look runs; absent for a `config.js` problem).
- **Body**, a scrolling column, one block per limit with 14px between blocks:
  - the limit's name in 12.8px (truncated, full name as tooltip); `near limit` or `limit reached` in 11px in the level's colour; the percentage in 12.8px semibold, right-aligned in a 52px slot;
  - a 10px bar, 6px below: a raised track with an input-coloured border, filled to the percentage (held at 100) in the accent colour, yellow (`ansi3`) when near, red (`ansi1`) when reached; when the window's length is known, an even-pace tick: 2px wide, in the foreground colour, 16px tall and centred on the 10px track (it overhangs 3px above and below), at the share of the window already gone; the whole bar's tooltip reads `Even pace: 55% of the window gone · used 57.8%`, and ends `· lasts to the reset at this rate` when it does (not said at the cap, nor in the first twentieth of the window);
  - `resets Fri 04 Dec 17:10 · in 2 h 14 min · even pace 55%` in 11px dim (local time; `resetting now` once passed; nothing when the endpoint gives no time; the even pace only with a tick);
  - `runs out Fri 04 Dec 16:57 · in 2 h 1 min at this rate` in 11px yellow (`ansi3`; the bar keeps its level's colour), full sentence as tooltip, only when use at this rate reaches 100% before the reset. There is no line, and no gap, when the limit lasts to its reset, is reached, has nothing used, has no even pace, is in the first twentieth of its window, or when the forecast of an old reading already lies in the past;
  - under a per-model limit, `16% of weekly used, allowance 50%` in 11px dim.
- **Credits line** under a 1px border: `Usage credits: on` or `Usage credits: off (out of credits)` in 11.5px muted. Absent when the endpoint says nothing about credits.
- **Footer**, 28px high under a 1px border: `r refresh` and `esc close`, the key in muted and the label in dim, 11px.

All colours are the theme's.

## How it behaves

- Opening the dialog looks once, unless the last look is under 10 seconds old; then it draws what is there. `r` always looks again (not while a look runs), as does `Try again`. The dialog has no timer: closed, it asks nothing. Only the status-row copy below looks on one.
- While a look runs over rows already on screen, the rows stay and the header shows the spinner. Nothing moves.
- The first open ever shows a spinner and `Loading…` where the rows go.
- A failed look keeps the rows of the last one that worked, at 60% opacity under the problem block, and the header says how old they are. With no rows to keep, the problem block is alone.
- An account with no limits says `This account has no plan limits to show.` in dim.
- A limit is near from 80% and reached from 100%; a `severity` other than `"normal"` from the endpoint also counts as near. Over 100% the bar stays full and the number says the real value. The tag says it in words, so colour is never the only sign. Each bar announces `<name>: <percent>[, <tag>][, even pace <N>%][, runs out <time> at this rate]` to a screen reader.
- The even pace is where steady use would be by now: the share of the window gone, from the reset time and the window's length, taken at the time of the look (so a stale reading is judged at its own time). There is no tick and no words when the length is unknown (Copilot's monthly quota, an Antigravity bucket or a Grok period other than weekly, a Claude kind other than session and weekly), when the window has reset since the look, or when the time left is longer than the window. The tick only marks even use; a fill past it is a limit that runs out before its reset, and the line under the bar says when. `prs` asks before a run when a limit is well ahead of it.
- Long names truncate with a tooltip; a long credits reason wraps; six limits scroll inside the body while the header and footer stay. The dialog never resizes.
- `esc` closes. The key that opened it closes it too (`mod.open` on an open mod closes it).
- The dialog takes the keyboard when it opens, and again 600ms later.

### Status-row copy

- Props `{ "pill": true }` draw a 28px-high pill for the status row, right-aligned, 11px, on the chrome background under a 1px border, like the `prs` one.
  - For each listed agent that has a source, in list order with 12px between agents: its label in dim, a 32 by 4px bar (an input-coloured track, radius 2) and the percentage of the limit nearest its cap, rounded down so the number never says a level the limit has not reached: the highest level first (reached, near, normal), then the highest percentage, over 100 included. Bar and number are muted while normal, yellow (`ansi3`) and semibold when near, red (`ansi1`) and semibold when reached.
- The tooltip, also the accessibility label, says for each agent which limit that is, in the dialog's words, and how old the reading is: `Claude: Session (5h): 57.8%, even pace 55%, runs out Fri 04 Dec 16:57 at this rate, Updated just now · click to open`. A click opens the dialog (`mod.open`), hover takes the hover background.
- States, per agent: never looked at, the label and the spinner; a failed look with a reading kept, bar and number at 60% opacity, the problem and the reading's age in the tooltip, plus a red `!` when the problem needs you (signed out, expired, changed); a failed look with nothing kept, the label and a `!`, yellow when it passes by itself; an account with no limits, the label and `–`.
  - While a later look runs, one spinner at the left and nothing moves.
  - An agent with no source is left out; with none left the pill reads `Limits`, and its tooltip `No listed agent publishes plan usage · click to open`.
  - A broken `config.js` adds a red `!` at the left and says why in the tooltip.
- This copy looks at every listed agent when it starts, then every `refreshMs` (10 minutes; `config.js`, at least 60000) while the window is shown, never while it is hidden. A reading under 10 seconds old is not asked again, and after a rate limit an agent is skipped for two rounds and asked again on the third. It never takes the keyboard. Without this block in the layout nothing looks on a timer.
- The layout needs one block for it, beside the status bar: `{ "mod": "limits", "props": { "pill": true }, "size": { "px": 120 } }`, about 110px more per further agent. Narrower than its content, the pill is cut from the left.

### Other agents

- `agents` in a git-ignored `mods/limits/config.js` (`config.example.js` beside it) lists the agents to show, by the names `prs`'s `cli` takes: `claude`, `codex`, `opencode`, `copilot`, `agy`, `grok`. Without a `config.js` it is `["claude"]` and the dialog is the one above. A broken `config.js`, or an empty list, shows a red problem with the reason, and the dialog runs on Claude alone.
- With one agent the frame is the one above, titled `<label> limits`. With two or more the title is `Limits`, and under the header a tab strip names each agent in list order, 12px: the open one in the foreground colour, semibold, underlined 2px in the accent colour; the others dim. The first agent's tab opens. A click opens a tab; `tab` and `shift-tab` move to the next and previous, `1`–`9` open one by position; the footer gains `tab switch`. Opening a tab looks for it once its data is older than 10 seconds; a tab opened while a look runs is looked for when that look ends. `r` and `Try again` look for the open tab only.
- An agent with no usage source (opencode, which has no plan of its own, or a name the mod does not know) shows `<label> publishes no plan usage this pane can read.` where the rows go, with where its limits are in dim when the mod knows, and no `r` hint.
- Each agent's problems name its CLI and the command that signs it in.

## Built from

- One mod, `mods/limits/`. `mod.json`: `"place": "none"`, `"title": "Agent Limits"`, a dialog overlay 460 by 440, one palette entry "Agent Limits: session and weekly usage" running `mod.open {name: "limits"}`, its search `words` naming each agent.
- `usage.js`: imports only `sources.js`, with its `node --test` test beside it. Claude's `look` below lives in `sources.js` as `SOURCES.claude.look`.
  - `look(prev, { run, get, timeout, now })` (in `sources.js`) resolves to the next entry of `limits.data` and never rejects. `run` has the shape of `herdr`'s `exec`, `get` of `fetch`.
    - The token: `security find-generic-password -s "Claude Code-credentials" -w`, else `sh -c 'cat "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/.credentials.json"'`, each allowed 10 seconds, then `.claudeAiOauth.accessToken` of the JSON.
    - The request: `GET https://api.anthropic.com/api/oauth/usage` with `Authorization: Bearer <token>` and `anthropic-beta: oauth-2025-04-20`, raced against 20 seconds.
    - Names: `session` is "Session (5h)", `weekly_all` "Weekly (all models)", `weekly_scoped` "Weekly (<scope.model.display_name, else scope.surface, else scoped>)", any other kind in words (`monthly_pool` is "Monthly pool").
    - The percentage is `percent_precise`, else `percent`; a limit with neither is left out.
    - The reset is `resets_at` (ISO, its six fractional digits cut to three before parsing).
    - Credits come from `extra_usage`: `{ on: is_enabled, reason: disabled_reason }`, null when absent.
    - A share comes from the `weekly_scoped_shares` entry whose `limit_index` is the limit's index.
    - A failure keeps `prev`'s limits and sets `error.kind`: `signed-out` (no token; the endpoint is not asked), `expired` (401, 403), `rate` (429), `offline` (the request could not be made), `down` (5xx or no answer in time), `changed` (no `limits` list), `other`.
    - The token is cut out of every error detail.
  - `paceOf(limit, now)`: the share of the limit's `window` gone at `now`, 0 to 100 with one decimal, or `null`. `prs/mods/prs/review.js` holds a copy.
  - `runOutOf(limit, at)`: when the limit reaches 100% if use goes on at the window's average rate up to `at`, in epoch ms, or `null` (no pace, a pace under `MIN_PACE`, 5%, nothing used, reached, or not before the reset). `prs/mods/prs/review.js` holds a copy.
  - `viewOf(data, now, problems)` returns every string the dialog draws (each row's `pace` and `runsOut`, taken at the look's `got`): `state` (`loading`, `ready`, `empty`, `failed`), the rows, the credits line, the problem and the `Updated …` text. `problems` is the open agent's, from its source (Claude's by default). Day and month names come from two arrays, not `Intl`.
  - `due(data, now)`: whether an open should look. `pollDue(data, now, every)`: whether the status-row copy should, which after a rate limit is three rounds later.
  - `pillOf(agents, all, now)`: what the status-row copy draws, `{ parts: [{ name, label, state, percent, fill, level, problem, says }], says }`: one part per listed agent with a source, at its limit nearest the cap; `problem` is `quiet`, `loud` or null.
  - `demo(kind, now)`: built-in `limits.data` for previews and checks, keyed by agent name. Kinds `full` (also `true`), `near`, `long` (six limits, the longest strings), `empty`, `failed`, `stale` (the full rows, 12 minutes old, no connection) and `loading` (no data), each for `claude` alone; `tabs` (Claude's full rows and Codex's, one near) and `none` (opencode first, with no source, then Claude). `demoAgents(kind)` is the list a demo shows; demos never read `config.js`.
- `sources.js`: one usage source per agent name, pure, with its `node --test` test: `SOURCES[name] = { look(prev, { run, get, timeout, now }), problems: { table, quiet } }`.
  - `claude` is the `look` above.
  - `codex` pipes `initialize`, `initialized` and `account/rateLimits/read` into `codex app-server` and holds stdin open 5 s (it stops when stdin closes), one row per window (`primary`, `secondary`) of each entry of `rateLimitsByLimitId` (else of `rateLimits`), named by its length (`5 hours`, `Weekly`, `30 days`) after the entry's `limitName` when it has one
  - `copilot` runs `gh api /copilot_internal/user`, one row per quota whose `unlimited` is false (`Premium requests`: 100 minus `percent_remaining`, resetting at its `quota_reset_at`, else at `quota_reset_date_utc`)
  - `agy` runs `agy usage --json`, one row per bucket of each group in `command.data.groups` (1 minus `remaining_fraction`; the group's name, with the bucket's `window`, else its `name`, in brackets when the group has several)
  - `grok` runs `grok usage --json`, one row, `<period> (<plan>)` (`Weekly (Free)`), and none when the answer says the plan is managed by your team.
  - Each CLI is allowed 20 seconds.
  - Their CLIs read their own sign-in.
  - Each row carries `window`, its length in ms or `null`: 5 hours for Claude's session and 7 days for its weekly limits, Codex's `windowDurationMins`, 7 days for an `agy` bucket whose `window` is `weekly` and a `grok` period of `weekly`, none for Copilot.
  - The shape each CLI printed on 2026-12-16, and its failures, are the fixtures in `sources.test.js`.
  - `labelOf(name)` is the name its tab shows, `noneOf(name)` the answer for a name with no source; the labels are a copy of `prs`'s preset names (a mod cannot import another's files).
- `settings.js`: `config.agents` (default `["claude"]`) and `config.refreshMs` (default 600000; under 60000 is refused with the reason), `configure()` loading `config.js` with a dynamic `import()` in `init`; a missing file is the defaults.
- `main.js`: the view. Props `{ pill: true }` draw the status-row copy, with `demo` too. Props `{ demo: "<kind>" }` draws that demo and calls nothing; `herdr-app check` draws `stale`. It maps the view's strings to elements and holds no rule of its own.
- `herdr` functions: `exec`, `props`, `shared`, `setShared`, `closeOverlay`, `theme`, `checking`, `run` (`mod.open`), `window`. The app's `fetch`. From `gpui-base`: `v_flex`, `h_flex`, `Progress`, `ProgressTrack`, `ProgressIndicator`. The spinner is `spinner.svg`, a copy of Herdr's in the mod's folder.
- Shared state: `limits.data`, keyed by agent name, each `{ at, got, limits: [{ kind, name, percent, severity, resetsAt, share, window }], credits: { on, reason } | null, error: { kind, detail } | null }`, written only by `look()` in `main.js`, which replaces the entries it was asked for (the open agent's in the dialog, the listed agents' in the status-row copy) and keeps the others (those of agents no longer listed too). Percentages and times only. `prs` reads the entry of the CLI a run uses: the names are the contract between the two mods. A flat object from before agents were listed has no agent's key, so it reads as no data until the next look.
- Programs: `security` (macOS) or `sh` and `cat`. Claude Code signed in on this machine; for the other agents listed, `codex`, `gh`, `agy` or `grok`, signed in.
- `keys.json`: `cmd-u` opens and closes the dialog. That is a macOS key: on Linux, or where `cmd-u` is already taken, pick another key when merging it.

## Watch out

- The mod reads Claude Code's OAuth token (macOS Keychain item "Claude Code-credentials", else `~/.claude/.credentials.json`) and sends it to `api.anthropic.com` only. It stays inside `look`: it is never written to shared state, which Herdr saves to `shared.json`, nor to a toast or an error text. Every source's credential stays inside that source's `look`; the other sources never hold one, as their CLIs read their own.
- The other agents' sources are undocumented too (Codex's app-server method, GitHub's `copilot_internal` endpoint, `agy usage`, `grok usage`), each seen once on 2026-12-16. A changed answer says so and names where the CLI still shows its limits. Copilot's session and weekly bars in its `/usage` have no source found; only the premium quota shows.
- The endpoint is undocumented and can change or close without notice. A changed answer says so and points at `/usage` in Claude Code.
- The token expires; Claude Code renews it when it runs. After hours without Claude Code the dialog says the sign-in expired and keeps the last rows.
- Herdr's `exec` read the Keychain without a permission prompt on the Mac it was built on. The credentials-file path was never run on Linux.
- The forecast is an estimate: the window's average rate so far, carried on. A burst in the last minutes reads as calmer than it is, and a pause as busier. The `plugins/limits` popup does not print it.
- Near (80%) and reached (100%) are this mod's own thresholds. The endpoint's own `severity` turned `"warning"` at about 75% on a session limit: it counts as near too.
- Usage credits are shown as on or off only, though the answer also carries spend and balance.
- Opening the dialog over and over is held to one request per 10 seconds; a rate limit shows as a yellow problem.
- With the status-row copy in the layout, the mod reads the token and asks each listed agent's source every `refreshMs` while the window is shown, where before it asked only when the dialog opened. A block in a hidden column never starts.
- The pill was captured from demo data in a throwaway window. Its click, hover and tooltip, a live look on its timer and its cut at a width under its content were not driven.
- The key press, `r`, `esc`, `Try again` and the tooltips were not pressed or hovered by the agent that built it; a live open in a throwaway window was captured.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/limits` prints `check passed`, and `--print-spec` holds `ProgressIndicator`, "Session (5h)" and "No connection to api.anthropic.com." (the `stale` demo).
- `node --test mods/limits/*.test.js` reports no failures.
- With `{ demo: "full" }`, three ticks: the session's at 55%, just left of its fill's end, and the two weekly ones at 16%; each `resets` line ends `even pace N%`, with a yellow `runs out …` line under it.
- With `{ demo: "near" }`, three bars: one yellow with `near limit`, two red and full with `limit reached`, one reading `112%`.
- With `{ demo: "long" }`, the long model name ends in `…` and the body scrolls while the header and footer stay.
- Opened on a signed-in Mac, the percentages match `/usage` in Claude Code in the same minute.
- With Claude Code signed out, the dialog says to run `claude` and `/login`, and no request is sent.
- With `{ pill: true, demo: "tabs" }` in a 28px-high block, the pill reads `Claude ▬ 57%  Codex ▬ 86%`, Codex's bar and number yellow; with `demo: "near"`, `Claude ▬ 112%` in red; with `demo: "failed"`, `Claude !`.
- With `{ demo: "tabs" }`, the title is `Limits` and the strip reads `Claude  Codex`, Claude underlined; with `{ demo: "none" }`, the opencode tab says it publishes no plan usage, with no `r` hint.
