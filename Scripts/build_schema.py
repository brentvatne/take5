#!/usr/bin/env python3
"""Writes the Take 5 parameter registry (Schemas/take5-parameters.v1.json).

The registry is data, not code: correct a mapping here, rerun, and every screen,
export and test picks it up. Evidence for each mapping is in Docs/PARAMETER_MAPPING.md.

Confidence levels:
  hardwareVerified    confirmed against a real Take 5 (none yet)
  fixtureSupported    factory preset data agrees with independent evidence
  documentedCandidate inferred from Sequential's documents or value statistics
  unknown             no storage location established
"""
import json
import os

FS, DC, UN = "fixtureSupported", "documentedCandidate", "unknown"
MIDI = "Take 5 MIDI Implementation V2"
GUIDE = "Take 5 User's Guide v2.3"
ADD = "Take 5 OS 2.0 Addendum"
FIX = "Factory preset analysis (384 programs)"
KK = "KnobKraft Orm Sequential_Take_5.py"
OBS = "NRPN values sent by a Take 5 on firmware 2.1.0 (EAS Observe events, 2026-11-29)"

params = []


def p(id, name, section, offsets=None, nrpn=None, cc=None, nrpn_range=None, stored=None,
      display="integer", enum=None, conf=DC, overview=False, desc=None, firmware="1.0+",
      scope="patch", sources=None, encoding=None, center=None, inferred=False, mask=None, shift=None, length=None):
    if offsets is None:
        enc = "none"
    elif encoding:
        enc = encoding
    elif len(offsets) == 2:
        enc = "u16le"
    else:
        enc = "u8"
    src = sources or ([MIDI] if nrpn is not None or cc is not None else []) + ([FIX] if offsets else [])
    d = {"id": id, "name": name, "section": section, "scope": scope,
         "nrpn": nrpn, "cc": cc,
         "nrpnRange": nrpn_range, "storedRange": stored,
         "storage": {"encoding": enc, "offsets": offsets or []},
         "display": {"kind": display}, "confidence": conf if offsets else UN,
         "overview": overview, "firmware": firmware, "sources": src}
    if mask is not None:
        d["storage"]["mask"] = mask
        d["storage"]["shift"] = shift or 0
    if length is not None:
        d["storage"]["length"] = length
    if enum:
        d["display"]["enum"] = enum
    if center is not None:
        d["display"]["center"] = center
    if inferred:
        d["display"]["inferred"] = True
    if desc:
        d["description"] = desc
    params.append(d)


R127, R255, B = [0, 127], [0, 255], [0, 1]

# Oscillators
for n, (o_oct, o_lo, o_hi, o_shape, o_glide, o_key, n_oct, n_fine, n_shape, n_glide, n_key, c_oct, c_fine, c_shape, c_glide, c_key) in {
        1: (0, 2, 4, 6, 8, 10, 8, 9, 10, 2, 7, 8, 9, 10, 65, 87),
        2: (1, 3, 5, 7, 9, 11, 13, 14, 15, 3, 12, 13, 14, 15, 66, 88)}.items():
    s = "oscillators"
    p(f"osc{n}.octave", f"Osc {n} Octave", s, [o_oct], n_oct, c_oct, [0, 4], [0, 4],
      display="centered", center=2, conf=FS, overview=True,
      desc="Five octave buttons, -2 to +2 with 0 in the middle; the guide describes a 5-octave range and an octave setting of +2. Raw 2 is 0: 2 is the most common value in the factory programs, and the octaves shown matched the panel on a Take 5 (checked by eye, no capture).")
    p(f"osc{n}.fine", f"Osc {n} Fine Freq", s, [o_lo, o_hi], n_fine, c_fine, [-700, 700], [0, 1400],
      display="centered", center=700, conf=FS, overview=True,
      desc="Stored as 0-1400 across two bytes; 700 is centre. The guide gives the range as 7 semitones up or down.")
    p(f"osc{n}.shape", f"Osc {n} Shape", s, [o_shape], n_shape, c_shape, R127, [0, 254], conf=FS, overview=True,
      desc="Continuous sine, sawtooth, pulse. Stored at twice the NRPN resolution; factory data clusters at 0, 84, 127, 169 and 254.")
    p(f"osc{n}.glideRate", f"Osc {n} Glide Rate", "glide", [o_glide], n_glide, c_glide, R127, R127, conf=DC)
    p(f"osc{n}.keyFollow", f"Osc {n} Key Follow", s, [o_key], n_key, c_key, B, B, display="bool", conf=DC)
