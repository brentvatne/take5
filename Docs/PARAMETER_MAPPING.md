# Parameter mapping

Generated from schema 1.0.0 by `Scripts/build_parameter_mapping.py`. Do not edit by hand.

## Coverage

| | Count |
|---|---|
| Documented parameters (all scopes) | 185 |
| Patch parameters | 146 |
| Patch parameters with a byte mapping (decoded) | 143 |
| Hardware verified | 0 |
| Fixture supported | 70 |
| Documented candidate | 73 |
| Unknown (no byte mapping) | 3 |
| Global parameters (NRPN only, not in programs) | 27 |
| Performance controls (not stored) | 12 |

Confidence levels: **fixtureSupported** means the factory programs agree with independent evidence, such as a patch named for the feature or an example the addendum names. **documentedCandidate** means the offset was matched to a documented parameter by its position among related parameters and by the value statistics of 384 factory programs, but nothing confirms the meaning. No mapping is hardware verified.

## Method

1. The V2 MIDI implementation says the program parameters follow the NRPN order. The factory data shows they do not use one byte per NRPN: paired parameters (Osc 1/Osc 2, Env 1/Env 2, LFO 1/LFO 2) are interleaved, and some values are stored at a different scale than their NRPN range.
2. `bun analyze stats` gives the range and distribution of every byte across the factory programs (Set 1 user banks, Set 2 user and factory banks; the Set 2 user and factory copies are byte-identical).
3. Each candidate was checked against value ranges, boolean shape, enumeration size and programs whose names or the OS 2.0 addendum describe a feature (for example G06 Bubbly for envelope repeat, A02 White Room Hoover for Osc 2 filter bypass, A03 DigiBalalaika for LFO slew, 912 70s Optical for the Lo-Fi effect, 901 Dimension 5 for Vintage as a destination).
4. Program names at offset 195 match Sequential's preset list and KnobKraft's adaptation (`name_position=195`, `name_len=20`).

## oscillators (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `osc1.octave` | Osc 1 Octave | 0 | u8 | 0–4 | 8 | 0–4 | 8 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs). Five octave buttons, -2 to +2 with 0 in the middle; the guide describes a 5-octave range and an octave setting of +2. Raw 2 is 0: 2 is the most common value in the factory programs, and the octaves shown matched the panel on a Take 5 (checked by eye, no capture). |
| `osc1.fine` | Osc 1 Fine Freq | 2,4 | u16le | 0–1400 | 9 | 0–1400 | 9 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). Stored as 0-1400 across two bytes; 700 is centre. The guide gives the range as 7 semitones up or down. |
| `osc1.shape` | Osc 1 Shape | 6 | u8 | 0–254 | 10 | 0–254 | 10 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). Continuous sine, sawtooth, pulse. Stored at twice the NRPN resolution; factory data clusters at 0, 84, 127, 169 and 254. |
| `osc1.keyFollow` | Osc 1 Key Follow | 10 | u8 | 0–1 | 7 | 0–1 | 87 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `osc2.octave` | Osc 2 Octave | 1 | u8 | 0–4 | 13 | 0–4 | 13 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs). Five octave buttons, -2 to +2 with 0 in the middle; the guide describes a 5-octave range and an octave setting of +2. Raw 2 is 0: 2 is the most common value in the factory programs, and the octaves shown matched the panel on a Take 5 (checked by eye, no capture). |
| `osc2.fine` | Osc 2 Fine Freq | 3,5 | u16le | 0–1400 | 14 | 0–1400 | 14 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). Stored as 0-1400 across two bytes; 700 is centre. The guide gives the range as 7 semitones up or down. |
| `osc2.shape` | Osc 2 Shape | 7 | u8 | 0–254 | 15 | 0–254 | 15 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). Continuous sine, sawtooth, pulse. Stored at twice the NRPN resolution; factory data clusters at 0, 84, 127, 169 and 254. |
| `osc2.keyFollow` | Osc 2 Key Follow | 11 | u8 | 0–1 | 12 | 0–1 | 88 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `osc.sync` | Osc Sync 2>1 | 12 | u8 | 0–1 | 6 | 0–1 | 39 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs). Hard sync. On in every factory program with Sync in its name. |
| `osc.fm` | FM 2>1 | 177 | u8 | 0–1 | 11 | 0–1 | 44 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs). Frequency modulation of oscillator 1 by oscillator 2; the Osc 2 level sets the amount. On in three of the four factory programs with FM in their name. |
| `osc2.filterBypass` | Osc 2 Filter Bypass | 182 | u8 | 0–1 | – | – | – | fixtureSupported | Take 5 OS 2.0 Addendum; Factory preset analysis (384 programs). Set in A02 White Room Hoover, which the addendum names as its example. |

