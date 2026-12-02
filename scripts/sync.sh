#!/bin/sh
# Copy Herdr's installed new-menu into worktree-new-menu, which extends it.
# Usage, from anywhere: sh scripts/sync.sh. Run it again after a Herdr update.
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
home=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
src=$home/mods/new-menu/main.js
dest=$root/worktrees/mods/worktree-new-menu/new-menu-base.js

if [ ! -f "$src" ]; then
  echo "$src not found: worktree-new-menu extends Herdr's new-menu mod, which this herdr-app does not ship" >&2
  exit 1
fi

if cmp -s "$src" "$dest"; then
  echo "new-menu-base.js: up to date"
else
  cp "$src" "$dest"
  echo "new-menu-base.js: copied from $src"
fi

if ! grep -q 'row(id, icon, name, action' "$dest" || ! grep -q 'this.row("worktree",' "$dest"; then
  echo "new-menu no longer has row(id, icon, name, action, …) with a row \"worktree\": worktree-new-menu's New worktree… would open Herdr's own dialog. Read $src and update worktrees/mods/worktree-new-menu/main.js" >&2
  exit 1
fi

# Report when Herdr changed a mod we keep a close copy of. A warning only: a Herdr update must not block a push.
drift() {
  if [ ! -f "$home/mods/$1/main.js" ]; then
    echo "$2: no installed $1 to compare with"
    return
  fi
  n=$(diff "$home/mods/$1/main.js" "$root/worktrees/mods/$2/main.js" | grep -c '^[<>]' || true)
  if [ "$n" = "$3" ]; then
    echo "$2: Herdr's $1 plus our $3 lines"
  else
    echo "$2: $n lines differ from the installed $1, $3 are ours: Herdr changed it. Compare: diff $home/mods/$1/main.js $root/worktrees/mods/$2/main.js" >&2
  fi
}

# The numbers are our own changed lines (as `diff` counts them): change them with our lines.
drift tabs worktree-tabs 10
drift workspace-chrome worktree-chrome 4
