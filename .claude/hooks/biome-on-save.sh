#!/bin/bash
# PostToolUse hook: Biome format + lint --fix on the edited file
# Matcher: Edit|Write
#
# Silent on success. Remaining lint errors go to stderr with exit 2,
# which feeds them back to Claude.

set -uo pipefail

INPUT=$(cat)
FILE_PATH=$(echo "$INPUT" | jq -r '.tool_input.file_path // .tool_input.filePath // empty')

if [ -z "$FILE_PATH" ] || [ ! -f "$FILE_PATH" ]; then
  exit 0
fi

case "$FILE_PATH" in
  *.ts|*.tsx|*.js|*.jsx|*.mjs|*.cjs|*.json|*.jsonc|*.css|*.html) ;;
  *) exit 0 ;;
esac

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
[ -x node_modules/.bin/biome ] || exit 0

if ! OUT=$(node_modules/.bin/biome check --write --no-errors-on-unmatched "$FILE_PATH" 2>&1); then
  echo "Biome errors in $FILE_PATH:" >&2
  echo "$OUT" | tail -40 >&2
  exit 2
fi
exit 0
