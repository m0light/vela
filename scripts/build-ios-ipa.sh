#!/usr/bin/env bash
# Build the iOS app without signing and package it as an unsigned IPA.
# Run on macOS after `node scripts/build-mobile.mjs ios` (which builds the
# renderer with the mobile CSP and runs `cap sync ios`).
#
# The IPA is intentionally unsigned: each device signs it with its own free
# Apple ID through SideStore/Sideloadly, so CI needs no Apple credentials.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

DERIVED="$ROOT/ios/build/DerivedData"
PAYLOAD_DIR="$ROOT/ios/build/Payload"
OUT="$ROOT/dist/vela-ios-unsigned.ipa"
APP_DIR="$DERIVED/Build/Products/Release-iphoneos/App.app"

xcodebuild -version
xcodebuild \
  -project ios/App/App.xcodeproj \
  -scheme App \
  -configuration Release \
  -sdk iphoneos \
  -derivedDataPath "$DERIVED" \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGN_IDENTITY="" \
  build

if [[ ! -d "$APP_DIR" ]]; then
  echo "error: expected app bundle was not produced at $APP_DIR" >&2
  exit 1
fi

rm -rf "$PAYLOAD_DIR" "$OUT"
mkdir -p "$PAYLOAD_DIR" "$(dirname "$OUT")"
cp -R "$APP_DIR" "$PAYLOAD_DIR/App.app"

# `ditto` preserves the bundle metadata and permissions iOS expects.
(
  cd "$ROOT/ios/build"
  ditto -c -k --sequesterRsrc --keepParent Payload "$OUT"
)

ls -lh "$OUT"
