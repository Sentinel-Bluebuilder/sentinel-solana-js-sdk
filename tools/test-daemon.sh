#!/usr/bin/env bash
# Runs the tests with real daemons in network namespaces of its own, so that their interfaces and firewall rules never
# touch the network of this computer. The node, the provider and the test are in the first one. The client is in the
# second, behind the first: its tunnel takes over every route, and its kill switch blocks everything else.
# Usage (as root): tools/test-daemon.sh <copy> <daemon program> <key file>
set -euo pipefail

copy=${1:?name of your copy}
program=${2:?daemon program}
key=${3:?key file of the test wallet}
here=$(cd "$(dirname "$0")" && pwd)
ns=sentinel-lab
net=10.219.7
client_ns=sentinel-lab-client
client_net=10.219.8
MOST_SECONDS=900 # counts from the moment the network is ours

export SENTINEL_LIVE_KEY="$key"
. "$here/may-run.sh"
may_run "$copy" network

# Another run on this computer that uses namespaces and forwarding must not see ours come and go.
if pgrep -x 'solana-test-val|pairs.test' > /dev/null; then
  echo 'refused: the other tests on this computer are running' >&2
  exit 3
fi

out=$(ip route show default | awk '{print $5; exit}')
forward=$(cat /proc/sys/net/ipv4/ip_forward)

clean() {
  ip netns pids "$client_ns" 2>/dev/null | xargs -r kill 2>/dev/null || true
  ip netns del "$client_ns" 2>/dev/null || true
  ip netns pids "$ns" 2>/dev/null | xargs -r kill 2>/dev/null || true
  ip netns del "$ns" 2>/dev/null || true
  ip link del lab-out 2>/dev/null || true
  iptables -t nat -D POSTROUTING -s "$net.0/24" -o "$out" -j MASQUERADE 2>/dev/null || true
  iptables -D FORWARD -s "$net.0/24" -j ACCEPT 2>/dev/null || true
  iptables -D FORWARD -d "$net.0/24" -j ACCEPT 2>/dev/null || true
  [ -z "${forward:-}" ] || echo "$forward" > /proc/sys/net/ipv4/ip_forward
  rm -rf "/etc/netns/$ns" "/etc/netns/$client_ns" "/root/$ns"
}
trap clean EXIT
trap 'exit 143' HUP INT TERM
# A run that was killed may have left something. No other run of ours has the network now.
clean

ip netns add "$ns"
ip link add lab-out type veth peer name lab-in
ip link set lab-in netns "$ns"
ip addr add "$net.1/24" dev lab-out
ip link set lab-out up
ip netns exec "$ns" ip addr add "$net.2/24" dev lab-in
ip netns exec "$ns" ip link set lab-in up
ip netns exec "$ns" ip link set lo up
ip netns exec "$ns" ip route add default via "$net.1"
echo 1 > /proc/sys/net/ipv4/ip_forward
iptables -t nat -A POSTROUTING -s "$net.0/24" -o "$out" -j MASQUERADE
iptables -I FORWARD -s "$net.0/24" -j ACCEPT
iptables -I FORWARD -d "$net.0/24" -j ACCEPT
mkdir -p "/etc/netns/$ns" "/etc/netns/$client_ns" "/root/$ns"
echo 'nameserver 1.1.1.1' > "/etc/netns/$ns/resolv.conf"
echo 'nameserver 1.1.1.1' > "/etc/netns/$client_ns/resolv.conf"

# Both ends of this pair and the rules for it are inside our namespaces.
ip netns add "$client_ns"
ip -n "$ns" link add client-out type veth peer name client-in netns "$client_ns"
ip -n "$ns" addr add "$client_net.1/24" dev client-out
ip -n "$ns" link set client-out up
ip -n "$client_ns" addr add "$client_net.2/24" dev client-in
ip -n "$client_ns" link set client-in up
ip -n "$client_ns" link set lo up
ip -n "$client_ns" route add default via "$client_net.1"
ip netns exec "$ns" sh -c 'echo 1 > /proc/sys/net/ipv4/ip_forward'
ip netns exec "$ns" iptables -t nat -A POSTROUTING -s "$client_net.0/24" -o lab-in -j MASQUERADE

install -m 700 "$program" "/root/$ns/sentinel-dvpnd"
SENTINEL_DVPND="/root/$ns/sentinel-dvpnd" \
  SENTINEL_LAB_HOST="$client_net.1" SENTINEL_LAB_CLIENT="$client_ns" \
  timeout -s TERM "$MOST_SECONDS" ip netns exec "$ns" bash "$here/test-linux.sh" "$copy" tests/live/daemon.test.ts \
  tests/live/daemon-folders.test.ts --no-file-parallelism
