import Foundation

/// A parameter's value in one patch. `raw` is nil when the value is unavailable; it is never replaced with zero.
public struct ParameterValue: Sendable, Hashable, Identifiable {
    public let definition: ParameterDefinition
    public let raw: Int?
    public let text: String?
    public var id: String { definition.id }

    public var isAvailable: Bool { raw != nil || text != nil }

    /// Formatted value, or "unmapped" / "unavailable".
    public var formatted: String {
        if let text { return text }
        guard let raw else { return definition.isMapped ? "unavailable" : "unmapped" }
        return ValueFormatter.format(raw, definition)
    }

    /// Signed value for centred parameters, otherwise the raw value.
    public var semantic: Int? {
        guard let raw else { return nil }
        if let center = definition.display.center { return raw - center }
        return raw
    }

    /// True when the value says the feature is off or at its neutral point. Used to dim settings in Overview.
    public var isNeutral: Bool {
        guard let raw else { return true }
        switch definition.display.kind {
        case .bool: return raw == 0
        case .centered: return raw == definition.display.center
        case .noise: return raw == 63 || raw == 64
        case .chordNote: return raw == 127
        case .enum: return raw == 0 && (definition.display.enum == "modSource" || definition.display.enum == "modDestination")
        default: return raw == 0
        }
    }

    public var outOfRange: Bool {
        guard let raw, let range = definition.storedRange, range.count == 2 else { return false }
        return raw < range[0] || raw > range[1]
    }
}

public enum ValueFormatter {
    public static func format(_ raw: Int, _ d: ParameterDefinition, schema: ParameterSchema = .bundled) -> String {
        switch d.display.kind {
        case .bool:
            return raw == 0 ? "Off" : raw == 1 ? "On" : "\(raw)"
        case .centered:
            let v = raw - (d.display.center ?? 0)
            return v > 0 ? "+\(v)" : "\(v)"
        case .enum:
            guard let e = schema.enums[d.display.enum ?? ""] else { return "\(raw)" }
            guard let label = e.label(for: raw) else { return "\(raw) (undocumented)" }
            return e.isUncertain(raw) ? "\(label) ?" : label
        case .noise:
            return raw == 63 || raw == 64 ? "Off" : "\(raw)"
        case .chordNote:
            return raw == 127 ? "—" : "+\(raw) st"
        case .integer, .text:
            return "\(raw)"
        }
    }
}

public struct ModulationRoute: Sendable, Hashable, Identifiable {
    public let slot: Int
    public let source: Int?
    public let destination: Int?
    /// Signed amount; 0 is no modulation.
    public let amount: Int?
    public var id: Int { slot }

    public var isActive: Bool {
        guard let source, let destination, let amount else { return false }
        return source != 0 && destination != 0 && amount != 0
    }

    public func sourceName(_ schema: ParameterSchema = .bundled) -> String {
        source.flatMap { schema.enums["modSource"]?.label(for: $0) } ?? source.map { "Source \($0)" } ?? "unavailable"
    }

    public func destinationName(_ schema: ParameterSchema = .bundled) -> String {
        guard let destination else { return "unavailable" }
        let e = schema.enums["modDestination"]
        let label = e?.label(for: destination) ?? "Destination \(destination)"
        return e?.isUncertain(destination) == true ? "\(label) ?" : label
    }
}

public struct EnvelopeSettings: Sendable, Hashable {
    public let index: Int
    public let delay: Int?
    public let attack: Int?
    public let decay: Int?
    public let sustain: Int?
    public let release: Int?
    public let amount: ParameterValue?
    public let velocity: Bool?
}

/// A decoded program. Holds the original dump and produces values from the schema on demand.
public struct Patch: Sendable, Hashable {
    public let dump: ProgramDump
    public let values: [ParameterValue]
    public let schemaVersion: String

    public init(dump: ProgramDump, schema: ParameterSchema = .bundled) {
        self.dump = dump
        schemaVersion = schema.schemaVersion
        let bytes = Array(dump.program)
        values = schema.patchParameters.map { Self.decode($0, bytes) }
    }

    static func decode(_ d: ParameterDefinition, _ bytes: [UInt8]) -> ParameterValue {
        let o = d.storage.offsets
        func byte(_ i: Int) -> Int? { bytes.indices.contains(i) ? Int(bytes[i]) : nil }
        switch d.storage.encoding {
        case .none:
            return ParameterValue(definition: d, raw: nil, text: nil)
        case .u8:
            guard var v = byte(o[0]) else { return ParameterValue(definition: d, raw: nil, text: nil) }
            if let mask = d.storage.mask { v = (v & Int(mask)) >> (d.storage.shift ?? 0) }
            return ParameterValue(definition: d, raw: v, text: nil)
        case .u16le:
            guard let lo = byte(o[0]), let hi = byte(o[1]) else { return ParameterValue(definition: d, raw: nil, text: nil) }
            return ParameterValue(definition: d, raw: lo | hi << 8, text: nil)
        case .ascii:
            let range = o[0]..<(o[0] + (d.storage.length ?? 0))
            guard range.upperBound <= bytes.count else { return ParameterValue(definition: d, raw: nil, text: nil) }
            let chars = bytes[range].map { (0x20...0x7E).contains($0) ? Character(UnicodeScalar($0)) : "?" }
            return ParameterValue(definition: d, raw: nil, text: String(chars).trimmingCharacters(in: .whitespaces))
        }
    }

    public func value(_ id: String) -> ParameterValue? { values.first { $0.id == id } }
    public func raw(_ id: String) -> Int? { value(id)?.raw }

    public var name: String {
        let name = value("program.name")?.text ?? ""
        return name.isEmpty ? "Untitled" : name
    }

    public var modulationRoutes: [ModulationRoute] {
        (1...16).map { n in
            ModulationRoute(slot: n, source: raw("mod\(n).source"), destination: raw("mod\(n).destination"), amount: value("mod\(n).amount")?.semantic)
        }
    }

    public func envelope(_ n: Int) -> EnvelopeSettings {
        EnvelopeSettings(index: n, delay: raw("env\(n).delay"), attack: raw("env\(n).attack"), decay: raw("env\(n).decay"),
                         sustain: raw("env\(n).sustain"), release: raw("env\(n).release"), amount: value("env\(n).amount"),
                         velocity: raw("env\(n).velocity").map { $0 != 0 })
    }

    public var coverage: Coverage { Coverage(values: values) }

    public var outOfRangeValues: [ParameterValue] { values.filter(\.outOfRange) }
}

public struct Coverage: Sendable, Hashable, Codable {
    public let documented: Int
    public let decoded: Int
    public let byConfidence: [String: Int]

    init(values: [ParameterValue]) {
        documented = values.count
        decoded = values.filter(\.isAvailable).count
        var counts: [String: Int] = [:]
        for v in values { counts[v.definition.confidence.rawValue, default: 0] += 1 }
        byConfidence = counts
    }

    public func count(_ c: MappingConfidence) -> Int { byConfidence[c.rawValue] ?? 0 }
    public var summary: String { "\(decoded) of \(documented) decoded · \(documented - decoded) unmapped" }
}
