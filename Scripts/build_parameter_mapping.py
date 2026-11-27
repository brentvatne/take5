#!/usr/bin/env python3
"""Writes Docs/PARAMETER_MAPPING.md from the parameter schema. Rerun after editing Scripts/build_schema.py."""
import json, os
from collections import Counter, OrderedDict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
s = json.load(open(os.path.join(ROOT, "Packages/Take5Core/Sources/Take5Core/Resources/take5-parameters.v1.json")))
P = s["parameters"]
patch = [p for p in P if p["scope"] == "patch"]
conf = Counter(p["confidence"] for p in patch)
out = ["# Parameter mapping", "",
       f"Generated from schema {s['schemaVersion']} by `Scripts/build_parameter_mapping.py`. Do not edit by hand.", "",
       "## Coverage", "",
       "| | Count |", "|---|---|",
       f"| Documented parameters (all scopes) | {len(P)} |",
       f"| Patch parameters | {len(patch)} |",
       f"| Patch parameters with a byte mapping (decoded) | {sum(1 for p in patch if p['storage']['offsets'])} |",
       f"| Hardware verified | {conf['hardwareVerified']} |",
       f"| Fixture supported | {conf['fixtureSupported']} |",
       f"| Documented candidate | {conf['documentedCandidate']} |",
       f"| Unknown (no byte mapping) | {conf['unknown']} |",
       f"| Global parameters (NRPN only, not in programs) | {sum(1 for p in P if p['scope'] == 'global')} |",
       f"| Performance controls (not stored) | {sum(1 for p in P if p['scope'] == 'transient')} |", "",
       "Confidence levels: **fixtureSupported** means the factory programs agree with independent evidence, such as a patch named for the feature or an example the addendum names. **documentedCandidate** means the offset was matched to a documented parameter by its position among related parameters and by the value statistics of 384 factory programs, but nothing confirms the meaning. No mapping is hardware verified.", "",
       "## Method", "",
       "1. The V2 MIDI implementation says the program parameters follow the NRPN order. The factory data shows they do not use one byte per NRPN: paired parameters (Osc 1/Osc 2, Env 1/Env 2, LFO 1/LFO 2) are interleaved, and some values are stored at a different scale than their NRPN range.",
       "2. `fixture-analyzer stats` gives the range and distribution of every byte across the factory programs (Set 1 user banks, Set 2 user and factory banks; the Set 2 user and factory copies are byte-identical).",
       "3. Each candidate was checked against value ranges, boolean shape, enumeration size and programs whose names or the OS 2.0 addendum describe a feature (for example G06 Bubbly for envelope repeat, A02 White Room Hoover for Osc 2 filter bypass, A03 DigiBalalaika for LFO slew, 912 70s Optical for the Lo-Fi effect, 901 Dimension 5 for Vintage as a destination).",
       "4. Program names at offset 195 match Sequential's preset list and KnobKraft's adaptation (`name_position=195`, `name_len=20`).", ""]
sections = OrderedDict()
for p in P:
    sections.setdefault((p["scope"], p["section"]), []).append(p)
for (scope, section), ps in sections.items():
    out += [f"## {section} ({scope})", "", "| ID | Name | Offsets | Encoding | Stored | NRPN | NRPN range | CC | Confidence | Evidence |", "|---|---|---|---|---|---|---|---|---|---|"]
    for p in ps:
        st = p["storage"]
        rng = lambda r: f"{r[0]}–{r[1]}" if r else "–"
        ev = "; ".join(p["sources"]) + (". " + p["description"] if p.get("description") else "")
        out.append(f"| `{p['id']}` | {p['name']} | {','.join(map(str, st['offsets'])) or '–'} | {st['encoding']} | {rng(p['storedRange'])} | {p['nrpn'] if p['nrpn'] is not None else '–'} | {rng(p['nrpnRange'])} | {p['cc'] if p['cc'] is not None else '–'} | {p['confidence']} | {ev.replace('|', '/')} |")
    out.append("")
out += ["## Enumerations", ""]
for name, e in s["enums"].items():
    out += [f"### {name}", "", e["note"], "", " · ".join(f"{i} {l}" for i, l in enumerate(e["labels"])), ""]
out += ["## Byte regions", "", "| Region | Bytes | Confidence | Note |", "|---|---|---|---|"]
for r in s["regions"]:
    out.append(f"| {r['name']} | {r['range'][0]}–{r['range'][1]} | {r['confidence']} | {r['note']} |")
out.append("")
open(os.path.join(ROOT, "Docs/PARAMETER_MAPPING.md"), "w").write("\n".join(out))
print("wrote Docs/PARAMETER_MAPPING.md")
