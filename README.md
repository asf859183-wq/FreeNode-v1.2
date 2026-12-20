# FreeNode — free VPS platform with real KVM provisioning

## Quickstart (any Linux, Codespaces, no systemd)
    ./freenode setup     # installs QEMU/ssh tools, downloads Ubuntu image into ./data
    ./freenode           # REAL VMs.  Small host?  FN_VM_RAM_MB=2048 FN_VM_VCPUS=2 FN_VM_DISK_GB=20 ./freenode
    ./freenode demo      # FAKE VMs, UI testing only
Open /admin.html once to create the admin. Self-service is on by default: any signed-in user clicks "Create my server".
Every ready machine has an "Open terminal" button: a browser terminal (xterm.js over a built-in WebSocket -> ssh bridge).
The terminal page loads xterm.js from cdn.jsdelivr.net, so the browser needs internet access.

## Backends (FN_BACKEND)
- qemu (default for install.sh, auto-selected when libvirt is absent): runs `qemu-system-x86_64` directly with cloud-init and user-mode
  networking (`hostfwd` public port -> VM:22). Needs no libvirt, bridge, iptables, sudo or root, so it works inside LXC and on any Linux host.
  VMs are started as background daemons that survive service restarts and are relaunched after a host reboot.
- libvirt: virt-install + libvirt NAT/bridge (`FN_BACKEND=libvirt ./install.sh`).
Provisioning always runs in a background thread: the user sees "Provisioning" in the dashboard while the VM boots, then gets IP/port/password.


## A) Run inside an LXC/LXD/Incus container (recommended for you)
On the LXD/Incus HOST (the host needs /dev/kvm; if the host is itself a VM, enable nested virtualisation):

    unzip freenode-website.zip -d freenode && cd freenode
    chmod +x deploy/lxc-host-setup.sh
    sudo CPUS=8 MEM=20GiB DISK=100GiB deploy/lxc-host-setup.sh freenode-ct YOUR_PUBLIC_IP

This creates the container with security.nesting, passes /dev/kvm, /dev/net/tun (and vhost-net) into it, forwards
host ports 8000 (web) and 20000-20199 (VM SSH) into the container, copies FreeNode in and runs install.sh.
Then open http://HOST:8000/admin.html, create the admin, and click "Provision KVM machine(s)".

Already have a container? Do it by hand on the host (use `incus` instead of `lxc` if applicable):

    lxc config set CT security.nesting true
    lxc config device add CT kvm unix-char source=/dev/kvm path=/dev/kvm mode=0666
    lxc config device add CT tun unix-char source=/dev/net/tun path=/dev/net/tun mode=0666
    lxc restart CT
    # inside CT:  sudo ./install.sh

Proxmox LXC: add to /etc/pve/lxc/ID.conf, then restart the CT (a privileged CT may be required):
    features: nesting=1
    lxc.cgroup2.devices.allow: c 10:232 rwm
    lxc.cgroup2.devices.allow: c 10:200 rwm
    lxc.mount.entry: /dev/kvm dev/kvm none bind,create=file
    lxc.mount.entry: /dev/net/tun dev/net/tun none bind,create=file

Inside a container install.sh automatically sets libvirt qemu.conf (remember_owner=0, security_driver="none", qemu as root-in-container)
and uses the built-in TCP forwarder (FN_FORWARD_MODE=proxy), so no iptables DNAT or sudo helper is needed.
Each VM is 8 GB: give the container at least (VMs x 8 GB + 2 GB) memory and set FN_MAX_VMS accordingly.

## No /dev/kvm? (software emulation)
Without KVM, FreeNode automatically uses QEMU software emulation (FN_VIRT_TYPE=auto -> qemu). It works anywhere, including
cloud VMs without nested virtualisation, but VMs are 10-50x slower and take several minutes to boot (boot timeout 20 min).
Fine for testing, not for real users. Force a mode with FN_VIRT_TYPE=kvm|qemu in /etc/freenode.env; FN_REQUIRE_KVM=1 makes install.sh refuse to continue without KVM.
To get KVM: enable VT-x/AMD-V in BIOS; on a cloud VM choose a provider/instance that allows nested virtualisation (or bare metal).

## B) Install directly on a Linux host (Debian/Ubuntu)
    sudo ./install.sh        # uses iptables DNAT via a validated helper; set FN_NETWORK=bridge=br0 for bridged VMs

## Dev mode (no KVM needed)
    ./freenode               # http://127.0.0.1:8000, FN_DRY_RUN=1 (fake VMs)

## How it works
qemu-img overlay (40 GB) -> virt-install (4 vCPU, 8 GB, --virt-type kvm, virtio, cloud-init root password + SSH) ->
wait for DHCP lease and SSH -> forward PUBLIC_HOST:port -> VM:22. Ports are the lowest free in FN_PORT_BASE..+FN_PORT_RANGE
and are reused after a VM is destroyed. Forwarders are restored automatically when the service restarts.
Only SSH is forwarded. For web apps users need extra forwards or bridged/routed IPs.

## Config (/etc/freenode.env)
HOST, PORT, FREENODE_DB, FN_DATA_DIR, FN_BASE_IMAGE, FN_NETWORK, FN_PUBLIC_HOST, FN_FORWARD_MODE (proxy|iptables),
FN_PORT_BASE, FN_PORT_RANGE, FN_MAX_VMS, FN_BOOT_TIMEOUT, SECURE_COOKIE.
Keep FN_PORT_RANGE >= FN_MAX_VMS and make sure the same range is forwarded from the host.

## Security
Free public VPS get abused (mining, spam, DDoS). Add egress limits, email verification/captcha and monitoring before opening signups.
Use HTTPS (set SECURE_COOKIE=1). SSH passwords are stored in plain text in SQLite so owners can view them; protect freenode.db.
Disabling the AppArmor/security driver for qemu in a container is a trade-off: VM isolation then relies on KVM and the container boundary.