p("osc.sync", "Osc Sync 2>1", "oscillators", [12], 6, 39, B, B, display="bool", conf=FS, overview=True,
  desc="Hard sync. On in every factory program with Sync in its name.")
p("osc.fm", "FM 2>1", "oscillators", [177], 11, 44, B, B, display="bool", conf=DC, overview=True,
  desc="Frequency modulation of oscillator 1 by oscillator 2; the Osc 2 level sets the amount. On in three of the four factory programs with FM in their name.")
p("osc2.filterBypass", "Osc 2 Filter Bypass", "oscillators", [182], None, None, None, B, display="bool", conf=FS,
  overview=True, firmware="2.0+", sources=[ADD, FIX],
  desc="Set in A02 White Room Hoover, which the addendum names as its example.")

# Mixer
p("mixer.osc1", "Osc 1 Level", "mixer", [23], 36, 40, R127, R127, conf=FS, overview=True)
p("mixer.osc2", "Osc 2 Level", "mixer", [24], 37, 41, R127, R127, conf=FS, overview=True)
p("mixer.sub", "Sub Osc Level", "mixer", [25], 38, 42, R127, R127, conf=FS, overview=True)
p("mixer.noise", "Noise", "mixer", [26], 39, 43, R127, R127, display="noise", conf=FS, overview=True,
  desc="Bipolar: off at centre (63 or 64). The guide says clockwise adds white noise and counter-clockwise pink; which side of centre is which is not verified.")

# Filter
p("filter.cutoff", "Cutoff", "filter", [27, 28], 29, 33, [0, 1023], [0, 1023], conf=FS, overview=True,
  desc="Ten-bit value across two bytes. NRPN 30 is listed as its MSB with no stated range.")
p("filter.resonance", "Resonance", "filter", [29], 31, 34, R127, R255, conf=DC, overview=True,
  desc="Stored 0-255. At 255 in self-oscillating factory programs such as Kix and Just Anotha 808.")
p("filter.drive", "Drive", "filter", [30], 32, 35, R127, R127, conf=DC, overview=True)
p("filter.keyAmount", "Key Tracking", "filter", [31], 33, 36, R127, R127, conf=DC, overview=True)

# Envelopes
for n, base_n, base_c, col in ((1, 41, 45, 0), (2, 48, 52, 1)):
    s = f"envelope{n}"
    p(f"env{n}.delay", f"Env {n} Delay", s, None, base_n, base_c, R127, None, overview=True,
      desc=f"No byte that varies across the factory programs fits this parameter. Offsets {101 + col} and {104 + col} are zero in every factory program and are candidates.")
    p(f"env{n}.attack", f"Env {n} Attack", s, [89 + col], base_n + 1, base_c + 1, R127, R127, conf=DC, overview=True)
    p(f"env{n}.decay", f"Env {n} Decay", s, [92 + col], base_n + 2, base_c + 2, R127, R127, conf=DC, overview=True)
    p(f"env{n}.sustain", f"Env {n} Sustain", s, [95 + col], base_n + 3, base_c + 3, R127, R127, conf=DC, overview=True)
    p(f"env{n}.release", f"Env {n} Release", s, [98 + col], base_n + 4, base_c + 4, R127, R127, conf=DC, overview=True)
    p(f"env{n}.amount", f"Env {n} Amount", s, [83 + col], base_n + 5, base_c + 5, R255, [0, 254] if n == 1 else R127,
      display="centered" if n == 1 else "integer", center=127 if n == 1 else None, conf=DC, overview=True,
      desc="Stored 0-254 with 127 as zero." if n == 1 else
      "Factory data stays within 0-127 although the NRPN range is 0-255. Whether 127 means full or zero is not established.")
    p(f"env{n}.velocity", f"Env {n} Velocity", s, [86 + col], base_n + 6, base_c + 6, B, B, display="bool", conf=DC, overview=True)
