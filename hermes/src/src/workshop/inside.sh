#!/bin/bash
# Makes a fresh Ubuntu 26.04 into a machine Hermes can work in: a user that may do anything on it, everyday tools,
# Docker, and the desktop and browser that Hermes's Agent Screen shows. Run as root. It can run again.
#   inside.sh <Hermes's public SSH key> [<how people reach what it serves>]
set -euo pipefail
KEY=$1 REACH=${2:-Nobody can open a port of this machine from outside.}
export DEBIAN_FRONTEND=noninteractive

# On a disk of its own, if there is one, /work outlives the system: projects, home, Docker and who the machine is to SSH.
disk=$(ls /dev/disk/by-id/*incus_work 2>/dev/null | head -1 || true)
if [ -n "$disk" ]; then
  blkid "$disk" >/dev/null || mkfs.ext4 -q -L work "$disk"
  grep -q '^LABEL=work' /etc/fstab || echo 'LABEL=work /work ext4 defaults,nofail 0 2' >> /etc/fstab
  systemctl daemon-reload
fi
mkdir -p /work; mountpoint -q /work || [ -z "$disk" ] || mount /work
mkdir -p /work/.docker /work/.containerd /work/.ssh-host
id hermes >/dev/null 2>&1 || useradd --uid 2000 --create-home --home-dir /work/.home --shell /bin/bash hermes
chown hermes:hermes /work /work/.home

apt-get update -q
apt-get install -yq --no-install-recommends \
  openssh-server sudo ca-certificates curl unattended-upgrades \
  git gh jq ripgrep fd-find tmux less nano zip unzip rsync tree file htop \
  build-essential python3-venv python3-pip pipx nodejs npm sqlite3 ffmpeg imagemagick pandoc poppler-utils \
  docker.io docker-compose-v2 docker-buildx \
  tigervnc-standalone-server xfce4-panel xfwm4 xfdesktop4 xfce4-settings xfce4-terminal \
  dbus-x11 x11-xserver-utils x11-utils x11-xkb-utils xauth at-spi2-core python3-pil \
  fonts-dejavu-core fonts-liberation fonts-noto-color-emoji

# It may do anything here, and nobody signs in with a password. Hermes opens a connection for each thing it does at
# once, so SSH's usual ten aren't enough.
echo 'hermes ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/hermes; chmod 440 /etc/sudoers.d/hermes
usermod -aG docker hermes
install -d -m 700 -o hermes -g hermes /work/.home/.ssh
echo "$KEY" > /work/.home/.ssh/authorized_keys; chown hermes:hermes /work/.home/.ssh/authorized_keys
[ -f /work/.ssh-host/key ] || ssh-keygen -q -t ed25519 -N '' -C workshop -f /work/.ssh-host/key
cat > /etc/ssh/sshd_config.d/10-hermes.conf <<'CONF'
HostKey /work/.ssh-host/key
AllowUsers hermes
PasswordAuthentication no
MaxSessions 200
MaxStartups 60:30:200
CONF

# Containers and their data stay with /work too; containerd keeps the images.
mkdir -p /etc/docker /etc/containerd
echo '{"data-root": "/work/.docker"}' > /etc/docker/daemon.json
printf 'version = 3\nroot = "/work/.containerd"\n' > /etc/containerd/config.toml

# The desktop's driver and the browser, where Hermes looks for them. The driver's version and sums are those of
# docker/sandbox-desktop.Dockerfile in Hermes's own repository. Ubuntu keeps a browser like this one from starting
# its own sandbox, and the machine is one already.
if [ "$(cua-driver --version 2>/dev/null)" != "cua-driver 0.28.2" ]; then
  tmp=$(mktemp -d); arch=$(uname -m); arch=${arch/aarch64/arm64}
  curl -fsSL --retry 3 -o "$tmp/cua.tgz" "https://github.com/trycua/cua/releases/download/cua-driver-rs-v0.28.2/cua-driver-rs-0.28.2-linux-$arch-binary.tar.gz"
  case $arch in
    x86_64) sum=a1d99fd04bb4927ef5ffdbe60eb91ed8b51a2bab60e10fc604a75bd59ce69c3e;;
    arm64) sum=55e8a32839a4ac369a773df4dac87b345bd4567779221ade4a5e39223a45a2e8;;
  esac
  echo "$sum  $tmp/cua.tgz" | sha256sum -c --quiet
  tar -xzf "$tmp/cua.tgz" -C "$tmp"; install -m 755 "$(find "$tmp" -name cua-driver -type f | head -1)" /usr/local/bin/cua-driver
  rm -rf "$tmp"
fi
export PLAYWRIGHT_BROWSERS_PATH=/opt/playwright
npx --yes playwright@1.66.1 install --with-deps chromium
chmod -R a+rX /opt/playwright
grep -q PLAYWRIGHT_BROWSERS_PATH /etc/environment || echo 'PLAYWRIGHT_BROWSERS_PATH=/opt/playwright' >> /etc/environment
echo 'kernel.apparmor_restrict_unprivileged_userns = 0' > /etc/sysctl.d/60-hermes.conf
sysctl -q --system || true

npm install --global --silent bun@1.5.0
sudo -u hermes -H pipx install --quiet uv || true
sudo -u hermes -H pipx ensurepath >/dev/null || true

# It keeps itself up to date, and restarts at night when an update asks for it.
cat > /etc/apt/apt.conf.d/52-hermes <<'CONF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "05:15";
CONF

# Hermes calls two folders what they're called in its pod: its skills, which it copies into its home here, and the one
# a browser remembers from before there was a machine.
mkdir -p /opt/data
ln -sfn /work/.home/.hermes/skills /opt/data/skills
ln -sfn /work /opt/data/workspace
echo "$REACH" > /etc/workshop
loginctl enable-linger hermes 2>/dev/null || true
systemctl restart containerd docker ssh
echo "Ready for Hermes."
