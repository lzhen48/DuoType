#!/bin/zsh
# Requires a local build. Use a distinct test app and a disposable Keychain entry.
set -euo pipefail
cd "${0:A:h}/.."
OUT=build/mac
# IMKServer may return an object even when its name registration failed.
IME=$OUT/DuoType.app
codesign --verify --strict "$IME"
"$IME/Contents/MacOS/DuoType" --selftest
server=$("$IME/Contents/MacOS/DuoType" --check-server 2>&1)
if [[ "$server" != "InputMethodKit server initialized" ]]; then
  echo "InputMethodKit registration check failed. Check for another running copy."
  exit 1
fi
echo "InputMethodKit registered its local connection without diagnostics"
APP=$OUT/DuoTypePrivacyTest.app
mkdir -p "$APP/Contents/MacOS"
cp mac/Info.plist "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c 'Set :CFBundleIdentifier com.duotype.inputmethod.DuoTypePrivacyTest' "$APP/Contents/Info.plist"
FLAGS=()
if [[ -e $OUT/vfs/overlay.yaml ]]; then
  FLAGS=(-vfsoverlay "$OUT/vfs/overlay.yaml" -Xcc -ivfsoverlay -Xcc "$OUT/vfs/overlay.yaml")
fi
swiftc -swift-version 5 $FLAGS mac/Sources/Vault.swift mac/Tests/Sandbox/main.swift -o "$APP/Contents/MacOS/DuoType"
codesign --force --sign - --entitlements mac/Privacy.entitlements "$APP"
"$APP/Contents/MacOS/DuoType"
