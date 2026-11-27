# Agent notes

- Expo SDK 58 app on Bun, Expo Router (`src/app`), screens built from `@expo/ui` SwiftUI views, iOS only. Read the versioned docs at https://docs.expo.dev/versions/v58.0.0/ before changing Expo APIs, and install packages with `bunx expo install`.
- Safety: the app must never send program data, NRPN, CC or arbitrary SysEx to hardware. The `take5-midi` native module exposes only the four read-only requests and rechecks their bytes in Swift; `src/core/sysex.ts` (`permits`) is the same rule on the JavaScript side. Keep both and their tests.
- Mappings live in `Scripts/build_schema.py`. After changing it, run `Scripts/build_schema.py`, `Scripts/build_synthetic_fixtures.py` and `Scripts/build_parameter_mapping.py`, then `bun test ./src`. Do not edit the generated JSON, `src/core/synthetic-bank.ts` or `Docs/PARAMETER_MAPPING.md` by hand.
- Never mark a mapping `hardwareVerified` without a hardware capture named in its sources. Never show an unknown value as zero.
- Sequential's factory files are fetched by `Scripts/fetch_fixtures.sh` into the gitignored `Fixtures/Factory`. Do not commit them.
- `ios/` is generated (Continuous Native Generation); configure native behaviour in `app.json`, never edit `ios/`.
- Before declaring work done: `bun test ./src`, `bunx tsc --noEmit`, `bunx expo lint`. For UI changes, run `Scripts/capture-screens.sh` and look at every screen.
- The app model and session are mutable singletons read through `useSyncExternalStore`, so the React Compiler stays off: it would memoize renders on their unchanged references.
- Record new protocol findings in `Docs/PROTOCOL.md` and open questions in `Docs/ASSUMPTIONS.md`.
