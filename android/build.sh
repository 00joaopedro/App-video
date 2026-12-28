#!/usr/bin/env bash
# Só para o piloto. A chave local nunca é empacotada ou enviada.
set -euo pipefail
cd "$(dirname "$0")"
sdk="${ANDROID_HOME:?configure ANDROID_HOME}"
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-36/android.jar"
export PATH="$tools:$PATH"
out=$PWD/build
umask 077
rm -rf "$out"
mkdir -p "$out"/{classes,dex,gen} .local
aapt2 compile --dir res -o "$out/res.zip"
aapt2 link -I "$platform" --manifest AndroidManifest.xml --java "$out/gen" -o "$out/base.apk" "$out/res.zip"
javac --release 17 -encoding UTF-8 -cp "$platform" -d "$out/classes" src/app/piloto/*.java "$out"/gen/app/piloto/R.java
(cd "$out/classes" && jar cf ../code.jar .)
d8 --min-api 29 --lib "$platform" --output "$out/dex" "$out/code.jar"
(cd "$out/dex" && zip -q -0 -j ../base.apk classes*.dex)
zipalign -f -p 4 "$out/base.apk" "$out/aligned.apk"
key=.local/android-debug.jks
if [[ ! -e "$key" ]]; then
  keytool -genkeypair -alias androiddebugkey -keystore "$key" -keyalg RSA -keysize 2048 \
    -storepass android -keypass android -validity 3650 -dname 'CN=Android Debug Piloto'
fi
apk=plataforma-teste.apk
apksigner sign --ks "$key" --ks-pass pass:android --out "$out/$apk" "$out/aligned.apk"
apksigner verify --verbose --print-certs "$out/$apk"
zipalign -c -p 4 "$out/$apk"
(cd "$out" && sha256sum "$apk" | tee "$apk.sha256")