## glide (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `osc1.glideRate` | Osc 1 Glide Rate | 8 | u8 | 0–127 | 2 | 0–127 | 65 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `osc2.glideRate` | Osc 2 Glide Rate | 9 | u8 | 0–127 | 3 | 0–127 | 66 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `glide.on` | Glide | 20 | u8 | 0–1 | 4 | 0–1 | 68 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `glide.mode` | Glide Mode | 19 | u8 | 0–3 | 5 | 0–4 | 5 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |

## mixer (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `mixer.osc1` | Osc 1 Level | 23 | u8 | 0–127 | 36 | 0–127 | 40 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mixer.osc2` | Osc 2 Level | 24 | u8 | 0–127 | 37 | 0–127 | 41 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mixer.sub` | Sub Osc Level | 25 | u8 | 0–127 | 38 | 0–127 | 42 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mixer.noise` | Noise | 26 | u8 | 0–127 | 39 | 0–127 | 43 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs). Bipolar: off at centre (63 or 64). The guide says clockwise adds white noise and counter-clockwise pink; which side of centre is which is not verified. |

## filter (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `filter.cutoff` | Cutoff | 27,28 | u16le | 0–1023 | 29 | 0–1023 | 33 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs). Ten-bit value across two bytes. NRPN 30 is listed as its MSB with no stated range. |
| `filter.resonance` | Resonance | 29 | u8 | 0–255 | 31 | 0–255 | 34 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). Stored 0-255. At 255 in self-oscillating factory programs such as Kix and Just Anotha 808. |
| `filter.drive` | Drive | 30 | u8 | 0–127 | 32 | 0–127 | 35 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `filter.keyAmount` | Key Tracking | 31 | u8 | 0–127 | 33 | 0–127 | 36 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |

## envelope1 (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `env1.delay` | Env 1 Delay | – | none | – | 41 | 0–127 | 45 | unknown | Take 5 MIDI Implementation V2. No byte that varies across the factory programs fits this parameter. Offsets 101 and 104 are zero in every factory program and are candidates. |
| `env1.attack` | Env 1 Attack | 89 | u8 | 0–127 | 42 | 0–127 | 46 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `env1.decay` | Env 1 Decay | 92 | u8 | 0–127 | 43 | 0–127 | 47 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `env1.sustain` | Env 1 Sustain | 95 | u8 | 0–127 | 44 | 0–127 | 48 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `env1.release` | Env 1 Release | 98 | u8 | 0–127 | 45 | 0–127 | 49 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `env1.amount` | Env 1 Amount | 83 | u8 | 0–254 | 46 | 0–254 | 50 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). Stored 0-254 with 127 as zero. |
| `env1.velocity` | Env 1 Velocity | 86 | u8 | 0–1 | 47 | 0–1 | 51 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |

## envelope2 (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `env2.delay` | Env 2 Delay | – | none | – | 48 | 0–127 | 52 | unknown | Take 5 MIDI Implementation V2. No byte that varies across the factory programs fits this parameter. Offsets 102 and 105 are zero in every factory program and are candidates. |
| `env2.attack` | Env 2 Attack | 90 | u8 | 0–127 | 49 | 0–127 | 53 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `env2.decay` | Env 2 Decay | 93 | u8 | 0–127 | 50 | 0–127 | 54 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `env2.sustain` | Env 2 Sustain | 96 | u8 | 0–127 | 51 | 0–127 | 55 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `env2.release` | Env 2 Release | 99 | u8 | 0–127 | 52 | 0–127 | 56 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `env2.amount` | Env 2 Amount | 84 | u8 | 0–127 | 53 | 0–127 | 57 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). Factory data stays within 0-127 although the NRPN range is 0-255. Whether 127 means full or zero is not established. |
| `env2.velocity` | Env 2 Velocity | 87 | u8 | 0–1 | 54 | 0–1 | 58 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |

