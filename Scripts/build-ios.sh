#!/bin/sh
# Builds a Release simulator app (JavaScript bundled in, no Metro needed) and installs it with the given
# agent-device command. Used to capture screenshots: Scripts/build-ios.sh <agent-device> <simulator udid>
set -eu
cd "$(dirname "$0")/.."
CI=1 bunx expo prebuild -p ios >/dev/null
xcodebuild -workspace ios/Take5Inspector.xcworkspace -scheme Take5Inspector -configuration Release \
  -destination "platform=iOS Simulator,id=$2" -derivedDataPath ios/build -quiet
"$1" install com.brentvatne.take5inspector ios/build/Build/Products/Release-iphonesimulator/Take5Inspector.app
