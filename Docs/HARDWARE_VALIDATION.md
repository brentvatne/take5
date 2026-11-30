# Hardware validation

Run this when a Take 5 is available. The app only sends read-only requests, so no step changes stored programs.

## Setup

1. On the Take 5, press GLOBALS and set MIDI Sysex On, MIDI Sysex Cable = USB, MIDI Out Select = USB or All, MIDI Param Send = NRPN.
2. Connect the Take 5's USB port to the iPhone or iPad with a data cable (USB-C to USB-B, or a Lightning camera adapter).
3. Install the app (see the README), open it and choose Connect Take 5. If the ports are not picked automatically, choose them on the connection card in Settings.

## Checks

| # | Step | Expected | Record |
|---|---|---|---|
| 1 | Settings → Diagnostics → Request identity | Reply starts `F0 7E <ch> 06 02 01 35` | Copy the hex; note the firmware shown in GLOBALS |
| 2 | Patch → Capture | Edit buffer arrives within 5 s | Share Original SysEx |
| 3 | Run `bun analyze summary capture.syx` | Frame 4,693 bytes, packed 4,688, no warnings | Paste the output |
| 4 | Compare the capture with the same factory program from the fetched files | Program bytes identical, or differences listed | `bun analyze diff capture.syx factory.syx 0 <index>` |
| 5 | Turn Cutoff without saving, capture again, Share Original SysEx for both captures | Only Cutoff (offsets 27–28) differs | `bun analyze diff first.syx second.syx` |
| 6 | Turn knobs with the Patch tab open | Values update in blue; Settings → Diagnostics shows NRPN rows with the right names | Diagnostics export |
| 7 | Unplug the cable during a capture, plug in, reconnect, capture | Capture fails with "connection lost"; reconnection works | Diagnostics export |
| 8 | Repeat 2–6 on five different presets | As above | |

## Mapping verification

Use Settings → Mapping assistant:

1. Load the Basic Program (GLOBALS → Basic Program → WRITE loads it into the edit buffer only).
2. Pick a parameter and capture a baseline.
3. Change only that parameter on the Take 5 to its minimum, capture; to the middle, capture; to the maximum, capture.
4. The assistant shows the changed offsets and the NRPNs received. Check offset, encoding, range and sign.
5. Export the diagnostic bundle. Update the parameter in `Scripts/build_schema.py` (offsets, stored range, confidence `hardwareVerified`, and a source naming the capture), rerun the build scripts, and add the captures to `Fixtures/Hardware/` as regression fixtures.

Priority: oscillator fine tune and octave, cutoff, envelope delay/attack/decay/sustain/release and amount, modulation amounts, the source and destination lists (set one route to each value), envelope routing, effect type, program name, then the OS 2.0 fields.

## Acceptance

- The app finds the Take 5 and the edit-buffer request succeeds.
- Unsaved changes appear in the capture.
- Verified parameters match the hardware display.
- Live NRPN updates match the knobs.
- Losing and restoring the connection works.
- Exported SysEx is byte-identical to the received message.
- No stored program changed (check a few presets before and after).