p("env.routing", "Env Routing", "envelopes", [107], 55, 69, [0, 2], [0, 2], display="enum", enum="envRouting", conf=DC, overview=True)
p("env1.auxDestination", "Env 1 Aux Destination", "envelopes", [108], 40, None, [0, 54], [0, 55], display="enum", enum="modDestination", conf=DC, overview=True,
  desc="Used when Env Routing sends envelope 1 to Aux.")
p("env.repeat", "Env Repeat", "envelopes", [181], None, None, None, [0, 3], display="enum", enum="envRepeat", conf=FS, overview=True,
  firmware="2.0+", sources=[ADD, FIX], desc="Loops delay, attack and decay. G06 Bubbly, the addendum's example of envelope 2 repeating, stores 2.")
p("env.retrigger", "Env Retrig", "envelopes", None, None, None, None, None, sources=[GUIDE],
  desc="Program menu item listed in the guide. It has no NRPN and no byte has been matched to it.")

# LFOs
for n, col, (n_freq, n_amt, n_shape, n_sync, n_rate, n_reset), (c_freq, c_amt, c_shape, c_sync, c_reset) in (
        (1, 0, (61, 62, 63, 64, 65, 66), (75, 76, 77, 78, 79)),
        (2, 1, (68, 69, 70, 71, 72, 73), (80, 81, 82, 83, 84))):
    s = f"lfo{n}"
    p(f"lfo{n}.frequency", f"LFO {n} Frequency", s, [63 + col], n_freq, c_freq, R127, R255, conf=DC, overview=True)
    p(f"lfo{n}.amount", f"LFO {n} Amount", s, [65 + col], n_amt, c_amt, R255, [0, 254], display="centered", center=127, conf=DC, overview=True)
    p(f"lfo{n}.shape", f"LFO {n} Shape", s, [67 + col], n_shape, c_shape, [0, 4], [0, 4], display="enum", enum="lfoShape", conf=DC, overview=True)
    p(f"lfo{n}.destination", f"LFO {n} Destination", s, [71 + col], None, None, None, [0, 55], display="enum", enum="modDestination", conf=DC, overview=True,
      desc="Not in the NRPN tables.")
    p(f"lfo{n}.sync", f"LFO {n} Clock Sync", s, [69 + col], n_sync, c_sync, B, B, display="bool", conf=DC, overview=True)
    p(f"lfo{n}.syncRate", f"LFO {n} Sync Rate", s, [73 + col], n_rate, None, [0, 15], [0, 15], conf=DC)
    p(f"lfo{n}.noteReset", f"LFO {n} Note Reset", s, [75 + col], n_reset, c_reset, B, B, display="bool", conf=DC)
    p(f"lfo{n}.slew", f"LFO {n} Slew", s, [77 + col], None, None, None, R127, conf=FS, firmware="2.0+", sources=[ADD, FIX],
      desc="Non-zero only in OS 2.0 programs, including A03 DigiBalalaika, the addendum's example.")

# Modulation matrix
for i in range(16):
    n = i + 1
    p(f"mod{n}.source", f"Mod {n} Source", "modulation", [109 + i], 77 + i, None, [0, 19], [0, 19], display="enum", enum="modSource", conf=FS)
    p(f"mod{n}.amount", f"Mod {n} Amount", "modulation", [125 + i], 93 + i, None, R255, [0, 254], display="centered", center=127, conf=FS,
      desc="127 is zero. The NRPN table prints 0-54 for slot 16, which is the destination range and a misprint." if n == 16 else "127 is zero.")
    p(f"mod{n}.destination", f"Mod {n} Destination", "modulation", [157 + i], 109 + i, None, [0, 54], [0, 55], display="enum", enum="modDestination", conf=FS)

# Expression, unison, glide
p("bend.up", "Pitch Bend Range Up", "expression", [21], 75, 85, [0, 12], [0, 12], conf=FS, overview=True)
p("bend.down", "Pitch Bend Range Down", "expression", [22], 76, 86, [0, 24], [0, 24], conf=FS, overview=True)
p("unison.on", "Unison", "unison", [35], 56, 31, B, B, display="bool", conf=DC, overview=True)
p("unison.voices", "Unison Voice Count", "unison", [36], 57, 70, [0, 5], [0, 5], conf=DC, overview=True,
  desc="Raw value; how it maps to the displayed voice count is not established.")
