# sheep-it

Mods for the Herdr desktop app, and four plugins for the Herdr terminal multiplexer (`plugins/work`, `plugins/prs`, `plugins/worktrees`, `plugins/limits`, sharing `plugins/lib`) that run the mods' files in the terminal. The mods are in four packages in Herdr's sharing format: `work/`, `prs/`, `worktrees/` and `limits/`, each with `mods/<name>/`, a `RECIPE.md`, a `preview.png` and an optional `keys.json`. `README.md` lists what each one does.

## Read first

- `~/.config/herdr-app/AGENTS.md` is the app's own guide and is rewritten on every start to match the installed version. Read its "Mods" section before editing a mod. It wins over this file and over memory when they disagree.
- `~/.config/herdr-app/AGENTS.local.md` describes this machine's layout, keys and how the mods are wired together.
- Types: `~/.config/herdr-app/gpui-kit.d.ts` (elements) and `herdr.d.ts` (app data and commands). The `gpui-kit.d.ts` and `jsconfig.json` inside each mod folder are written by the app: never edit them.

## Where the code runs

Each `<package>/mods/<name>/` folder is symlinked into `~/.config/herdr-app/mods/<name>`, so asset paths in code stay `mods/<name>/…`. Saving a file reloads the mod in the running app, so a half-finished save is live. The plugins are linked with `herdr plugin link`.

## Done means

Run both after every change, and report the output:

```sh
sh scripts/sync.sh   # once per checkout and after a Herdr update
herdr-app check ~/.config/herdr-app/mods/<name>   # pass: "check passed", exit 0; once per mod touched
node --test prs/mods/prs/*.test.js work/mods/work/*.test.js worktrees/mods/worktree-new/*.test.js limits/mods/limits/*.test.js plugins/lib/*.test.mjs plugins/*/*.test.mjs scripts/*.test.mjs   # pass: fail 0
```

`sh scripts/check.sh` runs all of it for every mod; CI cannot run `herdr-app check`, so this script is the only place every mod is checked.

`sh scripts/preview.sh <mod> <package>/preview.png` retakes a preview: the mod alone, from its demo rows, in a throwaway window, 1600px wide. Look at the picture before committing it.

`herdr-app check` renders only the first frame from demo data. It does not press keys, run later async states or call GitHub. For anything a check cannot reach, look at the app (`herdr-app shot file.png`, `herdr-app status` for errors) or say plainly that it was not verified. The repo has no linter; use `node --check <file>` for syntax and `sh -n <file>` for the `.sh` files in `plugins/lib` and `scripts`. `.github/workflows/ci.yml` runs zizmor on the workflows (actions pinned by commit SHA, `persist-credentials: false`; run `zizmor .github/` locally after editing one), the tests, both syntax checks and `shellcheck` on every push, and that `problems.js`, `trees.js`, `plain.js` and their tests are the same files in `prs` and `work`; it cannot run `herdr-app check`. `.github/dependabot.yml` keeps those action pins current, and GitHub's CodeQL default setup, secret scanning and push protection run outside the repo, in its settings. `tsc -p <mod>/jsconfig.json` is not a gate: Herdr's type files give `theme()` colours and `shared()` types the mods cannot satisfy, so it reports errors on correct code, Herdr's own included.

## Conventions here

