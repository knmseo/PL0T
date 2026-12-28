#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! command -v node >/dev/null; then echo "PL0T needs Node.js. Get it from https://nodejs.org, then run this again."; exit 1; fi
node desktop/shortcut.js
