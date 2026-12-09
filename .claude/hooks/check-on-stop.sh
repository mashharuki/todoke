#!/bin/bash
# Stop hook: run the full static-analysis suite (pnpm check) before Claude finishes.
# lint -> knip -> jscpd -> typecheck -> test -> build
#
# - Skips when stop_hook_active is true (prevents Stop loops).
# - Skips when the working tree is unchanged since the last passing run.
# - On failure: tail of the output to stderr, exit 2 (Claude must fix it).

set -uo pipefail

INPUT=$(cat)
if [ "$(echo "$INPUT" | jq -r '.stop_hook_active // false')" = "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
[ -d node_modules ] || exit 0
command -v pnpm >/dev/null 2>&1 || exit 0

STATE=".claude/logs/last-check.sha"
mkdir -p .claude/logs

fingerprint() {
  {
    git status --porcelain
    git diff HEAD
    git ls-files -o --exclude-standard -z | xargs -0 shasum 2>/dev/null
  } | shasum | cut -d' ' -f1
}

CURRENT=$(fingerprint)
if [ -f "$STATE" ] && [ "$(cat "$STATE")" = "$CURRENT" ]; then
  exit 0
fi

LOG=$(mktemp)
trap 'rm "$LOG" 2>/dev/null' EXIT

if pnpm check >"$LOG" 2>&1; then
  # Re-fingerprint: formatters may have rewritten files during the run.
  fingerprint >"$STATE"
  exit 0
fi

{
  echo "pnpm check failed. Fix the errors below, then finish again."
  tail -60 "$LOG"
} >&2
exit 2
