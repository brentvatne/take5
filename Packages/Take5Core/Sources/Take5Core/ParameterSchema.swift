import Foundation

public enum MappingConfidence: String, Codable, Sendable, CaseIterable, Comparable {
    case hardwareVerified, fixtureSupported, documentedCandidate, unknown

    public var label: String {
        switch self {
        case .hardwareVerified: "Hardware verified"
        case .fixtureSupported: "Fixture supported"
        case .documentedCandidate: "Documented candidate"
        case .unknown: "Unknown"
        }
    }

    private var rank: Int { Self.allCases.firstIndex(of: self)! }
    public static func < (a: Self, b: Self) -> Bool { a.rank < b.rank }
}

public enum ParameterScope: String, Codable, Sendable {
    /// Stored in a program.
    case patch
    /// Global setting; never part of a program dump.
    case global
    /// Performance or control message; sent and received, never stored.
    case transient
}

public struct ParameterDefinition: Codable, Sendable, Identifiable, Hashable {
    public struct Storage: Codable, Sendable, Hashable {
        public enum Encoding: String, Codable, Sendable { case none, u8, u16le, ascii }
        public let encoding: Encoding
        public let offsets: [Int]
        public let mask: UInt8?
        public let shift: Int?
        public let length: Int?
    }

    public struct Display: Codable, Sendable, Hashable {
        public enum Kind: String, Codable, Sendable { case integer, centered, bool, `enum`, text, noise, chordNote }
        public let kind: Kind
        public let `enum`: String?
        /// Raw value that means zero for `centered`.
        public let center: Int?
    }

    public let id: String
    public let name: String
    public let section: String
    public let scope: ParameterScope
    public let nrpn: Int?
    public let cc: Int?
    public let nrpnRange: [Int]?
    public let storedRange: [Int]?
    public let storage: Storage
    public let display: Display
    public let confidence: MappingConfidence
    public let overview: Bool
    public let firmware: String
    public let sources: [String]
    public let description: String?

    public var isMapped: Bool { storage.encoding != .none }
}

public struct EnumDefinition: Codable, Sendable, Hashable {
    public let labels: [String]
    /// Inclusive range of raw values whose labels are inferred rather than established.
    public let uncertain: [Int]?
    public let note: String

    public func label(for raw: Int) -> String? { labels.indices.contains(raw) ? labels[raw] : nil }
    public func isUncertain(_ raw: Int) -> Bool {
        guard let range = uncertain, range.count == 2 else { return false }
        return (range[0]...range[1]).contains(raw)
    }
}

public struct ByteRegion: Codable, Sendable, Hashable, Identifiable {
    public let id: String
    public let name: String
    public let range: [Int]
    public let confidence: MappingConfidence
    public let note: String
    /// When set, only these offsets inside `range` belong to the region.
    public let sparse: [Int]?

    public var offsets: [Int] { sparse ?? Array(range[0]...range[1]) }
}

public struct ParameterSchema: Codable, Sendable {
    public struct Device: Codable, Sendable { public let manufacturer: String; public let model: String }
    public struct Layout: Codable, Sendable { public let programBytes: Int; public let usedBytes: Int }

    public let schemaVersion: String
    public let device: Device
    public let layout: Layout
    public let enums: [String: EnumDefinition]
    public let regions: [ByteRegion]
    public let parameters: [ParameterDefinition]

    public static let bundled: ParameterSchema = {
        guard let url = Bundle.module.url(forResource: "take5-parameters.v1", withExtension: "json") else {
            fatalError("take5-parameters.v1.json missing from the Take5Core bundle")
        }
        do {
            return try load(Data(contentsOf: url))
        } catch {
            fatalError("Bundled parameter schema is invalid: \(error)")
        }
    }()

    public static func load(_ data: Data) throws -> ParameterSchema {
        let schema = try JSONDecoder().decode(ParameterSchema.self, from: data)
        let problems = schema.validate()
        guard problems.isEmpty else { throw ValidationError(problems: problems) }
        return schema
    }

    public struct ValidationError: Error, CustomStringConvertible {
        public let problems: [String]
        public var description: String { problems.joined(separator: "\n") }
    }

    /// Structural checks; returns one line per problem.
    public func validate() -> [String] {
        var problems: [String] = []
        var seen = Set<String>()
        var claimed: [Int: String] = [:]
        for p in parameters {
            if !seen.insert(p.id).inserted { problems.append("\(p.id): duplicate id") }
            if p.display.kind == .enum, enums[p.display.enum ?? ""] == nil { problems.append("\(p.id): unknown enum \(p.display.enum ?? "nil")") }
            if p.scope != .patch, p.isMapped { problems.append("\(p.id): \(p.scope) parameter has a program offset") }
            if p.isMapped, p.confidence == .unknown { problems.append("\(p.id): mapped but confidence unknown") }
            if !p.isMapped, p.confidence != .unknown { problems.append("\(p.id): unmapped but confidence \(p.confidence)") }
            if p.confidence == .hardwareVerified, !p.sources.contains(where: { $0.localizedCaseInsensitiveContains("hardware") }) {
                problems.append("\(p.id): hardwareVerified needs a hardware capture source")
            }
            let expected: Int? = switch p.storage.encoding {
            case .none: 0
            case .u8: 1
            case .u16le: 2
            case .ascii: 1
            }
            if let expected, p.storage.offsets.count != expected { problems.append("\(p.id): \(p.storage.encoding) needs \(expected) offsets") }
            let span = p.storage.encoding == .ascii ? p.storage.offsets.flatMap { Array($0..<($0 + (p.storage.length ?? 0))) } : p.storage.offsets
            for offset in span {
                if offset < 0 || offset >= layout.programBytes { problems.append("\(p.id): offset \(offset) out of range") }
                if p.storage.mask == nil, let owner = claimed[offset] { problems.append("\(p.id): offset \(offset) already used by \(owner)") }
                claimed[offset] = p.id
            }
        }
        for region in regions {
            for offset in region.offsets where claimed[offset] != nil {
                problems.append("region \(region.id): offset \(offset) already used by \(claimed[offset]!)")
            }
        }
        return problems
    }

    public func parameter(_ id: String) -> ParameterDefinition? { parameters.first { $0.id == id } }
    public var patchParameters: [ParameterDefinition] { parameters.filter { $0.scope == .patch } }

    public func parameter(nrpn: Int) -> ParameterDefinition? { parameters.first { $0.nrpn == nrpn } }

    /// Offsets below `usedBytes` that no parameter or region claims.
    public var unclaimedOffsets: [Int] {
        var claimed = Set<Int>()
        for p in parameters {
            if p.storage.encoding == .ascii, let start = p.storage.offsets.first {
                claimed.formUnion(start..<(start + (p.storage.length ?? 0)))
            } else {
                claimed.formUnion(p.storage.offsets)
            }
        }
        for r in regions { claimed.formUnion(r.offsets) }
        return (0..<layout.usedBytes).filter { !claimed.contains($0) }
    }
}
