#!/bin/sh
# Walks every screen of Take 5 Inspector in demo mode and saves a screenshot of each, so every screen can be
# checked after a change, and two builds with the same screens can be compared side by side.
#
#   Scripts/capture-screens.sh <agent-device command> <bundle id> <output dir>
#
# The agent-device command must already be bound to a simulator. Reinstall the app first so it starts on
# the empty Patch screen with an empty library. Steps find elements by visible text or accessibility id.
set -eu
AD=$1 APP=$2 OUT=$3
mkdir -p "$OUT"
n=0

fail() { echo "failed: $*" >&2; "$AD" snapshot -i 2>/dev/null | grep '@e' | head -40 >&2; exit 1; }
settle() { "$AD" wait stable 400 6000 >/dev/null 2>&1 || true; }
# Taps the first element whose text or label contains $1.
# A row under the floating tab bar is found but covered; nudge the list up and try once more.
tap() {
  settle
  "$AD" find text "$1" click --first >/dev/null 2>&1 || {
    "$AD" swipe 200 620 200 420 >/dev/null 2>&1 || true; settle
    "$AD" find text "$1" click --first >/dev/null 2>&1 || fail "tap $1"
  }
  settle
}
# Taps the first of several texts that is on screen, for elements the two builds label differently.
tapany() { for t in "$@"; do if seen "$t"; then "$AD" find text "$t" click --first >/dev/null 2>&1 && { settle; return 0; }; fi; done; fail "tap any of $*"; }
tapid() { "$AD" press "id=\"$1\"" >/dev/null 2>&1 || fail "tap id $1"; settle; }
taplabel() { "$AD" press "label=\"$1\"" >/dev/null 2>&1 || fail "tap $1"; settle; }
# The back gesture can fail to dispatch on a simulator; the navigation bar's Back button then does the same.
goback() { "$AD" back >/dev/null 2>&1 || "$AD" press 'label="Back"' >/dev/null 2>&1 || fail back; }
seen() { "$AD" find text "$1" exists --first >/dev/null 2>&1; }
# Switches tab. The tab bar shrinks while a screen is scrolled down, so scroll back up first.
tab() { top; tap "$1"; }
# Scrolls until text containing $1 is on screen, looking down first and then up.
reveal() {
  for dir in down up; do
    i=0
    while [ $i -lt 12 ]; do
      settle
      seen "$1" && return 0
      if [ $dir = down ]; then "$AD" swipe 200 720 200 440 >/dev/null 2>&1 || true; else "$AD" swipe 200 440 200 720 >/dev/null 2>&1 || true; fi
      i=$((i + 1))
    done
  done
  seen "$1" || fail "reveal $1"
}
# A raw drag in the lower half of the screen: a synthesized scroll can miss a list below a fixed header. On the
# Panel view the last drag can pull to read the current sound again, which changes nothing the walk checks.
top() { i=0; while [ $i -lt 6 ]; do "$AD" swipe 200 440 200 740 >/dev/null 2>&1 || true; i=$((i + 1)); done; settle; }
shot() { n=$((n + 1)); name=$(printf '%02d-%s' "$n" "$1"); "$AD" screenshot "$OUT/$name.png" --pixel-density 2 >/dev/null 2>&1 || fail "screenshot $name"; echo "$name"; }

"$AD" open "$APP" --relaunch >/dev/null 2>&1 || fail open
"$AD" wait text "Load a sample patch" 20000 >/dev/null 2>&1 || fail "empty patch screen"
shot empty
tapid loadSample
shot sample-sheet
taplabel Close

# The simulated Take 5 drives the rest: it answers Read Sound and turns knobs.
tab "Settings"
tap "Use a simulated Take 5"
tab "Patch"
"$AD" wait text "Synth Saw Bass" 20000 >/dev/null 2>&1 || fail "demo read"
sleep 1
shot patch-panel
# Slow pans: a swipe flings past whole cards.
for part in 1 2 3 4 5 6 7; do
  "$AD" gesture pan 200 650 0 -420 900 >/dev/null 2>&1 || true
  settle
  shot "panel-$part"
done