p("unison.detune", "Unison Detune", "unison", [37], 58, 71, [0, 7], [0, 7], conf=DC, overview=True)
for i in range(5):
    p(f"unison.chord{i + 1}", f"Chord Memory Note {i + 1}", "unison", [38 + i], None, None, None, R127, display="chordNote", conf=DC, sources=[GUIDE, FIX],
      desc="Semitones above the lowest chord note; 127 is empty.")
p("unison.keyMode", "Unison Key Mode", "unison", [174], 59, 72, [0, 2], [0, 2], display="enum", enum="keyMode", conf=DC)
p("unison.retrigger", "Unison Retrigger", "unison", [175], 60, 73, B, B, display="bool", conf=DC)
p("glide.on", "Glide", "glide", [20], 4, 68, B, B, display="bool", conf=DC, overview=True)
p("glide.mode", "Glide Mode", "glide", [19], 5, 5, [0, 4], [0, 3], display="enum", enum="glideMode", conf=DC, overview=True)

# Character
p("character.vintage", "Vintage", "character", [43], 34, 37, R127, R127, conf=DC, overview=True)
p("character.overdrive", "Overdrive", "character", [44], 35, 67, R127, R127, conf=DC, overview=True,
  desc="127 in Distortomatic and Axe Kick.")

# Effects
p("fx.on", "Effect On", "effects", [45], 16, 16, B, B, display="bool", conf=DC, overview=True)
p("fx.type", "Effect Type", "effects", [46], 17, 17, [0, 8], [0, 12], display="enum", enum="fxType", conf=FS, overview=True,
  desc="Stored 1-12 in the order of the guide's effect list. 70s Optical, the addendum's Lo-Fi example, stores 12. The NRPN table prints 0-8, but a Take 5 sends the stored value: choosing High-pass Filter sent 8.")
# The MIDI Implementation lists NRPN 18 as Depth/Mix and 19 as Time. On a Take 5 the Time knob sends NRPN 18, with
# values up to 255, and NRPN 19 stops at 127, Depth/Mix's stored maximum, so the two are swapped here. The CC
# numbers are as documented.
p("fx.mix", "Effect Depth/Mix", "effects", [47], 19, 18, R127, R127, conf=DC, overview=True, sources=[MIDI, FIX, OBS])
p("fx.time", "Effect Time", "effects", [48], 18, 19, R127, R255, conf=DC, overview=True, sources=[MIDI, FIX, OBS])
p("fx.misc", "Effect Feedback/Misc", "effects", [49], 20, 20, R127, R255, conf=DC, overview=True)
p("fx.sync", "Effect Clock Sync", "effects", [50], 21, 21, B, B, display="bool", conf=DC)
p("fx.syncRate", "Effect Sync Rate", "effects", [51], 22, 22, [0, 10], [0, 10], conf=DC)
p("reverb.on", "Reverb On", "reverb", [54], 23, 23, B, B, display="bool", conf=DC, overview=True)
p("reverb.mix", "Reverb Mix", "reverb", [56], 24, 24, R127, R127, conf=DC, overview=True)
p("reverb.size", "Reverb Size", "reverb", [57], 25, 25, R127, R255, conf=DC, overview=True)
p("reverb.predelay", "Reverb Pre-delay", "reverb", [58], 26, 26, R127, R255, conf=DC, overview=True)
p("reverb.decay", "Reverb Decay", "reverb", [59], 27, 27, R127, R255, conf=DC, overview=True)
p("reverb.tone", "Reverb Tone", "reverb", [60], 28, 28, R127, R255, conf=DC, overview=True)

# Arpeggiator, sequencer, clock
p("clock.bpm", "BPM", "arpeggiator", [173], 0, 3, [30, 249], [30, 250], conf=FS, overview=True)
p("arp.on", "Arp On", "arpeggiator", [218], 163, 59, B, B, display="bool", conf=FS, overview=True,
  desc="On in the factory programs with Arp in their name.")
