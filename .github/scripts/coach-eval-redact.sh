#!/usr/bin/env bash
# Takes the eval's secrets out of the files a run leaves, its log and its
# summary, before they are uploaded or posted: GitHub masks a secret only in a
# step's own log. Each of CLAUDE_URL, the account ID inside it and
# AI_GATEWAY_TOKEN becomes [redacted], wherever it appears.
set -euo pipefail

account=$(sed -nE 's|^https://[^/]+/v1/([^/]+)/.*$|\1|p' <<<"${CLAUDE_URL:-}")
secrets=()
for secret in "${CLAUDE_URL:-}" "$account" "${AI_GATEWAY_TOKEN:-}"; do
  if [ -n "$secret" ]; then
    secrets+=("$secret")
  fi
done

for file in "$@"; do
  text=$(<"$file")
  # The address first, so its account goes with it rather than leaving the rest behind.
  for secret in ${secrets[@]+"${secrets[@]}"}; do
    text=${text//"$secret"/[redacted]}
  done
  printf '%s\n' "$text" >"$file"
done
