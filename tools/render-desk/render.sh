#!/bin/bash
# Runs a render page in headless Chrome on this machine's GPU until the page
# says it is done, apart from the app you are working in (a long render in
# a visible tab can take the whole app down with it).
#   tools/render-desk/render.sh haze.html            the lamp's haze map, which the next two need
#   tools/render-desk/render.sh                      the frames (index.html), to 4096 samples
#   tools/render-desk/render.sh index.html "to=256"  a quick render
#   tools/render-desk/render.sh clips.html           the clips
#   tools/render-desk/render.sh clips.html "samples=64&only=violin"
# clearcoat=off is always added: see the note at the top of render.js.
# Needs the server running: node tools/render-desk/serve.mjs
PAGE=${1:-index.html}
QUERY="clearcoat=off${2:+&$2}"
PORT=$((9500 + RANDOM % 400))
PROFILE=$(mktemp -d)
# on a Mac, this machine's GPU through Metal; on Linux (a rented machine
# with an NVIDIA card: see README), the card through Vulkan (through its
# OpenGL, ANGLE=gl-egl, Chrome loses the WebGL context within a minute)
if [ "$(uname)" = Darwin ]; then
  CHROME_BIN=(caffeinate -i -s "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --use-angle=metal)
else
  CHROME_BIN=(google-chrome --no-sandbox --disable-gpu-sandbox --disable-gpu-watchdog --use-angle="${ANGLE:-vulkan}")
fi
"${CHROME_BIN[@]}" \
  --headless=new --user-data-dir="$PROFILE" --no-first-run \
  --enable-gpu --ignore-gpu-blocklist \
  --disable-background-timer-throttling --disable-renderer-backgrounding \
  --remote-debugging-port=$PORT --window-size=1920,1280 \
  "http://127.0.0.1:4100/tools/render-desk/$PAGE?$QUERY" >/dev/null 2>&1 &
CHROME=$!
trap 'pkill -f "user-data-dir=$PROFILE" 2>/dev/null; kill $CHROME 2>/dev/null; wait $CHROME 2>/dev/null; rm -rf "$PROFILE"' EXIT
# each page sets its title to "done" or "failed" when it ends
while kill -0 $CHROME 2>/dev/null; do
  sleep 5
  # every tab's title: Chrome opens some of its own beside the page
  TITLES=$(curl -s "http://127.0.0.1:$PORT/json" | grep -o '"title": *"[^"]*"')
  case "$TITLES" in
    *'"done"'*) echo "done"; exit 0 ;;
    *'"failed"'*) echo "failed: see the server's log"; exit 1 ;;
  esac
done
echo "Chrome quit before the render ended"
exit 1
