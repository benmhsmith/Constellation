#!/usr/bin/env bash
# The real test of the Arch package, on a clean Arch machine (CI: the archlinux container, as root).
# Installs dist/constellation-*.pkg.tar.zst, sets it up for a new user with practice students, checks it
# answers, stops and starts it, installs it again over itself (an update), then removes it.
# There is no systemd user session in a container, so this also covers the launcher's fallback.
set -euo pipefail
pkg=$(ls dist/constellation-*-any.pkg.tar.zst | head -n1)
step() { echo "== $*"; }

step "Install $pkg"
pacman -U --noconfirm "$pkg"
desktop-file-validate /usr/share/applications/constellation.desktop
test -x /usr/bin/constellation
test -f /usr/lib/systemd/user/constellation.service

id tester >/dev/null 2>&1 || useradd -m tester
as() { sudo -u tester -H bash -c "$1"; }
v=$(node -p "require('/usr/lib/constellation/app/package.json').version")

step "Not set up yet: status says so"
as 'constellation status' && { echo "status should fail before setup"; exit 1; } || true

step "Set up with practice students, no questions"
as 'constellation setup --yes --students demo --name Tester --email tester@example.com'
as 'test -f ~/Constellation/config/config.yaml && grep -q "org: demo" ~/Constellation/config/config.yaml'
as 'constellation status' | grep -q "Running: v$v"
curl -fsS http://127.0.0.1:8080/api/panels | grep -q '"platform":"linux"'
curl -fsS http://127.0.0.1:8080/api/salesforce/roster | grep -q "students"   # practice students load
curl -fsS http://127.0.0.1:8080/ | grep -qi '<html'

step "Stop and start"
as 'constellation stop'
as 'constellation status' && { echo "should be stopped"; exit 1; } || true
as 'constellation start'
as 'constellation status' | grep -q "Running: v$v"

step "Update (install over itself), then set up again keeps the settings"
pacman -U --noconfirm "$pkg"
as 'constellation setup --yes'
as 'grep -q "myName: \"Tester\"" ~/Constellation/config/config.yaml'
as 'constellation restart'
as 'constellation status' | grep -q "Running: v$v"

step "Remove"
as 'constellation stop'
pacman -R --noconfirm constellation
test ! -e /usr/bin/constellation
as 'test -f ~/Constellation/config/config.yaml'   # your own files stay
echo "All good."
