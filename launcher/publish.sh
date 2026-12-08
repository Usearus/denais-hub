#!/bin/sh
# Builds the launcher and puts it in the web app, with the version the tablet compares against.
# Raise launcherVersion in gradle.properties first. Needs JAVA_HOME set to JDK 17.
set -e
cd "$(dirname "$0")"
./gradlew assembleDebug --console=plain -q
cp app/build/outputs/apk/debug/app-debug.apk ../web/public/home-hub.apk
version=$(sed -n 's/^launcherVersion=\([0-9]*\).*/\1/p' gradle.properties)
echo "export const LATEST_LAUNCHER = $version;" > ../web/src/lib/launcher-version.ts
echo "Launcher version $version is ready in web/public"
