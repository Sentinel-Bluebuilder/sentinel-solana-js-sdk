# Sourced by the scripts that run tests on this computer. Runs go side by side: they share no port, no copy and no
# wallet. A test that changes the network of the computer goes alone. SJS_MIN_FREE_GB changes the memory limit.
may_run() { # $1: the copy that is used; $2: "network" for a test that changes the network of the computer
  [ -z "${SJS_GUARDED:-}" ] || return 0
  local free least=${SJS_MIN_FREE_GB:-3} kind=-s
  mkdir -p "$HOME/sjs"

  # The locks go in one order, so that two runs never wait for each other.
  exec 7> "$HOME/sjs/.copy-$1"
  wait_for 7 -x "another run in the copy $1"
  if [ -n "${SENTINEL_LIVE_KEY:-}" ]; then
    exec 8> "$HOME/sjs/.wallet"
    wait_for 8 -x 'another run with the test wallet'
  fi
  [ "${2:-}" != network ] || kind=-x
  exec 9> "$HOME/sjs/.running"
  wait_for 9 "$kind" 'the runs before'

  # A limit of 0 is none, so there is nothing to ask Windows.
  if [ "$least" = 0 ]; then
    export SJS_GUARDED=1
    return 0
  fi
  free=$(powershell.exe -NoProfile -Command \
    '[int][Math]::Floor((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB)' < /dev/null | tr -dc 0-9)
  if [ -z "$free" ] || [ "$free" -lt "$least" ]; then
    echo "refused: ${free:-unknown} GB of memory are free, $least are needed" >&2
    return 1
  fi
  export SJS_GUARDED=1
}

wait_for() { # $1: file descriptor; $2: -s or -x; $3: what is waited for
  flock -n "$2" "$1" && return 0
  echo "waiting for the end of $3" >&2
  flock "$2" "$1"
}
