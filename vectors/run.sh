#!/usr/bin/env bash
# Writes vectors/*.json from the public Go SDK at one commit. Runs twice and fails if the bytes differ.
# Usage: vectors/run.sh [--check]     --check compares with the files in the repo and writes nothing
# GO names the go program; the module asks for at least Go 1.27.3.
set -euo pipefail

commit=26de52407c5b722cfecad1772dcbeefd984ef6d0
go=${GO:-go}
here=$(cd "$(dirname "$0")" && pwd)
work=${SJS_VECTORS:-$HOME/sjs/vectors}
export GOFLAGS="-p=2 -mod=readonly"

mkdir -p "$work/vectors" "$work/upstream" "$work/first" "$work/second"
cp "$here"/*.go "$here/go.mod" "$here/go.sum" "$work/vectors/"

if [ "$(git -C "$work/upstream" rev-parse HEAD 2>/dev/null || true)" != "$commit" ]; then
  git -C "$work/upstream" init --quiet
  git -C "$work/upstream" fetch --quiet --depth 1 https://github.com/sentinel-official/sentinel-solana.git "$commit"
  git -C "$work/upstream" checkout --quiet FETCH_HEAD
fi
if [ -n "$(git -C "$work/upstream" status --porcelain)" ]; then
  echo "the upstream checkout was changed" >&2
  exit 1
fi

cd "$work/vectors"
"$go" vet .
"$go" build -o "$work/vectors-program" .
rm -f "$work"/first/*.json "$work"/second/*.json
"$work/vectors-program" "$work/upstream/sentinel-programs/idl" "$work/first" "$commit"
"$work/vectors-program" "$work/upstream/sentinel-programs/idl" "$work/second" "$commit" >/dev/null
diff -r "$work/first" "$work/second"
echo "both runs wrote the same bytes"

if [ "${1:-}" = "--check" ]; then
  for file in "$work"/first/*.json; do cmp "$file" "$here/$(basename "$file")"; done
  echo "the files in the repo are up to date"
else
  cp "$work"/first/*.json "$here/"
fi