## envelopes (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `env.routing` | Env Routing | 107 | u8 | 0–2 | 55 | 0–2 | 69 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `env1.auxDestination` | Env 1 Aux Destination | 108 | u8 | 0–55 | 40 | 0–54 | – | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs). Used when Env Routing sends envelope 1 to Aux. |
| `env.repeat` | Env Repeat | 181 | u8 | 0–3 | – | – | – | fixtureSupported | Take 5 OS 2.0 Addendum; Factory preset analysis (384 programs). Loops delay, attack and decay. G06 Bubbly, the addendum's example of envelope 2 repeating, stores 2. |
| `env.retrigger` | Env Retrig | – | none | – | – | – | – | unknown | Take 5 User's Guide v2.3. Program menu item listed in the guide. It has no NRPN and no byte has been matched to it. |

## lfo1 (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `lfo1.frequency` | LFO 1 Frequency | 63 | u8 | 0–255 | 61 | 0–255 | 75 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29) |
| `lfo1.amount` | LFO 1 Amount | 65 | u8 | 0–254 | 62 | 0–254 | 76 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29) |
| `lfo1.shape` | LFO 1 Shape | 67 | u8 | 0–4 | 63 | 0–4 | 77 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `lfo1.destination` | LFO 1 Destination | 71 | u8 | 0–55 | – | – | – | documentedCandidate | Factory preset analysis (384 programs). Not in the NRPN tables. |
| `lfo1.sync` | LFO 1 Clock Sync | 69 | u8 | 0–1 | 64 | 0–1 | 78 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `lfo1.syncRate` | LFO 1 Sync Rate | 73 | u8 | 0–15 | 65 | 0–15 | – | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `lfo1.noteReset` | LFO 1 Note Reset | 75 | u8 | 0–1 | 66 | 0–1 | 79 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `lfo1.slew` | LFO 1 Slew | 77 | u8 | 0–127 | – | – | – | fixtureSupported | Take 5 OS 2.0 Addendum; Factory preset analysis (384 programs). Non-zero only in OS 2.0 programs, including A03 DigiBalalaika, the addendum's example. |

## lfo2 (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `lfo2.frequency` | LFO 2 Frequency | 64 | u8 | 0–255 | 68 | 0–255 | 80 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29) |
| `lfo2.amount` | LFO 2 Amount | 66 | u8 | 0–254 | 69 | 0–254 | 81 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29) |
| `lfo2.shape` | LFO 2 Shape | 68 | u8 | 0–4 | 70 | 0–4 | 82 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `lfo2.destination` | LFO 2 Destination | 72 | u8 | 0–55 | – | – | – | documentedCandidate | Factory preset analysis (384 programs). Not in the NRPN tables. |
| `lfo2.sync` | LFO 2 Clock Sync | 70 | u8 | 0–1 | 71 | 0–1 | 83 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `lfo2.syncRate` | LFO 2 Sync Rate | 74 | u8 | 0–15 | 72 | 0–15 | – | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `lfo2.noteReset` | LFO 2 Note Reset | 76 | u8 | 0–1 | 73 | 0–1 | 84 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `lfo2.slew` | LFO 2 Slew | 78 | u8 | 0–127 | – | – | – | fixtureSupported | Take 5 OS 2.0 Addendum; Factory preset analysis (384 programs). Non-zero only in OS 2.0 programs, including A03 DigiBalalaika, the addendum's example. |

