#!/bin/sh
# Usage: sh scripts/check.sh, or as a pre-push hook. It checks the working tree, not the commits being pushed.
set -u

# As a hook, $0 is the symlink in .git/hooks: find the checkout from git instead.
root=$(git rev-parse --show-toplevel)
cd "$root" || exit 1
status=0

command -v herdr-app >/dev/null || { echo "herdr-app not found: the mods cannot be checked" >&2; exit 1; }

sh scripts/sync.sh || status=1

# This checkout's own folders, not ~/.config/herdr-app/mods/<name>, which is the main checkout.
for mod in */mods/*/; do
  [ -e "$mod/mod.json" ] || continue
  out=$(herdr-app check "$root/${mod%/}" 2>&1)
  case "$out" in
    *"check passed"*) ;;
    *) echo "$out" >&2; status=1 ;;
  esac
done

node --test prs/mods/prs/*.test.js work/mods/work/*.test.js worktrees/mods/*/*.test.js limits/mods/limits/*.test.js plugins/lib/*.test.mjs plugins/*/*.test.mjs scripts/*.test.mjs site/*.test.mjs || status=1

# No word of a git-ignored config.js in a file git would commit; CI has no config.js to compare with.
node scripts/leaks.mjs || status=1

# The Herdr gallery skips a package whose RECIPE.md is over 64 KB, without a word; prs continues in RECIPE-RUNS.md for that reason.
for recipe in */RECIPE.md; do
  [ "$(wc -c < "$recipe")" -le 64000 ] || { echo "$recipe is over 64000 bytes: the Herdr gallery would not list it" >&2; status=1; }
done

# The promo site: its facts against README.md, then the build. Packages are reinstalled when missing or older than the lockfile.
(cd site && { [ -n "$(find node_modules/.package-lock.json -newer package-lock.json 2>/dev/null)" ] || npm ci; } && npm run build) || status=1

cmp prs/mods/prs/problems.js work/mods/work/problems.js || status=1
cmp prs/mods/prs/problems.test.js work/mods/work/problems.test.js || status=1
cmp prs/mods/prs/trees.js work/mods/work/trees.js || status=1
cmp prs/mods/prs/trees.test.js work/mods/work/trees.test.js || status=1
cmp prs/mods/prs/plain.js work/mods/work/plain.js || status=1
cmp prs/mods/prs/plain.test.js work/mods/work/plain.test.js || status=1
cmp prs/mods/prs/numbers.js work/mods/work/numbers.js || status=1
cmp prs/mods/prs/numbers.test.js work/mods/work/numbers.test.js || status=1
cmp prs/mods/prs/busy.js work/mods/work/busy.js || status=1
cmp prs/mods/prs/busy.test.js work/mods/work/busy.test.js || status=1

git ls-files '*.js' '*.mjs' | xargs -n 1 node --check || status=1

if command -v oxlint >/dev/null; then
  oxlint --deny-warnings || status=1
else
  echo "oxlint not found: JavaScript was only syntax-checked" >&2
fi

if command -v actionlint >/dev/null; then
  actionlint || status=1
else
  echo "actionlint not found: workflows were not linted" >&2
fi

if command -v zizmor >/dev/null; then
  zizmor --quiet .github/ || status=1
else
  echo "zizmor not found: workflows were not audited" >&2
fi

for f in plugins/lib/*.sh scripts/*.sh; do sh -n "$f" || status=1; done
if command -v shellcheck >/dev/null; then
  shellcheck --shell=sh --severity=warning plugins/lib/*.sh scripts/*.sh || status=1
else
  echo "shellcheck not found: shell scripts were only syntax-checked" >&2
fi

exit "$status"
