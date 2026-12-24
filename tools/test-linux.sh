#!/usr/bin/env bash
# Runs the checks on a copy inside the Linux home; the Windows drive is too slow and LiteSVM needs Linux.
# Usage: tools/test-linux.sh <name of your copy> [vitest arguments]
set -euo pipefail

name=${1:?name of your copy, for example lead}
shift
source_dir=$(cd "$(dirname "$0")/.." && pwd)
files=0; others=0
for argument in "$@"; do
  case $argument in *.test.ts) files=$((files + 1)) ;; -*) ;; *) others=$((others + 1)) ;; esac
done
. "$source_dir/tools/may-run.sh"
if [ "$files" = 1 ] && [ "$others" = 0 ]; then may_run one; else may_run many; fi
copy="$HOME/sjs/$name"
export PATH="${SJS_NODE:-$HOME/sjs-spike/node/bin}:$PATH"

mkdir -p "$copy"
rsync -a --delete --exclude node_modules --exclude .git --exclude .work --exclude dist --exclude coverage \
  "$source_dir/" "$copy/"
cd "$copy"

lock=$(sha256sum package-lock.json | cut -d' ' -f1)
if [ "$(cat node_modules/.lock-hash 2>/dev/null || true)" != "$lock" ]; then
  npm ci --ignore-scripts --no-audit --no-fund --silent
  echo "$lock" > node_modules/.lock-hash
fi

exec npx --no-install vitest run "$@"
