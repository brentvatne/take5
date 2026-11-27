import Foundation
import SwiftData
import Take5Core

public enum LibrarySchemaV1: VersionedSchema {
    public static let versionIdentifier = Schema.Version(1, 0, 0)
    public static var models: [any PersistentModel.Type] { [StoredPatch.self] }

    /// One saved patch. `sysex` is the message exactly as captured or imported; everything else is derived or user metadata.
    @Model
    public final class StoredPatch {
        @Attribute(.unique) public var id: UUID
        public var decodedName: String
        public var displayName: String?
        public var notes: String
        public var tags: [String]
        public var favorite: Bool
        public var originRaw: String
        public var address: String
        public var createdAt: Date
        public var capturedAt: Date?
        public var sourceFile: String?
        public var firmware: String?
        public var schemaVersion: String
        @Attribute(.externalStorage) public var sysex: Data

        public init(captured: CapturedPatch, displayName: String? = nil) {
            id = UUID()
            decodedName = captured.patch.name
            self.displayName = displayName
            notes = ""
            tags = []
            favorite = false
            originRaw = captured.origin.rawValue
            address = captured.patch.dump.addressLabel
            createdAt = Date()
            capturedAt = captured.capturedAt
            sourceFile = captured.sourceFile
            firmware = captured.firmware
            schemaVersion = captured.patch.schemaVersion
            sysex = Data(captured.patch.dump.message)
        }
    }
}

/// Later schema versions are added here with a migration stage each.
public enum LibraryMigrationPlan: SchemaMigrationPlan {
    public static var schemas: [any VersionedSchema.Type] { [LibrarySchemaV1.self] }
    public static var stages: [MigrationStage] { [] }
}

public typealias StoredPatch = LibrarySchemaV1.StoredPatch

extension StoredPatch {
    public var title: String { displayName?.isEmpty == false ? displayName! : decodedName }
    public var origin: CaptureOrigin { CaptureOrigin(rawValue: originRaw) ?? .importedFile }

    /// Decodes with the current schema, so corrected mappings apply to saved patches.
    public func captured(schema: ParameterSchema = .bundled) -> CapturedPatch? {
        guard let dump = try? ProgramDump(bytes: [UInt8](sysex)) else { return nil }
        return CapturedPatch(patch: Patch(dump: dump, schema: schema), origin: origin, capturedAt: capturedAt ?? createdAt,
                             firmware: firmware, sourceFile: sourceFile)
    }
}

public struct ImportReport: Sendable, Equatable {
    public var added: [String] = []
    /// Messages that are not Take 5 program data, by label.
    public var skipped: [String] = []
    public var strayBytes = 0
    public var summary: String {
        var s = "Imported \(added.count) program\(added.count == 1 ? "" : "s")"
        if !skipped.isEmpty { s += "; skipped \(skipped.count) other message\(skipped.count == 1 ? "" : "s")" }
        if strayBytes > 0 { s += "; ignored \(strayBytes) bytes outside SysEx frames" }
        return s + "."
    }
}

public enum PatchImporter {
    /// Parses a .syx file without sending anything anywhere.
    public static func patches(in data: Data, fileName: String, schema: ParameterSchema = .bundled) -> ([CapturedPatch], ImportReport) {
        let parsed = SysExParser.parse(data)
        var report = ImportReport(strayBytes: parsed.strayByteCount)
        var patches: [CapturedPatch] = []
        let now = Date()
        for message in parsed.messages {
            guard let dump = try? ProgramDump(message: message) else {
                report.skipped.append(message.classification.label)
                continue
            }
            let patch = Patch(dump: dump, schema: schema)
            patches.append(CapturedPatch(patch: patch, origin: .importedFile, capturedAt: now, sourceFile: fileName))
            report.added.append(patch.name)
        }
        return (patches, report)
    }
}

@MainActor
public final class PatchLibrary {
    public let container: ModelContainer
    public var context: ModelContext { container.mainContext }

    public init(inMemory: Bool = false) throws {
        let config = ModelConfiguration(isStoredInMemoryOnly: inMemory)
        container = try ModelContainer(for: Schema(versionedSchema: LibrarySchemaV1.self), migrationPlan: LibraryMigrationPlan.self, configurations: config)
    }

    @discardableResult
    public func save(_ captured: CapturedPatch, displayName: String? = nil, tags: [String] = []) throws -> StoredPatch {
        let stored = StoredPatch(captured: captured, displayName: displayName)
        stored.tags = tags
        context.insert(stored)
        try context.save()
        return stored
    }

    @discardableResult
    public func importFile(_ url: URL) throws -> ImportReport {
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        let (patches, report) = PatchImporter.patches(in: try Data(contentsOf: url), fileName: url.lastPathComponent)
        for p in patches { context.insert(StoredPatch(captured: p)) }
        try context.save()
        return report
    }

    public func all() throws -> [StoredPatch] {
        try context.fetch(FetchDescriptor<StoredPatch>(sortBy: [SortDescriptor(\.createdAt, order: .reverse)]))
    }

    public func delete(_ p: StoredPatch) throws {
        context.delete(p)
        try context.save()
    }
}
