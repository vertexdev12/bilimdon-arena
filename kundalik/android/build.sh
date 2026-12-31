#!/bin/bash
# APK yig'ish. Kerak: apt install aapt apksigner zipalign dalvik-exchange openjdk-21-jdk
# KEYSTORE - imzo kaliti (.jks). Yangilanish o'rnatilishi uchun har safar O'SHA kalit ishlatiladi.
set -euo pipefail
cd "$(dirname "$0")"
: "${KEYSTORE:?KEYSTORE=/yo\'l/kundalik.jks ko\'rsating}"; PASS=${KEYSTORE_PASS:-kundalik}
JAR=${ANDROID_JAR:-$HOME/.cache/android-all-14.jar}
[ -f "$JAR" ] || { mkdir -p "$(dirname "$JAR")"; curl -sfL -o "$JAR" https://repo1.maven.org/maven2/org/robolectric/android-all/14-robolectric-10818077/android-all-14-robolectric-10818077.jar; }
rm -rf build; mkdir -p build/{gen,classes}
aapt package -f -m -J build/gen -M AndroidManifest.xml -S res -A ../app -I "$JAR" -0 arsc -F build/raw.apk
javac -nowarn --release 8 -Xlint:-options -cp "$JAR" -d build/classes $(find src build/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=24 --output=build/classes.dex build/classes
(cd build && aapt add raw.apk classes.dex >/dev/null)
zipalign -f -p 4 build/raw.apk build/aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-pass "pass:$PASS" --min-sdk-version 24 --out build/Kundalik.apk build/aligned.apk
apksigner verify --min-sdk-version 24 build/Kundalik.apk && ls -l build/Kundalik.apk
