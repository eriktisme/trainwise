#!/usr/bin/env bash
# Fails when a pull request adds a migration that sorts before the newest one on master.
#
# The deploy applies migrations in name order and refuses one that sorts before
# a migration the database already holds, since a fresh database would run them
# in another order. A branch drafted before master gained a later migration
# passes every other check and only fails at the deploy, so it fails here instead.
# It lists trees only, which the checkout holds without file contents.
set -euo pipefail

dir=backend/domain/db/migrations
base=${BASE_REF:-master}

names() { git ls-tree --name-only "$1" "$dir/" | xargs -n1 basename | sort; }

newest=$(names "origin/$base" | tail -n1)
late=$(comm -13 <(names "origin/$base") <(names HEAD) | awk -v newest="$newest" '$0 < newest')

if [ -n "$late" ]; then
  echo "These migrations sort before $newest, the newest on $base, so the deploy would refuse them:"
  echo "$late"
  echo "Rename each to a later timestamp, keeping its order; see backend/README.md under Changing the database."
  exit 1
fi
echo "Every new migration sorts after $newest."
