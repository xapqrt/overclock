#!/usr/bin/env bash
# OVERCLOCK launcher: installs dependencies when needed, starts the dev server and opens the game in your browser.
# Ctrl+C stops the server; nothing keeps running afterwards.
#
# First time (clones the PR branch into ~/overclock, then runs):
#   git clone -b arena/f21411e2-overclock https://github.com/xapqrt/overclock.git ~/overclock && ~/overclock/play.sh
# Every time after:
#   ~/overclock/play.sh
#
# Options: PORT=5180 ~/overclock/play.sh   (default 5173; the next free port is used if it is taken)
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "OVERCLOCK needs Node.js 20.19+ (or 22.12+). Install it from https://nodejs.org or with: brew install node" >&2
  exit 1
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Node $(node -v) is too old for Vite 8; install Node 20.19+ or 22.12+." >&2
  exit 1
fi

# Install (or reinstall) dependencies only when they are missing or package-lock.json changed since the last install.
STAMP="node_modules/.overclock-lock"
if [ ! -d node_modules ] || [ ! -f "$STAMP" ] || ! cmp -s package-lock.json "$STAMP"; then
  echo "Installing dependencies (first run takes a minute)..."
  npm ci --no-audit --no-fund
  cp package-lock.json "$STAMP"
fi

PORT="${PORT:-5173}"
echo "Starting OVERCLOCK on http://localhost:$PORT  (Ctrl+C to quit)"
# exec: Vite replaces this shell, so Ctrl+C reaches it directly and it exits with no child left behind.
# --open launches the default browser on the URL Vite actually binds (it moves to the next port if $PORT is busy).
exec ./node_modules/.bin/vite --host 127.0.0.1 --port "$PORT" --open
