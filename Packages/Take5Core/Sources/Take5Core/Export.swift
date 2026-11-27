import Foundation

/// Where a patch came from. Shown in every export so a reader knows how far to trust it.
public enum CaptureOrigin: String, Codable, Sendable, Hashable {
    case hardwareEditBuffer
    case hardwareStoredProgram
    case simulatedEditBuffer
    case importedFile
    /// Captured patch with live NRPN changes applied. Not a dump the hardware sent.
    case inferredLiveState

    public var label: String {
        switch self {
        case .hardwareEditBuffer: "Take 5 edit buffer (hardware)"
        case .hardwareStoredProgram: "Take 5 stored program (hardware)"
        case .simulatedEditBuffer: "Simulated edit buffer (derived from a stored-program fixture)"
        case .importedFile: "Imported SysEx file"
        case .inferredLiveState: "Inferred live state (captured patch plus received NRPN changes; not a hardware dump)"
        }
    }
}

public struct ExportContext: Sendable {
    public var displayName: String?
    public var origin: CaptureOrigin
    public var capturedAt: Date?
    public var firmware: String?
    public var sourceFile: String?
    /// For inferred live state: the changes applied on top of the captured dump.
    public var liveChanges: [ParameterChange]
    /// For inferred live state: where the captured patch came from.
    public var basedOn: CaptureOrigin?

    public init(displayName: String? = nil, origin: CaptureOrigin, capturedAt: Date? = nil, firmware: String? = nil,
                sourceFile: String? = nil, liveChanges: [ParameterChange] = [], basedOn: CaptureOrigin? = nil) {
        self.displayName = displayName
        self.origin = origin
        self.capturedAt = capturedAt
        self.firmware = firmware
        self.sourceFile = sourceFile
        self.liveChanges = liveChanges
        self.basedOn = basedOn
    }
}

public enum MarkdownExporter {
    static func timestamp(_ d: Date?) -> String {
        guard let d else { return "unknown" }
        return d.formatted(.iso8601)
    }

    static func cell(_ s: String) -> String { s.replacingOccurrences(of: "|", with: "\\|") }

