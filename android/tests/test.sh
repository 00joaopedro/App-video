#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
dir=build/test
mkdir -p "$dir"
json=${JSON_TEST_JAR:-"$dir/json.jar"}
if [[ ! -e "$json" ]]; then
  curl -fsSL https://repo.maven.apache.org/maven2/org/json/json/20250517/json-20250517.jar -o "$json"
fi
echo "3ea61b2a06e31edf1c91134fe9106b0ebb16628be169f3db75bc7a2b06b45796  $json" | sha256sum -c -
cp="$json:$ANDROID_HOME/platforms/android-36/android.jar"
javac --release 17 -encoding UTF-8 -cp "$cp" -d "$dir" src/app/piloto/{Pilot,Rules,Trial}.java tests/Contract.java
java -ea -cp "$dir:$cp" app.piloto.Contract "$@"
