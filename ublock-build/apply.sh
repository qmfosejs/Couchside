#!/usr/bin/env bash
# Usage: apply.sh <built uBlock0.chromium folder> <destination>
set -e
rm -rf "$2"; mkdir -p "$(dirname "$2")"; cp -r "$1" "$2"
cp "$(dirname "$0")/electron-shim.js" "$2/js/electron-shim.js"
sed -i 's#<script src="lib/lz4#<script src="js/electron-shim.js"></script>\n&#' "$2/background.html"
grep -q electron-shim "$2/background.html"
