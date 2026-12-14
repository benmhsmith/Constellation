#!/usr/bin/env bash
# Fails if organization-specific or personal values appear in tracked files.
# Organization names and domains are not listed here, so that this public file names no one: they come from
# the PRIVATE_PATTERNS environment variable (one extended regex per line; in CI, the repository variable).
set -euo pipefail
patterns=(
  '00O[A-Za-z0-9]{12,15}'     # real Salesforce report IDs (placeholders use X: 00OXXXXXXXXXXXXXXX)
  '[A-Za-z0-9_]+__c\.[A-Za-z0-9_]+__c'   # custom object.field API names
  '@agentforce\.com'
)
if [[ -n "${PRIVATE_PATTERNS:-}" ]]; then
  while IFS= read -r p; do [[ -n "$p" ]] && patterns+=("$p"); done <<< "$PRIVATE_PATTERNS"
fi
fail=0
for p in "${patterns[@]}"; do
  hits=$(git grep -nIiE "$p" -- . ':!scripts/check-private.sh' ':!package-lock.json' | grep -v '00OXXXXXXXXXXXXXXX' || true)
  if [[ -n "$hits" ]]; then echo "::error::Private-looking value matched /$p/:"; echo "$hits"; fail=1; fi
done
exit $fail
