#!/bin/sh
# Usage, from anywhere: sh scripts/preview.sh <mod> <out.png> [props-json]
# Draws <mod> alone from its demo rows in a throwaway Herdr window and saves a 1600px-wide capture; the person's own window and data are not touched.
set -eu

[ $# -ge 2 ] || { echo "usage: sh scripts/preview.sh <mod> <out.png> [props-json]" >&2; exit 1; }
mod=$1
case $2 in /*) out=$2 ;; *) out=$PWD/$2 ;; esac
props=${3:-'{"demo":true}'}
zoom=${PREVIEW_ZOOM:-1.6}
# The window's title strip, in physical pixels.
strip=${PREVIEW_STRIP:-56}

for tool in herdr-app magick git; do
  command -v "$tool" >/dev/null || { echo "$tool not found" >&2; exit 1; }
done

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
src=
for d in */mods/"$mod"; do [ -d "$d" ] && src=$d; done
[ -n "$src" ] || { echo "no <package>/mods/$mod in $root" >&2; exit 1; }

home=$(mktemp -d "${TMPDIR:-/tmp}/sheep-preview.XXXXXX")
export HERDR_APP_HOME="$home"

# The window is found by the throwaway home in its environment, so the person's own window is never the one stopped.
stop() {
  for pid in $(pgrep -f herdr-app || true); do
    if ps eww -p "$pid" 2>/dev/null | grep -q "HERDR_APP_HOME=$home"; then kill "$pid" 2>/dev/null || true; fi
  done
}
trap 'stop; rm -rf "$home"' EXIT INT TERM

mkdir -p "$home/mods/$mod" "$home/layouts"
# Tracked files only: a real config.js names a client's tracker and repos.
git ls-files "$src" | while IFS= read -r f; do
  mkdir -p "$home/mods/$mod/$(dirname "${f#"$src"/}")"
  cp "$f" "$home/mods/$mod/${f#"$src"/}"
done
if [ -f "$src/config.example.js" ]; then cp "$src/config.example.js" "$home/mods/$mod/config.js"; fi
printf '{"type":"block","id":"preview","content":{"mod":"%s","props":%s}}\n' "$mod" "$props" > "$home/layouts/preview.json"
# A fresh home opens the welcome dialog unless it is marked skipped.
printf '{"frame.welcomed":"skipped","layout":"preview"}\n' > "$home/shared.json"
printf '{"zoom":%s}\n' "$zoom" > "$home/settings.json"

start() {
  nohup herdr-app >/dev/null 2>&1 &
  n=0
  until herdr-app status >/dev/null 2>&1; do
    n=$((n + 1))
    [ "$n" -le 30 ] || { echo "the throwaway window did not start" >&2; exit 1; }
    sleep 1
  done
}

# A fresh home shows an "Updated to …" toast over the pane on its first start only.
start
sleep 2
stop
sleep 2
start
herdr-app "do" window.maximize >/dev/null
sleep 4

errors=$(herdr-app status | tr -d ' \n' | sed -n 's/.*"errors":\[\([^]]*\)\].*/\1/p')
[ -z "$errors" ] || { echo "the mod reported errors: $errors" >&2; exit 1; }

herdr-app shot "$home/frame.png" >/dev/null
size=$(magick identify -format '%w %h' "$home/frame.png")
w=${size% *}
h=${size#* }
magick "$home/frame.png" -crop "${w}x$((h - strip))+0+${strip}" +repage -resize 1600x "$out"
echo "$out: $(magick identify -format '%wx%h' "$out") from a ${w}x${h} frame; look at it before committing"
