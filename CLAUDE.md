# Constellation

Local dashboard (Node 24, Express 5, ES modules) that runs on the user's own PC. Ships as a Windows installer
(Inno Setup, PowerShell) and an Arch Linux package. See CONTRIBUTING.md for branch and release rules.

## Checks (same as CI, run before you say a change is done)

```bash
npm ci
git ls-files '*.js' | while read -r f; do node --check "$f" || exit 1; done
scripts/check-private.sh
cp -n config/config.example.yaml config/config.yaml && PORT=8099 npm start   # must answer on http://127.0.0.1:8099/
```

There is no unit test suite yet. Windows installer and Arch package checks only run in CI
(`build/windows/smoke.ps1`, `build/linux/smoke.sh`); say so when a change touches them.

## Rules that are easy to break

- No AI features and no telemetry: nothing leaves the PC except calls to services the user connects. This is
  the product's promise to its users.
- This repo is public. Never commit organization or student data: report IDs, My Domain addresses, custom field
  API names (`Object__c.Field__c`), names, emails, phone numbers. Use placeholders such as `00OXXXXXXXXXXXXXXX`;
  real values belong in a private team setup file (TEAM-SETUP.md). `scripts/check-private.sh` catches known patterns.
- `config/config.yaml`, `.env`, `data/` and `secrets/` are the user's files. Updates must never overwrite them.
- PowerShell scripts must stay ASCII-only and parse in Windows PowerShell 5.1, because that is what ships with
  Windows 10/11. No PowerShell 7 syntax (`??`, ternaries, `&&` chains).

## Releasing

Bump `version` in `package.json`, add a CHANGELOG.md entry, merge to `main`, then tag `vX.Y.Z`. Ask before tagging
or pushing a tag: it publishes a release.
