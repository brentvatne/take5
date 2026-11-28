# Take 5 Inspector — Patch screen redesign handoff

Implement the Patch screen redesign drawn in Paper, in the `take5` repo (`~/code/take5`, Expo SDK 58, iOS only, `@expo/ui` SwiftUI views). Read the repo's `AGENTS.md` first; its safety and schema rules apply.

- **Designs:** Paper file "Take 5 Inspector", page **Patch screen redesign** (https://app.paper.design/file/01M8F6B8NWK4DTDJYYRVDDQC1Q/p-3-0). Start with the frame **READ ME — Handoff**. Page **Reference — Take 5 panel** holds the hardware photo and manual pages the design copies.
- **This folder:** `generator/` (the script that rendered every card from real patch data, plus help text and its check), `parameter-help.md` (review copy of the help text). Sequential's manual and photos are not committed; `bun generator/fetch-manual.ts` downloads the User's Guide into the gitignored `generator/.manual/`. The panel photo used for reference: https://sequential.com/wp-content/uploads/2024/09/Take-5-Top-2_TY.png

## What changes

The Patch screen becomes a picture of the Take 5's front panel.

1. **Header.** Nav bar: glass **Read Sound** button (left; SF Symbol `waveform` plus label in the mockups, though a toolbar item shows one or the other, so use a label-only item or a custom view; it reads the Take 5's current sound, then follows it). While following, animate the icon with `symbolEffect(.variableColor)`; still under Reduce Motion. and a **…** menu (right). Below it, a full-width simulated OLED screen (inset, max 640 pt, on iPad and web). No other header rows.
2. **OLED screen.** Two pages on iPhone, switched by swiping or tapping the screen; on iPad and web both pages show side by side.
   - Page 1, patch: top band source and the read time `READ h:mm:ss`. Source reads `TAKE 5 · LIVE` while the app is following knob changes, `TAKE 5 · USB` when connected but not following (nothing read yet, reading, or stale), `SIMULATED`, or `! CONNECTION LOST` in red. Patch name centred. Bottom band: live-change count and Library state (`SAVED`, or `SNAPSHOT SAVED` when live changes exist, because Save stores the sound as read, not later edits). Stale reads show `! PROGRAM CHANGED` / `READ AGAIN` in the bottom band. Page dots between the bottom fields.
   - Page 2, scope: top band last parameter changed on the synth (`CUTOFF 180 → 212`); Env 1 and Env 2 traces drawn from attack, decay, sustain and release on one time scale (dashed orange trace = shape before a live change); bottom band routing (`ENV 1 → FILTER`, `ENV 2 → AMP`).
   - Every state keeps the screen the same height: one line per band, truncate, full text to VoiceOver.
   - Do not show a program number or "Edit buffer": Read Sound always reads the edit buffer (`src/session/session.ts:237`), which carries no address.
3. **… menu.** Inline "View" group with a checkmark on the current view (Panel, Changes, List, All Parameters), then Save to Library (reads "Saved to Library", disabled, once this read is saved), then an Export submenu. The segmented control and Save/Share toolbar buttons go away.
4. **Panel view.** One card per hardware section, laid out like the panel where it fits (`src/core/panel.ts` is the source of truth for controls; add Modulation after LFO). Voice sections (Oscillators, Mixer, Filter, Envelopes) are blue-grey cards with the title at the bottom; the others are dark cards with the title at the top and their On/Sync buttons in the header (On left of the title, Clk Sync right). Clock and Arpeggiator are hidden by default.
5. **Live changes.** A changed value reads `old→new` (old grey, new orange) in the same slot; the knob shows a soft-orange ghost pointer at the old position. Rows never change height.
6. **Tap any control** to open a form sheet: name, knob and value on a small screen, a plain explanation, the manual's exact sentence with its page, and the MIDI mapping and confirmation status.
7. **Settings → Panel sections.** One switch per section; Clock and Arpeggiator off by default. Footer: "Hidden sections still appear in List and All."

## Design tokens

| Role | Value |
|---|---|
| Background (whole app; the app is dark only) | `#151517` |
| Voice card / dark card | `#4D4F58` / `#2B2C31`, radius 10 |
| Silkscreen text | `#F4F4F6`, Saira Semi Condensed 700, uppercase; 12 labels, 15 dark-card titles, 19 voice titles |
| Values | SF Mono 12, `#D9DAE0`; live change `#FFB37A` |
| OLED | glass `#07090D`; name Pixelify Sans 500 30 pt `#EAF6FF` with glow `#BFE2FF99`; fields 15 pt `#9CC2F5` with glow `#6FA8FFAA`; band rules `#8DB8FF4D` |
| Lit button | `#D9231F` with inset `#FF5A48` / `#FF9A80` and outer glow; unlit `#1E1E21` |
| LEDs | lit `#FF3B45`; unlit `#5A1A1E`; Octave lit `#FFC07A` with `#FF8A3D` halo, unlit `#7A1A1C` |
| Cutoff ring (only orange on the panel) | `#F0782D` |
| Error | `#FF6B5E` |
| Candidate (unconfirmed) mapping | 1 px dotted underline `#A9AAB4` under the value or label (no dots) |

**Knobs.** 270° sweep (as `src/ui/knob.tsx`), 11 printed ticks `#E6E7EC` that never change, black body `#0F0F10`, grey cap `#C4C5CB`, two-tone pointer (`#1B1B1E` across the cap, white across the skirt). 40 pt default, 36 in Envelopes, 96 for Cutoff with the orange ring. Unknown values draw a dashed outline and no pointer. Octave is an encoder with five LEDs, no ticks. Oscillator Shape knobs carry sine, saw, wide pulse and narrow pulse glyphs at their four corners.

**Motion and haptics.** Lit elements breathe 60→100% over 2.4 s; hold still under Reduce Motion. Every button: light impact on press; selection feedback when the view or screen page changes.

## Layout rules

- Nothing moves when state changes: saving, live changes, switching effect type, connection loss, stale warnings. Reserve space instead of inserting rows.
- Effect card: fixed-width Type readout (sized for "Rotating Speaker"); a role line under each knob label naming its job for the current type (User's Guide p. 40 table, in `gen.ts` as `fxRoles`), always present, blank for None.
- Oscillators: equal-height cells so Octave, Pitch and Shape line up per row; Sync centred between the rows.
- Standalone buttons centre on their knob row; labels share the knob-label baseline.
- Stretched cards centre their controls vertically.
- iPhone: screen full width. iPad and web: no sidebar (top tab bar), rows `[LFO, Character] [Effect, Reverb] [Oscillators, Mixer, Filter] [Envelopes, Modulation]`, every card grows to fill its row.
- iPhone landscape: Read Sound, screen and … on one row; floating tab bar over scrolled content.
- Tab bar: the system floating glass tab bar (Patch, Library, MIDI, Settings), unchanged in behaviour; the selected item uses the Cutoff orange. "Panel — every control (full scroll, no tab bar)" omits it to show the whole UI; "iPhone — Panel (screen size, with tab bar)" shows it at real size.

## Building it

- **Fonts:** bundle Saira Semi Condensed (700) and Pixelify Sans (500) with expo-font; `@expo/ui`'s `font()` takes `family` but has no width option.
- **Menu:** `Stack.Toolbar.Menu` supports `inline` and `isOn` (`expo-router/build/layouts/stack-utils/toolbar/StackToolbarMenu/types.d.ts`).
- **Toolbar buttons:** an icon hides the label (`StackToolbarButton/types.d.ts:61`); `variant: 'prominent'` only applies on iOS 26 and the app targets iOS 18. Read Sound must mount even when no patch exists (today the toolbar mounts only with a patch, `src/screens/patch.tsx:33`), and needs a Cancel state while reading. Rename the app's user-facing "Capture" wording to Read Sound / read throughout (buttons, captions, Settings section "Reading", stale messages such as "capture again").
- **Screen pages:** `TabView` with `tabViewStyle({ type: 'page', indexDisplayMode: 'never' })`; draw the dots in the screen; add a tap handler that flips the page.
- **Lit buttons as the view switcher are gone** (moved to the menu), so no custom segmented control is needed.
- **Saved state:** keep the saved snapshot id for the current read in the app model; clear it on delete or a new read; set it in `app.open`. Do not make a second tap of Save open the snapshot: `app.open` → `session.show` drops live tracking (`src/session/session.ts:281-294`).
- **Help text:** add a `help` field per parameter in `Scripts/build_schema.py` from `Scripts/parameter-help.json` (help, quote, page). Run `bun generator/fetch-manual.ts` once, then `bun generator/check-help.ts` after edits; it verifies each quote word for word against the manual and its printed page. Then run the repo's generation scripts and `bun test ./src`.
- **Generator:** `generator/gen.ts` renders each card from a real patch with the app's own `knobPosition` and formatting (`bun gen.ts "Synth Saw Bass" [id=raw,…]`). Treat it as the visual reference for each card's layout; reimplement in SwiftUI, don't ship it.
- Before declaring done: `bun test ./src`, `bunx tsc --noEmit`, `bunx expo lint`, and `Scripts/capture-screens.sh`, looking at every screen, light and dark, iPhone and iPad.

## Decisions

- **"Read Sound" replaces "Capture".** It reads the current sound with an edit-buffer request, then follows knob changes over NRPN (Take 5 MIDI Param Send = NRPN) until a program change, bank select or disconnect makes the copy stale.
- **Dark only.** Drop the light palette from `src/ui/theme.ts` for these screens and set `userInterfaceStyle` to `dark` in `app.json`.
- **Reverb "Size" is the panel's DAMPING knob.** Sequential's MIDI Implementation V2 names NRPN 57 Reverb Size; the panel legend and User's Guide (p. 41) call it Damping. Label it DAMPING; the tap sheet notes the MIDI name. Record this in `Docs/ASSUMPTIONS.md`.
- **Help text holds as written.** Envelope Amount entries say they apply when routed to the filter; Glide Rate makes no claim about Osc 2 (each oscillator also has its own glide amount in the program menu, User's Guide p. 19).

## Open questions

1. **All Parameters** is a mapping-research view; it sits in the … menu. Confirm that's where it should stay.

## Follow-up investigation: read automatically

Today the user taps Read Sound, and a program change or bank select only marks the copy stale (`src/session/session.ts:403-405`). Investigate reading automatically instead:

- **On connect:** send the edit-buffer request once the Take 5 is identified, so the Patch screen fills without a tap.
- **On program change (selecting a preset on the synth):** re-read instead of going stale. Debounce, because scrolling through presets sends a burst of program changes, and wait until the Take 5 has finished loading so the dump is the new preset, not the old one. Check what the synth sends on a preset change (Program Change and Bank Select, depending on its MIDI Prog Send setting) with a hardware capture.
- **Keep it read-only:** this only sends the existing edit-buffer request (`permits` in `src/core/sysex.ts` and the Swift check stay as they are). Rate-limit it so a misbehaving device can't trigger a request loop.
- **Interaction with the user's work:** decide what happens to unsaved live changes when a re-read replaces them (they are lost today on any new read), and whether Read Sound stays as a manual refresh.
