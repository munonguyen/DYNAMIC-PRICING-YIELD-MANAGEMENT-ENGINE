#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 2 || ! -f $1 || -e $2 ]]; then
  echo "Usage: $0 app-release-unsigned.apk new-output.apk" >&2
  exit 2
fi

: "${ANDROID_BUILD_TOOLS_DIR:?Set this to the installed Android SDK build-tools version directory}"
: "${ARENA_ANDROID_KEYSTORE:?Set this to the project release keystore path}"
: "${ARENA_ANDROID_KEY_ALIAS:?Set the release key alias}"
: "${ARENA_ANDROID_STORE_PASSWORD:?Provide the release keystore password as an environment variable}"
: "${ARENA_ANDROID_KEY_PASSWORD:?Provide the release key password as an environment variable}"

if [[ ! -r $ARENA_ANDROID_KEYSTORE || $ARENA_ANDROID_KEY_ALIAS == androiddebugkey ]]; then
  echo 'Provide the ArenaPulse release key, not a debug key.' >&2
  exit 2
fi

temporary=$(mktemp -d)
trap 'rm -rf "$temporary"' EXIT
zipalign="$ANDROID_BUILD_TOOLS_DIR/zipalign"
apksigner="$ANDROID_BUILD_TOOLS_DIR/apksigner"

"$zipalign" -P 16 -f 4 "$1" "$temporary/aligned.apk"
"$apksigner" sign \
  --ks "$ARENA_ANDROID_KEYSTORE" --ks-key-alias "$ARENA_ANDROID_KEY_ALIAS" \
  --ks-pass env:ARENA_ANDROID_STORE_PASSWORD --key-pass env:ARENA_ANDROID_KEY_PASSWORD \
  --v4-signing-enabled false --out "$temporary/signed.apk" "$temporary/aligned.apk"
"$zipalign" -c -P 16 4 "$temporary/signed.apk"
"$apksigner" verify --print-certs "$temporary/signed.apk"
install -m 0644 "$temporary/signed.apk" "$2"
if command -v sha256sum >/dev/null; then
  sha256sum "$2"
else
  shasum -a 256 "$2"
fi
