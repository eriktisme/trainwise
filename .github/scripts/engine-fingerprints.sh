#!/usr/bin/env bash
# Fails when a pull request changes the approved fingerprint of an engine version.
#
# Each engine version is paired with the fingerprint of the golden plans a
# reviewer approved for it. Rewriting the fingerprint of a version that master
# already holds would ship changed decisions under an old version, so a change
# may only add a version. It reads master through the API, since the checkout
# holds no file contents beyond its own commit.
set -euo pipefail

file=backend/domain/engine/golden/fingerprints.json
base=${BASE_REF:-master}

# The branch must exist, so a missing file means master has no engine yet, not a wrong name.
gh api "repos/$GITHUB_REPOSITORY/branches/$base" --silent

if ! approved=$(gh api "repos/$GITHUB_REPOSITORY/contents/$file?ref=$base" \
  -H 'Accept: application/vnd.github.raw' 2>&1); then
  if [[ $approved != *"HTTP 404"* ]]; then
    echo "$approved" >&2
    exit 1
  fi
  approved='{}'
fi

changed=$(jq -r --slurpfile now "$file" \
  'to_entries[] | select($now[0][.key] != .value) | .key' <<<"$approved")
if [ -n "$changed" ]; then
  echo "This change rewrites the fingerprint $base approved for engine version $changed." >&2
  echo "Bump ENGINE_VERSION in backend/domain/engine/version.ts and add the new version's fingerprint instead." >&2
  exit 1
fi
echo "Every engine version on $base keeps its approved fingerprint."
