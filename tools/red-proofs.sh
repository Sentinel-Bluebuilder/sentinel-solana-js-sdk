#!/usr/bin/env bash
# Red proofs on a copy inside the Linux home, one after the other; see tools/red-proofs.mjs. What came out is written to
# .work/red-results of this folder: one JSON file for each run, and the rows for the ledger.
# Usage: tools/red-proofs.sh <name of your copy> <list in tests/red> <first line> <number of lines, 10 at most>
set -euo pipefail

MOST=10
name=${1:?name of your copy}; list=${2:?list}; first=${3:?first line}; number=${4:?number of lines}
if [ "$number" -gt "$MOST" ]; then echo "$MOST at most in one go" >&2; exit 3; fi
source_dir=$(cd "$(dirname "$0")/.." && pwd)
. "$source_dir/tools/may-run.sh"
may_run "$name" || exit 3
export PATH="${SJS_NODE:-$HOME/sjs-spike/node/bin}:$PATH"

copy="$HOME/sjs/$name"
[ -d "$copy/node_modules" ] || { echo "no packages in $copy: run tools/test-linux.sh $name once" >&2; exit 2; }
rsync -a --delete --exclude node_modules --exclude .git --exclude .work --exclude dist --exclude coverage \
  "$source_dir/" "$copy/"
mkdir -p "$source_dir/.work/red-results"
cd "$copy"
node tools/red-proofs.mjs --run "$list" "$first" "$number" "$source_dir/.work/red-results"