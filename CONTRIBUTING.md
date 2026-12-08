# Contributing

- Work on a branch and open a pull request against `main`. CI must pass.
- Keep the app's rules: no AI, no telemetry, nothing leaves the user's PC except calls to the services they connect.
- **No organization or student data in the repo.** No report IDs, My Domain addresses, custom field API names,
  names, emails or phone numbers. Put team values in a team setup file (see TEAM-SETUP.md) and share it privately.
  `scripts/check-private.sh` runs in CI and fails on known patterns; add your own org's patterns to the
  `PRIVATE_PATTERNS` repository variable (one regex per line).
- PowerShell scripts stay ASCII-only and Windows PowerShell 5.1 compatible.

## Releasing
1. Bump `version` in `package.json` and add a CHANGELOG entry. Merge to `main`.
2. Tag it: `git tag v0.9.0 && git push origin v0.9.0` (or create the release from the GitHub Releases page with a new tag).
3. The Release workflow checks that the tag matches `package.json`, runs CI (which builds
   `Constellation-Setup-0.9.0.exe` on Windows and tests it there), and publishes the installer plus its SHA-256
   on the Releases page.