## modulation (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `mod1.source` | Mod 1 Source | 109 | u8 | 0–19 | 77 | 0–19 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod1.amount` | Mod 1 Amount | 125 | u8 | 0–254 | 93 | 0–254 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). 127 is zero. |
| `mod1.destination` | Mod 1 Destination | 157 | u8 | 0–55 | 109 | 0–54 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod2.source` | Mod 2 Source | 110 | u8 | 0–19 | 78 | 0–19 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod2.amount` | Mod 2 Amount | 126 | u8 | 0–254 | 94 | 0–254 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). 127 is zero. |
| `mod2.destination` | Mod 2 Destination | 158 | u8 | 0–55 | 110 | 0–54 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod3.source` | Mod 3 Source | 111 | u8 | 0–19 | 79 | 0–19 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod3.amount` | Mod 3 Amount | 127 | u8 | 0–254 | 95 | 0–254 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). 127 is zero. |
| `mod3.destination` | Mod 3 Destination | 159 | u8 | 0–55 | 111 | 0–54 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod4.source` | Mod 4 Source | 112 | u8 | 0–19 | 80 | 0–19 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod4.amount` | Mod 4 Amount | 128 | u8 | 0–254 | 96 | 0–254 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). 127 is zero. |
| `mod4.destination` | Mod 4 Destination | 160 | u8 | 0–55 | 112 | 0–54 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod5.source` | Mod 5 Source | 113 | u8 | 0–19 | 81 | 0–19 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod5.amount` | Mod 5 Amount | 129 | u8 | 0–254 | 97 | 0–254 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). 127 is zero. |
| `mod5.destination` | Mod 5 Destination | 161 | u8 | 0–55 | 113 | 0–54 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod6.source` | Mod 6 Source | 114 | u8 | 0–19 | 82 | 0–19 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod6.amount` | Mod 6 Amount | 130 | u8 | 0–254 | 98 | 0–254 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). 127 is zero. |
| `mod6.destination` | Mod 6 Destination | 162 | u8 | 0–55 | 114 | 0–54 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod7.source` | Mod 7 Source | 115 | u8 | 0–19 | 83 | 0–19 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod7.amount` | Mod 7 Amount | 131 | u8 | 0–254 | 99 | 0–254 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). 127 is zero. |
| `mod7.destination` | Mod 7 Destination | 163 | u8 | 0–55 | 115 | 0–54 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod8.source` | Mod 8 Source | 116 | u8 | 0–19 | 84 | 0–19 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod8.amount` | Mod 8 Amount | 132 | u8 | 0–254 | 100 | 0–254 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). 127 is zero. |
| `mod8.destination` | Mod 8 Destination | 164 | u8 | 0–55 | 116 | 0–54 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod9.source` | Mod 9 Source | 117 | u8 | 0–19 | 85 | 0–19 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod9.amount` | Mod 9 Amount | 133 | u8 | 0–254 | 101 | 0–254 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). 127 is zero. |
| `mod9.destination` | Mod 9 Destination | 165 | u8 | 0–55 | 117 | 0–54 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod10.source` | Mod 10 Source | 118 | u8 | 0–19 | 86 | 0–19 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod10.amount` | Mod 10 Amount | 134 | u8 | 0–254 | 102 | 0–254 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). 127 is zero. |
| `mod10.destination` | Mod 10 Destination | 166 | u8 | 0–55 | 118 | 0–54 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod11.source` | Mod 11 Source | 119 | u8 | 0–19 | 87 | 0–19 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod11.amount` | Mod 11 Amount | 135 | u8 | 0–254 | 103 | 0–254 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). 127 is zero. |
| `mod11.destination` | Mod 11 Destination | 167 | u8 | 0–55 | 119 | 0–54 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod12.source` | Mod 12 Source | 120 | u8 | 0–19 | 88 | 0–19 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod12.amount` | Mod 12 Amount | 136 | u8 | 0–254 | 104 | 0–254 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). 127 is zero. |
| `mod12.destination` | Mod 12 Destination | 168 | u8 | 0–55 | 120 | 0–54 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod13.source` | Mod 13 Source | 121 | u8 | 0–19 | 89 | 0–19 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod13.amount` | Mod 13 Amount | 137 | u8 | 0–254 | 105 | 0–254 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). 127 is zero. |
| `mod13.destination` | Mod 13 Destination | 169 | u8 | 0–55 | 121 | 0–54 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod14.source` | Mod 14 Source | 122 | u8 | 0–19 | 90 | 0–19 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod14.amount` | Mod 14 Amount | 138 | u8 | 0–254 | 106 | 0–254 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). 127 is zero. |
| `mod14.destination` | Mod 14 Destination | 170 | u8 | 0–55 | 122 | 0–54 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod15.source` | Mod 15 Source | 123 | u8 | 0–19 | 91 | 0–19 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod15.amount` | Mod 15 Amount | 139 | u8 | 0–254 | 107 | 0–254 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). 127 is zero. |
| `mod15.destination` | Mod 15 Destination | 171 | u8 | 0–55 | 123 | 0–54 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod16.source` | Mod 16 Source | 124 | u8 | 0–19 | 92 | 0–19 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `mod16.amount` | Mod 16 Amount | 140 | u8 | 0–254 | 108 | 0–254 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). 127 is zero. The NRPN table prints 0-54 for slot 16, which is the destination range and a misprint. |
| `mod16.destination` | Mod 16 Destination | 172 | u8 | 0–55 | 124 | 0–54 | – | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |

## expression (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `bend.up` | Pitch Bend Range Up | 21 | u8 | 0–12 | 75 | 0–12 | 85 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `bend.down` | Pitch Bend Range Down | 22 | u8 | 0–24 | 76 | 0–24 | 86 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |

## unison (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `unison.on` | Unison | 35 | u8 | 0–1 | 56 | 0–1 | 31 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `unison.voices` | Unison Voice Count | 36 | u8 | 0–5 | 57 | 0–5 | 70 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs). Raw value; how it maps to the displayed voice count is not established. |
| `unison.detune` | Unison Detune | 37 | u8 | 0–7 | 58 | 0–7 | 71 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `unison.chord1` | Chord Memory Note 1 | 38 | u8 | 0–127 | – | – | – | documentedCandidate | Take 5 User's Guide v2.3; Factory preset analysis (384 programs). Semitones above the lowest chord note; 127 is empty. |
| `unison.chord2` | Chord Memory Note 2 | 39 | u8 | 0–127 | – | – | – | documentedCandidate | Take 5 User's Guide v2.3; Factory preset analysis (384 programs). Semitones above the lowest chord note; 127 is empty. |
| `unison.chord3` | Chord Memory Note 3 | 40 | u8 | 0–127 | – | – | – | documentedCandidate | Take 5 User's Guide v2.3; Factory preset analysis (384 programs). Semitones above the lowest chord note; 127 is empty. |
| `unison.chord4` | Chord Memory Note 4 | 41 | u8 | 0–127 | – | – | – | documentedCandidate | Take 5 User's Guide v2.3; Factory preset analysis (384 programs). Semitones above the lowest chord note; 127 is empty. |
| `unison.chord5` | Chord Memory Note 5 | 42 | u8 | 0–127 | – | – | – | documentedCandidate | Take 5 User's Guide v2.3; Factory preset analysis (384 programs). Semitones above the lowest chord note; 127 is empty. |
| `unison.keyMode` | Unison Key Mode | 174 | u8 | 0–2 | 59 | 0–2 | 72 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `unison.retrigger` | Unison Retrigger | 175 | u8 | 0–1 | 60 | 0–1 | 73 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |

## character (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `character.vintage` | Vintage | 43 | u8 | 0–127 | 34 | 0–127 | 37 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `character.overdrive` | Overdrive | 44 | u8 | 0–127 | 35 | 0–127 | 67 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs). 127 in Distortomatic and Axe Kick. |

## effects (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `fx.on` | Effect On | 45 | u8 | 0–1 | 16 | 0–1 | 16 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `fx.type` | Effect Type | 46 | u8 | 0–12 | 17 | 0–12 | 17 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29). Stored 1-12 in the order of the guide's effect list. 70s Optical, the addendum's Lo-Fi example, stores 12. The NRPN table prints 0-8, but a Take 5 sends the stored value: choosing High-pass Filter sent 8. |
| `fx.mix` | Effect Depth/Mix | 47 | u8 | 0–127 | 19 | 0–127 | 18 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29) |
| `fx.time` | Effect Time | 48 | u8 | 0–255 | 18 | 0–255 | 19 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29) |
| `fx.misc` | Effect Feedback/Misc | 49 | u8 | 0–255 | 20 | 0–255 | 20 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29) |
| `fx.sync` | Effect Clock Sync | 50 | u8 | 0–1 | 21 | 0–1 | 21 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `fx.syncRate` | Effect Sync Rate | 51 | u8 | 0–10 | 22 | 0–10 | 22 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |

## reverb (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `reverb.on` | Reverb On | 54 | u8 | 0–1 | 23 | 0–1 | 23 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `reverb.mix` | Reverb Mix | 56 | u8 | 0–127 | 24 | 0–127 | 24 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `reverb.size` | Reverb Size | 57 | u8 | 0–255 | 25 | 0–255 | 25 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29) |
| `reverb.predelay` | Reverb Pre-delay | 58 | u8 | 0–255 | 26 | 0–255 | 26 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29) |
| `reverb.decay` | Reverb Decay | 59 | u8 | 0–255 | 27 | 0–255 | 27 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29) |
| `reverb.tone` | Reverb Tone | 60 | u8 | 0–255 | 28 | 0–255 | 28 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs); NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29) |

## arpeggiator (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `clock.bpm` | BPM | 173 | u8 | 30–250 | 0 | 30–249 | 3 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `arp.on` | Arp On | 218 | u8 | 0–1 | 163 | 0–1 | 59 | fixtureSupported | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs). On in the factory programs with Arp in their name. |
| `arp.mode` | Arp Mode | 219 | u8 | 0–4 | 164 | 0–2 | 60 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs). The guide lists five modes; the NRPN table prints 0-2. |
| `arp.range` | Arp Octaves | 220 | u8 | 0–2 | 165 | 0–2 | 61 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `arp.repeats` | Arp Repeats | 221 | u8 | 0–3 | 166 | 0–3 | 62 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `clock.divide` | Clock Divide | 222 | u8 | 0–7 | 167 | 0–7 | 63 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `arp.relatch` | Arp Relatch | 223 | u8 | 0–1 | 168 | 0–1 | – | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |

## sequencer (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `seq.length` | Sequence Length | 231 | u8 | 1–64 | – | – | – | documentedCandidate | Factory preset analysis (384 programs). Matches the last recorded step in 376 of 384 factory programs. |

## program (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `program.name` | Program Name | 195 | ascii | – | – | – | – | fixtureSupported | Factory preset analysis (384 programs); KnobKraft Orm Sequential_Take_5.py; Take 5 Factory Presets List 2.0. Twenty ASCII characters padded with spaces. |
| `program.volume` | Program Volume | 34 | u8 | 0–127 | 1 | 0–127 | – | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `program.scale` | Scale (Alt Tuning) | 176 | u8 | 0–65 | – | – | – | documentedCandidate | Take 5 OS 2.0 Addendum; Factory preset analysis (384 programs). 0 uses the global scale. Non-zero only in the OS 2.0 programs whose names end in MT. |

## keyboard (patch)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `keyboard.lowSplit1` | Low Split -1 Oct | 228 | u8 | 0–1 | 169 | 0–1 | 29 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |
| `keyboard.splitNote` | Key Split Note | 229 | u8 | 0–44 | 170 | 0–44 | 89 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs). 19 in every factory program; the guide says the default split is middle C. |
| `keyboard.lowSplit2` | Low Split -2 Oct | 230 | u8 | 0–1 | 171 | 0–1 | 30 | documentedCandidate | Take 5 MIDI Implementation V2; Factory preset analysis (384 programs) |

## performance (transient)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `seq.on` | Sequencer On | – | none | – | 4198 | 0–1 | – | unknown | Take 5 MIDI Implementation V2 |
| `seq.recordArm` | Sequencer Record Arm | – | none | – | 4199 | 0–1 | – | unknown | Take 5 MIDI Implementation V2 |
| `filter.cutoffMSB` | Filter Freq MSB | – | none | – | 30 | – | – | unknown | Take 5 MIDI Implementation V2 |
| `control.modWheel` | Mod Wheel | – | none | – | – | 0–127 | 1 | unknown | Take 5 MIDI Implementation V2 |
| `control.breath` | Breath | – | none | – | – | 0–127 | 2 | unknown | Take 5 MIDI Implementation V2 |
| `control.foot` | Foot Controller | – | none | – | – | 0–127 | 4 | unknown | Take 5 MIDI Implementation V2 |
| `control.masterVolume` | Master Volume | – | none | – | – | 0–127 | 7 | unknown | Take 5 MIDI Implementation V2 |
| `control.expression` | Expression Pedal | – | none | – | – | 0–127 | 11 | unknown | Take 5 MIDI Implementation V2 |
| `control.voiceVolume` | Voice Volume | – | none | – | – | 0–127 | 12 | unknown | Take 5 MIDI Implementation V2 |
| `control.bankSelect` | Bank Select LSB | – | none | – | – | 0–127 | 32 | unknown | Take 5 MIDI Implementation V2 |
| `control.sustain` | Sustain Pedal | – | none | – | – | 0–127 | 64 | unknown | Take 5 MIDI Implementation V2 |
| `control.brightness` | Brightness | – | none | – | – | 0–127 | 74 | unknown | Take 5 MIDI Implementation V2 |

## global (global)

| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `global.MasterCoarseTune` | Master Coarse Tune | – | none | – | 4096 | 0–24 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.MasterFineTune` | Master Fine Tune | – | none | – | 4097 | 0–100 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.MidiChannel` | MIDI Channel | – | none | – | 4098 | 0–16 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.MidiClockMode` | MIDI Clock Mode | – | none | – | 4099 | 0–5 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.ClockCableIn` | Clock Cable In | – | none | – | 4100 | 0–1 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.ClockCableOut` | Clock Cable Out | – | none | – | 4101 | 0–2 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.MidiParamSend` | MIDI Param Send | – | none | – | 4102 | 0–2 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.MidiParamReceive` | MIDI Param Receive | – | none | – | 4103 | 0–2 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.MidiControl` | MIDI Control | – | none | – | 4104 | 0–1 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.MidiSysexOnOff` | MIDI Sysex On/Off | – | none | – | 4105 | 0–1 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.MidiSysexCable` | MIDI Sysex Cable | – | none | – | 4106 | 0–1 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.MidiOutSelect` | MIDI Out Select | – | none | – | 4107 | 0–3 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.MidiProgramSend` | MIDI Program Send | – | none | – | 4108 | 0–1 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.MidiProgramReceive` | MIDI Program Receive | – | none | – | 4109 | 0–1 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.MidiArpNotes` | MIDI Arp Notes | – | none | – | 4110 | 0–1 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.LocalControl` | Local Control | – | none | – | 4111 | 0–1 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.MonoStereo` | Mono/Stereo | – | none | – | 4112 | 0–1 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.PotMode` | Pot Mode | – | none | – | 4113 | 0–2 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.PedalFunction` | Pedal Function | – | none | – | 4114 | 0–4 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.PedalPolarity` | Pedal Polarity | – | none | – | 4115 | 0–1 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.FootFunction` | Foot Function | – | none | – | 4116 | 0–2 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.ScaleAltTune` | Scale (Alt Tune) | – | none | – | 4117 | 0–63 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.AftertouchOnOff` | Aftertouch On/Off | – | none | – | 4118 | 0–1 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.AftertouchCurve` | Aftertouch Curve | – | none | – | 4119 | 0–7 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.VelocityCurve` | Velocity Curve | – | none | – | 4120 | 0–6 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.ScreenSaver` | Screen Saver | – | none | – | 4121 | 0–1 | – | unknown | Take 5 MIDI Implementation V2 |
| `global.ArpBeatSync` | Arp Beat Sync | – | none | – | 4122 | 0–1 | – | unknown | Take 5 MIDI Implementation V2 |

