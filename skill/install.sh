#!/usr/bin/env bash
# Install the Open Food Facts Claude Code skill into the user's profile.
#
# Usage (from a clone):
#   ./skill/install.sh
#
# Usage (one-liner, no clone):
#   curl -fsSL https://raw.githubusercontent.com/cldt-fr/openfoodfact-remote-mcp/main/skill/install.sh | bash

set -euo pipefail

REPO_RAW="https://raw.githubusercontent.com/cldt-fr/openfoodfact-remote-mcp/main"
SKILL_NAME="openfoodfacts"
SCOPE="${SCOPE:-user}"   # user | project

case "$SCOPE" in
  user)    TARGET_DIR="$HOME/.claude/skills/$SKILL_NAME" ;;
  project) TARGET_DIR="$PWD/.claude/skills/$SKILL_NAME"  ;;
  *) echo "SCOPE must be 'user' or 'project'" >&2; exit 1 ;;
esac

echo "Installing skill '$SKILL_NAME' into $TARGET_DIR"
mkdir -p "$TARGET_DIR"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
LOCAL_SKILL="$SCRIPT_DIR/$SKILL_NAME/SKILL.md"

if [[ -f "$LOCAL_SKILL" ]]; then
  cp "$LOCAL_SKILL" "$TARGET_DIR/SKILL.md"
  echo "Copied from local checkout."
else
  curl -fsSL "$REPO_RAW/skill/$SKILL_NAME/SKILL.md" -o "$TARGET_DIR/SKILL.md"
  echo "Downloaded from $REPO_RAW."
fi

echo
echo "Done. Restart Claude Code (or reload skills) to pick it up."
echo
echo "Next step: connect the MCP server so the skill has tools to call."
echo "  claude mcp add openfoodfacts http://localhost:3000/mcp --transport http"
echo
echo "Then in a Claude Code session, the skill will trigger automatically"
echo "whenever you ask about a food product, barcode, or nutrition info."