p("arp.mode", "Arp Mode", "arpeggiator", [219], 164, 60, [0, 2], [0, 4], display="enum", enum="arpMode", conf=DC, overview=True,
  desc="The guide lists five modes; the NRPN table prints 0-2.")
p("arp.range", "Arp Octaves", "arpeggiator", [220], 165, 61, [0, 2], [0, 2], display="enum", enum="arpRange", conf=DC, overview=True)
p("arp.repeats", "Arp Repeats", "arpeggiator", [221], 166, 62, [0, 3], [0, 3], conf=DC, overview=True)
p("clock.divide", "Clock Divide", "arpeggiator", [222], 167, 63, [0, 7], [0, 7], display="enum", enum="clockDivide", conf=DC, overview=True)
p("arp.relatch", "Arp Relatch", "arpeggiator", [223], 168, None, B, B, display="bool", conf=DC)
p("seq.length", "Sequence Length", "sequencer", [231], None, None, None, [1, 64], conf=DC, overview=True, sources=[FIX],
  desc="Matches the last recorded step in 376 of 384 factory programs.")

# Program
p("program.name", "Program Name", "program", [195], None, None, None, None, display="text", encoding="ascii", length=20, conf=FS,
  sources=[FIX, KK, "Take 5 Factory Presets List 2.0"], desc="Twenty ASCII characters padded with spaces.")
p("program.volume", "Program Volume", "program", [34], 1, None, R127, R127, conf=DC, overview=True)
p("program.scale", "Scale (Alt Tuning)", "program", [176], None, None, None, [0, 65], conf=DC, firmware="2.0+", sources=[ADD, FIX],
  desc="0 uses the global scale. Non-zero only in the OS 2.0 programs whose names end in MT.")
p("keyboard.lowSplit1", "Low Split -1 Oct", "keyboard", [228], 169, 29, B, B, display="bool", conf=DC)
p("keyboard.splitNote", "Key Split Note", "keyboard", [229], 170, 89, [0, 44], [0, 44], conf=DC,
  desc="19 in every factory program; the guide says the default split is middle C.")
p("keyboard.lowSplit2", "Low Split -2 Oct", "keyboard", [230], 171, 30, B, B, display="bool", conf=DC)

# Transient controls: sent and received, never stored in a program.
for id, name, nrpn, cc, rng in (
        ("seq.on", "Sequencer On", 4198, None, B), ("seq.recordArm", "Sequencer Record Arm", 4199, None, B),
        ("filter.cutoffMSB", "Filter Freq MSB", 30, None, None),
        ("control.modWheel", "Mod Wheel", None, 1, R127), ("control.breath", "Breath", None, 2, R127),
        ("control.foot", "Foot Controller", None, 4, R127), ("control.masterVolume", "Master Volume", None, 7, R127),
        ("control.expression", "Expression Pedal", None, 11, R127), ("control.voiceVolume", "Voice Volume", None, 12, R127),
        ("control.bankSelect", "Bank Select LSB", None, 32, R127), ("control.sustain", "Sustain Pedal", None, 64, R127),
        ("control.brightness", "Brightness", None, 74, R127)):
    p(id, name, "performance", None, nrpn, cc, rng, None, scope="transient")

# Globals: NRPN only. The global dump is not decoded.
for i, (name, rng) in enumerate((
        ("Master Coarse Tune", [0, 24]), ("Master Fine Tune", [0, 100]), ("MIDI Channel", [0, 16]), ("MIDI Clock Mode", [0, 5]),
        ("Clock Cable In", B), ("Clock Cable Out", [0, 2]), ("MIDI Param Send", [0, 2]), ("MIDI Param Receive", [0, 2]),
        ("MIDI Control", B), ("MIDI Sysex On/Off", B), ("MIDI Sysex Cable", B), ("MIDI Out Select", [0, 3]),
        ("MIDI Program Send", B), ("MIDI Program Receive", B), ("MIDI Arp Notes", B), ("Local Control", B),
        ("Mono/Stereo", B), ("Pot Mode", [0, 2]), ("Pedal Function", [0, 4]), ("Pedal Polarity", B),
        ("Foot Function", [0, 2]), ("Scale (Alt Tune)", [0, 63]), ("Aftertouch On/Off", B), ("Aftertouch Curve", [0, 7]),
        ("Velocity Curve", [0, 6]), ("Screen Saver", B), ("Arp Beat Sync", B))):
    p("global." + "".join(w.capitalize() for w in name.replace("/", " ").replace("(", "").replace(")", "").split()),
      name, "global", None, 4096 + i, None, rng, None, scope="global")