## Enumerations

### modSource

Order of the guide's Appendix A; twenty entries match the documented 0-19. The factory default slots (Pressure, Mod Wheel, Note Number, Velocity) agree.

0 No Source · 1 Osc 2 · 2 Noise · 3 LFO 1 · 4 LFO 2 · 5 Env 1 · 6 Env 2 · 7 Voice Spread · 8 Pitch Bend · 9 Mod Wheel · 10 Pressure · 11 Breath · 12 Foot Pedal · 13 Expression Pedal · 14 Velocity · 15 Note Number · 16 Filter Out · 17 Random · 18 DC · 19 Audio Out

### modDestination

The guide's Appendix B prints 58 names but the firmware uses 56 values (0-55). Values 0-18 follow the printed order and 55 is Vintage: Dimension 5 routes Velocity to 55 and the addendum says it modulates Vintage. For 19-54 this list drops LFO All Freq and LFO All Amt, which makes the default Mod Wheel slot (29) LFO 1 Amt as the guide describes. The names matched a Take 5's display for the routes of one program (checked by eye, no capture).

0 No Dest · 1 Osc 1 Octave · 2 Osc 2 Octave · 3 Osc 1 Fine Freq · 4 Osc 2 Fine Freq · 5 Osc All Fine Freq · 6 Osc 1 Shape · 7 Osc 2 Shape · 8 Osc All Shape · 9 Osc 1 Level · 10 Osc 2 Level · 11 Osc FM Level · 12 Sub Level · 13 Noise · 14 Drive · 15 Cutoff · 16 Resonance · 17 Overdrive · 18 Panning · 19 FX Mix · 20 FX Time · 21 FX Misc · 22 Reverb Mix · 23 Reverb Size · 24 Reverb PreDelay · 25 Reverb Decay · 26 Reverb Tone · 27 LFO 1 Freq · 28 LFO 2 Freq · 29 LFO 1 Amt · 30 LFO 2 Amt · 31 Env 1 Amt · 32 Env 2 Amt · 33 Env 1 Attack · 34 Env 2 Attack · 35 Env 1 Decay · 36 Env 2 Decay · 37 Env 1 Release · 38 Env 2 Release · 39 Mod 1 Amount · 40 Mod 2 Amount · 41 Mod 3 Amount · 42 Mod 4 Amount · 43 Mod 5 Amount · 44 Mod 6 Amount · 45 Mod 7 Amount · 46 Mod 8 Amount · 47 Mod 9 Amount · 48 Mod 10 Amount · 49 Mod 11 Amount · 50 Mod 12 Amount · 51 Mod 13 Amount · 52 Mod 14 Amount · 53 Mod 15 Amount · 54 Mod 16 Amount · 55 Vintage Amount

