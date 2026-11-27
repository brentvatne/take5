import Foundation
import MIDITransport
import Testing
@testable import Take5Core

enum Fixtures {
    static let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../../../Fixtures").standardized

    static var synthetic: [ProgramDump] { SimulatedTake5.syntheticPrograms() }

    /// Factory files downloaded by Scripts/fetch_fixtures.sh. Empty when they have not been fetched.
    static let factoryFiles: [URL] = {
        let dir = root.appendingPathComponent("Factory")
        guard let e = FileManager.default.enumerator(at: dir, includingPropertiesForKeys: nil) else { return [] }
        return e.compactMap { $0 as? URL }.filter { $0.pathExtension == "syx" && !$0.path.contains("__MACOSX") }.sorted { $0.path < $1.path }
    }()

    static var hasFactory: Bool { !factoryFiles.isEmpty }
}

@Suite("Parameter schema")
struct SchemaTests {
    let schema = ParameterSchema.bundled

    @Test("Bundled schema validates")
    func validates() { #expect(schema.validate().isEmpty) }

    @Test("No parameter claims hardware verification during offline development")
    func noHardwareClaims() { #expect(schema.parameters.allSatisfy { $0.confidence != .hardwareVerified }) }

    @Test("Known NRPN anchors", arguments: [
        ("osc1.shape", 10, [0, 127]), ("osc2.shape", 15, [0, 127]), ("filter.cutoff", 29, [0, 1023]), ("filter.resonance", 31, [0, 127]),
        ("env1.attack", 42, [0, 127]), ("env1.velocity", 47, [0, 1]), ("env2.attack", 49, [0, 127]), ("env2.velocity", 54, [0, 1]),
        ("mod1.source", 77, [0, 19]), ("mod1.amount", 93, [0, 255]), ("mod1.destination", 109, [0, 54]),
    ])
    func anchors(id: String, nrpn: Int, range: [Int]) {
        let p = schema.parameter(id)
        #expect(p?.nrpn == nrpn)
        #expect(p?.nrpnRange == range)
    }

    @Test("Filter Freq MSB is listed but has no range")
    func cutoffMSB() { #expect(schema.parameter(nrpn: 30)?.nrpnRange == nil) }

    @Test("Mod 16 amount uses the amount range, not the misprinted 0-54")
    func mod16() { #expect(schema.parameter("mod16.amount")?.nrpnRange == [0, 255]) }

    static let documentedNRPNs: [Int] = {
        var all: [Int] = Array(0...66)
        all += Array(68...73)
        all += Array(75...124)
        all += Array(163...171)
        all += Array(4096...4122)
        return all + [4198, 4199]
    }()

    @Test("Every NRPN in the official tables is present", arguments: documentedNRPNs)
    func nrpnInventory(nrpn: Int) { #expect(schema.parameter(nrpn: nrpn) != nil) }

    @Test("Detects overlapping offsets")
    func detectsOverlap() throws {
        var json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(schema)) as! [String: Any]
        var params = json["parameters"] as! [[String: Any]]
        var storage = params[1]["storage"] as! [String: Any]
        storage["offsets"] = (params[0]["storage"] as! [String: Any])["offsets"]
        params[1]["storage"] = storage
        json["parameters"] = params
        let data = try JSONSerialization.data(withJSONObject: json)
        #expect(throws: ParameterSchema.ValidationError.self) { try ParameterSchema.load(data) }
    }

    @Test("Enumerations cover the documented ranges")
    func enumerations() {
        #expect(schema.enums["modSource"]?.labels.count == 20)
        #expect(schema.enums["modDestination"]?.labels.count == 56)
        #expect(schema.enums["fxType"]?.labels.last == "Lo-Fi")
        #expect(schema.enums["envRepeat"]?.labels == ["Off", "Env 1", "Env 2", "Env 1+2"])
    }
}

@Suite("Decoding synthetic fixtures")
struct SyntheticDecodeTests {
    // Expected values are those written by Scripts/build_synthetic_fixtures.py, an independent Python packer.
    let patches = Fixtures.synthetic.map { Patch(dump: $0) }

    @Test("Eight programs with their names")
    func names() {
        #expect(patches.map(\.name) == ["Synth Saw Bass", "Synth Glass Pad", "Synth Sync Lead", "Synth Pluck Arp", "Synth FM Bell",
                                        "Synth Wheel Pad", "Synth Velocity Keys", "Synth Unison Brass"])
    }

    @Test("Multi-byte, signed, boolean and enum values")
    func values() {
        let pad = patches[1]
        #expect(pad.raw("filter.cutoff") == 520)
        #expect(pad.value("osc2.fine")?.semantic == 12)
        #expect(pad.value("osc2.fine")?.formatted == "+12")
        #expect(pad.value("fx.type")?.formatted == "Chorus")
        #expect(pad.value("reverb.on")?.formatted == "On")
        #expect(pad.value("lfo1.amount")?.semantic == 30)
        let brass = patches[7]
        #expect(brass.value("env.routing")?.raw == 1)
        #expect(brass.value("osc2.filterBypass")?.formatted == "On")
        #expect(brass.value("unison.chord2")?.formatted == "+7 st")
        #expect(brass.value("unison.chord3")?.formatted == "—")
    }

    @Test("Modulation routes and grouping")
    func routes() {
        let keys = patches[6]
        let active = keys.modulationRoutes.filter(\.isActive)
        let velocity = active.filter { $0.source == 14 }
        #expect(velocity.map(\.slot) == [5, 6])
        #expect(velocity.map { $0.destinationName() } == ["Cutoff", "Env 1 Attack ?"])
        #expect(velocity.map(\.amount) == [70, -40])
        let bySource = Dictionary(grouping: active, by: { $0.sourceName() })
        #expect(bySource["Velocity"]?.count == 2)
    }

    @Test("Unmapped parameters are unavailable, never zero")
    func unmapped() {
        let v = patches[0].value("env1.delay")!
        #expect(v.raw == nil)
        #expect(v.formatted == "unmapped")
        #expect(patches[0].coverage.decoded == patches[0].coverage.documented - 3)
    }

    @Test("Comparison finds parameter and route changes")
    func comparison() {
        let c = PatchComparison(patches[0], patches[6])
        #expect(c.changes.contains { $0.id == "filter.cutoff" && $0.delta == 400 - 180 })
        #expect(c.routeChanges.contains { $0.slot == 5 && $0.kind == .added })
        #expect(c.incomparable.contains("env1.delay"))
        #expect(c.byteDifferences.contains { $0.offset == 201 })  // "Synth S" vs "Synth V"
        #expect(PatchComparison(patches[2], patches[2]).isIdentical)
    }
}

@Suite("Exports")
struct ExportTests {
    let patch = Patch(dump: Fixtures.synthetic[3])
    let context = ExportContext(origin: .simulatedEditBuffer, capturedAt: Date(timeIntervalSince1970: 1_800_000_000), firmware: "2.1.0")

    @Test("Markdown includes every parameter, routes and warnings")
    func markdown() {
        let md = MarkdownExporter.patch(patch, context: context)
        #expect(md.contains("# Synth Pluck Arp"))
        #expect(md.contains("Simulated edit buffer"))
        for v in patch.values { #expect(md.contains("| \(v.definition.name) |"), "\(v.id)") }
        #expect(md.contains("| 16 | No Source |"))
        #expect(md.contains("Env 1 Delay is unmapped"))
    }

    @Test("JSON is versioned, deterministic and carries the original SysEx")
    func json() throws {
        let a = try JSONExporter.patch(patch, context: context)
        let b = try JSONExporter.patch(patch, context: context)
        #expect(a == b)
        let object = try JSONSerialization.jsonObject(with: a) as! [String: Any]
        #expect(object["exportSchemaVersion"] as? String == "1.0.0")
        #expect(object["parameterSchemaVersion"] as? String == ParameterSchema.bundled.schemaVersion)
        let sysex = Data(base64Encoded: object["sysexBase64"] as! String)!
        #expect([UInt8](sysex) == patch.dump.message)
        let params = object["parameters"] as! [[String: Any]]
        let delay = params.first { $0["id"] as? String == "env1.delay" }!
        #expect(delay["raw"] == nil || delay["raw"] is NSNull)
        #expect(delay["available"] as? Bool == false)
    }

    @Test("Comparison exports")
    func comparison() throws {
        let c = PatchComparison(Patch(dump: Fixtures.synthetic[0]), patch)
        let md = MarkdownExporter.comparison(c, nameA: "A", nameB: "B")
        #expect(md.contains("| Cutoff |"))
        let json = try JSONSerialization.jsonObject(with: JSONExporter.comparison(c, nameA: "A", nameB: "B")) as! [String: Any]
        #expect((json["changes"] as! [Any]).count == c.changes.count)
    }
}

@Suite("Factory presets", .enabled(if: Fixtures.hasFactory, "Run Scripts/fetch_fixtures.sh to download Sequential's factory banks"))
struct FactoryTests {
    let files = Fixtures.factoryFiles

    @Test("Each file holds 128 stored-program messages of 4,695 bytes, bytes preserved")
    func framing() throws {
        #expect(files.count == 3)
        for url in files {
            let data = try Data(contentsOf: url)
            let parsed = SysExParser.parse(data)
            #expect(parsed.messages.count == 128)
            #expect(parsed.strayByteCount == 0)
            #expect(parsed.messages.allSatisfy { $0.bytes.count == 4695 && $0.classification.isProgramData })
            #expect(parsed.messages.flatMap(\.bytes) == [UInt8](data))
            for m in parsed.messages {
                let dump = try ProgramDump(message: m)
                #expect(dump.unpacked.count == 4102)
                #expect(dump.padding.allSatisfy { $0 == 0 })
                #expect(dump.warnings.isEmpty)
                let reencoded = ProgramDump.encode(program: Array(dump.unpacked), origin: dump.origin)
                #expect(reencoded == m.bytes)
            }
        }
    }

    @Test("Program names match Sequential's published preset list")
    func names() throws {
        let set1 = try #require(files.first { $0.lastPathComponent.contains("Set1") })
        let patches = SysExParser.parse(try Data(contentsOf: set1)).messages.map { Patch(dump: try! ProgramDump(message: $0)) }
        #expect(patches[0].name == "80s Cali Dreamin")
        #expect(patches[2].name == "Prophetic Sync")
        #expect(patches[16].name == "Tommy Boy")
        #expect(patches[2].dump.addressLabel == "103")
    }

    @Test("Decoding is deterministic and values stay inside stored ranges")
    func ranges() throws {
        var outOfRange: [String] = []
        for url in files {
            for m in SysExParser.parse(try Data(contentsOf: url)).messages {
                let dump = try ProgramDump(message: m)
                let a = Patch(dump: dump), b = Patch(dump: dump)
                #expect(a == b)
                outOfRange += a.outOfRangeValues.map { "\(a.name) \($0.id)=\($0.raw!)" }
                let missing = a.values.filter { $0.definition.isMapped && !$0.isAvailable }
                #expect(missing.isEmpty)
            }
        }
        #expect(outOfRange.isEmpty, "\(outOfRange.prefix(10))")
    }

    @Test("Addendum examples decode to the documented OS 2.0 features")
    func addendumExamples() throws {
        var byName: [String: Patch] = [:]
        for url in files { for m in SysExParser.parse(try Data(contentsOf: url)).messages { let p = Patch(dump: try ProgramDump(message: m)); byName[p.name] = p } }
        #expect(byName["Bubbly"]?.value("env.repeat")?.formatted == "Env 2")
        #expect(byName["White Room Hoover"]?.value("osc2.filterBypass")?.formatted == "On")
        #expect((byName["DigiBalalaika"]?.raw("lfo1.slew") ?? 0) > 0)
        #expect(byName["70s Optical"]?.value("fx.type")?.formatted == "Lo-Fi")
        #expect(byName["Dimension 5"]?.modulationRoutes.contains { $0.source == 14 && $0.destination == 55 } == true)
    }
}