DEST = ["No Dest", "Osc 1 Octave", "Osc 2 Octave", "Osc 1 Fine Freq", "Osc 2 Fine Freq", "Osc All Fine Freq", "Osc 1 Shape",
        "Osc 2 Shape", "Osc All Shape", "Osc 1 Level", "Osc 2 Level", "Osc FM Level", "Sub Level", "Noise", "Drive", "Cutoff",
        "Resonance", "Overdrive", "Panning", "FX Mix", "FX Time", "FX Misc", "Reverb Mix", "Reverb Size", "Reverb PreDelay",
        "Reverb Decay", "Reverb Tone", "LFO 1 Freq", "LFO 2 Freq", "LFO 1 Amt", "LFO 2 Amt", "Env 1 Amt", "Env 2 Amt",
        "Env 1 Attack", "Env 2 Attack", "Env 1 Decay", "Env 2 Decay", "Env 1 Release", "Env 2 Release"] + \
       [f"Mod {i} Amount" for i in range(1, 17)] + ["Vintage Amount"]
assert len(DEST) == 56

enums = {
    "modSource": {"labels": ["No Source", "Osc 2", "Noise", "LFO 1", "LFO 2", "Env 1", "Env 2", "Voice Spread", "Pitch Bend",
                             "Mod Wheel", "Pressure", "Breath", "Foot Pedal", "Expression Pedal", "Velocity", "Note Number",
                             "Filter Out", "Random", "DC", "Audio Out"],
                  "note": "Order of the guide's Appendix A; twenty entries match the documented 0-19. The factory default slots (Pressure, Mod Wheel, Note Number, Velocity) agree."},
    "modDestination": {"labels": DEST,
                       "note": "The guide's Appendix B prints 58 names but the firmware uses 56 values (0-55). Values 0-18 follow the printed order and 55 is Vintage: Dimension 5 routes Velocity to 55 and the addendum says it modulates Vintage. For 19-54 this list drops LFO All Freq and LFO All Amt, which makes the default Mod Wheel slot (29) LFO 1 Amt as the guide describes. The names matched a Take 5's display for the routes of one program (checked by eye, no capture)."},
    "lfoShape": {"labels": ["Triangle", "Sawtooth", "Reverse Sawtooth", "Square", "S&H"], "note": "Order of the guide."},
    "fxType": {"labels": ["None", "Stereo Delay", "BBD", "Tape Delay 1", "Tape Delay 2", "Chorus", "Flanger", "Phaser",
                          "High-pass Filter", "Distortion", "Ring Mod", "Rotating Speaker", "Lo-Fi"],
               "note": "Order of the guide's effect list, starting at 1. Value 0 does not occur in factory data."},
    "envRouting": {"labels": ["Env 1 Filter, Env 2 Amp", "Env 1 Aux, Env 2 Filter+Amp", "Env 1 Aux, Env 2 Filter+Gate"],
                   "uncertain": [0, 2], "note": "Inferred from the panel legend. Non-zero values go with a set Aux destination."},
    "envRepeat": {"labels": ["Off", "Env 1", "Env 2", "Env 1+2"], "note": "Order of the addendum."},
    "glideMode": {"labels": ["Fixed Rate", "Fixed Rate A", "Fixed Time", "Fixed Time A"], "uncertain": [1, 3], "note": "Order of the guide."},
    "keyMode": {"labels": ["Low", "High", "Last"], "uncertain": [0, 2], "note": "Order of the guide."},
    "arpMode": {"labels": ["Up", "Down", "Up + Down", "Random", "Assign"], "uncertain": [0, 4], "note": "Order of the guide."},
    "arpRange": {"labels": ["1 Octave", "2 Octaves", "3 Octaves"], "note": "Order of the guide."},
    "clockDivide": {"labels": ["1/2", "1/4", "1/8", "1/8 T", "1/16", "1/16 T", "1/32", "1/64"],
                    "note": "Order of the guide. The factory default of 4 matches the 1/16 shown in the guide's screenshots."},
}

