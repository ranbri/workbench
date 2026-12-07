#!/bin/bash
set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_NAME="Start Workbench"
APP_BUNDLE="$DIR/$APP_NAME.app"

if ! command -v swiftc >/dev/null 2>&1; then
  echo "swiftc not found."
  echo "Install Xcode Command Line Tools first (needs internet): xcode-select --install"
  exit 1
fi

echo "Building $APP_NAME.app ..."
rm -rf "$APP_BUNDLE"
mkdir -p "$APP_BUNDLE/Contents/MacOS"

swiftc -O "$DIR/WorkbenchMenu.swift" -o "$APP_BUNDLE/Contents/MacOS/WorkbenchMenu"

cat > "$APP_BUNDLE/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleExecutable</key>
    <string>WorkbenchMenu</string>
    <key>CFBundleIdentifier</key>
    <string>local.workbench.menu</string>
    <key>CFBundleName</key>
    <string>Workbench</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleShortVersionString</key>
    <string>1.0</string>
    <key>LSUIElement</key>
    <true/>
    <key>LSMinimumSystemVersion</key>
    <string>11.0</string>
</dict>
</plist>
PLIST


# Ad-hoc sign now that the bundle is complete (Info.plist included) — signing
# right after swiftc, before Info.plist exists, seals a bundle that doesn't
# match its final contents. Gatekeeper then rejects it outright on any
# machine that actually quarantines it (a real download, not a local
# compile) with "code has no resources but signature indicates they must
# be present" — found by manually re-applying the quarantine flag to test
# the download path directly, since a locally-built app is never quarantined
# in the first place and so never hits this on the machine that built it.
codesign --force --deep -s - "$APP_BUNDLE"

echo "Built: $APP_BUNDLE"
echo "Double-click it to start Workbench and add the menu bar icon."
