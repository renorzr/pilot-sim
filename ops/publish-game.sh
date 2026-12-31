#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ $# -ne 0 ]]; then
  echo 'Usage: publish-game.sh (prepare radio/data with asset-store edit/snapshot/push first)' >&2
  exit 2
fi
cd "$project_dir/game"
npm run test:flight
npm run build
npm run test:sites
# Public payloads must be complete before the entry references their pinned URLs.
node ../ops/asset-store.mjs check-published
cd "$project_dir"
# Keep old local bundles and the Caddy OSS archive fallback. Assets precede HTML.
cp -a game/dist/client/assets/. public/assets/
install -m 644 game/dist/client/sw.js public/sw.js.next
mv public/sw.js.next public/sw.js
# Exercise the public reverse-proxy path before switching HTML.
node ops/verify-game-assets.mjs
install -m 644 game/dist/client/index.html public/index.html.next
mv public/index.html.next public/index.html
echo 'Built local static output in public/'
