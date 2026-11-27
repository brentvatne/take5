import Foundation

public struct ParameterChange: Sendable, Hashable, Identifiable, Codable {
    public let id: String
    public let name: String
    public let section: String
    public let old: String
    public let new: String
    public let oldRaw: Int?
    public let newRaw: Int?
    /// new - old, for numeric parameters where a difference means something.
    public let delta: Int?
    public let confidence: MappingConfidence

    public init(id: String, name: String, section: String, old: String, new: String, oldRaw: Int?, newRaw: Int?, delta: Int?, confidence: MappingConfidence) {
        self.id = id
        self.name = name
        self.section = section
        self.old = old
        self.new = new
        self.oldRaw = oldRaw
        self.newRaw = newRaw
        self.delta = delta
        self.confidence = confidence
    }
}

public struct RouteChange: Sendable, Hashable, Identifiable, Codable {
    public enum Kind: String, Sendable, Codable { case added, removed, changed }
    public let slot: Int
    public let kind: Kind
    public let old: String?
    public let new: String?
    public var id: Int { slot }
}

public struct PatchComparison: Sendable {
    public let a: Patch
    public let b: Patch
    public let changes: [ParameterChange]
    public let routeChanges: [RouteChange]
    /// Parameters with no decoded value on either side, so no comparison is possible.
    public let incomparable: [String]
    /// Raw differences across all 4,096 program bytes.
    public let byteDifferences: [ByteDifference]
    /// Byte differences that no parameter or region explains.
    public let unexplainedByteDifferences: [ByteDifference]

    public init(_ a: Patch, _ b: Patch, schema: ParameterSchema = .bundled) {
        self.a = a
        self.b = b
        var changes: [ParameterChange] = []
        var incomparable: [String] = []
        for (va, vb) in zip(a.values, b.values) {
            let d = va.definition
            guard va.isAvailable || vb.isAvailable else { incomparable.append(d.id); continue }
            guard va.raw != vb.raw || va.text != vb.text else { continue }
            let numeric = [.integer, .centered].contains(d.display.kind)
            let delta: Int? = numeric ? zip2(va.semantic, vb.semantic).map { $1 - $0 } : nil
            changes.append(ParameterChange(id: d.id, name: d.name, section: d.section, old: va.formatted, new: vb.formatted,
                                           oldRaw: va.raw, newRaw: vb.raw, delta: delta, confidence: d.confidence))
        }
        self.changes = changes
        self.incomparable = incomparable
        routeChanges = zip(a.modulationRoutes, b.modulationRoutes).compactMap { ra, rb in
            let describe = { (r: ModulationRoute) in "\(r.sourceName(schema)) → \(r.destinationName(schema)) \(r.amount.map { $0 > 0 ? "+\($0)" : "\($0)" } ?? "?")" }
            switch (ra.isActive, rb.isActive) {
            case (false, true): return RouteChange(slot: ra.slot, kind: .added, old: nil, new: describe(rb))
            case (true, false): return RouteChange(slot: ra.slot, kind: .removed, old: describe(ra), new: nil)
            case (true, true) where ra != rb: return RouteChange(slot: ra.slot, kind: .changed, old: describe(ra), new: describe(rb))
            default: return nil
            }
        }
        byteDifferences = ByteDiff.compare(Array(a.dump.program), Array(b.dump.program))
        var explained = Set<Int>()
        for p in schema.patchParameters {
            if p.storage.encoding == .ascii, let start = p.storage.offsets.first {
                explained.formUnion(start..<(start + (p.storage.length ?? 0)))
            } else {
                explained.formUnion(p.storage.offsets)
            }
        }
        for r in schema.regions where r.confidence != .unknown { explained.formUnion(r.offsets) }
        unexplainedByteDifferences = byteDifferences.filter { !explained.contains($0.offset) }
    }

    public var isIdentical: Bool { byteDifferences.isEmpty }
}

private func zip2<A, B>(_ a: A?, _ b: B?) -> (A, B)? {
    guard let a, let b else { return nil }
    return (a, b)
}
