#!/bin/bash
# Builds the Firefox add-on. usage: build.sh <output.zip>
set -e; cd "$(dirname "$0")"; rm -rf out; mkdir out; npx esbuild src/background.js --bundle --platform=browser --target=firefox140 --outfile=out/background.js --log-level=warning; cp manifest.json page.html page.css page.js icon-*.png out/; rm -f "$1" ../vendor/couchside-for-firefox.zip; (cd out && zip -qr "$1" .); cp "$1" ../vendor/couchside-for-firefox.zip; ls -la "$1"
