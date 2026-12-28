#!/bin/sh
# Usage, from anywhere: sh scripts/card.sh [package…]   (no argument: all four)
# Builds <package>/preview.png, the 1600x1000 picture the Herdr gallery shows on a card: the name from the
# recipe's first line, one line saying what the package is for, and <package>/screenshot.png beside them.
# The gallery crops a card to 16:10 from the top left and prints only the name under it, so the words are in the picture.
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"

chrome=${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}
[ -x "$chrome" ] || { echo "Chrome not found at $chrome: set CHROME to a Chrome or Chromium binary" >&2; exit 1; }
command -v magick >/dev/null || { echo "magick not found" >&2; exit 1; }

# What a package's card says under the name, and how its screenshot sits: width, left and top in px.
lay_out() {
  case $1 in
    work) line="Jira, Linear and GitHub tickets, one key from an agent." width=1500 left=700 top=130 ;;
    prs) line="The pull requests that need you, and agents to review them." width=1500 left=700 top=130 ;;
    worktrees) line="Every worktree under its repo, with its pull request and ticket." width=780 left=740 top=200 ;;
    limits) line="How much of your plan is left, and when it runs out." width=1180 left=700 top=190 ;;
    *) echo "no card line for $1" >&2; exit 1 ;;
  esac
}

tmp=$(mktemp -d "${TMPDIR:-/tmp}/sheep-card.XXXXXX")
trap 'rm -rf "$tmp"' EXIT INT TERM

[ $# -gt 0 ] || set -- work prs worktrees limits
for package in "$@"; do
  [ -f "$package/screenshot.png" ] || { echo "no $package/screenshot.png: take it with scripts/preview.sh first" >&2; exit 1; }
  name=$(sed -n '1s/^# //p' "$package/RECIPE.md")
  lay_out "$package"
  cat > "$tmp/$package.html" <<EOF
<!doctype html>
<meta charset="utf-8">
<style>
  @font-face { font-family: "Fredoka"; src: url("file://$root/site/src/fonts/fredoka-latin-wght-normal.woff2") format("woff2"); font-weight: 300 700; }
  @font-face { font-family: "Atkinson"; src: url("file://$root/site/src/fonts/atkinson-hyperlegible-next-latin-wght-normal.woff2") format("woff2"); font-weight: 200 800; }
  html, body { margin: 0; }
  body { width: 1600px; height: 1000px; overflow: hidden; position: relative; background: linear-gradient(160deg, #f2f7f8 0%, #cfe3e8 100%); color: #14232b; }
  .brand { position: absolute; left: 80px; top: 72px; display: flex; align-items: center; gap: 18px; font: 600 30px "Fredoka"; letter-spacing: 0.06em; color: #1d6f80; }
  .brand img { width: 64px; height: 64px; }
  .text { position: absolute; left: 80px; top: 300px; width: 560px; }
  h1 { margin: 0; font: 600 128px/0.98 "Fredoka"; letter-spacing: -0.02em; }
  p { margin: 40px 0 0; font: 500 46px/1.22 "Atkinson"; color: #4a5d66; }
  .shot { position: absolute; left: ${left}px; top: ${top}px; width: ${width}px; border-radius: 18px; box-shadow: 0 30px 80px rgba(20, 35, 43, 0.35), 0 0 0 1px rgba(20, 35, 43, 0.25); }
</style>
<div class="brand"><img src="file://$root/logo.png" alt="">SHEEP-IT</div>
<div class="text"><h1>$name</h1><p>$line</p></div>
<img class="shot" src="file://$root/$package/screenshot.png" alt="">
EOF
  "$chrome" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1600,1000 \
    --allow-file-access-from-files --screenshot="$tmp/$package.png" "file://$tmp/$package.html" >/dev/null 2>&1 || true
  [ -s "$tmp/$package.png" ] || { echo "Chrome drew no picture for $package" >&2; exit 1; }
  magick "$tmp/$package.png" -crop 1600x1000+0+0 +repage -strip "$package/preview.png"
  echo "$package/preview.png: $(magick identify -format '%wx%h' "$package/preview.png"); look at it before committing"
done
