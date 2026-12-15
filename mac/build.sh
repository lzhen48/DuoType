#!/bin/zsh
# Builds build/mac/DuoType.app (the macOS input method) and build/mac/duotype-tests.
# Needs Python 3 and the Xcode Command Line Tools (swiftc). No Xcode project is required.
set -euo pipefail
cd "${0:A:h}/.."

OUT=build/mac
APP=$OUT/DuoType.app
mkdir -p $OUT

# Some Command Line Tools releases ship SwiftBridging twice (module.modulemap and bridging.modulemap),
# which stops every Swift build that imports Foundation. Hide the duplicate from this build only.
SWIFTC=(swiftc -swift-version 5)
CLT_SWIFT=$(dirname "$(xcrun --find swiftc)")/../include/swift
if [[ -f $CLT_SWIFT/bridging.modulemap ]] && grep -q "module SwiftBridging" $CLT_SWIFT/module.modulemap 2>/dev/null; then
  mkdir -p $OUT/vfs && : > $OUT/vfs/empty.modulemap
  DIR=${CLT_SWIFT:A}
  print -r -- "{\"version\":0,\"case-sensitive\":\"false\",\"roots\":[{\"type\":\"directory\",\"name\":\"$DIR\",\"contents\":[{\"type\":\"file\",\"name\":\"module.modulemap\",\"external-contents\":\"${OUT:A}/vfs/empty.modulemap\"}]}]}" > $OUT/vfs/overlay.yaml
  SWIFTC+=(-vfsoverlay $OUT/vfs/overlay.yaml -Xcc -ivfsoverlay -Xcc $OUT/vfs/overlay.yaml)
  echo "• Working around the duplicate SwiftBridging module map in $DIR"
fi

echo "• Building the shared engine"
python3 src/browser-build.py --engine-only

echo "• Assembling $APP"
rm -rf $APP
mkdir -p $APP/Contents/MacOS $APP/Contents/Resources
cp mac/Info.plist $APP/Contents/Info.plist
{ cat build/engine-web.js; printf '\n'; cat mac/glue.js; } > $APP/Contents/Resources/engine.js

$SWIFTC -O mac/MakeIcon.swift -o $OUT/make-icon
$OUT/make-icon $APP/Contents/Resources/icon.tiff

SOURCES=(mac/Sources/*.swift)
FRAMEWORKS=(-framework Cocoa -framework InputMethodKit -framework JavaScriptCore -framework Carbon)
ARCHS=()
for arch in arm64 x86_64; do
  if $SWIFTC -O -module-name DuoType -target $arch-apple-macos12 $SOURCES $FRAMEWORKS \
       -o $OUT/DuoType-$arch 2>$OUT/swiftc-$arch.log; then
    ARCHS+=($OUT/DuoType-$arch)
  else
    echo "  ($arch build skipped, see $OUT/swiftc-$arch.log)"
  fi
done
(( ${#ARCHS} )) || { cat $OUT/swiftc-*.log; exit 1; }
lipo -create $ARCHS -output $APP/Contents/MacOS/DuoType
rm -f $ARCHS
echo "  architectures: $(lipo -archs $APP/Contents/MacOS/DuoType)"

codesign --force --sign - --entitlements mac/Privacy.entitlements $APP
codesign --verify --strict $APP
echo "• Building tests"
$SWIFTC -O -module-name DuoTypeTests mac/Sources/Vault.swift mac/Sources/Engine.swift mac/Sources/Composer.swift mac/Tests/main.swift \
  -framework JavaScriptCore -o $OUT/duotype-tests
echo "Done: $APP"