top
# The screen's second page: the envelope scope. Tap the screen to flip it, and again to flip back.
"$AD" press 200 124 >/dev/null 2>&1 || fail "flip screen"; settle
shot screen-scope
"$AD" press 200 124 >/dev/null 2>&1 || fail "flip screen back"; settle
reveal "Cutoff"
tap "Cutoff"
shot help-sheet
taplabel Close
# A modulation slot's source and destination open the same sheet. LFO 1 Amt is a destination whose name is unconfirmed.
reveal "Slot 1 source"
# Found at the bottom edge, under the floating tab bar: a slow pan brings the card up.
"$AD" gesture pan 200 650 0 -250 900 >/dev/null 2>&1 || true
settle
taplabel "Slot 1 source, Pressure"
shot modulation-source
taplabel Close
taplabel "Slot 2 destination, LFO 1 Amt ?"
shot modulation-destination
taplabel Close
top
tapid listView
shot patch-list
for part in oscillators-mixer filter-envelopes lfo-modulation expression-effects arp-voice; do
  "$AD" swipe 200 740 200 420 >/dev/null 2>&1 || true
  settle
  shot "list-$part"
done

top
tap "Osc 1 Octave"
shot parameter-detail
goback; settle

reveal "Expression inspector"
tap "Expression inspector"
shot expression
goback; settle
top

tapid save
shot saved
tapid panelView


tab "Settings"
top
shot settings-connected
# A slow pan brings the Diagnostics row under the connection steps into view.
"$AD" gesture pan 200 650 0 -350 900 >/dev/null 2>&1 || true
settle
tapid diagnostics
shot diagnostics
reveal "Simulator"
shot diagnostics-simulator
# The program picker. SwiftUI exposes it as its value and opens from anywhere in the row; @expo/ui exposes
# "Program, <value>" and opens from the value at the trailing edge, so tap near the right end of its frame.
midy() { "$AD" get attrs 'label="Program, Synth Saw Bass"' 2>/dev/null | python3 -c 'import json,sys; r=json.load(sys.stdin)["rect"]; print(int(r["y"] + r["height"] / 2))'; }
if midy >/dev/null 2>&1; then
  unused() { "$AD" get attrs 'label="Program, Synth Saw Bass"' 2>/dev/null | python3 -c 'import json,sys; r=json.load(sys.stdin)["rect"]; print(int(r["y"] + r["height"] / 2))'; }
  y=$(midy || true)
  i=0
  # Off-screen elements have no frame: scroll until it has one.
  while [ -z "$y" ] && [ $i -lt 10 ]; do "$AD" swipe 200 600 200 400 >/dev/null 2>&1; settle; y=$(midy || true); i=$((i + 1)); done
  [ -n "$y" ] || fail "find program picker"
  # Keep clear of the navigation bar and the floating tab bar.
  i=0
  while [ $i -lt 8 ] && { [ "$y" -gt 560 ] || [ "$y" -lt 200 ]; }; do
    # A slow pan moves the list by the drag distance, with no fling momentum.
    if [ "$y" -gt 560 ]; then "$AD" gesture pan 200 600 0 -250 900 >/dev/null 2>&1; else "$AD" gesture pan 200 400 0 250 900 >/dev/null 2>&1; fi
    settle; y=$(midy); i=$((i + 1))
  done
  "$AD" press 340 "$y" >/dev/null 2>&1 || fail "open program picker"
  settle
else
  tap "Synth Saw Bass"
fi
tap "Synth Glass Pad"
reveal "Request → dump"
shot diagnostics-log
goback; settle
tab "Patch"
top
tapid readSound
"$AD" wait text "Synth Glass Pad" 20000 >/dev/null 2>&1 || fail "second read"
tapid save

tab "Library"
shot library
tap "Synth Glass Pad"
sleep 1
shot stored-patch
# Name, tags, notes and favourite are edited in a sheet.
tapid storedDetails
sleep 1
shot stored-details
tapid detailsDone
settle
# Export lives on a saved patch's screen.
taplabel Export
shot export-menu
# The confirmation closes by itself, so it is captured without waiting for the screen to settle.
"$AD" find text "Copy Patch as Markdown" click --first >/dev/null 2>&1 || fail "tap Copy Patch as Markdown"
shot copied
goback; settle
tap "Compare"
tap "Synth Saw Bass"
tap "Synth Glass Pad"
shot library-compare-select
tapid compareSelected
sleep 1
shot compare
tap "Bytes"
shot compare-bytes
goback; settle
tap "Done"

tab "Settings"
shot settings
reveal "Panel sections"
shot settings-panel-sections
reveal "Mapping assistant"
tap "Mapping assistant"
shot mapping-assistant
echo "saved $n screenshots to $OUT"