- **A mod cannot import another mod's files**: `herdr-app check` rejects a path that leaves the mod folder, symlinks included. Helpers shared by `work` and `prs` (`treeOn`, `worktreeFor` with the `wt switch pr:N` sequence, `spaceAt`, `out`, `configure`, `plain()`, `copyable()`, and `problems.js`, `trees.js` and `plain.js` with their tests, identical in both: `cmp` them) are copies. `problems.js` names no program itself: each mod passes its `SOURCES` from `data.js`. A fix in one needs the same fix in the other.
- **Mods talk through shared state only**: `work` writes `work.data`, `work.filter` and `work.repos`, `prs` writes `prs.data`, `prs.opened`, `prs.shown` and `prs.archived`. `worktree-support` reads `work.data`. `worktree-tabs` and `worktree-actions` read `work.data` and `prs.data` only to know those mods run, and open `work` and `prs` on a place's details with props `{ at: { path, space }, alone: true }` (the menu sends `prs` `{ select: <url>, alone: true }`). `work` sends a pull request to `prs` by opening it with props `{ select: <url> }`, and reads `prs.data` only to know that `prs` is installed. Keep one writer per key; in `prs`, `look()` in `main.js` writes `prs.data`, the dialog's `init()` and `close()` write `prs.opened`, the dialog's command handler writes `prs.shown`, and the dialog's `archive()` writes `prs.archived`. `limits` writes `limits.data` (its `look()` in `main.js`).
- **Pure logic lives in its own file with a test beside it** (`needs.js`, `trees.js`, `details.js`, `code.js`, `problems.js`, `plain.js` and `settings.js` in `prs`, `rows.js`, `trees.js`, `adf.js`, `comments.js`, `linear.js`, `statuses.js`, `problems.js`, `plain.js` and `settings.js` in `work`, `branch.js` in `worktree-new`, `usage.js` in `limits`). A file that imports `herdr` or `gpui-kit` cannot load under node, so put a rule you want tested in a file that imports neither. New rule: failing test first.
- **`config.js` is git-ignored** in `work` and `prs` because it names a client's issue tracker, repos and local paths. Never commit it or copy its values into tracked files, tests, comments or examples: `node scripts/leaks.mjs` (run by `scripts/check.sh`) fails when a name in it (a key, a string with no space and its pieces, or an upper-case code such as a ticket prefix inside prose) that the `config.example.js` files lack is in a file git would commit, naming the file but never the name. Other words of prose, such as an agent prompt's, are not checked; a public word goes in `.git/info/leaks-allow`. When you add or rename a setting, update `config.example.js` and the defaults in `settings.js` in the same change. A fresh install has no `config.js`, so nothing imports it statically: `init()` loads it with `configure()` from `settings.js` (a dynamic `import()`; Herdr allows no top-level `await`), and until it loads the mod runs nothing and says how to make one. Read settings from `settings.js`'s `config`, inside functions, never at module top level.
- **The Claude token stays inside `look` in `usage.js`**: never in shared state, a log, a toast or an error text.
- **Worktrees go through worktrunk** (`wt switch`, `--format json` for the path), never `git worktree add`, so worktrunk's hooks run. Ask `git worktree list` first and reuse a worktree that exists.
- **A fork PR is never looked up by branch name**: its head branch name does not identify the local branch. Send it to `wt switch pr:N`.
- **Guard `init()` with `if (demo()) return;`** before any `exec`, timer or fetch, and return the built-in rows (`DEMO`) instead of live data. `demo()` is true during `herdr-app check` and with props `{ demo: true }`, which is how previews are taken without real data. Demo rows use the defaults in `settings.js` and never read `config.js`. `worktree-support` does the same with the rows in its `demo.js`.
- **Colours come from `theme()`**, read inside `render`. No hex or `rgb()` literals in `work`, `prs`, `limits`, `worktree-new` or `worktree-actions`.
- **Poll gently.** A timer runs while the window is hidden; guard it with `window()?.visible`, as `work` does. The one exception is the `prs` status-row copy (props `{ badge: true }`), which must alert while hidden and is the only copy that polls.
- **Keep `RECIPE.md` true.** It is the brief another agent builds the package from. When behaviour, keys, props or a limit changes, change the recipe in the same commit.
- **Nothing setup-specific in tracked files**: no real ticket prefixes, org or repo names, or local paths, in code, demo rows, tests, examples or recipes. Use `ABC-1`, `acme/shop`, `example.com`.
- **The three clones** (`worktree-support` from `spaces`, `worktree-tabs` from `tabs`, `worktree-chrome` from `workspace-chrome`; see `cloned_from` in each `mod.json`) stay as close to their source as possible. Change only what the worktree workflow needs, so they can be re-cloned when Herdr updates the original. Their hard-coded colours and timers are Herdr's. They are Apache-2.0 derivatives: keep the change note at the top of each file, and update `NOTICE` when what they change does.
- **Extend a shipped mod before cloning it**: when the change fits in a method the shipped class already has, subclass a git-ignored copy of the installed file (`worktree-new-menu` over `new-menu-base.js`, copied by `sh scripts/sync.sh`) and call `super`. Clone only when the change sits inside `render`.
- **Writes to GitHub and the issue tracker are real** (reply, resolve, approve, merge, ticket transitions). Do not trigger them to test; use read-only calls, or ask for a scratch PR.

## Plugins

- **The seam is the `herdr` module.** The app provides it to the mods; `plugins/lib/herdr.mjs` provides `exec` to the plugins, and `plugins/lib/register.mjs` (loaded with `node --import`) resolves `herdr` to it and a `config.js`'s `./x.js` imports to the mod folder. Behind that seam the mods' `data.js`, `settings.js` and rule files run unchanged.
- **Plugins import the mods' files, never the reverse**, as `../../<package>/mods/<name>/<file>.js`. A mod file a plugin imports must keep importing only `herdr` and its own siblings: an import of `gpui-kit` or another app-only function breaks the plugin. The plugin tests import those files, so CI catches it.
- **One writer per state file**, as with the mods' shared keys. Each is a JSON file in the plugin's state dir: in `prs`, `look.mjs` writes `data.json` and `view.mjs` writes `opened.json`, `archived.json`, `view.json` (the popup's own state) and the `detail-*` cache; in `work`, `look.mjs` writes `data.json` and `view.mjs` writes `filter.json`, `repos.json`, `view.json` and the `ticket-*` cache, plus `handoff.json`, which the popup sets and the `--handoff` action (`handOn`) clears. Two files are not JSON: `last-look`, the stamp `tick.sh` and each `look.mjs` `run()` touch, and `look.lock`, the directory `state.locked()` makes, holding its taker's pid.
- **Writes are real** here too: the `prs` popup replies, resolves, approves and merges, and the `work` picker moves tickets and starts agents. Tests pass fakes for every writer; manual checks run in an isolated Herdr (`memory/context/herdr-tui-facts.md`, if you have it), never against the person's own session.
- Requirements at runtime: node 22.15 or later (`module.registerHooks`) and fzf 0.59 or later. Event hooks go through `plugins/lib/tick.sh` and every other node command through `plugins/lib/node.sh`, both POSIX `sh` and both adding `/opt/homebrew/bin` and `/usr/local/bin` to Herdr's possibly minimal PATH: keep them portable across BSD and GNU userland (`stat`, `date` differ).
