#!/usr/bin/env bash
# Mutation testing with StrykerJS, on a copy inside the Linux home: one source file at a time, one test process. The tool
# is installed beside the copy, at an exact version, and is no dependency of the package.
# Usage: tools/mutation.sh <name of your copy> <source file> <test files...>
# The result goes to .work/mutation: the whole report as JSON, and the changes that no test noticed as text.
set -euo pipefail

STRYKER=10.2.0
name=${1:?name of your copy}; file=${2:?source file}; shift 2
[ $# -gt 0 ] || { echo 'no test files' >&2; exit 2; }
source_dir=$(cd "$(dirname "$0")/.." && pwd)
[ -f "$source_dir/$file" ] || { echo "no such source: $file" >&2; exit 2; }
. "$source_dir/tools/may-run.sh"
may_run "$name-mutation" || exit 3
export PATH="${SJS_NODE:-$HOME/sjs-spike/node/bin}:$PATH"

base="$HOME/sjs/$name"; copy="$HOME/sjs/$name-mutation"
[ -d "$base/node_modules" ] || { echo "no packages in $base: run tools/test-linux.sh $name once" >&2; exit 2; }
mkdir -p "$copy"
rsync -a --delete --exclude node_modules --exclude .git --exclude .work --exclude dist --exclude coverage \
  --exclude reports --exclude .stryker-tmp "$source_dir/" "$copy/"
cd "$copy"
lock="$(sha256sum package-lock.json | cut -d' ' -f1) $STRYKER"
if [ "$(cat node_modules/.lock-hash 2>/dev/null || true)" != "$lock" ]; then
  rsync -a --delete "$base/node_modules/" node_modules/
  npm install --no-save --ignore-scripts --no-audit --no-fund --silent \
    "@stryker-mutator/core@$STRYKER" "@stryker-mutator/vitest-runner@$STRYKER"
  echo "$lock" > node_modules/.lock-hash
fi

node tools/mutation-config.mjs 1 "$file" "$@"
rm -rf reports
npx --no-install stryker run stryker.config.json
out="$source_dir/.work/mutation/$(echo "$file" | tr / - | sed 's/\.ts$//')"
mkdir -p "$source_dir/.work/mutation"
cp reports/mutation.json "$out.json"
node tools/mutation-report.mjs "$out.json" | tee "$out.txt"