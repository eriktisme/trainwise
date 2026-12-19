#!/usr/bin/env bash
# Writes the Coach eval's one comment on a pull request, in place of the one
# before, so the pull request shows only the latest result. With --if-exists
# it only updates a comment an earlier run wrote, so a pull request that never
# changed the Coach gets none.
#
# Needs GH_TOKEN, GITHUB_REPOSITORY and PR, the pull request's number.
set -euo pipefail

body_file=$1
if_exists=${2:-}
marker='<!-- coach-eval -->'

comment=$(gh api --paginate "repos/$GITHUB_REPOSITORY/issues/$PR/comments" \
  --jq ".[] | select(.user.login == \"github-actions[bot]\" and (.body | startswith(\"$marker\"))) | .id" |
  head -n 1)

body=$(mktemp)
{
  echo "$marker"
  cat "$body_file"
} >"$body"

if [ -n "$comment" ]; then
  gh api -X PATCH "repos/$GITHUB_REPOSITORY/issues/comments/$comment" -F "body=@$body" --silent
elif [ "$if_exists" != --if-exists ]; then
  gh api "repos/$GITHUB_REPOSITORY/issues/$PR/comments" -F "body=@$body" --silent
fi
