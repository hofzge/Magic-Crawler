#!/usr/bin/env bash
# Baut android/build/magic-crawler.apk ohne Gradle (Werkzeuge aus Ubuntu/Debian):
#   apt-get install android-sdk-build-tools android-sdk-platform-23 apksigner zipalign dalvik-exchange
# Die Weboberfläche (public/) und die Crawler-Logik (src/) werden unverändert eingebettet.
set -euo pipefail
cd "$(dirname "$0")"
ROOT=..
SDK=${ANDROID_HOME:-/usr/lib/android-sdk}
ANDROID_JAR=${ANDROID_JAR:-$SDK/platforms/android-23/android.jar}
VERSION_NAME=${VERSION_NAME:-$(node -p "require('$ROOT/package.json').version")}
VERSION_CODE=${VERSION_CODE:-$(git log --oneline 2>/dev/null | wc -l | tr -d ' ')}
[ "$VERSION_CODE" -gt 0 ] 2>/dev/null || VERSION_CODE=1
OUT=build

rm -rf "$OUT" && mkdir -p "$OUT/assets/www/mobile" "$OUT/res" "$OUT/classes" "$OUT/gen"

# 1) Web-Inhalte zusammenstellen
cp -r "$ROOT/public/." "$OUT/assets/www/"
cp -r "$ROOT/src" "$OUT/assets/www/src"
cp web/*.js web/*.css "$OUT/assets/www/mobile/"
node - "$OUT/assets/www/index.html" <<'JS'
const fs = require('fs');
const file = process.argv[2];
let html = fs.readFileSync(file, 'utf8');
const importMap = { imports: {
  'node:fs': '/mobile/node-fs.js', 'node:path': '/mobile/node-path.js', 'node:crypto': '/mobile/node-crypto.js',
} };
html = html.replace('<link rel="stylesheet" href="/style.css">',
  '<link rel="stylesheet" href="/style.css">\n  <link rel="stylesheet" href="/mobile/mobile.css">');
const before = html;
html = html.replace('<script type="module" src="/app.js"></script>',
  `<script src="/mobile/bridge.js"></script>\n  <script type="importmap">${JSON.stringify(importMap)}</script>\n  <script type="module" src="/mobile/main.js"></script>`);
if (html === before) throw new Error('Script-Tag in index.html nicht gefunden');
fs.writeFileSync(file, html);
JS

# 2) Ressourcen + Manifest
aapt2 compile --dir res -o "$OUT/res/res.zip"
aapt2 link -o "$OUT/unsigned.apk" -I "$ANDROID_JAR" --manifest AndroidManifest.xml \
  --min-sdk-version 24 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  -A "$OUT/assets" --java "$OUT/gen" "$OUT/res/res.zip"

# 3) Java -> Dalvik
javac -nowarn -Xlint:-options -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -d "$OUT/classes" \
  $(find java "$OUT/gen" -name '*.java')
dx --dex --min-sdk-version=24 --output="$OUT/classes.dex" "$OUT/classes"
(cd "$OUT" && zip -q -j unsigned.apk classes.dex)

# 4) Ausrichten + signieren (Debug-Schlüssel, damit Updates sich drüber installieren lassen)
zipalign -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
apksigner sign --ks debug.keystore --ks-pass pass:android --key-pass pass:android \
  --out "$OUT/magic-crawler.apk" "$OUT/aligned.apk"
apksigner verify "$OUT/magic-crawler.apk"
echo "Fertig: android/$OUT/magic-crawler.apk (Version $VERSION_NAME / $VERSION_CODE)"
