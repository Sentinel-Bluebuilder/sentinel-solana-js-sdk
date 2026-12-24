#!/usr/bin/env bash
# Writes src/generated/daemon/ from proto/daemon.proto, the public interface of the daemon.
# Usage: tools/generate-daemon.sh [--check]   --check fails when the folder differs from the generator's output.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="${SJS_NODE:-$HOME/sjs-spike/node/bin}:$PATH"

out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
node node_modules/@bufbuild/buf/bin/buf generate proto --template proto/buf.gen.yaml --output "$out"
if [ "${1:-}" = --check ]; then
  diff -r "$out/src/generated/daemon" src/generated/daemon
  echo 'src/generated/daemon is up to date'
else
  mkdir -p src/generated/daemon
  cp "$out"/src/generated/daemon/* src/generated/daemon/
fi