### lfoShape

Order of the guide.

0 Triangle · 1 Sawtooth · 2 Reverse Sawtooth · 3 Square · 4 S&H

### fxType

Order of the guide's effect list, starting at 1. Value 0 does not occur in factory data.

0 None · 1 Stereo Delay · 2 BBD · 3 Tape Delay 1 · 4 Tape Delay 2 · 5 Chorus · 6 Flanger · 7 Phaser · 8 High-pass Filter · 9 Distortion · 10 Ring Mod · 11 Rotating Speaker · 12 Lo-Fi

### envRouting

Inferred from the panel legend. Non-zero values go with a set Aux destination.

0 Env 1 Filter, Env 2 Amp · 1 Env 1 Aux, Env 2 Filter+Amp · 2 Env 1 Aux, Env 2 Filter+Gate

### envRepeat

Order of the addendum.

0 Off · 1 Env 1 · 2 Env 2 · 3 Env 1+2

### glideMode

Order of the guide.

0 Fixed Rate · 1 Fixed Rate A · 2 Fixed Time · 3 Fixed Time A

### keyMode

Order of the guide.

0 Low · 1 High · 2 Last

### arpMode

Order of the guide.

0 Up · 1 Down · 2 Up + Down · 3 Random · 4 Assign

### arpRange

