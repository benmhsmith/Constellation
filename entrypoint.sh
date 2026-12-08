#!/bin/sh
# Copies your sf login from the read-only mount into memory (/tmp is a tmpfs).
# Why: the Salesforce library needs ~/.sfdx to be writable (it saves refreshed access
# tokens), and it only reads key.json when its mode is exactly 600. Your host files are
# never written to. When the container stops, the copy is gone.
set -eu
export HOME=/tmp/home
mkdir -p "$HOME/.sfdx" "$HOME/.sf"
chmod 700 "$HOME/.sfdx" "$HOME/.sf"

if ls /host-auth/.sfdx/*.json >/dev/null 2>&1; then
  cp /host-auth/.sfdx/*.json "$HOME/.sfdx/"
else
  echo "WARNING: no sf login found in C:\Users\<you>\.sfdx (only org: demo will work)." >&2
fi
if ls /host-auth/.sf/*.json >/dev/null 2>&1; then
  cp /host-auth/.sf/*.json "$HOME/.sf/"
fi
chmod 600 "$HOME"/.sfdx/*.json "$HOME"/.sf/*.json 2>/dev/null || true

if [ ! -f "$HOME/.sfdx/key.json" ] && ls "$HOME"/.sfdx/*@*.json >/dev/null 2>&1; then
  echo "WARNING: logins found but no ~/.sfdx/key.json. Log in again (Windows: sf org login web in PowerShell;" >&2
  echo "         Linux: set SF_USE_GENERIC_UNIX_KEYCHAIN=true first)." >&2
fi

exec "$@"
