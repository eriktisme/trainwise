#!/usr/bin/env bash
# Prints, one per line, the package#task ids of one task that this run checks.
#
# On a pull request, with TURBO_SCM_BASE set, these are the ones whose own
# inputs changed since the merge base, or that depend on a task that did. That
# is finer than `turbo run --affected`, which judges by package: a change to
# docs/ or infra/ is in no package, so it would run nothing, although the app's
# lint and tests read those folders. On master it is every one.
#
# It runs before the workspace is installed, so a job with nothing to check
# skips the install, with the turbo version the catalog pins.
set -euo pipefail

task=$1
version=$(sed -n 's/^  turbo: //p' pnpm-workspace.yaml)
turbo() { npx --yes "turbo@$version" "$@"; }

# Only the packages that have the script, since turbo also reports a task a
# package does not define.
every=$(turbo run "$task" --dry=json |
  jq -r --arg task "$task" '.tasks[] | select(.task == $task and .command != "<NONEXISTENT>") | .taskId')

if [ -z "${TURBO_SCM_BASE:-}" ]; then
  printf '%s\n' "$every"
  exit 0
fi

affected=$(turbo query affected --tasks "$task" --base "$TURBO_SCM_BASE" |
  jq -r --arg task "$task" '.data.affectedTasks.items[] | select(.name == $task) | .fullName')

printf '%s\n' "$every" | grep -Fx -f <(printf '%s\n' "$affected") || true
