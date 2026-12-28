# New worktree (Herdr plugin)

A popup that asks for a branch in the focused pane's repo and opens its workspace. The worktree is made by [worktrunk](https://worktrunk.dev) (`wt switch`, with `--create` when the branch is new), so worktrunk's hooks run and the checkout lands where worktrunk puts it. A branch that already has a worktree is not made again: its workspace is focused, or opened when it has none. A remote's branch typed with the remote's name (`origin/feat`) is switched to by its own name; a name git would not take as typed (`-x`, `@`, `@{-1}`, `a..b`) is refused. On an error the popup shows it and waits for Enter.

Herdr's own sidebar groups each worktree's workspace under its repo, so this plugin does no grouping.

## Requirements

- Herdr 0.9.5 or later, on macOS or Linux
- node 22.15 or later
- `git` and `wt`

The plugin finds these programs on the PATH Herdr starts plugins with, and in `/opt/homebrew/bin` and `/usr/local/bin`, which it adds.

## Install

```sh
herdr plugin install filippoliverani/sheep-it/plugins/worktrees
```

The plugin imports files from elsewhere in the repository (`plugins/lib`, the `worktrees` mod's `branch.js` and the `prs` mod's `trees.js`), so it needs a whole checkout. `herdr plugin install` clones the repository, and `herdr plugin link /path/to/sheep-it/plugins/worktrees` works on a clone.

## Key

Herdr binds plugin keys in its `config.toml`:

```toml
[[keys.command]]
key = "prefix+shift+g"
type = "plugin_action"
command = "sheep-it.worktrees.new"
description = "new worktree via worktrunk"
```

`prefix+shift+g` is also Herdr's own default `new_worktree` key: change one of the two.

## worktrunk hooks (optional)

With these in `~/.config/worktrunk/config.toml`, a worktree switched to or removed from a terminal (not only from the popup) opens or closes its Herdr workspace. `herdr worktree open` focuses the workspace when one is already open, so the popup and the hook do not make two. The remove hook needs `jq`.

```toml
[post-switch]
herdr = '''
command -v herdr >/dev/null 2>&1 || exit 0
herdr worktree open --cwd {{ primary_worktree_path }} --path {{ worktree_path }} --label {{ branch }} --focus >/dev/null 2>&1 || true
'''

# pre-remove, not post-remove: by post-remove the worktree is gone and its workspace can no longer be found.
# `workspace close`, not `herdr worktree remove`: that one deletes the worktree itself, and `wt remove` then fails.
[pre-remove]
herdr = '''
command -v herdr >/dev/null 2>&1 || exit 0
ws=$(herdr worktree list --cwd {{ primary_worktree_path }} 2>/dev/null \
  | jq -r --arg p {{ worktree_path }} '.result.worktrees[]? | select(.path == $p) | .open_workspace_id // empty')
[ -n "$ws" ] && herdr workspace close "$ws" >/dev/null 2>&1
exit 0
'''
```
