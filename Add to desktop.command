#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
stop() { echo; read -n 1 -s -r -p "Press any key to close."; echo; exit "$1"; }
if ! command -v node >/dev/null; then echo "PL0T needs Node.js. Get it from https://nodejs.org, then run this again."; stop 1; fi
if ! node -v >/dev/null 2>&1; then
  echo "Node.js is installed but doesn't start: $(command -v node)"; echo; node -v 2>&1 | head -3; echo
  echo "Reinstall it, then run this again. With Homebrew: brew update, then brew reinstall node (or node@22, whichever you have)."; stop 1
fi
node desktop/shortcut.js; stop $?
