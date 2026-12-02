#!/bin/sh
# Run a plugin's look at most once every <min-seconds>, then hand over to node.
# Usage, from the plugin folder: sh ../lib/tick.sh [--force] <min-seconds> <script.mjs> [args]
# --force skips the age test and is passed on to the script.
set -u

force=""
if [ "${1:-}" = "--force" ]; then
  force="--force"
  shift
fi
if [ $# -lt 2 ]; then
  echo "usage: tick.sh [--force] <min-seconds> <script.mjs> [args]" >&2
  exit 2
fi
min=$1
script=$2
shift 2

# Herdr may have been started from a launcher with a minimal PATH.
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
export PATH

state=${HERDR_PLUGIN_STATE_DIR:?is not set: run this from Herdr}
mkdir -p "$state" || exit 1
stamp="$state/last-look"

mtime() { m=$(stat -c %Y "$1" 2>/dev/null) || m=$(stat -f %m "$1" 2>/dev/null) || m=0; echo "$m"; }

if [ -z "$force" ]; then
  now=$(date +%s)
  last=$(mtime "$stamp")
  [ $((now - last)) -lt "$min" ] && exit 0
fi
touch "$stamp"

if [ -n "$force" ]; then
  exec node --import ../lib/register.mjs "$script" --force "$@"
fi
exec node --import ../lib/register.mjs "$script" "$@"
