#!/bin/bash
# Gets a rented Linux machine with an NVIDIA card (Ubuntu, as root) ready
# for render.sh: Node for the server, Chrome for the page, and the loaders
# that let Chrome reach the card. Then starts the server. Run it once, from
# the repo's folder on that machine:
#   tools/render-desk/linux-setup.sh
set -e
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq >/dev/null
apt-get install -y -qq nodejs libegl1 libgles2 libvulkan1 libgl1 curl ca-certificates fonts-liberation >/dev/null
if ! command -v google-chrome >/dev/null; then
  # (a machine that cannot reach this within 20 s never will: rent another)
  curl -fsSL --connect-timeout 20 -o /tmp/chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
  apt-get install -y -qq /tmp/chrome.deb >/dev/null
fi
node --version
google-chrome --version
pgrep -f render-desk/serve.mjs >/dev/null || (nohup node tools/render-desk/serve.mjs > serve.log 2>&1 &)
sleep 2
curl -s -o /dev/null -w "server %{http_code}\n" http://127.0.0.1:4100/tools/render-desk/index.html
