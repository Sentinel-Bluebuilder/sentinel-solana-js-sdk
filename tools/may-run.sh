# Sourced by the scripts that run tests on this computer. More than one test file needs free memory, and no run starts
# while another one is going. SJS_MIN_FREE_GB changes the limit.
may_run() { # $1: "one" for a single test file, "many" for more
  exec 9> "$HOME/sjs/.running"
  if ! flock -n 9; then
    echo 'another test run is going; waiting for its end' >&2
    flock 9
  fi
  [ "$1" = one ] && return 0
  if pgrep -f 'pairs.test|solana-test-validator' > /dev/null; then
    echo 'refused: the other tests on this computer (a validator) are running' >&2
    return 1
  fi
  local free least=${SJS_MIN_FREE_GB:-5}
  free=$(powershell.exe -NoProfile -Command \
    '[int][Math]::Floor((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB)' < /dev/null | tr -dc 0-9)
  if [ -z "$free" ] || [ "$free" -lt "$least" ]; then
    echo "refused: ${free:-unknown} GB of memory are free, $least are needed for more than one test file" >&2
    return 1
  fi
}
