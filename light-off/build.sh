#!/bin/sh
# Builds private/light-off.apk with the Android SDK and Android Studio's Java. Run from this folder in Git Bash.
set -e
SDK="$LOCALAPPDATA/Android/Sdk"; T="$SDK/build-tools/36.1.0"; JAR="$SDK/platforms/android-36/android.jar"; OUT=../private/light-off
export JAVA_HOME="/c/Program Files/Android/Android Studio/jbr"; export PATH="$JAVA_HOME/bin:$PATH"
mkdir -p "$OUT/classes"
"$T/aapt2" link -o "$OUT/base.apk" --manifest AndroidManifest.xml -I "$JAR"
javac -nowarn --release 11 -cp "$JAR" -d "$OUT/classes" src/lightoff/*.java
java -cp "$T/lib/d8.jar" com.android.tools.r8.D8 --min-api 28 --lib "$JAR" --output "$OUT" "$OUT"/classes/lightoff/*.class
python -c "import sys,zipfile; zipfile.ZipFile(sys.argv[1],'a').write(sys.argv[2],'classes.dex')" "$OUT/base.apk" "$OUT/classes.dex"
"$T/zipalign" -f 4 "$OUT/base.apk" "$OUT/aligned.apk"
java -jar "$T/lib/apksigner.jar" sign --ks "$USERPROFILE/.android/debug.keystore" --ks-pass pass:android --out ../private/light-off.apk "$OUT/aligned.apk"
java -jar "$T/lib/apksigner.jar" verify --print-certs ../private/light-off.apk | head -1
