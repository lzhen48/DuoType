#!/bin/zsh
# Installs build/mac/DuoType.app into ~/Library/Input Methods for the current user and registers it.
# Afterwards add it in System Settings → Keyboard → Input Sources → Edit → + → Chinese, Simplified → DuoType 中英.
set -euo pipefail
cd "${0:A:h}/.."

APP=build/mac/DuoType.app
DEST="$HOME/Library/Input Methods"
[[ -d $APP ]] || { echo "Run mac/build.sh first."; exit 1; }

codesign --verify --strict "$APP"
"$APP/Contents/MacOS/DuoType" --selftest
mkdir -p "$DEST"
pkill -x DuoType 2>/dev/null || true
rm -rf "$DEST/DuoType.app"
cp -R $APP "$DEST/"
"$DEST/DuoType.app/Contents/MacOS/DuoType" --register
echo "Installed to $DEST/DuoType.app"
echo "Next: System Settings → Keyboard → Input Sources → Edit… → + → Chinese, Simplified → DuoType 中英"
echo "Your encrypted profile is in the sandbox. Use 在访达中显示数据 in the DuoType menu."
