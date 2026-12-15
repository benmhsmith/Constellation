#!/usr/bin/env bash
# Builds the Arch Linux package: dist/constellation-desktop-<version>-1-any.pkg.tar.zst
# Run on Arch from anywhere in the repository (CI runs it in an archlinux container):
#     ./build/linux/build.sh
# Needs base-devel (makepkg), nodejs and npm. Install the result with:
#     sudo pacman -U dist/constellation-desktop-*-any.pkg.tar.zst
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root"
v=$(node -p "require('./package.json').version")
[[ $v =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "package.json version '$v' is not X.Y.Z" >&2; exit 1; }
stage="$root/dist/arch"
rm -rf "$stage"; mkdir -p "$stage"
# The source as it is in this folder (tracked files, including changes not committed yet).
git ls-files -z | tar --null -T - -czf "$stage/constellation-$v.tar.gz" --transform "s,^,constellation-$v/,"
sed "s/^pkgver=.*/pkgver=$v/" build/linux/PKGBUILD > "$stage/PKGBUILD"
cp build/linux/constellation.install "$stage/"
cd "$stage"
PKGDEST="$root/dist" makepkg -f --cleanbuild "$@"
ls -l "$root"/dist/*.pkg.tar.*
