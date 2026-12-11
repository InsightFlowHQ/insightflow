#!/bin/sh
# Starts InsightFlow on macOS and Linux. The first run installs what it needs.
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "InsightFlow needs Node.js 24.12 or newer: https://nodejs.org"; exit 1; }
[ -d node_modules ] || npm ci --ignore-scripts --no-fund --no-audit || exit 1
exec node start.js
