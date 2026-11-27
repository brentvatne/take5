# Agent notes

- Safety: the app must never send program data, NRPN, CC or arbitrary SysEx to hardware. `ReadOnlyRequest` and `OutboundPolicy` enforce this; keep both checks and their tests.
- Mappings live in `Scripts/build_schema.py`. After changing it, run `Scripts/build_schema.py`, `Scripts/build_synthetic_fixtures.py` and `Scripts/build_parameter_mapping.py`, then `swift test`. Do not edit the generated JSON or `Docs/PARAMETER_MAPPING.md` by hand.
- Never mark a mapping `hardwareVerified` without a hardware capture named in its sources. Never show an unknown value as zero.
- Sequential's factory files are fetched by `Scripts/fetch_fixtures.sh` into the gitignored `Fixtures/Factory`. Do not commit them.
- `swift build` and `swift test` need SwiftPM's own sandbox, which fails inside another sandbox; run them unsandboxed.
- The Xcode project is generated: edit `project.yml`, then `xcodegen generate`.
- Record new protocol findings in `Docs/PROTOCOL.md` and open questions in `Docs/ASSUMPTIONS.md`.