    public static func patch(_ patch: Patch, context: ExportContext, schema: ParameterSchema = .bundled) -> String {
        var md: [String] = []
        let cov = patch.coverage
        md.append("# \(context.displayName ?? patch.name)")
        md.append("")
        md.append("Sequential Take 5 patch exported by Take 5 Inspector. Values were decoded from the patch's SysEx data with parameter schema \(schema.schemaVersion). No mapping has been confirmed on hardware yet; each row gives its confidence.")
        md.append("")
        md.append("| | |")
        md.append("|---|---|")
        md.append("| Patch name | \(cell(patch.name)) |")
        md.append("| Device | \(schema.device.manufacturer) \(schema.device.model) |")
        md.append("| Firmware | \(context.firmware ?? "unknown") |")
        md.append("| Origin | \(context.origin.label) |")
        if let basedOn = context.basedOn { md.append("| Based on | \(basedOn.label) |") }
        md.append("| Address | \(patch.dump.addressLabel) |")
        md.append("| Captured | \(timestamp(context.capturedAt)) |")
        if let f = context.sourceFile { md.append("| Source file | \(cell(f)) |") }
        md.append("| Mapping coverage | \(cov.decoded) of \(cov.documented) patch parameters decoded; \(cov.count(.fixtureSupported)) fixture-supported, \(cov.count(.documentedCandidate)) documented candidates, \(cov.count(.unknown)) unmapped |")
        md.append("")
        if context.origin == .inferredLiveState {
            md.append("> **Inferred live state.** This is the last captured patch with \(context.liveChanges.count) parameter change(s) received over MIDI applied. Recapture from the Take 5 for an exact copy.")
            md.append("")
            for c in context.liveChanges { md.append("- \(c.name): \(c.old) → \(c.new)") }
            if !context.liveChanges.isEmpty { md.append("") }
        }
        md.append("## How it is built")
        md.append("")
        md.append(contentsOf: summary(patch, schema: schema).map { "- \($0)" })
        md.append("")
        md.append("## Modulation routes")
        md.append("")
        md.append("| Slot | Source | Destination | Amount | Active |")
        md.append("|---|---|---|---|---|")
        for r in patch.modulationRoutes {
            md.append("| \(r.slot) | \(r.sourceName(schema)) | \(r.destinationName(schema)) | \(r.amount.map { $0 > 0 ? "+\($0)" : "\($0)" } ?? "unavailable") | \(r.isActive ? "yes" : "no") |")
        }
        md.append("")
        md.append("## Envelopes")
        md.append("")
        md.append("| Envelope | Delay | Attack | Decay | Sustain | Release | Amount | Velocity |")
        md.append("|---|---|---|---|---|---|---|---|")
        for n in 1...2 {
            let e = patch.envelope(n)
            let f = { (v: Int?) in v.map(String.init) ?? "unmapped" }
            md.append("| Env \(n) | \(f(e.delay)) | \(f(e.attack)) | \(f(e.decay)) | \(f(e.sustain)) | \(f(e.release)) | \(e.amount?.formatted ?? "unmapped") | \(e.velocity.map { $0 ? "On" : "Off" } ?? "unmapped") |")
        }
        md.append("")
        md.append("Envelope values are raw 0-127 settings; the hardware's conversion to seconds is not documented.")
        md.append("")
        md.append("## Expression")
        md.append("")
        for line in expression(patch, schema: schema) { md.append("- \(line)") }
        md.append("")
        md.append("## All parameters")
        md.append("")
        md.append("Raw is the stored value. Inactive, zero and unmapped parameters are included.")
        let sections = Dictionary(grouping: patch.values, by: \.definition.section)
        for section in Self.sectionOrder(patch.values) {
            md.append("")
            md.append("### \(Self.sectionTitle(section))")
            md.append("")
            md.append("| Parameter | Value | Raw | Offset | NRPN | Confidence |")
            md.append("|---|---|---|---|---|---|")
            for v in sections[section] ?? [] {
                let d = v.definition
                let offsets = d.storage.offsets.map(String.init).joined(separator: ",")
                md.append("| \(cell(d.name)) | \(cell(v.formatted)) | \(v.raw.map(String.init) ?? "–") | \(offsets.isEmpty ? "–" : offsets) | \(d.nrpn.map(String.init) ?? "–") | \(d.confidence.rawValue) |")
            }
        }
        md.append("")
        md.append("## Unknown fields and warnings")
        md.append("")
        let unmapped = patch.values.filter { !$0.definition.isMapped }
        for v in unmapped { md.append("- \(v.definition.name) is unmapped. \(v.definition.description ?? "")") }
        for v in patch.outOfRangeValues { md.append("- \(v.definition.name) raw value \(v.raw!) is outside the expected stored range.") }
        for w in patch.dump.warnings { md.append("- Decoder: \(w)") }
        let unclaimed = schema.unclaimedOffsets
        let nonZero = unclaimed.filter { patch.dump.program.indices.contains($0) && patch.dump.program[$0] != 0 }
        md.append("- \(unclaimed.count) byte offsets below \(schema.layout.usedBytes) have no known meaning; \(nonZero.count) of them are non-zero in this patch\(nonZero.isEmpty ? "" : " (" + nonZero.prefix(24).map(String.init).joined(separator: ", ") + (nonZero.count > 24 ? ", …" : "") + ")").")
        for r in schema.regions where r.confidence == .unknown { md.append("- \(r.name) (bytes \(r.range[0])-\(r.range[1])): \(r.note)") }
        for (name, e) in schema.enums.sorted(by: { $0.key < $1.key }) where e.uncertain != nil { md.append("- Enumeration \(name): \(e.note)") }
        md.append("")
        return md.joined(separator: "\n")
    }

    /// One line per sound-shaping area, for a reader who wants the gist.
    public static func summary(_ p: Patch, schema: ParameterSchema = .bundled) -> [String] {
        func f(_ id: String) -> String { p.value(id)?.formatted ?? "unavailable" }
        var lines: [String] = []
        let sources = [("Osc 1", "mixer.osc1"), ("Osc 2", "mixer.osc2"), ("Sub", "mixer.sub")].filter { (p.raw($0.1) ?? 0) > 0 }.map { "\($0.0) \(f($0.1))" }
        let noise = p.value("mixer.noise")
        let mixer = sources + (noise?.isNeutral == false ? ["Noise \(f("mixer.noise"))"] : [])
        let mixerKnown = ["mixer.osc1", "mixer.osc2", "mixer.sub", "mixer.noise"].allSatisfy { p.raw($0) != nil }
        lines.append("Mixer: " + (mixer.isEmpty ? (mixerKnown ? "all sources off" : "unavailable") : mixer.joined(separator: ", ")) + ".")
        lines.append("Oscillators: Osc 1 octave \(f("osc1.octave")), shape \(f("osc1.shape")), fine \(f("osc1.fine")); Osc 2 octave \(f("osc2.octave")), shape \(f("osc2.shape")), fine \(f("osc2.fine")). Sync \(f("osc.sync")), FM \(f("osc.fm")).")
        lines.append("Filter: cutoff \(f("filter.cutoff")) of 1023, resonance \(f("filter.resonance")), drive \(f("filter.drive")), key tracking \(f("filter.keyAmount")).")
        lines.append("Envelope routing: \(f("env.routing")). Env 1 amount \(f("env1.amount")), Env 2 amount \(f("env2.amount")). Repeat \(f("env.repeat")).")
        lines.append("LFO 1: \(f("lfo1.shape")) to \(f("lfo1.destination")), amount \(f("lfo1.amount")). LFO 2: \(f("lfo2.shape")) to \(f("lfo2.destination")), amount \(f("lfo2.amount")).")
        lines.append("\(p.modulationRoutes.filter(\.isActive).count) active modulation routes.")
        lines.append("Effect: \(f("fx.on")) \(f("fx.type")), mix \(f("fx.mix")). Reverb: \(f("reverb.on")), mix \(f("reverb.mix")).")
        lines.append("Voicing: unison \(f("unison.on")), glide \(f("glide.on")), arpeggiator \(f("arp.on")), vintage \(f("character.vintage")), overdrive \(f("character.overdrive")).")
        return lines
    }

