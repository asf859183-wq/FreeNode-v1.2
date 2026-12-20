#!/usr/bin/env bash
# Run on the LXD / Incus HOST. Creates a container that can run libvirt+KVM and installs FreeNode inside it.
#   sudo deploy/lxc-host-setup.sh NAME [PUBLIC_HOST]
# Env: CPUS=8 MEM=20GiB DISK=100GiB WEB_PORT=8000 PORT_BASE=20000 PORT_RANGE=200 CLI=lxc|incus IMAGE=...
set -euo pipefail
CT="${1:?usage: $0 CONTAINER_NAME [PUBLIC_HOST]}"
PUB="${2:-}"
CLI="${CLI:-$(command -v incus >/dev/null && echo incus || echo lxc)}"
command -v "$CLI" >/dev/null || { echo "$CLI not found"; exit 1; }
HAVE_KVM=1; [ -e /dev/kvm ] || { HAVE_KVM=0; echo "WARNING: host has no /dev/kvm -> VMs will use slow software emulation."; }
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CPUS="${CPUS:-8}"; MEM="${MEM:-20GiB}"; DISK="${DISK:-100GiB}"
WEB_PORT="${WEB_PORT:-8000}"; PORT_BASE="${PORT_BASE:-20000}"; PORT_RANGE="${PORT_RANGE:-200}"
PORT_END=$((PORT_BASE + PORT_RANGE - 1))
IMAGE="${IMAGE:-$([ "$CLI" = incus ] && echo images:ubuntu/22.04 || echo ubuntu:22.04)}"

if ! $CLI info "$CT" >/dev/null 2>&1; then
  echo "==> Launching $CT ($IMAGE)"
  $CLI launch "$IMAGE" "$CT" -c security.nesting=true -c limits.cpu="$CPUS" -c limits.memory="$MEM" -d root,size="$DISK"
else
  echo "==> Reusing existing container $CT"
  $CLI config set "$CT" security.nesting=true
fi
dev() { $CLI config device show "$CT" | grep -q "^$1:" || $CLI config device add "$CT" "$@"; }
[ "$HAVE_KVM" = 1 ] && dev kvm unix-char source=/dev/kvm path=/dev/kvm mode=0666 || true
dev tun unix-char source=/dev/net/tun path=/dev/net/tun mode=0666
[ -e /dev/vhost-net ] && dev vhost-net unix-char source=/dev/vhost-net path=/dev/vhost-net mode=0666 || true
dev freenode-web proxy listen=tcp:0.0.0.0:$WEB_PORT connect=tcp:127.0.0.1:$WEB_PORT
dev freenode-ssh proxy listen=tcp:0.0.0.0:$PORT_BASE-$PORT_END connect=tcp:127.0.0.1:$PORT_BASE-$PORT_END
echo "==> Restarting container to apply devices"
$CLI restart "$CT"
$CLI exec "$CT" -- bash -c 'for i in $(seq 1 60); do getent hosts archive.ubuntu.com >/dev/null && exit 0; sleep 2; done; exit 1'
echo "==> Copying FreeNode into the container"
$CLI exec "$CT" -- rm -rf /root/freenode
$CLI file push -r "$SRC" "$CT"/root/
$CLI exec "$CT" -- bash -c 'chmod +x /root/freenode/install.sh /root/freenode/deploy/freenode-fwd'
echo "==> Running installer inside the container"
$CLI exec "$CT" --env FN_PUBLIC_HOST="$PUB" --env FN_PORT_BASE="$PORT_BASE" -- bash -c 'cd /root/freenode && ./install.sh'
echo
echo "FreeNode is available on this host at http://HOST:$WEB_PORT/admin.html"
echo "VM SSH ports $PORT_BASE-$PORT_END on this host are forwarded into the container."
[ -n "$PUB" ] || echo "NOTE: set FN_PUBLIC_HOST in /etc/freenode.env inside the container to this host's public IP/domain, then: $CLI exec $CT -- systemctl restart freenode"
