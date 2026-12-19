#!/bin/zsh
# CP Screens: copies Blackmagic's DeckLink SDK headers into Vendor/DeckLinkSDK/include,
# so the next build sends screens out of the DeckLink Duo 2.
# Usage: Tools/install_decklink_sdk.sh ~/Downloads/"Blackmagic DeckLink SDK 15.0"
# (the unzipped SDK folder; the script finds Mac/include inside it).
# The headers are Blackmagic's and are never committed (.gitignore).
set -eu
cd "${0:A:h}/.."
SDK=${1:?Give the unzipped Blackmagic DeckLink SDK folder}
SRC=$(find "$SDK" -type f -name DeckLinkAPI.h -path '*Mac/include/*' -print -quit 2>/dev/null)
if [[ -z "$SRC" ]]; then
  echo "No Mac/include/DeckLinkAPI.h inside $SDK. Download the Desktop Video SDK from blackmagicdesign.com/developer and unzip it." >&2
  exit 1
fi
INC=${SRC:h}
if [[ ! -f "$INC/DeckLinkAPIDispatch.cpp" ]]; then
  echo "$INC has no DeckLinkAPIDispatch.cpp; the bridge needs it. Is this the macOS SDK?" >&2
  exit 1
fi
cp -R "$INC"/. Vendor/DeckLinkSDK/include/
echo "Copied the DeckLink headers from $INC"
# The bridge was compiled without DeckLink before; build it again from clean.
swift package clean
echo "Now build: Tools/make_app.sh release"
