#!/usr/bin/env bash
# FreeNode installer for Debian/Ubuntu. Run as root:  sudo ./install.sh
#   FN_BACKEND=qemu    (default) direct QEMU, no libvirt/bridge/iptables; works in LXC and on any host
#   FN_BACKEND=libvirt libvirt + virt-install (NAT/bridge networking)
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root (sudo ./install.sh)"; exit 1; }
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="${FN_BACKEND:-qemu}"
IMG_URL="${FN_IMAGE_URL:-https://cloud-images.ubuntu.com/jammy/current/jammy-server-cloudimg-amd64.img}"
SUMS_URL="$(dirname "$IMG_URL")/SHA256SUMS"
DATA=/var/lib/freenode
IN_CT=0; if systemd-detect-virt --container -q 2>/dev/null; then IN_CT=1; fi

echo "==> Checking virtualisation support (container: $IN_CT, backend: $BACKEND)"
grep -Eq '(vmx|svm)' /proc/cpuinfo || echo "WARNING: no VT-x/AMD-V flag visible (nested virtualisation off?)."
if [ ! -e /dev/kvm ]; then
  [ "${FN_REQUIRE_KVM:-0}" = 1 ] && { echo "ERROR: /dev/kvm is missing."; exit 1; }
  echo "WARNING: /dev/kvm is missing -> SOFTWARE EMULATION (FN_VIRT_TYPE=qemu): VMs work but are 10-50x slower."
fi
if [ "$BACKEND" = libvirt ] && [ "$IN_CT" = 1 ] && [ ! -e /dev/net/tun ]; then echo "ERROR: /dev/net/tun missing in the container (needed by libvirt)."; exit 1; fi

echo "==> Installing packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y python3 qemu-system-x86 qemu-utils cloud-image-utils genisoimage openssh-client curl ca-certificates
if [ "$BACKEND" = libvirt ]; then
  apt-get install -y qemu-kvm libvirt-daemon-system libvirt-clients virtinst iptables
  if [ "$IN_CT" = 1 ]; then
    mkdir -p /etc/libvirt; touch /etc/libvirt/qemu.conf
    sed -i '/^# freenode-container-begin/,/^# freenode-container-end/d' /etc/libvirt/qemu.conf
    printf '# freenode-container-begin\nremember_owner = 0\nsecurity_driver = "none"\nuser = "root"\ngroup = "root"\n# freenode-container-end\n' >> /etc/libvirt/qemu.conf
  fi
  systemctl enable libvirtd; systemctl restart libvirtd
  virsh net-autostart default >/dev/null 2>&1 || true
  virsh net-start default >/dev/null 2>&1 || virsh net-info default 2>/dev/null | grep -q 'Active:.*yes' || echo "WARNING: libvirt NAT network could not start. Use FN_BACKEND=qemu or a bridge."
fi

echo "==> Creating service user and directories"
id freenode >/dev/null 2>&1 || useradd --system --home "$DATA" --shell /usr/sbin/nologin freenode
getent group kvm >/dev/null && usermod -aG kvm freenode || true
getent group libvirt >/dev/null && usermod -aG libvirt freenode || true
mkdir -p /opt/freenode "$DATA/images" "$DATA/vms"
chmod 755 "$DATA" "$DATA/images"
cp -r "$SRC/server.py" "$SRC/provisioner.py" "$SRC/forwarder.py" "$SRC/public" /opt/freenode/
chown -R root:root /opt/freenode
chown freenode:freenode "$DATA/vms"; chmod 755 "$DATA/vms"

echo "==> Downloading and verifying base image"
if [ ! -f "$DATA/images/base.qcow2" ]; then
  curl -fL "$IMG_URL" -o "$DATA/images/base.download"
  want="$(curl -fsSL "$SUMS_URL" | awk -v f="*$(basename "$IMG_URL")" '$2==f{print $1}')"
  got="$(sha256sum "$DATA/images/base.download" | awk '{print $1}')"
  [ -n "$want" ] && [ "$want" = "$got" ] || { echo "Checksum mismatch - aborting"; rm -f "$DATA/images/base.download"; exit 1; }
  mv "$DATA/images/base.download" "$DATA/images/base.qcow2"; chmod 644 "$DATA/images/base.qcow2"
fi

if [ "$BACKEND" = libvirt ]; then
  install -m 750 -o root -g root "$SRC/deploy/freenode-fwd" /usr/local/sbin/freenode-fwd
  echo 'freenode ALL=(root) NOPASSWD: /usr/local/sbin/freenode-fwd' > /etc/sudoers.d/freenode
  chmod 440 /etc/sudoers.d/freenode; visudo -cf /etc/sudoers.d/freenode >/dev/null
fi

echo "==> Writing /etc/freenode.env"
if [ ! -f /etc/freenode.env ]; then
  PUB="${FN_PUBLIC_HOST:-$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')}"
  cat > /etc/freenode.env <<EOF
HOST=0.0.0.0
PORT=8000
FREENODE_DB=$DATA/freenode.db
FN_DATA_DIR=$DATA
FN_BASE_IMAGE=$DATA/images/base.qcow2
FN_BACKEND=$BACKEND
# Address users SSH to (this server's public IP or domain)
FN_PUBLIC_HOST=$PUB
# Each VM gets one SSH port in FN_PORT_BASE..FN_PORT_BASE+FN_PORT_RANGE-1 (keep RANGE >= MAX_VMS)
FN_PORT_BASE=${FN_PORT_BASE:-20000}
FN_PORT_RANGE=200
FN_MAX_VMS=10
# auto = KVM if /dev/kvm exists, otherwise slow software emulation (kvm|qemu to force)
FN_VIRT_TYPE=auto
# libvirt backend only:
FN_NETWORK=network=default
FN_FORWARD_MODE=$([ "$IN_CT" = 1 ] && echo proxy || echo iptables)
# Set to 1 once the site is behind HTTPS
SECURE_COOKIE=0
EOF
  chmod 640 /etc/freenode.env; chgrp freenode /etc/freenode.env
fi

echo "==> Starting service"
install -m 644 "$SRC/deploy/freenode.service" /etc/systemd/system/freenode.service
systemctl daemon-reload
systemctl enable --now freenode
echo
echo "Done. Open http://$(hostname -I | awk '{print $1}'):8000/admin.html to create the administrator."
echo "Put HTTPS (Caddy/nginx) in front before going public, then set SECURE_COOKIE=1 in /etc/freenode.env."
