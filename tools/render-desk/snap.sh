#!/bin/bash
# Screenshot the desk model with headless Chrome (software WebGL, no GPU),
# so changes to the scene can be checked without the browser pane.
#   tools/render-desk/snap.sh NAME [POS] [TARGET] [work|lamp] [WIDTHxHEIGHT] [QUERY]
#   tools/render-desk/snap.sh hero
#   tools/render-desk/snap.sh lamp-close 0.9,1.4,0.9 -0.1,0.95,0.5
# QUERY is added to the page's address as it is (arrangement=b).
# POS and TARGET are world coordinates, comma separated (the desk's front
# faces +x; its top is at y 0.775). Writes tools/render-desk/previews/snap-NAME.png.
# Needs the server running: node tools/render-desk/serve.mjs
set -e
NAME=${1:?name}; POS=$2; TARGET=$3; LIGHT=${4:-work}; SIZE=${5:-1500x1000}; QUERY=$6
DIR=$(cd "$(dirname "$0")" && pwd)
OUT="$DIR/previews/snap-$NAME.png"
mkdir -p "$DIR/previews"
URL="http://127.0.0.1:4100/tools/render-desk/model.html?snap&light=$LIGHT"
[ -n "$POS" ] && URL="$URL&pos=$POS"
[ -n "$TARGET" ] && URL="$URL&target=$TARGET"
[ -n "$QUERY" ] && URL="$URL&$QUERY"
PROFILE=$(mktemp -d)
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --user-data-dir="$PROFILE" --no-first-run --disable-gpu-sandbox \
  --enable-unsafe-swiftshader --use-angle=swiftshader --hide-scrollbars \
  --window-size="${SIZE/x/,}" --virtual-time-budget=30000 --timeout=60000 \
  --screenshot="$OUT" "$URL" >/dev/null 2>&1
rm -rf "$PROFILE"
echo "$OUT"
