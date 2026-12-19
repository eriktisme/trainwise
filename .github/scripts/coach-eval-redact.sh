#!/usr/bin/env bash
# Takes the eval's Anthropic key out of the files a run leaves, its log and
# its summary, before they are uploaded or posted: GitHub masks a secret only
# in a step's own log. The key becomes [redacted], wherever it appears.
set -euo pipefail

for file in "$@"; do
  text=$(<"$file")
  if [ -n "${ANTHROPIC_API_KEY:-}" ]; then
    text=${text//"$ANTHROPIC_API_KEY"/[redacted]}
  fi
  printf '%s\n' "$text" >"$file"
done
