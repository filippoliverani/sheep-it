#!/bin/sh
# Usage, from the plugin folder: sh ../lib/node.sh <script.mjs> [args]
set -u

# Herdr may have been started from a launcher with a minimal PATH.
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
export PATH

exec node --import ../lib/register.mjs "$@"
