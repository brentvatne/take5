#!/bin/sh
# Captures the main screens on iPad, where the tabs sit at the top: welcome, Patch, Library, MIDI, Settings.
#   Scripts/capture-ipad.sh <agent-device command> <bundle id> <output dir>
set -eu
AD=$1 APP=$2 OUT=$3
mkdir -p "$OUT"
settle() { "$AD" wait stable 400 6000 >/dev/null 2>&1 || true; }
shot() { "$AD" screenshot "$OUT/$1.png" --pixel-density 2 >/dev/null 2>&1 || { echo "failed: screenshot $1" >&2; exit 1; }; echo "$1"; }
tap() { settle; "$AD" find text "$1" click --first >/dev/null 2>&1 || { echo "failed: tap $1" >&2; exit 1; }; settle; }
"$AD" open "$APP" --relaunch >/dev/null 2>&1
"$AD" wait text "Explore Demo" 20000 >/dev/null 2>&1
shot 01-welcome
tap "Explore Demo"
"$AD" wait text "Synth Saw Bass" 20000 >/dev/null 2>&1; sleep 1
shot 02-patch
"$AD" press 'label="Save to Library"' >/dev/null 2>&1 || { echo "failed: Save to Library" >&2; exit 1; }; settle
tap "Library"
shot 03-library
tap "MIDI"
shot 04-midi
tap "Settings"
shot 05-settings
