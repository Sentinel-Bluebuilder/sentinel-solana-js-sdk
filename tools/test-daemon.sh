#!/usr/bin/env bash
# Runs the test with real daemons in a network namespace of its own, so that their interfaces and firewall rules never
# touch the network of this computer. Usage (as root): tools/test-daemon.sh <copy> <daemon program> <key file>
set -euo pipefail

copy=${1:?name of your copy}
program=${2:?daemon program}
key=${3:?key file of the test wallet}
here=$(cd "$(dirname "$0")" && pwd)
ns=sentinel-lab
net=10.219.7

# Another run on this computer that uses namespaces and forwarding must not see ours come and go.
if pgrep -x 'solana-test-val|pairs.test' > /dev/null; then
  echo 'refused: the other tests on this computer are running' >&2
  exit 3
fi

out=$(ip route show default | awk '{print $5; exit}')
forward=$(cat /proc/sys/net/ipv4/ip_forward)

clean() {
  ip netns pids "$ns" 2>/dev/null | xargs -r kill 2>/dev/null || true
  ip netns del "$ns" 2>/dev/null || true
  ip link del lab-out 2>/dev/null || true
  iptables -t nat -D POSTROUTING -s "$net.0/24" -o "$out" -j MASQUERADE 2>/dev/null || true
  iptables -D FORWARD -s "$net.0/24" -j ACCEPT 2>/dev/null || true
  iptables -D FORWARD -d "$net.0/24" -j ACCEPT 2>/dev/null || true
  echo "$forward" > /proc/sys/net/ipv4/ip_forward
  rm -rf "/etc/netns/$ns" "/root/$ns"
}
trap clean EXIT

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
mkdir -p "/etc/netns/$ns" "/root/$ns"
echo 'nameserver 1.1.1.1' > "/etc/netns/$ns/resolv.conf"

install -m 700 "$program" "/root/$ns/sentinel-dvpnd"
SENTINEL_DVPND="/root/$ns/sentinel-dvpnd" SENTINEL_LIVE_KEY="$key" \
  ip netns exec "$ns" bash "$here/test-linux.sh" "$copy" tests/live/daemon.test.ts --no-file-parallelism
