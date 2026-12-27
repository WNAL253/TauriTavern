#!/usr/bin/env bash
set -euo pipefail

# Local macOS build script for TauriTavern iOS 15 unsigned IPA.
# Usage:
#   ./scripts/build-ios15-unsigned-ipa.sh
# Optional env vars:
#   TAURITAVERN_IOS_POLICY_PROFILE=full   (full | ios_internal_full | ios_external_beta)
#   ENABLE_HTTP=1                         (1 = allow HTTP for local/LAN APIs, 0 = HTTPS only)

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

IOS_POLICY_PROFILE="${TAURITAVERN_IOS_POLICY_PROFILE:-full}"
ENABLE_HTTP="${ENABLE_HTTP:-1}"

echo "==> Checking macOS build prerequisites..."
for cmd in xcodebuild rustup cargo node pnpm perl zip; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "error: missing required command: $cmd" >&2
    exit 1
  fi
done

xcodebuild -version

if ! rustup target list --installed | grep -qx "aarch64-apple-ios"; then
  echo "==> Installing Rust target aarch64-apple-ios..."
  rustup target add aarch64-apple-ios
fi

echo "==> Installing JS dependencies & building frontend bundles..."
pnpm install --frozen-lockfile
pnpm run web:build

PBX="src-tauri/crates/tauritavern/gen/apple/tauritavern.xcodeproj/project.pbxproj"
INFO_PLIST="src-tauri/crates/tauritavern/gen/apple/tauritavern_iOS/Info.plist"
PBX_BAK="$(mktemp)"
PLIST_BAK="$(mktemp)"
BUILD_START="$(mktemp)"
cp "$PBX" "$PBX_BAK"
cp "$INFO_PLIST" "$PLIST_BAK"

cleanup() {
  cp "$PBX_BAK" "$PBX" || true
  cp "$PLIST_BAK" "$INFO_PLIST" || true
  rm -f "$PBX_BAK" "$PLIST_BAK" "$BUILD_START" || true
}
trap cleanup EXIT

if [ "$ENABLE_HTTP" = "1" ]; then
  echo "==> Enabling arbitrary HTTP transport security for local/LAN APIs..."
  ./scripts/ci/configure-mobile-http.sh enable ios
fi

echo "==> Patching Xcode project for unsigned archive build..."
perl -0pi -e '
  s/^\s*CODE_SIGN_ENTITLEMENTS = .*;\n//mg;
  s/CODE_SIGN_IDENTITY = "iPhone Developer";/CODE_SIGNING_ALLOWED = NO;\n\t\t\t\tCODE_SIGNING_REQUIRED = NO;\n\t\t\t\tCODE_SIGN_STYLE = Manual;\n\t\t\t\tCODE_SIGN_IDENTITY = "";/g;
' "$PBX"

echo "==> Building unsigned iOS archive via Tauri CLI (thin LTO for faster local builds)..."
touch "$BUILD_START"
set +e
TAURITAVERN_IOS_POLICY_PROFILE="$IOS_POLICY_PROFILE" \
TAURITAVERN_SKIP_WEB_BUILD=1 \
CARGO_PROFILE_RELEASE_LTO=thin \
CARGO_PROFILE_RELEASE_CODEGEN_UNITS=4 \
  pnpm run ios:build -- --verbose
tauri_exit=$?
set -e
echo "tauri ios build exited with status $tauri_exit (exportArchive failure without cert is expected)"

# Export can fail without a signing certificate. Accept only a completed archive from this invocation.
archive_info="$(find src-tauri/crates/tauritavern/gen/apple/build -type f -path '*.xcarchive/Info.plist' -newer "$BUILD_START" -print)"
if [ -z "$archive_info" ] || [[ "$archive_info" == *$'\n'* ]]; then
  echo "error: Expected exactly one new .xcarchive (tauri exit $tauri_exit). Refusing to package an old app." >&2
  exit 1
fi
app_path="${archive_info%/Info.plist}/Products/Applications/TauriTavern.app"
if [ ! -f "$app_path/TauriTavern" ]; then
  echo "error: Missing executable in new archive: $app_path" >&2
  exit 1
fi
echo "==> Found built app bundle: $app_path"

min_os="$(/usr/libexec/PlistBuddy -c 'Print :MinimumOSVersion' "$app_path/Info.plist")"
version="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app_path/Info.plist")"
echo "==> Verifying MinimumOSVersion=$min_os Version=$version"
test "$min_os" = "15.0"
test -d "$app_path/assets/default"
test -d "$app_path/assets/frontend-templates"

if nm -u "$app_path/TauriTavern" | grep -E 'OBJC_CLASS_\$_(UIGlassEffect|UICornerConfiguration|UIViewLayoutRegion|NSSymbolBreatheEffect|BGContinuedProcessingTask|BGContinuedProcessingTaskRequest)'; then
  echo "error: Found static reference to an iOS 18+/26+ Objective-C class" >&2
  exit 1
fi

mkdir -p "$REPO_ROOT/build"
ipa_name="TauriTavern-${version}-ios15-unsigned.ipa"
ipa_path="$REPO_ROOT/build/$ipa_name"
stage_dir="$REPO_ROOT/build/ipa-stage"
rm -rf "$stage_dir" "$ipa_path"
mkdir -p "$stage_dir/Payload"
cp -R "$app_path" "$stage_dir/Payload/TauriTavern.app"
(cd "$stage_dir" && zip -qry "$ipa_path" Payload)
rm -rf "$stage_dir"

echo ""
echo "✅ Build succeeded!"
echo "IPA:    $ipa_path"
echo "SHA256: $(shasum -a 256 "$ipa_path" | awk '{print $1}')"