Order of the guide.

0 1 Octave · 1 2 Octaves · 2 3 Octaves

### clockDivide

Order of the guide. The factory default of 4 matches the 1/16 shown in the guide's screenshots.

0 1/2 · 1 1/4 · 2 1/8 · 3 1/8 T · 4 1/16 · 5 1/16 T · 6 1/32 · 7 1/64

## Byte regions

| Region | Bytes | Confidence | Note |
|---|---|---|---|
| Sequencer step flags A | 233–272 | documentedCandidate | Five tracks of 64 bits, least significant bit first. A set bit goes with a step that holds no note on that track. |
| Sequencer step flags B | 273–312 | documentedCandidate | 64 bits repeated identically for all five tracks. Probably ties or rests. |
| Sequencer notes and velocities | 313–952 | fixtureSupported | Five tracks, each 64 note numbers then 64 velocities. Empty steps hold note 60 and velocity 100. |
| Constant third-envelope column | 85–100 | unknown | Every envelope field has a third byte that is the same in all factory programs (127, 0, 0, 29, 127, 16). |
| Possible editor state | 215–216 | unknown | Offset 215 ranges 1-25 and 216 ranges 0-11. They may be the last Program menu item and mod slot shown. |
| Zero padding | 954–4095 | fixtureSupported | Zero in all 384 factory programs. |
