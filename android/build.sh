#!/usr/bin/env bash
# Só para o piloto. A chave local nunca é empacotada ou enviada.
set -euo pipefail
# A versão de CI e de bancada NÃO constitui um canal permanente.
mode=${1:---lab}
if [[ "$mode" == --update ]]; then
  prior=$(realpath -e "${2:?informe o APK anterior fora de android/build}")
  key=$(realpath -e "${PILOT_KEYSTORE:?informe o keystore permanente}")
elif [[ "$mode" == --owner ]]; then
  key=$(realpath -e "${PILOT_KEYSTORE:?informe o keystore permanente}")
elif [[ "$mode" != --lab && "$mode" != --ci ]]; then
  echo 'Use --ci, --lab, --owner ou --update APK_ANTERIOR.' >&2; exit 2
fi
cd "$(dirname "$0")"
sdk="${ANDROID_HOME:?configure ANDROID_HOME}"
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-36/android.jar"
export PATH="$tools:$PATH"
out=$PWD/build
if [[ "${key:-}" == "$out/"* || "${prior:-}" == "$out/"* ]]; then
  echo 'Mantenha keystore e APK anterior fora da área temporária de build.' >&2; exit 1
fi
umask 077
rm -rf "$out"
mkdir -p "$out"/{classes,dex,gen} .local
aapt2 compile --dir res -o "$out/res.zip"
aapt2 link -I "$platform" --manifest AndroidManifest.xml --java "$out/gen" -o "$out/base.apk" "$out/res.zip"
javac --release 17 -encoding UTF-8 -cp "$platform" -d "$out/classes" src/app/piloto/*.java "$out"/gen/app/piloto/lab/R.java
(cd "$out/classes" && jar cf ../code.jar .)
d8 --min-api 29 --lib "$platform" --output "$out/dex" "$out/code.jar"
(cd "$out/dex" && zip -q -0 -j ../base.apk classes*.dex)
zipalign -f -p 4 "$out/base.apk" "$out/aligned.apk"
apk=plataforma-teste.apk
if [[ "$mode" == --owner || "$mode" == --update ]]; then
  : "${PILOT_KS_PASS:?informe a senha por ambiente protegido}"
  apksigner sign --ks "$key" --ks-key-alias "${PILOT_ALIAS:-piloto}" --ks-pass env:PILOT_KS_PASS \
    --key-pass env:PILOT_KS_PASS --out "$out/$apk" "$out/aligned.apk"
else
  key=.local/android-debug.jks
  if [[ "$mode" == --ci ]]; then key="$out/ci.jks"; fi
  if [[ ! -e "$key" ]]; then
    keytool -genkeypair -alias androiddebugkey -keystore "$key" -keyalg RSA -keysize 2048 \
      -storepass android -keypass android -validity 3650 -dname 'CN=Android Debug Piloto'
  fi
  apksigner sign --ks "$key" --ks-pass pass:android --out "$out/$apk" "$out/aligned.apk"
fi
apksigner verify --verbose --print-certs "$out/$apk"
zipalign -c -p 4 "$out/$apk"
if [[ "$mode" == --update ]]; then
  trap 'rm -f "$out/$apk" "$out/$apk.idsig"' ERR
  python3 tests/update.py "$prior" "$out/$apk"
  trap - ERR
fi
(cd "$out" && sha256sum "$apk" | tee "$apk.sha256")
