#!/bin/sh
# Pairs screenshots with the same name from two capture folders into one image each: left, then right.
#   Scripts/side-by-side.sh <left dir> <right dir> <output dir>
set -eu
mkdir -p "$3"
for left in "$1"/*.png; do
  name=$(basename "$left")
  [ -f "$2/$name" ] || continue
  magick "$left" "$2/$name" -resize x1200 +append "$3/$name"
done
ls "$3"
