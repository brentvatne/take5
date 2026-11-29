# Open assumptions

Each item is a choice the code makes without proof. Hardware validation should confirm or replace it.

1. **Edit-buffer payload equals stored-program payload.** The simulator reuses stored-program payloads under the type 03 header. Real edit-buffer dumps may differ.
2. **Edit-buffer frame is 4,693 bytes.** From the V2 table; no capture yet.
3. **Modulation destinations 19–54.** The guide lists 58 names for 56 values. The app drops LFO All Freq and LFO All Amt so that the default Mod Wheel route reads "LFO 1 Amt". The names matched a Take 5's display for one program's routes, checked by eye with no capture, so they no longer carry "?".
4. **Enumeration orders** for envelope routing, glide mode, key mode and arp mode follow the guide's lists and are marked uncertain.
5. **Scaling between NRPN and stored values** is not converted where the ranges differ (mod amounts and destinations, BPM, arpeggiator and glide modes). Live updates for those parameters show the NRPN value only. Shape, resonance, LFO, envelope amount, effect (type included) and reverb NRPNs are on the stored scale (see the protocol notes); that rests on the highest values seen, not on a read after each turn.
6. **Octave raw values 0–4** are shown as -2 to +2, with raw 2 as 0. The panel's five buttons run -2 to +2 with 0 in the middle, and raw 2 is the most common value in the 128 factory programs (osc 1: 62, osc 2: 44). The octaves shown matched the panel on a Take 5, checked by eye; no capture was kept.
7. **Noise is bipolar around 63/64.** Which side is white and which pink is not established.
8. **Env 2 amount stays within 0–127** in factory data although its NRPN range is 0–255; whether it is centred like Env 1 is unknown.
9. **Envelope delay** has no established offset; 101–106 are candidates.
10. **Bytes 215–216** may be editor state rather than sound parameters.
11. **Banks 16–31** in Sequential's Set 2 factory file are shown as factory copies (prefix F).
12. **Identity version bytes** are shown as received, with no mapping to a release number such as 2.1.0.2.
13. **The globals dump** is not decoded.
14. **Envelope graphs** use raw values as relative segment lengths; the time curve is unknown.
15. **Polyphony** of modulation sources is stated only where the guide names it (LFO 1, pitch bend and mod wheel mono; LFO 2, envelopes, velocity and note number poly).
16. **NRPN 57 is the panel's Damping knob.** Sequential's MIDI Implementation V2 names it Reverb Size; the panel legend and User's Guide (p. 41) have Damping and no Size. The panel labels it Damping and its help sheet gives the MIDI name. Not yet checked on hardware by turning Damping and watching for NRPN 57.