    public static func expression(_ p: Patch, schema: ParameterSchema = .bundled) -> [String] {
        func f(_ id: String) -> String { p.value(id)?.formatted ?? "unavailable" }
        var lines = [
            "Pitch bend range: up \(f("bend.up")), down \(f("bend.down")) semitones.",
            "Envelope velocity: Env 1 \(f("env1.velocity")), Env 2 \(f("env2.velocity")).",
        ]
        let routes = p.modulationRoutes.filter { $0.isActive && Explain.expressionSources.contains($0.source ?? -1) }
        if routes.isEmpty { lines.append("No modulation routes use a performance source.") }
        for r in routes {
            lines.append("Slot \(r.slot): \(r.sourceName(schema)) → \(r.destinationName(schema)) \(r.amount! > 0 ? "+" : "")\(r.amount!).")
        }
        lines.append("Global settings such as the velocity curve, aftertouch curve and pedal function also shape the response; they are not stored in the patch.")
        return lines
    }

    public static let sectionTitles: [String: String] = [
        "program": "Program", "oscillators": "Oscillators", "mixer": "Mixer", "filter": "Filter", "envelopes": "Envelope routing",
        "envelope1": "Envelope 1", "envelope2": "Envelope 2", "lfo1": "LFO 1", "lfo2": "LFO 2", "modulation": "Modulation matrix",
        "expression": "Expression", "unison": "Unison", "glide": "Glide", "character": "Vintage and overdrive",
        "effects": "Effect", "reverb": "Reverb", "arpeggiator": "Arpeggiator and clock", "sequencer": "Sequencer", "keyboard": "Keyboard",
    ]

    public static func sectionTitle(_ s: String) -> String { sectionTitles[s] ?? s.capitalized }

    static func sectionOrder(_ values: [ParameterValue]) -> [String] {
        var seen: [String] = []
        for v in values where !seen.contains(v.definition.section) { seen.append(v.definition.section) }
        return seen
    }

    public static func comparison(_ c: PatchComparison, nameA: String, nameB: String) -> String {
        var md = ["# Take 5 patch comparison", "", "A: \(nameA) (\(c.a.dump.addressLabel))  ", "B: \(nameB) (\(c.b.dump.addressLabel))", ""]
        if c.isIdentical { md.append("The program data is identical."); return md.joined(separator: "\n") }
        md.append("\(c.changes.count) parameter changes, \(c.routeChanges.count) modulation route changes, \(c.byteDifferences.count) differing bytes (\(c.unexplainedByteDifferences.count) not explained by any mapped parameter).")
        md.append("")
        md.append("## Parameters")
        md.append("")
        md.append("| Parameter | A | B | Delta | Confidence |")
        md.append("|---|---|---|---|---|")
        for ch in c.changes {
            md.append("| \(cell(ch.name)) | \(cell(ch.old)) | \(cell(ch.new)) | \(ch.delta.map { $0 > 0 ? "+\($0)" : "\($0)" } ?? "") | \(ch.confidence.rawValue) |")
        }
        md.append("")
        md.append("## Modulation routes")
        md.append("")
        if c.routeChanges.isEmpty { md.append("No route changes.") }
        for r in c.routeChanges {
            switch r.kind {
            case .added: md.append("- Slot \(r.slot) added: \(r.new!)")
            case .removed: md.append("- Slot \(r.slot) removed: \(r.old!)")
            case .changed: md.append("- Slot \(r.slot) changed: \(r.old!) → \(r.new!)")
            }
        }
        md.append("")
        md.append("## Incomparable")
        md.append("")
        md.append(c.incomparable.isEmpty ? "None." : "Unmapped on both sides: " + c.incomparable.joined(separator: ", ") + ".")
        if !c.unexplainedByteDifferences.isEmpty {
            md.append("")
            md.append("## Unexplained byte differences")
            md.append("")
            md.append("| Offset | A | B |")
            md.append("|---|---|---|")
            for d in c.unexplainedByteDifferences.prefix(200) {
                md.append("| \(d.offset) | \(d.old.map(String.init) ?? "–") | \(d.new.map(String.init) ?? "–") |")
            }
        }
        md.append("")
        return md.joined(separator: "\n")
    }
}

