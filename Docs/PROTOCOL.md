# Take 5 protocol findings

Sources: Sequential's Take 5 MIDI Implementation V2 and 1.2, the User's Guide v2.3, the OS 2.0 Addendum, the factory preset list 2.0, and the factory banks (`Scripts/fetch_fixtures.sh` lists URLs and SHA-256 hashes). Everything below was checked against the 384 factory programs unless marked otherwise. Nothing here has been checked on hardware.

## Messages the app sends

The transport accepts only these, and `OutboundPolicy` rechecks the bytes before they leave:

| Request | Bytes |
|---|---|
| Identity inquiry | `F0 7E 7F 06 01 F7` |
| Edit buffer | `F0 01 35 06 F7` |
| Stored program (not used by the UI) | `F0 01 35 05 <bank> <program> F7` |
| Globals (reply kept raw, not decoded) | `F0 01 35 0E F7` |

Program dumps, edit-buffer dumps, NRPN, CC, program change and any other SysEx are rejected. There is no user-facing way to send arbitrary bytes.

The edit buffer request goes out when the user reads, 300 ms after the last Program Change or Bank Select from the Take 5 when the patch shown was read from it, and 1.5 s after the last knob change while the app follows the Take 5. That last one is a check read: compared with the knob changes for the Observe events, never shown. The Take 5 sends Program Change only with MIDI Program Send on.

## Program data

| | Stored program (type 02) | Edit buffer (type 03) |
|---|---|---|
| Header | `F0 01 35 02 <bank> <program>` | `F0 01 35 03` |
| Packed payload | 4,688 bytes | 4,688 bytes (expected; no hardware capture yet) |
| Frame | 4,695 bytes | 4,693 bytes |

- Every factory frame is 4,695 bytes. The payload is 586 full packing groups: 4,102 unpacked bytes, of which bytes 4096–4101 are zero in all 384 programs. This confirms the hypothesis in the specification.
- Bytes 954–4095 are zero in every factory program. The parameter region is 0–953, not the 128 bytes the V2 note describes.
- Packing: the first byte of each group of eight holds bit 7 of the next seven bytes, bit *i* for byte *i*.
- The simulator builds edit-buffer replies from stored programs by dropping the address and changing the type, with the packed payload unchanged. It is unconfirmed that real edit-buffer payloads match stored-program payloads byte for byte.

## Addressing

- Wire bank values in the files: Set 1 uses 0–7, Set 2 user uses 8–15, Set 2 factory uses 24–31. Program values are 0–15 in every file.
- The V2 table says bank 0–7 and program 0–127 for requests, and bank 0–15 and program 1–16 for dumps. The data contradicts "program 1–16": files use 0–15.
- Display: wire bank 0–8 shows as 1–9 and 9–15 as A–G (OS 2.0 addendum). Wire program *p* shows as *p*+1, so bank 9 program 1 is "A02" (A02 White Room Hoover, as the addendum names it). Banks 16–31 are shown with an `F` prefix as factory copies; that interpretation is unconfirmed.

## Program layout

See [PARAMETER_MAPPING.md](PARAMETER_MAPPING.md). Main findings:

