#!/usr/bin/env bash
# The real test of the Arch package, on a clean Arch machine (CI: the archlinux container, as root).
# Installs dist/constellation-desktop-*.pkg.tar.zst over an older build named constellation, sets it up for a new user with practice students, checks it
# answers, stops and starts it, installs it again over itself (an update), then removes it.
# There is no systemd user session in a container, so this also covers the launcher's fallback.
set -euo pipefail
pkg=$(ls dist/constellation-desktop-*-any.pkg.tar.zst | head -n1)
step() { echo "== $*"; }

step "Install $pkg over an older build that was still called constellation"
# A stand-in for the old package: same name, same /usr/bin/constellation. makepkg won't run as root.
id oldbuild >/dev/null 2>&1 || useradd -m oldbuild
sudo -u oldbuild -H bash -c 'mkdir -p ~/old && cd ~/old && cat > PKGBUILD <<"PKG"
pkgname=constellation
pkgver=0.11.0
pkgrel=1
arch=(any)
package() { install -d "$pkgdir/usr/bin"; printf "#!/bin/sh\necho old\n" > "$pkgdir/usr/bin/constellation"; chmod 755 "$pkgdir/usr/bin/constellation"; }
PKG
makepkg -f --noconfirm >/dev/null'
pacman -U --noconfirm /home/oldbuild/old/constellation-0.11.0-1-any.pkg.tar.zst
# pacman asks "Remove constellation?" (default No), so answer yes on purpose.
pacman -U "$pkg" < <(yes y)
pacman -Q constellation-desktop
pacman -Q constellation && { echo "the old package should be gone"; exit 1; } || true
desktop-file-validate /usr/share/applications/constellation.desktop
test -x /usr/bin/constellation
test -f /usr/lib/systemd/user/constellation.service

step "Refuses to set up as root"
out=$(constellation setup --yes --students demo 2>&1 || true)
grep -q 'without sudo' <<<"$out"
test ! -e /root/.config/constellation

id tester >/dev/null 2>&1 || useradd -m tester
as() { sudo -u tester -H bash -c "$1"; }
v=$(node -p "require('/usr/lib/constellation/app/package.json').version")

step "Not set up yet: status says so"
as 'constellation status' && { echo "status should fail before setup"; exit 1; } || true

step "The title draws in a terminal, and stays out of piped output"
as 'CONSTELLATION_HEADER=ascii script -qec "constellation header" /dev/null' | grep -q '#####'
test -z "$(as 'constellation header')"

step "Set up with practice students, no questions"
as 'constellation setup --yes --students demo --name Tester --email tester@example.com'
as 'grep -q "org: demo" ~/.config/constellation/config.yaml && test -f ~/.config/constellation/.env'
as 'test -d ~/.local/share/constellation/data && test -f ~/.local/state/constellation/server.log'
as 'test "$(stat -c %a ~/.local/share/constellation/secrets ~/.local/share/constellation/data | sort -u)" = 700'
as 'test ! -e ~/Constellation'
as 'constellation status' | grep -q "Running: v$v"
curl -fsS http://127.0.0.1:8080/api/panels | grep -q '"platform":"linux"'
curl -fsS http://127.0.0.1:8080/api/salesforce/roster | grep -q "students"   # practice students load
curl -fsS http://127.0.0.1:8080/ | grep -qi '<html'

step "A Salesforce sign-in made while Constellation runs is seen without a restart"
logins() { curl -fsS http://127.0.0.1:8080/api/salesforce/logins; }
logins | grep -q '"logins":\[\]'
cat > /tmp/fake-login.mjs <<'JS'
// A made-up sign-in, saved from another process the way `sf org login web` saves a real one.
const { StateAggregator } = await import('/usr/lib/constellation/app/node_modules/@salesforce/core/lib/index.js');
const s = await StateAggregator.getInstance();
s.orgs.set('fake@example.com', { username: 'fake@example.com', orgId: '00D000000000001', accessToken: 'fake', instanceUrl: 'http://127.0.0.1:9' });
await s.orgs.write('fake@example.com');
await s.aliases.setAndSave('work-org', 'fake@example.com');
JS
as 'SF_USE_GENERIC_UNIX_KEYCHAIN=true SF_DISABLE_LOG_FILE=true node /tmp/fake-login.mjs'
logins | grep -q '"aliases":\["work-org"\]'

step "Stop and start"
as 'constellation stop'
as 'constellation status' && { echo "should be stopped"; exit 1; } || true
as 'constellation start'
as 'constellation status' | grep -q "Running: v$v"

step "Update (install over itself), then set up again keeps the settings"
pacman -U --noconfirm "$pkg"
as 'constellation setup --yes'
as 'grep -q "myName: \"Tester\"" ~/.config/constellation/config.yaml'
as 'constellation restart'
as 'constellation status' | grep -q "Running: v$v"

step "An older ~/Constellation folder keeps working where it is"
as 'constellation stop'
id older >/dev/null 2>&1 || useradd -m older
old() { sudo -u older -H bash -c "$1"; }
old 'CONSTELLATION_HOME=~/Constellation constellation setup --yes --students demo --name Older --email older@example.com'
old 'CONSTELLATION_HOME=~/Constellation constellation stop'
old 'constellation start && constellation status' | grep -q "Running: v$v"
old 'test -f ~/Constellation/data/server.log && test ! -e ~/.config/constellation'
old 'constellation stop'

step "Remove"
as 'constellation stop'
pacman -R --noconfirm constellation-desktop
test ! -e /usr/bin/constellation
as 'test -f ~/.config/constellation/config.yaml'   # your own files stay
echo "All good."