/// Versioned, deterministic JSON. Keys are sorted; the same patch and context give the same bytes.
public enum JSONExporter {
    public static let exportSchemaVersion = "1.0.0"

    public struct PatchDocument: Codable, Sendable {
        public struct Device: Codable, Sendable { let manufacturer: String; let model: String; let firmware: String? }
        public struct Meta: Codable, Sendable {
            let name: String
            let displayName: String?
            let origin: CaptureOrigin
            let originLabel: String
            let basedOn: CaptureOrigin?
            let address: String
            let capturedAt: Date?
            let sourceFile: String?
        }
        public struct Value: Codable, Sendable {
            let id: String
            let name: String
            let section: String
            let raw: Int?
            let semantic: Int?
            let text: String?
            let formatted: String
            let available: Bool
            let confidence: MappingConfidence
            let offsets: [Int]
            let nrpn: Int?
            let sources: [String]
        }
        public struct Route: Codable, Sendable { let slot: Int; let source: String; let destination: String; let amount: Int?; let active: Bool }
        public struct Region: Codable, Sendable { let id: String; let start: Int; let end: Int; let confidence: MappingConfidence; let note: String }

        public let exportSchemaVersion: String
        public let parameterSchemaVersion: String
        public let device: Device
        public let patch: Meta
        public let coverage: Coverage
        public let parameters: [Value]
        public let unknownParameters: [String]
        public let modulation: [Route]
        public let unmappedRegions: [Region]
        public let unclaimedOffsets: [Int]
        public let liveChanges: [ParameterChange]
        public let warnings: [String]
        public let sysexBase64: String
    }

    public static func document(_ p: Patch, context: ExportContext, schema: ParameterSchema = .bundled) -> PatchDocument {
        PatchDocument(
            exportSchemaVersion: exportSchemaVersion,
            parameterSchemaVersion: schema.schemaVersion,
            device: .init(manufacturer: schema.device.manufacturer, model: schema.device.model, firmware: context.firmware),
            patch: .init(name: p.name, displayName: context.displayName, origin: context.origin, originLabel: context.origin.label, basedOn: context.basedOn,
                         address: p.dump.addressLabel, capturedAt: context.capturedAt, sourceFile: context.sourceFile),
            coverage: p.coverage,
            parameters: p.values.map { v in
                .init(id: v.id, name: v.definition.name, section: v.definition.section, raw: v.raw, semantic: v.semantic, text: v.text,
                      formatted: v.formatted, available: v.isAvailable, confidence: v.definition.confidence,
                      offsets: v.definition.storage.offsets, nrpn: v.definition.nrpn, sources: v.definition.sources)
            },
            unknownParameters: p.values.filter { !$0.isAvailable }.map(\.id),
            modulation: p.modulationRoutes.map { .init(slot: $0.slot, source: $0.sourceName(schema), destination: $0.destinationName(schema), amount: $0.amount, active: $0.isActive) },
            unmappedRegions: schema.regions.filter { $0.confidence == .unknown }.map { .init(id: $0.id, start: $0.range[0], end: $0.range[1], confidence: $0.confidence, note: $0.note) },
            unclaimedOffsets: schema.unclaimedOffsets,
            liveChanges: context.liveChanges,
            warnings: p.dump.warnings + p.outOfRangeValues.map { "\($0.id) raw \($0.raw!) outside stored range" },
            sysexBase64: Data(p.dump.message).base64EncodedString())
    }

    public static func encoder() -> JSONEncoder {
        let e = JSONEncoder()
        e.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        e.dateEncodingStrategy = .iso8601
        return e
    }

    public static func patch(_ p: Patch, context: ExportContext, schema: ParameterSchema = .bundled) throws -> Data {
        try encoder().encode(document(p, context: context, schema: schema))
    }

    public struct ComparisonDocument: Codable, Sendable {
        let exportSchemaVersion: String
        let a: String
        let b: String
        let identical: Bool
        let changes: [ParameterChange]
        let routeChanges: [RouteChange]
        let incomparable: [String]
        let byteDifferences: [ByteDifference]
        let unexplainedByteOffsets: [Int]
    }

    public static func comparison(_ c: PatchComparison, nameA: String, nameB: String) throws -> Data {
        try encoder().encode(ComparisonDocument(exportSchemaVersion: exportSchemaVersion, a: nameA, b: nameB, identical: c.isIdentical,
                                                changes: c.changes, routeChanges: c.routeChanges, incomparable: c.incomparable,
                                                byteDifferences: c.byteDifferences, unexplainedByteOffsets: c.unexplainedByteDifferences.map(\.offset)))
    }
}
