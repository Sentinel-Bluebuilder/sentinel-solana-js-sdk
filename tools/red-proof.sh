#!/usr/bin/env bash
# Red proof: applies each change to the Linux copy, runs the tests, and says whether they noticed.
# Usage: tools/red-proof.sh <copy> <test path> <file with lines "name|source file|perl expression|test files">
export PATH="${SJS_NODE:-$HOME/sjs-spike/node/bin}:$PATH"
here=$(cd "$(dirname "$0")" && pwd)
. "$here/may-run.sh"
if [ "$(grep -c . "$3")" -gt 5 ]; then may_run many || exit 3; else may_run one; fi
cd "$HOME/sjs/$1" || exit 2
missed=0
keep=$(mktemp)
while IFS='|' read -r name file expression tests; do
  [ -n "$name" ] || continue
  cp "$file" "$keep"
  perl -0pi -e "$expression" "$file"
  if cmp -s "$file" "$keep"; then echo "NO CHANGE  $name"; missed=1; continue; fi
  # A source that cannot be read fails every test and proves nothing.
  if ! node_modules/@esbuild/linux-x64/bin/esbuild "$file" --log-level=error > /dev/null; then
    echo "UNREADABLE $name"; missed=1; cp "$keep" "$file"; continue
  fi
  if out=$(npx --no-install vitest run --bail 1 ${tests:-$2} 2>&1); then echo "MISSED     $name"; missed=1
  else echo "red        $name ($(echo "$out" | sed 's/\x1b\[[0-9;]*m//g' | grep -oE '[0-9]+ failed' | tail -1))"; fi
  cp "$keep" "$file"
done < "$3"
exit $missed