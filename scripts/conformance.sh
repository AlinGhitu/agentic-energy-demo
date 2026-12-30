#!/usr/bin/env bash
# Run the challenge's own Stage 1 check: conformance.sh [supplier URL] [installer URL]
# With no URLs it serves the local builds. Run "npm run build" first.
set -euo pipefail
cd "$(dirname "$0")/.."
commit=7d00d2bb923befe3646601a513a8fcd0c816bb74
reference=.cache/agentic-web
if [ "$(git -C "$reference" rev-parse HEAD 2>/dev/null || true)" != "$commit" ]; then
  rm -rf "$reference" && mkdir -p "$reference"
  git -C "$reference" init -q
  git -C "$reference" fetch -q --depth 1 https://github.com/cognizant-ai-labs/agentic-web "$commit"
  git -C "$reference" checkout -q FETCH_HEAD
fi
supplier=${1:-http://127.0.0.1:8080/}
installer=${2:-http://localhost:8081/}
local=()
if [ $# -eq 0 ]; then
  # The real model request needs the network, so only a check of public URLs makes it.
  local=(--local-site --scripted-only)
  node vendor/agentify-website/scripts/serve_site.mjs sites/supplier/dist --port 8080 --open-as 127.0.0.1 & first=$!
  node vendor/agentify-website/scripts/serve_site.mjs sites/installer/dist --port 8081 --open-as localhost & second=$!
  trap 'kill $first $second 2>/dev/null || true' EXIT
  sleep 2
fi
mkdir -p .cache/reports
node "$reference/conformance/check_site.mjs" "$supplier" "${local[@]}" > .cache/reports/supplier.txt & a=$!
node "$reference/conformance/check_site.mjs" "$installer" "${local[@]}" > .cache/reports/installer.txt & b=$!
status=0
wait $a || status=1
wait $b || status=1
node vendor/agentify-website/scripts/check_partner.mjs "${supplier%/}/energy_supplier" --origin "${installer%/}" > .cache/reports/partner.txt || status=1
tail -n 1 .cache/reports/supplier.txt .cache/reports/installer.txt .cache/reports/partner.txt
exit $status
