# Couchside

Stremio add-ons and YouTube in one Windows app, with profiles.

- `npm install`, then `npm start` runs it from source.
- `npm test` runs the engine tests.
- `npx electron-builder --win` builds the installer into `dist/`.

`vendor/ublock` is uBlock Origin 1.78.2 (GPLv3, https://github.com/gorhill/uBlock), built from its source with one added file,
`js/electron-shim.js`, because Electron lacks some browser extension features. `ublock-build/apply.sh` adds that file to a newer build.
