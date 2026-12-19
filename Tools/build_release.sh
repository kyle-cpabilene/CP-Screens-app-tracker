#!/bin/zsh
# A release build of CP Screens for other Macs: universal, signed with your
# Developer ID (hardened runtime with Tools/release.entitlements, timestamp),
# notarized, stapled, zipped into Release/.
# Modified for CP Screens: the signing identity and notary profile come from
# the environment instead of being Churchfront's.
#   DEVELOPER_ID="Developer ID Application: Your Church (TEAMID)" NOTARY_PROFILE=cpscreens-notary Tools/build_release.sh
# Make the notary profile once with: xcrun notarytool store-credentials cpscreens-notary
# For the booth Mac alone you don't need this: Tools/make_app.sh release is enough.
set -eu
cd "${0:A:h}/.."
IDENTITY=${DEVELOPER_ID:?Set DEVELOPER_ID to your Developer ID Application identity}
PROFILE=${NOTARY_PROFILE:?Set NOTARY_PROFILE to your notarytool keychain profile}
W=$(mktemp -d -t cuescreensrelease)
MCPB_IDENTITY="$IDENTITY" Tools/make_mcpb.sh
Tools/make_app.sh release
APP="Release/CP Screens.app"
codesign --force --deep --options runtime --timestamp \
  --entitlements Tools/release.entitlements --sign "$IDENTITY" "$APP"
codesign --verify --deep --strict "$APP"
ditto -c -k --sequesterRsrc --keepParent "$APP" $W/notary.zip
xcrun notarytool submit $W/notary.zip --keychain-profile $PROFILE --no-s3-acceleration --wait
xcrun stapler staple "$APP"
spctl --assess --type execute --verbose=2 "$APP"
OUT="Release/CP Screens $(date +%Y-%m-%d).zip"
rm -f "$OUT"
ditto -c -k --sequesterRsrc --keepParent "$APP" "$OUT"
print "Signed, notarized and stapled: $OUT"
