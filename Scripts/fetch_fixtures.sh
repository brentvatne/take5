#!/bin/sh
# Downloads Sequential's Take 5 factory sound banks and documents into Fixtures/Factory (gitignored),
# verifies their SHA-256 hashes and extracts the .syx files. The factory tests run when these are present.
set -eu
cd "$(dirname "$0")/../Fixtures"
mkdir -p Factory/downloads
cd Factory

fetch() {
  url=$1 sha=$2
  file=downloads/$(basename "$url")
  if [ ! -f "$file" ]; then
    echo "Downloading $url"
    curl -fsSL --retry 3 -o "$file" "$url"
  fi
  actual=$(shasum -a 256 "$file" | cut -d' ' -f1)
  if [ "$actual" != "$sha" ]; then
    echo "Hash mismatch for $file: expected $sha, got $actual" >&2
    echo "Sequential may have replaced the file. Inspect it, then update the hash here." >&2
    exit 1
  fi
}

fetch https://sequential.com/wp-content/uploads/2023/09/Take5-Factory-Programs-Set1_v2.zip 5d4ade38535356b85709c66c538a9d15aca2a6aa33513e7c25810e2e92d4c483
fetch https://sequential.com/wp-content/uploads/2023/04/Take5-Factory-Programs-Set2.zip a14b6162104339e2700d08ffe74aa65cb976af7a55b6579c75436edadf0632d7
fetch https://sequential.com/wp-content/uploads/2025/07/Take-5-MIDI-Implementation_V2.pdf aaa009df48d979d9b9492ebf9f4e1cfeae136d572a16b0128f2da3013f824764
fetch https://www.sequential.com/wp-content/uploads/2021/09/Take-5-MIDI-Implementation-1.2.pdf ccc8f55991d1e853db457f32ed3f3504ce77aaa81a84aa819047c413ec8ded58
fetch https://sequential.com/wp-content/uploads/2026/01/Take-5-Users-Guide-v2_3.pdf 8fec151b3d396a4127899d5f8088a8a634ae05120bf906ba6db84281886aeae3
fetch https://sequential.com/wp-content/uploads/2023/04/Take-5-OS-2.0-Addendum_v2.pdf 94003889a4948fd3acc8a4b74557e2c23a542ab37f72012fe111b0a14b01f9b5
fetch https://sequential.com/wp-content/uploads/2023/04/Take-5-Factory-Presets-List-2.0.pdf 3bff2f199963b22baca13e9bcba2df87f8baf840cae96dd0bcc83f40262fb2cf

unzip -o -q downloads/Take5-Factory-Programs-Set1_v2.zip -d set1 -x '__MACOSX/*' '*.DS_Store'
unzip -o -q downloads/Take5-Factory-Programs-Set2.zip -d set2 -x '__MACOSX/*' '*.DS_Store'

# Hashes of the extracted banks, as checked on 2026-11-27.
check() {
  actual=$(shasum -a 256 "$2" | cut -d' ' -f1)
  [ "$actual" = "$1" ] || { echo "Hash mismatch for $2" >&2; exit 1; }
}
check 93b24b201662a37fea91ac6ca0e69323f33a32af9417f8ea08cecb81220e2b00 "set1/Take5-Factory-Programs-Set1-ReadMe1.0/Set 1 Banks 1-8 USER/Take5_User_Set1_v1.0.syx"
check d8ef3eeee280e3d1ab8a81d9fd0fb1251722e09d0bd4eef945ef91edf8aecd78 "set2/Take5-Factory-Programs-Set2-ReadMe2.0/Set 2 Banks 9-16 USER/Take5_Set2_9-16_USER_v1.0c.syx"
check 7874cf611429f271cb7f6ce57c593ce4ac80f0cc3a35397726c01d87e7151d29 "set2/Take5-Factory-Programs-Set2-ReadMe2.0/Set 2 Banks 9-16 FACTORY/Take5_Set2_9-16_FACTORY_v1.0c.syx"
find . -name '*.syx' -print
