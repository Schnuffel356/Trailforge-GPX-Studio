#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "$(uname -s)" != Darwin ]]; then
  echo "Für den nativen Build werden macOS und die Xcode Command Line Tools benötigt." >&2
  exit 1
fi
npm run build:editor
app="build/Trailforge GPX Studio.app"
contents="$app/Contents"
mkdir -p "$contents/MacOS" "$contents/Resources"
cp macos/Info.plist "$contents/"
cp macos/Trailforge.icns macos/Lizenzhinweise.txt dist/Editor.html "$contents/Resources/"
xcrun --sdk macosx clang -arch x86_64 -arch arm64 -mmacosx-version-min=13.0 -fobjc-arc -fblocks -O2 \
  macos/Trailforge.m -framework Cocoa -framework WebKit -o "$contents/MacOS/Trailforge"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
echo "Fertig: $app"
