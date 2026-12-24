#!/usr/bin/env bash
# Red proof: applies each change to the Linux copy, runs the tests, and says whether they noticed.
# Usage: tools/red-proof.sh <copy> <test path> <file with lines "name|source file|perl expression">
export PATH="${SJS_NODE:-$HOME/sjs-spike/node/bin}:$PATH"
cd "$HOME/sjs/$1" || exit 2
missed=0
while IFS='|' read -r name file expression; do
  [ -n "$name" ] || continue
  cp "$file" /tmp/red-proof.keep
  perl -0pi -e "$expression" "$file"
  if cmp -s "$file" /tmp/red-proof.keep; then echo "NO CHANGE  $name"; missed=1; continue; fi
  if out=$(npx --no-install vitest run "$2" 2>&1); then echo "MISSED     $name"; missed=1
  else echo "red        $name ($(echo "$out" | sed 's/\x1b\[[0-9;]*m//g' | grep -oE '[0-9]+ failed' | tail -1))"; fi
  cp /tmp/red-proof.keep "$file"
done < "$3"
exit $missed