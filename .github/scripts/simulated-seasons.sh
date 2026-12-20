#!/usr/bin/env bash
# Fast-forwards every Synthetic Athlete's season over many seeds and every policy, and fails when one breaks a coaching rule.
#
# CI's unit tests check seed 1 only, so a bug that shows only after several
# approvals over weeks, in another season, waits for someone to run it by hand.
# This runs each season with `pnpm --filter backend sim:season`, which exits 1
# on a broken rule, and names the athlete, seed and policy of each that broke,
# with its scorecard. It needs no Docker and calls no paid service.
#
# Usage: .github/scripts/simulated-seasons.sh [seeds]   (default 10: seeds 1 to 10)
set -euo pipefail

seeds=${1:-10}
jobs=${SEASON_JOBS:-$(getconf _NPROCESSORS_ONLN)}
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT

# The roster and the policies come from the command's own usage, so a new athlete or policy is checked without editing this.
usage=$(pnpm --silent --filter backend sim:season 2>&1 || true)
athletes=$(sed -n 's/^Athletes: //p' <<<"$usage" | tr -d ',')
policies=$(sed -n 's/^Policies: //p' <<<"$usage" | tr -d ',')
if [ -z "$athletes" ] || [ -z "$policies" ]; then
  echo "sim:season's usage named no athletes or no policies:" >&2
  echo "$usage" >&2
  exit 1
fi

for athlete in $athletes; do
  for policy in $policies; do
    for seed in $(seq 1 "$seeds"); do
      echo "$athlete $seed $policy"
    done
  done
done >"$out/seasons"

started=$(date +%s)
# Each season writes its report and, when it broke a rule, a file naming it; xargs keeps going past a failure.
# shellcheck disable=SC2016 # Expanded by the inner shell, once per season.
xargs -P "$jobs" -L 1 sh -c '
  name="$1-seed-$2-$3"
  pnpm --silent --filter backend sim:season "$1" --seed "$2" --policy "$3" >"$0/$name.txt" 2>&1 \
    || echo "$1 seed $2 $3" >"$0/$name.failed"
' "$out" <"$out/seasons" || true
seconds=$(($(date +%s) - started))

total=$(wc -l <"$out/seasons" | tr -d ' ')
failed=$(find "$out" -name '*.failed' | sort)

if [ -n "$failed" ]; then
  echo "$(wc -l <<<"$failed" | tr -d ' ') of $total seasons broke a coaching rule, in ${seconds}s:"
  for each in $failed; do
    echo
    echo "== $(cat "$each")"
    # The scorecard, or the whole output when the season ended before it, such as on a thrown error.
    report="${each%.failed}.txt"
    if grep -q '^Scorecard of' "$report"; then
      sed -n '/^Scorecard of/,/^Forecasts over/p' "$report" | sed '$d'
    else
      tail -n 40 "$report"
    fi
  done
  echo
  echo "Run one again with: pnpm --filter backend sim:season <athlete> --seed <seed> --policy <policy>"
  exit 1
fi
echo "All $total seasons kept every coaching rule, seeds 1 to $seeds, in ${seconds}s."
