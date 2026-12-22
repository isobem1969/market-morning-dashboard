#!/bin/bash
# 株式指標（Mac）を作って ~/Applications に置く。Macのターミナルで実行する（Xcodeのコマンドラインツールが必要）。
#   bash build-mac-app.sh            （このフォルダの MarketMorningMac.swift を使う）
#   curl -fsSL <このファイルのraw URL> | bash   （GitHubから最新を取って作る）
set -euo pipefail
NAME="株式指標（Mac）"
DEST="$HOME/Applications"
RAW="https://raw.githubusercontent.com/isobem1969/market-morning-dashboard/main"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

HERE="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || true)"
if [ -n "$HERE" ] && [ -f "$HERE/MarketMorningMac.swift" ]; then
  cp "$HERE/MarketMorningMac.swift" "$WORK/app.swift"
  if [ -f "$HERE/../public/icon-512.png" ]; then cp "$HERE/../public/icon-512.png" "$WORK/icon.png"; fi
fi
[ -f "$WORK/app.swift" ] || curl -fsSL "$RAW/mac/MarketMorningMac.swift" -o "$WORK/app.swift"
[ -f "$WORK/icon.png" ] || curl -fsSL "$RAW/public/icon-512.png" -o "$WORK/icon.png"

APP="$WORK/$NAME.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
echo "1/4 プログラムを組み立てています…"
swiftc -O -parse-as-library -swift-version 5 -o "$APP/Contents/MacOS/MarketMorningMac" "$WORK/app.swift" -framework Cocoa -framework WebKit

echo "2/4 アイコンを作っています…"
SET="$WORK/AppIcon.iconset"; mkdir "$SET"
for s in 16 32 128 256 512; do
  sips -z $s $s "$WORK/icon.png" --out "$SET/icon_${s}x${s}.png" >/dev/null
  d=$((s*2)); sips -z $d $d "$WORK/icon.png" --out "$SET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$SET" -o "$APP/Contents/Resources/AppIcon.icns"

cat > "$APP/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>$NAME</string>
  <key>CFBundleDisplayName</key><string>$NAME</string>
  <key>CFBundleIdentifier</key><string>io.github.isobem1969.market-morning.mac</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>MarketMorningMac</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleDevelopmentRegion</key><string>ja</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.finance</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
EOF

echo "3/4 署名しています（このMac用）…"
codesign --force --deep --sign - "$APP"

echo "4/4 アプリケーションフォルダに置いています…"
mkdir -p "$DEST"
rm -rf "$DEST/$NAME.app"
cp -R "$APP" "$DEST/"
open "$DEST/$NAME.app"
echo "完了：$DEST/$NAME.app"
