#!/usr/bin/env bash
# Plays the private situations of tests/side/cases/*-private.json side by side with the public Go SDK, in WSL. Private,
# and never on GitHub: its output says how the other side ends.
#
# Needs, all of it there already, as nothing is downloaded:
#   - Go 1.27.5 or newer, as sentinel-go-sdk/go.mod names it, on the PATH, in /usr/local/go/bin or in SIDE_GO (a folder)
#   - the Go modules of the SDK in the module cache
#   - .work/public-daemon with the commit below
#   - one copy under /root/sjs with node_modules of the package-lock.json of today
# Uses no wallet, no network but 127.0.0.1, no namespace. Writes only to /root/sjs-side-private and /root/sjs/side.
# Usage (as root, in WSL, with a laptop slot): bash tests/side/private-in-wsl.sh
set -euo pipefail

COMMIT=044ee2c8dbbd9a57018d4e76070f5cef2ffd8d23
OWN=/root/sjs-side-private
here=$(cd "$(dirname "$0")/../.." && pwd)
source=$here/.work/public-daemon
export PATH="${SIDE_GO:-/usr/local/go/bin}:$PATH"

refuse() {
  echo "refused: $1" >&2
  exit 3
}

command -v go > /dev/null || refuse 'no go; name its folder in SIDE_GO'

# Straight from the commit, so that nothing which was changed in the folder since gets in.
mkdir -p "$OWN/cache"
rm -rf "$OWN/source"
mkdir "$OWN/source"
git -c safe.directory='*' -C "$source" archive "$COMMIT" sentinel-go-sdk sentinel-programs | tar -x -C "$OWN/source"
mkdir "$OWN/source/sentinel-go-sdk/js-side"
cp "$here"/vectors/side/*.go "$OWN/source/sentinel-go-sdk/js-side/"

# A build cache of its own leaves the other one alone; the rest keeps Go from downloading modules or another Go.
export GOCACHE="$OWN/cache" GOFLAGS=-mod=readonly GOPROXY=off GOTOOLCHAIN=local GOWORK=off
cd "$OWN/source/sentinel-go-sdk"
go version
go vet ./js-side
go build -o "$OWN/go-side" ./js-side

# test-linux.sh would call "npm ci" for a new copy. With the node_modules of another copy there is nothing to fetch.
lock=$(sha256sum "$here/package-lock.json" | cut -d' ' -f1)
if [ "$(cat /root/sjs/side/node_modules/.lock-hash 2>/dev/null || true)" != "$lock" ]; then
  [ ! -e /root/sjs/side/node_modules ] || refuse '/root/sjs/side/node_modules is of another package-lock.json'
  from=$(grep -lx "$lock" /root/sjs/*/node_modules/.lock-hash 2>/dev/null | head -n 1 || true)
  [ -n "$from" ] || refuse 'no copy under /root/sjs has the node_modules of this package-lock.json'
  mkdir -p /root/sjs/side
  cp -a "$(dirname "$from")" /root/sjs/side/node_modules
fi

export SENTINEL_GO_SIDE_PRIVATE="$OWN/go-side"
exec bash "$here/tools/test-linux.sh" side tests/side/go-private.test.ts
