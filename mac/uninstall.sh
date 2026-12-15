#!/bin/zsh
# Removes DuoType from ~/Library/Input Methods. Switch to another input source first.
# The personal dictionary in the app sandbox is kept.
set -euo pipefail
pkill -x DuoType 2>/dev/null || true
rm -rf "$HOME/Library/Input Methods/DuoType.app"
echo "Removed DuoType. Remove it from System Settings → Keyboard → Input Sources if it is still listed."