- Paired parameters are interleaved: Osc 1 then Osc 2 for octave, fine (two bytes each, little-endian, 0–1400 with 700 as centre), shape, glide and key follow; Env 1 and Env 2 in columns of three with a third column that is constant in all programs; LFO 1 and LFO 2 likewise.
- The MIDI Implementation gives several NRPNs a different range from the stored value: oscillator fine tune (−700–700 against 0–1400), shape, resonance, LFO frequency and amount, envelope amount, effect time and feedback, and the reverb's size, pre-delay, decay and tone. A Take 5 on firmware 2.1.0 sends all of these on the stored scale: in EAS Observe events (2026-11-29) their values passed the documented maximum and reached the stored one, for example Osc Fine 1400, Shape 254 and Reverb 255. Reads the app made after knob turns (build 19, 554 comparisons) then matched each NRPN value with the stored one, for these and for Effect Type and the mod amounts. The schema gives them all the stored range.
- The Take 5 sent no NRPN for mod matrix source or destination changes in that data. Twenty unknown NRPNs, 139–158, arrived within 50 ms of each other, which fits the 20 characters of a program name; this is not confirmed.
- On that Take 5 the effect's Time knob sends NRPN 18, which the MIDI Implementation lists as Depth/Mix (it lists Time as 19). NRPN 19 stops at 127, the stored maximum of Depth/Mix. The schema swaps 18 and 19.
- Modulation matrix: sources at 109–124, amounts at 125–140 (0–254, 127 is zero), destinations at 157–172 (0–55).
- Name: offset 195, 20 ASCII characters padded with spaces.
- Sequencer: five tracks of 64 note numbers and 64 velocities at 313–952, plus two 40-byte bit-flag regions at 233–312.
- OS 2.0 fields: LFO slew at 77/78, scale at 176, envelope repeat at 181, Osc 2 filter bypass at 182, Lo-Fi as effect type 12.

## Documentation inconsistencies

| Item | Finding |
|---|---|
| "128 packed parameter bytes follow the NRPN order" (V2 note) | Parameters use bytes 0–953, interleaved, not one byte per NRPN in order. |
| Control NRPN tables say "not saved as part of a program" | They list program parameters that are in the dump. Treated as a copy error. |
| Mod 16 amount range 0–54 | The other slots use 0–255; 0–54 is the destination range. Misprint. |
| FX Select 0–8 | Factory data uses 1–12; the guide lists 12 effects including Lo-Fi (OS 2.0). |
| Arp Mode 0–2 | The guide lists five modes. Factory data uses 0–4. |
| Osc fine -700–700 (V2) vs 0–1400 (1.2) | Stored as unsigned 0–1400, and sent on NRPN as 0–1400 (firmware 2.1.0). |
| Globals dump model `31`, "27 nibbles for 32 parameters" (V2) vs "27 bytes packed to 32" (1.2) | Not decoded; the app keeps the raw reply. The classifier accepts model 31 or 35 for type 0F. |
| Modulation destinations | The guide prints 58 names; the firmware uses 56 values. Two names are dropped in the app's list as an inferred correction; see the enumeration note. |
| Program number "1–16" in dumps | Files use 0–15. |
| Identity reply version bytes | The V2 table prints zeros. The app shows the bytes as received and does not convert them. |

## Live updates

NRPN uses CC 99/98 for the parameter number and CC 6/38 for the value, MSB first. The parser keeps state per source, UMP group and channel, waits for the LSB before treating a value as complete, handles increment and decrement, and clears the selection on an RPN selection or the null RPN (127/127). Values are applied to the live state only where the NRPN range equals the stored range; others are shown as raw NRPN values.

## Core MIDI

The `take5-midi` native module (`modules/take5-midi`) runs Core MIDI on its own thread with a run loop, so setup notifications arrive and a cold MIDIServer never blocks the UI. It uses `MIDIInputPortCreateWithProtocol(._1_0)` and `MIDISendEventList`, and its only send functions are the four read-only requests, built and rechecked in Swift; nothing accepts bytes from JavaScript. Requests go out as SysEx7 UMP packets.

The read block copies exactly `wordCount` words from each packet (which may exceed the declared 64), drops Timing Clock (`0xF8`) and Active Sensing (`0xFE`) before crossing the bridge, and forwards the rest to JavaScript in arrival order. There, `UMPAssembler` (`src/midi/ump.ts`) reassembles SysEx7 start, continue, end and complete packets per source and group, and passes through real-time and channel-voice packets interleaved with SysEx. The simulator sends its replies through the same assembler.

Each SysEx message records when its first packet arrived. A capture ignores malformed frames that started before its request, such as the remains of an interrupted transfer. Edit-buffer replies carry no request ID but arrive in request order, so the session queues unanswered requests and skips a reply that answers an earlier one, such as a cancelled capture. Requests older than the timeout count as lost.