# Structured or reserved byte ranges that are not single parameters. Ranges are inclusive.
regions = [
    {"id": "sequencer.noteAbsent", "name": "Sequencer step flags A", "range": [233, 272], "confidence": DC,
     "note": "Five tracks of 64 bits, least significant bit first. A set bit goes with a step that holds no note on that track."},
    {"id": "sequencer.stepFlags", "name": "Sequencer step flags B", "range": [273, 312], "confidence": DC,
     "note": "64 bits repeated identically for all five tracks. Probably ties or rests."},
    {"id": "sequencer.steps", "name": "Sequencer notes and velocities", "range": [313, 952], "confidence": FS,
     "note": "Five tracks, each 64 note numbers then 64 velocities. Empty steps hold note 60 and velocity 100."},
    {"id": "envelope3", "name": "Constant third-envelope column", "range": [85, 100], "confidence": UN, "sparse": [85, 88, 91, 94, 97, 100],
     "note": "Every envelope field has a third byte that is the same in all factory programs (127, 0, 0, 29, 127, 16)."},
    {"id": "uiState", "name": "Possible editor state", "range": [215, 216], "confidence": UN,
     "note": "Offset 215 ranges 1-25 and 216 ranges 0-11. They may be the last Program menu item and mod slot shown."},
    {"id": "padding", "name": "Zero padding", "range": [954, 4095], "confidence": FS, "note": "Zero in all 384 factory programs."},
]

# A Take 5 on firmware 2.1.0 sends these NRPNs on the stored scale, not the MIDI Implementation's: their values
# passed the documented maximum and reached the stored one (Osc Fine 1400, Shape 254, LFO 2 Frequency 255, Reverb
# 255, Env 1 Amount 254), and Env 2 Amount stopped at its stored 127. Reads made after knob turns then matched each
# NRPN value with the stored one, Effect Type (5, 6, 8, 9, 12) and the mod amounts (121, 127, 142) included.
for d in params:
    if d["id"] in {"osc1.fine", "osc2.fine", "osc1.shape", "osc2.shape", "filter.resonance", "env1.amount", "env2.amount",
                   "lfo1.frequency", "lfo2.frequency", "lfo1.amount", "lfo2.amount", "fx.time", "fx.misc",
                   "reverb.size", "reverb.predelay", "reverb.decay", "reverb.tone", "fx.type",
                   *(f"mod{i}.amount" for i in range(1, 17))}:
        d["nrpnRange"] = d["storedRange"]
        if OBS not in d["sources"]:
            d["sources"] = d["sources"] + [OBS]

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Help for the front-panel controls: a plain explanation, and the User's Guide sentence it rests on with its printed
# page. Docs/take5-redesign-handoff/generator/check-help.ts checks each quote against the guide.
by_id = {x["id"]: x for x in params}
with open(os.path.join(root, "Scripts/parameter-help.json")) as f:
    for h in json.load(f):
        by_id[h["id"]]["help"] = {"text": h["help"], "quote": h["quote"], "page": h["page"]}

schema = {
    "schemaVersion": "1.0.0",
    "device": {"manufacturer": "Sequential", "model": "Take 5", "manufacturerId": 1, "modelId": 53},
    "layout": {"programBytes": 4096, "packedBytes": 4688, "unpackedBytes": 4102, "usedBytes": 954},
    "enums": enums, "regions": regions, "parameters": params,
}

out = os.path.join(root, "src/core/take5-parameters.v1.json")
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, "w") as f:
    json.dump(schema, f, indent=1)
    f.write("\n")
ids = [x["id"] for x in params]
assert len(ids) == len(set(ids)), "duplicate parameter id"
patch = [x for x in params if x["scope"] == "patch"]
print(f"{len(params)} parameters: {len(patch)} patch ({sum(1 for x in patch if x['storage']['offsets'])} with a byte mapping), "
      f"{sum(1 for x in params if x['scope'] == 'transient')} transient, {sum(1 for x in params if x['scope'] == 'global')} global")
