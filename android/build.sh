#!/bin/bash
# Builds Couchside for Android with Ubuntu's own packages: aapt apksigner zipalign dalvik-exchange libandroid-23-java android-framework-res openjdk
# usage: build.sh <keystore> <password file> <output.apk>
set -e; cd "$(dirname "$0")"; JAR=/usr/lib/android-sdk/platforms/android-23/android.jar; RES=/usr/share/android-framework-res/framework-res.apk; NAME=$(node -p "require('../package.json').version"); CODE=$(node -p "'$NAME'.split('.').reduce((a,b)=>a*1000+Number(b),0)")
rm -rf out; mkdir -p out/{classes,dex,assets/www/vendor}
npx esbuild web/phone-core.js --bundle --format=iife --platform=browser --target=chrome90 --define:fetch=globalThis.__fetch --alias:fs=./web/shim/fs.js --alias:path=./web/shim/path.js --alias:crypto=./web/shim/crypto.js --alias:http=./web/shim/none.js --outfile=out/assets/www/phone-core.js --log-level=warning
cp ../ui/*.js ../ui/style.css out/assets/www/; rm -f out/assets/www/{mini-page,titlebar,play}.js; cp -r ../ui/vendor/* out/assets/www/vendor/; cp web/index.html web/phone.css web/youtube-clean.js out/assets/www/
sed "s/@CODE@/$CODE/;s/@NAME@/$NAME/" AndroidManifest.xml > out/AndroidManifest.xml
mkdir -p out/stubs; J="javac -nowarn -Xlint:-options -source 8 -target 8"
$J -bootclasspath $JAR -d out/stubs $(find stubs -name '*.java') 2>/dev/null
$J -bootclasspath $JAR:out/stubs -d out/classes java/home/couchside/app/*.java 2>out/javac.log || { cat out/javac.log; exit 1; }
dalvik-exchange --dex --min-sdk-version=26 --output=out/dex/classes.dex out/classes
aapt package -f -M out/AndroidManifest.xml -S res -A out/assets -I $RES -0 woff2 -F out/raw.apk; (cd out/dex && aapt add ../raw.apk classes.dex >/dev/null)
zipalign -f 4 out/raw.apk out/aligned.apk; apksigner sign --ks "$1" --ks-pass "file:$2" --out "$3" out/aligned.apk; apksigner verify --min-sdk-version 26 "$3" && ls -la "$3"
