#!/usr/bin/env python3
"""Writes Fixtures/Synthetic/synthetic-bank.syx: eight original Take 5 programs that are safe to redistribute.

Each program starts from BASELINE and sets parameters through the schema's byte offsets. BASELINE holds, for
each of the first 954 program bytes, the value most common across Sequential's factory programs, with the name
blanked. It is a statistical summary used so that bytes with no known meaning hold typical values; no factory
program is copied. The packer below is written independently of the Swift encoder so tests can cross-check them.
"""
import base64, json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASELINE = bytes.fromhex("0201bcbc020200000000010100000000000000000002027f7f0040000100000000007f0000007f7f7f7f7f000001054000ff0003000001014028287f28000087867f7f000000000305000000010000000000007f7f7f0100000000007f1d1d007f7f10481000000000000000000a090f0000000000000000000000000093937f7f7f7f7f7f7f7f7f7f7f7f7f7f000000000000000000000000000000000f1d1c0000000000000000000000000078020000000000000000000000000000000000000000202020202020202020202020202020202020202010000000020000040100000000001300406400000000ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff00000000000000000000000000000000000000000000000000000000000000000000000000000000303c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c016464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464643c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464643c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464643c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464643c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c6464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646464646400")
schema = json.load(open(os.path.join(ROOT, "src/core/take5-parameters.v1.json")))
params = {p["id"]: p for p in schema["parameters"]}


def pack(data):
    out = bytearray()
    for i in range(0, len(data), 7):
        group = data[i:i + 7]
        out.append(sum(((b >> 7) & 1) << k for k, b in enumerate(group)))
        out.extend(b & 0x7F for b in group)
    return bytes(out)


def program(name, values):
    data = bytearray(4102)
    data[:len(BASELINE)] = BASELINE
    data[195:215] = name.ljust(20).encode("ascii")
    for pid, v in values.items():
        st = params[pid]["storage"]
        if st["encoding"] == "u8":
            data[st["offsets"][0]] = v
        elif st["encoding"] == "u16le":
            data[st["offsets"][0]] = v & 0xFF
            data[st["offsets"][1]] = v >> 8
        else:
            raise ValueError(pid)
    return data


def route(slot, src, amount, dst):
    return {f"mod{slot}.source": src, f"mod{slot}.amount": 127 + amount, f"mod{slot}.destination": dst}


PROGRAMS = [
    ("Synth Saw Bass", {"osc1.octave": 0, "osc1.shape": 127, "mixer.osc2": 0, "mixer.sub": 90, "filter.cutoff": 180,
                        "filter.resonance": 70, "env1.amount": 127 + 90, "env1.decay": 45, "env1.sustain": 0, "env2.attack": 0,
                        "env2.decay": 60, "env2.sustain": 100, "env2.release": 20, "env1.velocity": 1}),
    ("Synth Glass Pad", {"osc1.shape": 40, "osc2.shape": 200, "osc2.fine": 712, "filter.cutoff": 520, "env2.attack": 90,
                         "env2.release": 100, "env1.attack": 70, "env1.decay": 110, "lfo1.shape": 0, "lfo1.destination": 6,
                         "lfo1.amount": 127 + 30, "reverb.on": 1, "reverb.mix": 80, "fx.on": 1, "fx.type": 5, "fx.mix": 60}),
    ("Synth Sync Lead", {"osc.sync": 1, "osc2.octave": 3, "osc2.shape": 127, "mixer.osc1": 0, "filter.cutoff": 700,
                         "glide.on": 1, "osc1.glideRate": 30, "osc2.glideRate": 30, "unison.on": 1, "unison.voices": 3,
                         "unison.detune": 2, **route(5, 5, 60, 4)}),
    ("Synth Pluck Arp", {"arp.on": 1, "arp.mode": 2, "arp.range": 1, "clock.bpm": 118, "clock.divide": 4, "env1.decay": 30,
                         "env1.sustain": 0, "env1.amount": 127 + 70, "env2.decay": 40, "env2.sustain": 0, "fx.on": 1,
                         "fx.type": 1, "fx.mix": 50, "fx.time": 90, "fx.misc": 60}),
    ("Synth FM Bell", {"osc.fm": 1, "mixer.osc2": 70, "osc2.octave": 4, "osc1.shape": 0, "osc2.shape": 0, "env2.attack": 0,
                       "env2.decay": 95, "env2.sustain": 0, "env2.release": 90, "filter.cutoff": 900, **route(5, 5, 40, 11)}),
    ("Synth Wheel Pad", {"env2.attack": 60, "env2.release": 80, "filter.cutoff": 300, "filter.keyAmount": 64,
                         **route(5, 9, 90, 15), **route(6, 10, 50, 18), "env.repeat": 1, "lfo2.slew": 40}),
    ("Synth Velocity Keys", {"env1.velocity": 1, "env2.velocity": 1, "filter.cutoff": 400, **route(5, 14, 70, 15),
                             **route(6, 14, -40, 33), "character.vintage": 40, "bend.up": 2, "bend.down": 12}),
    ("Synth Unison Brass", {"unison.on": 1, "unison.voices": 5, "unison.detune": 4, "unison.chord1": 0, "unison.chord2": 7,
                            "env.routing": 1, "env1.auxDestination": 3, "env1.attack": 0, "env1.decay": 25, "env1.sustain": 0,
                            "env2.attack": 25, "character.overdrive": 30, "osc2.filterBypass": 1}),
]

out = bytearray()
for i, (name, values) in enumerate(PROGRAMS):
    out += bytes([0xF0, 0x01, 0x35, 0x02, 0x00, i]) + pack(program(name, values)) + bytes([0xF7])
path = os.path.join(ROOT, "Fixtures/Synthetic/synthetic-bank.syx")
open(path, "wb").write(out)
with open(os.path.join(ROOT, "src/core/synthetic-bank.ts"), "w") as f:
    f.write("// Generated by Scripts/build_synthetic_fixtures.py from Fixtures/Synthetic/synthetic-bank.syx. Do not edit.\n")
    f.write(f"export const SYNTHETIC_BANK_BASE64 = '{base64.b64encode(bytes(out)).decode()}';\n")
print(f"wrote {len(PROGRAMS)} programs, {len(out)} bytes")
