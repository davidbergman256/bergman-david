#!/bin/bash
# Renders assets/desk/objects.png, the map of what the pointer is over, with
# headless Chrome (software WebGL: no GPU needed). Re-run it whenever the
# scene or the camera changes, along with the frames.
# Needs the server running: node tools/render-desk/serve.mjs
set -e
DIR=$(cd "$(dirname "$0")" && pwd)
PROFILE=$(mktemp -d)
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless=new --user-data-dir="$PROFILE" --no-first-run --disable-gpu-sandbox \
  --enable-unsafe-swiftshader --use-angle=swiftshader \
  --virtual-time-budget=30000 --timeout=60000 --dump-dom \
  "http://127.0.0.1:4100/tools/render-desk/objects.html" | grep -o "<title>[^<]*</title>"
rm -rf "$PROFILE"
ls -la "$DIR/../../assets/desk/objects.png"
