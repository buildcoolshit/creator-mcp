#!/usr/bin/env bash
# Builds "Creator MCP.app" (and a zip of it) in dist-mac/.
#
# The app carries everything it needs: its own Node.js and the built server. People who
# download it don't need Node, npm or a terminal.
#
# Needs: macOS with Xcode command line tools (swiftc), and the official Node.js 22.12+
# from nodejs.org (self-contained; Homebrew's node links to Homebrew libraries and won't work
# on other Macs). Override with NODE_BIN=/path/to/node.
#
# ARCH picks the chip: arm64 (Apple silicon, default on Apple silicon), x86_64 (Intel), or
# universal (both, about twice the size).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/dist-mac"
APP="$OUT/Creator MCP.app"
NODE_BIN="${NODE_BIN:-$(command -v node)}"
VERSION="$(node -p "require('$ROOT/package.json').version")"
ARCH="${ARCH:-$(uname -m)}"
case "$ARCH" in
  arm64 | x86_64) ARCHS=("$ARCH"); ZIP="Creator-MCP-mac-$ARCH.zip" ;;
  universal) ARCHS=(arm64 x86_64); ZIP="Creator-MCP-mac-universal.zip" ;;
  *) echo "ARCH must be arm64, x86_64 or universal" >&2; exit 1 ;;
esac

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }

say "Checking Node.js ($NODE_BIN)"
"$NODE_BIN" -e 'const [a,b]=process.versions.node.split(".").map(Number); if (a<22||(a===22&&b<12)) { console.error("Node 22.12+ needed, found "+process.version); process.exit(1) }'
if otool -L "$NODE_BIN" | grep -E '^\s' | grep -vE '^\s*(/System/Library/|/usr/lib/)' | grep -q .; then
  echo "This node links to libraries outside macOS, so it can't be bundled:" >&2
  otool -L "$NODE_BIN" >&2
  echo "Install the official Node.js from https://nodejs.org (or set NODE_BIN to it) and rerun." >&2
  exit 1
fi

say "Building the server"
(cd "$ROOT" && npm run build >/dev/null)

say "Assembling $APP"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/bin" "$APP/Contents/Resources/server"
if [ "$ARCH" = universal ]; then
  cp "$NODE_BIN" "$APP/Contents/Resources/bin/node"
else
  lipo "$NODE_BIN" -thin "$ARCH" -output "$APP/Contents/Resources/bin/node" 2>/dev/null \
    || cp "$NODE_BIN" "$APP/Contents/Resources/bin/node"
fi
chmod 755 "$APP/Contents/Resources/bin/node"
SERVER="$APP/Contents/Resources/server"
cp -R "$ROOT/dist" "$ROOT/app" "$SERVER/"
cp "$ROOT/package.json" "$ROOT/package-lock.json" "$ROOT/.env.example" "$ROOT/LICENSE" "$SERVER/"
rm -rf "$SERVER/dist/tests"
(cd "$SERVER" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error)
find "$SERVER/dist" -name '*.map' -delete
# Runtime needs only JavaScript: drop TypeScript sources, typings, source maps and docs.
find "$SERVER/node_modules" -type f \( -name '*.ts' -o -name '*.mts' -o -name '*.cts' -o -name '*.map' -o -name '*.md' \) -delete

say "Compiling the Mac app"
BUILD="$(mktemp -d)"
for arch in "${ARCHS[@]}"; do
  swiftc -O -target "$arch-apple-macos13.0" -o "$BUILD/CreatorMCP-$arch" "$ROOT/mac/CreatorMCP.swift" \
    -framework AppKit -framework WebKit
done
lipo -create -output "$APP/Contents/MacOS/CreatorMCP" "$BUILD"/CreatorMCP-*

say "Making the icon"
swift "$ROOT/mac/make-icon.swift" "$BUILD/AppIcon.iconset"
iconutil -c icns -o "$APP/Contents/Resources/AppIcon.icns" "$BUILD/AppIcon.iconset"

sed "s/__VERSION__/$VERSION/g" "$ROOT/mac/Info.plist" > "$APP/Contents/Info.plist"

say "Signing (ad hoc)"
codesign --force --deep --sign - "$APP"
codesign --verify --deep "$APP"

say "Zipping"
rm -f "$OUT/$ZIP"
ditto -c -k --keepParent "$APP" "$OUT/$ZIP"
rm -rf "$BUILD"

say "Done"
du -sh "$APP" "$OUT/$ZIP"
echo "Open it with:  open \"$APP\""
