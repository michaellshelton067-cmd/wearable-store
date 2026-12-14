#!/usr/bin/env bash
set -euo pipefail
if [[ $(id -u) != 0 ]]; then echo 'Run as root'; exit 1; fi
if [[ $# != 1 || $1 != ssh-ed25519\ * ]]; then echo 'Pass a single Ed25519 public key as the argument'; exit 1; fi
key="$1"
# Validate key material without printing it.
tmp=$(mktemp); trap 'rm -f "$tmp"' EXIT
printf '%s\n' "$key" > "$tmp"
ssh-keygen -lf "$tmp" >/dev/null
if ! id wearable-deploy >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash wearable-deploy
fi
install -d -m 0755 /usr/local/sbin
cat > /usr/local/sbin/wearable-ci-status <<'STATUS'
#!/bin/sh
set -eu
[ "${SSH_ORIGINAL_COMMAND:-}" = status ] || { echo 'Only status is authorized'; exit 1; }
printf 'Host: '; hostname
printf 'Kernel: '; uname -r
printf 'CPU: '; nproc
free -h
df -h /
printf 'Docker: '; systemctl is-active docker || true
STATUS
chown root:root /usr/local/sbin/wearable-ci-status
chmod 0755 /usr/local/sbin/wearable-ci-status
# Keep the restricted key outside the user's writable control.
install -d -m 0755 -o root -g root /etc/ssh/wearable-ci
printf 'restrict,command="/usr/local/sbin/wearable-ci-status" %s\n' "$key" > /etc/ssh/wearable-ci/authorized_keys
chmod 0644 /etc/ssh/wearable-ci/authorized_keys
chown root:root /etc/ssh/wearable-ci/authorized_keys
cat > /etc/ssh/sshd_config.d/90-wearable-ci.conf <<'SSH'
Match User wearable-deploy
    AuthorizedKeysFile /etc/ssh/wearable-ci/authorized_keys
    AuthenticationMethods publickey
    PasswordAuthentication no
    KbdInteractiveAuthentication no
    PermitTTY no
    DisableForwarding yes
    ForceCommand /usr/local/sbin/wearable-ci-status
Match all
SSH
sshd -t
systemctl reload ssh
echo 'Restricted CI status account configured.'
