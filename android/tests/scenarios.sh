#!/usr/bin/env bash
# Opcional: teste no host. Só classes compiladas do app, sem rede durante o JUnit.
set -euo pipefail
cd "$(dirname "$0")/.."
sdk="${ANDROID_HOME:?configure ANDROID_HOME}"
j="$PWD/build/robo"
mkdir -p "$j"/{deps,out}
if [[ -z "${TEST_DEPS_DIR:-}" ]]; then
  mvn -B -f tests/pom.xml org.apache.maven.plugins:maven-dependency-plugin:3.8.1:copy-dependencies -DoutputDirectory="$j/deps"
  for aar in "$j"/deps/*.aar; do unzip -p "$aar" classes.jar > "${aar%.aar}-classes.jar"; done
fi
deps=${TEST_DEPS_DIR:-"$j/deps"}
cp="$PWD/build/classes:$j/out:$deps/*"
javac --release 17 -encoding UTF-8 -cp "$sdk/platforms/android-36/android.jar:$cp" -d "$j/out" tests/Scenario.java
java -ea -XX:ActiveProcessorCount=4 -Xmx1024m -Drobolectric.offline=true -Drobolectric.dependency.dir="$deps" \
  -cp "$cp" org.junit.runner.JUnitCore app.piloto.Scenario
